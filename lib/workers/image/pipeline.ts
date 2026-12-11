import { engineFailure, isMemoryError, memoryRecovery, processingMessage } from '../../core/processing-error';
import { createBlobZip } from '../blob-zip';
import type { EditCommand } from '../../core/contracts';
import { sameBackground, type BackgroundOptions } from '../../tools/image/background-options';
import { beautifyLayout, parseBeautify } from '../../tools/image/beautify-options';
import { compositeBackground } from './background';
import { isCircle } from '../../tools/image/crop';
import { imageTools } from '../../tools/image';
import { canReuseEncoding, defaultConvertOptions, keepOriginalOptions, outputFormats, outputName, resolveOutput, type ImageState, type ResolvedOutput } from '../../tools/image/formats';
import { fitWithinEdge, fullGeometry, geometrySize, sameGeometry, scaleGeometry, type ImageGeometry, type Size } from '../../tools/image/geometry';
import { parseMarkup } from '../../tools/image/markup-options';
import { parseUpscale, type UpscaleQuality } from '../../tools/image/upscale-options';
import { upscaleCacheBudget } from '../upscale/cache-budget';
import models from '../upscale/models.json';
import { mapSource, projectMatte, sourceMapping, type SourceMapping } from '../upscale/matte';
import { applyRegionBlur } from './blur';
import { adjustRaster } from './adjust';
import { decodeImage, encodeImage, encodeOptimizedPng } from './codecs';
import { compressRaster } from './compress';
import { roundCorners, hasTransparency, previewMaxEdge, renderGeometry, resizePreview, resizeRaster } from './pixels';
import type {
  ComparisonRequest, CompressionReferenceRequest, CompressionRequest, FileFailure, ImageExport, ImageExportRequest, ImageProgress, ImageRequest, ImageStage,
  BeautifyDraftRequest, PreviewRequest, PreviewResult, ProgressCallback, WatermarkDraftRequest, ZipResult,
} from './types';

type ReportStage = (stage: ImageStage, detail?: string, tiles?: ImageProgress['tiles'], download?: ImageProgress['download']) => void;
type DecodedImage = Awaited<ReturnType<typeof decodeImage>>;

interface PreviewSource {
  readonly id: string;
  readonly format: DecodedImage['format'];
  readonly details?: DecodedImage['details'];
  readonly strippedBytes?: number;
  readonly width: number;
  readonly height: number;
  readonly maxEdge: number;
  readonly base: ImageData;
  readonly hasAlpha: boolean;
  fullFrame?: ImageData;
  rendered?: { geometry: ImageGeometry; edit?: BackgroundOptions; blurKey: string; blob: Blob; hasAlpha: boolean; thumbnail?: Blob };
}

interface RasterCheckpoint {
  readonly size: Size;
  readonly frame: ImageData;
  readonly mapping: SourceMapping;
  readonly originalMapping?: SourceMapping;
  readonly comparison?: SourceMapping;
  readonly quality?: UpscaleQuality;
  readonly format: DecodedImage['format'];
  readonly details?: DecodedImage['details'];
}

let activeFile: string | undefined;
let activePreview: PreviewSource | undefined;
let activeCheckpoint: {
  key: string;
  maxEdge: number;
  raster: RasterCheckpoint;
} | undefined;
let activeAI: { key: string; raster: RasterCheckpoint } | undefined;

export function retainPreview(id: string) {
  if (activeFile === id) return;
  activeFile = id;
  activePreview = undefined;
  activeCheckpoint = undefined;
  activeAI = undefined;
}

async function decodeOriginal(original: File, report: ReportStage, normalize = true, details = false, inspectMetadata = details) {
  report('Decoding');
  try {
    return await decodeImage(original, normalize, details, inspectMetadata);
  } catch (error) {
    if (isMemoryError(error)) throw new Error(memoryRecovery);
    const loading = engineFailure(error, 'image');
    if (loading) throw loading;
    if (error instanceof Error && error.message.startsWith('Unsupported image.')) throw error;
    throw new Error('This image could not be decoded. Check that the original opens and add it again.', { cause: error });
  }
}

async function previewSource(request: PreviewRequest, report: ReportStage): Promise<PreviewSource> {
  const { id, original, cache = true } = request;
  const maxEdge = Math.max(1, Math.min(previewMaxEdge, Math.floor(request.maxEdge ?? previewMaxEdge)));
  if (cache) retainPreview(id);
  const cached = cache ? activePreview : undefined;
  if (cached?.maxEdge === maxEdge) return cached;
  const decoded = cached?.fullFrame
    ? { frame: cached.fullFrame, format: cached.format, details: cached.details, strippedBytes: cached.strippedBytes }
    : await decodeForPreview(original, report).then(({ frame, format, details, stripped }) =>
      ({ frame, format, details, strippedBytes: stripped?.size }));
  const { frame, format, details, strippedBytes } = decoded;
  const base = resizePreview(frame, maxEdge);
  const source: PreviewSource = {
    id, format, details, strippedBytes, width: frame.width, height: frame.height, maxEdge, base,
    hasAlpha: details?.transparent ?? hasTransparency(base),
    fullFrame: cache ? frame : undefined,
  };
  if (cache && activeFile === id) activePreview = source;
  return source;
}

export function releaseFullPreview() {
  if (activePreview) activePreview.fullFrame = undefined;
}

function decodeForPreview(original: File, report: ReportStage) {
  // Intake can validate another file while the selection remains unchanged.
  // Keep the selected preview base and make room for the temporary decode.
  releaseFullPreview();
  return decodeOriginal(original, report, true, true);
}

async function encodePreview(frame: ImageData, hasAlpha: boolean, sourceFormat: DecodedImage['format']): Promise<Blob> {
  if (!hasAlpha && frame.width * frame.height >= 512 * 512 && typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(frame.width, frame.height);
    const context = canvas.getContext('2d', { alpha: false });
    if (context) {
      try {
        context.putImageData(frame, 0, 0);
        return await canvas.convertToBlob(sourceFormat === 'jpeg' ? { type: 'image/jpeg', quality: 0.95 } : undefined);
      } finally {
        canvas.width = canvas.height = 1;
      }
    }
  }
  return encodeImage(frame, defaultConvertOptions);
}

async function previewState(source: PreviewSource, commands: ImageRequest['commands']) {
  return imageTools.replay({
    geometry: fullGeometry(source), output: keepOriginalOptions,
  }, commands);
}

async function previewRaster(source: PreviewSource, state: ImageState) {
  const { geometry, backgroundEdit, blurEdits } = state;
  if (blurEdits) source.fullFrame = undefined;
  const maxEdge = backgroundEdit?.mask?.outputMaxEdge;
  const base = maxEdge ? resizePreview(source.base, maxEdge) : source.base;
  const composed = backgroundEdit || blurEdits
    ? await applyRasterEdits(new ImageData(base.data.slice(), base.width, base.height), source, state)
    : base;
  const frame = renderGeometry(composed, scaleGeometry(geometry, source, base));
  const hasAlpha = Boolean(source.hasAlpha || backgroundEdit) && hasTransparency(frame);
  return { frame, hasAlpha };
}

function makeThumbnail(frame: ImageData) {
  return encodeImage(resizePreview(frame, 144), defaultConvertOptions);
}

export async function renderComparison(request: ComparisonRequest) {
  const source = await previewSource({ ...request, commands: [], cache: activeFile === request.id }, () => {});
  const { base, format } = source;
  const frame = renderGeometry(base, scaleGeometry(request.mapping, { width: 1, height: 1 }, base));
  return encodePreview(frame, source.hasAlpha, format);
}

async function draftRaster({ id, commands }: Pick<ImageRequest, 'id' | 'commands'>) {
  const program = rasterProgram(commands);
  if (program) {
    const cached = activeCheckpoint;
    if (activeFile !== id || cached?.key !== program.key) return;
    const { frame, dimensions } = await finishCheckpoint(cached.raster, program, true);
    if (activeCheckpoint !== cached) return;
    return {
      frame: frame === cached.raster.frame ? new ImageData(frame.data.slice(), frame.width, frame.height) : frame,
      size: dimensions,
    };
  }
  const source = activePreview;
  if (source?.id !== id) return;
  // Drafts are bounded by the cached preview and never overwrite it.
  source.fullFrame = undefined;
  const state = await previewState(source, commands);
  const { frame } = await previewRaster(source, state);
  if (activePreview !== source) return;
  const cap = state.backgroundEdit?.mask?.outputMaxEdge;
  return {
    frame: frame === source.base ? new ImageData(frame.data.slice(), frame.width, frame.height) : frame,
    size: geometrySize(cap ? scaleGeometry(state.geometry, source, fitWithinEdge(source, cap)) : state.geometry),
  };
}

export async function renderDraft({ id, commands }: Pick<ImageRequest, 'id' | 'commands'>) {
  const last = commands.at(-1);
  if (last?.toolId !== 'markup') return (await draftRaster({ id, commands }))?.frame;
  const cached = activeCheckpoint;
  if (cached && rasterProgram(commands)?.key === cached.key) return (await draftRaster({ id, commands }))?.frame;
  const draft = await draftRaster({ id, commands: commands.slice(0, -1) });
  if (!draft) return;
  const { composeMarkup } = await import('./compose-markup');
  await composeMarkup(draft.frame, draft.size, parseMarkup(last.options).items);
  return draft.frame;
}

export async function renderBeautifyDraft({ id, commands, size, options }: BeautifyDraftRequest) {
  const frame = await renderDraft({ id, commands });
  if (!frame) return;
  const { composeBeautify } = await import('./beautify');
  const painted = await composeBeautify(frame, size, parseBeautify(options), 960);
  const hasAlpha = hasTransparency(painted);
  return { blob: await encodePreview(painted, hasAlpha, 'png'), hasAlpha };
}

export async function renderWatermarkDraft({ id, commands, options }: WatermarkDraftRequest) {
  const draft = await draftRaster({ id, commands });
  if (!draft) return;
  const { composeWatermark } = await import('./compose-watermark');
  const bounds = await composeWatermark(draft.frame, draft.size, options);
  return { frame: draft.frame, bounds };
}

export async function renderPreview(request: PreviewRequest, progress: ProgressCallback): Promise<PreviewResult> {
  const report: ReportStage = (stage, detail, tiles, download) => progress({ id: request.id, stage, detail, tiles, download, index: 1, total: 1 });
  const program = rasterProgram(request.commands);
  if (program) return renderCheckpointPreview(request, program, report);
  const source = await previewSource(request, report);
  report('Rendering preview');
  const state = await previewState(source, request.commands);
  const { geometry, output: conversion, backgroundEdit, blurEdits } = state;
  const { format } = source;
  const maxEdge = backgroundEdit?.mask?.outputMaxEdge;
  const outputGeometry = maxEdge ? scaleGeometry(geometry, source, fitWithinEdge(source, maxEdge)) : geometry;
  const blurKey = blurEdits ? JSON.stringify([state.backgroundAfterBlur, blurEdits]) : '';
  let rendered = source.rendered;
  if (!rendered || !sameGeometry(rendered.geometry, geometry) ||
    !sameBackground(rendered.edit, backgroundEdit) || rendered.blurKey !== blurKey) {
    const { frame, hasAlpha } = await previewRaster(source, state);
    const blob = await encodePreview(frame, hasAlpha, format);
    const thumbnail = request.thumbnail ? await makeThumbnail(frame) : undefined;
    rendered = { geometry, edit: backgroundEdit, blurKey, hasAlpha, blob, thumbnail };
    source.rendered = rendered;
  } else if (request.thumbnail && !rendered.thumbnail) {
    const { frame } = await previewRaster(source, state);
    rendered.thumbnail = await makeThumbnail(frame);
  }
  return {
    blob: rendered.blob, thumbnail: request.thumbnail ? rendered.thumbnail : undefined,
    mapping: mapSource(sourceMapping, source, geometry),
    info: { ...geometrySize(outputGeometry), exportMaxEdge: maxEdge, hasAlpha: rendered.hasAlpha,
      details: source.details, strippedBytes: source.strippedBytes, format, conversion, output: resolveOutput(format, conversion) },
  };
}

async function applyRasterEdits(frame: ImageData, original: Size, state: ImageState) {
  const { blurEdits = [], backgroundEdit, backgroundAfterBlur = 0 } = state;
  // The background tool replaces its previous settings. Keep the latest
  // matte in source coordinates, at its position among the region blurs.
  for (let index = 0; index <= blurEdits.length; index++) {
    if (backgroundEdit && index === backgroundAfterBlur) await compositeBackground(frame, backgroundEdit);
    const edit = blurEdits[index];
    if (edit) applyRegionBlur(frame, edit.options, geometrySize(edit.geometry), scaleGeometry(edit.geometry, original, frame));
  }
  return frame;
}

// Raster stages consume the edited raster at their position in history.
// Later geometry and regions are expressed in the new pixel coordinate space.
const isBeautify = ({ toolId }: EditCommand) => toolId === 'beautify';
const startsComposition = ({ toolId, options }: EditCommand) =>
  isCircle({ toolId, options }) || toolId === 'beautify' || toolId === 'text' || toolId === 'markup' || toolId === 'adjust' || toolId === 'watermark';
const createsRaster = (command: EditCommand) =>
  command.toolId === 'upscale' || command.toolId === 'resize' || startsComposition(command);

function rasterCaps(commands: readonly EditCommand[]) {
  const stageCaps = new Map<EditCommand, number>();
  let resizes: EditCommand[] = [];
  let cap: number | undefined;
  let upscaled = false;
  for (const command of commands) {
    if (command.toolId === 'remove-background' && !upscaled) cap = (command.options as BackgroundOptions).mask?.outputMaxEdge;
    if (command.toolId === 'resize') resizes.push(command);
    if (startsComposition(command) && cap) {
      stageCaps.set(command, cap);
      for (const resize of resizes) stageCaps.set(resize, cap);
    }
    if (startsComposition(command) || command.toolId === 'upscale') {
      resizes = [];
      cap = undefined;
      upscaled = command.toolId === 'upscale';
    }
  }
  if (cap) for (const resize of resizes) stageCaps.set(resize, cap);
  return { stageCaps, exportMaxEdge: cap };
}

function rasterProgram(commands: readonly EditCommand[]) {
  const lastStage = commands.findLastIndex(createsRaster);
  if (lastStage < 0) return;
  const lastBeautify = commands.findLastIndex(isBeautify);
  const conversion = commands.findLast(({ toolId }) => toolId === 'convert');
  // A composition starts a new source space. Keep the last background per
  // source space so replacing a later matte cannot erase an earlier edit.
  const kept = new Set<EditCommand>();
  let hasMatte = false;
  for (const command of commands.toReversed()) {
    if (startsComposition(command)) hasMatte = false;
    if (command.toolId === 'convert' || (command.toolId === 'remove-background' && hasMatte)) continue;
    kept.add(command);
    if (command.toolId === 'remove-background') hasMatte = true;
  }
  const prefix = commands.slice(0, lastStage + 1).filter(command => kept.has(command));
  const suffix = commands.slice(lastStage + 1).filter(command => kept.has(command));
  const initialBackground = prefix.slice(0, prefix.findIndex(createsRaster))
    .findLast(({ toolId }) => toolId === 'remove-background');
  const maxEdge = (initialBackground?.options as BackgroundOptions | undefined)?.mask?.outputMaxEdge;
  const upscales = prefix.filter(({ toolId }) => toolId === 'upscale').map(({ options }) => parseUpscale(options));
  const lastUpscale = prefix.findLastIndex(({ toolId }) => toolId === 'upscale');
  const { stageCaps, exportMaxEdge } = rasterCaps([...prefix, ...suffix]);
  const modelIds = upscales.map(({ mode }) => models[mode === 'photo' ? 'general' : 'anime'].sha256);
  const key = JSON.stringify([maxEdge, exportMaxEdge, prefix, modelIds]);
  const aiKey = lastUpscale < 0 ? undefined : JSON.stringify([maxEdge, prefix.slice(0, lastUpscale + 1), modelIds]);
  return { prefix, suffix, conversion, beautified: lastBeautify >= 0, maxEdge, stageCaps, exportMaxEdge, key, aiKey, lastUpscale,
    mobile: upscales.at(-1)?.mobile ?? false };
}

type RasterProgram = NonNullable<ReturnType<typeof rasterProgram>>;

async function rasterStage(
  frame: ImageData, size: Size, state: ImageState, mapping: SourceMapping,
  mode: Parameters<typeof renderGeometry>[2],
) {
  const mapped = state.backgroundEdit
    ? { ...state, backgroundEdit: await projectMatte(state.backgroundEdit, mapping) }
    : state;
  if (mode === 'preserve' && (state.blurEdits || state.backgroundEdit)) {
    frame = new ImageData(frame.data.slice(), frame.width, frame.height);
  }
  await applyRasterEdits(frame, size, mapped);
  return renderGeometry(frame, scaleGeometry(state.geometry, size, frame), mode);
}

async function renderCheckpoint(
  request: ImageRequest, program: RasterProgram, report: ReportStage, previewEdge?: number, retainAI = false, source?: DecodedImage,
): Promise<RasterCheckpoint> {
  const bounded = previewEdge !== undefined && !program.aiKey;
  const reused = activeFile === request.id && activeAI?.key === program.aiKey ? activeAI?.raster : undefined;
  if (retainAI && program.aiKey && !reused) activeAI = undefined;
  const originalDetails = activePreview?.id === request.id ? activePreview.details : undefined;
  if (!bounded) releaseFullPreview();
  const original = reused ?? source ?? (bounded
    ? await previewSource({ ...request, maxEdge: previewEdge }, report)
    : await decodeOriginal(request.original, report, true, previewEdge !== undefined && !originalDetails));
  if (bounded) releaseFullPreview();
  const { format, details = originalDetails } = original;
  let frame = 'base' in original ? original.base : original.frame;
  let size = reused?.size ?? ('base' in original ? original : frame);
  let mapping = reused?.mapping ?? sourceMapping;
  let originalMapping = reused?.originalMapping;
  let comparison = reused?.comparison;
  let quality = reused?.quality;
  let state: ImageState = { geometry: fullGeometry(size), output: keepOriginalOptions };
  let first = !reused;
  for (let index = reused ? program.lastUpscale + 1 : 0; index < program.prefix.length; index++) {
    const command = program.prefix[index];
    state = await imageTools.get(command.toolId).apply(state, command.options);
    if (!state.upscaleEdit && !state.resizeEdit && !startsComposition(command)) continue;
    if (first && program.maxEdge) frame = resizePreview(frame, program.maxEdge);
    first = false;
    const cap = program.stageCaps.get(command);
    if (startsComposition(command) && cap) frame = resizePreview(frame, cap);
    const nextMapping = mapSource(mapping, size, state.geometry);
    const nextOriginalMapping = originalMapping ? mapSource(originalMapping, size, state.geometry) : nextMapping;
    const retainedAI = activeFile === request.id ? activeAI?.raster.frame : undefined;
    const retained = 'base' in original ? original.base : retainedAI;
    frame = await rasterStage(frame, size, state, mapping, bounded || frame.data.buffer === retainedAI?.data.buffer ? 'preserve' : 'orient');
    if (state.beautifyEdit) {
      report('Applying edits');
      const { composeBeautify } = await import('./beautify');
      const sourceSize = cap ? fitWithinEdge(size, cap) : size;
      const inputSize = geometrySize(scaleGeometry(state.geometry, size, sourceSize));
      frame = await composeBeautify(frame, inputSize, state.beautifyEdit,
        bounded || index > program.lastUpscale ? previewEdge : undefined);
      size = beautifyLayout(inputSize, state.beautifyEdit).size;
      comparison ??= nextOriginalMapping;
      originalMapping = undefined;
      mapping = sourceMapping;
      quality = undefined;
    } else if (startsComposition(command)) {
      const inputSize = geometrySize(state.geometry);
      if (frame.data.buffer === retained?.data.buffer) frame = new ImageData(frame.data.slice(), frame.width, frame.height);
      size = cap ? geometrySize(scaleGeometry(state.geometry, size, fitWithinEdge(size, cap))) : inputSize;
      if (isCircle(command)) {
        roundCorners(frame, 50);
      } else if (state.adjustEdit) {
        report('Applying edits', 'Adjusting light and color');
        adjustRaster(frame, state.adjustEdit);
      } else if (state.markupEdit) {
        report('Applying edits', 'Drawing markup');
        const { composeMarkup } = await import('./compose-markup');
        await composeMarkup(frame, size, state.markupEdit.items);
      } else if (state.textEdit) {
        report('Applying edits', 'Drawing text layers');
        const { composeText } = await import('./compose-text');
        await composeText(frame, size, state.textEdit.layers);
      } else if (state.watermarkEdit) {
        report('Applying edits', 'Drawing watermark');
        const { composeWatermark } = await import('./compose-watermark');
        await composeWatermark(frame, size, state.watermarkEdit);
      }
      originalMapping = nextOriginalMapping;
      mapping = sourceMapping;
    } else if (state.resizeEdit) {
      report('Applying edits');
      size = state.resizeEdit;
      const edge = Math.min(bounded ? previewEdge : Infinity, cap ?? Infinity);
      frame = resizeRaster(frame, fitWithinEdge(size, edge));
    } else if (state.upscaleEdit) {
      const { runUpscale } = await import('../upscale/inference');
      const result = await runUpscale(frame, state.upscaleEdit, (detail, tiles, download) => report('Upscaling', detail, tiles, download));
      frame = result.frame;
      quality = result.quality;
      size = { width: frame.width, height: frame.height };
    }
    if (!startsComposition(command)) {
      mapping = nextMapping;
      if (originalMapping) originalMapping = nextOriginalMapping;
    }
    state = { geometry: fullGeometry(size), output: state.output };
    if (program.aiKey && retainAI && index === program.lastUpscale && activeFile === request.id) {
      const memory = (globalThis.navigator as (Navigator & { deviceMemory?: number }) | undefined)?.deviceMemory;
      if (frame.data.byteLength <= upscaleCacheBudget(program.mobile, memory)) {
        activeAI = { key: program.aiKey, raster: { frame, size, format, details, mapping, originalMapping, comparison, quality } };
      }
    }
  }
  return { frame, size, format, details, mapping, originalMapping, comparison, quality };
}

function exportOutput(format: DecodedImage['format'], fallback: ImageState['output'], request?: ImageExportRequest): ResolvedOutput {
  if (request?.commands.some(isCircle)) return defaultConvertOptions;
  const selected = request?.output ? imageTools.get('convert').parseOptions(request.output) as ImageState['output'] : fallback;
  return resolveOutput(format, request?.format ? { ...selected, format: request.format } : selected);
}

async function finishCheckpoint(
  raster: RasterCheckpoint, program: RasterProgram, preview: boolean,
  cached = preview, request?: ImageExportRequest,
) {
  let state = await imageTools.replay({
    geometry: fullGeometry(raster.size), output: program.beautified ? defaultConvertOptions : keepOriginalOptions,
  }, program.suffix);
  if (program.conversion) state = await imageTools.get('convert').apply(state, program.conversion.options);
  const output = exportOutput(raster.format, state.output, request);
  const mode = cached ? 'preserve' : output.format === 'avif' ? 'orient' : 'compact';
  const base = program.exportMaxEdge ? resizePreview(raster.frame, program.exportMaxEdge) : raster.frame;
  let frame = await rasterStage(base, raster.size, state, raster.mapping, mode);
  const hasAlpha = preview && hasTransparency(frame);
  // Geometry and raster effects use copies when a retained stage is shared.
  // An opaque encoder may flatten its input, so protect a retained alpha raster.
  if (!preview && !outputFormats[output.format].alpha && cached && frame === raster.frame && hasTransparency(frame)) {
    frame = new ImageData(frame.data.slice(), frame.width, frame.height);
  }
  const outputSize = program.exportMaxEdge ? fitWithinEdge(raster.size, program.exportMaxEdge) : raster.size;
  const dimensions = geometrySize(scaleGeometry(state.geometry, raster.size, outputSize));
  return { frame, output, hasAlpha, geometry: state.geometry, dimensions, conversion: state.output };
}

async function renderCheckpointPreview(request: PreviewRequest, program: RasterProgram, report: ReportStage): Promise<PreviewResult> {
  const maxEdge = Math.max(1, Math.min(previewMaxEdge, Math.floor(request.maxEdge ?? previewMaxEdge)));
  const { key } = program;
  const cache = request.cache !== false;
  if (cache) retainPreview(request.id);
  const cached = cache && activeCheckpoint?.key === key ? activeCheckpoint : undefined;
  let raster = cached?.maxEdge === maxEdge ? cached.raster : undefined;
  if (!raster) {
    if (cache && !cached) activeCheckpoint = undefined;
    const full = await renderCheckpoint(request, program, report, maxEdge, cache);
    raster = { ...full, frame: resizePreview(full.frame, maxEdge) };
    if (cache && activeFile === request.id) {
      activeCheckpoint = { key, maxEdge, raster };
    }
  }
  report('Rendering preview');
  const { frame, output, hasAlpha, geometry, dimensions, conversion } = await finishCheckpoint(raster, program, true);
  const blob = await encodePreview(frame, hasAlpha, raster.format);
  return {
    blob, thumbnail: request.thumbnail ? await makeThumbnail(frame) : undefined,
    mapping: raster.comparison ?? mapSource(raster.originalMapping ?? raster.mapping, raster.size, geometry),
    info: { ...dimensions, exportMaxEdge: program.exportMaxEdge, hasAlpha, format: raster.format,
      details: raster.details, output, conversion, upscale: raster.quality },
  };
}

async function prepareExport(request: ImageExportRequest, report: ReportStage, compressionSource?: DecodedImage, rasterOnly = false): Promise<
  { output: ResolvedOutput } & ({ frame: ImageData; blob?: never } | { blob: Blob; frame?: never })
> {
  const program = rasterProgram(request.commands);
  if (program) {
    const raster = await renderCheckpoint(request, program, report, undefined, false, compressionSource);
    report('Applying edits');
    return finishCheckpoint(raster, program, false, raster.frame === activeAI?.raster.frame, request);
  }
  releaseFullPreview();
  // The matte is stored in EXIF-normalized source coordinates. Keep the
  // existing in-place EXIF/crop path for files without a background edit.
  const hasBackground = request.commands.some(command => command.toolId === 'remove-background');
  const edited = request.commands.some(command => command.toolId !== 'convert');
  const { frame: original, format, orientation, stripped } = compressionSource ??
    await decodeOriginal(request.original, report, hasBackground, false, !edited && !rasterOnly);
  const state = await imageTools.replay({
    geometry: fullGeometry(original, hasBackground || compressionSource ? 1 : orientation), output: keepOriginalOptions,
  }, request.commands);
  const { geometry, output: conversion, backgroundEdit, blurEdits } = state;
  const output = exportOutput(format, conversion, request);
  if (!compressionSource && !rasterOnly && canReuseEncoding(format, output, edited)) {
    const blob = output.keepMetadata === true
      ? request.original.slice(0, request.original.size, outputFormats[output.format].mime) : stripped;
    if (blob) return { output, blob };
  }
  // The AVIF wrapper reads the entire backing buffer, so crops need a dense raster.
  const mode = output.format === 'avif' ? 'orient' : 'compact';
  report('Applying edits');
  if (!backgroundEdit && !blurEdits) return { frame: renderGeometry(original, geometry, mode), output };
  const maxEdge = backgroundEdit?.mask?.outputMaxEdge;
  const bounded = maxEdge ? resizePreview(original, maxEdge) : original;
  const mapped = maxEdge ? scaleGeometry(geometry, original, bounded) : geometry;
  await applyRasterEdits(bounded, original, state);
  return { frame: renderGeometry(bounded, mapped, mode), output };
}

export async function renderEditedFrame(request: ImageRequest, report: ReportStage) {
  const prepared = await prepareExport(request, report, undefined, true);
  if (!prepared.frame) throw new Error('Could not prepare the edited image.');
  return prepared.frame;
}

export async function prepareAdjustment(request: ImageRequest, progress: ProgressCallback) {
  await prepareExport(request, (stage, detail) => progress({
    id: request.id, stage, detail, index: 1, total: 1,
  }), undefined, true);
}

async function encodeRequest(request: ImageExportRequest, report: ReportStage): Promise<ImageExport> {
  const prepared = await prepareExport(request, report);
  const { output } = prepared;
  report('Encoding');
  try {
    const optimizePng = output.format === 'png' && !request.commands.some(isBeautify);
    const blob = prepared.blob ?? (optimizePng ? await encodeOptimizedPng(prepared.frame) : await encodeImage(prepared.frame, output));
    return { blob, name: outputName(request.original.name, output.format, request.baseName) };
  } catch (error) {
    if (isMemoryError(error)) throw new Error(memoryRecovery);
    const loading = engineFailure(error, 'image');
    if (loading) throw loading;
    throw new Error('This image could not be encoded. Try a different output format and export again.', { cause: error });
  }
}

export function exportImage(request: ImageExportRequest, progress: ProgressCallback): Promise<ImageExport> {
  return encodeRequest(request, (stage, detail, tiles, download) => progress({ id: request.id, stage, detail, tiles, download, index: 1, total: 1 }));
}

function compressionProgress(id: string, progress: ProgressCallback): ReportStage {
  return (stage, detail, tiles, download) => progress({ id, stage, detail, tiles, download, index: 1, total: 1 });
}

async function compressionInput(request: ImageRequest, report: ReportStage) {
  const source = await decodeOriginal(request.original, report, true, false, true);
  if (request.commands.every(({ toolId }) => toolId === 'convert')) return { source, frame: source.frame };
  // Use the dense raster path shared with the AVIF encoder. Compression
  // chooses its own output independently of the workspace Export card.
  const prepared = await prepareExport({ ...request, output: { ...keepOriginalOptions, format: 'avif' } }, report, source);
  return { source, frame: prepared.frame! };
}

export async function compressImage(request: CompressionRequest, progress: ProgressCallback) {
  const report = compressionProgress(request.id, progress);
  const { source, frame } = await compressionInput(request, report);
  return compressRaster(request, source, frame, report);
}

export async function compressionReference(request: CompressionReferenceRequest, progress: ProgressCallback) {
  const report = compressionProgress(request.id, progress);
  const { frame } = await compressionInput(request, report);
  report('Rendering preview');
  return encodeImage(resizeRaster(frame, request.size), defaultConvertOptions);
}

function uniqueName(name: string, names: Set<string>) {
  const dot = name.lastIndexOf('.');
  let candidate = name;
  for (let suffix = 2; names.has(candidate.toLowerCase()); suffix++) {
    candidate = `${name.slice(0, dot)} (${suffix})${name.slice(dot)}`;
  }
  names.add(candidate.toLowerCase());
  return candidate;
}

export async function zipCompressed(files: readonly ImageExport[], progress: ProgressCallback) {
  const zip = createBlobZip();
  const names = new Set<string>();
  for (const [index, file] of files.entries()) {
    progress({ stage: 'Packaging', id: file.name, index: index + 1, total: files.length });
    await zip.add(uniqueName(file.name, names), file.blob);
  }
  return zip.finish();
}

export async function exportZip(requests: readonly ImageExportRequest[], progress: ProgressCallback): Promise<ZipResult> {
  const zip = createBlobZip();
  const names = new Set<string>();
  const failures: FileFailure[] = [];
  let count = 0;

  for (const [index, request] of requests.entries()) {
    const report: ReportStage = (stage, detail, tiles, download) => progress({ id: request.id, stage, detail, tiles, download, index: index + 1, total: requests.length });
    let result: ImageExport;
    try {
      result = await encodeRequest(request, report);
    } catch (error) {
      const message = processingMessage(error, 'Could not export this image. Try a smaller image or a different format.');
      failures.push({ id: request.id, message });
      continue;
    }
    report('Packaging');
    await zip.add(uniqueName(result.name, names), result.blob);
    count++;
  }

  const blob = zip.finish();
  return { blob: count ? blob : null, failures, count };
}

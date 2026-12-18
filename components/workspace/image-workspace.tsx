'use client';

import { trackExport } from '@/lib/analytics/client';

import { transfer } from 'comlink';
import { rasterizeSvg, isSvg } from '../../lib/tools/image/svg-input';
import { defaultBlur } from '../../lib/tools/image/blur-options';
import { presetAdjust } from '../../lib/tools/image/adjust-options';
import { useFileVisibility } from './use-file-visibility';
import { useIntakeFiles } from '../file-intake';
import { useOpenFiles } from '../../lib/pwa/open-files';
import type { LaunchProps } from '../../lib/launch/workspace-launch';
import { fileCategory } from '../../lib/launch/formats';

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Archive, ArrowDownToLine, ChevronLeft, ChevronRight, Columns2, Copy, Image, ImagePlus, Minus, Plus, Redo2, Undo2 } from 'lucide-react';
import { clipboardFiles } from '../../lib/core/clipboard-files';
import { processingMessage } from '../../lib/core/processing-error';
import { isMobileDevice } from '../../lib/core/device';
import { originalBaseName } from '../../lib/core/file-name';
import { circleCrop, isCircle } from '../../lib/tools/image/crop';
import { combineLayout, defaults } from '../../lib/tools/image/composition';
import type { CompositionRequest } from '../../lib/workers/image/composition';
import { useCompositionPreview } from './use-composition-preview';
import type { EditCommand, ToolProgress } from '../../lib/core/contracts';
import { activeCommands, createEditStack, hasUnexportedEdits, recordEdit, redo, undo, type EditStack } from '../../lib/core/edit-stack';
import { imageTools } from '../../lib/tools/image';
import { beautifyLayout, defaultBeautify, type BeautifyImage, type BeautifyOptions } from '../../lib/tools/image/beautify-options';
import { defaultCompression } from '../../lib/tools/image/compress-options';
import type { CompressionFile, OcrFile } from '../../lib/tools/image/context';
import { imageOcrId } from '../../lib/tools/image/ocr';
import { createImageOcrState } from '../../lib/tools/image/ocr-state';
import type { ImageAIResults } from '../../lib/tools/image/ai-results';
import type { Size } from '../../lib/tools/image/geometry';
import type { TextFont, TextShapeStyle } from '../../lib/tools/image/text-options';
import { useWatermark } from '../../lib/tools/image/use-watermark';
import type { WatermarkOptions } from '../../lib/tools/image/watermark-options';
import { canReuseEncoding, defaultConvertOptions, iconSizes, keepOriginalOptions, outputFormats, resolveOutput, transparencyWarning, type ConvertOptions } from '../../lib/tools/image/formats';
import { bmpBytes, formatBytes, formatDimensions, formatIconDimensions } from '../../lib/tools/image/size-estimate';
import { ImageWorkerClient } from '../../lib/workers/image-client';
import type { BeautifyDraftRequest, ImageExport, ImageInfo, ImageProgress, PreviewResult } from '../../lib/workers/image/types';
import { Button } from '../ui/button';
import { JobProgress } from '../ui/job-progress';
import { Notice } from '../ui/notice';
import { Toggle } from '../ui/toggle';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip';
import { FilesStrip } from './files-strip';
import { ExportDownload, ExportSummary } from './export-feedback';
import { ImageCanvasCard } from './image-canvas-card';
import { ImageComparison } from './image-comparison';
import { ImageDetails } from './image-details';
import { ImageExportSettings } from './image-export-settings';
import { SizeEstimator } from './output-estimate';
import { PreviewPanButton, PreviewPanHint } from './preview-pan';
import { usePreviewView } from './use-preview-view';
import { useBeautifyPreview } from './use-beautify-preview';
import { useObjectUrl } from './use-object-url';
import { WorkspaceShell } from './workspace-shell';
import { InlineWorkspaceProgress, WorkspacePreviewStage } from './workspace-progress';
import { PreviewToolbar, WorkspaceCard, WorkspaceTools } from './workspace-cards';
import { imageOptionTips } from '../../lib/tools/image/option-tips';
import { ConvertTargets } from './convert-targets';
import { convertTarget, updateExport } from '../../lib/tools/convert';
import { useToolSelection } from './use-tool-selection';

interface Entry {
  readonly id: string;
  readonly stack: EditStack;
  readonly svg?: File;
  readonly baseName?: string;
  readonly status: 'pending' | 'ready' | 'paused' | 'error';
  readonly info?: ImageInfo;
  readonly error?: string;
  readonly exportError?: string;
  readonly thumbnail?: Blob;
  readonly previewBlob?: Blob;
  readonly thumbnailStack?: EditStack;
  readonly output?: ConvertOptions;
  readonly estimate?: { stack: EditStack; key: string; bytes: number | null; exact?: boolean };
  readonly exported?: EditStack;
}

interface Preview {
  readonly id: string;
  readonly stack: EditStack;
  readonly result: PreviewResult;
}

interface ExportJob {
  readonly composition?: CompositionRequest;
  readonly kind: 'image' | 'zip';
  readonly entries: readonly Entry[];
  readonly direct?: boolean;
  readonly clipboardFallback?: boolean;
}

type CopyFeedback = { id: string } & (
  { status: 'copying' | 'copied' | 'large' } |
  { status: 'error'; message: string }
);

const clipboardImageType = 'image/png';
const largeClipboardImagePixels = 40_000_000;
const textInputTypes = ['text', 'search', 'email', 'url', 'tel', 'password', 'number'];
const inputFormats = '.jpg,.jpeg,.png,.webp,.avif,.gif,.heic,.heif,.bmp,.svg,image/svg+xml,image/jpeg,image/png,image/webp,image/avif,image/gif,image/heic,image/heif,image/bmp,image/x-ms-bmp';

function requestFor({ id, stack, baseName, output }: Entry) {
  return { id, original: stack.original, commands: activeCommands(stack), baseName, output: activeCommands(stack).some(isCircle) ? defaultConvertOptions : output };
}

function entryOutput(entry: Entry): ReturnType<typeof resolveOutput> | undefined {
  if (activeCommands(entry.stack).some(isCircle)) return defaultConvertOptions;
  return entry.info && resolveOutput(entry.info.format, entry.output ?? entry.info.conversion);
}

function fileEstimate(entry: Entry) {
  const { info, stack, estimate, thumbnailStack } = entry;
  const output = entryOutput(entry);
  if (!info || !output || thumbnailStack !== stack) return;
  if (canReuseEncoding(info.format, output, activeCommands(stack).some(command => command.toolId !== 'convert'))) {
    const bytes = output.keepMetadata ? stack.original.size : info.strippedBytes;
    if (bytes !== undefined) return { bytes, exact: true };
  }
  if (output.format === 'bmp') return { bytes: bmpBytes(info), exact: true };
  if (estimate?.stack === stack && estimate.key === JSON.stringify(output)) return estimate;
}

function fileExtension(entry: Entry) {
  const output = entryOutput(entry);
  if (output) return `.${outputFormats[output.format].extension}`;
  const name = entry.stack.original.name;
  return name.lastIndexOf('.') > 0 ? name.slice(name.lastIndexOf('.')) : '';
}

function fileName(entry: Entry) {
  return entry.baseName ? entry.baseName + fileExtension(entry) : (entry.svg ?? entry.stack.original).name;
}

function previewJob(upscale: boolean, update?: ImageProgress): ToolProgress {
  const rendered = update?.stage === 'Rendering preview';
  const step = rendered ? upscale ? 3 : 2 : update?.stage === 'Upscaling' ? 2 : 1;
  const message = rendered ? 'Rendering preview' : step === 2 ? 'Upscaling image' : 'Preparing image';
  return { message, step, totalSteps: upscale ? 3 : 2, tiles: update?.tiles, download: update?.download };
}

function exportJobProgress(zip: boolean, update?: ImageProgress): ToolProgress {
  const stage = update?.stage;
  const step = stage === 'Packaging' ? 4 : stage === 'Encoding' ? 3 : stage === 'Applying edits' || stage === 'Upscaling' ? 2 : 1;
  const message = step === 4 ? 'Packaging ZIP' : step === 3 ? 'Encoding image' : step === 2 ? 'Applying edits' : 'Preparing image';
  return { message, step, totalSteps: zip ? 4 : 3, tiles: update?.tiles, download: update?.download };
}

export function ImageWorkspace({ embedded, acceptJfif, tool, format: initialFormat, compressionFormat, markupKind, shape, blurEffect, adjustFilter }: LaunchProps<'image'> = {}) {
  const [activeTool, setActiveTool, requested, to] = useToolSelection(imageTools, tool);
  const targets = Object.keys(outputFormats) as (keyof typeof outputFormats)[];
  const format = convertTarget(to, targets) ?? initialFormat;
  const circleLink = shape === 'circle' || (requested === 'crop' && new URLSearchParams(window.location.search).get('shape') === 'circle');
  const [combine, setCombine] = useState(defaults);
  const [favicon, setFavicon] = useState(defaults);
  const kind = activeTool === 'combine' || activeTool === 'favicon' ? activeTool : undefined;
  const settings = kind === 'combine' ? combine : favicon;
  const watermark = useWatermark(activeTool === 'watermark');
  const [client] = useState(() => new ImageWorkerClient());
  const [estimator] = useState(() => new SizeEstimator());
  const [entries, setEntries] = useState<readonly Entry[]>([]);
  useOpenFiles(entries.length > 0);
  const [ocrState, setOcrState] = useState(createImageOcrState);
  const [textFonts, setTextFonts] = useState<readonly TextFont[]>([]);
  const addTextFont = useCallback((font: TextFont) => setTextFonts(fonts => [...fonts, font]), []);
  const [ocrFiles, setOcrFiles] = useState<readonly OcrFile[]>([]);
  const [selectedId, setSelectedId] = useState<string>();
  const [preview, setPreview] = useState<Preview>();
  const [previewProgress, setPreviewProgress] = useState<ImageProgress>();
  const [toolBusy, setToolBusy] = useState(false);
  const [applying, setApplying] = useState<{ base: EditStack; next: EditStack; batch?: EditCommand }>();
  const [exportJob, setExportJob] = useState<ExportJob>();
  const [exportProgress, setExportProgress] = useState<ImageProgress>();
  const [copyFeedback, setCopyFeedback] = useState<CopyFeedback>();
  const [download, setDownload] = useState<ImageExport & { file?: string }>();
  const [comparing, setComparing] = useState(false);
  const [split, setSplit] = useState(50);
  const [before, setBefore] = useState<{ key: string; blob: Blob }>();
  const [notice, setNotice] = useState('');
  const [exportError, setExportError] = useState('');
  const [exportWarnings, setExportWarnings] = useState<readonly string[]>([]);
  const [dismissedWarnings, setDismissedWarnings] = useState<ReadonlySet<string>>(() => new Set());
  const [fileAnnouncement, setFileAnnouncement] = useState('');
  const [stage, setStage] = useState<HTMLDivElement | null>(null);
  const stageId = useId();
  const [previewTarget, setPreviewTarget] = useState<HTMLDivElement | null>(null);
  const [adjustPreviewTarget, setAdjustPreviewTarget] = useState<HTMLDivElement | null>(null);
  const [adjustPreview, setAdjustPreview] = useState(false);
  const [draftSize, setDraftSize] = useState<Size>();
  const [beautifyDraft, setBeautifyDraft] = useState<BeautifyOptions>();
  const prepareBeautifyImage = useCallback((image: BeautifyImage) => client.prepareBeautifyImage(image), [client]);
  const changeBeautifyDraft = useCallback((options?: BeautifyOptions) => {
    setBeautifyDraft(options);
    if (options) {
      setCopyFeedback(undefined);
      setDownload(undefined);
      setNotice('');
      setExportError('');
      setExportWarnings([]);
    }
  }, []);
  const picker = useRef<HTMLInputElement>(null);
  const fileStrip = useRef<HTMLUListElement>(null);
  const copyNotice = useRef<HTMLDivElement>(null);

  const visibility = useFileVisibility(entries);
  const { visible } = visibility;
  const selected = visible.find((entry) => entry.id === selectedId) ?? visible[0];
  const selectedInfo = selected?.info;
  const activeId = selected?.id;
  const activeStack = selected?.stack;
  const watermarkCount = visible.filter(entry => entry.status === 'ready').length;
  const activeEdits = useMemo(() => activeStack ? activeCommands(activeStack) : [], [activeStack]);
  const beautifyHistory = activeStack?.commands.some(command => command.toolId === 'beautify') ?? false;
  const liveBeautify = beautifyDraft ?? (beautifyHistory ? undefined : defaultBeautify);
  const mobile = isMobileDevice();
  const completed = visible.filter((entry) => entry.status === 'ready');
  const compressionFiles = useMemo<CompressionFile[]>(() => activeTool === 'compress' ? visible.flatMap(entry =>
    entry.status === 'ready' && entry.info ? [{
      ...requestFor(entry), stack: entry.stack, format: entry.info.format, pixels: entry.info.width * entry.info.height,
      hasAlpha: entry.info.hasAlpha,
    }] : []) : [], [activeTool, visible]);
  if (ocrFiles.length !== completed.length ||
    completed.some(({ id, stack }, index) => ocrFiles[index].id !== id || ocrFiles[index].stack !== stack)) {
    setOcrFiles(completed.map(({ id, stack }) => ({ id, original: stack.original, commands: activeCommands(stack), stack })));
  }
  const ocrPending = visible.some(entry => entry.status === 'pending');
  const selectionIndex = selected ? entries.indexOf(selected) : -1;
  const shownPreview = preview?.id === selected?.id ? preview : undefined;
  const previewIsCurrent = Boolean(shownPreview && shownPreview.stack === selected?.stack);
  const shouldPreviewSelection = selected?.status === 'pending' || (selected?.status === 'ready' && !previewIsCurrent);
  const copying = copyFeedback?.status === 'copying';
  const jobsLocked = Boolean(exportJob) || toolBusy || copying;
  const work = jobsLocked ? undefined : shouldPreviewSelection ? selected : entries.find((entry) => entry.status === 'pending');
  const activeApply = applying && work?.stack === applying.next ? applying : undefined;
  const workspaceLocked = jobsLocked || Boolean(activeApply);
  const copyEntry = entries.find(({ id }) => id === copyFeedback?.id);
  const copyStatus = copyEntry ? copyFeedback?.status : undefined;
  const canCopy = !jobsLocked && !work;
  const canCopySelected = !kind && canCopy && selected?.status === 'ready' && previewIsCurrent;
  const previewUrl = useObjectUrl(shownPreview?.result.blob);
  const mapping = shownPreview?.result.mapping;
  const comparisonKey = selected && mapping ? JSON.stringify([selected.id, mapping]) : undefined;
  const styleRequest = useMemo<BeautifyDraftRequest | undefined>(() =>
    activeTool === 'beautify' && activeId && selectedInfo && liveBeautify && previewIsCurrent
      ? { id: activeId, commands: activeEdits, size: selectedInfo, options: { ...liveBeautify, mobile } }
      : undefined, [activeTool, activeId, selectedInfo, liveBeautify, previewIsCurrent, activeEdits, mobile]);
  const refreshPreview = useCallback(() => setPreview(undefined), []);
  const stylePreview = useBeautifyPreview(client, styleRequest, jobsLocked || Boolean(work), refreshPreview);
  const draftHasAlpha = stylePreview?.request === styleRequest ? stylePreview?.hasAlpha : undefined;
  const stylePending = Boolean(styleRequest && stylePreview?.request !== styleRequest && !jobsLocked);
  const styleUrl = useObjectUrl(stylePreview?.blob);
  const styleSize = stylePreview?.blob && beautifyLayout(stylePreview.request.size, stylePreview.request.options).size;
  const comparingAdjustment = activeTool === 'adjust' && adjustPreview && previewIsCurrent;
  const originalComparisonUrl = useObjectUrl(!comparingAdjustment && !styleRequest && comparing && previewIsCurrent && selected?.stack.cursor &&
    before?.key === comparisonKey ? before?.blob : undefined);
  const comparisonUrl = comparingAdjustment && comparing ? previewUrl : originalComparisonUrl;
  const composition = useMemo<CompositionRequest | undefined>(() => {
    if (!kind || !selected?.info || selected.status !== 'ready') return;
    const sources = kind === 'combine' ? visible : [selected];
    if (kind === 'combine' && (sources.length < 2 || sources.some(entry => entry.status !== 'ready'))) return;
    return { kind, settings, output: resolveOutput(selected.info.format, selected.output ?? selected.info.conversion),
      files: sources.map(entry => ({ ...requestFor(entry), previewBlob: entry.thumbnailStack === entry.stack ? entry.previewBlob : undefined,
        size: { width: entry.info!.width, height: entry.info!.height } })) };
  }, [visible, kind, selected, settings]);
  const layout = composition?.kind === 'combine' ? combineLayout(composition.files.map(file => file.size), settings) : undefined;
  const draft = useCompositionPreview(composition);
  const combinedUrl = useObjectUrl(layout ? draft?.blob : undefined);
  const compositionContext = kind && {
    kind, settings, layout, ids: visible.map(entry => entry.id), hasHidden: visible.length < entries.length, icons: draft?.icons, error: draft?.error,
    change: kind === 'combine' ? setCombine : setFavicon,
  } as const;
  const previewSize = shownPreview?.result.info;
  const canvasSize = (combinedUrl && layout) || (styleUrl && styleSize) || (previewSize && !comparisonUrl ? draftSize ?? previewSize : previewSize);
  const drawingTool = activeTool === 'blur' || activeTool === 'crop' || activeTool === 'markup';
  const viewport = usePreviewView(stage, canvasSize, selected?.id, {
    onSwipe: entries.length > 1 ? selectAdjacent : undefined,
    drawing: drawingTool && !comparisonUrl && previewIsCurrent,
  });
  const resumeDrawing = () => viewport.setPanTool(false);
  const comparisonOriginal = selected?.stack.original;
  const beforeKey = before?.key;
  const comparisonPending = Boolean(!comparingAdjustment && !styleRequest && comparing && previewIsCurrent && !jobsLocked && !work &&
    comparisonKey && beforeKey !== comparisonKey);
  const selectedOutput = selected && entryOutput(selected);
  const exportEntry = useMemo(() => {
    if (!selected || !selected.info || !styleRequest) return selected;
    const { options, size } = styleRequest;
    return {
      ...selected,
      stack: recordEdit(selected.stack, { toolId: 'beautify', options }),
      info: {
        ...selected.info, ...beautifyLayout(size, options).size,
        hasAlpha: draftHasAlpha ?? (options.background === 'transparent' || options.background === 'custom-image'),
        conversion: defaultConvertOptions,
      },
    };
  }, [draftHasAlpha, selected, styleRequest]);
  const forcedPng = kind === 'combine' ? settings.transparent : activeEdits.some(isCircle);
  const exportInfo = exportEntry?.info;
  const exportOutput = exportEntry && entryOutput(exportEntry);
  const selectionWarning = !kind && exportInfo?.hasAlpha && exportOutput && !outputFormats[exportOutput.format].alpha
    ? transparencyWarning(exportOutput) : '';
  const warnings = [...new Set([selectionWarning, ...exportWarnings])].filter(warning => warning && !dismissedWarnings.has(warning));
  const lastBeautify = activeEdits.findLastIndex(command => command.toolId === 'beautify');
  const lastComposition = activeEdits.findLastIndex(command =>
    isCircle(command) || command.toolId === 'beautify' || command.toolId === 'text' || command.toolId === 'markup' ||
    command.toolId === 'adjust' || command.toolId === 'watermark');
  const backgroundRevision = activeEdits[lastComposition];
  const aiResults = useMemo<ImageAIResults>(() => ({}), [activeId, backgroundRevision]);
  const editKey = useMemo(() => JSON.stringify(activeEdits), [activeEdits]);
  const backgroundSource = useCallback(async (signal: AbortSignal, report: (update: ToolProgress) => void) => {
    if (!activeId || !activeStack || lastComposition < 0) throw new Error('Select an image to remove its background.');
    signal.throwIfAborted();
    const abort = () => client.stop();
    signal.addEventListener('abort', abort, { once: true });
    try {
      report({ message: 'Preparing the edited image', step: 1, totalSteps: 3 });
      const { blob } = await client.run((worker, progress) => worker.exportImage({
        id: activeId, original: activeStack.original, commands: activeEdits.slice(0, lastComposition + 1), format: 'png',
      }, progress), () => {});
      signal.throwIfAborted();
      return blob;
    } finally {
      signal.removeEventListener('abort', abort);
    }
  }, [activeId, activeStack, activeEdits, lastComposition, client]);
  const shapeText = useCallback((style: TextShapeStyle) => client.shapeText(style), [client]);
  const renderWatermarkDraft = useCallback((options: WatermarkOptions) => activeId
    ? client.renderWatermarkDraft({ id: activeId, commands: activeEdits, options }) : Promise.resolve(undefined), [activeId, activeEdits, client]);
  const prepareWatermarkLogo = useCallback((file: File) => client.prepareWatermarkLogo(file), [client]);
  const renderDraft = useCallback(async (command?: EditCommand) => {
    if (activeId && activeStack) {
      if (command) return client.renderDraft({ id: activeId, commands: [...activeEdits, command] });
      return client.renderAdjustSource({ id: activeId, commands: activeEdits });
    }
  }, [activeId, activeStack, activeEdits, client]);
  const preparePreview = useCallback(async (command: EditCommand, signal: AbortSignal, report: (update: ToolProgress) => void) => {
    if (!activeId || !activeStack) throw new Error('Select an image before applying this edit.');
    signal.throwIfAborted();
    const abort = () => client.stop();
    signal.addEventListener('abort', abort, { once: true });
    try {
      const request = {
        id: activeId, original: activeStack.original, commands: [...activeCommands(activeStack), command],
      };
      if (command.toolId === 'adjust') {
        await client.run((worker, progress) => worker.prepareAdjustment(request, progress), update => report({
          message: update.detail ?? (update.stage === 'Decoding' ? 'Preparing full-resolution image' : 'Applying adjustments'),
          step: update.stage === 'Decoding' ? 1 : 2, totalSteps: 2, tiles: update.tiles, download: update.download,
        }));
      } else {
        await client.run((worker, progress) => worker.renderPreview(request, progress),
          update => report(previewJob(command.toolId === 'upscale', update)));
      }
      signal.throwIfAborted();
    } finally {
      signal.removeEventListener('abort', abort);
    }
  }, [activeId, activeStack, client]);
  const toolsDisabled = !previewIsCurrent || selected?.status !== 'ready' || jobsLocked || Boolean(work);

  useEffect(() => {
    if (comparingAdjustment || styleRequest || !comparing || !previewIsCurrent || jobsLocked || work || !activeId || !comparisonOriginal ||
        !comparisonKey || beforeKey === comparisonKey || !mapping) return;
    let current = true;
    client.renderComparison({ id: activeId, original: comparisonOriginal, mapping }).then(blob => {
      if (current && blob) setBefore({ key: comparisonKey, blob });
    }, () => {
      if (current) {
        setComparing(false);
        setExportError('Could not show the original. Try Compare again.');
      }
    });
    return () => { current = false; };
  }, [activeId, beforeKey, client, comparing, comparingAdjustment, comparisonKey, comparisonOriginal, jobsLocked, mapping, previewIsCurrent, styleRequest, work]);

  const updateEntry = useCallback((id: string, update: Partial<Entry>) => {
    setEntries((current) => current.map((entry) => entry.id === id ? { ...entry, ...update } : entry));
  }, []);

  useEffect(() => {
    setBefore(undefined);
    if (activeId) client.retainPreview(activeId);
    else client.stop();
  }, [activeId, client]);

  const workId = work?.id;
  const workStack = work?.stack;
  const workThumbnail = work?.thumbnail;
  const workThumbnailStack = work?.thumbnailStack;
  const workBatch = activeApply?.batch;
  const workApplyBase = activeApply?.base;
  useEffect(() => {
    if (!workId || !workStack) return;
    let pending = true;
    const request = {
      id: workId, original: workStack.original, commands: activeCommands(workStack),
      cache: shouldPreviewSelection, thumbnail: workThumbnailStack !== workStack,
    };
    setPreviewProgress(undefined);
    let started = false;
    const render = () => {
      if (isSvg(workStack.original)) {
        const svg = workStack.original;
        void rasterizeSvg(svg).then(async frame => {
          if (!pending) return;
          started = true;
          const png = await client.run(worker => worker.encodeSvgPixels(transfer(frame, [frame.data.buffer])), () => {});
          const file = new File([png], originalBaseName(svg.name) + '.png', { type: 'image/png' });
          if (!pending) return;
          pending = false;
          updateEntry(workId, { stack: createEditStack(file), svg });
        }).catch(error => {
          if (!pending) return;
          pending = false;
          updateEntry(workId, { status: 'error', error: processingMessage(error) });
        });
        return;
      }
      started = true;
      void client.run((worker, progress) => worker.renderPreview(request, progress), progress => {
        if (pending) setPreviewProgress(progress);
      }).then(result => {
        if (!pending) return;
        pending = false;
        if (shouldPreviewSelection) setPreview({ id: workId, stack: workStack, result });
        const update = { status: 'ready', info: result.info, previewBlob: result.blob, thumbnail: result.thumbnail ?? workThumbnail,
          thumbnailStack: result.thumbnail ? workStack : workThumbnailStack, error: undefined } as const;
        if (workBatch) {
          // The selected preview can still be canceled until it finishes. Commit the batch only after it succeeds.
          setEntries(current => current.map(entry => entry.id === workId ? { ...entry, ...update }
            : entry.status === 'ready' && !visibility.hidden.has(entry.id) ? { ...entry, stack: recordEdit(entry.stack, workBatch), exportError: undefined } : entry));
          setCopyFeedback(undefined);
        } else updateEntry(workId, update);
        setApplying(previous => previous?.next === workStack ? undefined : previous);
      }, (error: unknown) => {
        if (!pending) return;
        pending = false;
        if (workBatch && workApplyBase) {
          updateEntry(workId, { stack: workApplyBase });
          setExportError(processingMessage(error, 'Could not apply the watermark. Try again.'));
        } else updateEntry(workId, { status: 'error', error: processingMessage(error) });
        setApplying(previous => previous?.next === workStack ? undefined : previous);
      });
    };
    // Coalesce history changes before rendering a new preview and file tile.
    const timer = workThumbnail && request.thumbnail ? window.setTimeout(render, 120) : undefined;
    if (timer === undefined) render();
    return () => {
      if (!pending) return;
      pending = false;
      window.clearTimeout(timer);
      if (started) client.stop();
    };
  }, [client, visibility.hidden, shouldPreviewSelection, updateEntry, workApplyBase, workBatch, workId, workStack, workThumbnail, workThumbnailStack]);

  const estimateEntry = jobsLocked || kind ? undefined : [selected, ...completed].find(entry =>
    entry?.status === 'ready' && entry.thumbnail && entry.thumbnailStack === entry.stack && !fileEstimate(entry));
  const estimateId = estimateEntry?.id;
  const estimateStack = estimateEntry?.stack;
  const estimateInfo = estimateEntry?.info;
  const estimateKey = estimateEntry && JSON.stringify(entryOutput(estimateEntry));
  const estimatePreview = estimateEntry && (shownPreview && shownPreview.stack === estimateStack ? shownPreview.result.blob : estimateEntry.thumbnail);
  useEffect(() => {
    if (!estimateId || !estimateStack || !estimateInfo || !estimateKey || !estimatePreview) return;
    const output: NonNullable<ReturnType<typeof entryOutput>> = JSON.parse(estimateKey);
    const size = { width: estimateInfo.width, height: estimateInfo.height };
    const commands = activeCommands(estimateStack);
    // Expensive edits reuse the bounded preview for estimates.
    const measurePng = output.format === 'png' && !commands.some(command =>
      command.toolId === 'upscale' || command.toolId === 'remove-background' || command.toolId === 'beautify' ||
      command.toolId === 'text' || command.toolId === 'markup' || command.toolId === 'adjust' || command.toolId === 'watermark');
    const measurement = measurePng ? new ImageWorkerClient() : undefined;
    let active = true;
    const timer = window.setTimeout(async () => {
      let bytes: number | null = null;
      if (measurement) {
        try {
          const result = await measurement.run((worker, report) => worker.exportImage({
            id: estimateId, original: estimateStack.original, commands, output,
          }, report), () => {});
          bytes = result.blob.size;
        } catch {
          // Sample the preview if full-resolution encoding fails.
        } finally {
          measurement.stop();
        }
      }
      if (!active) return;
      const exact = bytes !== null;
      if (!exact) bytes = await estimator.estimate({ preview: estimatePreview, output, size }, JSON.stringify({ output, size })).catch(() => null);
      if (active) updateEntry(estimateId, { estimate: { stack: estimateStack, key: estimateKey, bytes, exact } });
    }, 350);
    return () => {
      active = false;
      window.clearTimeout(timer);
      measurement?.stop();
    };
  }, [estimateId, estimateInfo, estimateKey, estimatePreview, estimateStack, estimator, updateEntry]);

  useEffect(() => {
    if (!exportJob) return;
    let pending = true;
    const progress = (update: ImageProgress) => {
      if (!pending) return;
      setExportProgress(update);
    };
    const finish = (result: ImageExport | undefined, error = '') => {
      if (!pending) return;
      pending = false;
      if (result) trackExport('image', activeTool, (exportJob.entries[0].svg ?? exportJob.entries[0].stack.original).name, result.name);
      setDownload(result && { ...result, file: exportJob.direct ? exportJob.entries[0].id : undefined });
      if (result && exportJob.clipboardFallback) setNotice('Clipboard unavailable. PNG ready to save.');
      setExportError(error);
      setExportJob(undefined);
      setExportProgress(undefined);
    };
    const request = exportJob.composition;
    if (request) {
      client.run((worker, report) => worker.compose(request, report), progress)
        .then(result => finish(result), error => finish(undefined, processingMessage(error)));
    } else if (exportJob.kind === 'image') {
      const entry = exportJob.entries[0];
      client.run((worker, report) => worker.exportImage(requestFor(entry), report), progress).then(
        (result) => {
          if (pending) updateEntry(entry.id, { exported: entry.stack });
          finish(result);
        },
        (error: unknown) => {
          if (pending) updateEntry(entry.id, { exportError: processingMessage(error) });
          finish(undefined, 'Could not export this image. See the file for details.');
        },
      );
    } else {
      const requests = exportJob.entries.map(requestFor);
      client.run((worker, report) => worker.exportZip(requests, report), progress).then(
        ({ blob, failures }) => {
          if (!pending) return;
          for (const failure of failures) updateEntry(failure.id, { exportError: failure.message });
          if (blob) for (const entry of exportJob.entries) {
            if (!failures.some(failure => failure.id === entry.id)) updateEntry(entry.id, { exported: entry.stack });
          }
          finish(
            blob ? { blob, name: 'filekit-images.zip' } : undefined,
            failures.length ? `${failures.length} ${failures.length === 1 ? 'image could' : 'images could'} not be exported. See the files for details.` : '',
          );
        },
        (error: unknown) => finish(undefined, processingMessage(error)),
      );
    }
    return () => {
      if (!pending) return;
      pending = false;
      client.stop();
    };
  }, [client, exportJob, updateEntry]);

  useEffect(() => () => { client.stop(); estimator.stop(); }, [client, estimator]);
  useEffect(() => { if (jobsLocked) estimator.stop(); }, [estimator, jobsLocked]);
  useEffect(() => {
    if (copyStatus === 'large' || copyStatus === 'error') copyNotice.current?.scrollIntoView({ block: 'nearest' });
  }, [copyFeedback, copyStatus]);

  const addFiles = useCallback((files: readonly File[], selectAdded = false) => {
    if (!files.length) return;
    const added = files.map((file): Entry => ({
      id: crypto.randomUUID(), stack: createEditStack(file), output: format ? { ...keepOriginalOptions, format } : undefined, status: 'pending',
    }));
    setEntries((current) => [...current, ...added]);
    setSelectedId((current) => selectAdded ? added[0].id : current ?? added[0].id);
    setDownload(undefined);
    setNotice('');
    setExportError('');
    setExportWarnings([]);
    return added[0].id;
  }, [format]);
  useIntakeFiles('image', workspaceLocked, (files, tool) => {
    addFiles(files);
    if (tool === imageOcrId) setActiveTool(tool);
  });

  function remove(entry: Entry) {
    const index = entries.indexOf(entry);
    setEntries(entries.filter(({ id }) => id !== entry.id));
    setOcrState(previous => {
      if (!previous.records.has(entry.id) && !previous.areas.has(entry.id)) return previous;
      const records = new Map(previous.records);
      const areas = new Map(previous.areas);
      records.delete(entry.id);
      areas.delete(entry.id);
      return { ...previous, records, areas };
    });
    setCopyFeedback(previous => previous?.id === entry.id ? undefined : previous);
    if (entry.id === selected?.id) setSelectedId(entries[index + 1]?.id ?? entries[index - 1]?.id);
    if (entry.id === preview?.id) setPreview(undefined);
    const nextId = entries[index + 1]?.id ?? entries[index - 1]?.id;
    requestAnimationFrame(() => {
      const next = nextId && fileStrip.current?.querySelector<HTMLButtonElement>(`[data-file-id="${nextId}"] .select-file`);
      if (next) next.focus();
      else document.querySelector<HTMLButtonElement>('.empty-picker')?.focus();
    });
    setDownload(undefined);
    setNotice('');
    setExportError('');
    setExportWarnings([]);
  }

  const edit = useCallback((entry: Entry, stack: EditStack) => {
    if (stack === entry.stack) return;
    updateEntry(entry.id, { stack, exportError: undefined });
    setCopyFeedback(previous => previous?.id === entry.id ? undefined : previous);
    setDownload(undefined);
    setNotice('');
    setExportError('');
    setExportWarnings([]);
  }, [updateEntry]);

  const copyImage = useCallback(async (entry: Entry, allowLarge = false) => {
    if (!canCopy || entry.status !== 'ready' || !entry.info) return;
    const { id, info } = entry;
    const beautified = activeCommands(entry.stack).some(command => command.toolId === 'beautify');
    function downloadPng(encoded?: ImageExport) {
      setCopyFeedback(undefined);
      setExportError('');
      setExportWarnings([]);
      if (encoded) trackExport('image', activeTool, entry.stack.original.name, encoded.name);
      setDownload(encoded);
      setNotice(encoded ? 'Clipboard unavailable. PNG ready to save.' : '');
      if (!encoded) setExportJob({ kind: 'image', entries: [{ ...entry, output: defaultConvertOptions }], clipboardFallback: true });
    }
    if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined' ||
        ClipboardItem.supports?.(clipboardImageType) === false) {
      if (beautified) downloadPng();
      else setCopyFeedback({ id, status: 'error', message: 'This browser does not support copying images to the clipboard.' });
      return;
    }
    if (!allowLarge && info.width * info.height > largeClipboardImagePixels) {
      setCopyFeedback({ id, status: 'large' });
      return;
    }

    setCopyFeedback({ id, status: 'copying' });
    let encodeFailed = false;
    let encoded: ImageExport | undefined;
    try {
      // Safari requires write() in the click or key event, before the worker can return a blob.
      let provideBlob!: (blob: Promise<Blob>) => void;
      const png = new Promise<Blob>(resolve => { provideBlob = resolve; });
      let clipboardBlocked = false;
      const write = navigator.clipboard.write([new ClipboardItem({ [clipboardImageType]: png })]).catch((error: unknown) => {
        clipboardBlocked = true;
        throw error;
      });
      const blob = Promise.resolve().then(async () => {
        if (clipboardBlocked) throw new Error('Clipboard access was blocked.');
        try {
          encoded = await client.run((worker, progress) =>
            worker.exportImage({ ...requestFor(entry), format: 'png' }, progress), () => {});
          return encoded.blob;
        } catch (error) {
          encodeFailed = true;
          throw error;
        }
      });
      provideBlob(blob);
      // Keep the shared worker locked until encoding settles, even if the browser rejects the write first.
      const results = await Promise.allSettled([blob, write]);
      const failure = results.find(result => result.status === 'rejected');
      if (failure) throw failure.reason;
      setCopyFeedback({ id, status: 'copied' });
    } catch {
      if (beautified && !encodeFailed) {
        downloadPng(encoded);
        return;
      }
      setCopyFeedback({ id, status: 'error', message: encodeFailed
        ? 'Could not prepare a PNG for the clipboard.'
        : 'Clipboard access was blocked or the image could not be written. Check your browser permissions.' });
    }
  }, [canCopy, client]);

  useLayoutEffect(() => {
    const paste = (event: ClipboardEvent) => {
      if (event.defaultPrevented || workspaceLocked) return;
      const images = clipboardFiles(event.clipboardData).filter(file => fileCategory(file) === 'image');
      if (!images.length) return;
      event.preventDefault();
      if (activeTool !== 'beautify' && activeTool !== 'text' && activeTool !== 'markup' && activeTool !== 'watermark') setActiveTool(imageOcrId);
      setSelectedId(addFiles(images));
      setComparing(false);
      viewport.setPanTool(false);
    };
    const keydown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || (!event.metaKey && !event.ctrlKey) || event.altKey || workspaceLocked) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest('textarea, [role="textbox"]'))) return;
      const key = event.key.toLowerCase();
      if (key === 'c' && !event.shiftKey && canCopySelected && exportEntry) {
        if (target instanceof HTMLInputElement && textInputTypes.includes(target.type)) return;
        event.preventDefault();
        if (!event.repeat) void copyImage(exportEntry);
        return;
      }
      if (target instanceof HTMLInputElement) return;
      if (key === 'o') {
        event.preventDefault();
        picker.current?.click();
      }
      if (!selected || selected.status !== 'ready' || !previewIsCurrent) return;
      if (key === 'z' || key === 'y') {
        event.preventDefault();
        edit(selected, event.shiftKey || key === 'y' ? redo(selected.stack) : undo(selected.stack));
      }
    };
    window.addEventListener('paste', paste);
    window.addEventListener('keydown', keydown);
    return () => {
      window.removeEventListener('paste', paste);
      window.removeEventListener('keydown', keydown);
    };
  }, [activeTool, addFiles, canCopySelected, copyImage, edit, exportEntry, workspaceLocked, previewIsCurrent, selected, setActiveTool, viewport.setPanTool]);

  function selectAdjacent(direction: number) {
    const next = entries[selectionIndex + direction];
    if (next && !workspaceLocked) {
      if (visibility.hidden.has(next.id)) visibility.toggle(next.id);
      selectFile(next.id);
    }
  }

  function selectFile(id: string) {
    if (selected?.id !== id) setExportWarnings([]);
    setSelectedId(id);
  }

  function renameFile(entry: Entry, baseName: string) {
    updateEntry(entry.id, { baseName, exportError: undefined });
    setDownload(undefined);
    setNotice('');
    setExportError('');
    setExportWarnings([]);
    setFileAnnouncement(`Renamed to ${baseName}${fileExtension(entry)}.`);
  }

  function moveFile(id: string, destination: number) {
    const index = entries.findIndex(entry => entry.id === id);
    if (jobsLocked || index < 0 || destination < 0 || destination >= entries.length || index === destination) return;
    const moved = entries[index];
    setEntries(current => {
      const next = current.filter(entry => entry.id !== id);
      const currentEntry = current.find(entry => entry.id === id);
      if (!currentEntry) return current;
      next.splice(destination, 0, currentEntry);
      return next;
    });
    setDownload(undefined);
    setNotice('');
    setExportError('');
    setExportWarnings([]);
    setFileAnnouncement(`${fileName(moved)} moved to position ${destination + 1} of ${entries.length}.`);
  }

  function startExport(kind: ExportJob['kind'], files: readonly Entry[], direct = false) {
    const outputFiles = files.map(entry => exportEntry?.id === entry.id ? exportEntry : entry);
    setCopyFeedback(undefined);
    setDownload(undefined);
    setNotice('');
    setExportError('');
    setExportWarnings(outputFiles.flatMap(entry => {
      const output = entryOutput(entry);
      return entry.info?.hasAlpha && output && !outputFormats[output.format].alpha ? [transparencyWarning(output)] : [];
    }));
    setExportProgress(undefined);
    setEntries((current) => current.map((entry) => (
      entry.exportError && files.some(({ id }) => id === entry.id) ? { ...entry, exportError: undefined } : entry
    )));
    setExportJob({ kind, entries: outputFiles, direct });
  }

  function cancelPreview(entry: Entry) {
    updateEntry(entry.id, { status: 'paused' });
  }

  const previewUpdate = work && previewJob(activeCommands(work.stack).some(command => command.toolId === 'upscale'),
    previewProgress?.id === work.id ? previewProgress : undefined);
  const applyJob = activeApply && work && previewUpdate ? {
    update: previewUpdate, label: 'Tool progress', cancelLabel: 'Cancel edit',
    cancel: () => {
      setApplying(undefined);
      updateEntry(work.id, { stack: activeApply.base });
      setNotice('Edit canceled.');
    },
  } : undefined;
  const exportFeedback = exportJob && {
    update: exportJobProgress(exportJob.kind === 'zip', exportProgress),
    label: 'Export progress', statusClass: 'job-status', cancelLabel: 'Cancel export',
    file: exportProgress ?? { index: 1, total: exportJob.entries.length },
    cancel: () => {
      setExportJob(undefined);
      setExportProgress(undefined);
      setNotice('Export canceled.');
    },
  };

  const exportSettings = {
    combined: kind === 'combine', info: exportInfo, stack: exportEntry?.stack,
    value: exportEntry?.output ?? exportInfo?.conversion ?? (format ? { ...keepOriginalOptions, format } : keepOriginalOptions),
    disabled: toolsDisabled,
    onChange(output: ConvertOptions) {
      if (!selected) return;
      setEntries(current => updateExport(current, visibility.hidden, selected.id, activeTool === 'convert',
        entry => ({ ...entry, output, exportError: undefined })));
      setDownload(undefined);
      setNotice('');
      setExportError('');
      setExportWarnings([]);
    },
  };
  const convertPanel = forcedPng ? <p>PNG · Transparent background</p> :
    <ImageExportSettings {...exportSettings} targets={<ConvertTargets tip={imageOptionTips.convert.format}
      inputs={completed.flatMap(entry => entry.info ? [entry.svg ? 'svg' : entry.info.format] : [])} formats={targets} limit={5}
      value={exportSettings.value.format} onChange={format => exportSettings.onChange({ ...exportSettings.value, format })} />} />;

  return (
    <WorkspaceShell embedded={embedded} title={embedded ? 'Images' : 'Private image tools'} description="Edit, convert, and enhance images" icon={Image}
      locked={workspaceLocked} onFiles={addFiles}
      picker={<input ref={picker} aria-label="Image files" type="file" multiple accept={acceptJfif ? '.jfif,' + inputFormats : inputFormats} hidden
        onChange={event => { addFiles(Array.from(event.currentTarget.files ?? [])); event.currentTarget.value = ''; }} />}>
        <ImageCanvasCard stageId={stageId}
          onClick={selected ? undefined : event => {
            if (!(event.target as HTMLElement).closest('button')) picker.current?.click();
          }}>
          {previewUrl && <PreviewToolbar>
            <div className="zoom-controls" role="group" aria-label="Preview zoom">
              <Button type="button" variant="outline" size="sm" aria-pressed={viewport.atFit} onClick={viewport.reset}>Fit</Button>
              <Button type="button" variant="outline" size="icon-sm" aria-label="Zoom out" title="Zoom out" onClick={() => viewport.zoom(0.8)}><Minus aria-hidden /></Button>
              <output aria-label="Zoom percentage">{viewport.percent}%</output>
              <Button type="button" variant="outline" size="icon-sm" aria-label="Zoom in" title="Zoom in" onClick={() => viewport.zoom(1.25)}><Plus aria-hidden /></Button>
              <Button type="button" variant="outline" size="sm" aria-pressed={viewport.atActualSize} onClick={viewport.actual}>100%</Button>
              <PreviewPanButton active={viewport.panTool} onChange={viewport.setPanTool} />
            </div>
            <div className="preview-controls">
              <Toggle size="sm" variant="outline" pressed={Boolean(!styleRequest && comparing && (comparingAdjustment || selected?.stack.cursor))}
                disabled={Boolean(kind) || !previewIsCurrent || (!comparingAdjustment && !selected?.stack.cursor) || jobsLocked || Boolean(styleRequest)}
                onPressedChange={setComparing} aria-label="Compare">
                <Columns2 aria-hidden /> Compare
              </Toggle>
              <div className="history-buttons" role="group" aria-label="Edit history">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button variant="outline" size="icon-sm" aria-label="Undo" disabled={!previewIsCurrent || !selected?.stack.cursor || jobsLocked}
                      onClick={() => selected && edit(selected, undo(selected.stack))}><Undo2 aria-hidden /></Button>
                  </TooltipTrigger>
                  <TooltipContent>Undo (Ctrl/⌘ Z)</TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button variant="outline" size="icon-sm" aria-label="Redo" disabled={!previewIsCurrent || !selected || selected.stack.cursor >= selected.stack.commands.length || jobsLocked}
                      onClick={() => selected && edit(selected, redo(selected.stack))}><Redo2 aria-hidden /></Button>
                  </TooltipTrigger>
                  <TooltipContent>Redo (Ctrl/⌘ Shift Z)</TooltipContent>
                </Tooltip>
              </div>
            {entries.length > 1 && (
              <div className="preview-navigation">
                <Button variant="ghost" size="icon-sm" aria-label="Previous image" title="Previous image" disabled={selectionIndex <= 0 || jobsLocked} onClick={() => selectAdjacent(-1)}>
                  <ChevronLeft size={19} aria-hidden />
                </Button>
                <span>{selectionIndex + 1} / {entries.length}</span>
                <Button variant="ghost" size="icon-sm" aria-label="Next image" title="Next image" disabled={selectionIndex >= entries.length - 1 || jobsLocked} onClick={() => selectAdjacent(1)}>
                  <ChevronRight size={19} aria-hidden />
                </Button>
              </div>
            )}
            </div>
          </PreviewToolbar>}
          <WorkspacePreviewStage>
          <div
            ref={setStage}
            id={stageId}
            className={`preview-stage ${previewUrl ? 'checkerboard is-loaded' : ''} ${comparisonUrl ? 'is-comparing' : ''} ${viewport.panning ? 'is-panning' : ''} ${viewport.panTool ? 'is-pan-tool' : ''}`}
            aria-busy={Boolean(selected && selected.id === work?.id) || stylePending}
            data-zoom={viewport.view.scale}
          >
            {!selected && (
              <button type="button" className="empty-state empty-picker" onClick={() => picker.current?.click()}>
                <span className="empty-icon"><ImagePlus size={30} aria-hidden /></span>
                <strong>Drop images here</strong>
                <span><b>Choose files</b> or paste an image</span>
                <small>JPG, PNG, WebP, AVIF, GIF, HEIC{activeTool === imageOcrId ? ', BMP' : ''}</small>
              </button>
            )}
            {selected && previewUrl && shownPreview && (
              <div ref={setPreviewTarget} className="preview-plane" style={{
                transform: viewport.view.scale === 1 && viewport.view.x === 0 && viewport.view.y === 0
                  ? undefined : `translate(${viewport.view.x}px, ${viewport.view.y}px) scale(${viewport.view.scale})`,
              }}>
                <ImageComparison name={combinedUrl ? 'combined images' : fileName(selected)} editedUrl={combinedUrl ?? styleUrl ?? previewUrl} originalUrl={comparisonUrl}
                  livePreview={Boolean(styleUrl) || comparingAdjustment} fitOriginal={!comparingAdjustment && lastBeautify >= 0}
                  adjustPreviewRef={activeTool === 'adjust' ? setAdjustPreviewTarget : undefined}
                  width={combinedUrl && layout ? layout.width : styleUrl && styleSize ? styleSize.width : shownPreview.result.info.width}
                  height={combinedUrl && layout ? layout.height : styleUrl && styleSize ? styleSize.height : shownPreview.result.info.height}
                  position={split} onPositionChange={setSplit} />
              </div>
            )}
            {selected && !previewUrl && selected.status === 'paused' && (
              <div className="empty-state">
                <p>Preview canceled.</p>
                <Button variant="outline" onClick={() => updateEntry(selected.id, { status: 'pending' })}>Retry preview</Button>
              </div>
            )}
            {selected && !previewUrl && selected.status === 'error' && <p className="preview-error">Could not open image.</p>}
            {selected && !previewUrl && selected.status !== 'error' && selected.status !== 'paused' && (
              <p>Preparing image…</p>
            )}
            {selected && previewUrl && selected.status === 'paused' && (
              <Button variant="outline" className="retry-overlay" onClick={() => updateEntry(selected.id, { status: 'pending' })}>Retry preview</Button>
            )}
            {viewport.panHint && <PreviewPanHint text={viewport.panHint} />}
          </div>
          </WorkspacePreviewStage>
          {comparisonPending && <JobProgress label="Comparison progress"
            update={{ message: 'Preparing the original preview', step: 1, totalSteps: 1 }} />}
          {stylePreview?.error && <Notice variant="error">{stylePreview.error}</Notice>}
          {work && previewUpdate && !applyJob && <>
            <JobProgress key={work.id} update={previewUpdate} label="Preview progress" statusClass="job-status" />
            <Button variant="outline" onClick={() => cancelPreview(work)}>Cancel preview</Button>
          </>}
          {previewUrl && selected && selectedInfo && <div className="preview-footer">
            <div className="preview-facts">
              <p><span className="preview-dimensions">{formatDimensions(layout ?? selectedInfo)}</span>
                {layout ? ' · ' + visible.length + ' images' : ' · ' + formatBytes((selected.svg ?? selected.stack.original).size)}</p>
              <ImageDetails info={selectedInfo} svg={Boolean(selected.svg)} />
            </div>
          </div>}
        </ImageCanvasCard>

        <FilesStrip visibility={visibility} layout="grid" listRef={fileStrip} locked={workspaceLocked} onAdd={() => picker.current?.click()} addLabel="Add more images" addText="Add file" empty="Added images appear here."
          onMove={moveFile} announcement={fileAnnouncement} tiles={entries.map(entry => {
                const applying = toolBusy && entry.id === activeId;
                const output = entryOutput(entry);
                const tileCopyStatus = copyEntry?.id === entry.id ? copyStatus : undefined;
                const processing = applying || tileCopyStatus === 'copying' || entry.id === exportProgress?.id || entry.id === work?.id;
                const details = tileCopyStatus === 'copying' ? 'Copying…'
                  : tileCopyStatus === 'copied' ? 'Copied'
                  : entry.id === exportProgress?.id ? exportProgress.stage
                  : entry.id === work?.id ? previewProgress?.id === entry.id ? previewProgress.stage : 'Checking'
                  : applying ? 'Applying edit'
                  : entry.exportError ? 'Export failed'
                  : entry.info && output && entry.status === 'ready' ? output.format === 'ico'
                    ? ['ICO', `${(output.iconSizes ?? iconSizes).join(', ')} px`]
                    : [output.format === 'jpeg' ? 'JPG' : outputFormats[output.format].label, formatDimensions(entry.info)]
                  : entry.status === 'pending' ? 'Queued'
                  : entry.status === 'paused' ? 'Canceled' : 'Could not open';
                return {
                  id: entry.id, name: fileName(entry), thumbnail: entry.thumbnail, menuOnly: true, accent: 'green' as const,
                  baseName: entry.baseName ?? originalBaseName(entry.stack.original.name), extension: fileExtension(entry),
                  selected: entry.id === selected?.id, processing, details,
                  estimatedBytes: fileEstimate(entry)?.bytes ?? undefined, originalBytes: (entry.svg ?? entry.stack.original).size,
                  edited: hasUnexportedEdits(entry.stack, entry.exported),
                  error: entry.error || entry.exportError, ready: entry.status === 'ready', disabled: workspaceLocked,
                  onRetry: entry.error ? () => updateEntry(entry.id, { status: 'pending', error: undefined })
                    : entry.exportError ? () => startExport('image', [entry], true) : undefined,
                  exportProgress: exportJob?.direct && exportJob.entries[0].id === entry.id ? exportFeedback : undefined,
                  exportDownload: download?.file === entry.id ? <ExportDownload download={download} /> : undefined,
                  copyLabel: 'Copy image', onCopy: canCopy && entry.status === 'ready' ?
                    () => void copyImage(exportEntry?.id === entry.id ? exportEntry : entry) : undefined,
                  onRename: name => renameFile(entry, name), onSelect: () => selectFile(entry.id), onRemove: () => remove(entry),
                  onDownload: () => startExport('image', [entry], true),
                };
              })} />

        <aside className="workspace-sidebar" aria-label="Editing and export">
            <WorkspaceTools registry={imageTools} selectedTool={activeTool} onToolChange={setActiveTool} resettableTool="adjust"
              defaults={{ ...(blurEffect ? { blur: { ...defaultBlur, effect: blurEffect } } : {}),
                ...(adjustFilter && !activeStack?.commands.length ? { adjust: presetAdjust(adjustFilter) } : {}),
                ...(circleLink ? { crop: circleCrop(selectedInfo ?? { width: 1, height: 1 }) } : {}), watermark: watermark.options,
                ...(compressionFormat ? { compress: { ...defaultCompression, format: compressionFormat } } : {}) }}
              onToolActivate={id => {
                if (id === 'blur' || id === 'crop' || id === imageOcrId || id === 'text' || id === 'markup' || id === 'watermark') resumeDrawing();
                if (id === 'combine' || id === 'favicon' || id === imageOcrId || id === 'text' || id === 'markup' || id === 'watermark') setComparing(false);
              }}
              disabled={toolsDisabled} onBusyChange={setToolBusy} actionProgress={applyJob}
              emptyContext={{ convertPanel, composition: compositionContext,
                editKey, aiResults, releaseImageMemory: () => undefined, output: resolveOutput('png', keepOriginalOptions),
                estimator, size: { width: 1, height: 1 }, previewTarget: null, setDraftSize,
                renderDraft, preparePreview, disabled: true, ocrFiles, ocrPending, ocrState, setOcrState, markupKind,
              }}
              session={selected && selectedInfo && selectedOutput ? {
                revision: selected.stack,
                context: { convertPanel, composition: compositionContext,
                  original: selected.stack.original, editKey, aiResults, releaseImageMemory: () => client.releaseFullPreview(),
                  output: selectedOutput, estimator,
                  size: selectedInfo, exportMaxEdge: selectedInfo.exportMaxEdge, previewUrl, previewBlob: shownPreview?.result.blob,
                  previewTarget, adjustPreviewTarget, setAdjustPreview, setDraftSize, renderDraft, preparePreview,
                  resumeDrawing, upscale: selectedInfo.upscale, disabled: toolsDisabled,
                  mobile, setBeautifyDraft: changeBeautifyDraft, beautifyHistory, prepareBeautifyImage,
                  backgroundSource: backgroundRevision ? backgroundSource : undefined,
                  compressionFiles, compressionPending: visible.some(entry => entry.status === 'pending'),
                  ocrFiles, ocrPending, ocrState, setOcrState,
                  ocrSelection: { id: selected.id, name: fileName(selected) },
                  shapeText, textFonts, addTextFont, textRevision: selected.stack, markupKind,
                  watermark: activeTool === 'watermark' ? {
                    count: watermarkCount, revision: selected.stack, previewTarget: comparisonUrl ? null : previewTarget,
                    renderDraft: renderWatermarkDraft, refreshPreview, prepareLogo: prepareWatermarkLogo,
                    change: watermark.change, reset: watermark.reset,
                  } : undefined,
                },
                initialOptions: {
                  ...Object.fromEntries(activeEdits
                    .filter((command, index) => imageTools.get(command.toolId).rememberOptions &&
                      (command.toolId !== 'remove-background' || index > lastComposition))
                    .map(command => [command.toolId, command.options])),
                  resize: { width: selectedInfo.width, height: selectedInfo.height },
                },
                onApply: (command: EditCommand) => {
                  const next = recordEdit(selected.stack, command);
                  const applyToAll = command.toolId === 'watermark' && watermarkCount > 1 &&
                    (command.options as WatermarkOptions).applyToAll !== false;
                  setApplying({ base: selected.stack, next, batch: applyToAll ? command : undefined });
                  edit(selected, next);
                },
              } : undefined} />

          <WorkspaceCard title="Export" area="export">
            <div className="export-content">
              {kind === 'favicon' ? <p>ZIP with ICO, PNG icons, manifest and setup instructions</p> :
              forcedPng ? <p>PNG · Transparent background</p> : <ImageExportSettings {...exportSettings} />}
              {!kind && exportEntry && exportInfo && exportOutput && <ExportSummary
                detail={`${outputFormats[exportOutput.format].label} · ${exportOutput.format === 'ico'
                  ? formatIconDimensions(exportOutput.iconSizes ?? iconSizes) : formatDimensions(exportInfo)}`}
                bytes={fileEstimate(exportEntry)?.bytes ?? undefined} exact={fileEstimate(exportEntry)?.exact}
                unavailable={Boolean(styleRequest) || fileEstimate(exportEntry)?.bytes === null}
                files={completed.map(entry => fileEstimate(entry)?.bytes)} />}
              {warnings.length > 0 && (
                <Notice variant="warning" announce={false}
                  onDismiss={() => setDismissedWarnings(previous => new Set([...previous, ...warnings]))}>
                  {warnings.map(warning => <p key={warning}>{warning}</p>)}
                </Notice>
              )}
              {exportFeedback && !exportJob?.direct ? <InlineWorkspaceProgress job={exportFeedback} /> :
              <div className="export-buttons">
                {kind ? <Button disabled={!composition || toolsDisabled}
                  onClick={() => {
                    setDownload(undefined);
                    setExportError('');
                    setExportJob({ kind: kind === 'favicon' ? 'zip' : 'image', entries: kind === 'combine' ? completed : [selected], composition });
                  }}>
                  <ArrowDownToLine aria-hidden /> {kind === 'favicon' ? 'Export ZIP' : 'Export image'}
                </Button> : <>
                <Button disabled={selected?.status !== 'ready' || !previewIsCurrent || jobsLocked}
                  disabledReason={!selectedInfo ? 'Add a file to export' : undefined}
                  onClick={() => exportEntry && startExport('image', [exportEntry])}>
                  <ArrowDownToLine aria-hidden /> Export image
                </Button>
                <Button variant="outline" title="Copy as PNG" disabled={!canCopySelected && !copying} aria-disabled={copying || undefined}
                  disabledReason={!selectedInfo ? 'Add an image to copy it.' : undefined}
                  aria-keyshortcuts="Control+C Meta+C" onClick={() => exportEntry && void copyImage(exportEntry)}>
                  <Copy aria-hidden /> Copy image
                </Button>
                <Button className="export-zip" variant="outline"
                  disabledReason={!completed.length ? 'Add a file to export' : completed.length < 2 ? 'Add another image to export a ZIP.' : undefined}
                  disabled={jobsLocked || Boolean(work) || visible.some(({ status }) => status === 'paused')}
                  onClick={() => startExport('zip', completed)}>
                  <Archive size={17} aria-hidden /> Export ZIP
                </Button>
                </>}
              </div>}
              <p className="copy-status section-note" role="status">
                {copyStatus === 'copying' ? 'Copying…' : copyStatus === 'copied' ? 'Copied' : ''}
              </p>
              {copyEntry && (copyStatus === 'large' || copyFeedback?.status === 'error') && (
                <div ref={copyNotice}>
                  <Notice variant={copyFeedback?.status === 'error' ? 'error' : 'warning'} onDismiss={() => setCopyFeedback(undefined)}>
                    <p>{copyFeedback?.status === 'error' ? copyFeedback.message
                      : 'This image is over 40 megapixels. Some apps may reject it when you paste.'}</p>
                  </Notice>
                  <div className="copy-options">
                    <Button variant="outline" disabled={jobsLocked}
                      onClick={() => startExport('image', [exportEntry?.id === copyEntry.id ? exportEntry : copyEntry])}>Export instead</Button>
                    {copyStatus === 'large' && <Button variant="ghost" disabled={!canCopy}
                      onClick={() => void copyImage(exportEntry?.id === copyEntry.id ? exportEntry : copyEntry, true)}>Copy anyway</Button>}
                  </div>
                </div>
              )}
              {!exportJob && !work && <p className="job-status" role="status">{notice}</p>}
              {exportError && <Notice variant="error" onDismiss={() => setExportError('')}>{exportError}</Notice>}
              {!download?.file && <ExportDownload download={download} />}
            </div>
          </WorkspaceCard>
        </aside>
    </WorkspaceShell>
  );
}

import { compressionOptionError, compressionSize, parseCompression, targetBytes } from '../../tools/image/compress-options';
import { defaultConvertOptions, outputFormats, outputName } from '../../tools/image/formats';
import { fitWithinEdge } from '../../tools/image/geometry';
import { chooseCompression, searchImageQuality } from './compression-search';
import { decodeImage, encodeImage, encodeOptimizedPng, optimizePng } from './codecs';
import { isUnannotatedAvif } from './headers';
import { copyImageMetadata, stripImageMetadata } from './strip-metadata';
import { flatten, hasTransparency, resizeRaster } from './pixels';
import type { CompressionRequest, CompressionResult, ImageStage } from './types';

const qualities = {
  jpeg: { balanced: 92, smaller: 79, smallest: 60, max: 96 },
  webp: { balanced: 92, smaller: 80, smallest: 61, max: 96 },
  avif: { balanced: 78, smaller: 62, smallest: 45, max: 90 },
};
type Source = Awaited<ReturnType<typeof decodeImage>>;
type Candidate = { blob: Blob; size: number; width: number; height: number; format: CompressionResult['format'] };

function candidate(blob: Blob, { width, height }: { width: number; height: number }, format: Candidate['format']): Candidate {
  return { blob, size: blob.size, width, height, format };
}

// An opaque palette must keep overall error low and avoid large local
// changes. Transparent PNGs always take the lossless path.
export function paletteLooksClose(before: ImageData, after: ImageData) {
  if (before.width !== after.width || before.height !== after.height) return false;
  let squaredError = 0;
  let outliers = 0;
  for (let i = 0; i < before.data.length; i += 4) {
    if (before.data[i + 3] !== after.data[i + 3]) return false;
    const red = before.data[i] - after.data[i];
    const green = before.data[i + 1] - after.data[i + 1];
    const blue = before.data[i + 2] - after.data[i + 2];
    squaredError += red * red + green * green + blue * blue;
    if (Math.max(Math.abs(red), Math.abs(green), Math.abs(blue)) > 20) outliers++;
  }
  const pixels = before.width * before.height;
  return squaredError <= 3 * pixels * 7 ** 2 && outliers <= pixels * 0.01;
}

async function originalEncoding(file: File, source: Source, keepMetadata: boolean) {
  const { format, stripped } = source;
  if (format === 'gif' || format === 'heic') return;
  if (keepMetadata || format === 'avif' && await file.arrayBuffer().then(isUnannotatedAvif)) {
    return file.slice(0, file.size, outputFormats[format].mime);
  }
  return stripped;
}

export async function compressRaster(
  request: CompressionRequest, source: Source, raster: ImageData, report: (stage: ImageStage, detail?: string) => void,
): Promise<CompressionResult> {
  const file = request.original;
  const options = parseCompression(request.options);
  const error = compressionOptionError(options);
  if (error) throw new Error(error);
  const { frame, format: sourceFormat, orientation } = source;
  const alpha = hasTransparency(raster);
  const format = options.format !== 'original' ? options.format :
    sourceFormat === 'gif' || alpha && (sourceFormat === 'jpeg' || sourceFormat === 'heic') ? 'webp' :
    sourceFormat === 'heic' ? 'jpeg' : sourceFormat;
  const target = targetBytes(options);
  const budget = Math.min(target ?? file.size, file.size);
  const bounds = compressionSize(raster, options, request.mobile);
  const unedited = request.commands.every(({ toolId }) => toolId === 'convert');
  const sameSize = bounds.width === frame.width && bounds.height === frame.height;
  const canReuseOriginal = unedited && sameSize;
  const original = canReuseOriginal ? await originalEncoding(file, source, options.keepMetadata) : undefined;
  const fallback = original ? candidate(original, frame, sourceFormat) : undefined;
  const sameOutput = canReuseOriginal && format === sourceFormat;
  // Metadata can contain an embedded thumbnail with pixels removed by edits.
  const preserve = options.keepMetadata && sameOutput && orientation === 1 && format !== 'avif';
  const canOptimizePng = sameOutput && original && sourceFormat === 'png' && orientation === 1;
  const withoutMetadata = new WeakSet<Blob>();

  function finish(best?: Candidate): CompressionResult {
    const result = best ?? { width: bounds.width, height: bounds.height, format };
    return {
      width: result.width, height: result.height, format: result.format, blob: best?.blob,
      name: result.format === 'heic' ? file.name : outputName(file.name, result.format, request.baseName),
      alreadyOptimized: best === fallback && Boolean(fallback),
      keptOriginalFormat: best === fallback && Boolean(fallback) && !sameOutput,
      targetMissed: target !== undefined && (!best || best.size > target),
      metadataUnavailable: Boolean(best && best !== fallback && options.keepMetadata && withoutMetadata.has(best.blob)),
      firstFrameOnly: Boolean(best && best !== fallback && (source.animated || sourceFormat === 'gif')),
    };
  }

  if (sameOutput && fallback && (source.animated || target !== undefined && fallback.size <= target)) return finish(fallback);

  const start = resizeRaster(raster, bounds);
  // JPEG's encoder flattens in place. Preserve the source when it is needed
  // for an alpha-aware resize, and flatten each resolution at most once.
  let size = bounds;
  let smallest: Candidate | undefined;
  const remember = (next: Candidate) => {
    if (!smallest || next.size < smallest.size) smallest = next;
    return next;
  };
  const floor = Math.min(Math.max(bounds.width, bounds.height), 512);
  let atInitialSize = true;
  while (true) {
    let pixels = atInitialSize ? start : resizeRaster(raster, size);
    const transparent = format === 'webp' && hasTransparency(pixels);
    if (format === 'jpeg' && alpha && pixels === raster && target !== undefined) {
      pixels = new ImageData(pixels.data.slice(), pixels.width, pixels.height);
    }
    if (format === 'jpeg' && alpha) flatten(pixels, defaultConvertOptions.background);
    report('Encoding', `${size.width.toLocaleString()} × ${size.height.toLocaleString()} px`);
    async function withMetadata(blob: Blob) {
      if (!options.keepMetadata) return blob;
      const retained = preserve && atInitialSize
        ? await copyImageMetadata(file, blob, sourceFormat, size.width, size.height, transparent)
        : undefined;
      if (!retained) withoutMetadata.add(blob);
      return retained ?? blob;
    }

    let result: Candidate;
    if (format === 'png') {
      const optimized = atInitialSize && canOptimizePng ? await optimizePng(original, 2) :
        await withMetadata(await encodeOptimizedPng(pixels));
      result = remember(candidate(optimized, size, format));
      const tryPalette = target !== undefined ? result.size > budget : options.preset !== 'balanced';
      if (tryPalette && !alpha && pixels.width * pixels.height <= 8_000_000) {
        const { quantizePng } = await import('./extended-codecs');
        const palettes = target !== undefined ? [256, 128, 64] : options.preset === 'smaller' ? [256] : [64, 128, 256];
        for (const colors of palettes) {
          const png = await quantizePng(pixels, colors);
          const decoded = await decodeImage(png);
          if (!paletteLooksClose(pixels, decoded.frame)) continue;
          const clean = stripImageMetadata(png, await png.arrayBuffer(), 'png') ?? png;
          const next = remember(candidate(await withMetadata(clean), size, format));
          if (next.size < result.size) result = next;
          if (target === undefined || result.size <= budget) break;
        }
      }
    } else {
      const encode = async (quality: number) => remember(candidate(await withMetadata(
        await encodeImage(pixels, { ...defaultConvertOptions, format, quality }),
      ), size, format));
      const steps = qualities[format];
      result = target === undefined ? await encode(steps[options.preset]) : await searchImageQuality(budget, 30, steps.max, encode);
    }
    if (target === undefined || result.size <= budget || Math.max(size.width, size.height) <= floor) {
      const encoded = result.size <= budget ? result : smallest!;
      const best = !sameOutput && encoded.size < file.size && (target === undefined || encoded.size <= target)
        ? encoded : chooseCompression(encoded, fallback, file.size);
      return finish(best);
    }
    size = fitWithinEdge(bounds, Math.max(floor, Math.floor(Math.max(size.width, size.height) * 0.85)));
    atInitialSize = false;
  }
}

import { ImageMagick, MagickColors, MagickFormat, MagickReadSettings } from '@imagemagick/magick-wasm';
import { decodeImage, encodeImage } from './codecs';
import { initializeExtendedCodecs } from './extended-codecs';
import { detectFormat } from './headers';
import { resizePreview, resizeRaster } from './pixels';
import { resolveOutput, defaultConvertOptions } from '../../tools/image/formats';
import type { Size } from '../../tools/image/geometry';
import type { WatermarkLogo } from '../../tools/image/watermark-options';

const svgMime = 'image/svg+xml';
const thumbnailEdge = 112;
let lastRaster: { id: string; frame: ImageData } | undefined;

async function logoBlob(file: File) {
  const format = await file.slice(0, 16).arrayBuffer().then(detectFormat).catch(() => undefined);
  if (format === 'png' || format === 'jpeg' || format === 'webp') return file.slice(0, file.size, `image/${format}`);
  if (!format && (file.type === svgMime || /\.svg$/i.test(file.name))) return file.slice(0, file.size, svgMime);
  throw new Error('Choose a PNG, JPG, WebP, or SVG logo.');
}

export async function prepareWatermarkLogo(file: File): Promise<WatermarkLogo> {
  const blob = await logoBlob(file);
  const source = blob.type === svgMime
    ? await (await import('./watermark-svg')).renderWatermarkSvg(blob, thumbnailEdge)
    : (await decodeImage(blob)).frame;
  const { width, height } = source;
  const frame = 'frame' in source ? source.frame : source;
  const thumbnail = await encodeImage(resizePreview(frame, thumbnailEdge), resolveOutput('png', defaultConvertOptions));
  const id = crypto.randomUUID();
  if (!('frame' in source) && width * height <= 4_000_000) lastRaster = { id, frame };
  return { id, blob, width, height, thumbnail };
}

export async function renderLogoStamp(logo: WatermarkLogo, size: Size, rotation: number) {
  const width = Math.max(1, Math.round(size.width));
  const height = Math.max(1, Math.round(size.height));
  let frame: ImageData;
  if (logo.blob.type === svgMime) {
    ({ frame } = await (await import('./watermark-svg')).renderWatermarkSvg(logo.blob, Math.max(width, height), logo));
  } else {
    frame = lastRaster?.id === logo.id ? lastRaster.frame : (await decodeImage(logo.blob)).frame;
    if (frame.width * frame.height <= 4_000_000) lastRaster = { id: logo.id, frame };
  }
  frame = resizeRaster(frame, { width, height });
  if (!rotation) return frame;
  await initializeExtendedCodecs();
  const read = new MagickReadSettings({ width, height, depth: 8, format: MagickFormat.Rgba });
  return ImageMagick.read(new Uint8Array(frame.data.buffer, frame.data.byteOffset, frame.data.byteLength), read, image => {
    image.backgroundColor = MagickColors.Transparent;
    image.rotate(rotation);
    return image.getPixels(pixels => {
      const rgba = pixels.toByteArray(0, 0, image.width, image.height, 'RGBA');
      if (!rgba) throw new Error('Could not rotate the logo.');
      return new ImageData(new Uint8ClampedArray(rgba), image.width, image.height);
    });
  });
}

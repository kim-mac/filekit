import { Drawables, ImageMagick, Magick, MagickColor, MagickFormat, MagickReadSettings, TextAlignment } from '@imagemagick/magick-wasm';
import type { Size } from '../../tools/image/geometry';
import { initializeExtendedCodecs } from './extended-codecs';

const font = 'Lato-Regular.ttf';
let registered: Promise<void> | undefined;

function loadFont() {
  return registered ??= Promise.all([
    initializeExtendedCodecs(),
    fetch('/fonts/pdf/Lato-Regular.ttf').then(response => {
      if (!response.ok) throw new Error('Could not load the bundled caption font. Try again or turn the caption off.');
      return response.arrayBuffer();
    }),
  ]).then(([, bytes]) => Magick.addFont(font, new Uint8Array(bytes))).catch(error => {
    registered = undefined;
    throw error;
  });
}

export async function rasterizeCaption(size: Size, text: string, fontSize: number, color: string) {
  await loadFont();
  const width = Math.floor(size.width);
  const height = Math.floor(size.height);
  const settings = new MagickReadSettings({ width, height, depth: 8, format: MagickFormat.Rgba });
  // Draw only the caption strip. The full-resolution composition never enters
  // a canvas or the caption engine.
  const pixels = ImageMagick.read(new Uint8Array(width * height * 4), settings, image => {
    const type = new Drawables().font(font).fontPointSize(fontSize).enableTextAntiAlias().fillColor(new MagickColor(color));
    const metrics = type.fontTypeMetrics(text);
    if (metrics && metrics.textWidth > width) type.fontPointSize(fontSize * width / metrics.textWidth);
    type.textAlignment(TextAlignment.Center).text(width / 2, Math.min(height - 1, height / 2 + fontSize * .3), text).draw(image);
    return image.getPixels(data => data.toByteArray(0, 0, width, height, 'RGBA')?.slice());
  });
  if (!pixels) throw new Error('The caption could not be drawn. Change the text or turn it off.');
  return { pixels, width, height };
}

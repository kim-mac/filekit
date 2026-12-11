import type { Size } from '../../tools/image/geometry';
import { rotatedTextBounds, textBounds, type TextBox } from '../../tools/image/text-options';
import { hasWatermark, watermarkMarkSize, watermarkPositions, watermarkText, type WatermarkOptions } from '../../tools/image/watermark-options';
import { compositeOverlay, composeText } from './compose-text';
import { shapeText } from './text-shape';
import { renderLogoStamp } from './watermark-logo';

async function textStamp(options: WatermarkOptions, extent: number, scale: Size) {
  const style = watermarkText(options);
  const shape = await shapeText(style);
  const size = extent / Math.max(shape.bounds.width, shape.bounds.height);
  const outlineWidth = size * .05;
  const layer = { ...style, size, outlineWidth };
  const bounds = textBounds(shape, layer);
  const inset = options.outline ? outlineWidth / 2 : 0;
  const box = rotatedTextBounds({ x: bounds.x - inset, y: bounds.y - inset,
    width: bounds.width + 2 * inset, height: bounds.height + 2 * inset }, options.rotation);
  const pad = 2;
  const stamp = new ImageData(Math.ceil(box.width * scale.width) + 2 * pad, Math.ceil(box.height * scale.height) + 2 * pad);
  await composeText(stamp, { width: stamp.width / scale.width, height: stamp.height / scale.height },
    [{ ...layer, x: pad / scale.width - box.x, y: pad / scale.height - box.y }], shape);
  return { stamp, box, offset: { x: box.x * scale.width - pad, y: box.y * scale.height - pad } };
}

async function logoStamp(logo: NonNullable<WatermarkOptions['logo']>, rotation: number, extent: number, scale: Size) {
  const ratio = extent / Math.max(logo.width, logo.height);
  const width = logo.width * ratio;
  const height = logo.height * ratio;
  const box = rotatedTextBounds({ x: -width / 2, y: -height / 2, width, height }, rotation);
  const stamp = await renderLogoStamp(logo, { width: width * scale.width, height: height * scale.height }, rotation);
  return { stamp, box, offset: { x: -stamp.width / 2, y: -stamp.height / 2 } };
}

export async function composeWatermark(frame: ImageData, size: Size, options: WatermarkOptions) {
  if (!hasWatermark(options)) return;
  const scale = { width: frame.width / size.width, height: frame.height / size.height };
  const extent = watermarkMarkSize(size, options.size);
  const { stamp, box, offset } = options.mode === 'logo' && options.logo
    ? await logoStamp(options.logo, options.rotation, extent, scale) : await textStamp(options, extent, scale);
  let bounds: TextBox | undefined;
  for (const point of watermarkPositions(size, box, options)) {
    const x = Math.round(point.x * scale.width + offset.x);
    const y = Math.round(point.y * scale.height + offset.y);
    const left = Math.max(0, x);
    const top = Math.max(0, y);
    const width = Math.min(frame.width, x + stamp.width) - left;
    const height = Math.min(frame.height, y + stamp.height) - top;
    if (width > 0 && height > 0) compositeOverlay(frame, { x: left, y: top, width, height },
      { x, y, width: stamp.width, height: stamp.height }, stamp.data, options.opacity / 100);
    if (options.layout === 'single') bounds = { x: (point.x + box.x) / size.width, y: (point.y + box.y) / size.height,
      width: box.width / size.width, height: box.height / size.height };
  }
  return bounds;
}

import {
  Channels, Drawables, FillRule, ImageMagick, MagickColor, MagickColors, MagickFormat, MagickReadSettings, Percentage,
  PathLineToAbs, PathMoveToAbs,
} from '@imagemagick/magick-wasm';
import {
  hasText, rotatePoint, rotatedTextBounds, textBounds, type Point, type TextBox, type TextLayer, type TextShape,
} from '../../tools/image/text-options';
import type { Size } from '../../tools/image/geometry';
import { initializeExtendedCodecs } from './extended-codecs';
import { shapeText } from './text-shape';

const tileSize = 1024;
const safeColor = (color: string) => /^#[\da-f]{6}$/i.test(color) ? color : '#000000';
type Vertex = Point & { move?: boolean };

const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

// The WASM drawing API exposes straight path segments. Subdivide Béziers
// to an error measured in output pixels, at preview and export resolutions.
function flattenCurve(points: Point[], tolerance: number, lines: Vertex[], depth = 0) {
  const start = points[0];
  const end = points[points.length - 1];
  const flat = points.slice(1, -1).every(({ x, y }, i) => {
    const ratio = (i + 1) / (points.length - 1);
    return Math.hypot(x - start.x - (end.x - start.x) * ratio, y - start.y - (end.y - start.y) * ratio) <= tolerance;
  });
  if (flat || depth === 12) {
    lines.push(end);
    return;
  }
  const left = [start];
  const right = [end];
  while (points.length > 1) {
    points = points.slice(1).map((point, index) => midpoint(points[index], point));
    left.push(points[0]);
    right.unshift(points[points.length - 1]);
  }
  flattenCurve(left, tolerance, lines, depth + 1);
  flattenCurve(right, tolerance, lines, depth + 1);
}

function outlinePath(path: string, size: number, scale: Size): Vertex[] {
  const result: Vertex[] = [];
  const tolerance = .2 / Math.max(scale.width, scale.height);
  let start = { x: 0, y: 0 };
  let last = start;
  for (const match of path.matchAll(/([MLQCZ])([^MLQCZ]*)/g)) {
    const [, command, coords] = match;
    if (command === 'Z') {
      result.push(start);
      last = start;
      continue;
    }
    const values = coords.split(' ').map(value => Number(value) * size);
    const points = Array.from({ length: values.length / 2 }, (_, i) => ({ x: values[i * 2], y: values[i * 2 + 1] }));
    const end = points[points.length - 1];
    if (command === 'M') {
      result.push({ ...end, move: true });
      start = end;
    } else if (command === 'L') result.push(end);
    else flattenCurve([last, ...points], tolerance, result);
    last = end;
  }
  return result;
}

function boxPath({ x, y, width, height }: TextBox, radius: number, scale: Size) {
  const r = Math.min(radius, width / 2, height / 2);
  const right = x + width;
  const bottom = y + height;
  const k = r * .55228475;
  return outlinePath(`M${x + r} ${y}L${right - r} ${y}C${right - r + k} ${y} ${right} ${y + r - k} ${right} ${y + r}` +
    `L${right} ${bottom - r}C${right} ${bottom - r + k} ${right - r + k} ${bottom} ${right - r} ${bottom}` +
    `L${x + r} ${bottom}C${x + r - k} ${bottom} ${x} ${bottom - r + k} ${x} ${bottom - r}` +
    `L${x} ${y + r}C${x} ${y + r - k} ${x + r - k} ${y} ${x + r} ${y}Z`, 1, scale);
}

function rasterize(path: Vertex[], box: Vertex[], layer: TextLayer, bold: number, tile: TextBox, scale: Size, shadow: boolean, blur: number) {
  const { width, height } = tile;
  const offset = shadow ? rotatePoint({ x: layer.shadowX, y: layer.shadowY }, layer.rotation) : { x: 0, y: 0 };
  const x = (layer.x + offset.x) * scale.width - tile.x;
  const y = (layer.y + offset.y) * scale.height - tile.y;
  const { x: cos, y: sin } = rotatePoint({ x: 1, y: 0 }, layer.rotation);
  const locate = (points: Vertex[]) => points.map(point => {
    const px = x + (point.x * cos - point.y * sin) * scale.width;
    const py = y + (point.x * sin + point.y * cos) * scale.height;
    return point.move ? new PathMoveToAbs(px, py) : new PathLineToAbs(px, py);
  });
  const glyphs = locate(path);
  const draw = new Drawables();
  const blank = new MagickReadSettings({ width, height, depth: 8, format: MagickFormat.Rgba });
  return ImageMagick.read(new Uint8Array(width * height * 4), blank, image => {
    if (!shadow && box.length) {
      draw.strokeColor(MagickColors.Transparent).fillColor(new MagickColor(safeColor(layer.backgroundColor)))
        .fillOpacity(new Percentage(layer.backgroundOpacity)).path(locate(box));
    }
    const color = new MagickColor(safeColor(shadow ? layer.shadowColor : layer.color));
    const stroke = shadow ? color : new MagickColor(safeColor(layer.outlineColor));
    draw.fillOpacity(new Percentage(100)).fillRule(FillRule.NonZero);
    if (layer.outline) draw.fillColor(stroke).strokeColor(stroke)
      .strokeWidth((2 * layer.outlineWidth + bold) * scale.width).path(glyphs);
    draw.fillColor(color).strokeColor(bold ? color : MagickColors.Transparent).strokeWidth(bold * scale.width).path(glyphs).draw(image);
    if (shadow && blur > 0) image.gaussianBlur(0, blur, Channels.Alpha);
    return image.getPixels(pixels => pixels.toByteArray(0, 0, width, height, 'RGBA')?.slice());
  });
}

export function compositeOverlay(frame: ImageData, base: TextBox, tile: TextBox, ink: Uint8Array | Uint8ClampedArray, opacity: number, shadow?: {
  pixels: Uint8Array; color: number;
}) {
  for (let y = base.y; y < base.y + base.height; y++) {
    for (let x = base.x; x < base.x + base.width; x++) {
      const index = (y * frame.width + x) * 4;
      const source = ((y - tile.y) * tile.width + x - tile.x) * 4;
      const alpha = ink[source + 3] / 255;
      const shade = (shadow?.pixels[source + 3] ?? 0) / 255 * (1 - alpha);
      const top = (alpha + shade) * opacity;
      if (!top) continue;
      const underneath = frame.data[index + 3] / 255 * (1 - top);
      const total = top + underneath;
      const color = shadow?.color ?? 0;
      for (let channel = 0; channel < 3; channel++) {
        const tinted = (color >> (16 - 8 * channel)) & 255;
        frame.data[index + channel] = ((ink[source + channel] * alpha + tinted * shade) * opacity
          + frame.data[index + channel] * underneath) / total;
      }
      frame.data[index + 3] = total * 255;
    }
  }
}

export async function composeText(frame: ImageData, size: Size, layers: readonly TextLayer[], preparedShape?: TextShape) {
  await initializeExtendedCodecs();
  const scale = { width: frame.width / size.width, height: frame.height / size.height };
  for (const layer of layers.filter(hasText)) {
    const shape = preparedShape ?? await shapeText(layer);
    const bounds = textBounds(shape, layer);
    const rotated = rotatedTextBounds(bounds, layer.rotation);
    const margin = Math.max(2, layer.outline ? layer.outlineWidth + 1 : 0, shape.syntheticBold ? layer.size * .02 + 1 : 0);
    const blur = layer.shadow ? layer.shadowBlur * scale.width : 0;
    const overlap = Math.ceil(4 * blur);
    const spread = margin + (layer.shadow ? Math.hypot(layer.shadowX, layer.shadowY) + 4 * layer.shadowBlur : 0);
    const left = Math.max(0, Math.floor((layer.x + rotated.x - spread) * scale.width));
    const right = Math.min(frame.width, Math.ceil((layer.x + rotated.x + rotated.width + spread) * scale.width));
    const top = Math.max(0, Math.floor((layer.y + rotated.y - spread) * scale.height));
    const bottom = Math.min(frame.height, Math.ceil((layer.y + rotated.y + rotated.height + spread) * scale.height));
    if (!shape.path) continue;
    const path = outlinePath(shape.path, layer.size, scale);
    const box = layer.background ? boxPath(bounds, layer.backgroundRadius, scale) : [];
    const bold = shape.syntheticBold ? .038 * layer.size : 0;
    const shadowColor = Number.parseInt(safeColor(layer.shadowColor).slice(1), 16);
    for (let y = top; y < bottom; y += tileSize) {
      for (let x = left; x < right; x += tileSize) {
        const base = { x, y, width: Math.min(tileSize, right - x), height: Math.min(tileSize, bottom - y) };
        const tile = { x: x - overlap, y: y - overlap, width: base.width + 2 * overlap, height: base.height + 2 * overlap };
        const ink = rasterize(path, box, layer, bold, tile, scale, false, 0);
        if (!ink) throw new Error('The text could not be drawn. Try a smaller text layer.');
        const pixels = layer.shadow ? rasterize(path, box, layer, bold, tile, scale, true, blur) : undefined;
        compositeOverlay(frame, base, tile, ink, layer.opacity / 100, pixels && { pixels, color: shadowColor });
      }
    }
  }
  return frame;
}

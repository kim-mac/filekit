import type { Size } from '../../tools/image/geometry';
import {
  arrowHead, badgeNumbers, magnifySource, markupPoints, markupVisible, numberGlyphs, smoothStroke,
  type MarkupItem,
} from '../../tools/image/markup-options';

type Point = { x: number; y: number };
type Box = MarkupItem['box'];
type Color = readonly [number, number, number];

const clamp = (value: number, max: number) => Math.max(0, Math.min(max, value));
const cover = (distance: number) => clamp(.5 - distance, 1);
const strokeCover = (distance: number, radius: number) => cover(distance - radius) - cover(distance + radius);

function pixelBounds(frame: Size, box: Box, margin: number) {
  return {
    left: clamp(Math.floor(box.x - margin), frame.width),
    top: clamp(Math.floor(box.y - margin), frame.height),
    right: clamp(Math.ceil(box.x + box.width + margin), frame.width),
    bottom: clamp(Math.ceil(box.y + box.height + margin), frame.height),
  };
}

function rgb(hex: string): Color {
  const value = Number.parseInt(hex.slice(1), 16);
  return [value >>> 16, (value >>> 8) & 255, value & 255];
}

function paint(data: Uint8ClampedArray, index: number, color: Color, alpha: number, multiply = false) {
  if (alpha <= 0) return;
  if (alpha >= 1 && !multiply) {
    data[index] = color[0];
    data[index + 1] = color[1];
    data[index + 2] = color[2];
    data[index + 3] = 255;
    return;
  }
  const backdrop = data[index + 3] / 255;
  const underneath = backdrop * (1 - alpha);
  const total = alpha + underneath;
  for (let c = 0; c < 3; c++) {
    const ink = multiply ? color[c] * (1 - backdrop + backdrop * data[index + c] / 255) : color[c];
    data[index + c] = (ink * alpha + data[index + c] * underneath) / total;
  }
  data[index + 3] = total * 255;
}

function roundedDistance(x: number, y: number, box: Box, radius: number) {
  const dx = Math.abs(x - box.x - box.width / 2) - box.width / 2 + radius;
  const dy = Math.abs(y - box.y - box.height / 2) - box.height / 2 + radius;
  return Math.hypot(Math.max(0, dx), Math.max(0, dy)) + Math.min(Math.max(dx, dy), 0) - radius;
}

function ellipseDistance(x: number, y: number, box: Box) {
  const rx = box.width / 2;
  const ry = box.height / 2;
  const dx = (x - box.x - rx) / rx;
  const dy = (y - box.y - ry) / ry;
  const radial = Math.sqrt(dx * dx + dy * dy);
  if (rx === ry) return (radial - 1) * rx;
  // Convert the implicit ellipse edge to distance along its local normal.
  return radial ? Math.max(-Math.min(rx, ry), (radial - 1) * radial / Math.sqrt((dx / rx) ** 2 + (dy / ry) ** 2))
    : -Math.min(rx, ry);
}

function paintOutline(frame: ImageData, box: Box, item: MarkupItem, scale: number, color: Color) {
  const halfStroke = item.thickness * scale / 2;
  const margin = halfStroke + .5;
  const { left, top, right, bottom } = pixelBounds(frame, box, margin);
  const round = Math.min(box.width / 2, box.height / 2, item.radius * scale);
  const opacity = item.opacity / 100;
  const innerLeft = Math.ceil(box.x + margin);
  const innerRight = Math.floor(box.x + box.width - margin);
  for (let y = top; y < bottom; y++) {
    const canSkipMiddle = item.kind === 'box' && innerLeft < innerRight &&
      y + .5 > box.y + round + margin && y + .5 < box.y + box.height - round - margin;
    for (let x = left; x < right; x++) {
      if (canSkipMiddle && x === innerLeft) {
        x = innerRight;
        if (x >= right) break;
      }
      const distance = item.kind === 'box' ? roundedDistance(x + .5, y + .5, box, round)
        : ellipseDistance(x + .5, y + .5, box);
      paint(frame.data, (y * frame.width + x) * 4, color, strokeCover(distance, halfStroke) * opacity);
    }
  }
}

function strokeMask(frame: Size, paths: readonly (readonly Point[])[], radius: number) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const points of paths) {
    for (const { x, y } of points) {
      minX = Math.min(x, minX);
      minY = Math.min(y, minY);
      maxX = Math.max(x, maxX);
      maxY = Math.max(y, maxY);
    }
  }
  const reach = radius + .5;
  const { left, top, right, bottom } = pixelBounds(frame, { x: minX, y: minY, width: maxX - minX, height: maxY - minY }, reach);
  if (left >= right || top >= bottom || !Number.isFinite(left + right + top + bottom)) return;
  const width = right - left;
  const values = new Uint8Array(width * (bottom - top));
  const rowLeft = new Int32Array(bottom - top).fill(right);
  const rowRight = new Int32Array(bottom - top).fill(left);
  for (const points of paths) {
    for (let segment = 0; segment < Math.max(1, points.length - 1) && segment < points.length; segment++) {
      const start = points[segment];
      const end = points[segment + 1] ?? start;
      const [a, b] = start.y <= end.y ? [start, end] : [end, start];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const lengthSquared = dx * dx + dy * dy;
      const firstRow = Math.max(top, Math.floor(a.y - reach));
      const pastRow = Math.min(bottom, Math.ceil(b.y + reach));
      for (let y = firstRow; y < pastRow; y++) {
        const py = y + .5;
        // Restrict each row to the part of the segment within reach of it.
        const x1 = dy ? a.x + dx * clamp((py - reach - a.y) / dy, 1) : a.x;
        const x2 = dy ? a.x + dx * clamp((py + reach - a.y) / dy, 1) : b.x;
        const first = Math.max(left, Math.floor(Math.min(x1, x2) - reach));
        const past = Math.min(right, Math.ceil(Math.max(x1, x2) + reach));
        rowLeft[y - top] = Math.min(rowLeft[y - top], first);
        rowRight[y - top] = Math.max(rowRight[y - top], past);
        for (let x = first; x < past; x++) {
          const px = x + .5;
          const t = lengthSquared ? clamp(((px - a.x) * dx + (py - a.y) * dy) / lengthSquared, 1) : 0;
          const awayX = px - a.x - dx * t;
          const awayY = py - a.y - dy * t;
          const distanceSquared = awayX * awayX + awayY * awayY;
          if (distanceSquared >= reach * reach) continue;
          const coverage = Math.round(strokeCover(Math.sqrt(distanceSquared), radius) * 255);
          const i = (y - top) * width + x - left;
          values[i] = Math.max(values[i], coverage);
        }
      }
    }
  }
  return { left, top, right, bottom, width, values, rowLeft, rowRight };
}

function paintStroke(frame: ImageData, paths: readonly (readonly Point[])[], radius: number, item: MarkupItem, color: Color) {
  const mask = strokeMask(frame, paths, radius);
  if (!mask) return;
  const { left, top, bottom, width, values, rowLeft, rowRight } = mask;
  const opacity = item.opacity / 25500;
  for (let y = top; y < bottom; y++) {
    for (let x = rowLeft[y - top]; x < rowRight[y - top]; x++) {
      paint(frame.data, (y * frame.width + x) * 4, color, values[(y - top) * width + x - left] * opacity,
        item.kind === 'highlight');
    }
  }
}

function paintBadge(frame: ImageData, box: Box, opacity: number, color: Color, number: number, thickness: number) {
  const diameter = Math.min(box.width, box.height);
  const digits = strokeMask(frame, numberGlyphs(number, box), Math.max(diameter * .022, Math.min(diameter * .065, thickness / 2)));
  const linear = (channel: number) => {
    const value = channel / 255;
    return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
  };
  const contrast = linear(color[0]) * .2126 + linear(color[1]) * .7152 + linear(color[2]) * .0722 < .179 ? 255 : 0;
  const { left, top, right, bottom } = pixelBounds(frame, box, .5);
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      const alpha = cover(ellipseDistance(x + .5, y + .5, box)) * opacity;
      if (!alpha) continue;
      const ink = digits && x >= digits.left && x < digits.right && y >= digits.top && y < digits.bottom
        ? digits.values[(y - digits.top) * digits.width + x - digits.left] / 255 : 0;
      const fill: Color = ink ? [
        color[0] * (1 - ink) + contrast * ink,
        color[1] * (1 - ink) + contrast * ink,
        color[2] * (1 - ink) + contrast * ink,
      ] : color;
      paint(frame.data, (y * frame.width + x) * 4, fill, alpha);
    }
  }
}

function paintMagnifier(frame: ImageData, box: Box, source: Point, item: MarkupItem, scale: number, color: Color) {
  const halfStroke = item.thickness * scale / 2;
  const { left, top, right, bottom } = pixelBounds(frame, box, halfStroke + .5);
  if (left >= right || top >= bottom) return;
  // Keep this layer's source immutable while drawing a lens over it. Copy
  // only the sampled rectangle, including the extra bilinear neighbor.
  const start = magnifySource({ x: left + .5, y: top + .5 }, box, source, item.zoom);
  const end = magnifySource({ x: right - .5, y: bottom - .5 }, box, source, item.zoom);
  const sourceLeft = Math.floor(clamp(start.x - .5, frame.width - 1));
  const sourceTop = Math.floor(clamp(start.y - .5, frame.height - 1));
  const sourceRight = Math.min(frame.width, Math.floor(clamp(end.x - .5, frame.width - 1)) + 2);
  const sourceBottom = Math.min(frame.height, Math.floor(clamp(end.y - .5, frame.height - 1)) + 2);
  const sourceWidth = sourceRight - sourceLeft;
  const samples = new Uint8ClampedArray(sourceWidth * (sourceBottom - sourceTop) * 4);
  const { data } = frame;
  for (let y = sourceTop; y < sourceBottom; y++) {
    const from = (y * frame.width + sourceLeft) * 4;
    samples.set(data.subarray(from, from + sourceWidth * 4), (y - sourceTop) * sourceWidth * 4);
  }

  const opacity = item.opacity / 100;
  for (let y = top; y < bottom; y++) {
    const sy = clamp(start.y - .5 + (y - top) / item.zoom, frame.height - 1);
    const sy0 = Math.floor(sy);
    const row0 = (sy0 - sourceTop) * sourceWidth;
    const row1 = Math.min(sourceBottom - sourceTop - 1, sy0 - sourceTop + 1) * sourceWidth;
    const fy = sy - sy0;
    for (let x = left; x < right; x++) {
      const distance = ellipseDistance(x + .5, y + .5, box);
      const border = strokeCover(distance, halfStroke);
      const lens = cover(distance) * (1 - border) * opacity;
      const index = (y * frame.width + x) * 4;
      if (!lens) {
        paint(data, index, color, border * opacity);
        continue;
      }
      const sx = clamp(start.x - .5 + (x - left) / item.zoom, frame.width - 1);
      const sx0 = Math.floor(sx);
      const col0 = sx0 - sourceLeft;
      const col1 = Math.min(sourceWidth - 1, col0 + 1);
      const fx = sx - sx0;
      const a = (row0 + col0) * 4;
      const b = (row0 + col1) * 4;
      const c = (row1 + col0) * 4;
      const d = (row1 + col1) * 4;
      const wa = (1 - fx) * (1 - fy) * samples[a + 3] / 255 * lens;
      const wb = fx * (1 - fy) * samples[b + 3] / 255 * lens;
      const wc = (1 - fx) * fy * samples[c + 3] / 255 * lens;
      const wd = fx * fy * samples[d + 3] / 255 * lens;
      const ink = border * opacity;
      const base = (1 - lens - ink) * data[index + 3] / 255;
      const alpha = wa + wb + wc + wd + ink + base;
      for (let channel = 0; channel < 3; channel++) {
        data[index + channel] = alpha ? (samples[a + channel] * wa + samples[b + channel] * wb +
          samples[c + channel] * wc + samples[d + channel] * wd + color[channel] * ink + data[index + channel] * base) / alpha : 0;
      }
      data[index + 3] = alpha * 255;
    }
  }
}

export function composeMarkup(frame: ImageData, size: Size, items: readonly MarkupItem[]) {
  const scaleX = frame.width / size.width;
  const scaleY = frame.height / size.height;
  const scale = Math.sqrt(scaleX * scaleY);
  const outputPoint = ({ x, y }: Point) => ({ x: x * scaleX, y: y * scaleY });
  const numbers = badgeNumbers(items);
  for (const item of items) {
    if (!markupVisible(item)) continue;
    const box = { ...outputPoint(item.box), width: item.box.width * scaleX, height: item.box.height * scaleY };
    const color = rgb(item.color);
    if (item.kind === 'box' || item.kind === 'circle') {
      paintOutline(frame, box, item, scale, color);
    } else if (item.kind === 'number') {
      paintBadge(frame, box, item.opacity / 100, color, numbers.get(item.id)!, item.thickness * scale);
    } else if (item.kind === 'magnify') {
      paintMagnifier(frame, box, outputPoint(item.source), item, scale, color);
    } else {
      const points = markupPoints(item);
      if (item.kind === 'arrow') {
        const [start, tip] = points;
        if (!start || !tip) continue;
        const [left, right] = arrowHead(start, tip, item.headSize);
        paintStroke(frame, [points, [left, tip, right]].map(path => path.map(outputPoint)), item.thickness * scale / 2, item, color);
      } else {
        const path = smoothStroke(points).map(outputPoint);
        paintStroke(frame, [path], item.thickness * scale / 2, item, color);
      }
    }
  }
  return frame;
}

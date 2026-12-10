import type { Size } from './geometry';
import type { Point } from './preview-view';

export const markupKinds = ['box', 'circle', 'arrow', 'highlight', 'number', 'magnify', 'pen'] as const;
export type MarkupKind = typeof markupKinds[number];
export type MarkupBox = Point & Size;

export interface MarkupItem {
  readonly id: string;
  readonly kind: MarkupKind;
  readonly box: MarkupBox;
  readonly points: readonly Point[];
  readonly source: Point;
  readonly color: string;
  readonly thickness: number;
  readonly opacity: number;
  readonly radius: number;
  readonly headSize: number;
  readonly zoom: number;
  readonly hidden: boolean;
}

export interface MarkupOptions { readonly items: readonly MarkupItem[] }
export const defaultMarkup: MarkupOptions = { items: [] };
export const maxMarkupItems = 50;
export const maxMarkupPoints = 2048;
export const clampMarkup = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
export const markupVisible = (item: MarkupItem) => !item.hidden && item.opacity > 0;
export const isRoundMarkup = (kind: MarkupKind) => kind === 'number' || kind === 'magnify';
export const isMarkupStroke = (kind: MarkupKind) => kind === 'pen' || kind === 'highlight';

function inRange(value: number, min: number, max: number) {
  return Number.isFinite(value) && value >= min && value <= max;
}

export function parseMarkup(value: unknown): MarkupOptions {
  const items = (value as Partial<MarkupOptions> | null)?.items;
  if (!Array.isArray(items) || items.length > maxMarkupItems) throw new Error('Invalid markup items.');
  const validItem = (item: MarkupItem) => item && typeof item.id === 'string' && markupKinds.includes(item.kind) &&
    item.box && Number.isFinite(item.box.x) && Number.isFinite(item.box.y) &&
    inRange(item.box.width, 1, Number.MAX_SAFE_INTEGER) && inRange(item.box.height, 1, Number.MAX_SAFE_INTEGER) &&
    item.source && Number.isFinite(item.source.x) && Number.isFinite(item.source.y) &&
    Array.isArray(item.points) && item.points.length <= maxMarkupPoints &&
    (item.kind !== 'arrow' || item.points.length === 2) && (!isMarkupStroke(item.kind) || item.points.length > 0) &&
    item.points.every(point => point && inRange(point.x, 0, 1) && inRange(point.y, 0, 1)) &&
    /^#[\da-f]{6}$/i.test(item.color) && inRange(item.thickness, 1, 512) && inRange(item.opacity, 0, 100) &&
    inRange(item.radius, 0, 1024) && inRange(item.headSize, 1, 1024) && inRange(item.zoom, 1.5, 4) &&
    typeof item.hidden === 'boolean';
  if (!items.every(validItem) || new Set(items.map(item => item.id)).size !== items.length) {
    throw new Error('Invalid markup items.');
  }
  return { items };
}

export function boxCenter({ x, y, width, height }: MarkupBox): Point {
  return { x: x + width / 2, y: y + height / 2 };
}

export function newMarkup(kind: MarkupKind, id: string, size: Size, center: Point = { x: size.width / 2, y: size.height / 2 }): MarkupItem {
  const short = Math.min(size.width, size.height);
  const round = isRoundMarkup(kind);
  const width = clampMarkup(Math.round(short * (kind === 'number' ? .12 : round ? .28 : .34)), 1, size.width);
  const height = round ? width : clampMarkup(Math.round(short * (kind === 'box' || kind === 'circle' ? .23 : .12)), 1, size.height);
  const thickness = clampMarkup(Math.round(short * (kind === 'highlight' ? .055 : .009)), 1, 128);
  const x = clampMarkup(center.x - width / 2, 0, size.width - width);
  const y = clampMarkup(center.y - height / 2, 0, size.height - height);
  const points = kind === 'arrow' ? [{ x: 0, y: 1 }, { x: 1, y: 0 }] : [{ x: 0, y: .5 }, { x: 1, y: .5 }];
  const box = { x, y, width, height };
  return { id, kind, box, points, source: boxCenter(box), color: kind === 'highlight' ? '#ffdf00' : '#e63946',
    thickness, opacity: kind === 'highlight' ? 50 : 100, radius: 0, headSize: Math.min(1024, thickness * 5), zoom: 2, hidden: false };
}

export function drawMarkup(item: MarkupItem, points: readonly Point[], size?: Size): MarkupItem {
  let x = Infinity;
  let y = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const point of points) {
    x = Math.min(x, point.x);
    y = Math.min(y, point.y);
    right = Math.max(right, point.x);
    bottom = Math.max(bottom, point.y);
  }
  let width = Math.max(1, right - x);
  let height = Math.max(1, bottom - y);
  if (isRoundMarkup(item.kind)) {
    const diameter = Math.min(Math.max(width, height), size ? Math.min(size.width, size.height) : Infinity);
    x -= (diameter - width) / 2;
    y -= (diameter - height) / 2;
    width = height = diameter;
  }
  if (size) {
    x = clampMarkup(x, 0, size.width - width);
    y = clampMarkup(y, 0, size.height - height);
  }
  const box = { x, y, width, height };
  const path = item.kind === 'arrow' || isMarkupStroke(item.kind)
    ? points.map(point => ({ x: clampMarkup((point.x - x) / width, 0, 1), y: clampMarkup((point.y - y) / height, 0, 1) }))
    : item.points;
  return { ...item, box, points: path, source: boxCenter(box) };
}

export function resizeMarkup(item: MarkupItem, width: number, height: number, size: Size): MarkupItem {
  const availableWidth = size.width - item.box.x;
  const availableHeight = size.height - item.box.y;
  if (isRoundMarkup(item.kind)) width = height = Math.min(width, availableHeight, availableWidth);
  return { ...item, box: { ...item.box, width: clampMarkup(width, 1, availableWidth), height: clampMarkup(height, 1, availableHeight) } };
}

function snapAxis(start: number, span: number, length: number, tolerance: number) {
  const targets = [0, (length - span) / 2, length - span];
  const index = targets.reduce((nearest, target, i) => Math.abs(start - target) < Math.abs(start - targets[nearest]) ? i : nearest, 0);
  return Math.abs(start - targets[index]) <= tolerance
    ? { position: targets[index], guide: index * length / 2 }
    : { position: clampMarkup(start, 0, length - span) };
}

export function snapMarkup(point: Point, box: MarkupBox, size: Size, tolerance: number) {
  const horizontal = snapAxis(point.x, box.width, size.width, tolerance);
  const vertical = snapAxis(point.y, box.height, size.height, tolerance);
  return { x: horizontal.position, y: vertical.position, guideX: horizontal.guide, guideY: vertical.guide };
}

export function markupPoints({ box, points }: MarkupItem) {
  return points.map(({ x, y }) => ({ x: box.x + x * box.width, y: box.y + y * box.height }));
}

export function arrowHead(start: Point, end: Point, size: number): readonly [Point, Point] {
  const angle = Math.atan2(end.y - start.y, end.x - start.x);
  const length = Math.min(size, Math.hypot(end.x - start.x, end.y - start.y));
  const wing = (turn: number): Point => ({
    x: end.x - length * Math.cos(angle + turn),
    y: end.y - length * Math.sin(angle + turn),
  });
  return [wing(-Math.PI / 6), wing(Math.PI / 6)];
}

export function smoothStroke(points: readonly Point[]): readonly Point[] {
  if (points.length < 3) return points;
  let path = points;
  for (let pass = 0; pass < 2; pass++) {
    const next = [path[0]];
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1];
      const b = path[i];
      next.push({ x: .75 * a.x + .25 * b.x, y: .75 * a.y + .25 * b.y },
        { x: .25 * a.x + .75 * b.x, y: .25 * a.y + .75 * b.y });
    }
    next.push(path[path.length - 1]);
    path = next;
  }
  return path;
}

export function badgeNumbers(items: readonly MarkupItem[]) {
  const numbers = new Map<string, number>();
  for (const item of items) if (item.kind === 'number') numbers.set(item.id, numbers.size + 1);
  return numbers;
}

// Single-line digits fit a 4 × 6 grid and use the same geometry in the preview and worker.
const digits = [
  ['10 30 41 45 36 16 05 01 10'], ['02 20 26', '06 46'], ['01 10 30 41 42 04 06 46'],
  ['00 30 41 42 23 42 45 36 06'], ['30 03 44', '33 36'], ['40 00 03 33 44 45 36 06'],
  ['40 20 01 05 16 36 45 44 33 03'], ['00 40 16'],
  ['13 02 01 10 30 41 42 33 13 04 05 16 36 45 44 33'], ['06 26 45 41 30 10 01 02 13 43'],
];

export function numberGlyphs(number: number, box: MarkupBox): Point[][] {
  const chars = String(number);
  const unit = Math.min(box.height * .57 / 6, box.width * .71 / (chars.length * 6 - 2));
  const center = boxCenter(box);
  const left = center.x - (chars.length * 6 - 2) * unit / 2;
  const top = center.y - 3 * unit;
  return Array.from(chars).flatMap((char, index) => digits[Number(char)].map(path => path.split(' ').map(([x, y]) => ({
    x: left + (index * 6 + Number(x)) * unit, y: top + Number(y) * unit,
  }))));
}

export function magnifySource(point: Point, box: MarkupBox, source: Point, zoom: number): Point {
  const center = boxCenter(box);
  return { x: source.x + (point.x - center.x) / zoom, y: source.y + (point.y - center.y) / zoom };
}

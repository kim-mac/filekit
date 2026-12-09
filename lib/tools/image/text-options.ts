import type { Size } from './geometry';

export interface TextFont {
  readonly id: string;
  readonly name?: string;
  readonly blob?: Blob;
}

export const textFonts = [
  ['lato', 'Lato', 'Sans', '/fonts/pdf/Lato-Regular.ttf'],
  ['inter', 'Inter', 'Sans', '/fonts/image/Inter-Variable.ttf'],
  ['roboto', 'Roboto', 'Sans', '/fonts/image/Roboto-Variable.ttf'],
  ['montserrat', 'Montserrat', 'Sans', '/fonts/image/Montserrat-Variable.ttf'],
  ['poppins', 'Poppins', 'Sans', '/fonts/image/Poppins-Regular.ttf'],
  ['playfair', 'Playfair Display', 'Serif', '/fonts/image/PlayfairDisplay-Variable.ttf'],
  ['lora', 'Lora', 'Serif', '/fonts/image/Lora-Variable.ttf'],
  ['oswald', 'Oswald', 'Display', '/fonts/image/Oswald-Variable.ttf'],
  ['anton', 'Anton', 'Display', '/fonts/image/Anton-Regular.ttf'],
  ['bebas', 'Bebas Neue', 'Display', '/fonts/image/BebasNeue-Regular.ttf'],
  ['caveat', 'Caveat', 'Handwriting', '/fonts/image/Caveat-Variable.ttf'],
  ['pacifico', 'Pacifico', 'Handwriting', '/fonts/pdf/Pacifico-Regular.ttf'],
  ['jetbrains', 'JetBrains Mono', 'Mono', '/fonts/image/JetBrainsMono-Variable.ttf'],
  ['plex', 'IBM Plex Mono', 'Mono', '/fonts/pdf/IBMPlexMono-Regular.ttf'],
] as const;

export const textFontGroups = ['Sans', 'Serif', 'Display', 'Handwriting', 'Mono'] as const;
export const fallbackTextFont = textFonts[0];
export const maxTextLength = 2000;
export const maxTextLayers = 50;
export const maxTextFontBytes = 12 * 1024 * 1024;
export const textEffectLimits = { outlineWidth: 256, shadowBlur: 64, shadowOffset: 512, background: 1024 };

export interface Point { readonly x: number; readonly y: number }
export interface TextBox extends Point, Size {}
export type TextAlignment = 'left' | 'center' | 'right';

export interface TextShapeStyle {
  readonly text: string;
  readonly font: TextFont;
  readonly weight: 400 | 700;
  readonly italic: boolean;
  readonly alignment: TextAlignment;
  readonly lineHeight: number;
  readonly spacing: number;
  readonly uppercase: boolean;
}

export interface TextShape {
  readonly path: string;
  readonly bounds: TextBox;
  readonly syntheticBold: boolean;
  readonly fallback: boolean;
}

export interface TextLayer extends Point, TextShapeStyle {
  readonly id: string;
  readonly rotation: number;
  readonly hidden: boolean;
  readonly size: number;
  readonly color: string;
  readonly opacity: number;
  readonly outline: boolean;
  readonly outlineColor: string;
  readonly outlineWidth: number;
  readonly shadow: boolean;
  readonly shadowColor: string;
  readonly shadowBlur: number;
  readonly shadowX: number;
  readonly shadowY: number;
  readonly background: boolean;
  readonly backgroundColor: string;
  readonly backgroundPadding: number;
  readonly backgroundRadius: number;
  readonly backgroundOpacity: number;
}

export interface TextOptions { readonly layers: readonly TextLayer[] }

export const defaultTextOptions: TextOptions = { layers: [] };

export const defaultTextLayer: TextLayer = {
  id: '', text: 'Your text', font: { id: 'lato' }, x: 0, y: 0, rotation: 0, hidden: false,
  size: 48, weight: 400, italic: false, color: '#ffffff', opacity: 100, alignment: 'center',
  lineHeight: 1.2, spacing: 0, uppercase: false,
  outline: false, outlineColor: '#000000', outlineWidth: 4,
  shadow: false, shadowColor: '#000000', shadowBlur: 5, shadowX: 2, shadowY: 3,
  background: false, backgroundColor: '#171717', backgroundPadding: 10, backgroundRadius: 6, backgroundOpacity: 80,
};

export function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

export function parseTextOptions(value: unknown): TextOptions {
  const layers = (value as Partial<TextOptions> | null)?.layers;
  return Array.isArray(layers) ? { layers: layers.slice(0, maxTextLayers) } : defaultTextOptions;
}

export function hasText(layer: TextLayer) {
  return !layer.hidden && layer.opacity > 0 && Boolean(layer.text.trim());
}

export const textPresets = {
  Meme: { font: { id: 'anton' }, weight: 700, uppercase: true, outline: true, outlineWidth: 5 },
  'Caption bar': { font: { id: 'lato' }, background: true, backgroundRadius: 2, backgroundOpacity: 86 },
  Headline: { font: { id: 'playfair' }, weight: 700, shadow: true, shadowBlur: 6 },
  'Subtle label': { font: { id: 'plex' }, color: '#ffffff', opacity: 82, background: true, backgroundOpacity: 45 },
  'Neon glow': { font: { id: 'montserrat' }, weight: 700, color: '#defcff', shadow: true, shadowColor: '#00e5ff',
    shadowX: 0, shadowY: 0, shadowBlur: 10, outline: true, outlineColor: '#35c5ea', outlineWidth: 2 },
} as const satisfies Record<string, Partial<TextLayer>>;

export function textPreset(layer: TextLayer, name: keyof typeof textPresets): TextLayer {
  const { id, text, x, y, rotation, size, hidden } = layer;
  const style = { ...defaultTextLayer, ...textPresets[name] };
  return {
    ...style, id, text, x, y, rotation, size, hidden,
    ...scaledTextEffects(style, size),
  };
}

export function scaledTextEffects(layer: TextLayer, size: number) {
  const scale = size / defaultTextLayer.size;
  return {
    outlineWidth: Math.min(textEffectLimits.outlineWidth, Math.round(layer.outlineWidth * scale * 10) / 10),
    shadowBlur: Math.min(textEffectLimits.shadowBlur, Math.round(layer.shadowBlur * scale * 10) / 10),
    shadowX: clamp(Math.round(layer.shadowX * scale), -textEffectLimits.shadowOffset, textEffectLimits.shadowOffset),
    shadowY: clamp(Math.round(layer.shadowY * scale), -textEffectLimits.shadowOffset, textEffectLimits.shadowOffset),
    backgroundPadding: Math.min(textEffectLimits.background, Math.round(layer.backgroundPadding * scale)),
    backgroundRadius: Math.min(textEffectLimits.background, Math.round(layer.backgroundRadius * scale)),
  };
}

export function textLines(widths: readonly number[], advance: number, alignment: TextAlignment): Point[] {
  const half = Math.max(0, ...widths) / 2;
  return widths.map((width, index) => ({
    x: alignment === 'left' ? -half : alignment === 'right' ? half - width : width === 0 ? 0 : -width / 2,
    y: (index - (widths.length - 1) / 2) * advance,
  }));
}

export function textBounds(shape: TextShape, layer: TextLayer): TextBox {
  const padding = layer.background ? layer.backgroundPadding : 0;
  const { x, y, width, height } = shape.bounds;
  return {
    x: x * layer.size - padding, y: y * layer.size - padding,
    width: width * layer.size + 2 * padding, height: height * layer.size + 2 * padding,
  };
}

export function rotatePoint(point: Point, degrees: number): Point {
  const radians = degrees * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return { x: point.x * cos - point.y * sin, y: point.x * sin + point.y * cos };
}

export function rotatedTextBounds(box: TextBox, rotation: number): TextBox {
  const corners = [
    { x: box.x, y: box.y }, { x: box.x + box.width, y: box.y },
    { x: box.x, y: box.y + box.height }, { x: box.x + box.width, y: box.y + box.height },
  ].map(point => rotatePoint(point, rotation));
  const x = Math.min(...corners.map(point => point.x));
  const y = Math.min(...corners.map(point => point.y));
  return { x, y, width: Math.max(...corners.map(point => point.x)) - x, height: Math.max(...corners.map(point => point.y)) - y };
}

function snapAxis(position: number, length: number, start: number, span: number, tolerance: number) {
  const deltas = [-position - start, length / 2 - position - start - span / 2, length - position - start - span];
  const index = deltas.reduce((nearest, delta, i) => Math.abs(delta) < Math.abs(deltas[nearest]) ? i : nearest, 0);
  if (Math.abs(deltas[index]) > tolerance) return { position };
  return { position: position + deltas[index], guide: index * length / 2 };
}

export function snapText(center: Point, image: Size, bounds: Size & Partial<Point>, rotation: number, tolerance: number) {
  const box = rotatedTextBounds({ x: bounds.x ?? -bounds.width / 2, y: bounds.y ?? -bounds.height / 2, ...bounds }, rotation);
  const horizontal = snapAxis(center.x, image.width, box.x, box.width, tolerance);
  const vertical = snapAxis(center.y, image.height, box.y, box.height, tolerance);
  return { x: horizontal.position, y: vertical.position, guideX: horizontal.guide, guideY: vertical.guide };
}

export function textAngle(center: Point, start: Point, next: Point, rotation: number) {
  const angle = (point: Point) => Math.atan2(point.y - center.y, point.x - center.x);
  return Math.round((rotation + (angle(next) - angle(start)) * 180 / Math.PI + 540) % 360 - 180);
}

export function textHandleAt(point: Point, handles: { rotate: Point; resize: Point }) {
  const distance = (center: Point) => Math.hypot(point.x - center.x, point.y - center.y);
  return distance(handles.rotate) <= distance(handles.resize) ? 'rotate' : 'resize';
}

export function resizeText(center: Point, start: Point, next: Point, size: number) {
  const distance = (point: Point) => Math.hypot(point.x - center.x, point.y - center.y);
  return clamp(Math.round(size * distance(next) / Math.max(1, distance(start))), 1, 8192);
}

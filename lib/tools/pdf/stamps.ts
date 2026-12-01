import { parseRanges } from './layout';
import { textFonts, type Font } from './overlay';
import type { PageRef } from './pages';

export const positions = {
  'top-left': 'Top left', 'top-center': 'Top center', 'top-right': 'Top right',
  'bottom-left': 'Bottom left', 'bottom-center': 'Bottom center', 'bottom-right': 'Bottom right',
} as const;
export type Position = keyof typeof positions;
export const numberFormats = { number: '1', page: 'Page 1', 'page-total': 'Page 1 of N', fraction: '1/N' } as const;
export const pageScopes = { all: 'All pages', range: 'Page range', odd: 'Odd pages', even: 'Even pages' } as const;

export interface NumberingOptions {
  position: Position;
  format: keyof typeof numberFormats;
  start: number;
  skipFirst: boolean;
  font: Font;
  size: number;
  margin: number;
}

export interface WatermarkOptions {
  mode: 'text' | 'image';
  text: string;
  image?: Blob;
  imageName?: string;
  font: Font;
  size: number;
  color: string;
  opacity: number;
  rotation: number;
  position: Position | 'center' | 'tiled';
  scope: keyof typeof pageScopes;
  range: string;
}

export type Stamp =
  | { kind: 'watermark'; options: WatermarkOptions }
  | { kind: 'number'; text: string; options: NumberingOptions };
export interface DraftStamp { pageId: string; kind: Stamp['kind']; stamp?: Stamp }

export interface StampOperation {
  kind: 'stamps';
  stampKind: Stamp['kind'];
  entries: { id: string; stamp: Stamp }[];
}

export const defaultNumbering: NumberingOptions = {
  position: 'bottom-center', format: 'number', start: 1, skipFirst: false, font: 'lato', size: 12, margin: 24,
};
export const defaultWatermark: WatermarkOptions = {
  mode: 'text', text: '', font: 'lato', size: 48, color: '#222222', opacity: 30, rotation: -35,
  position: 'center', scope: 'all', range: '',
};

function bounded(value: unknown, min: number, max: number, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

function choice<T extends string>(value: unknown, choices: readonly T[], fallback: T): T {
  return choices.includes(value as T) ? value as T : fallback;
}

export function parseNumbering(input: unknown): NumberingOptions {
  const values = (input ?? {}) as Partial<NumberingOptions>;
  return {
    position: choice(values.position, Object.keys(positions) as Position[], defaultNumbering.position),
    format: choice(values.format, Object.keys(numberFormats) as NumberingOptions['format'][], defaultNumbering.format),
    start: Math.round(bounded(values.start, 0, 999999, 1)),
    skipFirst: values.skipFirst === true,
    font: choice(values.font, textFonts, 'lato'),
    size: bounded(values.size, 6, 72, 12),
    margin: bounded(values.margin, 0, 144, 24),
  };
}

export function parseWatermark(input: unknown): WatermarkOptions {
  const values = (input ?? {}) as Partial<WatermarkOptions>;
  return {
    mode: values.mode === 'image' ? 'image' : 'text',
    text: typeof values.text === 'string' ? values.text.trim().slice(0, 160) : '',
    image: values.image instanceof Blob ? values.image : undefined,
    imageName: typeof values.imageName === 'string' ? values.imageName : undefined,
    font: choice(values.font, textFonts, 'lato'),
    size: bounded(values.size, 6, 240, 48),
    color: /^#[0-9a-f]{6}$/i.test(values.color ?? '') ? values.color! : defaultWatermark.color,
    opacity: bounded(values.opacity, 1, 100, 30),
    rotation: bounded(values.rotation, -180, 180, -35),
    position: choice(values.position, [...Object.keys(positions), 'center', 'tiled'] as WatermarkOptions['position'][], 'center'),
    scope: choice(values.scope, Object.keys(pageScopes) as WatermarkOptions['scope'][], 'all'),
    range: typeof values.range === 'string' ? values.range : '',
  };
}

export function watermarkStamps(pages: readonly PageRef[], options: WatermarkOptions): StampOperation {
  const { scope, range, ...appearance } = options;
  const included = scope === 'range' ? new Set(parseRanges(range, pages.length).flat()) : undefined;
  const stamp: Stamp = { kind: 'watermark', options: { ...appearance, image: options.mode === 'image' ? options.image : undefined,
    scope: 'all', range: '', imageName: undefined } };
  return { kind: 'stamps', stampKind: 'watermark', entries: pages.flatMap(({ id }, index) =>
    (included ? included.has(index) : scope === 'odd' ? index % 2 === 0 : scope === 'even' ? index % 2 === 1 : true)
      ? [{ id, stamp }] : []) };
}

export function numberStamps(pages: readonly PageRef[], options: NumberingOptions): StampOperation {
  const { start, skipFirst, format } = options;
  const numbered = skipFirst ? pages.slice(1) : pages;
  const total = start + numbered.length - 1;
  return { kind: 'stamps', stampKind: 'number', entries: numbered.map(({ id }, index) => {
    const number = start + index;
    const text = format === 'number' ? String(number)
      : format === 'page' ? `Page ${number}`
        : format === 'fraction' ? `${number}/${total}` : `Page ${number} of ${total}`;
    return { id, stamp: { kind: 'number', text, options } };
  }) };
}

import type { Size } from './geometry';
import { clamp, defaultTextLayer, fallbackTextFont, textFonts, type Point, type TextBox } from './text-options';

export interface WatermarkSettings {
  readonly mode: 'text' | 'logo';
  readonly text: string;
  readonly font: string;
  readonly color: string;
  readonly size: number;
  readonly opacity: number;
  readonly rotation: number;
  readonly outline: boolean;
  readonly layout: 'single' | 'tiled';
  readonly position: Point;
  readonly margin: number;
  readonly spacing: number;
}

export interface WatermarkLogo extends Size {
  readonly id: string;
  readonly blob: Blob;
  readonly thumbnail: Blob;
}

export interface WatermarkOptions extends WatermarkSettings {
  readonly logo?: WatermarkLogo;
  readonly applyToAll?: boolean;
}

export const watermarkLimits = { size: [2, 60], opacity: [5, 100], rotation: [-90, 90], margin: [0, 25], spacing: [3, 40] } as const;
export const watermarkTextLimit = 160;
export const watermarkRotation = { single: 0, tiled: -30 } as const;

export function defaultWatermark(): WatermarkSettings {
  return {
    mode: 'text', text: `© ${new Date().getFullYear()}`, font: fallbackTextFont[0], color: '#ffffff', size: 18, opacity: 45,
    rotation: watermarkRotation.single, outline: false, layout: 'single', position: { x: 100, y: 100 }, margin: 4, spacing: 12,
  };
}

export function parseWatermarkSettings(value: unknown): WatermarkSettings {
  const defaults = defaultWatermark();
  const input = value as Partial<WatermarkSettings> | undefined;
  const number = (value: unknown, fallback: number, [min, max]: readonly [number, number]) =>
    typeof value === 'number' && Number.isFinite(value) ? clamp(value, min, max) : fallback;
  const layout = input?.layout === 'tiled' ? 'tiled' : 'single';
  const font = textFonts.find(([id]) => id === input?.font)?.[0] ?? defaults.font;
  return {
    mode: input?.mode === 'logo' ? 'logo' : 'text',
    text: typeof input?.text === 'string' ? input.text.slice(0, watermarkTextLimit) : defaults.text,
    font, color: typeof input?.color === 'string' && /^#[\da-f]{6}$/i.test(input.color) ? input.color : defaults.color,
    size: number(input?.size, defaults.size, watermarkLimits.size),
    opacity: number(input?.opacity, defaults.opacity, watermarkLimits.opacity),
    rotation: number(input?.rotation, watermarkRotation[layout], watermarkLimits.rotation),
    outline: input?.outline === true, layout,
    position: { x: number(input?.position?.x, 100, [0, 100]), y: number(input?.position?.y, 100, [0, 100]) },
    margin: number(input?.margin, defaults.margin, watermarkLimits.margin),
    spacing: number(input?.spacing, defaults.spacing, watermarkLimits.spacing),
  };
}

export function isWatermarkLogo(value: unknown): value is WatermarkLogo {
  const logo = value as Partial<WatermarkLogo> | undefined;
  return typeof logo?.id === 'string' && logo.blob instanceof Blob && logo.thumbnail instanceof Blob &&
    Number.isFinite(logo.width) && Number.isFinite(logo.height) && logo.width! > 0 && logo.height! > 0;
}

export function parseWatermarkOptions(value: unknown): WatermarkOptions {
  const input = value as Partial<WatermarkOptions> | undefined;
  return {
    ...parseWatermarkSettings(value),
    logo: isWatermarkLogo(input?.logo) ? input.logo : undefined,
    applyToAll: typeof input?.applyToAll === 'boolean' ? input.applyToAll : undefined,
  };
}

export function hasWatermark(options: WatermarkOptions) {
  return options.mode === 'logo' ? Boolean(options.logo) : Boolean(options.text.trim());
}

export function watermarkMarkSize({ width, height }: Size, percent: number) {
  return Math.min(width, height) * percent / 100;
}

export function watermarkText(settings: WatermarkSettings) {
  const color = Number.parseInt(settings.color.slice(1), 16);
  const lightness = ((color >> 16) * .299 + ((color >> 8) & 255) * .587 + (color & 255) * .114);
  return { ...defaultTextLayer, text: settings.text, font: { id: settings.font }, color: settings.color,
    outline: settings.outline, outlineColor: lightness >= 128 ? '#000000' : '#ffffff', rotation: settings.rotation };
}

export function watermarkTravel(size: Size, box: Size, margin: number) {
  const inset = watermarkMarkSize(size, margin);
  return { width: Math.max(0, size.width - box.width - 2 * inset), height: Math.max(0, size.height - box.height - 2 * inset) };
}

export function* watermarkPositions(size: Size, box: TextBox, settings: WatermarkSettings): Generator<Point> {
  const { width, height } = size;
  if (settings.layout === 'single') {
    const travel = watermarkTravel(size, box, settings.margin);
    yield {
      x: (width - box.width - travel.width) / 2 - box.x + travel.width * settings.position.x / 100,
      y: (height - box.height - travel.height) / 2 - box.y + travel.height * settings.position.y / 100,
    };
    return;
  }

  const gap = watermarkMarkSize(size, settings.spacing);
  const pitchX = box.width + gap;
  const pitchY = box.height + gap;
  const columns = Math.ceil(width / (2 * pitchX));
  const rows = Math.ceil(height / (2 * pitchY));
  for (let row = -rows; row <= rows; row++) {
    for (let column = -columns; column <= columns; column++) {
      yield { x: width / 2 - box.x - box.width / 2 + column * pitchX,
        y: height / 2 - box.y - box.height / 2 + row * pitchY };
    }
  }
}

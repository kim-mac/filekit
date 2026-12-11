import { originalBaseName, sanitizeBaseName } from '../../core/file-name';
import type { BackgroundOptions } from './background-options';
import type { BlurEdit } from './blur-options';
import type { AdjustOptions } from './adjust-options';
import type { BeautifyOptions } from './beautify-options';
import type { ImageGeometry, Size } from './geometry';
import type { UpscaleOptions } from './upscale-options';
import type { TextOptions } from './text-options';
import type { MarkupOptions } from './markup-options';
import type { WatermarkOptions } from './watermark-options';

export const outputFormats = {
  jpeg: { label: 'JPG (JPEG)', mime: 'image/jpeg', extension: 'jpg', lossy: true, alpha: false },
  png: { label: 'PNG', mime: 'image/png', extension: 'png', lossy: false, alpha: true },
  webp: { label: 'WebP', mime: 'image/webp', extension: 'webp', lossy: true, alpha: true },
  avif: { label: 'AVIF', mime: 'image/avif', extension: 'avif', lossy: true, alpha: true },
  gif: { label: 'GIF', mime: 'image/gif', extension: 'gif', lossy: false, alpha: true },
  bmp: { label: 'BMP', mime: 'image/bmp', extension: 'bmp', lossy: false, alpha: false },
  tiff: { label: 'TIFF', mime: 'image/tiff', extension: 'tiff', lossy: false, alpha: true },
  ico: { label: 'ICO', mime: 'image/vnd.microsoft.icon', extension: 'ico', lossy: false, alpha: true },
} as const;

export type OutputFormat = keyof typeof outputFormats;
export type InputFormat = 'jpeg' | 'png' | 'webp' | 'avif' | 'gif' | 'heic' | 'bmp';
export type OutputSelection = 'original' | OutputFormat;
export const iconSizes = [16, 32, 48, 64, 128, 256] as const;
export type IconSize = typeof iconSizes[number];

export interface ConvertOptions {
  readonly format: OutputSelection;
  readonly quality: number;
  readonly background: string;
  readonly iconSizes?: readonly IconSize[];
  readonly keepMetadata?: boolean;
}

export interface ResolvedOutput extends ConvertOptions {
  readonly format: OutputFormat;
}

export interface ImageState {
  readonly geometry: ImageGeometry;
  readonly backgroundEdit?: BackgroundOptions;
  readonly backgroundAfterBlur?: number;
  readonly blurEdits?: readonly BlurEdit[];
  readonly adjustEdit?: AdjustOptions;
  readonly upscaleEdit?: UpscaleOptions;
  readonly resizeEdit?: Size;
  readonly beautifyEdit?: BeautifyOptions;
  readonly textEdit?: TextOptions;
  readonly markupEdit?: MarkupOptions;
  readonly watermarkEdit?: WatermarkOptions;
  readonly output: ConvertOptions;
}

export const defaultConvertOptions = { format: 'png', quality: 85, background: '#ffffff' } as const satisfies ResolvedOutput;
export const keepOriginalOptions: ConvertOptions = { ...defaultConvertOptions, format: 'original' };

export function resolveOutput(format: InputFormat, options: ConvertOptions): ResolvedOutput {
  return { ...options, format: options.format === 'original' ? (format === 'heic' ? 'jpeg' : format) : options.format };
}

export function canReuseEncoding(format: InputFormat, output: ResolvedOutput, edited: boolean) {
  return !edited && format === output.format && (
    !outputFormats[output.format].lossy || output.quality === keepOriginalOptions.quality
  );
}

export function outputName(input: string, format: OutputFormat, baseName?: string): string {
  const stem = (baseName && sanitizeBaseName(baseName)) || originalBaseName(input);
  return `${stem}.${outputFormats[format].extension}`;
}

export function transparencyWarning(output: ResolvedOutput) {
  const format = output.format === 'jpeg' ? 'JPG' : outputFormats[output.format].label;
  const color = output.background.toLowerCase();
  const fill = color === '#ffffff' ? 'white' : color === '#000000' ? 'black' : color.toUpperCase();
  return `${format} doesn't support transparency — transparent areas will be filled with ${fill}.`;
}

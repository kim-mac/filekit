import type { Size } from './geometry';

export type CompressionFormat = 'original' | 'jpeg' | 'png' | 'webp' | 'avif';
export type CompressionPreset = 'balanced' | 'smaller' | 'smallest';

export interface CompressionOptions {
  mode: 'preset' | 'target';
  preset: CompressionPreset;
  target: string;
  unit: 'KB' | 'MB';
  format: CompressionFormat;
  limitDimensions: boolean;
  width: string;
  height: string;
  keepMetadata: boolean;
}

export const defaultCompression: CompressionOptions = {
  mode: 'preset', preset: 'balanced', target: '200', unit: 'KB', format: 'original',
  limitDimensions: false, width: '', height: '', keepMetadata: false,
};

export function parseCompression(value: unknown): CompressionOptions {
  const options = (value ?? {}) as Partial<CompressionOptions>;
  return {
    mode: options.mode === 'target' ? 'target' : 'preset',
    preset: options.preset === 'smaller' || options.preset === 'smallest' ? options.preset : 'balanced',
    target: typeof options.target === 'string' ? options.target : defaultCompression.target,
    unit: options.unit === 'MB' ? 'MB' : 'KB',
    format: options.format === 'jpeg' || options.format === 'png' || options.format === 'webp' || options.format === 'avif' ? options.format : 'original',
    limitDimensions: options.limitDimensions === true,
    width: typeof options.width === 'string' ? options.width : '',
    height: typeof options.height === 'string' ? options.height : '',
    keepMetadata: options.keepMetadata === true,
  };
}

export function targetBytes(options: CompressionOptions) {
  return options.mode === 'target' ? Math.floor(Number(options.target) * (options.unit === 'MB' ? 1_000_000 : 1_000)) : undefined;
}

export function compressionSize(size: Size, options: CompressionOptions, mobile: boolean): Size {
  const width = options.limitDimensions && options.width ? Number(options.width) : Infinity;
  const height = options.limitDimensions && options.height ? Number(options.height) : Infinity;
  const scale = Math.min(1, width / size.width, height / size.height,
    mobile ? Math.sqrt(16_000_000 / (size.width * size.height)) : 1,
    mobile ? 8192 / Math.max(size.width, size.height) : 1);
  return { width: Math.max(1, Math.floor(size.width * scale)), height: Math.max(1, Math.floor(size.height * scale)) };
}

export function compressionOptionError(options: CompressionOptions) {
  const bytes = targetBytes(options);
  if (bytes !== undefined && (!Number.isSafeInteger(bytes) || bytes < 1)) return 'Enter a target size greater than zero.';
  if (!options.limitDimensions) return;
  if (!options.width && !options.height) return 'Enter a maximum width or height.';
  if ([options.width, options.height].some(value => value && (!Number.isSafeInteger(Number(value)) || Number(value) < 1))) {
    return 'Use whole pixel values greater than zero.';
  }
}

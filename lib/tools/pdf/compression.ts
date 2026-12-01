export type CompressionPreset = 'light' | 'balanced' | 'strong' | 'custom';

export interface CompressionOptions {
  readonly preset: CompressionPreset;
  readonly dpi: number;
  readonly quality: number;
  readonly grayscale: boolean;
  readonly linearize: boolean;
}

export const compressionPresets = {
  light: { dpi: 300, quality: 90 },
  balanced: { dpi: 150, quality: 75 },
  strong: { dpi: 96, quality: 55 },
} as const;

export const defaultCompressionOptions: CompressionOptions = {
  preset: 'balanced', ...compressionPresets.balanced, grayscale: false, linearize: false,
};

export function parseCompressionOptions(value: unknown): CompressionOptions {
  const input = value && typeof value === 'object' ? value as Partial<CompressionOptions> : {};
  const { preset = 'balanced' } = input;
  if (preset !== 'light' && preset !== 'balanced' && preset !== 'strong' && preset !== 'custom') {
    return defaultCompressionOptions;
  }
  const settings = preset === 'custom' ? {
    dpi: bounded(input.dpi, defaultCompressionOptions.dpi, 72, 300),
    quality: bounded(input.quality, defaultCompressionOptions.quality, 1, 100),
  } : compressionPresets[preset];
  return { preset, ...settings, grayscale: input.grayscale === true, linearize: input.linearize === true };
}

function bounded(value: unknown, fallback: number, min: number, max: number) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(min, Math.min(max, Math.round(value))) : fallback;
}

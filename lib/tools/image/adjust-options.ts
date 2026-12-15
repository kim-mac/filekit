export const adjustmentGroups = [
  ['Light', ['brightness', 'contrast', 'highlights', 'shadows']],
  ['Color', ['saturation', 'warmth', 'tint']],
  ['Detail', ['sharpen', 'vignette', 'grain']],
] as const;

export type Adjustment = (typeof adjustmentGroups)[number][1][number];
const adjustments = adjustmentGroups.flatMap(([, keys]) => keys);
const neutral: Record<Adjustment, number> = {
  brightness: 0, contrast: 0, highlights: 0, shadows: 0,
  saturation: 0, warmth: 0, tint: 0, sharpen: 0, vignette: 0, grain: 0,
};

export const adjustmentPresets = {
  Original: {},
  Vivid: { brightness: 6, contrast: 18, saturation: 32, sharpen: 14 },
  Warm: { warmth: 34, saturation: 10, shadows: 8 },
  Cool: { warmth: -34, tint: 6, highlights: 8, saturation: 8 },
  'B&W': { saturation: -100 },
  Vintage: { contrast: -18, saturation: -30, warmth: 24, shadows: 12, vignette: 24, grain: 26 },
  Fade: { contrast: -30, highlights: -12, shadows: 24, saturation: -18 },
  Drama: { contrast: 42, highlights: -28, shadows: -24, saturation: -12, sharpen: 20, vignette: 36 },
  Invert: {},
} satisfies Record<string, Partial<Record<Adjustment, number>>>;

export type AdjustmentFilter = keyof typeof adjustmentPresets;
export type AdjustOptions = Readonly<Record<Adjustment, number> & { filter: AdjustmentFilter; strength: number }>;
export const adjustmentFilters = Object.keys(adjustmentPresets) as AdjustmentFilter[];
export const defaultAdjust: AdjustOptions = { ...neutral, filter: 'Original', strength: 100 };

export function presetAdjust(filter: AdjustmentFilter): AdjustOptions {
  return { ...defaultAdjust, ...adjustmentPresets[filter], filter };
}

export function adjustmentMin(key: Adjustment | 'strength') {
  return key === 'strength' || adjustmentGroups[2][1].some(detail => detail === key) ? 0 : -100;
}

export function hasAdjustments(options: AdjustOptions) {
  return options.strength > 0 && (options.filter === 'Invert' || adjustments.some(key => options[key] !== 0));
}

export function parseAdjust(input: unknown): AdjustOptions {
  const raw = (input ?? {}) as Partial<AdjustOptions>;
  const bounded = (value: unknown, min: number, fallback: number) =>
    typeof value === 'number' && Number.isFinite(value) ? Math.max(min, Math.min(100, Math.round(value))) : fallback;
  const result = {
    ...neutral,
    filter: raw.filter && adjustmentFilters.includes(raw.filter) ? raw.filter : defaultAdjust.filter,
    strength: bounded(raw.strength, 0, defaultAdjust.strength),
  };
  for (const key of adjustments) result[key] = bounded(raw[key], adjustmentMin(key), 0);
  return result;
}

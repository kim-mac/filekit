import type { Size } from './geometry';

export const beautifyCanvases = {
  auto: 'Auto (image + padding)', x: 'X post (16:9)', square: 'Square (1:1)',
  portrait: 'Portrait (4:5)', story: 'Story (9:16)', custom: 'Custom',
} as const;
const presetSizes = {
  x: { width: 1600, height: 900 }, square: { width: 1080, height: 1080 },
  portrait: { width: 1080, height: 1350 }, story: { width: 1080, height: 1920 },
};

const beautifyBackgrounds = {
  gradient: 'Gradient', abstract: 'Abstract', image: 'From image', solid: 'Solid color', transparent: 'Transparent',
  'custom-image': 'Custom image',
} as const;
export const beautifyImageModes = { fill: 'Fill', fit: 'Fit', tile: 'Tile' } as const;
const imageAnchors = {
  'top-left': [0, 0], top: [.5, 0], 'top-right': [1, 0],
  left: [0, .5], center: [.5, .5], right: [1, .5],
  'bottom-left': [0, 1], bottom: [.5, 1], 'bottom-right': [1, 1],
} as const;
export const beautifyImagePositions = {
  'top-left': 'Top left', top: 'Top', 'top-right': 'Top right', left: 'Left', center: 'Center',
  right: 'Right', 'bottom-left': 'Bottom left', bottom: 'Bottom', 'bottom-right': 'Bottom right',
} as const satisfies Record<keyof typeof imageAnchors, string>;
export const beautifyShadows = { none: 'None', soft: 'Soft', medium: 'Medium', strong: 'Strong' } as const;
export const beautifyBorders = { none: 'None', light: 'Light inset', dark: 'Dark inset' } as const;
export const beautifyFrames = { none: 'None', mac: 'macOS-style', light: 'Browser (light)', dark: 'Browser (dark)' } as const;
export const beautifyCaptions = { none: 'Off', above: 'Above image', below: 'Below image' } as const;
export const imageBackgrounds = { blur: 'Blurred image', colors: 'Color gradient' } as const;
export const abstractStyles = { blobs: 'Soft blobs', waves: 'Waves', grain: 'Grain', glow: 'Glow' } as const;

type Gradient = { colors: readonly [string, string, ...string[]]; angle?: number };
export const gradientPresets = {
  'Blue Hour': { colors: ['#172554', '#2563eb', '#67e8f9'], angle: 130 },
  'Peach Sky': { colors: ['#fb7185', '#fbbf24', '#fff1e6'], angle: 120 },
  'Dream Violet': { colors: ['#312e81', '#7c3aed', '#f0abfc'], angle: 120 },
  'Pine Mist': { colors: ['#052e2b', '#047857', '#a7f3d0'], angle: 145 },
  'Soft Linen': { colors: ['#f5e7d8', '#b8a49d'], angle: 150 },
  'Rose Quartz': { colors: ['#701a39', '#dc6494', '#ffdce4'], angle: 120 },
  'Ocean Glass': { colors: ['#082f49', '#0e7490', '#99f6e4'], angle: 110 },
  'Ink': { colors: ['#111827', '#465168'], angle: 135 },
  'Northern Lights': { colors: ['#070e29', '#3c57c7', '#60f4c4', '#a376f7'] },
  'Sorbet': { colors: ['#f4c4db', '#ff7f99', '#ffd899', '#f5ecff'] },
  'Poolside': { colors: ['#103b76', '#277bd5', '#65f6e8', '#a2c8ff'] },
  'Greenhouse': { colors: ['#143331', '#82ac61', '#e4edaa', '#4db6a3'] },
  'After Dark': { colors: ['#110d29', '#4a2391', '#7f67df', '#bc397a'] },
  'Clay': { colors: ['#673646', '#de815f', '#f6bf9b', '#da9cac'] },
} as const satisfies Record<string, Gradient>;

export const abstractPalettes = {
  Aurora: ['#0d1236', '#6759fa', '#29c6c4', '#aac0ff'],
  Sunset: ['#451632', '#d95870', '#fba052', '#f9ddad'],
  Lagoon: ['#052d43', '#167da5', '#28ab9c', '#9bf2c1'],
  Petal: ['#482658', '#b56fa7', '#e7a6ac', '#ffe0cd'],
  Slate: ['#111827', '#3c4d68', '#6d8399', '#cdd6e4'],
} as const;

export interface BeautifyImage {
  readonly id: string;
  readonly blob: Blob;
}

export interface BeautifyImagePreview {
  readonly frame: ImageData;
  readonly size: Size;
}

export interface BeautifyOptions {
  readonly canvas: keyof typeof beautifyCanvases;
  readonly customWidth: number;
  readonly customHeight: number;
  readonly padding: number;
  readonly radius: number;
  readonly scale: 1 | 2 | 3;
  readonly shadow: keyof typeof beautifyShadows;
  readonly opacity: number;
  readonly border: keyof typeof beautifyBorders;
  readonly background: keyof typeof beautifyBackgrounds;
  readonly preset: keyof typeof gradientPresets | 'custom';
  readonly colors: readonly [string, string, string];
  readonly threeColors: boolean;
  readonly angle: number;
  readonly solid: string;
  readonly abstract: keyof typeof abstractStyles;
  readonly palette: keyof typeof abstractPalettes;
  readonly seed: number;
  readonly abstractSeeds?: Readonly<Partial<Record<keyof typeof abstractStyles, number>>>;
  readonly fromImage: keyof typeof imageBackgrounds;
  readonly customImage?: BeautifyImage;
  readonly imageMode: keyof typeof beautifyImageModes;
  readonly imagePosition: keyof typeof beautifyImagePositions;
  readonly imageBlur: number;
  readonly imageOverlay: number;
  readonly frame: keyof typeof beautifyFrames;
  readonly caption: keyof typeof beautifyCaptions;
  readonly text: string;
  readonly fontSize: number;
  readonly textColor: string;
  readonly mobile: boolean;
}

export const defaultBeautify: BeautifyOptions = {
  canvas: 'auto', customWidth: 1200, customHeight: 800, padding: 48, radius: 20, scale: 2,
  shadow: 'medium', opacity: 45, border: 'none', background: 'gradient', preset: 'Blue Hour',
  colors: ['#172554', '#2563eb', '#67e8f9'], threeColors: false, angle: 130, solid: '#25375c',
  abstract: 'blobs', palette: 'Aurora', seed: 36, fromImage: 'colors', frame: 'none',
  imageMode: 'fill', imagePosition: 'center', imageBlur: 0, imageOverlay: 0,
  caption: 'none', text: '', fontSize: 24, textColor: '#ffffff', mobile: false,
};

const color = (value: unknown) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
const integer = (value: number, min: number, max: number) => Number.isInteger(value) && value >= min && value <= max;

export function parseBeautify(value: unknown): BeautifyOptions {
  if (value === defaultBeautify) return defaultBeautify;
  if (typeof value !== 'object' || value === null) throw new Error('Invalid Beautify options.');
  const options = {
    imageMode: defaultBeautify.imageMode, imagePosition: defaultBeautify.imagePosition,
    imageBlur: defaultBeautify.imageBlur, imageOverlay: defaultBeautify.imageOverlay,
    ...value,
  } as BeautifyOptions;
  const { canvas, customWidth, customHeight, padding, radius, scale, shadow, opacity, border, background, preset,
    colors, threeColors, angle, solid, abstract, palette, seed, abstractSeeds, fromImage, customImage, imageMode, imagePosition,
    imageBlur, imageOverlay, frame, caption, text, fontSize, textColor, mobile } = options;
  if (!Object.hasOwn(beautifyCanvases, canvas) || !integer(customWidth, 1, 8192) || !integer(customHeight, 1, 8192) ||
      !integer(padding, 0, 256) || !integer(radius, 0, 128) || !integer(scale, 1, 3) ||
      !Object.hasOwn(beautifyShadows, shadow) || !integer(opacity, 0, 100) || !Object.hasOwn(beautifyBorders, border) ||
      !Object.hasOwn(beautifyBackgrounds, background) || (preset !== 'custom' && !Object.hasOwn(gradientPresets, preset)) ||
      !Array.isArray(colors) || colors.length !== 3 || !colors.every(color) || typeof threeColors !== 'boolean' ||
      !integer(angle, 0, 360) || !color(solid) || !Object.hasOwn(abstractStyles, abstract) ||
      !Object.hasOwn(abstractPalettes, palette) || !integer(seed, 0, 0xffffffff) || !Object.hasOwn(imageBackgrounds, fromImage) ||
      (abstractSeeds !== undefined && (!abstractSeeds || typeof abstractSeeds !== 'object' ||
        !Object.entries(abstractSeeds).every(([style, seed]) => Object.hasOwn(abstractStyles, style) && integer(seed, 0, 0xffffffff)))) ||
      !Object.hasOwn(beautifyImageModes, imageMode) || !Object.hasOwn(imageAnchors, imagePosition) ||
      !integer(imageBlur, 0, 100) || !integer(imageOverlay, -100, 100) ||
      (background === 'custom-image' && (!customImage || typeof customImage.id !== 'string' || !(customImage.blob instanceof Blob))) ||
      !Object.hasOwn(beautifyFrames, frame) || !Object.hasOwn(beautifyCaptions, caption) ||
      typeof text !== 'string' || text.length > 120 || /[\u0000-\u001f]/.test(text) ||
      !integer(fontSize, 12, 64) || !color(textColor) || typeof mobile !== 'boolean') {
    throw new Error('Check the canvas dimensions and Beautify settings.');
  }
  return options;
}

export interface BeautifyRect extends Size { readonly x: number; readonly y: number }

export function beautifyImageLayout(canvas: Size, source: Size, mode: BeautifyOptions['imageMode'],
  position: BeautifyOptions['imagePosition'], scale: number) {
  const widthRatio = canvas.width / source.width;
  const heightRatio = canvas.height / source.height;
  const repeat = mode === 'tile';
  const factor = repeat ? scale : mode === 'fill' ? Math.max(widthRatio, heightRatio) : Math.min(widthRatio, heightRatio);
  const width = source.width * factor;
  const height = source.height * factor;
  const [horizontal, vertical] = imageAnchors[position];
  return { x: horizontal * (canvas.width - width) || 0, y: vertical * (canvas.height - height) || 0, width, height, repeat };
}

export const beautifyMobilePixels = 16_000_000;
export const beautifyMobileEdge = 8192;

export function beautifyLayout(source: Size, options: BeautifyOptions, mobile = options.mobile, previewEdge = Infinity) {
  const requestedBar = options.frame === 'none' ? 0 : 32;
  const requestedCaption = options.caption !== 'none' && options.text.trim() ? Math.ceil(options.fontSize * 1.75) : 0;
  const base = options.canvas === 'auto' ? {
    width: source.width + options.padding * 2,
    height: source.height + options.padding * 2 + requestedBar + requestedCaption,
  } : options.canvas === 'custom' ? { width: options.customWidth, height: options.customHeight } : presetSizes[options.canvas];

  const padding = Math.min(options.padding, Math.max(0, (Math.min(base.width, base.height - requestedBar - requestedCaption) - 1) / 2));
  const extraScale = Math.min(1, (base.height - 1 - 2 * padding) / Math.max(1, requestedBar + requestedCaption));
  const bar = requestedBar * extraScale;
  const caption = requestedCaption * extraScale;
  const fit = Math.min((base.width - 2 * padding) / source.width, (base.height - 2 * padding - bar - caption) / source.height);
  const width = source.width * fit;
  const height = source.height * fit;
  const x = (base.width - width) / 2;
  const top = (base.height - height - bar - caption) / 2;
  const y = top + bar + (options.caption === 'above' ? caption : 0);
  const requested = { width: base.width * options.scale, height: base.height * options.scale };
  const mobileFactor = mobile ? Math.min(1, Math.sqrt(beautifyMobilePixels / (requested.width * requested.height)),
    beautifyMobileEdge / Math.max(requested.width, requested.height)) : 1;
  const factor = Math.min(mobileFactor, previewEdge / Math.max(requested.width, requested.height));
  const scale = options.scale * factor;
  return {
    size: { width: Math.max(1, Math.floor(requested.width * factor)), height: Math.max(1, Math.floor(requested.height * factor)) },
    image: { x: x * scale, y: y * scale, width: width * scale, height: height * scale },
    window: { x: x * scale, y: (y - bar) * scale, width: width * scale, height: (height + bar) * scale },
    caption: { x: padding * scale, y: (options.caption === 'above' ? top : y + height) * scale,
      width: (base.width - 2 * padding) * scale, height: caption * scale },
    radius: Math.min(options.radius, width / 2, height / 2) * scale,
    bar: bar * scale,
    scale,
    limited: mobileFactor < 1,
  };
}

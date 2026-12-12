import { defaultBeautify, parseBeautify, type BeautifyOptions } from '../tools/image/beautify-options';
import type { Size } from '../tools/image/geometry';
import { carouselCount, center, type CropPosition, type TileShape } from './layout';
import { instagramTileSizes, postCardSizes, type SocialTool } from './presets';

export type Framing = { mode: 'fill' | 'fit'; background: 'blur' | 'solid'; color: string; position: CropPosition };
export type SizeOptions = Framing & { kind: 'size'; safeZone: boolean };
export type GridOptions = Framing & { kind: 'grid'; rows: 1 | 2 | 3; shape: TileShape };
export type CarouselOptions = Framing & { kind: 'carousel'; count: number | 'auto'; shape: TileShape };
export type CardOptions = { kind: 'card'; size: keyof typeof postCardSizes; style: BeautifyOptions };
export type SocialOptions = SizeOptions | GridOptions | CarouselOptions | CardOptions;

const framing: Framing = { mode: 'fill', background: 'blur', color: '#ffffff', position: center };
const defaults = {
  size: { ...framing, kind: 'size', safeZone: true },
  grid: { ...framing, kind: 'grid', rows: 1, shape: 'portrait' },
  carousel: { ...framing, kind: 'carousel', count: 'auto', shape: 'portrait' },
  card: { kind: 'card', size: 'post', style: { ...defaultBeautify, scale: 1, fromImage: 'blur' } },
} as const satisfies { [Kind in SocialOptions['kind']]: Extract<SocialOptions, { kind: Kind }> };

export function defaultSocialOptions(tool: SocialTool): SocialOptions {
  return defaults[tool.kind];
}

export function parseSocialOptions(tool: SocialTool, input: unknown): SocialOptions {
  const value = input as SocialOptions | undefined;
  if (!value || value.kind !== tool.kind) throw new Error('Choose settings for this social tool.');
  if (value.kind === 'card') {
    if (Object.hasOwn(postCardSizes, value.size)) {
      const style = value.style;
      if (style.background === 'custom-image' && !style.customImage) {
        parseBeautify({ ...style, background: 'gradient' });
        return value;
      }
      parseBeautify(style);
      return value;
    }
  } else {
    const { mode, background, color, position } = value;
    const validPoint = position && [position.x, position.y].every(coordinate => coordinate >= 0 && coordinate <= 1);
    if ((mode === 'fill' || mode === 'fit') && (background === 'blur' || background === 'solid') &&
      /^#[\da-f]{6}$/i.test(color) && validPoint) {
      if (value.kind === 'size' && typeof value.safeZone === 'boolean') return value;
      if (value.kind === 'grid' && [1, 2, 3].includes(value.rows) && Object.hasOwn(instagramTileSizes, value.shape)) return value;
      if (value.kind === 'carousel' && Object.hasOwn(instagramTileSizes, value.shape) &&
        (value.count === 'auto' || Number.isInteger(value.count) && value.count >= 2 && value.count <= 10)) return value;
    }
  }
  throw new Error('Check the social image settings.');
}

export function socialOutputSize(tool: SocialTool, options: SocialOptions): Size {
  if (options.kind === 'card') return postCardSizes[options.size];
  if (options.kind === 'carousel' || options.kind === 'grid') return instagramTileSizes[options.shape];
  if (tool.kind === 'size') return tool;
  throw new Error('Choose an output size.');
}

export function socialComposition(tool: SocialTool, options: SocialOptions, source: Size) {
  const tile = socialOutputSize(tool, options);
  const columns = options.kind === 'grid' ? 3 : options.kind === 'carousel'
    ? options.count === 'auto' ? carouselCount(source, tile) : options.count : 1;
  const rows = options.kind === 'grid' ? options.rows : 1;
  return { tile, columns, rows, width: tile.width * columns, height: tile.height * rows };
}

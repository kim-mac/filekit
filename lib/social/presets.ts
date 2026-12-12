import type { Size } from '../tools/image/geometry';

export const platforms = {
  x: 'X', instagram: 'Instagram', linkedin: 'LinkedIn', youtube: 'YouTube', tiktok: 'TikTok', facebook: 'Facebook',
} as const;
export type Platform = keyof typeof platforms;

// Coordinates are fractions of the whole output. The safe rectangle shows the
// area to keep clear of a crop. Blocked rectangles and circles show obstructions.
export type SafeZone = { name: string } & (
  { kind: 'circle' } |
  { kind: 'safe' | 'blocked' | 'avatar'; x: number; y: number; width: number; height: number }
);
export type SizePreset = Size & { id: string; name: string; kind: 'size'; zones: readonly SafeZone[] };
export type SocialTool = SizePreset | { id: 'split-grid' | 'carousel-split' | 'post-card'; name: string; kind: 'grid' | 'carousel' | 'card' };

const size = (id: string, name: string, width: number, height: number, ...zones: SafeZone[]): SizePreset =>
  ({ id, name, kind: 'size', width, height, zones: zones.length ? zones : [
    { kind: 'safe', name: '5% framing margin', x: .05, y: .05, width: .9, height: .9 },
  ] });
const profile = (side: number) => size('profile-photo', 'Profile photo', side, side, { kind: 'circle', name: 'Profile photo crop' });
const storyBars: SafeZone[] = [
  { kind: 'blocked', name: 'Top controls', x: 0, y: 0, width: 1, height: .13 },
  { kind: 'blocked', name: 'Bottom controls', x: 0, y: .85, width: 1, height: .15 },
];

export const socialPresets: Record<Platform, readonly SocialTool[]> = {
  x: [size('post-image', 'Post image', 1600, 900), size('header', 'Header', 1500, 500,
    { kind: 'avatar', name: 'Profile photo overlap', x: .03, y: .58, width: .14, height: .42 }), profile(400),
    { id: 'post-card', name: 'Post card', kind: 'card' }],
  instagram: [size('square-post', 'Square post', 1080, 1080,
    { kind: 'safe', name: '3:4 profile grid', x: .125, y: 0, width: .75, height: 1 }),
  size('portrait-post', 'Portrait post', 1080, 1350,
    { kind: 'safe', name: '3:4 profile grid', x: .03125, y: 0, width: .9375, height: 1 }),
  size('story', 'Story/Reel', 1080, 1920, ...storyBars), profile(320),
  { id: 'split-grid', name: 'Split grid', kind: 'grid' }, { id: 'carousel-split', name: 'Carousel split', kind: 'carousel' }],
  linkedin: [size('post', 'Post', 1200, 627), size('banner', 'Banner', 1584, 396), profile(400)],
  youtube: [size('thumbnail', 'Thumbnail', 1280, 720,
    { kind: 'blocked', name: 'Timestamp', x: .85, y: .86, width: .15, height: .14 }),
  size('channel-banner', 'Channel banner', 2560, 1440,
    { kind: 'safe', name: 'Visible on all devices', x: (1 - 1546 / 2560) / 2, y: (1 - 423 / 1440) / 2,
      width: 1546 / 2560, height: 423 / 1440 }), profile(800)],
  tiktok: [size('video-cover', 'Video cover', 1080, 1920, ...storyBars,
    { kind: 'blocked', name: 'Side controls', x: .86, y: .38, width: .14, height: .47 }), profile(200)],
  facebook: [size('post', 'Post', 1200, 630), size('cover', 'Cover', 851, 315), profile(320)],
};

export const instagramTileSizes = {
  portrait: { width: 1080, height: 1350 },
  square: { width: 1080, height: 1080 },
} as const satisfies Record<string, Size>;

export const postCardSizes = {
  post: { width: 1600, height: 900 },
  portrait: instagramTileSizes.portrait,
  square: instagramTileSizes.square,
} as const satisfies Record<string, Size>;

export const socialHomeTools = [
  { platform: 'instagram', tool: 'square-post', name: 'Instagram post' },
  { platform: 'instagram', tool: 'story', name: 'Story' },
  { platform: 'instagram', tool: 'split-grid', name: 'Split grid' },
  { platform: 'youtube', tool: 'thumbnail', name: 'YouTube thumbnail' },
  { platform: 'x', tool: 'header', name: 'X header' },
  { platform: 'x', tool: 'post-card', name: 'Post card' },
] as const;

export function socialHref(platform?: Platform, tool?: string) {
  return platform ? `/social/?platform=${platform}${tool ? `&tool=${encodeURIComponent(tool)}` : ''}` : '/social/';
}

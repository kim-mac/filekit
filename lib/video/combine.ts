import { labelLayout, combineLayout, contain, defaults, fillBounds } from '../tools/image/composition';
import { hasAudio, videoDimensions, videoDuration, videoFrameRate, videoSettings, type VideoState } from './model';

export const combineDefaults = {
  ...defaults, transparent: false, color: '#000000',
  length: 'shortest' as 'shortest' | 'longest',
  offsets: {} as Record<string, number>, audio: 'none',
};
export type CombineSettings = typeof combineDefaults;
export type CombineClip = { id: string; state: VideoState };

export function buildCombineGraph(inputs: CombineClip[], options: CombineSettings) {
  const clips = inputs.slice(0, 4);
  if (clips.length < 2) return;
  const layout = clips.length < 3 && options.layout === 'grid' ? 'side' : options.layout;
  const sizes = clips.map(({ state }) => videoDimensions(state, videoSettings(state)));
  const plan = combineLayout(sizes, { ...options, layout }, 1080);
  const offsets = clips.map(({ state, id }) => Math.max(0, Math.min(options.offsets[id] ?? 0,
    (Math.ceil(videoDuration(state) * 10) - 1) / 10)));
  const lengths = clips.map(({ state }, i) => videoDuration(state) - offsets[i]);
  const duration = (options.length === 'shortest' ? Math.min : Math.max)(...lengths);
  const audible = clips.filter(({ state, id }) => hasAudio(state) && (options.audio === 'mix' || options.audio === id));
  // AVC with 4:2:0 chroma needs even dimensions. Pad the trailing edge.
  return {
    width: plan.width + plan.width % 2, height: plan.height + plan.height % 2,
    fps: Math.min(60, Math.max(...clips.map(({ state }) => videoFrameRate(state)))),
    duration, layout, color: options.color, style: options.style, position: options.position,
    tiles: clips.map((clip, i) => {
      const box = plan.items[i];
      const same = options.size === 'same';
      return {
        box, source: { width: clip.state.segments[0].width, height: clip.state.segments[0].height },
        target: same && options.fit === 'fit' ? contain(sizes[i], box.width, box.height, box.x, box.y) : box,
        crop: same && options.fit === 'fill' ? fillBounds(clip.state.segments[0], box) : undefined,
        offset: offsets[i], length: lengths[i], freeze: Math.max(0, duration - lengths[i]),
        gain: audible.includes(clip) ? 1 / audible.length : 0,
        label: options.labels ? options.captions[clip.id]?.trim() ?? '' : '',
      };
    }),
  };
}
export type CombineGraph = NonNullable<ReturnType<typeof buildCombineGraph>>;

export function clipTime(tile: CombineGraph['tiles'][number], time: number) {
  return tile.offset + Math.max(0, Math.min(time, tile.length - 0.000001));
}

let font: Promise<void> | undefined;
export function loadLabelFont() {
  return font ??= new FontFace('Comparison', 'url("/fonts/pdf/Lato-Bold.ttf")').load().then(face => {
    const fonts = typeof document === 'undefined' ? (globalThis as unknown as { fonts: FontFaceSet }).fonts : document.fonts;
    fonts.add(face);
  }).catch(error => { font = undefined; throw error; });
}

export function drawLabels(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, plan: CombineGraph) {
  const light = plan.style === 'Light pill';
  const pill = plan.style !== 'Plain text with shadow';
  for (const { box, label } of plan.tiles) {
    if (!label) continue;
    ctx.save();
    ctx.font = '100px Comparison';
    const bounds = { x: 0, y: 0, width: ctx.measureText(label).width / 100, height: 1.2 };
    const { x, y, size, backgroundPadding: pad, backgroundRadius } = labelLayout(box, bounds, plan.position, pill);
    if (pill) {
      ctx.fillStyle = light ? '#fff' : '#171717';
      ctx.beginPath();
      ctx.roundRect(x - pad, y - pad, bounds.width * size + pad * 2, bounds.height * size + pad * 2, backgroundRadius);
      ctx.fill();
    } else {
      ctx.shadowColor = '#000';
      ctx.shadowBlur = size * .08;
      ctx.shadowOffsetY = size * .04;
    }
    ctx.fillStyle = light ? '#171717' : '#fff';
    ctx.translate(x, y + size * .95);
    ctx.scale(size / 100, size / 100);
    ctx.fillText(label, 0, 0);
    ctx.restore();
  }
}

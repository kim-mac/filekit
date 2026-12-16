import { combineOrientations, editGeometry, fullGeometry, type Bounds, type Orientation } from '../tools/image/geometry';
import type { VideoInfo, VideoJob, VideoSettings, VideoSource } from './types';

export type VideoRange = readonly [number, number];
export type RightAngle = 0 | 90 | 180 | 270;
export type CropPreset = 'free' | '16:9' | '9:16' | '1:1' | '4:5';
export type TrimOptions = {
  ranges: readonly VideoRange[];
  action: 'keep' | 'remove';
  mode: 'fast' | 'exact';
  snapped?: boolean;
  requiresExact?: boolean;
};
export type CropOptions = { preset: CropPreset; left: number; top: number; width: number; height: number; rotation: RightAngle; flipX: boolean; flipY: boolean; bounds?: Bounds };
export type ResizeOptions = Pick<VideoSettings, 'resolution' | 'quality'> & { targetMB: number };
export type AudioOptions = { mute: boolean; gain: number; normalize: boolean; replacement?: File; loopReplacement?: boolean; extract?: 'off' | 'mp3' | 'm4a' | 'wav' };
export type SpeedOptions = { rate: number; keepPitch: boolean };

interface VideoCropTransform {
  kind: 'crop';
  left: number;
  top: number;
  width: number;
  height: number;
  rotation: RightAngle;
  flipX: boolean;
  flipY: boolean;
}

interface VideoFitTransform {
  kind: 'fit';
  left: number;
  top: number;
  width: number;
  height: number;
  sourceWidth: number;
  sourceHeight: number;
}

export type VideoTransform = VideoCropTransform | VideoFitTransform;

export interface VideoSegment {
  file: File;
  info: VideoInfo;
  at: number;
  start: number;
  end: number;
  speed: number;
  keepPitch: boolean;
  muted: boolean;
  gain: number;
  normalize: boolean;
  replacement?: File;
  replacementOffset?: number;
  replacementRate?: number;
  loopReplacement?: boolean;
  transforms: readonly VideoTransform[];
  width: number;
  height: number;
  fades: readonly { start: number; end: number; incoming: boolean }[];
}

export interface VideoState {
  segments: readonly VideoSegment[];
  fast: boolean;
  snapped?: boolean;
  resize?: ResizeOptions;
  targetMB?: number;
  normalizedFps?: number;
  job?: VideoJob;
}

export const defaultVideoSettings: VideoSettings = { format: 'original', resolution: 0, quality: 'balanced', keepMetadata: false };
export const videoResolutions = [0, 2160, 1080, 720, 480] as const;
export const videoQualities = ['high', 'balanced', 'small'] as const;
export const videoAudioBitrate = 128_000;
const containerOverhead = 1.025;

export function createVideoState({ file, info }: VideoSource): VideoState {
  return {
    fast: info.codec !== 'gif',
    segments: [{
      file, info, at: 0, start: 0, end: info.duration, speed: 1, keepPitch: true,
      muted: false, gain: 100, normalize: false, transforms: [], width: info.width, height: info.height, fades: [],
    }],
  };
}

export async function replayVideo(source: VideoSource) {
  const { videoTools } = await import('../tools/video');
  return videoTools.replay(createVideoState(source), source.commands);
}

export function segmentEnd(segment: VideoSegment) {
  return segment.at + (segment.end - segment.start) / segment.speed;
}

export function videoDuration(state: VideoState) {
  return state.segments.reduce((maximum, segment) => Math.max(maximum, segmentEnd(segment)), 0);
}

export function videoSettings(state: VideoState, overrides: Partial<VideoSettings> = {}): VideoSettings {
  return { ...defaultVideoSettings, ...state.resize, ...overrides };
}

export function evenDimensions({ width, height }: { width: number; height: number }) {
  return { width: width + width % 2, height: height + height % 2 };
}

export function videoDimensions(state: VideoState, settings: VideoSettings) {
  const { width, height } = state.segments[0];
  const limit = settings.resolution ? settings.resolution * (width >= height ? 16 / 9 : 1) : Infinity;
  const scale = Math.min(1, settings.resolution ? settings.resolution / Math.min(width, height) : 1, limit / Math.max(width, height));
  const size = { width: Math.max(2, Math.round(width * scale)), height: Math.max(2, Math.round(height * scale)) };
  return state.segments[0].info.codec === 'gif' && ['original', 'mp4'].includes(settings.format) ? evenDimensions(size) : size;
}

export function videoFrameRate(state: VideoState) {
  return state.normalizedFps ?? (state.segments[0].info.fps || 30);
}

export function videoPreviewUsesOriginal(state: VideoState, info: VideoInfo) {
  const size = videoDimensions(state, videoSettings(state));
  return !state.normalizedFps && (info.codec === 'gif' || size.width === info.width && size.height === info.height) &&
    state.segments.length === 1 && state.segments.every(segment =>
      segment.start === 0 && segment.end === info.duration && segment.speed === 1 && !segment.transforms.length &&
      !segment.muted && segment.gain === 100 && !segment.normalize && !segment.replacement);
}

export function hasAudio(state: VideoState) {
  return state.segments.some(segment => !segment.muted && segment.speed >= 0.5 && segment.speed <= 2 &&
    (segment.replacement || segment.info.audio));
}

export function videoBitrate(state: VideoState, settings: VideoSettings) {
  const { width, height } = videoDimensions(state, settings);
  const fps = videoFrameRate(state);
  if (state.targetMB) {
    const bitrate = state.targetMB * 8_000_000 / (videoDuration(state) * containerOverhead) -
      (hasAudio(state) ? videoAudioBitrate : 0);
    return Math.max(30_000, Math.floor(bitrate));
  }
  const quality = { high: 0.17, balanced: 0.095, small: 0.047 }[settings.quality];
  return Math.max(100_000, Math.round(width * height * fps * quality));
}

export function canCopyVideo(state: VideoState, settings: VideoSettings) {
  const first = state.segments[0];
  return state.fast && !state.normalizedFps && !state.targetMB && !state.resize && !settings.resolution &&
    settings.quality === 'balanced' && settings.format !== 'av1' &&
    state.segments.every(segment => segment.file === first.file && !segment.fades.length && !segment.transforms.length &&
      segment.speed === 1 && !segment.muted && !segment.replacement && !segment.normalize && segment.gain === 100);
}

export function videoEstimate(state: VideoState, settings: VideoSettings) {
  const { job } = state;
  if (job?.kind === 'animation') {
    const { width, height } = videoDimensions(state, defaultVideoSettings);
    const pixels = Math.min(width, job.width) ** 2 * height / width;
    return Math.ceil(pixels * job.fps * (job.end - job.start) * (job.format === 'gif' ? 0.35 : 0.13));
  }
  if (job?.kind === 'frames') {
    const { width, height } = videoDimensions(state, defaultVideoSettings);
    return Math.ceil(width * height * (job.format === 'png' ? 1.5 : 0.23) *
      (job.mode === 'interval' ? Math.ceil(videoDuration(state) / job.interval) : 1));
  }
  if (job?.kind === 'audio') {
    return Math.round(videoDuration(state) * (job.format === 'wav' ? 192_000 : (job.bitrate ?? 192) * 125));
  }
  if (canCopyVideo(state, settings)) {
    const { info } = state.segments[0];
    return Math.round(info.size * videoDuration(state) / info.duration);
  }
  return Math.round(videoDuration(state) * containerOverhead * (videoBitrate(state, settings) +
    (hasAudio(state) ? videoAudioBitrate : 0)) / 8);
}

export function trimVideo(state: VideoState, options: TrimOptions): VideoState {
  const duration = videoDuration(state);
  const ranges: [number, number][] = [];
  for (const [start, end] of [...options.ranges].sort((a, b) => a[0] - b[0])) {
    const a = Math.max(0, start);
    const b = Math.min(duration, end);
    if (b <= a) continue;
    const last = ranges.at(-1);
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else ranges.push([a, b]);
  }
  if (!ranges.length) throw new Error('Choose at least one range with a start before its end.');
  const keep = options.action === 'keep' ? ranges :
    ([...ranges, [duration, duration]].map(([start], i) => [ranges[i - 1]?.[1] ?? 0, start] as const));
  const segments: VideoSegment[] = [];
  let at = 0;
  for (const [start, end] of keep) {
    if (end <= start) continue;
    for (const segment of state.segments) {
      const a = Math.max(segment.at, start);
      const b = Math.min(segmentEnd(segment), end);
      if (b <= a) continue;
      const offset = a - segment.at;
      segments.push({
        ...segment, at: at + a - start, start: segment.start + offset * segment.speed,
        end: segment.start + (b - segment.at) * segment.speed,
        replacementOffset: segment.replacement === undefined ? undefined :
          (segment.replacementOffset ?? 0) + offset * (segment.replacementRate ?? 1),
        fades: segment.fades.map(fade => ({ ...fade, start: fade.start + at - start, end: fade.end + at - start })),
      });
    }
    at += end - start;
  }
  if (!segments.length) throw new Error('This trim would remove the whole video. Choose a smaller range.');
  return { ...state, segments, fast: state.fast && options.mode === 'fast' && !options.requiresExact,
    snapped: state.snapped || options.snapped, job: undefined };
}

export const cropRatios = { free: 0, '16:9': 16 / 9, '9:16': 9 / 16, '1:1': 1, '4:5': 4 / 5 };

export function videoCropOrientation({ rotation, flipX, flipY }: CropOptions): Orientation {
  const turn = { 0: 1, 90: 6, 180: 3, 270: 8 } as const;
  const flip = flipX ? (flipY ? 3 : 2) : flipY ? 4 : 1;
  return combineOrientations(turn[rotation], flip);
}

export function cropVideo(state: VideoState, options: CropOptions): VideoState {
  const segments = state.segments.map(segment => {
    const ratio = cropRatios[options.preset];
    let width = Math.max(1, Math.min(segment.width, Math.round(ratio
      ? segment.height * ratio : segment.width * options.width / 100)));
    let height = Math.max(1, Math.min(segment.height, Math.round(ratio
      ? segment.width / ratio : segment.height * options.height / 100)));
    let left = ratio ? Math.floor((segment.width - width) / 2) :
      Math.min(segment.width - width, Math.round(segment.width * options.left / 100));
    let top = ratio ? Math.floor((segment.height - height) / 2) :
      Math.min(segment.height - height, Math.round(segment.height * options.top / 100));
    const { rotation, flipX, flipY } = options;
    if (options.bounds) {
      const { bounds } = editGeometry(fullGeometry(segment), options.bounds, videoCropOrientation(options));
      left = bounds.left;
      top = bounds.top;
      width = bounds.right - left;
      height = bounds.bottom - top;
    }
    const swap = rotation === 90 || rotation === 270;
    return {
      ...segment, width: swap ? height : width, height: swap ? width : height,
      transforms: [...segment.transforms, { kind: 'crop' as const, left, top, width, height, rotation, flipX, flipY }],
    };
  });
  return { ...state, segments, fast: false };
}

export function speedVideo(state: VideoState, { rate, keepPitch }: SpeedOptions): VideoState {
  const segments = state.segments.map(segment => {
    const speed = segment.speed * rate;
    if (speed < 0.25 || speed > 4) throw new Error('The combined speed must stay between 0.25× and 4×.');
    return { ...segment, at: segment.at / rate, speed, keepPitch,
      replacementRate: segment.replacement ? (segment.replacementRate ?? 1) * rate : undefined,
      fades: segment.fades.map(fade => ({ ...fade, start: fade.start / rate, end: fade.end / rate })) };
  });
  return { ...state, segments, fast: state.fast && rate === 1, job: undefined };
}

export function mergeVideo(states: readonly VideoState[], crossfade: number): VideoState {
  const { width, height } = states[0].segments[0];
  const segments: VideoSegment[] = [];
  let at = 0;
  let previousDuration = 0;
  for (const state of states) {
    const duration = videoDuration(state);
    const mix = Math.min(crossfade, previousDuration / 2, duration / 2);
    at -= mix;
    if (mix > 0) {
      const fade = { start: at, end: at + mix, incoming: false };
      for (const [i, segment] of segments.entries()) {
        if (segmentEnd(segment) > at) segments[i] = { ...segment, fades: [...segment.fades, fade] };
      }
    }
    for (const segment of state.segments) {
      const fades = segment.fades.map(fade => ({ ...fade, start: fade.start + at, end: fade.end + at }));
      if (mix > 0 && segment.at < mix) fades.push({ start: at, end: at + mix, incoming: true });
      let transforms = segment.transforms;
      if (segment.width !== width || segment.height !== height) {
        const scale = Math.min(width / segment.width, height / segment.height);
        const fitWidth = Math.max(1, Math.round(segment.width * scale));
        const fitHeight = Math.max(1, Math.round(segment.height * scale));
        transforms = [...transforms, {
          kind: 'fit', sourceWidth: segment.width, sourceHeight: segment.height,
          width: fitWidth, height: fitHeight,
          left: Math.floor((width - fitWidth) / 2), top: Math.floor((height - fitHeight) / 2),
        }];
      }
      segments.push({ ...segment, width, height, transforms, at: segment.at + at, fades });
    }
    at += duration;
    previousDuration = duration;
  }
  return { ...states[0], segments, normalizedFps: videoFrameRate(states[0]), fast: false, job: undefined };
}

export function fadeAt(segment: VideoSegment, time: number) {
  return segment.fades.reduce((weight, fade) => {
    const fraction = Math.min(1, Math.max(0, (time - fade.start) / (fade.end - fade.start)));
    return weight * (fade.incoming ? fraction : 1 - fraction);
  }, 1);
}

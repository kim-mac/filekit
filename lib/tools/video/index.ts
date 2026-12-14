import { convertDescription } from '../convert';
import { Repeat2, AudioLines, Columns2, Combine, Crop, Film, Gauge, Images, Maximize, Scissors } from 'lucide-react';
import { lazyEngine } from '../../../components/ui/lazy-engine';
import type { ToolDefinition, ToolProgress } from '../../core/contracts';
import { CategoryRegistry } from '../../core/registry';
import {
  cropVideo, mergeVideo, replayVideo, speedVideo, trimVideo, videoQualities, videoResolutions,
  type AudioOptions, type CropOptions, type ResizeOptions, type SpeedOptions, type TrimOptions, type VideoRange, type VideoState,
} from '../../video/model';
import type { VideoSource } from '../../video/types';
import type { AnimationOptions, FrameOptions } from './panels';
import type { Orientation } from '../image/geometry';
import type { ReactNode } from 'react';
import type { VideoJob } from '../../video/types';

export interface VideoToolContext {
  convertPanel?: ReactNode;
  combine?: {
    clips: import('../../video/combine').CombineClip[];
    options: import('../../video/combine').CombineSettings;
    change: (options: import('../../video/combine').CombineSettings) => void;
  };
  state: VideoState;
  selection: VideoRange;
  time: number;
  sources: readonly VideoSource[];
  revision?: object;
  cropTarget?: HTMLElement | null;
  cropPreviewReady?: boolean;
  setCropOrientation?: (orientation: Orientation) => void;
  audioDuration?: (file: File, signal: AbortSignal) => Promise<number>;
  download?: (job: VideoJob) => void;
  downloadFeedback?: ReactNode;
  downloading?: boolean;
  snapTrim?: (options: TrimOptions, signal: AbortSignal, progress: (value: ToolProgress) => void) => Promise<TrimOptions>;
}

export interface MergeOptions { crossfade: number; sources: readonly VideoSource[] }

const allChannels = { mute: false, gain: 100, normalize: false } satisfies AudioOptions;

function record(input: unknown) {
  if (input === null || typeof input !== 'object') throw new Error('Choose video tool settings.');
  return input as Record<string, unknown>;
}

function num(value: unknown, min: number, max: number) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new Error(`Enter a number between ${min} and ${max}.`);
  }
  return value;
}

function oneOf<T extends string | number>(value: unknown, options: readonly T[]): T {
  const selected = options.find(option => option === value);
  if (selected === undefined) throw new Error('Choose one of the displayed settings.');
  return selected;
}

function cropBounds(value: unknown) {
  if (value === undefined) return;
  const data = record(value);
  const bounds = { left: num(data.left, 0, 1), top: num(data.top, 0, 1), right: num(data.right, 0, 1), bottom: num(data.bottom, 0, 1) };
  if (bounds.left >= bounds.right || bounds.top >= bounds.bottom) throw new Error('Choose a crop with width and height.');
  return bounds;
}

export const videoTools = new CategoryRegistry<VideoState, VideoToolContext>('video');
type VideoTool<Options> = ToolDefinition<VideoState, Options, VideoState, VideoToolContext>;

const trim: VideoTool<TrimOptions> = {
  id: 'trim', category: 'video', name: 'Trim & cut', icon: Scissors, actionLabel: false,
  defaultOptions: { ranges: [], action: 'keep', mode: 'exact' },
  parseOptions(input) {
    const data = record(input);
    if (!Array.isArray(data.ranges) || data.ranges.length > 128) throw new Error('Choose up to 128 cut segments.');
    return {
      ranges: data.ranges.map(range => {
        if (!Array.isArray(range) || range.length !== 2) throw new Error('Choose a start and end time.');
        return [num(range[0], 0, Infinity), num(range[1], 0, Infinity)];
      }),
      action: oneOf(data.action, ['keep', 'remove']), mode: oneOf(data.mode, ['fast', 'exact']),
      snapped: data.snapped === true, requiresExact: data.requiresExact === true,
    };
  },
  async apply(state, options) { return trimVideo(state, options); },
  async prepareOptions(options, context, signal, progress) {
    if (options.mode !== 'fast' || !context.state.fast || !context.snapTrim) return options;
    return context.snapTrim(options, signal, progress);
  },
  OptionsPanel: lazyEngine('Video', () => import('./panels').then(panels => ({ default: panels.TrimPanel }))),
};

const crop: VideoTool<CropOptions> = {
  id: 'crop', category: 'video', name: 'Crop & rotate', icon: Crop, actionLabel: 'Apply crop & rotate',
  defaultOptions: { preset: 'free', left: 0, top: 0, width: 100, height: 100, rotation: 0, flipX: false, flipY: false },
  getApplyError(_options, context) {
    return context.cropPreviewReady ? undefined : 'Wait for a video preview that shows the current framing.';
  },
  parseOptions(input) {
    const data = record(input);
    return {
      preset: oneOf(data.preset, ['free', '16:9', '9:16', '1:1', '4:5']),
      left: num(data.left, 0, 100), top: num(data.top, 0, 100), width: num(data.width, 1, 100), height: num(data.height, 1, 100),
      rotation: oneOf(data.rotation, [0, 90, 180, 270]), flipX: data.flipX === true, flipY: data.flipY === true,
      bounds: cropBounds(data.bounds),
    };
  },
  async apply(state, options) { return cropVideo(state, options); },
  OptionsPanel: lazyEngine('Video', () => import('./panels').then(panels => ({ default: panels.CropPanel }))),
};

const resize: VideoTool<ResizeOptions> = {
  id: 'resize', category: 'video', name: 'Resize & compress', icon: Maximize, actionLabel: 'Apply resize & compress', rememberOptions: true,
  defaultOptions: { resolution: 0, quality: 'balanced', targetMB: 0 },
  parseOptions(input) {
    const data = record(input);
    return { resolution: oneOf(data.resolution, videoResolutions), quality: oneOf(data.quality, videoQualities), targetMB: num(data.targetMB, 0, 100000) };
  },
  async apply(state, resize) { return { ...state, resize, targetMB: resize.targetMB }; },
  OptionsPanel: lazyEngine('Video', () => import('./panels').then(panels => ({ default: panels.ResizePanel }))),
};

const audio: VideoTool<AudioOptions> = {
  id: 'audio', category: 'video', name: 'Audio', icon: AudioLines, actionLabel: false, rememberOptions: true,
  defaultOptions: allChannels,
  parseOptions(input) {
    const data = record(input);
    if (data.replacement !== undefined && !(data.replacement instanceof File)) throw new Error('Choose a local audio file.');
    return { mute: data.mute === true, gain: num(data.gain, 0, 400), normalize: data.normalize === true,
      replacement: data.replacement, loopReplacement: data.loopReplacement === true,
      extract: data.extract === undefined ? undefined : oneOf(data.extract, ['off', 'mp3', 'm4a', 'wav'] as const) };
  },
  async apply(state, { mute, gain, normalize, replacement, loopReplacement, extract }) {
    return {
      ...state,
      job: extract && extract !== 'off' ? { kind: 'audio', format: extract } : state.job?.kind === 'audio' ? undefined : state.job,
      segments: state.segments.map(segment => ({
        ...segment, muted: mute, gain, normalize, replacement, loopReplacement,
        replacementOffset: replacement === segment.replacement ? segment.replacementOffset : segment.at,
        replacementRate: replacement === segment.replacement ? segment.replacementRate : 1,
      })),
    };
  },
  OptionsPanel: lazyEngine('Video', () => import('./panels').then(panels => ({ default: panels.AudioPanel }))),
};

const speed: VideoTool<SpeedOptions> = {
  id: 'speed', category: 'video', name: 'Speed', icon: Gauge, actionLabel: 'Apply speed',
  defaultOptions: { rate: 1, keepPitch: true },
  parseOptions(input) {
    const data = record(input);
    return { rate: num(data.rate, 0.25, 4), keepPitch: data.keepPitch === true };
  },
  async apply(state, options) { return speedVideo(state, options); },
  OptionsPanel: lazyEngine('Video', () => import('./panels').then(panels => ({ default: panels.SpeedPanel }))),
};

const animation: VideoTool<AnimationOptions> = {
  id: 'animation', category: 'video', name: 'Video to GIF/WebP', icon: Film, actionLabel: false, rememberOptions: true,
  defaultOptions: { format: 'gif', start: 0, end: 0, fps: 10, width: 480, loop: true },
  parseOptions(input) {
    const data = record(input);
    return { format: oneOf(data.format, ['gif', 'webp']), start: num(data.start, 0, Infinity),
      end: num(data.end, 0, Infinity), fps: num(data.fps, 1, 30), width: Math.round(num(data.width, 16, 1920)), loop: data.loop === true };
  },
  async apply(state, options) { return { ...state, job: { kind: 'animation', ...options } }; },
  OptionsPanel: lazyEngine('Video', () => import('./panels').then(panels => ({ default: panels.AnimationPanel }))),
};

const frames: VideoTool<FrameOptions> = {
  id: 'frames', category: 'video', name: 'Extract frames', icon: Images, actionLabel: false, rememberOptions: true,
  defaultOptions: { format: 'png', mode: 'current', time: 0, interval: 1 },
  parseOptions(input) {
    const data = record(input);
    return { format: oneOf(data.format, ['png', 'jpg']), mode: oneOf(data.mode, ['current', 'interval']),
      time: num(data.time, 0, Infinity), interval: num(data.interval, 0.1, 3600) };
  },
  async apply(state, options) { return { ...state, job: { kind: 'frames', ...options } }; },
  OptionsPanel: lazyEngine('Video', () => import('./panels').then(panels => ({ default: panels.FramesPanel }))),
};

const merge: VideoTool<MergeOptions> = {
  id: 'merge', category: 'video', name: 'Merge', icon: Combine, actionLabel: false,
  defaultOptions: { crossfade: 0, sources: [] },
  parseOptions(input) {
    const data = record(input);
    if (!Array.isArray(data.sources) || data.sources.some(source =>
      !(source?.file instanceof File) || !source.info || !Array.isArray(source.commands))) throw new Error('Choose videos to merge.');
    return { crossfade: num(data.crossfade, 0, 5), sources: data.sources };
  },
  async apply(state, { sources, crossfade }) {
    if (sources.length < 2) return state;
    const states = [];
    for (const source of sources) states.push(await replayVideo(source));
    return mergeVideo(states, crossfade);
  },
  OptionsPanel: lazyEngine('Video', () => import('./panels').then(panels => ({ default: panels.MergePanel }))),
};

videoTools.register({
  id: 'convert', category: 'video', name: 'Convert', description: convertDescription, icon: Repeat2, actionLabel: false,
  defaultOptions: {}, parseOptions: record, async apply(state) { return state; },
  OptionsPanel: ({ context }) => context.convertPanel,
});
videoTools.register(trim);
videoTools.register(crop);
videoTools.register(speed);
videoTools.register(merge);
videoTools.register({
  id: 'combine', category: 'video', name: 'Combine', icon: Columns2, actionLabel: false,
  description: 'Compare videos in Files order. Drag thumbnails to change the order.',
  defaultOptions: {}, parseOptions: () => ({}), async apply(state) { return state; },
  OptionsPanel: lazyEngine('Video', () => import('./combine-panel')),
});
videoTools.register(audio);
videoTools.register(resize);
videoTools.register(animation);
videoTools.register(frames);

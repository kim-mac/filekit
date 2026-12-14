import type { AudioConvert, AudioInfo, AudioSource, AudioStream } from '../../audio/types';

export interface AudioState {
  stream: AudioStream;
  convert: AudioConvert;
  openSource: (source: AudioSource) => Promise<AudioState>;
  reportAnalysis: (message: string, fraction: number) => void;
}

export interface AudioToolContext {
  convertPanel?: import('react').ReactNode;
  info?: AudioInfo;
  duration: number;
  timelineRate: number;
  timelineChannels: number;
  selection: readonly [number, number];
  onSelection: (range: readonly [number, number]) => void;
  otherSources: readonly AudioSource[];
  position: number;
}

export function optionRecord(value: unknown) {
  if (!value || typeof value !== 'object') throw new Error('Audio options are missing.');
  return value as Record<string, unknown>;
}

export function numberOption(value: unknown, min: number, max: number) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new Error('Enter a value within the displayed range.');
  }
  return value;
}

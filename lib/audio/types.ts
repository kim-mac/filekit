import type { EditCommand } from '../core/contracts';

export type AudioFormat = 'mp3' | 'wav' | 'm4a' | 'ogg' | 'opus' | 'webm' | 'flac';

export interface AudioInfo {
  format: string;
  originalFormat?: AudioFormat;
  codec: string;
  duration: number;
  sampleRate: number;
  channels: number;
  bitrate: number;
  size: number;
  hasMetadata?: boolean;
  tags?: { title?: string; artist?: string; album?: string; cover?: Blob };
  video: boolean;
}

export type AudioChunk = Float32Array[];

export interface AudioStream {
  sampleRate: number;
  channels: number;
  frames: number;
  chunks: () => AsyncIterable<AudioChunk>;
}

export interface AudioConvert {
  format: AudioFormat | 'original';
  bitrate: number;
  bitrateMode: 'constant' | 'variable';
  sampleRate: number;
  channels: 0 | 1 | 2;
  keepMetadata: boolean;
  reencode?: boolean;
}

export interface AudioTrim {
  start: number;
  end: number;
  mode: 'keep' | 'remove';
  snap: boolean;
}

export interface AudioFade {
  fadeIn: number;
  fadeOut: number;
  curve: 'linear' | 'smooth';
}

export interface AudioVolume {
  mode: 'gain' | 'peak' | 'loudness';
  gain: number;
  peak: number;
  loudness: number;
}

export interface AudioSpeed {
  speed: number;
  keepPitch: boolean;
}

export interface AudioSource {
  file: File;
  commands: readonly EditCommand[];
}

export interface AudioMerge {
  crossfade: number;
  sources: readonly AudioSource[];
  position: number;
  primaryCommands?: readonly EditCommand[];
}

export interface AudioCardPreview {
  peaks: Float32Array;
  duration: number;
  timelineRate: number;
  timelineChannels: number;
}

export interface AudioPreviewData {
  blob: Blob;
  peaks: Float32Array;
  thumbnail?: Float32Array;
  duration: number;
  clipping: boolean;
  sampleRate: number;
  timelineRate: number;
  timelineChannels: number;
  channels: number;
}

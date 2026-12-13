import type { EditCommand, ToolProgress } from '../core/contracts';
import type { TrimOptions } from './model';

export interface VideoInfo {
  container: string;
  format: 'mp4' | 'webm';
  codec: string;
  width: number;
  height: number;
  fps: number;
  variableFrameRate?: boolean;
  bitrate: number;
  duration: number;
  rotation: number;
  size: number;
  metadata: Record<string, string>;
  gps: boolean;
  decodable: boolean;
  thumbnail?: Blob;
  flip?: boolean;
  audio?: { codec: string; channels: number; sampleRate: number };
  start?: number;
}

export interface VideoSource {
  file: File;
  info: VideoInfo;
  commands: readonly EditCommand[];
}

export interface VideoPreview {
  filmstrip: Blob[];
  waveform: Float32Array;
  playback?: Blob;
  duration?: number;
  frameTimes?: number[];
  notice?: string;
}

export interface VideoSettings {
  format: 'original' | 'mp4' | 'webm' | 'av1';
  resolution: number;
  quality: 'high' | 'balanced' | 'small';
  keepMetadata: boolean;
}

export type VideoExportSettings = VideoSettings;

export type VideoImageJob =
  | { kind: 'animation'; format: 'gif' | 'webp'; start: number; end: number; fps: number; width: number; loop: boolean }
  | { kind: 'frames'; format: 'png' | 'jpg'; mode: 'current' | 'interval'; time: number; interval: number };

export type VideoJob = VideoImageJob | { kind: 'audio'; format: 'mp3' | 'm4a' | 'wav'; bitrate?: number };

export interface CombineRequest {
  sources: (VideoSource & { id: string })[];
  options: import('./combine').CombineSettings;
}

export interface VideoExportRequest extends VideoSource {
  combine?: CombineRequest;
  baseName: string;
  settings: VideoSettings;
  videoOnly?: boolean;
  job?: VideoJob;
}

export interface VideoResult {
  blob: Blob;
  name: string;
  notice?: string;
  failures?: string[];
  exportedIndexes?: number[];
  metrics?: { elapsedMs: number; peakRawBytes: number; mode: 'remux' | 'encode' | 'image' | 'audio' };
}

export type VideoProgress = (progress: ToolProgress & { index?: number; count?: number }) => void;

export interface VideoWorkerApi {
  inspect(file: File, report: VideoProgress): Promise<VideoInfo>;
  audioDuration(file: File): Promise<number>;
  snapTrim(source: VideoSource, options: TrimOptions, report: VideoProgress): Promise<TrimOptions>;
  preview(source: VideoSource, report: VideoProgress): Promise<VideoPreview>;
  thumbnail(source: VideoSource): Promise<Blob | undefined>;
  stepFrame(file: Blob, time: number, direction: -1 | 1): Promise<number>;
  exportVideo(request: VideoExportRequest, report: VideoProgress): Promise<VideoResult>;
  exportZip(requests: readonly VideoExportRequest[], report: VideoProgress): Promise<VideoResult>;
}

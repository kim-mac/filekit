import type { AudioConvert, AudioFormat, AudioInfo, AudioPreviewData, AudioSource } from '../../audio/types';
import type { ToolProgress } from '../../core/contracts';

export interface AudioRenderRequest extends AudioSource {
  output?: AudioConvert;
}

export interface AudioExportRequest extends AudioRenderRequest {
  baseName: string;
}

export interface AudioExport {
  name: string;
  blob: Blob;
  format?: AudioFormat;
  failures?: string[];
  timings?: { openAndReplayMs: number; decodeAndRenderMs: number; encodeAndMuxMs: number };
}

export type AudioProgress = (update: ToolProgress & { index?: number; count?: number }) => void;

export interface AudioWorkerApi {
  inspect(file: File, report: AudioProgress): Promise<AudioInfo>;
  thumbnail(source: AudioSource, report: AudioProgress): Promise<Float32Array>;
  preview(source: AudioRenderRequest, mobile: boolean, report: AudioProgress): Promise<AudioPreviewData>;
  exportAudio(request: AudioExportRequest, report: AudioProgress): Promise<AudioExport>;
  exportZip(requests: readonly AudioExportRequest[], report: AudioProgress): Promise<AudioExport>;
}

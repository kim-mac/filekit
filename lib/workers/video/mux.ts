import { MP4, Mp4OutputFormat, Output, StreamTarget, WebMOutputFormat, type MetadataTags, type VideoCodec } from 'mediabunny';
import type { VideoSettings } from '../../video/types';
import { BlobOutput } from '../audio/codecs';
import { videoTags } from './input';
import type { Input } from 'mediabunny';

export type VideoContainer = 'mp4' | 'webm';

export const codecNames: Record<string, string> = {
  avc: 'H.264', hevc: 'HEVC', vp9: 'VP9', vp8: 'VP8', av1: 'AV1', aac: 'AAC', opus: 'Opus',
};

export function outputContainer(settings: VideoSettings, original: VideoContainer): VideoContainer {
  if (settings.format === 'original') return original;
  return settings.format === 'mp4' ? 'mp4' : 'webm';
}

export function muxVideo(container: VideoContainer, length: number) {
  const bytes = new BlobOutput();
  const format = container === 'mp4'
    ? new Mp4OutputFormat({ fastStart: length > 180 ? 'fragmented' : false, metadataFormat: 'mdta' })
    : new WebMOutputFormat();
  const target = new StreamTarget(new WritableStream({ write: chunk => bytes.write(chunk.data, chunk.position) }),
    { chunked: true, chunkSize: 1024 * 1024 });
  const output = new Output({ format, target });
  return {
    output, format,
    blob: () => bytes.blob(`video/${container}`),
  };
}

export async function keptMetadata(input: Input, keep: boolean): Promise<MetadataTags> {
  if (!keep) return { creationTime: null };
  const tags = await videoTags(input);
  const sourceType = await input.getFormat();
  // Proprietary QuickTime user-data atoms are exposed as bytes. The muxer
  // writes ordinary text tags, including an ISO 6709 location when available.
  const raw: MetadataTags['raw'] = {};
  for (const [key, value] of Object.entries(tags.raw ?? {})) {
    if (typeof value === 'string') raw[key] = value;
    else if (value instanceof Uint8Array && /location|gps|©xyz/i.test(key)) {
      const position = new TextDecoder().decode(value).match(/[+-]\d{2,3}(?:\.\d+)?[+-]\d{2,3}(?:\.\d+)?(?:[+-]\d+(?:\.\d+)?)?\/?/)?.[0];
      if (position) raw['com.apple.quicktime.location.ISO6709'] = position;
    }
  }
  if (sourceType === MP4 && typeof raw['©xyz'] === 'string') raw['com.apple.quicktime.location.ISO6709'] ??= raw['©xyz'];
  return { ...tags, raw, creationTime: tags.creationTime ?? null };
}

export interface RenderedVideo {
  blob: Blob;
  frameTimes?: number[];
  duration: number;
  container: VideoContainer;
  codec: VideoCodec;
  notice?: string;
}

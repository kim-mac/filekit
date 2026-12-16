import {
  BlobSource, CanvasSink, EncodedPacketSink, Input, MATROSKA, MP4, QTFF, WEBM, type InputVideoTrack, type MetadataTags,
} from 'mediabunny';
import type { VideoInfo, VideoProgress } from '../../video/types';

export function localVideo(file: Blob) {
  return new Input({ source: new BlobSource(file, { maxCacheSize: 4 * 1024 * 1024 }), formats: [MP4, QTFF, WEBM, MATROSKA] });
}

export async function openVideo(file: Blob) {
  const input = localVideo(file);
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new Error('This file does not contain a video track.');
    return { input, track };
  } catch (error) {
    input.dispose();
    throw error;
  }
}

export async function videoTags(input: Input): Promise<MetadataTags> {
  return input.getMetadataTags().catch(() => ({}));
}

const locationKey = /location|gps|©xyz|geo.?position|coordinates/i;

function metadataOf(tags: MetadataTags) {
  const metadata: Record<string, string> = Object.create(null);
  const { raw = {}, images, ...display } = tags;
  for (const [key, value] of [...Object.entries(display), ...Object.entries(raw)].slice(0, 100)) {
    if (locationKey.test(key)) continue;
    if (typeof value === 'string' || typeof value === 'number') metadata[key] = String(value).slice(0, 2000);
    else if (value instanceof Date) metadata[key] = value.toLocaleString();
  }
  return { metadata, gps: Object.keys(raw).some(key => locationKey.test(key)) };
}

async function isVariableRate(track: InputVideoTrack) {
  const times: number[] = [];
  const sink = new EncodedPacketSink(track);
  for await (const packet of sink.packets(undefined, undefined, { metadataOnly: true })) {
    times.push(packet.timestamp);
    if (times.length >= 128) break;
  }
  times.sort((a, b) => a - b);
  if (times.length < 4) return false;
  const spacing = times[1] - times[0];
  // Allow for millisecond container quantization of constant fractional rates.
  return times.slice(2).some((time, index) => Math.abs(time - times[index + 1] - spacing) > 0.002);
}

export async function frameTimestamps(file: File): Promise<number[] | undefined> {
  const { input, track } = await openVideo(file);
  try {
    const times: number[] = [];
    const start = await track.getFirstTimestamp();
    for await (const packet of new EncodedPacketSink(track).packets(undefined, undefined, { metadataOnly: true })) {
      if (times.length === 8192) return;
      times.push(packet.timestamp - start);
    }
    times.sort((a, b) => a - b);
    return times;
  } finally {
    input.dispose();
  }
}

export async function stepVideoFrame(file: Blob, time: number, direction: -1 | 1) {
  const { input, track } = await openVideo(file);
  try {
    const start = await track.getFirstTimestamp();
    const sink = new EncodedPacketSink(track);
    const options = { metadataOnly: true } as const;
    const tolerance = 0.000001;
    const current = await sink.getPacket(start + time + tolerance, options);
    if (!current) return 0;
    if (direction === -1) {
      const previous = await sink.getPacket(current.timestamp - tolerance, options);
      return (previous?.timestamp ?? start) - start;
    }
    // getNextPacket follows decode order. Look up the next presentation time
    // instead so reordered frames and unequal frame lengths step correctly.
    let low = current.timestamp;
    let interval = Math.max(current.duration, 0.001);
    const last = (await sink.getPacket(Infinity, options))?.timestamp ?? low;
    let high = Math.min(low + interval, last);
    let next = await sink.getPacket(high + tolerance, options);
    while (next && next.timestamp <= current.timestamp && high < last) {
      interval *= 2;
      high = Math.min(current.timestamp + interval, last);
      next = await sink.getPacket(high + tolerance, options);
    }
    if (!next || next.timestamp <= current.timestamp) return current.timestamp - start;
    high = next.timestamp;
    while (high - low > tolerance) {
      const middle = (low + high) / 2;
      const packet = await sink.getPacket(middle, options);
      if (packet && packet.timestamp > current.timestamp) high = packet.timestamp;
      else low = middle;
    }
    return high - start;
  } finally {
    input.dispose();
  }
}

export async function inspect(file: File, report: VideoProgress): Promise<VideoInfo> {
  report({ message: 'Reading video tracks', step: 1, totalSteps: 2 });
  if (file.type === 'image/gif' || /\.gif$/i.test(file.name)) {
    const { inspectGif } = await import('./gif');
    return inspectGif(file);
  }
  const { input, track } = await openVideo(file);
  try {
    const [
      format, codec, width, height, rotation, flip, start, end, stats, audio, tags, decodable, bitrate,
    ] = await Promise.all([
      input.getFormat(), track.getCodec(), track.getDisplayWidth(), track.getDisplayHeight(),
      track.getRotation(), track.getFlip(), track.getFirstTimestamp(), track.computeDuration(),
      track.computePacketStats(128), input.getPrimaryAudioTrack(), videoTags(input),
      track.canDecode().catch(() => false), track.getAverageBitrate(),
    ]);
    if (!Number.isFinite(end - start) || end <= start || !width || !height) {
      throw new Error('This video is empty or its dimensions could not be read.');
    }
    const audioInfo = audio && {
      codec: await audio.getCodec() ?? 'Unknown',
      channels: await audio.getNumberOfChannels(),
      sampleRate: await audio.getSampleRate(),
    };
    let thumbnail: Blob | undefined;
    report({ message: 'Reading the first frame', step: 2, totalSteps: 2 });
    if (decodable && typeof OffscreenCanvas !== 'undefined') {
      try {
        const canvas = await new CanvasSink(track, { width: Math.min(width, 192), height: Math.min(height, 192), fit: 'contain' }).getCanvas(start);
        if (canvas?.canvas instanceof OffscreenCanvas) thumbnail = await canvas.canvas.convertToBlob({ type: 'image/jpeg', quality: 0.84 });
      } catch {
        // The file can still be inspected and remuxed when a preview frame is unavailable.
      }
    }
    return {
      container: format.name, format: format === MATROSKA || format === WEBM ? 'webm' : 'mp4',
      codec: codec ?? 'Unknown', width, height, rotation, flip, start, duration: end - start,
      fps: stats.averagePacketRate, variableFrameRate: await isVariableRate(track), bitrate: bitrate ?? stats.averageBitrate,
      audio: audioInfo ?? undefined,
      size: file.size, ...metadataOf(tags), decodable, thumbnail,
    };
  } finally {
    input.dispose();
  }
}

import { AudioSample, AudioSampleSource, type AudioCodec } from 'mediabunny';
import type { AudioStream } from '../../audio/types';
import { fadeAt, hasAudio, segmentEnd, videoAudioBitrate, videoDuration, type VideoSegment, type VideoState } from '../../video/model';
import { ensureAudioEncoder, openAudio } from '../audio/codecs';
import { resample, speed, volume } from '../audio/dsp';
import { allocateChannels, blockFrames, PcmReader } from '../audio/pcm';

const rate = 48_000;
const channels = 2;

function loopAudio(source: AudioStream, start: number, duration: number): AudioStream {
  const frames = Math.max(1, Math.round(duration * source.sampleRate));
  return {
    ...source, frames,
    async *chunks() {
      let offset = Math.round(start * source.sampleRate) % source.frames;
      let remaining = frames;
      while (remaining > 0) {
        const reader = new PcmReader(source);
        try {
          await reader.read(offset);
          let available = source.frames - offset;
          while (remaining > 0 && available > 0) {
            const length = Math.min(blockFrames, remaining, available);
            const chunk = allocateChannels(source.channels, length);
            await reader.read(length, chunk);
            remaining -= length;
            available -= length;
            yield chunk;
          }
        } finally {
          await reader.close();
        }
        offset = 0;
      }
    },
  };
}

async function readerFor(segment: VideoSegment, report: (fraction: number) => void) {
  if (segment.muted || segment.speed < 0.5 || segment.speed > 2 || !segment.replacement && !segment.info.audio) return;
  const audioRate = segment.replacement ? segment.replacementRate ?? 1 : segment.speed;
  const window = {
    start: segment.replacement ? segment.replacementOffset ?? 0 : (segment.info.start ?? 0) + segment.start,
    duration: (segmentEnd(segment) - segment.at) * audioRate,
  };
  const loop = segment.replacement && segment.loopReplacement;
  const input = await openAudio(segment.replacement ?? segment.file, loop ? undefined : window);
  try {
    let stream = resample(loop ? loopAudio(input.stream, window.start, window.duration) : input.stream, rate, channels);
    stream = speed(stream, { speed: audioRate, keepPitch: segment.keepPitch });
    if (segment.normalize) {
      ({ stream } = await volume(stream, { mode: 'loudness', gain: 0, peak: -1, loudness: -16 }, report));
    }
    const reader = new PcmReader(stream);
    return { reader, frames: stream.frames, dispose: async () => { try { await reader.close(); } finally { input.dispose(); } } };
  } catch (error) {
    input.dispose();
    throw error;
  }
}

export function videoAudio(state: VideoState, report: (fraction: number) => void, duration = videoDuration(state)): AudioStream | undefined {
  if (!hasAudio(state)) return;
  const frames = Math.round(duration * rate);
  return {
    frames, channels, sampleRate: rate,
    async *chunks() {
      const segments = [...state.segments].sort((a, b) => a.at - b.at);
      const active = new Map<VideoSegment, NonNullable<Awaited<ReturnType<typeof readerFor>>>>();
      let next = 0;
      try {
        for (let offset = 0; offset < frames; offset += blockFrames) {
          const limit = Math.min(frames, offset + blockFrames);
          while (next < segments.length && Math.round(segments[next].at * rate) < limit) {
            const segment = segments[next++];
            const reader = await readerFor(segment, report);
            if (reader) active.set(segment, reader);
          }
          const output = allocateChannels(channels, limit - offset);
          for (const [segment, input] of active) {
            const start = Math.round(segment.at * rate);
            const end = Math.min(start + input.frames, Math.round(segmentEnd(segment) * rate));
            const a = Math.max(start, offset);
            const b = Math.min(end, limit);
            if (a < b) {
              const buffer = allocateChannels(channels, b - a);
              await input.reader.read(b - a, buffer);
              const gain = segment.gain / 100;
              for (let i = 0; i < b - a; i++) {
                const multiplier = segment.fades.length ? gain * fadeAt(segment, (a + i) / rate) : gain;
                const target = a + i - offset;
                for (let c = 0; c < channels; c++) output[c][target] += buffer[c][i] * multiplier;
              }
            }
            if (end <= limit) {
              await input.dispose();
              active.delete(segment);
            }
          }
          yield output;
        }
      } finally {
        await Promise.all([...active.values()].map(input => input.dispose()));
      }
    },
  };
}

export async function videoAudioEncoder(codec: AudioCodec, stream: AudioStream) {
  const bitrateMode = 'constant';
  await ensureAudioEncoder(codec, { sampleRate: rate, channels, bitrate: videoAudioBitrate, bitrateMode });
  const source = new AudioSampleSource({ codec, bitrate: videoAudioBitrate, bitrateMode });
  const iterator = stream.chunks()[Symbol.asyncIterator]();
  let frames = 0;
  let done = false;
  return {
    source,
    async until(time: number) {
      while (!done && frames < time * rate) {
        const chunk = await iterator.next();
        if (chunk.done) {
          done = true;
          break;
        }
        const count = chunk.value[0].length;
        const data = new Float32Array(count * channels);
        for (let i = 0; i < channels; i++) data.set(chunk.value[i], count * i);
        const sample = new AudioSample({ data, numberOfChannels: channels, sampleRate: rate, format: 'f32-planar', timestamp: frames / rate });
        try {
          await source.add(sample);
        } finally {
          sample.close();
        }
        frames += count;
      }
    },
    async close() {
      await iterator.return?.();
    },
  };
}

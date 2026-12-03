import type { AudioChunk, AudioFade, AudioSpeed, AudioStream, AudioTrim, AudioVolume } from '../../audio/types';
import { measureAudio } from './loudness';
import { allocateChannels, blockFrames, PcmReader } from './pcm';
import { changeRate, stretch } from './rate';

export { measureAudio } from './loudness';

type Progress = (fraction: number) => void;

function frameAt(time: number, stream: AudioStream) {
  return Math.min(stream.frames, Math.max(0, Math.round(time * stream.sampleRate)));
}

async function snapBounds(stream: AudioStream, start: number, end: number, onProgress?: Progress) {
  const radius = Math.round(stream.sampleRate * 0.005);
  const targets = [start, end].filter(frame => frame > 0 && frame < stream.frames)
    .map(frame => ({ frame, best: frame, score: Infinity }));
  if (!targets.length) return [start, end] as const;

  let offset = 0;
  let previous: AudioChunk | undefined;
  const stop = Math.min(stream.frames, targets.at(-1)!.frame + radius + 1);
  for await (const chunk of stream.chunks()) {
    const length = chunk[0].length;
    for (const target of targets) {
      const from = Math.max(0, 1 - offset, target.frame - radius - offset);
      const to = Math.min(length, target.frame + radius + 1 - offset);
      for (let index = from; index < to; index++) {
        let crossing = false;
        let residual = 0;
        for (let channel = 0; channel < stream.channels; channel++) {
          const after = chunk[channel][index];
          const before = index ? chunk[channel][index - 1] : previous![channel].at(-1)!;
          crossing ||= after === 0 || before === 0 || (after < 0) !== (before < 0);
          residual += Math.abs(after) + Math.abs(before);
        }
        // Prefer nearby crossings, with a penalty for other channels that are
        // far from zero at the same instant.
        const frame = offset + index;
        const score = Math.abs(frame - target.frame) / Math.max(1, radius) + residual / stream.channels;
        if (crossing && score < target.score) {
          target.best = frame;
          target.score = score;
        }
      }
    }
    offset += length;
    onProgress?.(Math.min(1, offset / stop));
    if (offset >= stop) break;
    previous = chunk;
  }
  const snappedStart = targets.find(target => target.frame === start)?.best ?? start;
  const snappedEnd = targets.find(target => target.frame === end)?.best ?? end;
  return snappedStart < snappedEnd ? [snappedStart, snappedEnd] as const : [start, end] as const;
}

export async function trim(stream: AudioStream, options: AudioTrim, onProgress?: Progress): Promise<AudioStream> {
  let start = frameAt(options.start, stream);
  let end = frameAt(options.end, stream);
  if (start >= end) throw new Error('Choose a selection at least one audio frame long.');
  if (options.snap) [start, end] = await snapBounds(stream, start, end, onProgress);
  const ranges = (options.mode === 'keep' ? [[start, end]] : [[0, start], [end, stream.frames]])
    .filter(([from, to]) => from < to);
  const frames = ranges.reduce((sum, [from, to]) => sum + to - from, 0);
  if (!frames) throw new Error('Select a smaller range to leave some audio after cutting.');
  return {
    ...stream, frames,
    async *chunks() {
      let offset = 0;
      for await (const chunk of stream.chunks()) {
        const finish = offset + chunk[0].length;
        for (const [from, to] of ranges) {
          const startIndex = Math.max(0, from - offset);
          const endIndex = Math.min(chunk[0].length, to - offset);
          if (startIndex < endIndex) yield chunk.map(channel => channel.subarray(startIndex, endIndex));
        }
        offset = finish;
        if (offset >= ranges.at(-1)![1]) break;
      }
    },
  };
}

function smoothstep(value: number) {
  return value * value * (3 - 2 * value);
}

export function fade(stream: AudioStream, options: AudioFade): AudioStream {
  const fadeIn = frameAt(options.fadeIn, stream);
  const fadeOut = frameAt(options.fadeOut, stream);
  if (!fadeIn && !fadeOut) return stream;
  const curve = options.curve === 'smooth' ? smoothstep : (value: number) => value;
  return {
    ...stream,
    async *chunks() {
      let offset = 0;
      for await (const chunk of stream.chunks()) {
        const end = offset + chunk[0].length;
        if (offset >= fadeIn && end <= stream.frames - fadeOut) {
          yield chunk;
        } else {
          yield chunk.map(channel => channel.map((sample, index) => {
            const frame = offset + index;
            const incoming = fadeIn ? curve(Math.min(1, frame / fadeIn)) : 1;
            const outgoing = fadeOut ? curve(Math.min(1, (stream.frames - 1 - frame) / fadeOut)) : 1;
            return sample * incoming * outgoing;
          }));
        }
        offset = end;
      }
    },
  };
}

function linearGain(decibels: number) {
  return 10 ** (decibels / 20);
}

export async function volume(
  stream: AudioStream,
  options: AudioVolume,
  onProgress?: Progress,
  { detectClipping = true }: { detectClipping?: boolean } = {},
) {
  const levels = options.mode === 'gain' && !detectClipping ? undefined :
    await measureAudio(stream, onProgress, options.mode === 'loudness' ?
      { targetLoudness: options.loudness } : { peakOnly: true });
  const peak = levels?.peak ?? 0;
  let gain = 1;
  switch (options.mode) {
    case 'gain':
      gain = linearGain(options.gain);
      break;
    case 'peak':
      if (peak > 0) gain = linearGain(options.peak) / peak;
      break;
    case 'loudness':
      gain = linearGain(levels?.normalizationGainDb ?? 0);
      break;
  }
  return {
    clipping: peak * gain > 1,
    stream: gain === 1 ? stream : {
      ...stream,
      async *chunks() {
        for await (const chunk of stream.chunks()) yield chunk.map(channel => channel.map(sample => sample * gain));
      },
    },
  };
}

export function speed(stream: AudioStream, options: AudioSpeed): AudioStream {
  if (options.speed === 1) return stream;
  return options.keepPitch ? stretch(stream, options.speed) : changeRate(stream, options.speed, stream.sampleRate);
}

function mapChannels(stream: AudioStream, channels: number): AudioStream {
  if (stream.channels === channels) return stream;
  return {
    ...stream, channels,
    async *chunks() {
      for await (const chunk of stream.chunks()) {
        if (channels === 1) {
          yield [chunk[0].map((_, index) => {
            let sum = 0;
            let count = 0;
            for (let channel = 0; channel < chunk.length; channel++) {
              if (chunk.length >= 6 && channel === 3) continue; // LFE is not part of downmix.
              sum += chunk[channel][index];
              count++;
            }
            return sum / count;
          })];
        } else if (chunk.length === 1) {
          yield Array.from({ length: channels }, () => chunk[0]);
        } else if (channels === 2) {
          const center = chunk.length === 3 || chunk.length >= 5 ? chunk[2] : undefined;
          const surrounds = chunk.length >= 6 ? chunk.slice(4) : chunk.length === 4 ? chunk.slice(2) : chunk.slice(3);
          yield chunk.slice(0, 2).map((front, side) => front.map((sample, index) => {
            let sum = sample + (center?.[index] ?? 0) * Math.SQRT1_2;
            let weight = 1 + (center ? Math.SQRT1_2 : 0);
            for (let channel = side; channel < surrounds.length; channel += 2) {
              sum += surrounds[channel][index] * Math.SQRT1_2;
              weight += Math.SQRT1_2;
            }
            return sum / weight;
          }));
        } else {
          const silence = new Float32Array(chunk[0].length);
          yield Array.from({ length: channels }, (_, channel) => chunk[channel] ?? silence);
        }
      }
    },
  };
}

export function resample(stream: AudioStream, sampleRate: number, channels: number): AudioStream {
  const reduced = channels < stream.channels ? mapChannels(stream, channels) : stream;
  return mapChannels(changeRate(reduced, reduced.sampleRate / sampleRate, sampleRate), channels);
}

export function merge(streams: readonly AudioStream[], crossfade: number): AudioStream {
  if (!streams.length) throw new Error('Add audio files to merge.');
  const { sampleRate, channels } = streams[0];
  const normalized = streams.map(stream => resample(stream, sampleRate, channels));
  const overlaps = normalized.slice(1).map((stream, index) =>
    Math.min(stream.frames, normalized[index].frames, Math.round(crossfade * sampleRate)));
  for (let index = 1; index < overlaps.length; index++) {
    const total = overlaps[index - 1] + overlaps[index];
    const available = normalized[index].frames;
    if (total > available) {
      overlaps[index - 1] = Math.round(overlaps[index - 1] * available / total);
      overlaps[index] = available - overlaps[index - 1];
    }
  }
  const frames = normalized.reduce((sum, stream) => sum + stream.frames, 0) -
    overlaps.reduce((sum, overlap) => sum + overlap, 0);
  return {
    sampleRate, channels, frames,
    async *chunks() {
      let reader = new PcmReader(normalized[0]);
      let next: PcmReader | undefined;
      try {
        for (let index = 0; index < normalized.length; index++) {
          const incoming = overlaps[index - 1] ?? 0;
          const outgoing = overlaps[index] ?? 0;
          const body = normalized[index].frames - incoming - outgoing;
          for (let offset = 0; offset < body; offset += blockFrames) {
            const count = Math.min(blockFrames, body - offset);
            const chunk = allocateChannels(channels, count);
            await reader.read(count, chunk);
            yield chunk;
          }
          if (index + 1 === normalized.length) break;
          next = new PcmReader(normalized[index + 1]);
          for (let offset = 0; offset < outgoing; offset += blockFrames) {
            const count = Math.min(blockFrames, outgoing - offset);
            const left = allocateChannels(channels, count);
            const right = allocateChannels(channels, count);
            await reader.read(count, left);
            await next.read(count, right);
            for (let frame = 0; frame < count; frame++) {
              const weight = outgoing === 1 ? 0.5 : smoothstep((offset + frame) / (outgoing - 1));
              for (let channel = 0; channel < channels; channel++) {
                left[channel][frame] = left[channel][frame] * (1 - weight) + right[channel][frame] * weight;
              }
            }
            yield left;
          }
          await reader.close();
          reader = next;
          next = undefined;
        }
      } finally {
        await Promise.all([reader.close(), next?.close()]);
      }
    },
  };
}

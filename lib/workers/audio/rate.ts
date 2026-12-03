import type { AudioStream } from '../../audio/types';
import { allocateChannels, blockFrames, PcmWindow } from './pcm';

const phases = 256;

function resamplingKernels(step: number, radius: number) {
  const cutoff = Math.min(1, 1 / step);
  return Array.from({ length: phases }, (_, phase) => {
    let sum = 0;
    const kernel = Float64Array.from({ length: 2 * radius }, (_, tap) => {
      const distance = tap - radius + 1 - phase / phases;
      const angle = Math.PI * cutoff * distance;
      const sinc = angle === 0 ? 1 : Math.sin(angle) / angle;
      const window = 0.42 + 0.5 * Math.cos(Math.PI * distance / radius) +
        0.08 * Math.cos(2 * Math.PI * distance / radius);
      const weight = sinc * window;
      sum += weight;
      return weight;
    });
    return kernel.map(weight => weight / sum);
  });
}

export function changeRate(stream: AudioStream, step: number, sampleRate: number): AudioStream {
  if (step === 1) return stream;
  const frames = stream.frames ? Math.max(1, Math.round(stream.frames / step)) : 0;
  return {
    ...stream, sampleRate, frames,
    async *chunks() {
      // Scale the low-pass filter with the decimation ratio to preserve its
      // transition width in the output band. Limit working memory for unusual rates.
      const radius = Math.min(192, 16 * Math.max(1, Math.ceil(step)));
      const kernels = resamplingKernels(step, radius);
      const block = Math.max(1, Math.min(blockFrames, Math.floor(16_384 / step)));
      const lookahead = Math.ceil((block - 1) * step) + 2 * radius + 2;
      const window = new PcmWindow(stream, lookahead);
      try {
        for (let offset = 0; offset < frames; offset += block) {
          const count = Math.min(block, frames - offset);
          const start = Math.max(0, Math.floor(offset * step) - radius + 1);
          const end = Math.min(stream.frames, Math.floor((offset + count - 1) * step) + radius + 1);
          await window.move(start, end);
          const output = allocateChannels(stream.channels, count);
          for (let index = 0; index < count; index++) {
            const position = (offset + index) * step;
            const center = Math.floor(position);
            const kernel = kernels[Math.floor((position - center) * phases)];
            for (let channel = 0; channel < stream.channels; channel++) {
              let value = 0;
              const source = window.channels[channel];
              const base = center - radius + 1;
              if (base >= 0 && base + kernel.length <= stream.frames) {
                for (let tap = 0; tap < kernel.length; tap++) value += source[base - start + tap] * kernel[tap];
              } else {
                for (let tap = 0; tap < kernel.length; tap++) {
                  const input = Math.max(0, Math.min(stream.frames - 1, base + tap));
                  value += source[input - start] * kernel[tap];
                }
              }
              output[channel][index] = value;
            }
          }
          yield output;
        }
      } finally {
        await window.close();
      }
    },
  };
}

function strongestAlignment(tail: Float32Array[], candidates: Float32Array[], center: number,
  count: number, stride: number) {
  let best = center;
  let bestScore = -Infinity;
  const length = tail[0].length;
  let referencePower = 0;
  for (const channel of tail) {
    for (let index = 0; index < length; index += stride) referencePower += channel[index] ** 2;
  }
  if (!referencePower) return center;

  const score = (start: number) => {
    let cross = 0;
    let candidatePower = 0;
    for (let channel = 0; channel < tail.length; channel++) {
      const reference = tail[channel];
      const candidate = candidates[channel];
      for (let index = 0; index < length; index += stride) {
        const a = reference[index];
        const b = candidate[start + index];
        cross += a * b;
        candidatePower += b * b;
      }
    }
    const similarity = cross / (Math.sqrt(referencePower * candidatePower) || 1);
    const distance = (start - center) / count;
    return similarity - 0.001 * distance ** 2;
  };

  for (let start = 0; start < count; start += stride) {
    const current = score(start);
    if (current > bestScore) {
      best = start;
      bestScore = current;
    }
  }
  const refinementStart = Math.max(0, best - stride + 1);
  const refinementEnd = Math.min(count, best + stride);
  for (let start = refinementStart; start < refinementEnd; start++) {
    const current = score(start);
    if (current > bestScore) {
      best = start;
      bestScore = current;
    }
  }
  return best;
}

/**
 * WSOLA with shared alignment across channels so stereo phase stays coherent.
 * See Verhelst and Roelands, ICASSP 1993, DOI 10.1109/ICASSP.1993.319366.
 */
export function stretch(stream: AudioStream, factor: number): AudioStream {
  if (stream.frames < 2) return changeRate(stream, factor, stream.sampleRate);
  const hop = Math.min(Math.floor(stream.frames / 2), Math.max(1, Math.round(stream.sampleRate * 0.02)));
  const tolerance = Math.round(stream.sampleRate * 0.008);
  const frames = Math.max(1, Math.round(stream.frames / factor));
  return {
    ...stream, frames,
    async *chunks() {
      const window = new PcmWindow(stream, 2 * (hop + tolerance));
      const tail = allocateChannels(stream.channels, hop);
      const blend = Float32Array.from({ length: hop }, (_, index) =>
        0.5 - 0.5 * Math.cos(Math.PI * (index + 0.5) / hop));
      const stride = Math.max(1, Math.floor(stream.sampleRate / 10_000));
      try {
        for (let written = 0; written < frames; written += hop) {
          const count = Math.min(hop, frames - written);
          const finalGrain = written > 0 && written + count === frames;
          const grain = finalGrain ? count : 2 * hop;
          const maxStart = stream.frames - grain;
          const ideal = Math.min(maxStart, Math.round(written * factor));
          // Anchor the first and last grains to the source endpoints.
          const low = finalGrain ? maxStart : written ? Math.max(0, ideal - tolerance) : 0;
          const high = finalGrain ? maxStart : written ? Math.min(maxStart, ideal + tolerance) : 0;
          await window.move(low, high + grain);
          const selected = high > low ?
            strongestAlignment(tail, window.channels, ideal - low, high - low + 1, stride) : 0;
          const output = allocateChannels(stream.channels, count);
          for (let channel = 0; channel < stream.channels; channel++) {
            const source = window.channels[channel];
            for (let index = 0; index < count; index++) {
              const sample = source[selected + index];
              const weight = blend[finalGrain ? Math.ceil((index + 1) * hop / count) - 1 : index];
              output[channel][index] = written ? tail[channel][index] * (1 - weight) + sample * weight : sample;
            }
            if (!finalGrain) tail[channel].set(source.subarray(selected + hop, selected + 2 * hop));
          }
          yield output;
        }
      } finally {
        await window.close();
      }
    },
  };
}

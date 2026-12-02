import { describe, expect, it } from 'vitest';
import { defaultAudioConvert } from '../../lib/audio/settings';
import type { AudioStream } from '../../lib/audio/types';
import { audioVolumeTool } from '../../lib/tools/audio/effects';
import { fade, measureAudio, merge, resample, speed, trim, volume } from '../../lib/workers/audio/dsp';

const sampleRate = 48_000;

function fixture(frames: number, generate: (index: number, channel: number) => number, channels = 1,
  rate = sampleRate): AudioStream {
  return {
    frames, channels, sampleRate: rate,
    async *chunks() {
      // Odd, deliberately uneven blocks exercise edits across decoder chunk boundaries.
      for (let offset = 0; offset < frames;) {
        const length = Math.min(offset % 2 ? 263 : 1009, frames - offset);
        yield Array.from({ length: channels }, (_, channel) =>
          Float32Array.from({ length }, (_, index) => generate(offset + index, channel)));
        offset += length;
      }
    },
  };
}

async function collect(stream: AudioStream) {
  const channels = Array.from({ length: stream.channels }, () => new Float32Array(stream.frames));
  let written = 0;
  for await (const chunk of stream.chunks()) {
    chunk.forEach((samples, channel) => channels[channel].set(samples, written));
    written += chunk[0].length;
  }
  expect(written).toBe(stream.frames);
  return channels;
}

function sine(frequency: number, level = 0.5) {
  return (index: number) => level * Math.sin(2 * Math.PI * frequency * index / sampleRate);
}

function rms(samples: Float32Array) {
  return Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length);
}

// Highest spectral magnitude near the expected fundamental, measured off fades/ends.
function dominantFrequency(samples: Float32Array, expected: number) {
  const window = samples.subarray(2400, 26_400);
  let peak = { frequency: 0, power: 0 };
  for (let frequency = expected - 15; frequency <= expected + 15; frequency++) {
    let real = 0;
    let imaginary = 0;
    for (let sample = 0; sample < window.length; sample++) {
      const phase = 2 * Math.PI * frequency * sample / sampleRate;
      real += window[sample] * Math.cos(phase);
      imaginary += window[sample] * Math.sin(phase);
    }
    const power = real ** 2 + imaginary ** 2;
    if (power > peak.power) peak = { frequency, power };
  }
  return peak.frequency;
}

describe('streamed audio edit rendering', () => {
  it('keeps a selection with frame-accurate bounds and unmodified stereo data', async () => {
    const source = fixture(6000, (index, channel) => (index + channel) / 8192, 2);
    const rendered = await trim(source, { start: 1004.6 / sampleRate, end: 4801.3 / sampleRate, mode: 'keep', snap: false });
    const [left, right] = await collect(rendered);
    expect(rendered.frames).toBe(3796);
    expect(left[0]).toBe(1005 / 8192);
    expect(right.at(-1)).toBe(4801 / 8192);
  });

  it('removes a selection without leaving a gap across input blocks', async () => {
    const source = fixture(8000, (index) => index / 8192);
    const rendered = await trim(source, { start: 1879 / sampleRate, end: 6549 / sampleRate, mode: 'remove', snap: false });
    const [samples] = await collect(rendered);
    expect(samples.length).toBe(3330);
    expect(samples[1878]).toBe(1878 / 8192);
    expect(samples[1879]).toBe(6549 / 8192);
  });

  it('snaps both trim ends to nearby waveform zero crossings', async () => {
    const tone = sine(400);
    const rendered = await trim(fixture(8000, tone), { start: 1013 / sampleRate, end: 6013 / sampleRate, mode: 'keep', snap: true });
    const [samples] = await collect(rendered);
    expect(rendered.frames).toBeCloseTo(4980, -1);
    expect(Math.abs(samples[0])).toBeLessThan(0.03);
    expect(Math.abs(samples.at(-1)!)).toBeLessThan(0.03);
  });

  it.each(['linear', 'smooth'] as const)('applies a %s fade envelope in frames', async (curve) => {
    const source = fixture(sampleRate, sine(400));
    const [samples] = await collect(fade(source, { fadeIn: 0.2, fadeOut: 0.2, curve }));
    const steady = rms(samples.subarray(22_800, 25_200));
    expect(rms(samples.subarray(1800, 3000)) / steady).toBeCloseTo(curve === 'smooth' ? 0.156 : 0.25, 1);
    expect(rms(samples.subarray(4200, 5400)) / steady).toBeCloseTo(0.5, 1);
    expect(rms(samples.subarray(45_000, 46_200)) / steady).toBeCloseTo(curve === 'smooth' ? 0.156 : 0.25, 1);
    expect(samples[0]).toBe(0);
    expect(Math.abs(samples.at(-1)!)).toBe(0);
  });

  it('matches the BS.1770 mono reference for a 997 Hz tone', async () => {
    const signal = fixture(sampleRate * 3, sine(997, Math.SQRT2 * 0.1));
    expect((await measureAudio(signal)).loudness).toBeCloseTo(-20, 1);
  });

  it.each([-14, -16])('normalizes loudness to %d LUFS without counting silent blocks', async (loudness) => {
    const tone = sine(997, 0.025);
    const source = fixture(sampleRate * 5, (index) => index < sampleRate * 2 ? tone(index) : 0);
    const result = await volume(source, { mode: 'loudness', gain: 0, peak: -1, loudness });
    expect(result.clipping).toBe(false);
    expect(Math.abs((await measureAudio(result.stream)).loudness - loudness)).toBeLessThan(0.5);
  });

  it.each([[-62, -69], [-81, -86]])('normalizes a quiet mix at %d and %d dBFS across the absolute gate', async (first, second) => {
    const firstTone = sine(1000, 10 ** (first / 20));
    const secondTone = sine(1000, 10 ** (second / 20));
    const source = fixture(sampleRate * 2, index => index < sampleRate ? firstTone(index) : secondTone(index));
    const normalized = await volume(source, { mode: 'loudness', gain: 0, peak: -1, loudness: -14 });
    expect(normalized.clipping).toBe(false);
    expect(Math.abs((await measureAudio(normalized.stream)).loudness + 14)).toBeLessThan(0.5);
  });

  it('sets peak normalization in dBFS', async () => {
    const signal = fixture(sampleRate, sine(400, 0.1));
    const result = await volume(signal, { mode: 'peak', gain: 0, peak: -1, loudness: -14 });
    expect((await measureAudio(result.stream)).peak).toBeCloseTo(10 ** (-1 / 20), 6);
  });

  it('flags a gain change that would clip at full scale', async () => {
    const result = await volume(fixture(sampleRate, sine(400, 0.7)),
      { mode: 'gain', gain: 6, peak: -1, loudness: -14 });
    expect(result.clipping).toBe(true);
  });

  it('replays a plain gain tool without decoding ahead of the regular render pass', async () => {
    const source = fixture(4096, () => 0.25);
    let reads = 0;
    const result = await audioVolumeTool.apply({
      stream: { ...source, chunks: () => { reads++; return source.chunks(); } },
      convert: defaultAudioConvert,
      openSource: async () => { throw new Error('Unexpected input'); },
      reportAnalysis: () => {},
    }, { mode: 'gain', gain: 6, peak: -1, loudness: -14 });
    expect(reads).toBe(0);
    const [samples] = await collect(result.stream);
    expect(reads).toBe(1);
    expect(samples[0]).toBeCloseTo(0.25 * 10 ** (6 / 20), 6);
  });

  it.each([0.5, 1.5, 2])('preserves dominant frequency while playing at %d×', async (factor) => {
    const signal = fixture(sampleRate * 2, sine(440));
    const result = speed(signal, { speed: factor, keepPitch: true });
    const [samples] = await collect(result);
    expect(result.frames).toBe(Math.round(signal.frames / factor));
    expect(dominantFrequency(samples, 440)).toBeCloseTo(440, 0);
    expect(rms(samples.subarray(4000, 8000))).toBeGreaterThan(0.32);
  });

  it('changes pitch with speed when keep pitch is off', async () => {
    const [samples] = await collect(speed(fixture(sampleRate * 2, sine(400)), { speed: 1.5, keepPitch: false }));
    expect(dominantFrequency(samples, 600)).toBe(600);
  });

  it('includes the last source frames when accelerating with keep pitch', async () => {
    const frames = sampleRate + 211;
    const source = fixture(frames, index => index >= frames - 80 ? 0.5 : 0);
    const [samples] = await collect(speed(source, { speed: 2, keepPitch: true }));
    expect(samples.at(-1)).toBeCloseTo(0.5, 1);
  });

  it('resamples without aliasing a tone above the output Nyquist frequency', async () => {
    const low = sine(400);
    const high = sine(20_000);
    const signal = fixture(4800, (index, channel) => channel === 0 ? low(index) : high(index), 2);
    const result = resample(signal, 16_000, 1);
    const [samples] = await collect(result);
    expect(result.frames).toBe(1600);
    expect(rms(samples.subarray(128, 1472))).toBeCloseTo(0.5 / 2 / Math.SQRT2, 3);
  });

  it('rejects frequencies near the downsampled stopband', async () => {
    const [samples] = await collect(resample(fixture(4800, sine(10_000)), 16_000, 1));
    expect(rms(samples.subarray(128, 1472))).toBeLessThan(0.01);
  });

  it('merges in file order and crossfades only the overlapping frames', async () => {
    const streams = [fixture(3300, () => 0.25), fixture(3000, () => -0.25), fixture(4000, () => 0.5)];
    const result = merge(streams, 600 / sampleRate);
    const [samples] = await collect(result);
    expect(result.frames).toBe(9100);
    expect(samples[1000]).toBe(0.25);
    expect(samples[3000]).toBeCloseTo(0, 2);
    expect(samples[4400]).toBe(-0.25);
    expect(samples[5400]).toBeCloseTo(0.125, 2);
    expect(samples[8000]).toBe(0.5);
  });

  it('limits overlapping crossfades across very short middle files', async () => {
    const streams = [fixture(3000, () => 0.25), fixture(120, () => -0.25), fixture(3000, () => 0.5)];
    const [samples] = await collect(merge(streams, 0.5));
    expect(samples.length).toBe(6000);
    expect(samples[0]).toBe(0.25);
    expect(samples.at(-1)).toBe(0.5);
  });
});

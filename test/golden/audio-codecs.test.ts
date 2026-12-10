import { expect, test } from 'vitest';
import { readFile } from 'node:fs/promises';
import { BlobSource, EncodedPacketSink, Input, MP3 } from 'mediabunny';
import type { AudioConvert, AudioFormat, AudioStream } from '../../lib/audio/types';
import { defaultAudioConvert } from '../../lib/audio/settings';
import { encodeAudio, openAudio } from '../../lib/workers/audio/codecs';
import { exportAudio } from '../../lib/workers/audio/pipeline';

const options: AudioConvert = {
  format: 'wav', bitrate: 128, bitrateMode: 'constant', sampleRate: 0, channels: 0, keepMetadata: false,
};

async function fixture(filename: string) {
  const bytes = await readFile(new URL(`../fixtures/audio/${filename}`, import.meta.url));
  return new File([bytes], filename);
}

async function measure(stream: AudioStream) {
  let frames = 0;
  const sums = new Float64Array(stream.channels);
  for await (const chunk of stream.chunks()) {
    frames += chunk[0].length;
    chunk.forEach((plane, channel) => {
      for (const amplitude of plane) sums[channel] += amplitude ** 2;
    });
  }
  return { frames, rms: Array.from(sums, sum => Math.sqrt(sum / frames)) };
}

test('round trips frame-accurate stereo WAVE audio and strips tags by default', async () => {
  const frames = 8017;
  const input: AudioStream = {
    sampleRate: 8000, channels: 2, frames,
    async *chunks() {
      for (let start = 0; start < frames; start += 1024) {
        const count = Math.min(1024, frames - start);
        yield [Float32Array.from({ length: count }, (_, i) => Math.sin(2 * Math.PI * 440 * (start + i) / 8000) * 0.25),
          new Float32Array(count).fill(0.125)];
      }
    },
  };
  const progress: number[] = [];
  const blob = await encodeAudio(input, 'wav', options, { title: 'Discard me' }, fraction => progress.push(fraction));
  const audio = await openAudio(new File([blob], 'tone.wav', { type: blob.type }));
  try {
    expect(audio.info).toMatchObject({ originalFormat: 'wav', codec: 'pcm-s16', channels: 2, sampleRate: 8000, duration: frames / 8000 });
    expect(audio.info.tags?.title).toBeUndefined();
    expect(audio.stream.frames).toBe(frames);
    let count = 0;
    for await (const [left, right] of audio.stream.chunks()) {
      expect(left.length).toBe(right.length);
      expect(right[0]).toBeCloseTo(0.125, 6);
      count += left.length;
    }
    expect(count).toBe(frames);
    expect(progress.at(-1)).toBe(1);
  } finally {
    audio.dispose();
  }
});

const outputs = [
  ['mp3', 'mp3'], ['wav', 'pcm-s16'], ['m4a', 'aac'], ['ogg', 'opus'], ['opus', 'opus'], ['webm', 'opus'], ['flac', 'flac'],
] as const satisfies readonly (readonly [AudioFormat, string])[];

test('exports a playable .opus file and copies an unchanged Ogg Opus stream to .ogg', async () => {
  const opus = await exportAudio({ file: await fixture('stereo.wav'), baseName: 'voice', commands: [],
    output: { ...defaultAudioConvert, format: 'opus' } }, () => {});
  expect(opus.name).toBe('voice.opus');
  expect(opus.blob.type).toBe('audio/ogg; codecs=opus');
  const file = new File([opus.blob], opus.name, { type: opus.blob.type });
  const audio = await openAudio(file);
  try {
    expect(audio.info).toMatchObject({ originalFormat: 'opus', codec: 'opus', channels: 2 });
    expect((await measure(audio.stream)).rms[0]).toBeGreaterThan(0.1);
  } finally {
    audio.dispose();
  }
  const request = { file, baseName: 'voice', commands: [],
    output: { ...defaultAudioConvert, format: 'ogg', keepMetadata: true } } as const;
  const ogg = await exportAudio(request, () => {});
  expect(ogg.name).toBe('voice.ogg');
  expect(ogg.blob.type).toBe('audio/ogg');
  expect(new Uint8Array(await ogg.blob.arrayBuffer())).toEqual(new Uint8Array(await file.arrayBuffer()));

  const encoded = await exportAudio({ ...request, output: { ...request.output, reencode: true } }, () => {});
  expect(encoded.timings?.encodeAndMuxMs).toBeGreaterThan(0);

  const edited = await exportAudio({ ...request, output: { ...request.output, channels: 1 } }, () => {});
  const mono = await openAudio(new File([edited.blob], edited.name));
  try {
    expect(mono.info.channels).toBe(1);
  } finally {
    mono.dispose();
  }
});

test('applies current export options after replaying an older conversion and trim', async () => {
  const result = await exportAudio({
    file: await fixture('stereo.wav'),
    baseName: 'trimmed',
    commands: [
      { toolId: 'convert', options: { ...options, sampleRate: 48000, channels: 2 } },
      { toolId: 'trim', options: { start: 0, end: 1, mode: 'keep', snap: false } },
    ],
    output: { ...options, sampleRate: 22050, channels: 1 },
  }, () => {});
  const decoded = await openAudio(new File([result.blob], result.name));
  try {
    expect(result.name).toBe('trimmed.wav');
    expect(decoded.info).toMatchObject({ sampleRate: 22050, channels: 1, duration: 1 });
  } finally {
    decoded.dispose();
  }
});

test.each(outputs)('encodes and decodes %s stereo at the requested rate', async (format, codec) => {
  const source = await openAudio(await fixture('stereo.wav'));
  try {
    const blob = await encodeAudio(source.stream, format, { ...options, format }, undefined, () => {});
    const decoded = await openAudio(new File([blob], `export.${format}`));
    try {
      expect(decoded.info).toMatchObject({ originalFormat: format, codec, sampleRate: 48000, channels: 2 });
      const tolerance = format === 'm4a' ? 0.03 : (format === 'webm' ? 0.001 : 1 / 48000);
      expect(Math.abs(decoded.info.duration - source.info.duration)).toBeLessThanOrEqual(tolerance);
      const measured = await measure(decoded.stream);
      expect(measured.frames).toBe(decoded.stream.frames);
      measured.rms.forEach(rms => expect(Math.abs(rms - 0.2 / Math.sqrt(2))).toBeLessThan(0.015));
    } finally {
      decoded.dispose();
    }
  } finally {
    source.dispose();
  }
});

test.each(['wav', 'mp3', 'm4a', 'ogg', 'webm', 'flac'])('decodes the synthesized speech %s fixture', async (format) => {
  const { info, stream, dispose } = await openAudio(await fixture(`speech.${format}`));
  try {
    expect(info.duration).toBeGreaterThan(3);
    const { frames, rms } = await measure(stream);
    expect(frames).toBe(stream.frames);
    expect(rms[0]).toBeGreaterThan(0.015);
  } finally {
    dispose();
  }
});

test.each(['mp4', 'mov', 'webm', 'mkv'])('extracts the matching audio track from %s video', async (format) => {
  const { info, stream, dispose } = await openAudio(await fixture(`video.${format}`));
  try {
    expect(info.video).toBe(true);
    expect(info.originalFormat).toBeUndefined();
    expect(info.sampleRate).toBe(48000);
    expect(info.channels).toBe(1);
    expect(info.duration).toBeCloseTo(2, 1);
    const { frames, rms } = await measure(stream);
    expect(frames).toBe(stream.frames);
    expect(rms[0]).toBeCloseTo(0.088, 1);
  } finally {
    dispose();
  }
});

test('exports variable-bitrate MP3 with and without original descriptive tags', async () => {
  const source = await openAudio(await fixture('speech.mp3'));
  try {
    const tags = source.info.tags!;
    expect(tags.title).toBeTruthy();
    expect(tags.artist).toBeTruthy();
    expect(tags.album).toBeTruthy();
    expect(tags.cover?.type).toBe('image/png');
    for (const keepMetadata of [true, false]) {
      const blob = await encodeAudio(source.stream, 'mp3', {
        ...options, format: 'mp3', bitrateMode: 'variable', keepMetadata,
      }, tags, () => {});
      const input = new Input({ formats: [MP3], source: new BlobSource(blob) });
      try {
        const { title, artist, album, images } = await input.getMetadataTags();
        expect([title, artist, album]).toEqual(keepMetadata
          ? [tags.title, tags.artist, tags.album] : [undefined, undefined, undefined]);
        expect(images?.[0]?.mimeType).toBe(keepMetadata ? 'image/png' : undefined);
        const track = (await input.getPrimaryAudioTrack())!;
        const sizes = [];
        for await (const packet of new EncodedPacketSink(track).packets()) sizes.push(packet.byteLength);
        expect(Math.max(...sizes) - Math.min(...sizes)).toBeGreaterThan(30);
      } finally {
        input.dispose();
      }
    }
  } finally {
    source.dispose();
  }
});

test.each([
  [8000, 64, 'constant'], [16000, 128, 'constant'], [24000, 128, 'variable'],
  [44100, 192, 'variable'], [48000, 64, 'constant'],
] as const)('retains the selected MP3 sample rate %i at %i kbps (%s)', async (sampleRate, bitrate, bitrateMode) => {
  const frames = sampleRate / 2 + 17;
  const stream = {
    sampleRate, channels: 1, frames,
    async *chunks() {
      yield [Float32Array.from({ length: frames }, (_, frame) => 0.2 * Math.sin(2 * Math.PI * 440 * frame / sampleRate))];
    },
  };
  const blob = await encodeAudio(stream, 'mp3', { ...options, format: 'mp3', bitrate, bitrateMode }, undefined, () => {});
  const audio = await openAudio(new File([blob], 'sample.mp3'));
  try {
    expect(audio.info.sampleRate).toBe(sampleRate);
    expect(audio.stream.frames).toBe(frames);
  } finally {
    audio.dispose();
  }
});

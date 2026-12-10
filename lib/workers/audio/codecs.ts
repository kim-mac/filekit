import {
  ADTS, FLAC, MATROSKA, MP3, MP4, OGG, QTFF, WAVE, WEBM,
  AudioSample, AudioSampleSink, AudioSampleSource, BlobSource, FlacOutputFormat,
  Input, Mp4OutputFormat, NullTarget, OggOutputFormat, Output, StreamTarget,
  WavOutputFormat, WebMOutputFormat, canEncodeAudio,
  type AudioCodec, type InputAudioTrack, type InputFormat, type MetadataTags,
} from 'mediabunny';
import type { AudioChunk, AudioConvert, AudioFormat, AudioInfo, AudioStream } from '../../audio/types';
import { isOggOpus, oggOpusMime } from '../../audio/settings';
import { OpusOggEnd, readMp3EndPadding, readOpusOggEnd } from './gapless';

const inputFormats = [WAVE, MP3, MP4, QTFF, OGG, WEBM, MATROSKA, FLAC, ADTS];
const formats: Record<Exclude<AudioFormat, 'mp3'>, { codec: AudioCodec; container: () => WavOutputFormat
  | Mp4OutputFormat | OggOutputFormat | WebMOutputFormat | FlacOutputFormat; mime: string }> = {
  wav: { codec: 'pcm-s16', container: () => new WavOutputFormat({ metadataFormat: 'id3' }), mime: 'audio/wav' },
  m4a: { codec: 'aac', container: () => new Mp4OutputFormat({ fastStart: false }), mime: 'audio/mp4' },
  ogg: { codec: 'opus', container: () => new OggOutputFormat(), mime: 'audio/ogg' },
  opus: { codec: 'opus', container: () => new OggOutputFormat(), mime: oggOpusMime },
  webm: { codec: 'opus', container: () => new WebMOutputFormat(), mime: 'audio/webm' },
  flac: { codec: 'flac', container: () => new FlacOutputFormat(), mime: 'audio/flac' },
};

function originalFormat(format: InputFormat, codec: AudioCodec, filename: string): AudioFormat | undefined {
  if (format === WAVE) return 'wav';
  if (format === MP3) return 'mp3';
  if ((format === MP4 || format === QTFF) && codec === 'aac') return 'm4a';
  if (format === OGG && codec === 'opus') return /\.opus$/i.test(filename) ? 'opus' : 'ogg';
  if (format === WEBM && codec === 'opus') return 'webm';
  if (format === FLAC) return 'flac';
}

async function openTrack(input: Input) {
  const format = await input.getFormat().catch(() => {
    throw new Error('Choose an MP3, WAV, M4A, AAC, Ogg, Opus, WebM or FLAC audio file, or an MP4, MOV, WebM or MKV video.');
  });
  const [track, video] = await Promise.all([input.getPrimaryAudioTrack(), input.getPrimaryVideoTrack()]);
  if (!track) throw new Error('This file does not contain an audio track.');
  const codec = await track.getCodec();
  if (!codec) throw new Error('This file uses an unsupported audio codec.');
  if (!await track.canDecode()) {
    const { enableAudioDecoder } = await import('./software-decoder');
    if (!enableAudioDecoder(codec) || !await track.canDecode()) {
      throw new Error(`This device cannot decode the ${codec.toUpperCase()} audio track. Try a WAV or MP3 source.`);
    }
  }
  return { format, track, video: Boolean(video), codec };
}

const blockFrames = 8192;

const flacProbes = new Map<string, Promise<boolean>>();
let softwareFlac = false;

function canEncodeNativeFlac(sampleRate: number, channels: number, bitrateMode: AudioConvert['bitrateMode']) {
  const key = `${sampleRate}/${channels}/${bitrateMode}`;
  let probe = flacProbes.get(key);
  if (!probe) {
    // WebKit can report FLAC support while the runtime encoder/decoder
    // pair fails Mediabunny's initialization. Verify before consuming PCM.
    probe = (async () => {
      const output = new Output({ format: new FlacOutputFormat(), target: new NullTarget() });
      const source = new AudioSampleSource({ codec: 'flac', bitrateMode });
      output.addAudioTrack(source);
      const sample = new AudioSample({
        data: new Float32Array(channels * blockFrames), format: 'f32-planar', numberOfChannels: channels,
        sampleRate, timestamp: 0,
      });
      try {
        await output.start();
        await source.add(sample);
        await output.finalize();
        return true;
      } catch {
        await output.cancel().catch(() => {});
        return false;
      } finally {
        sample.close();
      }
    })();
    flacProbes.set(key, probe);
  }
  return probe;
}

async function* silence(frames: number, channels: number): AsyncIterable<AudioChunk> {
  for (let offset = 0; offset < frames; offset += blockFrames) {
    yield Array.from({ length: channels }, () => new Float32Array(Math.min(blockFrames, frames - offset)));
  }
}

async function* readSamples(track: InputAudioTrack, start: number, stream: Pick<AudioStream, 'frames' | 'sampleRate' | 'channels'>, windowed = false) {
  const { frames, sampleRate, channels } = stream;
  let cursor = 0;
  let decoded = false;
  const sink = new AudioSampleSink(track);
  const samples = windowed ? sink.samples(start - 0.12, start + frames / sampleRate) : sink.samples();
  for await (const sample of samples) {
    // Decode preroll for the codec but skip frames before the requested timeline.
    let data: AudioChunk | undefined;
    let gap = 0;
    try {
      if (sample.sampleRate !== sampleRate || sample.numberOfChannels !== channels) {
        throw new Error('The audio track changes its sample rate or channel layout. Convert it to a consistent WAV and try again.');
      }
      const position = Math.round((sample.timestamp - start) * sampleRate);
      const begin = Math.min(frames, Math.max(cursor, position));
      const end = Math.min(frames, position + sample.numberOfFrames);
      if (end <= begin) continue;
      gap = begin - cursor;
      const count = end - begin;
      data = Array.from({ length: channels }, (_, planeIndex) => {
        const buffer = new Float32Array(count);
        sample.copyTo(buffer, { format: 'f32-planar', planeIndex, frameOffset: begin - position, frameCount: count });
        return buffer;
      });
      cursor = end;
      decoded = true;
    } finally {
      sample.close();
    }
    if (gap) yield* silence(gap, channels);
    if (data) yield data;
    if (cursor === frames) break;
  }
  if (!decoded && !windowed) throw new Error('There are no decodable audio samples in this file.');
  if (cursor < frames) yield* silence(frames - cursor, channels);
}

function displayTags(metadata: MetadataTags): AudioInfo['tags'] {
  const { title, artist, album } = metadata;
  const cover = metadata.images?.find(image => image.kind === 'coverFront') ?? metadata.images?.[0];
  const coverArt = cover && /^image\/(?:png|jpe?g|gif|webp|bmp)$/i.test(cover.mimeType) && cover.data.byteLength <= 16 * 2 ** 20
    ? new Blob([Uint8Array.from(cover.data)], { type: cover.mimeType }) : undefined;
  return title || artist || album || coverArt
    ? { title: title?.slice(0, 16384), artist: artist?.slice(0, 16384), album: album?.slice(0, 16384), cover: coverArt } : undefined;
}

export async function openAudio(file: File, window?: { start: number; duration: number }) {
  const input = new Input({ source: new BlobSource(file, { maxCacheSize: 4 * 2 ** 20 }), formats: inputFormats });
  try {
    const { format, track, video, codec } = await openTrack(input);
    const [sampleRate, channels, first, end, bitrate, tags, endPadding, oggEnd] = await Promise.all([
      track.getSampleRate(), track.getNumberOfChannels(), track.getFirstTimestamp(), track.computeDuration(),
      track.getAverageBitrate(), input.getMetadataTags().catch(() => undefined),
      format === MP3 ? readMp3EndPadding(file) : 0,
      format === OGG && codec === 'opus' ? readOpusOggEnd(file) : undefined,
    ]);
    const start = window?.start ?? Math.max(0, first);
    const frames = window ? Math.max(1, Math.round(window.duration * sampleRate)) :
      Math.round(((oggEnd === undefined ? end : Math.min(end, oggEnd)) - start) * sampleRate) - endPadding;
    if (!Number.isSafeInteger(frames) || frames < 1 || !Number.isInteger(channels) || channels < 1 || channels > 32) {
      throw new Error('The audio track is empty or reports an invalid duration or channel count.');
    }
    const duration = frames / sampleRate;
    const stream: AudioStream = { sampleRate, channels, frames, chunks: () => readSamples(track, start, stream, Boolean(window)) };
    const info: AudioInfo = {
      format: format.name, originalFormat: video ? undefined : originalFormat(format, codec, file.name), codec, duration,
      sampleRate, channels, bitrate: bitrate ?? (video ? (await track.computePacketStats(128)).averageBitrate
        : Math.round(file.size * 8 / duration)), size: file.size, tags: tags && displayTags(tags),
      hasMetadata: !tags || Object.keys(tags).length > 0, video,
    };
    return { info, stream, dispose: () => input.dispose() };
  } catch (error) {
    input.dispose();
    throw error;
  }
}

// Container muxers seek back to patch headers. Keep the finished byte ranges as
// immutable blobs so patching never copies the full output into a JS array.
export class BlobOutput {
  private tail: Blob[] = [];
  private parts: Blob[] = [];
  private size = 0;

  write(bytes: Uint8Array<ArrayBuffer>, position = this.size) {
    if (!bytes.length) return;
    const blob = new Blob([bytes]);
    if (position === this.size) {
      this.tail.push(blob);
      this.size += blob.size;
      if (this.tail.length === 128) this.collapse();
      return;
    }
    const current = this.blob();
    const end = position + blob.size;
    const gap = Math.max(0, position - this.size);
    this.parts = [
      current.slice(0, position),
      ...(gap ? [new Blob([new Uint8Array(gap)])] : []),
      blob,
      ...(end < current.size ? [current.slice(end)] : []),
    ];
    this.size = Math.max(end, this.size);
  }

  private collapse() {
    if (!this.tail.length) return;
    this.parts.push(new Blob(this.tail));
    this.tail = [];
  }

  blob(type?: string) {
    this.collapse();
    return new Blob(this.parts, { type });
  }
}

async function* encodeBlocks(stream: AudioStream) {
  const { channels, frames } = stream;
  let block = Array.from({ length: channels }, () => new Float32Array(blockFrames));
  let used = 0;
  let total = 0;
  for await (const chunk of stream.chunks()) {
    if (chunk.length !== channels || chunk.some(plane => plane.length !== chunk[0].length)) {
      throw new Error('The edited audio has an inconsistent channel layout.');
    }
    let offset = 0;
    while (offset < chunk[0].length) {
      const count = Math.min(chunk[0].length - offset, blockFrames - used);
      for (let channel = 0; channel < channels; channel++) block[channel].set(chunk[channel].subarray(offset, offset + count), used);
      used += count;
      offset += count;
      total += count;
      if (used === blockFrames) {
        yield block;
        block = Array.from({ length: channels }, () => new Float32Array(blockFrames));
        used = 0;
      }
    }
  }
  if (total !== frames || !total) throw new Error('The edited audio length does not match the export settings.');
  if (used) yield block.map(plane => plane.subarray(0, used));
}

function reportProgress(progress: (fraction: number) => void, frames: number) {
  let last = 0;
  return (written: number) => {
    const percent = Math.min(99, Math.floor(100 * written / frames));
    if (percent <= last) return;
    progress(percent / 100);
    last = percent;
  };
}

async function encodeMp3(stream: AudioStream, options: AudioConvert, tags: AudioInfo['tags'], progress: (fraction: number) => void) {
  const { default: mp3 } = await import('@audio/encode-mp3');
  const { title, artist, album, cover } = options.keepMetadata && tags ? tags : {};
  const pictures = cover ? [{ mime: cover.type, data: new Uint8Array(await cover.arrayBuffer()) }] : undefined;
  const encoder = await mp3({
    sampleRate: stream.sampleRate, channels: stream.channels, frames: stream.frames, bitrate: options.bitrate,
    quality: options.bitrateMode === 'variable' ? (options.bitrate >= 320 ? 0 : options.bitrate >= 192 ? 2 : 5) : undefined,
    stream: options.keepMetadata, meta: { title, artist, album, pictures },
  });
  try {
    const output = new BlobOutput();
    const update = reportProgress(progress, stream.frames);
    let written = 0;
    for await (const chunk of encodeBlocks(stream)) {
      output.write(Uint8Array.from(encoder.encode(chunk)));
      written += chunk[0].length;
      update(written);
    }
    output.write(Uint8Array.from(encoder.flush()));
    const header = encoder.head?.();
    if (header) output.write(Uint8Array.from(header), 0);
    progress(1);
    return output.blob('audio/mpeg');
  } finally {
    encoder.free();
  }
}

export async function ensureAudioEncoder(codec: AudioCodec, options: {
  sampleRate: number; channels: number; bitrate?: number; bitrateMode: AudioConvert['bitrateMode'];
}) {
  const { sampleRate, channels, bitrate, bitrateMode } = options;
  const configure = { numberOfChannels: channels, sampleRate, bitrate, bitrateMode };
  const supported = await canEncodeAudio(codec, configure);
  const usable = supported && (codec !== 'flac' || softwareFlac || await canEncodeNativeFlac(sampleRate, channels, bitrateMode));
  if (!usable) {
    if (codec === 'aac') (await import('@mediabunny/aac-encoder')).registerAacEncoder();
    if (codec === 'flac') {
      (await import('@mediabunny/flac-encoder')).registerFlacEncoder();
      softwareFlac = true;
    }
    if (codec === 'opus') (await import('./opus-encoder')).enableOpusEncoder();
  }
  if (!await canEncodeAudio(codec, configure)) {
    throw new Error(`This device cannot encode ${codec.toUpperCase()} with these settings. Choose a different sample rate or use WAV.`);
  }
}

export async function encodeAudio(
  stream: AudioStream,
  format: AudioFormat,
  options: AudioConvert,
  tags: AudioInfo['tags'],
  progress: (fraction: number) => void,
): Promise<Blob> {
  // Media stacks that advertise native MP3 can drop the final frames and
  // ignore the requested bitrate mode. Use LAME's validated gapless path.
  if (format === 'mp3') return encodeMp3(stream, options, tags, progress);
  const { sampleRate, channels, frames } = stream;
  const { codec, container, mime } = formats[format];
  const bitrateMode = options.bitrateMode;
  const bitrate = codec === 'pcm-s16' || codec === 'flac' ? undefined : options.bitrate * 1000;
  await ensureAudioEncoder(codec, { channels, sampleRate, bitrate, bitrateMode });

  const bytes = new BlobOutput();
  const target = new StreamTarget(new WritableStream({ write: chunk => bytes.write(chunk.data, chunk.position) }),
    { chunked: true, chunkSize: 512 * 1024 });
  const oggEnd = isOggOpus(format) ? new OpusOggEnd() : undefined;
  const output = new Output({
    format: oggEnd ? new OggOutputFormat({ onPage: (data, position) => oggEnd.accept(data, position) }) : container(),
    target,
  });
  const source = new AudioSampleSource({ codec, bitrate, bitrateMode });
  output.addAudioTrack(source);
  try {
    const { title, artist, album, cover } = options.keepMetadata && tags ? tags : {};
    output.setMetadataTags({
      title, artist, album, creationTime: null,
      images: cover ? [{ data: new Uint8Array(await cover.arrayBuffer()), mimeType: cover.type, kind: 'coverFront' }] : undefined,
    });
    await output.start();
    const update = reportProgress(progress, frames);
    let written = 0;
    for await (const planes of encodeBlocks(stream)) {
      const count = planes[0].length;
      const data = new Float32Array(count * channels);
      for (let channel = 0; channel < channels; channel++) data.set(planes[channel], channel * count);
      const sample = new AudioSample({ data, numberOfChannels: channels, sampleRate, format: 'f32-planar', timestamp: written / sampleRate });
      try {
        await source.add(sample);
      } finally {
        sample.close();
      }
      written += count;
      update(written);
    }
    await output.finalize();
    const end = oggEnd?.finish(frames, sampleRate);
    if (end) bytes.write(end.page, end.position);
    progress(1);
    return bytes.blob(mime);
  } catch (error) {
    await output.cancel();
    throw error;
  }
}

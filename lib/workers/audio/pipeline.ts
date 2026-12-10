import { audioError } from '../../audio/errors';
import { canCopyOggOpus, defaultAudioConvert, formatBitrate, formatChannels, formatRate, oggOpusMime, outputFormat, supportsVariableBitrate } from '../../audio/settings';
import type { AudioChunk, AudioFormat, AudioSource, AudioStream } from '../../audio/types';
import { originalBaseName, sanitizeBaseName } from '../../core/file-name';
import { audioTools } from '../../tools/audio';
import { parseAudioConvert } from '../../tools/audio/convert';
import type { AudioState } from '../../tools/audio/state';
import { createBlobZip } from '../blob-zip';
import { openAudio, encodeAudio } from './codecs';
import { resample } from './dsp';
import type { AudioExport, AudioExportRequest, AudioProgress, AudioRenderRequest } from './protocol';

type OpenAudio = Awaited<ReturnType<typeof openAudio>>;

export async function inspect(file: File, report: AudioProgress) {
  report({ message: 'Reading audio track', step: 1, totalSteps: 1 });
  const input = await openAudio(file);
  input.dispose();
  return input.info;
}

const thumbnailBins = 160;

export function thumbnail(source: AudioSource, report: AudioProgress) {
  return withAudio(source, report, async (_stream, _format, _options, _input, stream) => {
    const bins = Math.min(thumbnailBins, stream.frames);
    const peaks = new Float32Array(bins * 2);
    let offset = 0;
    for await (const chunk of stream.chunks()) {
      for (const channel of chunk) {
        for (let frame = 0; frame < channel.length; frame++) {
          const bin = Math.min(bins - 1, Math.floor((offset + frame) * bins / stream.frames)) * 2;
          peaks[bin] = Math.min(peaks[bin], channel[frame]);
          peaks[bin + 1] = Math.max(peaks[bin + 1], channel[frame]);
        }
      }
      offset += chunk[0].length;
    }
    return { peaks, duration: stream.frames / stream.sampleRate, timelineRate: stream.sampleRate, timelineChannels: stream.channels };
  });
}

async function withAudio<Result>(source: AudioRenderRequest, report: AudioProgress, execute: (
  stream: AudioStream, format: AudioFormat, options: AudioState['convert'], input: OpenAudio, timeline: AudioStream,
) => Promise<Result>) {
  const inputs = new Map<File, Promise<OpenAudio>>();
  function open(file: File) {
    let result = inputs.get(file);
    if (!result) {
      result = openAudio(file);
      inputs.set(file, result);
    }
    return result;
  }
  async function render(item: AudioSource): Promise<AudioState> {
    const input = await open(item.file);
    return audioTools.replay({
      stream: input.stream,
      convert: defaultAudioConvert,
      openSource: render,
      reportAnalysis: (message, fraction) => report({ message, step: 1, totalSteps: 2, fraction }),
    }, item.commands);
  }
  try {
    report({ message: 'Reading audio and replaying edits', step: 1, totalSteps: 2 });
    const input = await open(source.file);
    const state = await render(source);
    const output = source.output ? parseAudioConvert(source.output) : state.convert;
    const format = outputFormat(output.format, input.info.originalFormat);
    const rate = formatRate(format, output.sampleRate || state.stream.sampleRate);
    const channels = formatChannels(format, output.channels || state.stream.channels);
    const stream = resample(state.stream, rate, channels);
    if (!stream.frames) throw new Error('The edit produced no audio. Choose a longer selection.');
    return await execute(stream, format, {
      ...output,
      bitrate: formatBitrate(format, rate, output.bitrate, channels),
      bitrateMode: supportsVariableBitrate(format) ? output.bitrateMode : 'constant',
    }, input, state.stream);
  } finally {
    for (const result of await Promise.allSettled(inputs.values())) {
      if (result.status === 'fulfilled') result.value.dispose();
    }
  }
}

function traceStream(stream: AudioStream, onChunk: (chunk: AudioChunk) => void): AudioStream {
  return { ...stream, async *chunks() {
    for await (const chunk of stream.chunks()) {
      onChunk(chunk);
      yield chunk;
    }
  } };
}

function compactPeaks(peaks: Float32Array) {
  const sourceBins = peaks.length / 2;
  const bins = Math.min(thumbnailBins, sourceBins);
  const compact = new Float32Array(bins * 2);
  for (let i = 0; i < sourceBins; i++) {
    const bin = Math.floor(i * bins / sourceBins) * 2;
    compact[bin] = Math.min(compact[bin], peaks[2 * i]);
    compact[bin + 1] = Math.max(compact[bin + 1], peaks[2 * i + 1]);
  }
  return compact;
}

export function preview(source: AudioRenderRequest, mobile: boolean, report: AudioProgress) {
  return withAudio(source, report, async (stream, _format, _options, _input, timeline) => {
    const duration = stream.frames / stream.sampleRate;
    const targetBins = Math.max(mobile ? 2048 : 4096, Math.ceil(duration * 64));
    const bins = Math.min(mobile ? 16384 : 131072, targetBins, stream.frames);
    const peaks = new Float32Array(bins * 2);
    for (let bin = 0; bin < peaks.length; bin += 2) {
      peaks[bin] = Infinity;
      peaks[bin + 1] = -Infinity;
    }
    let offset = 0;
    let clipping = false;
    const measured = traceStream(stream, chunk => {
      const length = chunk[0].length;
      for (let i = 0; i < length; i++) {
        const bin = Math.min(bins - 1, Math.floor((i + offset) * bins / stream.frames)) * 2;
        for (const channel of chunk) {
          const value = channel[i];
          if (value < peaks[bin]) peaks[bin] = value;
          if (value > peaks[bin + 1]) peaks[bin + 1] = value;
        }
        if (peaks[bin] < -1 || peaks[bin + 1] > 1) clipping = true;
      }
      offset += length;
    });
    const rate = formatRate('mp3', Math.min(stream.sampleRate, mobile && duration > 60 ? 24000 : 48000));
    const channels = Math.min(stream.channels, mobile && duration > 60 ? 1 : 2);
    const playback = resample(measured, rate, channels);
    const format = duration <= 60 ? 'wav' : 'mp3';
    const blob = await encodeAudio(playback, format, {
      ...defaultAudioConvert, bitrate: mobile ? 64 : 128,
    }, undefined, fraction => report({ message: 'Rendering waveform and playback', step: 2, totalSteps: 2, fraction }));
    for (let i = 0; i < peaks.length; i++) {
      if (!Number.isFinite(peaks[i])) peaks[i] = 0;
    }
    return { blob, peaks, thumbnail: compactPeaks(peaks),
      duration, clipping, sampleRate: stream.sampleRate, timelineRate: timeline.sampleRate,
      timelineChannels: timeline.channels, channels: stream.channels };
  });
}

export function exportAudio(request: AudioExportRequest, report: AudioProgress): Promise<AudioExport> {
  const started = performance.now();
  return withAudio(request, report, async (stream, format, options, input) => {
    const encoding = performance.now();
    const base = sanitizeBaseName(request.baseName) || originalBaseName(request.file.name, 'audio');
    const name = `${base}.${format}`;
    if (canCopyOggOpus(options, input.info, Boolean(request.commands.length))) {
      // Both extensions wrap the same Opus stream in Ogg. Retain packet timing and tags byte for byte.
      const mime = format === 'opus' ? oggOpusMime : 'audio/ogg';
      report({ message: 'Copying the original Opus stream', step: 2, totalSteps: 2, fraction: 1 });
      return { name, blob: request.file.slice(0, request.file.size, mime), format };
    }
    let decodeAndRenderMs = 0;
    const measured: AudioStream = { ...stream, async *chunks() {
      const iterator = stream.chunks()[Symbol.asyncIterator]();
      try {
        for (;;) {
          const read = performance.now();
          const next = await iterator.next();
          decodeAndRenderMs += performance.now() - read;
          if (next.done) break;
          yield next.value;
        }
      } finally {
        await iterator.return?.();
      }
    } };
    const blob = await encodeAudio(measured, format, options, options.keepMetadata ? input.info.tags : undefined,
      fraction => report({ message: `Encoding ${format.toUpperCase()}`, step: 2, totalSteps: 2, fraction }));
    return { name, blob, format, timings: {
      openAndReplayMs: encoding - started,
      decodeAndRenderMs,
      encodeAndMuxMs: Math.max(0, performance.now() - encoding - decodeAndRenderMs),
    } };
  });
}

export async function exportZip(requests: readonly AudioExportRequest[], report: AudioProgress): Promise<AudioExport> {
  const zip = createBlobZip();
  const names = new Set<string>();
  const failures: string[] = [];
  const exportedIndexes: number[] = [];
  for (const [i, request] of requests.entries()) {
    const progress: AudioProgress = update => report({ ...update, totalSteps: 3, index: i + 1, count: requests.length });
    try {
      const result = await exportAudio(request, progress);
      const dot = result.name.lastIndexOf('.');
      let name = result.name;
      for (let suffix = 2; names.has(name.toLowerCase()); suffix++) {
        name = `${result.name.slice(0, dot)} (${suffix})${result.name.slice(dot)}`;
      }
      names.add(name.toLowerCase());
      progress({ message: 'Writing ZIP', step: 3, totalSteps: 3 });
      await zip.add(name, result.blob);
      exportedIndexes.push(i);
    } catch (error) {
      failures.push(`${request.baseName} · ${audioError(error, 'Unable to export this file.')}`);
    }
  }
  if (!names.size) throw new Error(failures[0] ?? 'There are no files to export.');
  return { name: 'filekit-audio.zip', blob: zip.finish(), failures, exportedIndexes };
}

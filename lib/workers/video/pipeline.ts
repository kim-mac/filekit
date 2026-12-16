import { CanvasSink } from 'mediabunny';
import { defaultAudioConvert } from '../../audio/settings';
import type { AudioStream } from '../../audio/types';
import { originalBaseName, sanitizeBaseName } from '../../core/file-name';
import { createVideoState, hasAudio, replayVideo, videoDimensions, videoDuration, videoPreviewUsesOriginal, videoSettings } from '../../video/model';
import type { VideoExportRequest, VideoPreview, VideoProgress, VideoResult, VideoSource } from '../../video/types';
import { encodeAudio, openAudio } from '../audio/codecs';
import { createBlobZip } from '../blob-zip';
import { encodeImage } from '../image/codecs';
import { videoAudio } from './audio';
import { encodeVideo } from './encode';
import { videoImageReader, videoInputs } from './frames';
import { exportVideoImages } from './image-exports';
import { frameTimestamps, openVideo } from './input';
import { remuxVideo } from './remux';

async function filmstrip(file: File, duration: number, firstTimestamp: number, progress: (fraction: number) => void) {
  if (typeof OffscreenCanvas === 'undefined') return [];
  const { input, track } = await openVideo(file);
  try {
    if (!await track.canDecode()) return [];
    const sink = new CanvasSink(track, { width: 160, height: 90, fit: 'contain', poolSize: 1 });
    const count = Math.min(12, Math.max(6, Math.ceil(duration)));
    const images: Blob[] = [];
    for (let i = 0; i < count; i++) {
      const result = await sink.getCanvas(firstTimestamp + i * duration / count);
      if (result?.canvas instanceof OffscreenCanvas) {
        images.push(await result.canvas.convertToBlob({ type: 'image/jpeg', quality: 0.78 }));
      }
      progress((i + 1) / count);
    }
    return images;
  } finally {
    input.dispose();
  }
}

async function peaks(stream: AudioStream | undefined, progress: (fraction: number) => void) {
  if (!stream) return new Float32Array();
  const bins = Math.min(720, stream.frames);
  const values = new Float32Array(bins);
  let offset = 0;
  let percent = -1;
  for await (const data of stream.chunks()) {
    for (let i = 0; i < data[0].length; i++) {
      const index = Math.min(bins - 1, Math.floor((offset + i) * bins / stream.frames));
      for (const plane of data) values[index] = Math.max(values[index], Math.abs(plane[i]));
    }
    offset += data[0].length;
    const next = Math.floor(100 * offset / stream.frames);
    if (next > percent) progress(Math.min(1, next / 100));
    percent = next;
  }
  return values;
}

export async function preview(source: VideoSource, report: VideoProgress): Promise<VideoPreview> {
  const state = source.commands.length ? await replayVideo(source) : createVideoState(source);
  const gif = source.info.codec === 'gif';
  const changed = gif || !videoPreviewUsesOriginal(state, source.info);
  const needsRemux = /quicktime|matroska/i.test(source.info.container);
  let playback: Blob | undefined;
  let notice: string | undefined;
  let duration = videoDuration(state);
  if (changed || needsRemux) {
    try {
      const settings = videoSettings(state, { format: 'original', resolution: 0, quality: 'balanced', keepMetadata: false });
      const copy = await remuxVideo(state, settings, fraction => report({ message: 'Preparing video playback', step: 1, totalSteps: 3, fraction }));
      const previewState = { ...state, targetMB: undefined };
      const rendered = copy ?? (changed && source.info.decodable ? await encodeVideo(previewState, {
        ...settings, resolution: Math.min(state.resize?.resolution || 480, 480), quality: 'small',
      }, (message, fraction) => report({ message, step: 1, totalSteps: 3, fraction }), () => {}) : undefined);
      if (rendered) {
        playback = rendered.blob;
        duration = rendered.duration;
        notice = copy && (state.snapped || copy.duration !== videoDuration(state)) ? copy.notice : rendered.notice;
        // Avoid reopening a worker-created video Blob in WebKit, even for packet
        // metadata. The encoder already knows the variable frame timestamps.
        if (gif && !hasAudio(state)) {
          return { filmstrip: [], waveform: new Float32Array(), playback, duration, notice, frameTimes: rendered.frameTimes };
        }
      }
    } catch (error) {
      if (gif) throw error;
      notice = 'Edited playback is unavailable on this device. Export still uses the original video and all edits.';
    }
  }
  if (!source.info.decodable && !notice) {
    notice = 'This browser cannot decode the video track for exact edits. Fast trim and container export may still work.';
  }
  const previewFile = playback ? new File([playback], 'preview', { type: playback.type }) : source.file;
  let thumbnails: Blob[] = [];
  let waveform = new Float32Array();
  const onFilmstrip = (fraction: number) => report({ message: 'Building the filmstrip', step: 2, totalSteps: 3, fraction });
  const onWaveform = (fraction: number) => report({ message: 'Reading the audio waveform', step: 3, totalSteps: 3, fraction });
  onFilmstrip(0);
  try {
    // GIF previews with replacement audio still need a waveform.
    if (!gif) {
      thumbnails = await filmstrip(previewFile, playback ? duration : source.info.duration, playback ? 0 : source.info.start ?? 0, onFilmstrip);
    }
  } catch {
    notice ??= 'The filmstrip is unavailable for this file.';
  }
  onWaveform(0);
  if (hasAudio(state)) {
    try {
      if (playback) {
        const audio = await openAudio(previewFile);
        try { waveform = await peaks(audio.stream, onWaveform); } finally { audio.dispose(); }
      } else {
        waveform = await peaks(videoAudio(state, onWaveform), onWaveform);
      }
    } catch {
      notice ??= 'The audio waveform is unavailable for this file.';
    }
  }
  const frameTimes = await frameTimestamps(previewFile).catch(() => undefined);
  return { filmstrip: thumbnails, waveform, playback, duration, notice, frameTimes };
}

export async function thumbnail(source: VideoSource) {
  const state = await replayVideo(source);
  const size = videoDimensions(state, videoSettings(state));
  const width = Math.max(1, Math.round(Math.min(1, 192 / Math.max(size.width, size.height)) * size.width));
  const inputs = videoInputs();
  try {
    const reader = videoImageReader(state, size, inputs.trackFor, () => {});
    for await (const frame of reader.framesAt([0], width)) {
      return await encodeImage(frame, { format: 'jpeg', quality: 78, background: '#000000' });
    }
  } finally {
    inputs.dispose();
  }
}

export async function exportVideo(request: VideoExportRequest, report: VideoProgress): Promise<VideoResult> {
  const started = performance.now();
  let peakRawBytes = 0;
  const memory = (bytes: number) => { peakRawBytes = Math.max(peakRawBytes, bytes); };
  report({ message: 'Reading the original video and replaying edits', step: 1, totalSteps: 2 });
  if (request.combine) return (await import('./combine')).combine(request.combine, report);
  const state = await replayVideo(request);
  const base = sanitizeBaseName(request.baseName) || originalBaseName(request.file.name, 'video');
  const progress = (message: string, fraction: number) => report({ message, step: 2, totalSteps: 2, fraction });
  const result = (result: VideoResult, mode: NonNullable<VideoResult['metrics']>['mode']) =>
    ({ ...result, metrics: { elapsedMs: performance.now() - started, peakRawBytes, mode } });
  const job = request.job ?? (request.videoOnly ? undefined : state.job);
  if (job?.kind === 'audio') {
    const stream = videoAudio(state, fraction => progress('Measuring audio loudness', fraction));
    if (!stream) throw new Error('There is no audible track to extract. Turn off mute or choose a replacement audio file.');
    const blob = await encodeAudio(stream, job.format, { ...defaultAudioConvert, format: job.format, bitrate: job.bitrate ?? 192 }, undefined,
      fraction => progress(`Encoding ${job.format.toUpperCase()}`, fraction));
    return result({ name: `${base}.${job.format}`, blob }, 'audio');
  }
  if (job) {
    const inputs = videoInputs();
    try {
      const size = videoDimensions(state, videoSettings(state));
      const reader = videoImageReader(state, size, inputs.trackFor, memory);
      return result(await exportVideoImages(reader, job.kind === 'animation' ? { ...job, width: Math.min(job.width, size.width) } : job,
        base, fraction => progress('Encoding images', fraction)), 'image');
    } finally {
      inputs.dispose();
    }
  }
  const copy = await remuxVideo(state, request.settings, fraction => progress('Copying compressed video packets', fraction));
  if (copy) return result({ name: `${base}.${copy.container}`, ...copy }, 'remux');
  const rendered = await encodeVideo(state, request.settings, progress, memory);
  const wantsFast = request.commands.some(command => command.toolId === 'trim' &&
    (command.options as { mode?: string })?.mode === 'fast');
  const notice = [wantsFast ? 'The current edits or format required re-encoding instead of fast trim.' : '', rendered.notice].filter(Boolean).join(' ');
  return result({ name: `${base}.${rendered.container}`, blob: rendered.blob, notice: notice || undefined }, 'encode');
}

export async function exportZip(requests: readonly VideoExportRequest[], report: VideoProgress): Promise<VideoResult> {
  const zip = createBlobZip();
  const names = new Set<string>();
  const failures: string[] = [];
  const exportedIndexes: number[] = [];
  const notices: string[] = [];
  let saved = 0;
  let size = 22;
  for (const [index, request] of requests.entries()) {
    const progress: VideoProgress = update => report({ ...update, totalSteps: 3, index: index + 1, count: requests.length });
    try {
      const result = await exportVideo(request, progress);
      const dot = result.name.lastIndexOf('.');
      let name = result.name;
      for (let suffix = 2; names.has(name.toLowerCase()); suffix++) name = `${result.name.slice(0, dot)} (${suffix})${result.name.slice(dot)}`;
      const overhead = 92 + new TextEncoder().encode(name).length * 2;
      if (size + result.blob.size + overhead > 0xffffffff || saved >= 0xffff) {
        throw new Error('This file would exceed the ZIP size limit. Export it individually.');
      }
      progress({ message: 'Writing ZIP', step: 3, totalSteps: 3 });
      await zip.add(name, result.blob);
      exportedIndexes.push(index);
      names.add(name.toLowerCase());
      size += result.blob.size + overhead;
      saved++;
      if (result.notice) notices.push(`${name} · ${result.notice}`);
    } catch (error) {
      failures.push(`${request.baseName} · ${error instanceof Error ? error.message : 'Could not export this file.'}`);
    }
  }
  if (!saved) throw new Error(failures[0] ?? 'There are no videos to export.');
  return { name: 'filekit-video.zip', blob: zip.finish(), failures, exportedIndexes, notice: notices.join(' ') || undefined };
}

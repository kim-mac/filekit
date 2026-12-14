import { type Quality, VideoSample, VideoSampleSource } from 'mediabunny';
import { buildCombineGraph, clipTime, drawLabels, loadLabelFont, type CombineGraph } from '../../video/combine';
import { cropVideo, replayVideo, trimVideo, type VideoState } from '../../video/model';
import type { CombineRequest, VideoProgress } from '../../video/types';
import { videoAudio, videoAudioEncoder } from './audio';
import { videoImageReader, videoInputs } from './frames';
import { isEncoderFailure, supportedControls } from './rate-control';
import { muxVideo } from './mux';

function* times(plan: CombineGraph, tile: CombineGraph['tiles'][number]) {
  for (let i = 0; i / plan.fps < plan.duration - 1e-7; i++) {
    yield clipTime(tile, i / plan.fps);
    if (i / plan.fps >= tile.length) return;
  }
}

function audioState(states: VideoState[], plan: CombineGraph): VideoState {
  const segments = states.flatMap((state, index) => {
    const { offset, gain } = plan.tiles[index];
    if (!gain) return [];
    const trimmed = trimVideo(state, { action: 'keep', mode: 'exact', ranges: [[offset, offset + plan.duration]] });
    return trimmed.segments.map(segment => ({ ...segment, gain: segment.gain * gain }));
  });
  return { segments, fast: false };
}

export async function combine({ sources, options }: CombineRequest, report: VideoProgress) {
  const clips = await Promise.all(sources.slice(0, 4).map(async source => ({ id: source.id, state: await replayVideo(source) })));
  const plan = buildCombineGraph(clips, options);
  if (!plan || plan.duration <= 0 || plan.tiles.some(tile => tile.length <= 0)) throw new Error('Check the clip start offsets.');
  const { width, height, fps } = plan;
  const cap = Math.max(500_000, Math.round(width * height * fps * .18));
  const state = { segments: clips.flatMap(clip => clip.state.segments), fast: false };
  let failure: unknown;
  if (typeof OffscreenCanvas !== 'undefined') {
    for await (const { quality } of supportedControls('avc', 'high', state, cap, plan, fps)) {
      try {
        return await renderCombined(clips, plan, quality, report);
      } catch (error) {
        if (!isEncoderFailure(error)) throw error;
        failure = error;
      }
    }
  }
  throw new Error('H.264 export is unavailable on this device. Try a desktop browser with H.264 support.', { cause: failure });
}

async function renderCombined(clips: { state: VideoState }[], plan: CombineGraph, quality: Quality, report: VideoProgress) {
  const { width, height, fps, duration } = plan;
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Could not prepare the video surface.');
  if (plan.tiles.some(tile => tile.label)) await loadLabelFont();
  const mux = muxVideo('mp4', duration);
  const video = new VideoSampleSource({ codec: 'avc', quality, onEncoderConfig: config => { config.framerate = fps; },
    keyFrameInterval: 2, latencyMode: 'quality' });
  mux.output.addVideoTrack(video);
  const stream = videoAudio(audioState(clips.map(clip => clip.state), plan), fraction =>
    report({ message: 'Preparing audio', step: 1, totalSteps: 2, fraction }), duration);
  const audio = stream && await videoAudioEncoder('aac', stream).catch(() => undefined);
  if (audio) mux.output.addAudioTrack(audio.source);
  const inputs = videoInputs();
  const readers = plan.tiles.map((tile, i) => {
    const { state } = clips[i];
    const { target, crop, source } = tile;
    const cropped = crop ? cropVideo(state, { preset: 'free', rotation: 0, flipX: false, flipY: false,
      left: 100 * crop.left / source.width, top: 100 * crop.top / source.height,
      width: 100 * (crop.right - crop.left) / source.width, height: 100 * (crop.bottom - crop.top) / source.height }) : state;
    // The plan already applied Fit or Fill. Match the preview's drawImage destination exactly.
    const reader = videoImageReader(cropped, target, inputs.trackFor, () => {}, 'stretch');
    return reader.framesAt(times(plan, tile), target.width)[Symbol.asyncIterator]();
  });
  const last: ImageData[] = [];
  try {
    await mux.output.start();
    for (let index = 0; index / fps < duration - 1e-7; index++) {
      const time = index / fps;
      ctx.fillStyle = plan.color;
      ctx.fillRect(0, 0, width, height);
      for (const [i, reader] of readers.entries()) {
        const frame = await reader.next();
        if (!frame.done) last[i] = frame.value;
        const { x, y } = plan.tiles[i].target;
        ctx.putImageData(last[i], x, y);
      }
      drawLabels(ctx, plan);
      const sample = new VideoSample(canvas, { timestamp: time, duration: Math.min(1 / fps, duration - time) });
      try { await video.add(sample); } finally { sample.close(); }
      await audio?.until(time + .12);
      report({ message: 'Combining videos', step: 2, totalSteps: 2, fraction: Math.min(1, (index + 1) / (duration * fps)) });
    }
    video.close();
    await audio?.until(Infinity);
    audio?.source.close();
    await mux.output.finalize();
    return { name: 'combined.mp4', blob: mux.blob(),
      notice: stream && !audio ? 'AAC encoding is unavailable. Saved the video without audio.' : undefined };
  } catch (error) {
    await mux.output.cancel();
    throw error;
  } finally {
    try {
      await Promise.all([...readers.map(reader => reader.return?.()), audio?.close()]);
    } finally {
      inputs.dispose();
    }
  }
}

import { Quality, VideoSample, VideoSampleSource, canEncodeVideo, type VideoCodec } from 'mediabunny';
import { hasAudio, videoBitrate, videoDimensions, videoDuration, videoFrameRate, type VideoState } from '../../video/model';
import type { VideoSettings } from '../../video/types';
import { videoAudio, videoAudioEncoder } from './audio';
import { framePixels, nativeFrameFits, sourceFrames, videoImageReader, videoInputs, type Dimensions, type FrameMemory } from './frames';
import { openVideo } from './input';
import { codecNames, keptMetadata, muxVideo, outputContainer, type RenderedVideo, type VideoContainer } from './mux';
import { isEncoderFailure, supportedControls } from './rate-control';

type Encoder = { codec: VideoCodec; container: VideoContainer };

function candidates(state: VideoState, settings: VideoSettings): Encoder[] {
  const original = state.segments[0].info;
  const container = outputContainer(settings, original.format);
  const avc = { codec: 'avc', container: 'mp4' } as const;
  const vp9 = { codec: 'vp9', container: 'webm' } as const;
  const av1 = { codec: 'av1', container: 'webm' } as const;
  const vp8 = { codec: 'vp8', container: 'webm' } as const;
  const hevc = { codec: 'hevc', container: 'mp4' } as const;
  if (original.codec === 'gif' && settings.format !== 'original') {
    return container === 'mp4' ? [avc] : [vp9, av1, vp8];
  }
  const sameCodec = settings.format === 'original' && ([avc, hevc, vp9, av1, vp8] as Encoder[]).find(choice =>
    choice.container === container && choice.codec === original.codec);
  const order = container === 'mp4' ? [avc, vp9, hevc, av1, vp8] :
    settings.format === 'av1' ? [av1, vp9, vp8, avc, hevc] : [vp9, av1, vp8, avc, hevc];
  return sameCodec ? [sameCodec, ...order.filter(choice => choice.codec !== sameCodec.codec)] : order;
}

function* frameTimes(duration: number, fps: number) {
  const count = Math.ceil(duration * fps - 0.000001);
  for (let index = 0; index < count; index++) yield index / fps;
}

async function addRaster(source: VideoSampleSource, pixels: ImageData, timestamp: number, duration: number) {
  const sample = new VideoSample(pixels.data, {
    codedWidth: pixels.width, codedHeight: pixels.height, timestamp, duration, format: 'RGBA',
    colorSpace: { primaries: 'bt709', transfer: 'iec61966-2-1', matrix: 'rgb', fullRange: true },
  });
  try { await source.add(sample); } finally { sample.close(); }
}

async function encode(
  state: VideoState, settings: VideoSettings, encoder: Encoder, size: Dimensions, fps: number, quality: Quality,
  progress: (message: string, fraction: number) => void, memory: FrameMemory,
): Promise<RenderedVideo> {
  const trace = (step: string) => { if (state.segments[0].info.codec === 'gif') globalThis.postMessage({ gif: step, encoder, size, fps }); };
  trace('start');
  const duration = videoDuration(state);
  const inputs = videoInputs();
  const mux = muxVideo(encoder.container, duration);
  const source = new VideoSampleSource({ codec: encoder.codec, quality,
    // Hint the encoder without rounding variable frame timestamps in the muxer.
    onEncoderConfig: config => { config.framerate = fps; },
    keyFrameInterval: 2, latencyMode: 'quality' });
  const stream = videoAudio(state, fraction => progress('Measuring audio loudness', fraction));
  const audio = stream && await videoAudioEncoder(encoder.container === 'mp4' ? 'aac' : 'opus', stream);
  mux.output.addVideoTrack(source);
  if (audio) mux.output.addAudioTrack(audio.source);
  if (state.segments[0].info.codec === 'gif') {
    mux.output.setMetadataTags({ creationTime: null });
  } else {
    const first = await openVideo(state.segments[0].file);
    try {
      mux.output.setMetadataTags(await keptMetadata(first.input, settings.keepMetadata));
    } finally {
      first.input.dispose();
    }
  }
  let last = -1;
  let written = 0;
  async function update(time: number) {
    await audio?.until(time + 0.12);
    const percent = Math.floor(100 * time / duration);
    if (percent > last) progress(`Encoding ${codecNames[encoder.codec] ?? encoder.codec} video`, percent / 100);
    last = percent;
    written++;
  }
  try {
    await mux.output.start();
    if (state.normalizedFps) {
      const reader = videoImageReader(state, size, inputs.trackFor, memory);
      let index = 0;
      for await (const frame of reader.framesAt(frameTimes(duration, fps), size.width)) {
        const time = index++ / fps;
        await addRaster(source, frame, time, Math.min(1 / fps, duration - time));
        await update(time);
      }
    } else {
      for (const segment of state.segments) {
        const gif = segment.info.codec === 'gif';
        const frames = gif ? (await import('./gif')).gifSamples(segment, memory)
          : sourceFrames(segment, await inputs.trackFor(segment));
        let previous = -Infinity;
        for await (const sample of frames) {
          try {
            const start = (segment.info.start ?? 0) + segment.start;
            const time = segment.at + Math.max(0, sample.timestamp - start) / segment.speed;
            if (time <= previous + 0.000001) continue;
            const remaining = (start + segment.end - segment.start - Math.max(start, sample.timestamp)) / segment.speed;
            const available = (sample.timestamp + (sample.duration || 1 / fps) - Math.max(start, sample.timestamp)) / segment.speed;
            const length = Math.min(remaining, available);
            if (length <= 0.000001) continue;
            trace('adding');
            if (nativeFrameFits(sample, segment, size)) {
              memory(sample.visibleRect.width * sample.visibleRect.height * 4);
              sample.setTimestamp(time);
              sample.setDuration(length);
              await source.add(sample);
            } else {
              await addRaster(source, await framePixels(sample, segment, size, memory, gif ? 'stretch' : 'contain'), time, length);
            }
            trace('added');
            previous = time;
            await update(time);
          } finally {
            sample.close();
          }
        }
      }
    }
    if (!written) throw new Error('No video frames were available in the selected range.');
    trace('closing');
    source.close();
    await audio?.until(Infinity);
    audio?.source.close();
    await mux.output.finalize();
    trace('finalized');
    progress('Writing video', 1);
    return { blob: mux.blob(), duration, ...encoder };
  } catch (error) {
    trace(String(error));
    await mux.output.cancel();
    throw error;
  } finally {
    await audio?.close();
    inputs.dispose();
  }
}

export async function encodeVideo(
  state: VideoState, settings: VideoSettings, progress: (message: string, fraction: number) => void, memory: FrameMemory,
): Promise<RenderedVideo> {
  const missing = state.segments.find(segment => !segment.info.decodable);
  if (missing) throw new Error(`This browser cannot decode ${codecNames[missing.info.codec] ?? missing.info.codec}. Try a different browser or use fast trim with the original format.`);
  const size = videoDimensions(state, settings);
  const fps = videoFrameRate(state);
  const choices = candidates(state, settings);
  const requested = choices[0];
  const bitrate = videoBitrate(state, settings);
  let failure: unknown;
  // Mediabunny probes VideoEncoder.isConfigSupported and supplies codec-specific
  // quantizers on every frame. Retry the same codec if configuration or encoding fails.
  for (const candidate of choices) {
    for await (const { quality, control, probe } of supportedControls(candidate.codec, settings.quality, state, bitrate, size, fps)) {
      try {
        let rendered = await encode(state, settings, candidate, size, fps, quality, progress, memory);
        const notes: string[] = [];
        if (candidate.codec !== requested.codec) notes.push(
          `${codecNames[requested.codec]} encoding is unavailable with these settings. Used ${codecNames[candidate.codec]} in ${candidate.container.toUpperCase()}.`);
        if (state.targetMB) {
          const desired = state.targetMB * 1_000_000;
          if (Math.abs(rendered.blob.size / desired - 1) > 0.1) {
            const audioBytes = hasAudio(state) ? 16_000 * rendered.duration : 0;
            const ratio = (desired - audioBytes) / Math.max(1, rendered.blob.size - audioBytes);
            const retryBitrate = Math.max(30_000, Math.min(160_000_000, Math.round(bitrate * Math.max(0.2, Math.min(3, ratio)))));
            const retry = new Quality({ ...control, bitrate: retryBitrate });
            if (Math.abs(retryBitrate / bitrate - 1) > 0.08 && await canEncodeVideo(candidate.codec, { ...probe, quality: retry })) {
              const adjusted = await encode(state, settings, candidate, size, fps, retry,
                (message, fraction) => progress(`Adjusting target size · ${message}`, fraction), memory);
              if (Math.abs(adjusted.blob.size - desired) < Math.abs(rendered.blob.size - desired)) rendered = adjusted;
            }
            if (rendered.blob.size > desired * 1.1) {
              notes.push('The encoder could not stay below the target size. Try a lower resolution or another codec.');
            } else if (rendered.blob.size < desired * 0.9) {
              notes.push('The encoder produced a smaller file than requested. Try another codec to get closer to the target size.');
            }
          }
        }
        if (state.segments.some(segment => segment.info.audio && (segment.speed < 0.5 || segment.speed > 2))) {
          notes.push('Audio is muted in portions below 0.5× or above 2×.');
        }
        return { ...rendered, notice: notes.length ? notes.join(' ') : undefined };
      } catch (error) {
        if (!isEncoderFailure(error)) throw error;
        failure = error;
      }
    }
  }
  if (state.segments[0].info.codec === 'gif') {
    throw new Error('This browser cannot encode this animation at the selected size. Try a lower resolution, another format or a different browser.', { cause: failure });
  }
  throw new Error('This browser has no usable video encoder for these dimensions. Try a smaller resolution, another browser, or Fast trim.', { cause: failure });
}

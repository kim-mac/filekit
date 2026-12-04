import { EncodedAudioPacketSource, EncodedPacketSink, EncodedVideoPacketSource, type EncodedPacket } from 'mediabunny';
import {
  canCopyVideo, defaultVideoSettings, replayVideo, segmentEnd, trimVideo, videoDuration, type TrimOptions, type VideoState,
} from '../../video/model';
import type { VideoProgress, VideoSettings, VideoSource } from '../../video/types';
import { openVideo } from './input';
import { codecNames, keptMetadata, muxVideo, outputContainer, type RenderedVideo } from './mux';

const epsilon = 0.000001;
const packetFlags = { verifyKeyPackets: true } as const;

async function nearestKey(sink: EncodedPacketSink, time: number, trackEnd: number) {
  const before = await sink.getKeyPacket(time + epsilon, packetFlags);
  if (!before) return (await sink.getFirstKeyPacket(packetFlags))?.timestamp ?? trackEnd;
  if (Math.abs(time - before.timestamp) <= epsilon) return before.timestamp;
  const after = await sink.getNextKeyPacket(before, packetFlags);
  const afterTime = after?.timestamp ?? trackEnd;
  return time - before.timestamp <= afterTime - time ? before.timestamp : afterTime;
}

export async function snapTrim(source: VideoSource, options: TrimOptions, progress: VideoProgress): Promise<TrimOptions> {
  const state = await replayVideo(source);
  if (!canCopyVideo(state, defaultVideoSettings)) return options;
  const { input, track } = await openVideo(source.file);
  try {
    const sink = new EncodedPacketSink(track);
    const first = source.info.start ?? 0;
    const end = first + source.info.duration;
    async function snap(time: number) {
      const segment = state.segments.find(segment => time > segment.at + epsilon && time < segmentEnd(segment) - epsilon);
      if (!segment) return time;
      const point = await nearestKey(sink, first + segment.start + time - segment.at, end);
      return segment.at + Math.max(0, Math.min(point - first, segment.end) - segment.start);
    }
    const ranges: (readonly [number, number])[] = [];
    let snapped = false;
    for (const [index, [start, end]] of options.ranges.entries()) {
      progress({ message: 'Finding nearby keyframes', step: 1, totalSteps: 1, fraction: index / options.ranges.length });
      const a = await snap(start);
      const b = await snap(end);
      if (b > a) ranges.push([a, b]);
      snapped ||= Math.abs(a - start) > epsilon || Math.abs(b - end) > epsilon;
    }
    const aligned = { ...options, ranges, snapped };
    try {
      trimVideo(state, aligned);
    } catch {
      // Keep the requested selection usable when both bounds land on one keyframe.
      return { ...options, requiresExact: true };
    }
    progress({ message: 'Finding nearby keyframes', step: 1, totalSteps: 1, fraction: 1 });
    return aligned;
  } finally {
    input.dispose();
  }
}

async function* audioPackets(sink: EncodedPacketSink, start: number, end: number, at: number) {
  const near = await sink.getPacket(start + epsilon) ?? await sink.getFirstPacket();
  if (!near) return;
  for await (const packet of sink.packets(near)) {
    if (packet.timestamp >= end - epsilon) break;
    if (packet.timestamp + epsilon < start) continue;
    yield packet.clone({
      timestamp: at + Math.max(0, packet.timestamp - start),
      duration: Math.min(packet.duration, end - packet.timestamp),
    });
  }
}

export async function remuxVideo(state: VideoState, settings: VideoSettings, progress: (fraction: number) => void): Promise<RenderedVideo | undefined> {
  if (!canCopyVideo(state, settings)) return;
  const first = state.segments[0];
  const { input, track } = await openVideo(first.file);
  try {
    const container = outputContainer(settings, first.info.format);
    const [codec, audio, rotation, flip, videoConfig] = await Promise.all([
      track.getCodec(), input.getPrimaryAudioTrack(), track.getRotation(), track.getFlip(), track.getDecoderConfig(),
    ]);
    const audioCodec = await audio?.getCodec();
    const audioConfig = await audio?.getDecoderConfig();
    const mux = muxVideo(container, videoDuration(state));
    const supported = mux.format.getSupportedCodecs();
    const requestedVideo = settings.format === 'mp4' ? 'avc' : settings.format === 'webm' ? 'vp9' : undefined;
    const requestedAudio = settings.format === 'mp4' ? 'aac' : settings.format === 'webm' ? 'opus' : undefined;
    // A container-only copy may keep the input codec, including an unsupported
    // decoder. Explicit format choices promise the codecs shown in the UI.
    if (!codec || !videoConfig || !supported.includes(codec) || requestedVideo && requestedVideo !== codec ||
      audio && (!audioCodec || !audioConfig || !supported.includes(audioCodec) || requestedAudio && requestedAudio !== audioCodec) ||
      (rotation !== 0 || flip) && !mux.format.supportsVideoTransformationMetadata) return;

    const sink = new EncodedPacketSink(track);
    const beginning = first.info.start ?? 0;
    const trackEnd = beginning + first.info.duration;
    const ranges: { start: number; end: number; first: EncodedPacket; stop?: EncodedPacket }[] = [];
    let adjusted = Boolean(state.snapped);
    for (const segment of state.segments) {
      const start = await nearestKey(sink, beginning + segment.start, trackEnd);
      const end = segment.end >= first.info.duration - epsilon ? trackEnd : await nearestKey(sink, beginning + segment.end, trackEnd);
      adjusted ||= Math.abs(start - beginning - segment.start) > epsilon || Math.abs(end - beginning - segment.end) > epsilon;
      if (end <= start) continue;
      const firstPacket = await sink.getKeyPacket(start + epsilon, packetFlags);
      const stop = end < trackEnd - epsilon ? await sink.getKeyPacket(end + epsilon, packetFlags) : null;
      if (!firstPacket || Math.abs(firstPacket.timestamp - start) > epsilon) return;
      ranges.push({ start, end, first: firstPacket, stop: stop ?? undefined });
    }
    if (!ranges.length) return;
    const duration = ranges.reduce((sum, range) => sum + range.end - range.start, 0);
    const video = new EncodedVideoPacketSource(codec);
    const audioSource = audioCodec && audio ? new EncodedAudioPacketSource(audioCodec) : undefined;
    const audioSink = audio && new EncodedPacketSink(audio);
    mux.output.addVideoTrack(video, { rotation, flip });
    if (audioSource) mux.output.addAudioTrack(audioSource);
    mux.output.setMetadataTags(await keptMetadata(input, settings.keepMetadata));
    let at = 0;
    let reported = -1;
    try {
      await mux.output.start();
      for (const range of ranges) {
        const { start, end } = range;
        const audioIterator = audioSink && audioPackets(audioSink, start, end, at);
        let nextAudio = await audioIterator?.next();
        try {
          for await (const packet of sink.packets(range.first, range.stop)) {
            if (packet.timestamp >= end || packet.timestamp + epsilon < start) continue;
            const timestamp = at + Math.max(0, packet.timestamp - start);
            await video.add(packet.clone({ timestamp, duration: Math.min(packet.duration, end - packet.timestamp) }),
              { decoderConfig: videoConfig });
            while (nextAudio && !nextAudio.done && nextAudio.value.timestamp <= timestamp + 0.12) {
              await audioSource?.add(nextAudio.value, audioConfig ? { decoderConfig: audioConfig } : undefined);
              nextAudio = await audioIterator?.next();
            }
            const percent = Math.floor(100 * timestamp / duration);
            if (percent > reported) {
              progress(percent / 100);
              reported = percent;
            }
          }
          while (nextAudio && !nextAudio.done) {
            await audioSource?.add(nextAudio.value, audioConfig ? { decoderConfig: audioConfig } : undefined);
            nextAudio = await audioIterator?.next();
          }
        } finally {
          await audioIterator?.return();
        }
        at += end - start;
      }
      await mux.output.finalize();
      progress(1);
      return { blob: mux.blob(), duration, container, codec, notice: adjusted ?
        `Fast trim moved cuts to nearby keyframes. Copied ${codecNames[codec] ?? codec} packets without re-encoding.` :
        `Copied ${codecNames[codec] ?? codec} packets without re-encoding.` };
    } catch (error) {
      await mux.output.cancel();
      throw error;
    }
  } finally {
    input.dispose();
  }
}

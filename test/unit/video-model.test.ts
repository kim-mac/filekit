import { rateControls } from '../../lib/workers/video/rate-control';
import { describe, expect, it } from 'vitest';
import type { EditCommand } from '../../lib/core/contracts';
import { createVideoState, cropVideo, mergeVideo, replayVideo, speedVideo, trimVideo, videoBitrate, videoDimensions, videoDuration, videoEstimate } from '../../lib/video/model';
import type { VideoExportSettings, VideoInfo, VideoSource } from '../../lib/video/types';

const settings: VideoExportSettings = { format: 'original', resolution: 0, quality: 'balanced', keepMetadata: false };
const info: VideoInfo = {
  container: 'MP4', format: 'mp4', codec: 'avc', width: 1920, height: 1080, fps: 30, bitrate: 5_000_000,
  duration: 12, rotation: 0, size: 7_700_000, metadata: {}, gps: false, decodable: true,
  audio: { codec: 'aac', channels: 2, sampleRate: 48000 },
};

function source(name: string, commands: readonly EditCommand[] = [], changes: Partial<VideoInfo> = {}): VideoSource {
  return { file: new File([], name), info: { ...info, ...changes }, commands };
}

describe('non-destructive video edits', () => {
  it('removes multiple cuts and addresses later edits on the resulting timeline', () => {
    const initial = createVideoState(source('one.mp4'));
    const removed = trimVideo(initial, { ranges: [[2, 4], [3, 5], [8, 10]], action: 'remove', mode: 'fast' });
    expect(removed.segments.map(({ start, end, at }) => [start, end, at])).toEqual([[0, 2, 0], [5, 8, 2], [10, 12, 5]]);
    expect(videoDuration(removed)).toBe(7);
    expect(removed.fast).toBe(true);
    const kept = trimVideo(removed, { ranges: [[1, 4]], action: 'keep', mode: 'exact' });
    expect(kept.segments.map(({ start, end, at }) => [start, end, at])).toEqual([[1, 2, 0], [5, 7, 1]]);
    expect(kept.fast).toBe(false);
    expect(videoDuration(initial)).toBe(12);
  });

  it('composes rotated crop dimensions and scales without enlarging video', () => {
    const state = createVideoState(source('portrait.mov', [], { width: 1080, height: 1920, rotation: 90 }));
    const cropped = cropVideo(state, { preset: '1:1', left: 0, top: 0, width: 100, height: 100, rotation: 90, flipX: true, flipY: false });
    expect(videoDimensions(cropped, settings)).toEqual({ width: 1080, height: 1080 });
    expect(videoDimensions(cropped, { ...settings, resolution: 720 })).toEqual({ width: 720, height: 720 });
    expect(videoDimensions(cropped, { ...settings, resolution: 2160 })).toEqual({ width: 1080, height: 1080 });
  });

  it('keeps clip order and computes duration across speed, crossfade, and trim', () => {
    const first = speedVideo(createVideoState(source('first.mp4')), { rate: 2, keepPitch: true });
    const second = createVideoState(source('second.webm', [], { duration: 5, width: 720, height: 1280, fps: 24 }));
    const merged = mergeVideo([first, second], 1);
    expect(merged.segments.map(segment => [segment.file.name, segment.at])).toEqual([['first.mp4', 0], ['second.webm', 5]]);
    expect(videoDuration(merged)).toBe(10);
    expect(videoDuration(trimVideo(merged, { ranges: [[5.5, 9]], action: 'keep', mode: 'exact' }))).toBe(3.5);
  });

  it('holds the merge dimensions and frame rate when a trim removes the first clip', () => {
    const landscape = createVideoState(source('landscape.mp4'));
    const portrait = createVideoState(source('portrait.webm', [], { width: 720, height: 1280, fps: 24 }));
    const merged = mergeVideo([landscape, portrait], 0);
    const trimmed = trimVideo(merged, { ranges: [[13, 16]], action: 'keep', mode: 'exact' });
    expect(trimmed.segments.map(segment => segment.file.name)).toEqual(['portrait.webm']);
    expect(videoDimensions(trimmed, settings)).toEqual({ width: 1920, height: 1080 });
    expect(videoBitrate(trimmed, settings)).toBe(videoBitrate(merged, settings));
  });

  it('applies one crop to the common frame around clips of different proportions', () => {
    const landscape = createVideoState(source('landscape.mp4'));
    const portrait = createVideoState(source('portrait.webm', [], { width: 720, height: 1280 }));
    const merged = mergeVideo([landscape, portrait], 0);
    const cropped = cropVideo(merged, { preset: '1:1', left: 0, top: 0, width: 100, height: 100, rotation: 0, flipX: false, flipY: false });
    expect(cropped.segments.map(({ width, height, transforms }) => [width, height, transforms.at(-1)?.left])).toEqual([
      [1080, 1080, 420], [1080, 1080, 420],
    ]);
  });

  it('places replacement sound on the already edited timeline and adjusts its offset through later edits', async () => {
    const replacement = new File([], 'voice.wav');
    const edited = await replayVideo(source('video.mp4', [
      { toolId: 'speed', options: { rate: 2, keepPitch: true } },
      { toolId: 'audio', options: { mute: false, gain: 100, normalize: false, replacement, extract: 'off' } },
      { toolId: 'trim', options: { ranges: [[2, 4]], action: 'keep', mode: 'exact' } },
    ]));
    expect(edited.segments[0].replacementOffset).toBe(2);
    expect(edited.segments[0].replacementRate).toBe(1);
    const slowed = speedVideo(edited, { rate: 0.5, keepPitch: true });
    expect(slowed.segments[0].replacementRate).toBe(0.5);
    expect(videoDuration(slowed)).toBe(4);
  });

  it('allocates space for audio and container overhead in a size target', () => {
    const state = { ...createVideoState(source('one.mp4')), targetMB: 5 };
    expect(videoBitrate(state, settings)).toBeLessThan(5_000_000 * 8 / 12 - 128_000);
    expect(videoEstimate(state, settings)).toBeCloseTo(5_000_000, -4);
  });
});

describe('video rate control', () => {
  const state = createVideoState(source('screen.webm', [], { bitrate: 400_000 }));
  it.each([
    ['avc', 30, 23, 18], ['vp9', 156, 116, 84], ['av1', 148, 108, 80], ['hevc', 32, 25, 20],
  ] as const)('maps %s presets to per-frame quantizers', (codec, small, balanced, high) => {
    expect((['small', 'balanced', 'high'] as const).map(preset =>
      rateControls(codec, preset, state, 6_000_000)[0])).toEqual([small, balanced, high].map(quantizer => ({ quantizer })));
  });

  it('falls back in order and caps the requested rate for busy input', () => {
    const fallback = [{ bitrate: 1_000_000, bitrateMode: 'variable' }, { bitrate: 1_000_000, bitrateMode: 'constant' }];
    expect(rateControls('avc', 'balanced', state, 6_000_000)).toEqual([{ quantizer: 23 }, ...fallback]);
    expect(rateControls('vp8', 'balanced', state, 6_000_000)).toEqual(fallback);
    const busy = createVideoState(source('busy.mp4'));
    expect(rateControls('avc', 'balanced', busy, 6_000_000)[1].bitrate).toBe(6_000_000);
  });

  it('uses the audio-adjusted bitrate without a quantizer for explicit targets', () => {
    const target = { ...state, targetMB: 3 };
    const bitrate = videoBitrate(target, settings);
    expect(bitrate).toBeGreaterThan(1_800_000);
    expect(bitrate).toBeLessThan(2_000_000 - 128_000);
    expect(rateControls('avc', 'balanced', target, bitrate)).toEqual([
      { bitrate, bitrateMode: 'constant' }, { bitrate, bitrateMode: 'variable' },
    ]);
  });
});

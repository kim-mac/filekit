import { describe, expect, it } from 'vitest';
import { buildCombineGraph, clipTime, combineDefaults } from '../../lib/video/combine';
import { createVideoState } from '../../lib/video/model';

function clip(id: string, width: number, height: number, duration = 6, fps = 30) {
  return { id, state: createVideoState({ file: new File([], id), commands: [], info: {
    width, height, duration, fps, container: 'MP4', format: 'mp4', codec: 'avc', bitrate: 1000000,
    rotation: 0, size: 1, metadata: {}, gps: false, decodable: true,
    audio: { codec: 'aac', channels: 2, sampleRate: 48000 },
  } }) };
}

const clips = [clip('a', 320, 180), clip('b', 120, 200, 2), clip('c', 320, 180), clip('d', 120, 200)];

describe('video comparison plan', () => {
  for (const count of [2, 3, 4]) for (const layout of ['side', 'stack', 'grid'] as const) {
    for (const size of ['same', 'match'] as const) {
      it(`${count} clips in ${layout} with ${size} sizing`, () => {
        const plan = buildCombineGraph(clips.slice(0, count), { ...combineDefaults, layout, size })!;
        expect(plan.layout).toBe(count === 2 && layout === 'grid' ? 'side' : layout);
        expect(plan.tiles).toHaveLength(count);
        const same = size === 'same';
        const boxes = plan.tiles.map(tile => tile.box);
        if (plan.layout === 'grid') {
          expect([plan.width, plan.height]).toEqual(same ? [248, 368] : [648, 408]);
          expect(boxes[2]).toEqual(same ? { x: 0, y: 188, width: 120, height: 180 } :
            { x: 0, y: 218, width: 320, height: 180 });
        } else if (plan.layout === 'side') {
          expect(boxes[1]).toEqual({ x: same ? 128 : 364, y: 0, width: 120, height: same ? 180 : 200 });
        } else if (same) {
          expect(boxes[1]).toEqual({ x: 0, y: 188, width: 120, height: 180 });
        } else {
          expect(boxes[1].y).toBeGreaterThan(boxes[0].height);
          expect(boxes.every(box => box.width === plan.width)).toBe(true);
        }
        for (const box of boxes) {
          expect(box.x + box.width).toBeLessThanOrEqual(plan.width);
          expect(box.y + box.height).toBeLessThanOrEqual(plan.height);
        }
        expect(Math.max(plan.width, plan.height)).toBeLessThanOrEqual(1080);
      });
    }
  }

  it('maps offset times, caps frame rate, and holds the last frame only for Longest', () => {
    const input = [clip('a', 1920, 1080, 6, 90), clips[1]];
    const options = { ...combineDefaults, offsets: { a: .5, b: .2 }, labels: true, captions: { a: 'Before' } };
    const short = buildCombineGraph(input, options)!;
    expect(short).toMatchObject({ duration: 1.8, fps: 60, width: 1080 });
    expect(short.tiles[0]).toMatchObject({ label: 'Before', freeze: 0 });
    expect(clipTime(short.tiles[0], 1)).toBe(1.5);
    const long = buildCombineGraph(input, { ...options, length: 'longest' })!;
    expect(long.duration).toBe(5.5);
    expect(long.tiles[1].freeze).toBeCloseTo(3.7);
    expect(clipTime(long.tiles[1], 4)).toBeCloseTo(2, 5);
  });

  it('preserves file order, limits the count and maps each soundtrack', () => {
    expect(buildCombineGraph([clips[0]], combineDefaults)).toBeUndefined();
    for (const audio of ['none', 'mix', 'a', 'b', 'c', 'd']) {
      const plan = buildCombineGraph([...clips, clip('e', 400, 400)], { ...combineDefaults, audio })!;
      expect(plan.tiles.map(tile => tile.gain)).toEqual(clips.map(({ id }) => audio === 'mix' ? .25 : Number(audio === id)));
    }
  });

  it('centers Fit and Fill within identical tiles', () => {
    const options = { ...combineDefaults, size: 'same' as const };
    expect(buildCombineGraph(clips, options)!.tiles[0].crop).toEqual({ left: 100, right: 220, top: 0, bottom: 180 });
    expect(buildCombineGraph(clips, { ...options, fit: 'fit' })!.tiles[0].target)
      .toEqual({ x: 0, y: 56, width: 120, height: 68 });
  });
});

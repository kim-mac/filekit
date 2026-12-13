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
            { x: 0, y: 208, width: 320, height: 200 });
          if (!same) expect(plan.tiles[2].target).toEqual({ x: 0, y: 218, width: 320, height: 180 });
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

  for (const layout of ['side', 'stack', 'grid'] as const) for (const size of ['match', 'same'] as const) {
    it(`covers the even output in ${layout} / ${size} with odd and even sources`, () => {
      const sources = [clip('a', 1279, 719), clip('b', 1920, 1080), clip('c', 720, 1280), clip('d', 321, 181)];
      for (const input of [sources.slice(1, 3), sources.slice(0, 3), sources, [sources[3], ...clips.slice(0, 3)]]) {
        for (const gap of [0, 7]) {
          const plan = buildCombineGraph(input, { ...combineDefaults, layout, size, gap })!;
          const { width, height, tiles } = plan;
          expect([width % 2, height % 2]).toEqual([0, 0]);
          const columns = plan.layout === 'grid' ? 2 : plan.layout === 'side' ? tiles.length : 1;
          const rows = Math.ceil(tiles.length / columns);
          tiles.forEach(({ box, target }, i) => {
            const col = i % columns, row = Math.floor(i / columns);
            if (!col) expect(box.x).toBe(0);
            if (!row) expect(box.y).toBe(0);
            if (col === columns - 1) expect(box.x + box.width).toBe(width);
            if (row === rows - 1) expect(box.y + box.height).toBe(height);
            if (col) {
              const left = tiles[i - 1].box;
              expect(box.x - left.x - left.width).toBeGreaterThanOrEqual(0);
              expect(box.x - left.x - left.width).toBeLessThanOrEqual(gap);
              expect([box.y, box.height]).toEqual([left.y, left.height]);
            }
            if (row) {
              const above = tiles[i - columns].box;
              expect(box.y - above.y - above.height).toBeGreaterThanOrEqual(0);
              expect(box.y - above.y - above.height).toBeLessThanOrEqual(gap);
              expect([box.x, box.width]).toEqual([above.x, above.width]);
            }
            if (plan.layout !== 'grid' || size === 'same') expect(target).toEqual(box);
          });
        }
      }
    });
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

  it('does not introduce Fit padding when only the output height needs rounding', () => {
    const input = [clip('a', 321, 181), clip('b', 321, 181)];
    const plan = buildCombineGraph(input, { ...combineDefaults, size: 'same', fit: 'fit', gap: 0 })!;
    expect(plan.height).toBe(182);
    for (const tile of plan.tiles) expect(tile.target).toEqual(tile.box);
  });

  it('centers Fit and Fill within identical tiles', () => {
    const options = { ...combineDefaults, size: 'same' as const };
    expect(buildCombineGraph(clips, options)!.tiles[0].crop).toEqual({ left: 100, right: 220, top: 0, bottom: 180 });
    expect(buildCombineGraph(clips, { ...options, fit: 'fit' })!.tiles[0].target)
      .toEqual({ x: 0, y: 56, width: 120, height: 68 });
  });
});

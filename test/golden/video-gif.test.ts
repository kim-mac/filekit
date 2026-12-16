import { beforeAll, expect, it } from 'vitest';
import { gifFrames, gifTimeline } from '../../lib/workers/video/gif';
import { initializeWasm } from './wasm';

beforeAll(initializeWasm, 30_000);

// One-pixel GIF patches with a transparent palette entry and a single LZW literal.
function patch(x: number, disposal: number, color: number, delay: number) {
  return [33, 249, 4, disposal * 4 + 1, delay, 0, 0, 0, 44, x, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 68 + color * 8, 1, 0];
}

function animation() {
  return Uint8Array.of(...Buffer.from('GIF89a'), 3, 0, 1, 0, 129, 0, 0,
    0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255,
    ...patch(0, 1, 1, 0), ...patch(0, 3, 2, 1), ...patch(1, 2, 3, 2), ...patch(2, 1, 1, 25), 59);
}

it('restores the previous patch, clears only the disposed rectangle and flattens transparency to white', async () => {
  const frames = [];
  for await (const frame of gifFrames(new File([animation()], 'test.gif'), () => {})) frames.push(frame);
  expect(frames.map(f => [f.timestamp, f.duration])).toEqual([[0, .1], [.1, .1], [.2, .02], [.22, .25]]);
  const red = [255, 0, 0, 255], green = [0, 255, 0, 255], blue = [0, 0, 255, 255], white = [255, 255, 255, 255];
  expect(frames.map(f => [...f.image.data])).toEqual([
    [red, white, white], [green, white, white], [red, blue, white], [red, white, red],
  ].map(row => row.flat()));
});

it('rejects excessive cumulative pixels and incomplete frames before decoding', () => {
  const bytes = animation();
  bytes.set([160, 15, 160, 15], 6); // Four 4000 × 4000 frames.
  expect(() => gifTimeline(bytes)).toThrow(/48 million/);
  expect(() => gifTimeline(animation().slice(0, -3))).toThrow(/incomplete/);
});

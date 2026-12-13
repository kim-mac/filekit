import { beforeAll, expect, it } from 'vitest';
import { unzipSync } from 'fflate';
import sharp from 'sharp';
import { combineLayout, contain, defaults, fillBounds, labelLayout, positions } from '../../lib/tools/image/composition';
import { roundCorners } from '../../lib/workers/image/pixels';
import { faviconPack } from '../../lib/workers/image/composition';
import { initializeWasm } from '../golden/wasm';

beforeAll(initializeWasm);

it('uses the smallest common box in each layout and centers Fill and Fit', () => {
  const sizes = [{ width: 600, height: 300 }, { width: 400, height: 500 }];
  for (const layout of ['side', 'stack', 'grid'] as const) {
    const plan = combineLayout(sizes, { ...defaults, size: 'same', layout });
    for (const tile of plan.items) expect(tile).toMatchObject({ width: 400, height: 300 });
    expect(fillBounds(sizes[0], plan.items[0])).toEqual({ left: 100, right: 500, top: 0, bottom: 300 });
    expect(contain(sizes[1], 400, 300)).toEqual({ width: 240, height: 300, x: 80, y: 0 });
  }
});

it('keeps capped comparison tiles identical and flush at zero gap', () => {
  const plan = combineLayout(Array(3).fill({ width: 8000, height: 6000 }), { ...defaults, size: 'same', gap: 0 });
  expect(plan.capped).toBe(true);
  expect(plan.width).toBeLessThanOrEqual(16384);
  plan.items.forEach((tile, index) => {
    expect(tile.width).toBe(plan.width / 3);
    expect(tile.x).toBe(index * tile.width);
  });
});

it.each(positions)('anchors and scales a label at %s', position => {
  const label = (scale: number) => labelLayout({ x: 10, y: 20, width: 200 * scale, height: 100 * scale },
    { x: 0, y: 0, width: 4, height: 1 }, position, false);
  const { x, y, size } = label(1);
  expect(size).toBeCloseTo(6.5);
  expect(label(2).size).toBeCloseTo(size * 2);
  expect(x).toBeCloseTo(position.endsWith('left') ? 14 : position.endsWith('right') ? 180 : 97);
  expect(y).toBeCloseTo(position.startsWith('Top') ? 24 : 109.5);
});

it('matches edges and centers contained images inside grid cells', () => {
  const sizes = [{ width: 60, height: 30 }, { width: 30, height: 60 }, { width: 30, height: 30 }];
  expect(combineLayout(sizes, defaults)).toMatchObject({ width: 226, height: 60,
    items: [{ width: 120, x: 0 }, { x: 128 }, { x: 166 }] });
  expect(combineLayout(sizes, { ...defaults, layout: 'stack' })).toMatchObject({ width: 60, height: 226,
    items: [{ y: 0 }, { y: 38, height: 120 }, { y: 166 }] });
  expect(combineLayout(sizes, { ...defaults, layout: 'grid' })).toMatchObject({ width: 128, height: 128,
    items: [{ y: 15 }, { x: 83 }, { x: 0, y: 68, width: 60 }] });
});

it('scales proportionally at the edge and area limits', () => {
  const side = (width: number, height: number) => combineLayout([{ width, height }, { width, height }], { ...defaults, gap: 0 });
  expect(side(16384, 200)).toMatchObject({ width: 16384, height: 100, capped: true });
  expect(side(6000, 12000)).toMatchObject({ width: 10000, height: 10000, capped: true });
});

it('masks all corners and keeps the center opaque', () => {
  const frame = new ImageData(20, 20);
  frame.data.fill(255);
  roundCorners(frame, 50);
  for (const i of [0, 19, 380, 399]) expect(frame.data[i * 4 + 3]).toBe(0);
  expect(frame.data[210 * 4 + 3]).toBe(255);
});

it('packs all files and indexes three PNG images in ICO', async () => {
  const frame = new ImageData(80, 40);
  frame.data.fill(255);
  const zip = unzipSync(new Uint8Array(await (await faviconPack(frame, defaults, () => {})).arrayBuffer()));
  expect(Object.keys(zip).sort()).toEqual(['README.txt', 'android-chrome-192x192.png', 'android-chrome-512x512.png',
    'apple-touch-icon.png', 'favicon-16x16.png', 'favicon-32x32.png', 'favicon.ico', 'site.webmanifest']);
  const ico = Buffer.from(zip['favicon.ico']);
  expect([...ico.subarray(0, 6)]).toEqual([0, 0, 1, 0, 3, 0]);
  let offset = 54;
  for (const [i, size] of [16, 32, 48].entries()) {
    const entry = 6 + i * 16;
    expect([...ico.subarray(entry, entry + 8)]).toEqual([size, size, 0, 0, 1, 0, 32, 0]);
    expect(ico.readUInt32LE(entry + 12)).toBe(offset);
    const end = offset + ico.readUInt32LE(entry + 8);
    const icon = sharp(ico.subarray(offset, end));
    expect(await icon.metadata()).toMatchObject({ format: 'png', width: size, height: size });
    expect((await icon.raw().toBuffer())[3]).toBe(0);
    offset = end;
  }
  expect(offset).toBe(ico.length);
});

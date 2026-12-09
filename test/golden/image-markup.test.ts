import { beforeAll, expect, it } from 'vitest';
import type { MarkupItem } from '../../lib/tools/image/markup-options';
import { decodeImage, encodeImage } from '../../lib/workers/image/codecs';
import { composeMarkup } from '../../lib/workers/image/compose-markup';
import { exportImage, renderDraft, renderPreview } from '../../lib/workers/image/pipeline';
import { defaultConvertOptions } from '../../lib/tools/image/formats';
import { initializeWasm } from './wasm';

beforeAll(initializeWasm, 30_000);

const silent = () => {};
const item = (kind: MarkupItem['kind'], changes: Partial<MarkupItem> = {}): MarkupItem => ({
  id: kind, kind, box: { x: 8, y: 8, width: 16, height: 16 },
  points: [{ x: 0, y: .5 }, { x: 1, y: .5 }],
  source: { x: 16, y: 16 }, color: '#ff0000', thickness: 4, opacity: 100, radius: 0,
  headSize: 8, zoom: 2, hidden: false, ...changes,
});

function solid(width: number, height: number, color: number[]) {
  const frame = new ImageData(width, height);
  for (let i = 0; i < frame.data.length; i += 4) frame.data.set(color, i);
  return frame;
}

function pixel(frame: ImageData, x: number, y: number) {
  const i = (y * frame.width + x) * 4;
  return [...frame.data.subarray(i, i + 4)];
}

it('replays a rounded outline against the full-resolution PNG and keeps its interior unchanged', async () => {
  const originalColor = [40, 80, 120, 255];
  const original = new File([await encodeImage(solid(1600, 1100, originalColor), defaultConvertOptions)], 'screenshot.png');
  const options = { items: [item('box', { box: { x: 500.25, y: 300, width: 400, height: 300 }, radius: 24 })] };
  const request = { id: 'markup-golden', original, commands: [{ toolId: 'markup', options }] };
  const preview = await renderPreview({ ...request, maxEdge: 300 }, silent);
  expect(preview.info).toMatchObject({ width: 1600, height: 1100 });
  const { frame } = await decodeImage((await exportImage(request, silent)).blob);
  expect(frame).toMatchObject({ width: 1600, height: 1100 });
  expect(pixel(frame, 500, 450)).toEqual([255, 0, 0, 255]);
  expect(pixel(frame, 498, 450)).toEqual([201, 20, 30, 255]);
  expect(pixel(frame, 500, 300)).toEqual(originalColor);
  expect(pixel(frame, 700, 450)).toEqual(originalColor);
});

it('multiplies highlight ink once per stroke and preserves black letters', async () => {
  const frame = solid(32, 32, [230, 210, 200, 255]);
  frame.data.set([0, 0, 0, 255], (15 * 32 + 12) * 4);
  await composeMarkup(frame, frame, [item('highlight', {
    color: '#ffff00', opacity: 50,
    points: [{ x: 0, y: .5 }, { x: 1, y: .5 }, { x: 0, y: .5 }],
  })]);
  expect(pixel(frame, 12, 15)).toEqual([0, 0, 0, 255]);
  expect(pixel(frame, 13, 15)).toEqual([230, 210, 100, 255]);
  expect(pixel(frame, 13, 10)).toEqual([230, 210, 200, 255]);
});

it('samples a pristine lens source even as the destination overlaps it', async () => {
  const frame = solid(32, 32, [0, 0, 0, 255]);
  for (let y = 0; y < frame.height; y++) {
    for (let x = 0; x < frame.width; x++) frame.data[(y * frame.width + x) * 4] = x * 8;
  }
  await composeMarkup(frame, frame, [item('magnify', { thickness: 2, source: { x: 14.5, y: 16 } })]);
  expect(pixel(frame, 16, 15)).toEqual([114, 0, 0, 255]);
  expect(pixel(frame, 20, 15)).toEqual([130, 0, 0, 255]);
  expect(pixel(frame, 8, 8)).toEqual([64, 0, 0, 255]);
  expect(pixel(frame, 23, 15)).toEqual([255, 0, 0, 255]);
});

it('draws an ellipse, arrowhead, numbered badge and smoothed pen strokes', () => {
  const background = [48, 64, 80, 255];
  const frame = solid(48, 56, background);
  composeMarkup(frame, frame, [
    item('circle', { color: '#008800' }),
    item('arrow', { box: { x: 25, y: 8, width: 16, height: 16 }, color: '#0000ff', thickness: 2 }),
    item('number', { box: { x: 8, y: 35, width: 16, height: 16 }, color: '#112233' }),
    item('pen', {
      box: { x: 32, y: 35, width: 12, height: 12 },
      points: [{ x: 0, y: 0 }, { x: .5, y: 1 }, { x: 1, y: 0 }],
      color: '#ffcc00',
    }),
    item('pen', { id: 'invisible', hidden: true }),
  ]);
  expect(pixel(frame, 8, 15)).toEqual([0, 136, 0, 255]);
  expect(pixel(frame, 15, 15)).toEqual(background);
  expect(pixel(frame, 34, 12)).toEqual([0, 0, 255, 255]);
  expect(pixel(frame, 10, 42)).toEqual([17, 34, 51, 255]);
  expect(pixel(frame, 15, 42)[0]).toBeGreaterThan(150);
  expect(pixel(frame, 32, 35)).toEqual([255, 204, 0, 255]);
  expect(pixel(frame, 38, 45)).toEqual([255, 204, 0, 255]);
});

it('updates a draft above applied markup after crop without changing the cached preview', async () => {
  const background = [48, 64, 80, 255];
  const original = new File([await encodeImage(solid(48, 32, background), defaultConvertOptions)], 'screenshot.png');
  const applied = item('box', { color: '#0000ff' });
  const draft = item('pen', { color: '#00ff00' });
  const request = {
    id: 'markup-draft-golden',
    original,
    commands: [
      { toolId: 'crop', options: { bounds: { left: .25, top: 0, right: 1, bottom: 1 }, orientation: 1 } },
      { toolId: 'markup', options: { items: [applied] } },
    ],
  };
  await renderPreview(request, silent);
  const pending = { ...request, commands: [...request.commands, { toolId: 'markup', options: { items: [draft] } }] };
  const first = await renderDraft(pending);
  expect(first).toMatchObject({ width: 36, height: 32 });
  expect(pixel(first!, 8, 12)).toEqual([0, 0, 255, 255]);
  expect(pixel(first!, 8, 15)).toEqual([0, 255, 0, 255]);
  expect(pixel(first!, 15, 15)).toEqual([0, 255, 0, 255]);
  const cached = await renderDraft(request);
  expect(pixel(cached!, 15, 15)).toEqual(background);
});

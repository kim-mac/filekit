import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { beforeAll, expect, it } from 'vitest';
import { defaultConvertOptions } from '../../lib/tools/image/formats';
import { exportImage, renderPreview } from '../../lib/workers/image/pipeline';
import { resizeRaster } from '../../lib/workers/image/pixels';
import { initializeWasm } from './wasm';

beforeAll(initializeWasm);

it('reduces transparent pixels with premultiplied area weights', () => {
  const frame = new ImageData(new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 0]), 2, 1);
  expect([...resizeRaster(frame, { width: 1, height: 1 }).data]).toEqual([255, 0, 0, 127]);
});

it('replays resize at its position in history and takes format from the export request', async () => {
  const original = new File([new Uint8Array(await readFile(new URL('../fixtures/transparent.png', import.meta.url)))], 'transparent.png');
  const resize = { toolId: 'resize', options: { width: 30, height: 20 } };
  const crop = { toolId: 'crop', options: { orientation: 1, bounds: { left: 0, top: 0, right: 0.5, bottom: 1 } } };
  const request = { id: 'resize', original, commands: [resize, crop] };
  expect((await renderPreview(request, () => {})).info).toMatchObject({ width: 15, height: 20 });
  const { name, blob } = await exportImage({ ...request, output: { ...defaultConvertOptions, format: 'jpeg', quality: 71 } }, () => {});
  expect(name).toBe('transparent.jpg');
  expect(await sharp(Buffer.from(await blob.arrayBuffer())).metadata()).toMatchObject({ format: 'jpeg', width: 15, height: 20 });
  const reversed = { ...request, commands: [crop, resize] };
  expect((await renderPreview(reversed, () => {})).info).toMatchObject({ width: 30, height: 20 });
  const result = await exportImage(reversed, () => {});
  expect(await sharp(Buffer.from(await result.blob.arrayBuffer())).metadata()).toMatchObject({ format: 'png', width: 30, height: 20, hasAlpha: true });
});

it('preserves the mobile background export cap in either resize order', async () => {
  const original = new File([new Uint8Array(await readFile(new URL('../fixtures/transparent.png', import.meta.url)))], 'portrait.png');
  const resize = { toolId: 'resize', options: { width: 1920, height: 960 } };
  const background = { toolId: 'remove-background', options: { mode: 'solid', color: '#111111', mask: {
    id: 'mobile', width: 2, height: 1, alpha: new Blob([new Uint8Array([0, 255])]),
    tier: 'Lite', provider: 'wasm', outputMaxEdge: 1280,
  } } };
  for (const commands of [[background, resize], [resize, background]]) {
    const request = { id: commands[0].toolId, original, commands };
    expect((await renderPreview(request, () => {})).info).toMatchObject({ width: 1280, height: 640, exportMaxEdge: 1280 });
    const { blob } = await exportImage(request, () => {});
    expect(await sharp(Buffer.from(await blob.arrayBuffer())).metadata()).toMatchObject({ width: 1280, height: 640 });
  }
});

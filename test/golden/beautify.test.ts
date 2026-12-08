import sharp from 'sharp';
import { beforeAll, expect, it } from 'vitest';
import { defaultBeautify } from '../../lib/tools/image/beautify-options';
import { exportImage, renderPreview } from '../../lib/workers/image/pipeline';
import { initializeWasm } from './wasm';

beforeAll(initializeWasm);

it('exports centered, rounded screenshot pixels with transparent corners at 2×', async () => {
  const screenshot = await sharp({ create: { width: 80, height: 40, channels: 3, background: '#ed5428' } })
    .composite([{ input: { create: { width: 40, height: 40, channels: 3, background: '#286deb' } }, left: 40, top: 0 }])
    .withMetadata({ exif: { IFD0: { Artist: 'FileKit test' } } })
    .jpeg({ quality: 100, chromaSubsampling: '4:4:4' }).toBuffer();
  const original = new File([new Uint8Array(screenshot)], 'screenshot.jpg');
  const commands = [{ toolId: 'beautify', options: {
    ...defaultBeautify, background: 'transparent', padding: 10, radius: 8, shadow: 'none',
  } }];
  const request = { id: 'beautify-golden', original, commands };
  expect((await renderPreview(request, () => {})).info).toMatchObject({ width: 200, height: 120, hasAlpha: true });
  const { blob, name } = await exportImage(request, () => {});
  expect(name).toBe('screenshot.png');
  const { data, info } = await sharp(Buffer.from(await blob.arrayBuffer())).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  expect(info).toMatchObject({ width: 200, height: 120 });
  const pixel = (x: number, y: number) => [...data.subarray((y * info.width + x) * 4, (y * info.width + x) * 4 + 4)];
  expect(pixel(0, 0)[3]).toBe(0);
  expect(pixel(20, 20)[3]).toBe(0);
  expect(pixel(19, 60)[3]).toBe(0);
  expect(pixel(180, 60)[3]).toBe(0);
  expect(pixel(20, 60)[3]).toBe(255);
  expect(pixel(179, 60)[3]).toBe(255);
  expect(pixel(60, 60)[0]).toBeGreaterThan(230);
  expect(pixel(140, 60)[2]).toBeGreaterThan(230);
  expect((await sharp(Buffer.from(await blob.arrayBuffer())).metadata()).exif).toBeUndefined();
});

it('replays a 4K screenshot at 2× without reducing desktop output dimensions', async () => {
  const screenshot = await sharp({
    create: { width: 3840, height: 2160, channels: 3, background: '#3877c5' },
  }).png().toBuffer();
  const original = new File([new Uint8Array(screenshot)], '4k.png');
  const { blob } = await exportImage({ id: 'beautify-4k', original, commands: [
    { toolId: 'beautify', options: defaultBeautify },
  ] }, () => {});
  expect(await sharp(Buffer.from(await blob.arrayBuffer())).metadata()).toMatchObject({ width: 7872, height: 4512 });
}, 30_000);

it('composes after a matte and before a subsequent crop', async () => {
  const screenshot = await sharp({ create: { width: 64, height: 48, channels: 3, background: '#ff6600' } }).png().toBuffer();
  const original = new File([new Uint8Array(screenshot)], 'screenshot.png');
  const { blob } = await exportImage({ id: 'beautify-matte', original, commands: [
    { toolId: 'remove-background', options: { mode: 'transparent', color: '#ffffff', mask: {
      id: 'synthetic-matte', width: 1, height: 1, alpha: new Blob([new Uint8Array([0])]), tier: 'Lite', provider: 'wasm',
    } } },
    { toolId: 'beautify', options: { ...defaultBeautify, background: 'solid', solid: '#224477', padding: 0, shadow: 'none', scale: 1 } },
    { toolId: 'crop', options: { orientation: 1, bounds: { left: 0, top: 0, right: .5, bottom: 1 } } },
  ] }, () => {});
  const image = sharp(Buffer.from(await blob.arrayBuffer()));
  expect(await image.metadata()).toMatchObject({ width: 32, height: 48 });
  expect([...await image.ensureAlpha().extract({ left: 16, top: 24, width: 1, height: 1 }).raw().toBuffer()]).toEqual([34, 68, 119, 255]);
});

it.each([false, true])('uses the displayed crop dimensions with a mobile matte (resize %s)', async resize => {
  const screenshot = await sharp({ create: { width: 1600, height: 1600, channels: 3, background: '#e96936' } }).png().toBuffer();
  const original = new File([new Uint8Array(screenshot)], 'screenshot.png');
  const request = { id: 'capped-beautify', original, commands: [
    { toolId: 'remove-background', options: { mode: 'transparent', color: '#ffffff', mask: {
      id: 'mobile-matte', width: 1, height: 1, alpha: new Blob([new Uint8Array([255])]), tier: 'Lite', provider: 'wasm', outputMaxEdge: 1280,
    } } },
    ...(resize ? [{ toolId: 'resize', options: { width: 2000, height: 2000 } }] : []),
    { toolId: 'crop', options: { orientation: 1, bounds: { left: 0, top: 0, right: .5, bottom: .5 } } },
  ] };
  const source = (await renderPreview(request, () => {})).info;
  expect(source).toMatchObject({ width: 640, height: 640 });
  const composed = { ...request, commands: [...request.commands, { toolId: 'beautify', options: defaultBeautify }] };
  expect((await renderPreview(composed, () => {})).info).toMatchObject({ width: 1472, height: 1472 });
  const { blob } = await exportImage(composed, () => {});
  expect(await sharp(Buffer.from(await blob.arrayBuffer())).metadata()).toMatchObject({ width: 1472, height: 1472 });
});

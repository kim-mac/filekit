import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { beforeAll, expect, it } from 'vitest';
import { defaultTextLayer } from '../../lib/tools/image/text-options';
import { exportImage, renderPreview } from '../../lib/workers/image/pipeline';
import { initializeExtendedCodecs } from '../../lib/workers/image/extended-codecs';
import { initializeWasm, readWasm } from './wasm';

beforeAll(async () => {
  await initializeWasm();
  await initializeExtendedCodecs(await readWasm('@imagemagick/magick-wasm/magick.wasm'));
});

it('replays a rotated text layer onto the full-size original with antialiased edges', async () => {
  const width = 2000;
  const height = 1000;
  const pixels = await sharp({ create: { width, height, channels: 3, background: '#234567' } }).png().toBuffer();
  const font = await readFile('public/fonts/pdf/IBMPlexMono-Regular.ttf');
  const request = {
    id: 'text-golden',
    original: new File([new Uint8Array(pixels)], 'sample.png'),
    commands: [{ toolId: 'text', options: { layers: [{
      ...defaultTextLayer, id: 'caption', text: 'Hi', font: { id: 'local', blob: new Blob([new Uint8Array(font)]) },
      size: 126, x: 1200, y: 460, rotation: 26, color: '#fff000',
      outline: true, outlineWidth: 4, background: true, backgroundPadding: 16, backgroundColor: '#000000',
      backgroundOpacity: 100,
    }] } }],
  };
  expect((await renderPreview({ ...request, maxEdge: 300 }, () => {})).info).toMatchObject({ width, height });
  const { blob } = await exportImage(request, () => {});
  const image = sharp(Buffer.from(await blob.arrayBuffer()));
  expect(await image.metadata()).toMatchObject({ width, height });
  const original = await image.clone().extract({ left: 1100, top: 300, width: 1, height: 1 }).ensureAlpha().raw().toBuffer();
  expect([...original]).toEqual([35, 69, 103, 255]);
  const region = await image.extract({ left: 1080, top: 340, width: 240, height: 240 }).ensureAlpha().raw().toBuffer();
  let ink = 0;
  let box = 0;
  let edges = 0;
  for (let i = 0; i < region.length; i += 4) {
    const [red, green, blue, alpha] = region.subarray(i, i + 4);
    if (red === 255 && green === 240 && blue === 0 && alpha === 255) ink++;
    if (red === 0 && green === 0 && blue === 0 && alpha === 255) box++;
    if (red > 40 && red < 250 && green > 40 && blue < 15) edges++;
  }
  expect(ink).toBeGreaterThan(1500);
  expect(box).toBeGreaterThan(7000);
  expect(edges).toBeGreaterThan(100);

  const crop = { toolId: 'crop', options: { orientation: 1, bounds: { left: .5, top: 0, right: 1, bottom: 1 } } };
  const cropped = await renderPreview({ ...request, commands: [...request.commands, crop], maxEdge: 300 }, () => {});
  const originalCrop = await renderPreview({ ...request, commands: [crop], maxEdge: 300 }, () => {});
  expect(cropped.info).toMatchObject({ width: 1000, height: 1000 });
  expect(cropped.mapping).toEqual(originalCrop.mapping);
});

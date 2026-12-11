import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { beforeAll, expect, it } from 'vitest';
import { defaultWatermark } from '../../lib/tools/image/watermark-options';
import { exportImage, renderPreview } from '../../lib/workers/image/pipeline';
import { prepareWatermarkLogo } from '../../lib/workers/image/watermark-logo';
import { initializeWatermarkSvg } from '../../lib/workers/image/watermark-svg';
import { initializeWasm } from './wasm';

beforeAll(async () => {
  await initializeWasm();
  const wasm = await readFile('node_modules/@resvg/resvg-wasm/index_bg.wasm');
  await initializeWatermarkSvg(new Uint8Array(wasm));
});

it('rasterizes a transparent SVG logo at preview and full export dimensions', async () => {
  const width = 1600;
  const height = 800;
  const source = await sharp({ create: { width, height, channels: 3, background: '#234567' } }).png().toBuffer();
  const logo = await prepareWatermarkLogo(new File([
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><path d="M50 0H100V50H50Z" fill="red" opacity=".5"/></svg>',
  ], 'logo.svg', { type: 'image/svg+xml' }));
  expect(logo).toMatchObject({ width: 100, height: 50 });
  const request = {
    id: 'watermark-golden', original: new File([new Uint8Array(source)], 'source.png'),
    commands: [{ toolId: 'watermark', options: { ...defaultWatermark(), mode: 'logo', size: 50, opacity: 100, margin: 0, logo } }],
  };
  const preview = await renderPreview({ ...request, maxEdge: 200 }, () => {});
  const output = await exportImage(request, () => {});
  expect(preview.info).toMatchObject({ width, height });
  const pixel = async (image: ReturnType<typeof sharp>, x: number, y: number) =>
    [...await image.clone().extract({ left: x, top: y, width: 1, height: 1 }).ensureAlpha().raw().toBuffer()];
  for (const [blob, scale] of [[preview.blob, .125], [output.blob, 1]] as const) {
    const image = sharp(Buffer.from(await blob.arrayBuffer()));
    expect(await image.metadata()).toMatchObject({ width: width * scale, height: height * scale });
    expect(await pixel(image, 1304 * scale, 704 * scale)).toEqual([35, 69, 103, 255]);
    expect(await pixel(image, 1504 * scale, 704 * scale)).toEqual([145, 34, 51, 255]);
  }
});

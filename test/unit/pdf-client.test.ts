import { createCanvas, ImageData, type Canvas } from '@napi-rs/canvas';
import { expose, transfer } from 'comlink';
import sharp from 'sharp';
import { afterEach, expect, it, vi } from 'vitest';
import { imagePage } from '../../lib/tools/pdf/pages';
import { PdfWorkerClient } from '../../lib/workers/pdf/client';
import type { PdfWorkerApi, WorkerPreview } from '../../lib/workers/pdf/types';

let client: PdfWorkerClient;

function connect(api: Partial<PdfWorkerApi>) {
  const { port1, port2 } = new MessageChannel();
  vi.stubGlobal('location', new URL('http://localhost'));
  vi.stubGlobal('Worker', class {
    constructor() {
      port2.postMessage('filekit-worker-ready');
      return Object.assign(port1, { terminate: () => { port1.close(); port2.close(); } });
    }
  });
  expose(api, port2);
  client = new PdfWorkerClient();
}

function pixels(): WorkerPreview {
  const pixels = Uint8ClampedArray.of(232, 237, 240, 255);
  const size = { width: 1, height: 1 };
  return transfer({ pixels, ...size, size, transform: [1, 0, 0, 1, 0, 0] }, [pixels.buffer]);
}

afterEach(() => {
  client.stop();
  vi.unstubAllGlobals();
});

it('encodes and releases a fallback image thumbnail on the main thread', async () => {
  const surfaces: Canvas[] = [];
  vi.stubGlobal('ImageData', ImageData);
  vi.stubGlobal('document', { querySelector: () => null, createElement: () => {
    const canvas = createCanvas(1, 1);
    surfaces.push(canvas);
    return canvas;
  } });
  const preview = vi.fn(async () => pixels());
  connect({ inspect: async () => ({ kind: 'image', canRender: false }), preview });
  const file = new File([], 'image.png', { type: 'image/png' });
  const result = await client.inspect('image-id', file, 'image', undefined, true, () => {});

  expect(result.kind).toBe('image');
  if (result.kind !== 'image') throw new Error('Expected image intake');
  expect(result.canRender).toBe(true);
  expect(preview).toHaveBeenCalledWith(imagePage('image-id'), expect.any(Blob), 160, true, undefined);
  const png = Buffer.from(await result.thumbnail!.arrayBuffer());
  expect([...await sharp(png).ensureAlpha().raw().toBuffer()]).toEqual([232, 237, 240, 255]);
  expect(surfaces.at(-1)).toMatchObject({ width: 0, height: 0 });
});

it('keeps previews unavailable when a main-thread canvas cannot be created', async () => {
  const canvas = { getContext: () => null, width: 1, height: 1 };
  vi.stubGlobal('document', { querySelector: () => null, createElement: () => canvas });
  connect({ inspect: async () => ({ kind: 'image', canRender: false }), preview: async () => pixels() });
  const file = new File([], 'image.png');

  await expect(client.inspect('image-id', file, 'image', undefined, false, () => {}))
    .resolves.toEqual({ kind: 'image', canRender: false });
  await expect(client.preview(imagePage('image-id'), file, 160, false))
    .rejects.toThrow('This browser could not create a PDF preview surface.');
  expect(canvas).toMatchObject({ width: 0, height: 0 });
});

it('uses worker-encoded previews directly and preserves password prompts', async () => {
  const createElement = vi.fn();
  vi.stubGlobal('document', { querySelector: () => null, createElement });
  const file = new File([], 'protected.pdf');
  connect({
    inspect: async () => ({ kind: 'password', incorrect: false }),
    preview: async () => ({
      blob: new Blob(['worker-encoded preview']), size: { width: 1, height: 1 }, transform: [1, 0, 0, 1, 0, 0],
    }),
  });

  await expect(client.inspect('pdf-id', file, 'pdf', undefined, false, () => {}))
    .resolves.toEqual({ kind: 'password', incorrect: false });
  const preview = await client.preview(imagePage('image-id'), new Blob(), 160, false);
  expect(await preview.blob.text()).toBe('worker-encoded preview');
  expect(createElement).not.toHaveBeenCalled();
});

it('rejects an in-flight preview when the worker stops', async () => {
  connect({ preview: () => new Promise(() => {}) });
  const pending = client.preview(imagePage('image-id'), new Blob(), 160, false);
  client.stop();

  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
});

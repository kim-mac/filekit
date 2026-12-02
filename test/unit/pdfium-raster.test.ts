import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { openPdfiumRaster } from '../../lib/workers/pdf/pdfium-raster';

it('renders an opaque, correctly colored region without a canvas', async () => {
  const base = new URL('../../', import.meta.url);
  const [bytes, wasmBinary] = await Promise.all([
    readFile(new URL('test/fixtures/pdf/convert-structured.pdf', base)),
    readFile(new URL('node_modules/@embedpdf/engine-runtime-wasm32/lib/embedpdf.wasm', base)),
  ]);
  const renderer = await openPdfiumRaster(bytes, { wasmBinary });
  try {
    const region = { width: 144, height: 66, x: 52, y: 361, pageWidth: 612, pageHeight: 792 };
    const pixels = renderer.render(0, region);
    const pixel = (x: number, y: number) => [...pixels.slice((y * region.width + x) * 4, (y * region.width + x) * 4 + 4)];
    expect(pixels).toHaveLength(144 * 66 * 4);
    expect(pixel(5, 5)).toEqual([232, 237, 240, 255]);
    expect(pixel(104, 18)).toEqual([243, 188, 101, 255]);
  } finally {
    await renderer.close();
  }
});

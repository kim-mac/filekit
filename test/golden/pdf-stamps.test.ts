import { readFile } from 'node:fs/promises';
import { createCanvas } from '@napi-rs/canvas';
import { PDFDocument } from 'pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { expect, it } from 'vitest';
import { pdfPages, replayPages } from '../../lib/tools/pdf/pages';
import { defaultNumbering, defaultWatermark, numberStamps, watermarkStamps } from '../../lib/tools/pdf/stamps';
import { writePdf } from '../../lib/workers/pdf/write';

const loadFont = async (filename: string) => new Uint8Array(await readFile(new URL(`../../public/fonts/pdf/${filename}`, import.meta.url))).buffer;

it('writes selectable watermarks and numbers in displayed coordinates on rotated pages', async () => {
  const original = new Blob([await readFile(new URL('../fixtures/pdf/mixed.pdf', import.meta.url))]);
  const pages = pdfPages('input', 4);
  const numbering = numberStamps(pages, { ...defaultNumbering, format: 'page-total', start: 7, skipFirst: true });
  const watermark = watermarkStamps(pages, { ...defaultWatermark, text: 'For review', scope: 'range', range: '2-3', rotation: 0 });
  const edited = replayPages(pages, [{ toolId: 'watermark', options: watermark }, { toolId: 'page-numbers', options: numbering }]);
  const result = await writePdf({ input: original }, edited, 'input', false, undefined, undefined, { loadFont });
  const task = getDocument({ data: result.slice(), useSystemFonts: true });
  try {
    const doc = await task.promise;
    const first = await doc.getPage(1);
    expect((await first.getTextContent()).items).toEqual([expect.objectContaining({ str: 'First page' })]);
    const second = await doc.getPage(2);
    const text = (await second.getTextContent()).items.flatMap(item => 'str' in item ? [item] : []);
    const number = text.find(item => item.str === 'Page 7 of 9')!;
    const mark = text.find(item => item.str === 'For review')!;
    const viewport = second.getViewport({ scale: 1 });
    const [nx, ny] = viewport.convertToViewportPoint(number.transform[4], number.transform[5]);
    const [mx, my] = viewport.convertToViewportPoint(mark.transform[4], mark.transform[5]);
    expect(number.transform[0]).toBeCloseTo(0);
    expect(nx + number.width / 2).toBeCloseTo(viewport.width / 2);
    expect(ny).toBeCloseTo(viewport.height - defaultNumbering.margin - defaultNumbering.size * .2);
    expect(mx + mark.width / 2).toBeCloseTo(viewport.width / 2);
    expect(my).toBeCloseTo(viewport.height / 2 + defaultWatermark.size * .3);
    const fourth = await doc.getPage(4);
    expect((await fourth.getTextContent()).items).toEqual(expect.arrayContaining([expect.objectContaining({ str: 'Page 9 of 9' })]));
  } finally {
    await task.destroy();
  }
});

it('renders an image watermark on odd pages and page numbers at the top right', async () => {
  const pdf = await PDFDocument.create();
  pdf.addPage([300, 400]);
  pdf.addPage([300, 400]);
  const original = new Blob([new Uint8Array(await pdf.save())]);
  const swatch = createCanvas(16, 8);
  const ink = swatch.getContext('2d');
  ink.fillStyle = 'red';
  ink.fillRect(0, 0, 16, 8);
  const image = new Blob([new Uint8Array(swatch.toBuffer('image/png'))]);
  const pages = pdfPages('input', 2);
  const edited = replayPages(pages, [
    { toolId: 'watermark', options: watermarkStamps(pages, {
      ...defaultWatermark, mode: 'image', image, size: 100, rotation: 0, opacity: 100, scope: 'odd',
    }) },
    { toolId: 'page-numbers', options: numberStamps(pages, {
      ...defaultNumbering, position: 'top-right', size: 18,
    }) },
  ]);
  const output = await writePdf({ input: original }, edited, 'input', false, undefined, undefined, { loadFont });
  const task = getDocument({ data: output.slice() });
  try {
    const document = await task.promise;
    for (const number of [1, 2]) {
      const page = await document.getPage(number);
      const viewport = page.getViewport({ scale: 1 });
      const canvas = createCanvas(viewport.width, viewport.height);
      const context = canvas.getContext('2d');
      await page.render({ viewport, canvas: canvas as unknown as HTMLCanvasElement }).promise;
      const center = [...context.getImageData(150, 200, 1, 1).data];
      expect(center).toEqual(number === 1 ? [255, 0, 0, 255] : [255, 255, 255, 255]);
      const corner = context.getImageData(252, 24, 24, 24).data;
      expect(corner.some((value, index) => index % 4 !== 3 && value < 80)).toBe(true);
      expect(context.getImageData(0, 0, 252, 48).data.every(value => value === 255)).toBe(true);
    }
  } finally {
    await task.destroy();
  }
});

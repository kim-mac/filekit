import { PDFArray, PDFContentStream, PDFDocument, PDFName, degrees } from 'pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { expect, test } from 'vitest';
import { addOcrText, hasExtractableText, placeOcrLine } from '../../lib/workers/pdf/ocr-text';

test('ignores missing ToUnicode glyphs but recognizes real text across scripts', () => {
  expect(hasExtractableText([{ str: ' \uFFFD\uE002' }, { type: 'beginMarkedContent' }])).toBe(false);
  expect(hasExtractableText([{ str: 'PDF' }])).toBe(true);
  expect(hasExtractableText([{ str: '表' }])).toBe(true);
});

test('uses mode 3 and a Unicode map, preserving the original PDF page', async () => {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([300, 400]);
  page.setRotation(degrees(90));
  page.drawRectangle({ x: 15, y: 20, width: 50, height: 30 });
  const original = page.node.Contents()?.toString();
  addOcrText(pdf, new Map([[0, [{ text: 'replaced', matrix: [0, 9, -12, 0, 80, 40] }]]]));
  addOcrText(pdf, new Map([[0, [{ text: '東京 café', matrix: [0, 9, -12, 0, 80, 40] }]]]));
  expect(page.node.Contents()?.toString()).toContain(original!.slice(1, -1).trim());
  expect(page.node.Resources()?.lookup(PDFName.of('Font'))?.toString()).toContain('/OCR');
  const contents = page.node.Contents() as PDFArray;
  const layer = contents.lookup(contents.size() - 1);
  expect(layer instanceof PDFContentStream && layer.getContentsString()).toContain('3 Tr');
  const task = getDocument({ data: await pdf.save(), disableFontFace: true, useSystemFonts: false });
  const document = await task.promise;
  try {
    const text = await (await document.getPage(1)).getTextContent();
    const words = text.items.filter(item => 'str' in item);
    expect(words.map(item => item.str).join('')).toBe('東京 café');
    expect(words[0].transform.slice(4)).toEqual([80, 40]);
    expect(words[0].width).toBeCloseTo(18, 1);
    expect(words.at(-1)!.transform[5] + words.at(-1)!.width).toBeCloseTo(103, -1);
  } finally {
    await task.destroy();
  }
});

test('maps a clockwise scan baseline through a rotated viewport', () => {
  const [word] = placeOcrLine({
    baseline: { x0: 60, y0: 20, x1: 60, y1: 90 },
    words: [{ text: 'Text', bbox: { x0: 60, y0: 20, x1: 74, y1: 90 } }],
  }, (x, y) => [x / 2, 100 - y / 2]);
  expect(word.matrix).toEqual([0, -8.75, 7, 0, 30, 90]);
});

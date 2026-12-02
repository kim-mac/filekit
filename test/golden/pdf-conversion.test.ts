import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createCanvas } from '@napi-rs/canvas';
import { strFromU8, unzipSync } from 'fflate';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import type { ConversionOptions } from '../../lib/tools/pdf/ocr-convert';
import { convertPdf } from '../../lib/workers/pdf/conversion';
import { captureConversionImage } from '../../lib/workers/pdf/conversion-page';
import { initializeWasm } from './wasm';

beforeAll(async () => {
  await initializeWasm();
  vi.stubGlobal('OffscreenCanvas', function offscreen(width: number, height: number) { return createCanvas(width, height); });
});
afterAll(() => vi.unstubAllGlobals());

const options = (format: ConversionOptions['format'], overrides: Partial<ConversionOptions> = {}): ConversionOptions => ({
  format, pageBreaks: true, wordMode: 'editable', exactText: false, allowMissing: false, ...overrides,
});

async function convert(name: string, settings: ConversionOptions) {
  const bytes = new Uint8Array(await readFile(new URL(`../fixtures/pdf/${name}.pdf`, import.meta.url)));
  const standardFontDataUrl = fileURLToPath(new URL('../../node_modules/pdfjs-dist/standard_fonts/', import.meta.url)).replaceAll('\\', '/');
  const task = getDocument({ data: bytes.slice(), standardFontDataUrl, disableFontFace: true, useSystemFonts: false, fontExtraProperties: true });
  const pdf = await task.promise;
  const renderer = {
    canRender: true,
    async pdfiumPixels() { throw new Error('Unexpected PDFium fallback'); },
    page: (_id: string, _blob: Blob, index: number) => pdf.getPage(index + 1),
    discard: async () => {},
    raster: async (ref, _blob, options) => {
      if (ref.kind !== 'pdf') throw new Error('Expected a PDF page');
      const page = await pdf.getPage(ref.index + 1);
      const { width, height } = page.getViewport({ scale: 1 });
      const { data, limited } = await captureConversionImage(page, { left: 0, top: 0, right: width, bottom: height }, options.mobile);
      return { blob: new Blob([data]), limited };
    },
  } satisfies Parameters<typeof convertPdf>[4];
  try {
    return await convertPdf(new Blob([bytes]), pdf.numPages, settings, false, renderer, () => {});
  } finally {
    await task.destroy();
  }
}

async function parts(blob: Blob) {
  return unzipSync(new Uint8Array(await blob.arrayBuffer()));
}

it('exports two-column text in column reading order', async () => {
  const { blob, missingPages } = await convert('convert-columns', options('txt'));
  expect(missingPages).toEqual([]);
  expect((await blob?.text())?.trim().split(/\n+/)).toEqual([
    'Two-column report',
    'Left column starts here.', 'Left column continues.', 'Left column ends here.',
    'Right column starts here.', 'Right column continues.', 'Right column ends here.',
    'End of report.',
  ]);
});

it('exports Markdown headings, lists and tables with optional page breaks', async () => {
  const { blob } = await convert('convert-structured', options('md'));
  const markdown = await blob?.text();
  expect(markdown).toContain('# Field Survey');
  expect(markdown).toContain('## Findings');
  expect(markdown).toContain('- Check the water level\n- Record the wind speed');
  expect(markdown).toContain('1. Collect a sample\n2. Label the container');
  expect(markdown).toContain('| Site | Depth |\n| --- | --- |\n| North | 4 metres |\n| South | 7 metres |');
  expect(markdown).toContain('\n\n---\n\n');
  const plain = await convert('convert-structured', options('txt', { pageBreaks: false }));
  expect(await plain.blob?.text()).not.toContain('\f');
  const breaks = await convert('convert-structured', options('txt'));
  expect(await breaks.blob?.text()).toContain('\f');
});

it('writes editable Word structure and embeds an image in reading order', async () => {
  const { blob } = await convert('convert-structured', options('docx'));
  const archive = await parts(blob!);
  const xml = strFromU8(archive['word/document.xml']);
  expect(xml).toContain('w:val="Heading1"');
  expect(xml).toContain('w:val="Heading2"');
  expect(xml).toContain('<w:numPr>');
  expect(xml).toMatch(/<w:b\/>[\s\S]*?<w:t[^>]*>Observations/);
  expect(xml).toMatch(/<w:i\/>[\s\S]*?<w:t[^>]*>river/);
  expect(xml).toContain('<w:tbl>');
  expect(xml).toContain('<w:pageBreakBefore/>');
  expect(Object.keys(archive).filter(path => /^word\/media\/[^/]+\.png$/.test(path))).toHaveLength(1);
  expect(xml.indexOf('South')).toBeLessThan(xml.indexOf('<w:drawing>'));
  expect(xml.indexOf('<w:drawing>')).toBeLessThan(xml.indexOf('End of survey.'));
});

it('offers OCR for a scan and exports an image in Exact look without OCR text', async () => {
  const missing = await convert('scan', options('txt'));
  expect(missing).toEqual({ missingPages: [1] });
  const { blob, missingPages } = await convert('scan', options('docx', { wordMode: 'exact' }));
  expect(missingPages).toEqual([]);
  const archive = await parts(blob!);
  const xml = strFromU8(archive['word/document.xml']);
  expect(xml.match(/<w:drawing>/g)).toHaveLength(1);
  expect(xml).toContain('w:top="0"');
  expect(xml).toContain('w:left="0"');
  expect(xml).not.toContain('<w:t ');
  const png = Object.entries(archive).find(([path]) => path.startsWith('word/media/'))![1];
  const header = new DataView(png.buffer, png.byteOffset, png.byteLength);
  expect(header.getUint32(0)).toBe(0x89504E47);
  expect(header.getUint32(16)).toBeGreaterThan(1500);
});

it('places optional extracted text below each Exact look image', async () => {
  const { blob } = await convert('convert-structured', options('docx', { wordMode: 'exact', exactText: true }));
  const archive = await parts(blob!);
  const xml = strFromU8(archive['word/document.xml']);
  expect(xml.match(/<w:sectPr>/g)).toHaveLength(4);
  const imagePositions = [...xml.matchAll(/<w:drawing>/g)].map(match => match.index);
  expect(imagePositions).toHaveLength(2);
  expect(imagePositions[0]).toBeLessThan(xml.indexOf('Field Survey'));
  expect(xml.indexOf('Field Survey')).toBeLessThan(imagePositions[1]);
  expect(imagePositions[1]).toBeLessThan(xml.indexOf('Calibration notes.'));
});

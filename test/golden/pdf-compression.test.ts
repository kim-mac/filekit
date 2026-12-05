import { readFile } from 'node:fs/promises';
import { zlibSync } from 'fflate';
import { PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream } from 'pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { beforeAll, expect, it, vi } from 'vitest';
import { defaultCompressionOptions, parseCompressionOptions } from '../../lib/tools/pdf/compression';
import { compressPdf, prepareCompressionTrials } from '../../lib/workers/pdf/compress';
import { initializeWasm, readWasm } from './wasm';

const presets = ['light', 'balanced', 'strong'] as const;
const compressionModes = [...presets, 'custom'] as const;
const fixture = async (name: string) => new Blob([
  new Uint8Array(await readFile(new URL(`../fixtures/pdf/${name}.pdf`, import.meta.url))),
], { type: 'application/pdf' });
let wasmBinary: Uint8Array;

beforeAll(async () => {
  [wasmBinary] = await Promise.all([readWasm('@neslinesli93/qpdf-wasm/dist/qpdf.wasm'), initializeWasm()]);
});

function images(pdf: PDFDocument) {
  return pdf.context.enumerateIndirectObjects().flatMap(([, object]) =>
    object instanceof PDFRawStream && object.dict.get(PDFName.of('Subtype')) === PDFName.of('Image') ? [object] : []);
}

function dimensions(image: PDFRawStream) {
  return ['Width', 'Height'].map(key => image.dict.lookup(PDFName.of(key), PDFNumber).asNumber());
}

it('normalizes preset settings and clamps custom compression inputs', () => {
  expect(parseCompressionOptions(undefined)).toEqual(defaultCompressionOptions);
  expect(parseCompressionOptions({ preset: 'light', dpi: 72, quality: 5 })).toMatchObject({ preset: 'light', dpi: 300, quality: 90 });
  expect(parseCompressionOptions({ preset: 'custom', dpi: 400, quality: -2, grayscale: true, linearize: true })).toEqual({
    preset: 'custom', dpi: 300, quality: 1, grayscale: true, linearize: true,
  });
});

it.each(compressionModes)('%s compresses and deduplicates an image shared across transformed draws', async preset => {
  const input = await fixture('image-heavy');
  const options = parseCompressionOptions({ preset, dpi: 120, quality: 65 });
  const progress = vi.fn();
  const result = await compressPdf(input, options, progress, wasmBinary);
  expect(result.before).toBe(input.size);
  expect(result.after).toBe(result.blob.size);
  expect(result.after).toBeLessThan(input.size / 3);
  const pdf = await PDFDocument.load(await result.blob.arrayBuffer(), { updateMetadata: false });
  expect(pdf.getPageCount()).toBe(2);
  expect(images(pdf).map(dimensions)).toEqual([[options.dpi * 3, options.dpi * 2]]);
  expect(pdf.getPage(0).node.has(PDFName.of('Thumb'))).toBe(false);
  expect(pdf.getTitle()).toBe('Image compression sample');
  expect(progress.mock.lastCall?.[0]).toMatchObject({ step: progress.mock.lastCall?.[0].totalSteps });
  if (process.env.FILEKIT_PDF_COMPRESSION_REPORT) console.log(`image-heavy ${preset} ${result.before} ${result.after}`);
});

it.each(compressionModes)('%s preserves selectable text, form fields, and PDF navigation', async preset => {
  const options = parseCompressionOptions({ preset, dpi: 120, quality: 65 });
  const [text, mixed, form] = await Promise.all(['large', 'mixed', 'form'].map(async name => {
    const input = await fixture(name);
    const result = await compressPdf(input, options, () => {}, wasmBinary);
    expect(result.after).toBeLessThanOrEqual(input.size);
    if (process.env.FILEKIT_PDF_COMPRESSION_REPORT) console.log(`${name} ${preset} ${result.before} ${result.after}`);
    return new Uint8Array(await result.blob.arrayBuffer());
  }));
  expect((await PDFDocument.load(text)).getPageCount()).toBe(321);
  expect((await PDFDocument.load(form)).getForm().getTextField('Input').getText()).toBe('Example');
  const task = getDocument({ data: mixed, useSystemFonts: true });
  try {
    const pdf = await task.promise;
    const first = await pdf.getPage(1);
    expect((await first.getTextContent()).items).toEqual(expect.arrayContaining([expect.objectContaining({ str: 'First page' })]));
    const links = await first.getAnnotations();
    expect(links[0].url).toBe('https://example.com/');
    const target = links[1].dest[0];
    expect(typeof target === 'number' ? target : await pdf.getPageIndex(target)).toBe(2);
    expect((await pdf.getOutline())?.[0].title).toBe('Third page bookmark');
    expect((await pdf.getPage(2)).rotate).toBe(90);
  } finally {
    await task.destroy();
  }
});

it('exports custom grayscale images and optionally linearizes the PDF', async () => {
  const input = await fixture('image-heavy');
  const options = parseCompressionOptions({ preset: 'custom', dpi: 72, quality: 70, grayscale: true, linearize: true });
  const result = await compressPdf(input, options, () => {}, wasmBinary);
  const header = await result.blob.slice(0, 1024).text();
  expect(header).toContain('/Linearized');
  const output = await PDFDocument.load(await result.blob.arrayBuffer(), { updateMetadata: false });
  const [image] = images(output);
  expect(dimensions(image)).toEqual([216, 144]);
  expect(image.dict.get(PDFName.of('ColorSpace'))).toBe(PDFName.of('DeviceGray'));
  expect(output.getPage(0).node.lookup(PDFName.of('Resources'), PDFDict)).toBeInstanceOf(PDFDict);
});

it('compresses a Flate RGB image with PNG row predictors', async () => {
  const pdf = await PDFDocument.create({ updateMetadata: false });
  const page = pdf.addPage([300, 300]);
  const { context } = pdf;
  const width = 256;
  const height = 256;
  const rows = new Uint8Array(height * (width * 3 + 1));
  for (let y = 0; y < height; y++) {
    const row = y * (width * 3 + 1);
    rows[row] = 1;
    for (let x = 0; x < width; x++) {
      for (let channel = 0; channel < 3; channel++) {
        rows[row + 1 + x * 3 + channel] = (x * y + y * channel) & 255;
      }
    }
  }
  const image = context.register(context.stream(zlibSync(rows), {
    Type: 'XObject', Subtype: 'Image', Width: width, Height: height, ColorSpace: 'DeviceRGB', BitsPerComponent: 8,
    Filter: 'FlateDecode', DecodeParms: { Predictor: 15, Columns: width, Colors: 3, BitsPerComponent: 8 },
  }));
  page.node.set(PDFName.of('Resources'), context.obj({ XObject: { Raster: image } }));
  page.node.set(PDFName.of('Contents'), context.register(context.stream('q 90 0 0 90 50 50 cm /Raster Do Q')));
  const input = new Blob([new Uint8Array(await pdf.save())]);
  const result = await compressPdf(input, parseCompressionOptions({ preset: 'strong' }), () => {}, wasmBinary);
  const output = await PDFDocument.load(await result.blob.arrayBuffer());
  const [raster] = images(output);
  expect(dimensions(raster)).toEqual([120, 120]);
  expect(raster.dict.get(PDFName.of('Filter'))).toBe(PDFName.of('DCTDecode'));
});

it('preserves a shared image when an annotation appearance reuses its resources', async () => {
  const pdf = await PDFDocument.load(await (await fixture('image-heavy')).arrayBuffer(), { updateMetadata: false });
  const page = pdf.getPage(0);
  const { context } = pdf;
  const resources = page.node.Resources()!;
  const appearance = context.register(context.stream('q 290 0 0 290 0 0 cm /Photo Do Q', {
    Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 290, 290], Resources: resources,
  }));
  page.node.addAnnot(context.register(context.obj({ Type: 'Annot', Subtype: 'Stamp', Rect: [0, 0, 290, 290], AP: { N: appearance } })));
  const input = new Blob([new Uint8Array(await pdf.save())]);
  const result = await compressPdf(input, parseCompressionOptions({ preset: 'strong' }), () => {}, wasmBinary);
  const output = await PDFDocument.load(await result.blob.arrayBuffer());
  expect(images(output).map(dimensions)).toEqual([[1200, 800]]);
  expect(output.getPage(0).node.Annots()?.size()).toBe(1);
});

it('produces progressively smaller image-heavy PDFs and estimates all three within 10%', async () => {
  const input = await fixture('image-heavy');
  const trial = await prepareCompressionTrials(input, wasmBinary);
  const outputs = await Promise.all(presets.map(async preset => {
    const options = parseCompressionOptions({ preset });
    const estimate = await trial(options);
    const { blob } = await compressPdf(input, options, () => {}, wasmBinary);
    expect(Math.abs(blob.size - estimate) / blob.size).toBeLessThanOrEqual(.1);
    return { estimate, size: blob.size };
  }));
  const [{ size: light }, { size: balanced }, { size: strong }] = outputs;
  expect(light).toBeGreaterThan(balanced);
  expect(balanced).toBeGreaterThan(strong);
  const estimates = outputs.map(({ estimate }) => estimate);
  expect(estimates[0]).toBeLessThan(input.size / 4);
  expect(estimates[1]).toBeLessThan(estimates[0]);
  expect(estimates[2]).toBeLessThan(estimates[1]);
  expect(estimates[2]).toBeGreaterThan(0);
});

it('accounts for lossless savings on a large PDF without embedded images', async () => {
  const pdf = await PDFDocument.create({ updateMetadata: false });
  const page = pdf.addPage();
  const comments = (`%${'padding '.repeat(128)}\n`).repeat(17_000);
  page.node.set(PDFName.of('Contents'), pdf.context.register(pdf.context.stream(comments)));
  const input = new Blob([new Uint8Array(await pdf.save())]);
  expect(input.size).toBeGreaterThan(16 * 1024 * 1024);
  const trial = await prepareCompressionTrials(input, wasmBinary);
  const options = parseCompressionOptions({ preset: 'balanced' });
  const startTrial = performance.now();
  const estimated = await trial(options);
  const startExport = performance.now();
  const { after } = await compressPdf(input, options, () => {}, wasmBinary);
  if (process.env.FILEKIT_PDF_COMPRESSION_REPORT) {
    console.log(`Large PDF: trial ${(startExport - startTrial).toFixed(0)} ms, export ${(performance.now() - startExport).toFixed(0)} ms`);
  }
  expect(estimated).toBeLessThan(input.size / 10);
  expect(Math.abs(after - estimated) / estimated).toBeLessThanOrEqual(.1);
});

it('returns the exact original when rewriting would increase its size', async () => {
  const pdf = await PDFDocument.create({ updateMetadata: false });
  pdf.addPage();
  const input = new Blob([new Uint8Array(await pdf.save({ addDefaultPage: false }))], { type: 'application/pdf' });
  const output = await compressPdf(input, { ...defaultCompressionOptions, linearize: true }, () => {}, wasmBinary);
  expect(output.blob).toBe(input);
  expect(output.after).toBe(input.size);
});

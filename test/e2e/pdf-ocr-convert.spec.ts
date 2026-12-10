import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Download, type Page, type TestInfo } from '@playwright/test';
import { unzipSync } from 'fflate';
import { getDocument, type PDFPageProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { createCanvas } from '@napi-rs/canvas';
import { PDFDocument } from 'pdf-lib';
import expected from '../fixtures/pdf/ocr-expected.json';
import { chooseOption, downloadAfter, fixtureBytes, fixturePath, isStaticWorkerAsset, needsManualSave, savedLink, toolTab, waitForFonts } from './helpers';

test.describe.configure({ timeout: 110_000 });
const ocrCompletionTimeout = 90_000;
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const action = async (page: Page, name: string) => {
  const direct = button(page, name);
  if (name === 'Search') {
    const more = button(page, 'More');
    await expect(direct.or(more)).toBeVisible();
    if (await more.isVisible()) {
      await more.click();
      await page.getByRole('menuitem', { name, exact: true }).click();
      return;
    }
  }
  await direct.click();
};
const pick = (page: Page, name: string) => page.getByLabel('PDF and image files').setInputFiles(fixturePath(`pdf/${name}.pdf`));

async function open(page: Page, name: string) {
  await page.goto('/pdf/');
  await expect(page.getByLabel('PDF and image files')).toBeEnabled({ timeout: 20_000 });
  await pick(page, name);
  await expect(button(page, 'Page 1')).toBeVisible({ timeout: 20_000 });
}

async function downloadedBytes(result: Download, extension: string) {
  expect(result.suggestedFilename()).toMatch(new RegExp(`\\.${extension}$`));
  return readFile((await result.path())!);
}

async function download(page: Page, actionName: string, extension: string, timeout = 50_000) {
  const result = await downloadAfter(page, () => action(page, actionName), timeout);
  return downloadedBytes(result, extension);
}

async function readPdf<T>(bytes: Uint8Array, run: (getPage: (number: number) => Promise<PDFPageProxy>) => Promise<T>) {
  const task = getDocument({ data: new Uint8Array(bytes), disableFontFace: true, useSystemFonts: false });
  try {
    const pdf = await task.promise;
    return await run(number => pdf.getPage(number));
  } finally {
    await task.destroy();
  }
}

const text = async (page: PDFPageProxy) => (await page.getTextContent()).items
  .filter(item => 'str' in item).map(item => item.str + (item.hasEOL ? '\n' : '')).join('').trim();

async function pixels(page: PDFPageProxy) {
  const viewport = page.getViewport({ scale: 1 });
  const canvas = createCanvas(viewport.width, viewport.height);
  const context = canvas.getContext('2d');
  await page.render({ canvas: null, canvasContext: context as unknown as CanvasRenderingContext2D, viewport }).promise;
  return Buffer.from(context.getImageData(0, 0, canvas.width, canvas.height).data);
}

function characterError(actual: string, reference: string) {
  const normalize = (value: string) => value.normalize('NFC').replace(/\s+/g, ' ').trim();
  const target = [...normalize(reference)];
  let row = target.map((_, index) => index + 1);
  row.unshift(0);
  for (const [index, glyph] of [...normalize(actual)].entries()) {
    const next = [index + 1];
    for (const [column, expectedGlyph] of target.entries()) {
      next.push(Math.min(row[column + 1] + 1, next[column] + 1, row[column] + Number(glyph !== expectedGlyph)));
    }
    row = next;
  }
  return row[target.length] / target.length;
}

async function auditThemes(page: Page, info: TestInfo) {
  if (!['desktop-chromium', 'android-chromium'].includes(info.project.name)) return;
  await waitForFonts(page);
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    const { violations } = await new AxeBuilder({ page }).setLegacyMode().analyze();
    expect(violations.filter(item => item.impact === 'serious' || item.impact === 'critical')).toEqual([]);
  }
}

test('offers OCR for missing pages and adds text the editor can find', async ({ page, context, baseURL }, info) => {
  const rejected = new Set<string>();
  const assets = new Set<string>();
  await context.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.protocol === 'blob:') return route.continue();
    const valid = url.origin === new URL(baseURL!).origin && request.method() === 'GET' &&
      request.postDataBuffer() === null && (/^\/(?:_next|fonts|brand)\//.test(url.pathname) || isStaticWorkerAsset(url.pathname) ||
        ['/pdf/', '/manifest.webmanifest'].includes(url.pathname)) &&
      !decodeURI(url.href).includes('ocr-mixed.pdf');
    if (!valid) {
      rejected.add(url.href);
      return route.abort();
    }
    assets.add(url.pathname);
    return route.continue();
  });
  await open(page, 'ocr-mixed');
  await toolTab(page, 'Convert').click();
  await action(page, 'Export text');
  await expect(page.getByText('Page 2 has no extractable text.', { exact: false })).toBeVisible();
  expect([...assets].some(item => item.includes('/ocr/'))).toBe(false);
  await action(page, 'Set up OCR');
  await expect(page.getByLabel('OCR quality', { exact: true }))
    .toHaveAttribute('data-select-value', info.project.name.match(/android|iphone/) ? 'fast' : 'accurate');
  await chooseOption(page.getByLabel('OCR quality', { exact: true }), 'fast');
  await auditThemes(page, info);
  await page.getByLabel('Remove PDF metadata', { exact: true }).check();
  const pdfDownload = page.waitForEvent('download', { timeout: ocrCompletionTimeout });
  await action(page, 'Make searchable');
  await expect(button(page, 'Cancel OCR')).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'Preview operation progress' }))
    .toHaveAttribute('aria-valuetext', 'Page 2 of 2 — recognizing text', { timeout: 35_000 });
  if (needsManualSave()) await savedLink(page).click({ timeout: ocrCompletionTimeout });
  const pdf = await downloadedBytes(await pdfDownload, 'pdf');
  expect((await PDFDocument.load(pdf, { updateMetadata: false })).getTitle()).toBeUndefined();
  await expect(page.getByText(/Skipped 1 page with existing text/)).toBeVisible();
  await readPdf(pdf, async get => {
    expect(await text(await get(1))).toBe(expected.searchable);
    expect(characterError(await text(await get(2)), expected.english)).toBeLessThan(.10);
  });
  expect([...rejected]).toEqual([]);
  expect([...assets].some(item => item.endsWith('/eng.traineddata'))).toBe(true);
  expect([...assets].some(item => /\/tesseract-core(?:-simd)?\.wasm$/.test(item))).toBe(true);

  await toolTab(page, 'Edit').click();
  await action(page, 'Search');
  await page.getByLabel('Search document text').fill('Riverside Field Notes');
  await action(page, 'Find');
  await expect(page.getByText('1 match', { exact: true })).toBeVisible({ timeout: 15_000 });
  if (info.project.name === 'desktop-chromium') {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await action(page, 'Close search');
    const sheet = page.locator('[data-editor-page="2"]');
    const box = await sheet.boundingBox();
    if (!box) throw new Error('The OCR page is missing from the PDF editor.');
    await sheet.dblclick({ position: { x: box.width * 110 / 612, y: box.height * 132 / 792 } });
    await action(page, 'Copy text');
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('Riverside');
  }
  await action(page, 'Done editing');
  await toolTab(page, 'Convert').click();
  expect((await download(page, 'Export text', 'txt')).toString()).toMatch(/Already searchable text stays in place\.\s+Riverside Field Notes/);
});

test('downloads a second OCR language on demand and cancels without saving', async ({ page, context }, info) => {
  let spanishGets = 0;
  let releaseDownload!: () => void;
  const pending = new Promise<void>(resolve => { releaseDownload = resolve; });
  await context.route('**/spa.traineddata', async route => {
    spanishGets++;
    // Hold the first same-origin response while inspecting the download state.
    if (spanishGets === 1) await pending;
    await route.continue().catch(() => {});
  });
  await open(page, 'ocr-multilingual');
  await toolTab(page, 'OCR').click();
  await chooseOption(page.getByLabel('OCR quality', { exact: true }), 'fast');
  await chooseOption(page.getByLabel('OCR language', { exact: true }), 'spa');
  await page.getByLabel('Also recognize English', { exact: true }).check();
  expect(spanishGets).toBe(0);
  try {
    await action(page, 'Make searchable');
    await expect(page.getByText(/One-time Spanish OCR language pack download/)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('progressbar', { name: 'Model download progress' })).toBeVisible();
    await auditThemes(page, info);
    await action(page, 'Cancel OCR');
  } finally {
    releaseDownload();
  }
  await expect(page.getByText('OCR canceled.', { exact: true })).toBeVisible();
  await expect(page.getByLabel('PDF size result')).toHaveCount(0);
  const languageRequest = page.waitForRequest('**/spa.traineddata');
  const [request, downloaded] = await Promise.all([
    languageRequest,
    download(page, 'Make searchable', 'pdf'),
  ]);
  expect(request.method()).toBe('GET');
  const pdf = await readPdf(downloaded, async get => text(await get(1)));
  expect(characterError(pdf, expected.multilingual)).toBeLessThan(.10);
  if (info.project.name === 'desktop-chromium') {
    const previousGets = spanishGets;
    await chooseOption(page.getByLabel('OCR language', { exact: true }), 'spa');
    await chooseOption(page.getByLabel('OCR quality', { exact: true }), 'fast');
    await page.getByLabel('OCR all pages anyway', { exact: true }).check();
    await action(page, 'Make searchable');
    await expect(page.getByText('Added searchable text to 1 page.', { exact: true })).toBeVisible({ timeout: 35_000 });
    expect(spanishGets).toBe(previousGets);
  }
});

test('exports plain text, Markdown, editable Word and Exact look from the workspace', async ({ page }, info) => {
  await open(page, 'convert-structured');
  await toolTab(page, 'Convert').click();
  expect((await download(page, 'Export text', 'txt')).toString()).toMatch(/Field Survey[\s\S]+End of survey\.\n\f\nAppendix/);
  const format = page.getByLabel('Output format', { exact: true });
  await chooseOption(format, 'md');
  const markdown = (await download(page, 'Export Markdown', 'md')).toString();
  expect(markdown).toMatch(/# Field Survey/);
  expect(markdown).toContain('| Site | Depth |');
  await chooseOption(format, 'docx');
  await auditThemes(page, info);
  const word = unzipSync(await download(page, 'Export Word', 'docx'));
  const xml = new TextDecoder().decode(word['word/document.xml']);
  for (const element of ['w:pStyle', 'w:tbl', 'w:numPr', 'w:drawing', 'w:b', 'w:i']) expect(xml).toContain(`<${element}`);
  await chooseOption(page.getByLabel('Word layout', { exact: true }), 'exact');
  await page.getByLabel('Include text below each page image', { exact: true }).check();
  const exact = unzipSync(await download(page, 'Export Word', 'docx'));
  const exactXml = new TextDecoder().decode(exact['word/document.xml']);
  expect((exactXml.match(/<w:drawing>/g) ?? []).length).toBe(2);
  expect(exactXml).toContain('Field Survey');
});

test('measures OCR accuracy and preserves scan pixels and text geometry', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Measure both OCR qualities on desktop Chromium.');
  test.setTimeout(210_000);
  await open(page, 'ocr-scan');
  await toolTab(page, 'OCR').click();
  const original = await readPdf(await fixtureBytes('pdf/ocr-scan.pdf'), async get => pixels(await get(1)));
  const timings: { quality: 'fast' | 'accurate'; cer: number; millisecondsPerPage: number }[] = [];
  for (const quality of ['fast', 'accurate'] as const) {
    if (quality === 'accurate') {
      await action(page, 'Undo');
      await chooseOption(page.getByLabel('OCR quality', { exact: true }), 'accurate');
    } else {
      await chooseOption(page.getByLabel('OCR quality', { exact: true }), 'fast');
    }
    const start = performance.now();
    const pdf = await download(page, 'Make searchable', 'pdf', ocrCompletionTimeout);
    const elapsed = performance.now() - start;
    await readPdf(pdf, async get => {
      const first = await get(1);
      const actual = await text(first);
      const cer = characterError(actual, expected.english);
      console.log(`OCR ${quality}: ${(cer * 100).toFixed(2)}% CER, ${elapsed.toFixed(0)} ms/page end to end`);
      timings.push({ quality, cer, millisecondsPerPage: Math.round(elapsed) });
      expect(cer, actual).toBeLessThan(quality === 'fast' ? .10 : .05);
      const items = (await first.getTextContent()).items.filter(item => 'str' in item);
      expect(items[0].transform[4]).toBeCloseTo(71, -1);
      expect(items[0].transform[5]).toBeCloseTo(651, -1);
      expect(await pixels(first)).toEqual(original);
    });
  }
  await info.attach('desktop-chromium-ocr-timing.json', { body: JSON.stringify(timings, null, 2), contentType: 'application/json' });
});

test('OCR handles rotated, vector-outline and Arabic scan pages', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Run extended OCR golden cases on desktop Chromium.');
  test.setTimeout(300_000);
  for (const [name, reference] of [['rotated', expected.english], ['outlined', expected.english], ['arabic', expected.arabic]]) {
    await open(page, `ocr-${name}`);
    await toolTab(page, 'OCR').click();
    await chooseOption(page.getByLabel('OCR quality', { exact: true }), name === 'arabic' ? 'accurate' : 'fast');
    if (name === 'arabic') await chooseOption(page.getByLabel('OCR language', { exact: true }), 'ara');
    await readPdf(await download(page, 'Make searchable', 'pdf', ocrCompletionTimeout), async get => {
      const page = await get(1);
      const actual = await text(page);
      expect(characterError(actual, reference), actual).toBeLessThan(.10);
      if (name === 'rotated') {
        const word = (await page.getTextContent()).items.find(item => 'str' in item && item.str.includes('Riverside'));
        if (!word || !('transform' in word)) throw new Error('Could not locate text on the rotated scan.');
        expect(Math.abs(word.transform[1])).toBeGreaterThan(Math.abs(word.transform[0]) * 10);
      }
    });
  }
});

test('forces OCR across multiple pages using the desktop worker pool', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Exercise the desktop worker pool once.');
  test.setTimeout(120_000);
  await open(page, 'ocr-mixed');
  await toolTab(page, 'OCR').click();
  await chooseOption(page.getByLabel('OCR quality', { exact: true }), 'fast');
  await page.getByLabel('OCR all pages anyway', { exact: true }).check();
  const result = await download(page, 'Make searchable', 'pdf', ocrCompletionTimeout);
  await expect(page.getByText('Added searchable text to 2 pages.', { exact: true })).toBeVisible();
  await readPdf(result, async get => {
    expect(await text(await get(1))).toContain(expected.searchable);
    expect(characterError(await text(await get(2)), expected.english)).toBeLessThan(.10);
  });
});

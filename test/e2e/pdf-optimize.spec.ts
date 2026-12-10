import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Request, type TestInfo } from '@playwright/test';
import { PDFDocument, PDFName } from 'pdf-lib';
import { formatBytes } from '../../lib/tools/image/size-estimate';
import { chooseOption, downloadAfter, fixturePath, waitForFonts } from './helpers';

test.describe.configure({ timeout: 90_000 });
const select = (page: Page, name: string) => page.getByRole('tab', { name, exact: true }).click();
const action = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
const sizeResult = (page: Page) => page.getByLabel('PDF size result');

async function open(page: Page, file: string) {
  await page.goto('/pdf/');
  const picker = page.getByLabel('PDF and image files');
  await expect(picker).toBeEnabled({ timeout: 15_000 });
  await picker.setInputFiles(fixturePath(`pdf/${file}.pdf`));
  await expect(page.getByRole('button', { name: 'Page 1', exact: true })).toBeVisible({ timeout: 15_000 });
}

async function exportPdf(page: Page, name: string) {
  await page.evaluate(label => {
    const progress = `[role="progressbar"][aria-label="${label}"]`;
    document.body.removeAttribute('data-pdf-export-progress');
    const observer = new MutationObserver(records => {
      if (records.some(record => [...record.addedNodes].some(node =>
        node instanceof Element && (node.matches(progress) || node.querySelector(progress))))) {
        document.body.dataset.pdfExportProgress = 'shown';
        observer.disconnect();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }, name === 'Export PDF' ? 'Export progress' : 'Tool progress');
  const download = await downloadAfter(page, () => action(page, name), 25_000);
  await expect(page.locator('body')).toHaveAttribute('data-pdf-export-progress', 'shown');
  await expect(sizeResult(page)).toHaveText(/\d.+ → \d/);
  return readFile((await download.path())!);
}

async function auditThemes(page: Page, info: TestInfo) {
  if (!['desktop-chromium', 'android-chromium'].includes(info.project.name)) return;
  await waitForFonts(page);
  const panel = page.getByRole('complementary', { name: 'Tool options' });
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    const ink = colorScheme === 'dark' ? 'rgb(245, 245, 245)' : 'rgb(23, 23, 23)';
    await expect(panel).toHaveCSS('color', ink);
    // Chromium can update the panel before its labels when the scheme changes.
    for (const label of await panel.locator('.option-label > label:visible').all()) {
      await expect(label).toHaveCSS('color', ink);
    }
    const { violations } = await new AxeBuilder({ page }).setLegacyMode().analyze();
    expect(violations.filter(item => item.impact === 'serious' || item.impact === 'critical')).toEqual([]);
  }
}

test('Compress shows an estimate and downloads a smaller PDF', async ({ page }, info) => {
  await open(page, 'image-heavy');
  await select(page, 'Compress');
  await chooseOption(page.getByLabel('Compression preset', { exact: true }), 'custom');
  await page.getByLabel('Image DPI cap', { exact: true }).fill('120');
  await page.getByLabel('JPEG quality', { exact: true }).fill('65');
  await page.getByLabel('Grayscale images', { exact: true }).check();
  await page.getByLabel('Fast web view', { exact: true }).check();
  const panel = page.getByRole('tabpanel', { name: 'Compress' });
  await expect(panel.locator('[data-preset]')).toHaveText(Array.from({ length: 4 }, () => /^≈ .+ \(−[\d.]+%\)$/), { timeout: 25_000 });
  const bytesFor = async (preset: string) => Number(await panel.locator(`[data-preset="${preset}"]`).getAttribute('data-bytes'));
  const [light, balanced, strong, custom] = await Promise.all(['light', 'balanced', 'strong', 'custom'].map(bytesFor));
  expect(light).toBeGreaterThan(balanced);
  expect(balanced).toBeGreaterThan(strong);
  const bytes = await exportPdf(page, 'Compress PDF');
  console.log(`PDF compression estimate ${custom} bytes, output ${bytes.length} bytes`);
  expect(Math.abs(bytes.length - custom) / custom).toBeLessThanOrEqual(.1);
  expect(bytes.length).toBeLessThan(100_000);
  expect(bytes.subarray(0, 1000).includes('/Linearized')).toBe(true);
  await expect(sizeResult(page)).toHaveText(/MB → .+% smaller/);
  await expect(sizeResult(page)).not.toContainText('100% smaller');
  await auditThemes(page, info);
  await action(page, 'Undo');
  await expect(sizeResult(page)).toHaveCount(0);
});

test('Compress summarizes similar estimates for a text-only PDF', async ({ page }) => {
  await open(page, 'convert-columns');
  await select(page, 'Compress');
  const panel = page.getByRole('tabpanel', { name: 'Compress' });
  await expect(panel.getByRole('status', { name: 'Compression estimates' })).toHaveText(
    /^This PDF is mostly text and vector graphics, so all presets give about the same result: ≈ .+ \((?:−[\d.]+|0)%\)\. Presets make a bigger difference on PDFs with photos or scans\.$/,
    { timeout: 25_000 },
  );
  await expect(panel.locator('[data-preset]')).toHaveCount(0);
  const preset = panel.getByRole('combobox', { name: 'Compression preset' });
  await expect(preset).toBeEnabled();
  await chooseOption(preset, 'custom');
  await expect(panel.getByRole('status', { name: 'Compression estimates' })).toContainText('all presets give about the same result');
  await expect(panel.locator('[data-preset]')).toHaveCount(1);
  await expect(panel.locator('[data-preset="custom"][data-bytes]')).toBeVisible();
});

test('uses the exact original PDF size and bytes until metadata removal is enabled', async ({ page }) => {
  const original = await readFile(fixturePath('pdf/mixed.pdf'));
  await open(page, 'mixed');
  const output = page.getByRole('region', { name: 'Export' });
  await expect(output.locator('.export-summary')).toHaveText(`This file: PDF · 4 pages · ${formatBytes(original.length)}`);
  expect((await exportPdf(page, 'Export PDF')).equals(original)).toBe(true);

  await page.getByRole('checkbox', { name: 'Remove PDF metadata' }).check();
  const stripped = await exportPdf(page, 'Export PDF');
  const pdf = await PDFDocument.load(stripped, { updateMetadata: false });
  expect(pdf.getPageCount()).toBe(4);
  expect(pdf.getTitle()).toBeUndefined();
});

test('Protect and Unlock use a local password and keep protected exports encrypted', async ({ page, context, baseURL }, info) => {
  const origin = new URL(baseURL!).origin;
  const password = 'fixture-only-passphrase!';
  const violations = new Set<string>();
  const assets = new Set<string>();
  function check(request: Request) {
    const url = new URL(request.url());
    if (url.protocol === 'blob:') return false;
    assets.add(url.pathname);
    const invalid = url.origin !== origin || request.method() !== 'GET' || request.postDataBuffer() !== null ||
      !(['/pdf/', '/manifest.webmanifest'].includes(url.pathname) || /^\/(?:_next|_filekit\/[a-f0-9]{20}\/workers|fonts|brand)\//.test(url.pathname)) ||
      /(?:mixed|form)\.pdf|fixture-only-passphrase|bad-password/i.test(decodeURI(url.href));
    if (invalid) violations.add(url.href);
    return invalid;
  }
  context.on('request', check);
  await context.route('**/*', route => check(route.request()) ? route.abort() : route.continue());
  await open(page, 'mixed');
  const version = await page.locator('meta[name="filekit-build"]').getAttribute('content');
  const codec = `/_filekit/${version}/workers/pdf/qpdf.wasm`;
  await page.getByLabel('Remove PDF metadata', { exact: true }).check();
  await select(page, 'Protect');
  await page.getByLabel('Open password', { exact: true }).fill(password);
  await expect(page.getByText('Password strength · Strong')).toBeVisible();
  await page.getByLabel('Allow copying', { exact: true }).uncheck();
  expect(assets.has(codec)).toBe(false);
  await auditThemes(page, info);
  const protectedBytes = await exportPdf(page, 'Protect PDF');
  expect((await PDFDocument.load(protectedBytes, { ignoreEncryption: true })).isEncrypted).toBe(true);
  expect(assets.has(codec)).toBe(true);
  const repeat = await exportPdf(page, 'Export PDF');
  expect(repeat.equals(protectedBytes)).toBe(true);
  await page.getByLabel('PDF and image files').setInputFiles(fixturePath('pdf/form.pdf'));
  const files = page.getByRole('region', { name: 'Files' });
  await files.getByRole('button', { name: /^form\.pdf 1 page/ }).click();
  await page.getByLabel('Remove PDF metadata', { exact: true }).uncheck();
  await files.getByRole('button', { name: /^mixed\.pdf 4 pages/ }).click();
  await select(page, 'Unlock');
  await page.getByLabel('PDF password', { exact: true }).fill('bad-password');
  await action(page, 'Unlock PDF');
  await expect(page.getByRole('region', { name: 'Export' }).getByRole('alert')).toContainText('The password is incorrect.');
  await expect(page.getByLabel('PDF password', { exact: true })).toHaveValue('');
  await auditThemes(page, info);
  await page.getByLabel('PDF password', { exact: true }).fill(password);
  const unlocked = await exportPdf(page, 'Unlock PDF');
  const unlockedDoc = await PDFDocument.load(unlocked, { updateMetadata: false });
  expect(unlockedDoc.isEncrypted).toBe(false);
  expect(unlockedDoc.getTitle()).toBeUndefined();
  const reexported = await exportPdf(page, 'Export PDF');
  expect((await PDFDocument.load(reexported, { updateMetadata: false })).getTitle()).toBeUndefined();
  expect([...violations]).toEqual([]);
});

test('Watermark previews the current page and applies a page range', async ({ page }, info) => {
  await open(page, 'mixed');
  const canPreview = await page.getByRole('button', { name: 'Single page', exact: true }).isEnabled();
  await select(page, 'Watermark');
  const preview = page.getByRole('img', { name: 'Preview of page 1' });
  const original = canPreview ? await preview.getAttribute('src', { timeout: 15_000 }) : null;
  await page.getByLabel('Watermark text', { exact: true }).fill('For review');
  await page.getByLabel('Rotation (°)', { exact: true }).fill('0');
  await chooseOption(page.getByLabel('Apply to', { exact: true }), 'range');
  await page.getByLabel('Page range', { exact: true }).fill('1, 3');
  if (original) await expect(preview).not.toHaveAttribute('src', original);
  await auditThemes(page, info);
  await action(page, 'Apply watermark');
  const output = await exportPdf(page, 'Export PDF');
  const doc = await PDFDocument.load(output);
  expect(doc.getPages().map(item => item.node.Resources()?.lookup(PDFName.of('ExtGState'))?.toString().includes('/GS-')))
    .toEqual([true, undefined, true, undefined]);
});

test('Page numbers update the preview and export with the original page count', async ({ page }, info) => {
  await open(page, 'mixed');
  const canPreview = await page.getByRole('button', { name: 'Single page', exact: true }).isEnabled();
  await select(page, 'Page numbers');
  const preview = page.getByRole('img', { name: 'Preview of page 1' });
  const original = canPreview ? await preview.getAttribute('src', { timeout: 15_000 }) : null;
  await chooseOption(page.getByLabel('Position', { exact: true }), 'top-right');
  await chooseOption(page.getByLabel('Number format', { exact: true }), 'page-total');
  await page.getByLabel('Start number', { exact: true }).fill('7');
  if (original) await expect(preview).not.toHaveAttribute('src', original);
  await auditThemes(page, info);
  await action(page, 'Apply page numbers');
  const output = await exportPdf(page, 'Export PDF');
  expect((await PDFDocument.load(output)).getPageCount()).toBe(4);
});

test('Metadata reads, edits and removes document details through export', async ({ page }, info) => {
  await open(page, 'mixed');
  await select(page, 'Metadata');
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('Page samples');
  await expect(page.getByLabel('Author', { exact: true })).toHaveValue('FileKit');
  await page.getByLabel('Author', { exact: true }).fill('Fixture editor');
  await page.getByLabel('Creation date', { exact: true }).fill('2026-12-01');
  await auditThemes(page, info);
  await action(page, 'Apply metadata');
  let output = await exportPdf(page, 'Export PDF');
  let doc = await PDFDocument.load(output, { updateMetadata: false });
  expect(doc.getAuthor()).toBe('Fixture editor');
  expect(doc.getCreationDate()?.toISOString()).toBe('2026-12-01T00:00:00.000Z');
  await action(page, 'Remove all metadata');
  output = await exportPdf(page, 'Export PDF');
  doc = await PDFDocument.load(output, { updateMetadata: false });
  expect(doc.context.trailerInfo.Info).toBeUndefined();
  expect(doc.catalog.has(PDFName.of('Metadata'))).toBe(false);
});

import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { ALL_FORMATS, BufferSource, Input } from 'mediabunny';
import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';
import { chooseOption, downloadAfter, downloadResult, fixturePath, pick, selectFormat, toolTab, waitForImage } from './helpers';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function openWorkspace(page: Page, path: string, heading: string) {
  expect((await page.goto(path))?.status()).toBe(200);
  await expect(page.getByRole('heading', { name: heading, level: 1, exact: true })).toBeVisible();
}

async function exportFile(page: Page, name: string) {
  const action = button(page, name);
  await expect(action).toBeEnabled({ timeout: 20_000 });
  const download = await downloadAfter(page, () => action.click());
  return readFile(await download.path());
}

async function mediaDuration(bytes: Buffer) {
  const input = new Input({ formats: ALL_FORMATS, source: new BufferSource(bytes) });
  try {
    return await input.computeDuration();
  } finally {
    input.dispose();
  }
}

test.describe('desktop export smoke', () => {
  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== 'desktop-chromium', 'Required desktop smoke lane');
    test.setTimeout(45_000);
  });

  test('home opens and links to all six workspaces', async ({ page }) => {
    await openWorkspace(page, '/', 'File tools that run on your device.');
    for (const [path, name] of [['images', 'Images'], ['pdf', 'PDF'], ['audio', 'Audio'], ['video', 'Video'], ['social', 'Social'], ['data', 'Data']]) {
      const link = page.getByRole('link', { name, exact: true }).filter({
        has: page.getByRole('heading', { name, exact: true, level: 2 }),
      });
      await expect(link).toHaveAttribute('href', `/${path}/`);
    }
  });

  test('Images converts a JPEG to PNG', async ({ page }) => {
    await openWorkspace(page, '/images/', 'Private image tools');
    await pick(page, 'oriented.jpg');
    await waitForImage(page, 'oriented.jpg');
    await selectFormat(page, 'PNG');
    const result = await downloadResult(page, 'Export image');
    expect(result.name).toBe('oriented.png');
    const image = await sharp(result.bytes).metadata();
    expect(image.format).toBe('png');
    expect(image.width).toBeGreaterThan(0);
  });

  test('PDF exports a rotated page', async ({ page }) => {
    await openWorkspace(page, '/pdf/', 'Private PDF tools');
    await page.getByLabel('PDF and image files').setInputFiles(fixturePath('pdf/mixed.pdf'));
    await button(page, 'Page 1').click();
    await button(page, 'Rotate right').click();
    const pdf = await PDFDocument.load(await exportFile(page, 'Export PDF'));
    expect(pdf.getPage(0).getRotation().angle).toBe(90);
  });

  test('Audio exports a one-second selection', async ({ page }) => {
    await openWorkspace(page, '/audio/', 'Private audio tools');
    await page.getByLabel('Audio and video files').setInputFiles(fixturePath('audio/tone.wav'));
    await expect(button(page, 'Export audio')).toBeEnabled({ timeout: 20_000 });
    await toolTab(page, 'Trim & cut').click();
    await page.getByLabel('Start time', { exact: true }).fill('0.25');
    await page.getByLabel('End time', { exact: true }).fill('1.25');
    await button(page, 'Keep selection').click();
    expect(await mediaDuration(await exportFile(page, 'Export audio'))).toBeCloseTo(1, 1);
  });

  test('Video exports a two-second selection', async ({ page }) => {
    await openWorkspace(page, '/video/', 'Private video tools');
    await page.getByLabel('Video files').setInputFiles(fixturePath('video/bars.mp4'));
    await expect(button(page, 'Export video')).toBeEnabled({ timeout: 20_000 });
    await toolTab(page, 'Trim & cut').click();
    await chooseOption(page.getByLabel('Trim method', { exact: true }), 'fast');
    const end = page.getByRole('slider', { name: 'End of selection', exact: true });
    await end.press('Home');
    await end.press('Shift+ArrowRight');
    await end.press('Shift+ArrowRight');
    await end.press('ArrowLeft');
    await button(page, 'Apply trim').click();
    await expect(button(page, 'Undo video edit')).toBeEnabled();
    expect(await mediaDuration(await exportFile(page, 'Export video'))).toBeCloseTo(2, 0);
  });
});

test('the static export omits the background model benchmark', async ({ page }) => {
  const response = await page.goto('/dev/bg-bench');

  expect(response?.status()).toBe(404);
});

test('the static export serves the background model license notices', async ({ page }) => {
  await page.goto('/about/licenses');
  await expect(page.getByRole('heading', { name: 'Licenses' })).toBeVisible();
  const href = await page.getByRole('link', { name: /BiRefNet Full/ }).getAttribute('href');
  const license = await page.request.get(href!);
  expect(license.ok()).toBe(true);
  expect(await license.text()).toContain('Permission is hereby granted');
});

test('static pages and same-origin assets support shared WASM memory', async ({ page, request }) => {
  for (const path of ['/', '/images/', '/about/licenses/']) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    if (path === '/') await expect(page.getByRole('heading', { name: 'File tools that run on your device.', level: 1 })).toBeVisible();
    expect(response?.headers()).toMatchObject({
      'cross-origin-opener-policy': 'same-origin',
      'cross-origin-embedder-policy': 'require-corp',
    });
    expect(await page.evaluate(() => ({
      isolated: crossOriginIsolated,
      shared: typeof SharedArrayBuffer,
    }))).toEqual({ isolated: true, shared: 'function' });
  }
  const version = await page.locator('meta[name="filekit-build"]').getAttribute('content');
  expect(version).toMatch(/^[a-f0-9]{20}$/);
  const workerPath = `/_filekit/${version}/workers/image.worker.js`;
  const workerHeaders = (await request.get(workerPath)).headers();
  const validators: Record<string, string> = {};
  if (workerHeaders.etag) validators['If-None-Match'] = workerHeaders.etag;
  if (workerHeaders['last-modified']) validators['If-Modified-Since'] = workerHeaders['last-modified'];
  const worker = await request.get(workerPath, { headers: validators });
  expect(worker.headers()).toMatchObject({
    'cross-origin-embedder-policy': 'require-corp',
    'cross-origin-resource-policy': 'same-origin',
  });
  const font = await request.get('/fonts/InterVariable.woff2');
  expect(font.headers()).toMatchObject({ 'cross-origin-resource-policy': 'same-origin' });
  expect(await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].some(face => face.family === 'Inter' && face.status === 'loaded');
  })).toBe(true);
});

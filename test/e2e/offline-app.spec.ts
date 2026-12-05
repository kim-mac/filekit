import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { ALL_FORMATS, BufferSource, Input } from 'mediabunny';
import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';
import { chooseOption, downloadResult, fixturePath, pick, selectFormat, toolTab, waitForFonts, waitForImage } from './helpers';

test.use({ serviceWorkers: 'allow' });
test.describe.configure({ timeout: 90_000 });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function waitForOffline(page: Page) {
  await button(page, 'Files stay on this device').click();
  const privacy = page.getByRole('dialog', { name: 'File privacy' });
  for (const category of ['Images', 'PDF', 'Audio', 'Video']) {
    await expect(privacy.getByText(`${category} · Offline ready`, { exact: true })).toBeVisible({ timeout: 45_000 });
  }
  await page.keyboard.press('Escape');
  await expect(privacy).toBeHidden();
  expect(await page.evaluate(() => crossOriginIsolated && Boolean(navigator.serviceWorker.controller))).toBe(true);
}

async function save(page: Page, name: string, immediate = false) {
  await expect(button(page, name)).toBeEnabled({ timeout: 30_000 });
  if (!immediate) await button(page, name).click();
  const link = page.getByRole('link', { name: 'Save to device', exact: true });
  if (!immediate) await expect(link).toBeVisible({ timeout: 30_000 });
  const [download] = await Promise.all([page.waitForEvent('download'), (immediate ? button(page, name) : link).click()]);
  return readFile((await download.path())!);
}

test('installs a valid manifest and processes four categories from the offline shell', async ({ page, context, request, browserName }, info) => {
  test.skip(browserName !== 'chromium', 'Exercise offline navigation and downloads in desktop and Android Chromium.');
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  expect(manifest).toMatchObject({ name: 'FileKit', display: 'standalone', start_url: '/', scope: '/' });
  for (const size of [192, 512]) {
    const icon = manifest.icons.find((item: { sizes: string; purpose: string }) => item.sizes === `${size}x${size}` && item.purpose !== 'maskable');
    expect(icon).toBeTruthy();
    const bytes = await (await request.get(icon.src)).body();
    expect(await sharp(bytes).metadata()).toMatchObject({ width: size, height: size });
  }
  const violations: string[] = [];
  context.on('request', req => {
    if (!req.url().startsWith('http')) return;
    if (!req.url().startsWith(info.project.use.baseURL + '/') || req.method() !== 'GET' || req.postData() ||
        /oriented\.jpg|mixed\.pdf|tone\.wav|bars\.mp4|person-urban\.jpg/.test(req.url())) violations.push(req.url());
  });
  await page.goto('/');
  await waitForOffline(page);
  await context.setOffline(true);

  await test.step('Images crop and convert to PNG', async () => {
    await page.goto('/images/');
    expect(await page.evaluate(() => crossOriginIsolated && !navigator.onLine)).toBe(true);
    await pick(page, 'oriented.jpg');
    await waitForImage(page, 'oriented.jpg');
    await toolTab(page, 'Crop').click();
    await page.getByRole('radio', { name: '1:1', exact: true }).check();
    await button(page, 'Apply crop').click();
    await selectFormat(page, 'PNG');
    const metadata = await sharp((await downloadResult(page, 'Export image')).bytes).metadata();
    expect(metadata.format).toBe('png');
    expect(metadata.width).toBe(metadata.height);
  });
  await test.step('PDF organize and export', async () => {
    await page.goto('/pdf/');
    expect(await page.evaluate(() => crossOriginIsolated)).toBe(true);
    await page.getByLabel('PDF and image files').setInputFiles(fixturePath('pdf/mixed.pdf'));
    await expect(button(page, 'Page 1')).toBeVisible({ timeout: 20_000 });
    await button(page, 'Page 1').click();
    await button(page, 'Rotate right').click();
    const result = await PDFDocument.load(await save(page, 'Export PDF', true));
    expect(result.getPage(0).getRotation().angle).toBe(90);
  });
  await test.step('Audio trim and export', async () => {
    await page.goto('/audio/');
    await page.getByLabel('Audio and video files').setInputFiles(fixturePath('audio/tone.wav'));
    await expect(button(page, 'Export audio')).toBeEnabled({ timeout: 20_000 });
    await toolTab(page, 'Trim & cut').click();
    await page.getByLabel('Start time', { exact: true }).fill('0.25');
    await page.getByLabel('End time', { exact: true }).fill('1.25');
    await button(page, 'Keep selection').click();
    const input = new Input({ formats: ALL_FORMATS, source: new BufferSource(await save(page, 'Export audio')) });
    try { expect(await input.computeDuration()).toBeCloseTo(1, 1); }
    finally { input.dispose(); }
  });
  await test.step('Video fast trim and export', async () => {
    await page.goto('/video/');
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
    const input = new Input({ formats: ALL_FORMATS, source: new BufferSource(await save(page, 'Export video')) });
    try { expect(await input.computeDuration()).toBeCloseTo(2, 0); }
    finally { input.dispose(); }
  });
  expect(violations).toEqual([]);
});

test('an uncached model explains the download and a used model runs offline', async ({ page, context, browserName, isMobile }) => {
  test.skip(browserName !== 'chromium' || isMobile, 'Run model download and offline reuse once in Chromium.');
  await page.goto('/images/');
  await waitForOffline(page);
  await pick(page, 'bg/person-urban.jpg');
  await waitForImage(page, 'person-urban.jpg');
  await toolTab(page, 'Blur').click();
  await context.setOffline(true);
  await button(page, 'Detect faces').click();
  await expect(page.getByRole('alert').filter({ hasText: /needs a one-time download. Connect to the internet and try again/ })).toBeVisible();
  await context.setOffline(false);
  await button(page, 'Retry').click();
  await expect(page.getByText('1 face detected.', { exact: true })).toBeVisible({ timeout: 25_000 });
  await context.setOffline(true);
  await page.reload();
  await pick(page, 'bg/person-urban.jpg');
  await waitForImage(page, 'person-urban.jpg');
  await toolTab(page, 'Blur').click();
  await button(page, 'Detect faces').click();
  await expect(page.getByText('1 face detected.', { exact: true })).toBeVisible({ timeout: 25_000 });
});

test('prompts to reload after a new service worker build', async ({ page, baseURL, browserName, isMobile }) => {
  test.skip(browserName !== 'chromium' || isMobile, 'Run the deployment update once in desktop Chromium.');
  let redeployed = false;
  const server = createServer(async (request, response) => {
    try {
      const upstream = await fetch(new URL(request.url!, baseURL));
      for (const header of ['content-type', 'cross-origin-opener-policy', 'cross-origin-embedder-policy', 'cross-origin-resource-policy']) {
        const value = upstream.headers.get(header);
        if (value) response.setHeader(header, value);
      }
      response.statusCode = upstream.status;
      if (request.url === '/sw.js' && redeployed) {
        response.end((await upstream.text()).replace(/"version":"[a-f0-9]+"/, '"version":"test-redeployment"'));
      } else response.end(Buffer.from(await upstream.arrayBuffer()));
    } catch {
      response.writeHead(502).end();
    }
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Cannot determine test deployment URL.');
    await page.goto(`http://127.0.0.1:${address.port}/`);
    await waitForOffline(page);
    redeployed = true;
    await page.evaluate(async () => (await navigator.serviceWorker.ready).update().then(() => {}));
    await expect(page.getByText('Update available', { exact: true })).toBeVisible({ timeout: 45_000 });
    await Promise.all([page.waitForEvent('load'), button(page, 'Reload').click()]);
    await waitForOffline(page);
    await expect(page.getByText('Update available', { exact: true })).toHaveCount(0);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

test('shows Add to Home Screen instructions on iPhone', async ({ page }, info) => {
  test.skip(info.project.name !== 'iphone-webkit', 'Use the iPhone Safari profile for the installation instructions.');
  await page.goto('/');
  await button(page, 'Files stay on this device').click();
  await button(page, 'Install FileKit').click();
  const dialog = page.getByRole('dialog', { name: 'Install FileKit' });
  await expect(dialog.getByText(/tap Share, then Add to Home Screen/)).toBeVisible();
  if (process.env.FILEKIT_LAUNCH_SCREENSHOTS === '1') {
    await mkdir('docs/screenshots/task-24', { recursive: true });
    await waitForFonts(page);
    await page.screenshot({ path: 'docs/screenshots/task-24/install-filekit.png' });
  }
});

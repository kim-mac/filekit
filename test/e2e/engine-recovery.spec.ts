import { mkdir } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { chooseOption, fileRow, fixturePath, pick, toolTab, waitForFonts, waitForImage } from './helpers';

test.use({ serviceWorkers: 'block' });
test.skip(({ browserName, isMobile }) => browserName !== 'chromium' || isMobile, 'Inject network failures in desktop Chromium.');

const engines = [
  { name: 'image', path: '/images/', asset: /\/workers\/squoosh_png_bg-[\w]+\.wasm$/, label: 'Image files', file: 'oriented.png', result: 'Export image' },
  { name: 'PDF', path: '/pdf/', asset: /\/workers\/render-[\w]+\.js(?:\?.*)?$/, label: 'PDF and image files', file: 'pdf/mixed.pdf', result: 'Export PDF' },
  { name: 'Audio', path: '/audio/', asset: /\/workers\/audio\.worker\.js$/, label: 'Audio and video files', file: 'audio/tone.wav', result: 'Export audio' },
  { name: 'Video', path: '/video/', asset: /\/workers\/video\.worker\.js$/, label: 'Video files', file: 'video/bars.mp4', result: 'Export video' },
] as const;

for (const engine of engines) {
  for (const persistent of [false, true]) {
    test(`${engine.name} ${persistent ? 'offers a retry after three failures' : 'recovers from two transient failures'}`, async ({ context, page }) => {
      await context.route('**/workers/core-engines.json', route => route.abort());
      let failures = 0;
      let budget = persistent ? 3 : 2;
      await context.route(engine.asset, route => {
        if (!budget) return route.continue();
        failures++;
        budget--;
        return route.abort();
      });
      await page.goto(engine.path);
      await page.getByLabel(engine.label, { exact: true }).setInputFiles(fixturePath(engine.file));
      if (persistent) {
        const tile = fileRow(page, engine.file.split('/').at(-1)!);
        await expect(tile.getByRole('alert')).toHaveText(`Couldn't load the ${engine.name} tools. Check your connection and try again.`);
        if (engine.name === 'PDF' && process.env.FILEKIT_LAUNCH_SCREENSHOTS === '1') {
          await mkdir('docs/screenshots/task-24', { recursive: true });
          await waitForFonts(page);
          await page.getByRole('region', { name: 'Files', exact: true }).screenshot({ path: 'docs/screenshots/task-24/pdf-retry.png' });
        }
        await tile.getByRole('button', { name: 'Retry', exact: true }).click();
      }
      await expect(page.getByRole('button', { name: engine.result, exact: true })).toBeEnabled({ timeout: 20_000 });
      expect(failures).toBe(persistent ? 3 : 2);
      await expect(page.getByText(/dynamically imported module|\/workers\/render-/)).toHaveCount(0);
    });
  }
}

test('prefetches each category worker without downloading optional models', async ({ context, page }) => {
  const models: string[] = [];
  context.on('request', request => {
    if (/\/(?:bg-models|upscale-models|face-models)\/|\.traineddata$/.test(new URL(request.url()).pathname)) models.push(request.url());
  });
  for (const category of ['image', 'pdf', 'audio', 'video']) {
    await page.goto(`/${category === 'image' ? 'images' : category}/`);
    await expect(page.locator(`link[rel="prefetch"][href="/workers/${category}.worker.js"]`))
      .toHaveAttribute('fetchpriority', 'low');
  }
  expect(models).toEqual([]);
});

test('a failed tool panel module can load when the user retries', async ({ context, page }) => {
  await page.goto('/images/');
  await pick(page, 'transparent.png');
  await waitForImage(page, 'transparent.png');
  await expect(page.getByRole('spinbutton', { name: 'Width', exact: true })).toHaveValue('96');
  let blockedPath: string | undefined;
  let failures = 0;
  let blocking = true;
  await context.route('**/_next/static/chunks/*.js', route => {
    if (!blocking || route.request().resourceType() !== 'script') return route.continue();
    const path = new URL(route.request().url()).pathname;
    blockedPath ??= path;
    if (blockedPath !== path) return route.continue();
    failures++;
    return route.abort();
  });
  await toolTab(page, 'Upscale').click();
  await expect(page.getByRole('alert').filter({ hasText: /Couldn't load the image tools/ })).toBeVisible();
  expect(failures).toBeGreaterThanOrEqual(3);
  blocking = false;
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Graphics', exact: true })).toBeVisible();
});

test('a missing hashed PDF chunk offers Reload', async ({ context, page }) => {
  await context.route('**/workers/core-engines.json', route => route.abort());
  await context.route(engines[1].asset, route => route.fulfill({ status: 404 }));
  await page.goto('/pdf/');
  await page.getByLabel('PDF and image files').setInputFiles(fixturePath('pdf/mixed.pdf'));
  const tile = fileRow(page, 'mixed.pdf');
  await expect(tile.getByRole('alert')).toHaveText('FileKit was updated. Reload to continue.');
  await expect(tile.getByRole('button', { name: 'Retry', exact: true })).toHaveCount(0);
  if (process.env.FILEKIT_LAUNCH_SCREENSHOTS === '1') {
    await mkdir('docs/screenshots/task-24', { recursive: true });
    await waitForFonts(page);
    await page.getByRole('region', { name: 'Files', exact: true }).screenshot({ path: 'docs/screenshots/task-24/pdf-reload.png' });
  }
  await context.unroute(engines[1].asset);
  await Promise.all([page.waitForEvent('load'), tile.getByRole('button', { name: 'Reload', exact: true }).click()]);
  await page.getByLabel('PDF and image files').setInputFiles(fixturePath('pdf/mixed.pdf'));
  await expect(page.getByRole('button', { name: 'Export PDF', exact: true })).toBeEnabled();
});

for (const model of [
  { tool: 'Blur', button: 'Detect faces', asset: /\/face-models\/yunet\.onnx$/, title: 'Face detection', success: /1 face detected/ },
  { tool: 'Upscale', button: 'Apply upscale', asset: /\/upscale-models\/chunks\//, title: 'Upscale', success: /Applied with Real-ESRGAN/ },
]) {
  test(`${model.title} retries a download and allows the same operation after recovery`, async ({ context, page }) => {
    let failures = 0;
    await context.route(model.asset, route => {
      if (failures === 3) return route.continue();
      failures++;
      return route.abort();
    });
    await page.goto('/images/');
    const name = model.tool === 'Blur' ? 'person-urban.jpg' : 'oriented.png';
    await pick(page, model.tool === 'Blur' ? `bg/${name}` : name);
    await waitForImage(page, name);
    await toolTab(page, model.tool).click();
    if (model.tool === 'Upscale') await page.getByRole('radio', { name: 'Graphics', exact: true }).check();
    await page.getByRole('button', { name: model.button, exact: true }).click();
    await expect(page.getByRole('alert').filter({ hasText: /Check your connection and try again/ })).toBeVisible();
    expect(failures).toBe(3);
    await page.getByRole('button', { name: 'Retry', exact: true }).click();
    await expect(page.getByText(model.success)).toBeVisible({ timeout: 30_000 });
  });
}

test('OCR retries the language pack and makes the document searchable', async ({ context, page }) => {
  let failures = 0;
  await context.route(/\/workers\/pdf\/ocr\/.+\/eng\.traineddata$/, route => {
    if (failures === 3) return route.continue();
    failures++;
    return route.abort();
  });
  await page.goto('/pdf/');
  await page.getByLabel('PDF and image files').setInputFiles(fixturePath('pdf/ocr-scan.pdf'));
  await expect(page.getByRole('button', { name: 'Page 1', exact: true })).toBeVisible();
  await toolTab(page, 'OCR').click();
  await chooseOption(page.getByLabel('OCR quality', { exact: true }), 'fast');
  await page.getByRole('button', { name: 'Make searchable', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: /Couldn't load the OCR tools/ })).toBeVisible();
  expect(failures).toBe(3);
  const saved = page.waitForEvent('download', { timeout: 35_000 });
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  expect((await saved).suggestedFilename()).toBe('ocr-scan-searchable.pdf');
});

test('background removal can restart after the worker fails to load', async ({ context, page }) => {
  test.skip(process.env.FILEKIT_BG_E2E !== '1', 'Uses the staged background model.');
  test.setTimeout(120_000);
  await page.addInitScript(() => localStorage.setItem('filekit-bg-lite-until', String(Date.now() + 60_000)));
  let failures = 0;
  await context.route('**/workers/background.worker.js', route => {
    if (failures === 3) return route.continue();
    failures++;
    return route.abort();
  });
  await page.goto('/images/');
  await pick(page, 'bg/person-urban.jpg');
  await waitForImage(page, 'person-urban.jpg');
  await toolTab(page, 'Remove background').click();
  await page.getByRole('button', { name: 'Apply remove background', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: /Couldn't load the background removal tools/ })).toBeVisible();
  expect(failures).toBe(3);
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(page.getByText(/Model used: Fast/)).toBeVisible({ timeout: 70_000 });
});

test('the Audio MP3 encoder can recover from a failed lazy import', async ({ context, page }) => {
  let failures = 0;
  await context.route(/\/workers\/mp3-encode-[\w]+\.js(?:\?.*)?$/, route => {
    if (failures === 3) return route.continue();
    failures++;
    return route.abort();
  });
  await page.goto('/audio/');
  await page.getByLabel('Audio and video files').setInputFiles(fixturePath('audio/tone.wav'));
  const exportAudio = page.getByRole('button', { name: 'Export audio', exact: true });
  await expect(exportAudio).toBeEnabled();
  await chooseOption(page.getByLabel('Output format', { exact: true }), 'mp3');
  await exportAudio.click();
  await expect(page.getByRole('alert').filter({ hasText: /Couldn't load the Audio tools/ })).toBeVisible();
  expect(failures).toBe(3);
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Save to device' })).toBeVisible({ timeout: 25_000 });
});

test('the PDF editor retries a failed PDFium download', async ({ context, page }) => {
  let failures = 0;
  await context.route('**/workers/pdf/embedpdf-3.4.0.wasm', route => {
    if (failures === 3) return route.continue();
    failures++;
    return route.abort();
  });
  await page.goto('/pdf/');
  await page.getByLabel('PDF and image files').setInputFiles(fixturePath('pdf/mixed.pdf'));
  await expect(page.getByRole('button', { name: 'Page 1', exact: true })).toBeVisible();
  await toolTab(page, 'Edit').click();
  await expect(page.getByRole('alert').filter({ hasText: /Couldn't load the PDF tools/ })).toBeVisible();
  expect(failures).toBe(3);
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Done editing', exact: true })).toBeVisible({ timeout: 25_000 });
  await expect(page.getByRole('button', { name: 'Export PDF', exact: true })).toBeEnabled({ timeout: 25_000 });
});

test('Protect retries its WASM download and asks for the password again after failure', async ({ context, page }) => {
  let failures = 0;
  await context.route('**/workers/pdf/qpdf.wasm', route => {
    if (failures === 3) return route.continue();
    failures++;
    return route.abort();
  });
  await page.goto('/pdf/');
  await page.getByLabel('PDF and image files').setInputFiles(fixturePath('pdf/mixed.pdf'));
  await expect(page.getByRole('button', { name: 'Page 1', exact: true })).toBeVisible();
  await toolTab(page, 'Protect').click();
  const password = page.getByLabel('Open password', { exact: true });
  const protect = page.getByRole('button', { name: 'Protect PDF', exact: true });
  await password.fill('fixture-only-passphrase!');
  await protect.click();
  await expect(page.getByRole('alert').filter({ hasText: /Couldn't load the PDF tools/ })).toBeVisible();
  expect(failures).toBe(3);
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(password).toBeFocused();
  await expect(password).toHaveValue('');
  await password.fill('fixture-only-passphrase!');
  const saved = page.waitForEvent('download');
  await protect.click();
  expect((await saved).suggestedFilename()).toBe('mixed.pdf');
});

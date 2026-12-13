import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { ALL_FORMATS, BufferSource, Input } from 'mediabunny';
import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';
import { chooseOption, downloadAfter, downloadResult, fixturePath, pick, selectFormat, toolTab, waitForFonts, waitForImage } from './helpers';

test.use({ serviceWorkers: 'allow' });
test.describe.configure({ timeout: 90_000 });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function waitForOffline(page: Page) {
  await button(page, 'Files stay on this device').click();
  const privacy = page.getByRole('dialog', { name: 'File privacy' });
  for (const category of ['Images', 'PDF', 'Audio', 'Video', 'Social']) {
    await expect(privacy.getByText(`${category} · Offline ready`, { exact: true })).toBeVisible({ timeout: 45_000 });
  }
  await page.keyboard.press('Escape');
  await expect(privacy).toBeHidden();
  expect(await page.evaluate(() => crossOriginIsolated && Boolean(navigator.serviceWorker.controller))).toBe(true);
}

async function save(page: Page, name: string) {
  await expect(button(page, name)).toBeEnabled({ timeout: 30_000 });
  const download = await downloadAfter(page, () => button(page, name).click());
  return readFile((await download.path())!);
}

test('installs a valid manifest and processes five categories from the offline shell', async ({ page, context, request, browserName }, info) => {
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
  for (const mode of ['light', 'dark']) {
    expect(await page.evaluate(async url => (await fetch(url)).ok, `/brand/${mode}/icon-64.png`)).toBe(true);
  }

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
    const result = await PDFDocument.load(await save(page, 'Export PDF'));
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
  await test.step('Social deep link and export', async () => {
    await page.goto('/social/?platform=youtube&tool=thumbnail');
    await expect(toolTab(page, 'Thumbnail')).toHaveAttribute('aria-selected', 'true');
    await page.getByLabel('Social image files').setInputFiles(fixturePath('oriented.jpg'));
    expect(await sharp(await save(page, 'Export image')).metadata()).toMatchObject({ width: 1280, height: 720 });
    await page.goto('/tools/instagram-grid-maker/');
    await expect(toolTab(page, 'Split grid')).toHaveAttribute('aria-selected', 'true');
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

const oldVersion = 'aaaaaaaaaaaaaaaaaaaa';
const legacyWorker = `
  self.addEventListener('install', event => event.waitUntil(caches.open('filekit-shell-legacy').then(cache =>
    cache.put('/workers/image.worker.js', new Response('throw new Error("Unknown image tool");', {
      headers: { 'Content-Type': 'text/javascript' }
    })))));
  self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
  self.addEventListener('message', event => {
    if (event.data === 'filekit-offline-status') event.ports[0].postMessage({ ready: true, models: [] });
  });
  self.addEventListener('fetch', event => {
    const { pathname } = new URL(event.request.url);
    if (pathname === '/workers/image.worker.js') {
      event.respondWith(caches.match(pathname));
    }
  });
`;

async function deployments(baseURL: string, legacy = false, staleHeaders = false) {
  const version = (await fetch(new URL('/', baseURL))).headers.get('X-FileKit-Build')!;
  let redeployed = false;
  const server = createServer(async (request, response) => {
    try {
      if (!redeployed && legacy && request.url === '/legacy-install/') {
        response.writeHead(200, { 'Content-Type': 'text/html' }).end(
          '<script>navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" })</script>');
        return;
      }
      if (!redeployed && legacy && request.url === '/sw.js') {
        response.writeHead(200, { 'Content-Type': 'text/javascript' }).end(legacyWorker);
        return;
      }
      const upstream = await fetch(new URL(request.url!.replace(`/_filekit/${oldVersion}/`, `/_filekit/${version}/`), baseURL));
      const stale = staleHeaders && !request.url!.endsWith('/') && !request.url!.endsWith('.txt') && request.url !== '/sw.js';
      for (const header of ['content-type', 'cross-origin-opener-policy', 'cross-origin-embedder-policy', 'cross-origin-resource-policy', 'x-filekit-build']) {
        const value = upstream.headers.get(header);
        if (value) response.setHeader(header, (!redeployed || stale) && header === 'x-filekit-build' ? oldVersion : value);
      }
      response.statusCode = upstream.status;
      if (request.url === '/sw.js' && !redeployed) {
        response.end((await upstream.text()).replace(`"version":"${version}"`, `"version":"${oldVersion}"`));
      } else if (upstream.headers.get('content-type')?.includes('text/html')) {
        let html = await upstream.text();
        if (!redeployed) html = html.replace(`content="${version}"`, `content="${oldVersion}"`);
        if (request.url === '/about/licenses/' && redeployed) html = html.replace('</head>', '<!-- edge-modified --></head>');
        response.end(html);
      } else {
        response.end(Buffer.from(await upstream.arrayBuffer()));
      }
    } catch {
      response.writeHead(502).end();
    }
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Cannot determine test deployment URL.');
  return {
    version,
    origin: `http://127.0.0.1:${address.port}`,
    deploy: () => { redeployed = true; },
    close: () => {
      server.closeAllConnections();
      return new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    },
  };
}

test('unchanged assets with stale build headers survive deployment and offline reloads', async ({ page, context, baseURL }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'One browser deployment check');
  const server = await deployments(baseURL!, false, true);
  const failures: string[] = [];
  page.on('requestfailed', req => failures.push(req.url() + ' ' + req.failure()?.errorText));
  page.on('response', res => { if (res.status() >= 400) failures.push(res.url() + ' ' + res.status()); });
  const build = page.locator('meta[name="filekit-build"]');
  async function checkPage() {
    await expect(build).toHaveAttribute('content', server.version);
    await expect(page.locator('.wordmark')).toHaveCSS('font-style', 'italic');
    await expect.poll(() => page.locator('.wordmark-mark:visible').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  }
  try {
    await page.goto(server.origin + '/');
    await waitForOffline(page);
    await expect(build).toHaveAttribute('content', oldVersion);
    await page.addInitScript(() => {
      sessionStorage.setItem('deployLoads', String(Number(sessionStorage.getItem('deployLoads')) + 1));
    });
    server.deploy();
    await page.reload({ waitUntil: 'commit' });
    // The first document is served through A. Activation of B reloads it.
    await expect(build).toHaveAttribute('content', server.version);
    await page.waitForFunction(() => Number(sessionStorage.getItem('deployLoads')) >= 2, undefined, { timeout: 45_000 });
    await page.waitForLoadState();
    const activeVersion = await page.evaluate(() => new Promise(resolve => {
      const channel = new MessageChannel();
      channel.port1.onmessage = event => resolve(event.data.version);
      navigator.serviceWorker.controller!.postMessage('filekit-offline-status', [channel.port2]);
    }));
    expect(activeVersion).toBe(server.version);
    await waitForOffline(page);
    for (const path of ['/', '/images/', '/pdf/', '/social/']) {
      // Let category worker preloads finish before navigating away.
      await page.goto(server.origin + path, { waitUntil: 'networkidle' });
      await checkPage();
    }
    expect(failures).toEqual([]);
    await context.setOffline(true);
    for (const path of ['/', '/images/']) {
      await page.goto(server.origin + path);
      await page.reload();
      await checkPage();
    }
  } finally {
    await server.close();
  }
});

test('upgrades a legacy controller once and runs Beautify with the new release’s worker and WASM', async ({ page, context, baseURL, browserName, isMobile }) => {
  test.skip(browserName !== 'chromium' || isMobile, 'Run deployment updates once in desktop Chromium.');
  const server = await deployments(baseURL!, true);
  try {
    await page.addInitScript(() => {
      if (location.pathname === '/images/') {
        sessionStorage.setItem('imageLoads', String(Number(sessionStorage.getItem('imageLoads')) + 1));
      }
      const update = ServiceWorkerRegistration.prototype.update;
      ServiceWorkerRegistration.prototype.update = function () {
        sessionStorage.setItem('updates', String(Number(sessionStorage.getItem('updates')) + 1));
        return update.call(this);
      };
    });
    await page.goto(server.origin + '/legacy-install/');
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    expect(await page.evaluate(async () => (await (await fetch('/workers/image.worker.js')).text()).includes('Unknown image tool'))).toBe(true);

    server.deploy();
    await page.goto(server.origin + '/images/?tool=beautify', { waitUntil: 'commit' });
    await page.waitForFunction(() => Number(sessionStorage.getItem('imageLoads')) === 2, undefined, { timeout: 45_000 });
    await waitForOffline(page);
    expect(await page.evaluate(() => Number(sessionStorage.getItem('updates')))).toBeGreaterThan(0);
    const versions = await page.evaluate(async () => {
      const pageVersion = document.querySelector<HTMLMetaElement>('meta[name="filekit-build"]')?.content;
      const channel = new MessageChannel();
      const activeVersion = await new Promise<string>(resolve => {
        channel.port1.onmessage = event => { channel.port1.close(); resolve(event.data.version); };
        navigator.serviceWorker.controller!.postMessage('filekit-offline-status', [channel.port2]);
      });
      return { pageVersion, activeVersion };
    });
    expect(versions).toEqual({ pageVersion: server.version, activeVersion: server.version });
    await context.setOffline(true);
    const worker = page.waitForEvent('worker', { predicate: worker => worker.url().endsWith('/workers/image.worker.js') });
    const wasm = context.waitForEvent('request', { predicate: request => /\/workers\/squoosh_png[^/]*\.wasm$/.test(request.url()) });
    await pick(page, 'oriented.png');
    await waitForImage(page, 'oriented.png');
    await toolTab(page, 'Beautify').click();
    await chooseOption(page.getByRole('combobox', { name: 'Canvas size' }), 'square');
    await button(page, 'Apply beautify').click();
    const metadata = await sharp((await downloadResult(page, 'Export image')).bytes).metadata();
    expect(metadata).toMatchObject({ format: 'png', width: 2160, height: 2160 });
    expect((await worker).url()).toContain(`/_filekit/${server.version}/`);
    expect((await wasm).url()).toContain(`/_filekit/${server.version}/`);
    expect(await page.evaluate(() => Number(sessionStorage.getItem('imageLoads')))).toBe(2);
  } finally {
    await server.close();
  }
});

test('uses the existing update prompt while a file is open', async ({ page, baseURL, browserName, isMobile }) => {
  test.skip(browserName !== 'chromium' || isMobile, 'Run deployment updates once in desktop Chromium.');
  const server = await deployments(baseURL!);
  try {
    await page.goto(server.origin + '/images/');
    await waitForOffline(page);
    await pick(page, 'oriented.png');
    await waitForImage(page, 'oriented.png');
    server.deploy();
    await page.evaluate(async () => (await navigator.serviceWorker.ready).update().then(() => {}));
    await expect(page.getByText('Update available', { exact: true })).toBeVisible({ timeout: 45_000 });
    await expect(page.getByRole('img', { name: 'Preview of oriented.png' })).toBeVisible();
    await Promise.all([page.waitForEvent('load'), button(page, 'Reload').click()]);
    await waitForOffline(page);
    await expect(page.getByText('Update available', { exact: true })).toHaveCount(0);
  } finally {
    await server.close();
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

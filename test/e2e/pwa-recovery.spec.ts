import { createServer } from 'node:http';
import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'allow' });

const oldWorker = `
  self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
  self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
  self.addEventListener('fetch', event => {
    if (event.request.mode === 'navigate' && new URL(event.request.url).pathname !== '/about/licenses/') {
      event.respondWith(Response.error());
    }
  });
`;

test('an old worker can update and load a route outside the precache', async ({ page, baseURL, request }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'One browser deployment check');
  test.setTimeout(90_000);
  const newWorker = await (await request.get('/sw.js')).text();
  expect(newWorker.split('\n')[0]).not.toMatch(/"precache":\[[^\]]*"\/tools\/"/);
  let redeployed = false;
  const server = createServer(async (incoming, outgoing) => {
    try {
      if (incoming.url === '/sw.js') {
        outgoing.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-cache' });
        outgoing.end(redeployed ? newWorker : oldWorker);
      } else if (!redeployed && incoming.url === '/about/licenses/') {
        outgoing.writeHead(200, { 'Content-Type': 'text/html' });
        outgoing.end('<h1>Old licenses page</h1>');
      } else if (incoming.url === '/new-route/') {
        outgoing.writeHead(200, { 'Content-Type': 'text/html' })
          .end('<h1>New route</h1><script src="/_next/static/chunks/0future1234.js"></script>');
      } else if (incoming.url === '/_next/static/chunks/0future1234.js') {
        outgoing.writeHead(200, { 'Content-Type': 'text/javascript' })
          .end('document.documentElement.dataset.hydrated = "true";');
      } else if (incoming.url === '/old-link/') {
        outgoing.writeHead(302, { Location: '/new-route/' }).end();
      } else {
        const response = await fetch(new URL(incoming.url!, baseURL), { redirect: 'manual' });
        outgoing.statusCode = response.status;
        for (const header of ['content-type', 'location', 'cross-origin-opener-policy', 'cross-origin-embedder-policy']) {
          const value = response.headers.get(header);
          if (value) outgoing.setHeader(header, value);
        }
        outgoing.end(Buffer.from(await response.arrayBuffer()));
      }
    } catch {
      outgoing.writeHead(502).end();
    }
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Missing test server port');
    const origin = `http://127.0.0.1:${address.port}`;
    await page.goto(origin + '/about/licenses/');
    await expect(page.getByRole('heading', { name: 'Old licenses page' })).toBeVisible();
    await page.evaluate(() => navigator.serviceWorker.register('/sw.js'));
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    const blocked = await page.context().newPage();
    await expect(blocked.goto(origin + '/tools/')).rejects.toThrow(/ERR_FAILED/);
    await blocked.close();

    redeployed = true;
    await page.evaluate(async () => { await (await navigator.serviceWorker.ready).update(); });
    await page.waitForFunction(async () => Boolean((await navigator.serviceWorker.getRegistration())?.waiting),
      undefined, { timeout: 45_000 });
    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      const changed = new Promise<void>(resolve =>
        navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true }));
      registration.waiting!.postMessage('filekit-activate');
      await changed;
    });
    expect((await page.goto(origin + '/old-link/'))?.status()).toBe(200);
    await expect(page).toHaveURL(origin + '/new-route/');
    await expect(page.getByRole('heading', { name: 'New route' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-hydrated', 'true');
    expect((await page.goto(origin + '/new-route/?file=private.pdf'))?.status()).toBe(400);
    expect((await page.goto(origin + '/tools/'))?.status()).toBe(200);
    await expect(page.getByRole('heading', { name: 'FileKit tools' })).toBeVisible();
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

test('the alias cleanup updates without a prompt and moves the tab to the canonical host', async ({ page, baseURL, request }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'One browser deployment check');
  test.setTimeout(60_000);
  // Exercise the real cleanup worker on two loopback origins. Host policy is tested with
  // both production alias names in the unit suite.
  const worker = await (await request.get('/sw.js')).text();
  const cleanupWorker = worker.replace('"www.filekit.xyz"', '"localhost"')
    .replace('"https://filekit.xyz"', JSON.stringify(baseURL));
  expect(cleanupWorker).not.toBe(worker);
  let deployment = 'old';
  const server = createServer((incoming, outgoing) => {
    if (incoming.url === '/sw.js' && deployment === 'old') {
      outgoing.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-store' }).end(oldWorker);
    } else if (incoming.url === '/sw.js' && deployment === 'redirect') {
      outgoing.writeHead(301, { Location: baseURL + '/sw.js', 'Cache-Control': 'no-store' }).end();
    } else if (incoming.url === '/sw.js') {
      outgoing.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-store' }).end(cleanupWorker);
    } else {
      outgoing.writeHead(200, { 'Content-Type': 'text/html' }).end('<h1>Legacy alias</h1>');
    }
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Missing test server port');
    const alias = `http://localhost:${address.port}`;
    const path = '/about/licenses/?from=legacy#notices';
    await page.goto(alias + path);
    await page.evaluate(async () => {
      await navigator.serviceWorker.register('/sw.js');
      await caches.open('filekit-shell-old');
    });
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    deployment = 'redirect';
    await expect(page.evaluate(async () => { await (await navigator.serviceWorker.ready).update(); })).rejects.toThrow(/redirect/i);
    deployment = 'cleanup';
    await Promise.all([
      page.waitForURL(baseURL + path),
      page.evaluate(async () => { await (await navigator.serviceWorker.ready).update(); })
        .catch(error => { if (!String(error).includes('Execution context was destroyed')) throw error; }),
    ]);
    await expect(page.getByRole('heading', { name: 'Licenses', exact: true })).toBeVisible();
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), undefined, { timeout: 45_000 });
    expect((await page.goto('/tools/'))?.status()).toBe(200);
    await expect(page.getByRole('heading', { name: 'FileKit tools' })).toBeVisible();

    const aliasCheck = await page.context().newPage();
    await aliasCheck.goto(alias + path);
    expect(await aliasCheck.evaluate(async () => [
      (await navigator.serviceWorker.getRegistrations()).length, await caches.keys(),
    ])).toEqual([0, []]);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

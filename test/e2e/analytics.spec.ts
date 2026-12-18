import { expect, test } from '@playwright/test';
import { downloadResult, pick, waitForImage } from './helpers';

test('a missing analytics endpoint leaves navigation and image export working', async ({ page, baseURL }) => {
  const origin = 'https://filekit.xyz';
  const events: { origin?: string; referer?: string; body: Record<string, string> }[] = [];
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === 'https://source.example') {
      return route.fulfill({ contentType: 'text/html', body: '<a referrerpolicy="unsafe-url" href="https://filekit.xyz/">Start</a>' });
    }
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/api/t') {
      const { origin, referer } = request.headers();
      events.push({ origin, referer, body: request.postDataJSON() });
      return route.fulfill({ status: 404 });
    }
    const response = await route.fetch({ url: baseURL + url.pathname + url.search, maxRedirects: 0 });
    await route.fulfill({ response, headers: { ...response.headers(), 'referrer-policy': 'no-referrer' } });
  });
  await page.goto('https://source.example/private?q=hidden');
  await page.getByText('Start').click();
  await expect.poll(() => events.length).toBe(1);
  expect(events[0].origin).toBe(origin);
  expect(events[0].referer).toBeUndefined();
  expect(events[0].body.referrer).toBe('source.example');
  await page.getByRole('link', { name: 'Images', exact: true }).click();
  await pick(page, 'transparent.png');
  await waitForImage(page, 'transparent.png');
  expect((await downloadResult(page, 'Export image')).bytes.length).toBeGreaterThan(0);
  await expect.poll(() => events.map(event => event.body.type)).toEqual(['pageview', 'pageview', 'tool']);
  expect(events[1].body.path).toBe('/images/');
  expect(events[2].body.in).toBe('png');
  expect(JSON.stringify(events)).not.toContain('transparent');
});

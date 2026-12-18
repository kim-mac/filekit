import { afterEach, expect, test, vi } from 'vitest';
import { onRequest } from '../../functions/api/t';
import { pageview, trackExport } from '../../lib/analytics/client';

const origin = 'https://filekit.xyz';
const event = { type: 'pageview', path: '/images/', referrer: 'example.org', device: 'desktop', utm_source: 'news' };
const writeDataPoint = vi.fn();
const binding = { FILEKIT_EVENTS: { writeDataPoint }, ANALYTICS_SALT: 'test-only' };

afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); vi.useRealTimers(); });

async function post(body = JSON.stringify(event), headers = {}, env: Parameters<typeof onRequest>[0]['env'] = binding) {
  const request = Object.assign(new Request(origin + '/api/t', { method: 'POST', body,
    headers: { origin, 'user-agent': 'Browser', 'cf-connecting-ip': '192.0.2.1', ...headers } }), { cf: { country: 'US' } });
  const response = await onRequest({ request, env });
  expect(response.status).toBe(204);
  expect(response.body).toBeNull();
}

test('writes the ordered dimensions and rotates the visitor index at UTC midnight', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-01-01T23:59:59Z'));
  const body = JSON.stringify({ ...event, type: 'tool', category: 'image', tool: 'convert', in: 'jpg', out: 'png' });
  await post(body);
  await post(body);
  vi.advanceTimersByTime(1000);
  await post(body);
  const [a, b, c] = writeDataPoint.mock.calls.map(([point]) => point);
  expect(a).toEqual({ blobs: ['tool', '/images/', 'example.org', 'news', 'desktop', 'US', 'image', 'convert', 'jpg', 'png'],
    indexes: [expect.stringMatching(/^[a-f0-9]{32}$/)] });
  expect(b).toEqual(a);
  expect(c.indexes).not.toEqual(a.indexes);
});

test('drops invalid, oversized, cross-origin and bot requests', async () => {
  for (const extra of [{ name: 'private' }, { path: 'images' }, { path: '/?q=private' }, { referrer: 'example.org/path' },
    { type: 'tool' }, { device: 'phone' }, { utm_medium: 'private.pdf' }]) await post(JSON.stringify({ ...event, ...extra }));
  await post('{');
  await post(' '.repeat(1024) + JSON.stringify(event));
  await post(undefined, { origin: 'https://other.example' });
  await post(undefined, { origin: 'null', referer: origin });
  await post(undefined, { 'user-agent': 'Googlebot' });
  expect((await onRequest({ request: new Request(origin, { headers: { origin } }), env: binding })).status).toBe(204);
  expect(writeDataPoint).not.toHaveBeenCalled();
});

test('no binding skips writes, no salt skips only the index, binding errors stay silent', async () => {
  await post(undefined, {}, {});
  expect(writeDataPoint).not.toHaveBeenCalled();
  await post(undefined, {}, { FILEKIT_EVENTS: { writeDataPoint } });
  expect(writeDataPoint.mock.calls[0][0]).toEqual({ blobs: ['pageview', '/images/', 'example.org', 'news', 'desktop', 'US', '', '', '', ''] });
  writeDataPoint.mockImplementationOnce(() => { throw Error(); });
  await post();
});

function browser(overrides = {}, host = origin) {
  const sendBeacon = vi.fn(() => false);
  vi.stubGlobal('navigator', { onLine: true, sendBeacon, ...overrides });
  vi.stubGlobal('location', new URL(host + '/images/?utm_source=news&q=secret&utm_medium=private.pdf'));
  vi.stubGlobal('document', { referrer: 'https://example.org/private?secret' });
  vi.stubGlobal('innerWidth', 1200);
  return sendBeacon;
}

test('respects previews, offline and privacy controls', () => {
  for (const beacon of [() => browser({}, 'https://preview.pages.dev'), () => browser({}, 'http://localhost'),
    () => browser({ globalPrivacyControl: true }), () => browser({ doNotTrack: '1' }), () => browser({ onLine: false })]) {
    const send = beacon();
    pageview();
    trackExport('image', 'resize', 'private.jpg', 'private.png');
    expect(send).not.toHaveBeenCalled();
  }
});

test('only sends allowlisted data and never waits or retries on failure', async () => {
  const send = browser();
  expect(trackExport('image', 'resize', 'private.JPG', 'private.secret')).toBeUndefined();
  expect(send).toHaveBeenCalledExactlyOnceWith('/api/t', expect.any(Blob));
  const blob = (send.mock.calls[0] as unknown as [string, Blob])[1];
  expect(JSON.parse(await blob.text())).toEqual({ ...event, type: 'tool', category: 'image', tool: 'resize', in: 'jpg', out: 'unknown' });
  browser({ sendBeacon: undefined });
  pageview();
  browser({ sendBeacon: () => { throw Error(); } });
  pageview();
});

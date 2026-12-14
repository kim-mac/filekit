import { expect, it, vi } from 'vitest';
import { changedUrls, notifyIndexNow } from '../../scripts/indexnow.mjs';

it('IndexNow includes additions, changed dates and only redirected removals', () => {
  const sitemap = (items: string[]) => '<urlset>' + items.map(item => {
    const [path, date] = item.split(':');
    return '<url><loc>https://filekit.xyz/' + path + '/</loc><lastmod>' + date + '</lastmod></url>';
  }).join('') + '</urlset>';
  const before = sitemap(['same:1', 'updated:1', 'retired:1', 'other:1']);
  const after = sitemap(['same:1', 'updated:2', 'added:2']);
  const redirects = '/retired/ /same/ 301\n/other/ /same/ 302';
  expect(changedUrls(before, after, redirects)).toEqual(['updated', 'added', 'retired'].map(path => 'https://filekit.xyz/' + path + '/'));
  expect(changedUrls(after, after, redirects)).toEqual([]);
  expect(() => changedUrls('', after, redirects)).toThrow();
});

it('skips empty submissions and posts changed URLs only after the matching commit is live', async () => {
  const sha = 'a'.repeat(40);
  const key = 'b'.repeat(32);
  const urls = ['https://filekit.xyz/images/'];
  const live = (id: string) => new Response('<meta name="filekit-build" content="production-hash" data-commit="' + id + '">');
  const fetch = vi.fn().mockResolvedValueOnce(live('c'.repeat(40))).mockResolvedValueOnce(live(sha))
    .mockResolvedValueOnce(new Response(null, { status: 202 }));
  vi.stubGlobal('fetch', fetch);
  try {
    await notifyIndexNow([], key, sha);
    expect(fetch).not.toHaveBeenCalled();
    await notifyIndexNow(urls, key, sha, async () => {});
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(['https://filekit.xyz/', 'https://filekit.xyz/', 'https://api.indexnow.org/indexnow']);
    const request = fetch.mock.calls[2][1];
    expect(request.method).toBe('POST');
    expect(JSON.parse(request.body)).toEqual({ host: 'filekit.xyz', key, keyLocation: 'https://filekit.xyz/' + key + '.txt', urlList: urls });
  } finally {
    vi.unstubAllGlobals();
  }
});

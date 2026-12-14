import { readFile, readdir } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const host = 'filekit.xyz';
const origin = 'https://' + host;

function pages(xml) {
  const result = new Map();
  for (const [, block] of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const url = block.match(/<loc>(.*?)<\/loc>/)?.[1];
    const date = block.match(/<lastmod>(.*?)<\/lastmod>/)?.[1];
    if (!url?.startsWith(origin + '/') || !date) throw Error('Invalid sitemap entry');
    result.set(url, date);
  }
  if (!result.size || !xml.includes('</urlset>')) throw Error('Incomplete sitemap');
  return result;
}

export function changedUrls(before, after, redirects) {
  const previous = pages(before);
  const current = pages(after);
  const changed = new Set([...current.keys()].filter(url => current.get(url) !== previous.get(url)));
  for (const line of redirects.split(/\r?\n/)) {
    const [path, , status] = line.trim().split(/\s+/);
    const url = origin + path;
    if (status === '301' && previous.has(url) && !current.has(url)) changed.add(url);
  }
  return [...changed];
}

async function submit() {
  const urlList = changedUrls(await readFile('previous.xml', 'utf8'), await readFile('out/sitemap.xml', 'utf8'),
    await readFile('public/_redirects', 'utf8'));
  if (!urlList.length) return console.log('IndexNow skipped. No changed URLs.');
  const file = (await readdir('public')).find(name => /^[a-f0-9]{32}\.txt$/.test(name));
  if (!file) throw Error('Missing public key file');
  const key = (await readFile('public/' + file, 'utf8')).trim();
  if (key + '.txt' !== file) throw Error('Key mismatch');
  await notifyIndexNow(urlList, key, process.env.GITHUB_SHA);
}

export async function notifyIndexNow(urlList, key, sha, wait = delay) {
  if (!urlList.length || !sha) return;
  const deadline = Date.now() + 600_000;
  while (Date.now() < deadline) {
    const html = await fetch(origin + '/', { cache: 'no-store', signal: AbortSignal.timeout(10000) })
      .then(response => response.ok ? response.text() : '').catch(() => '');
    const commit = html.match(/<meta name="filekit-build" content="[^"]+" data-commit="([a-f0-9]{40})"/)?.[1];
    if (commit && commit === sha) {
      const response = await fetch('https://api.indexnow.org/indexnow', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(20000),
        body: JSON.stringify({ host, key, keyLocation: origin + '/' + key + '.txt', urlList }),
      });
      console.log('IndexNow', urlList.length, 'URLs, HTTP', response.status, response.statusText);
      return;
    }
    await wait(15000);
  }
  console.warn('IndexNow skipped. Production build did not appear within ten minutes.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  submit().catch(error => console.warn('IndexNow skipped.', error.message));
}

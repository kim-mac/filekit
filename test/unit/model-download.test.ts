import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { acquire, background, ocrPack } from '../../scripts/model-download.mjs';
import manifest from '../../scripts/model-manifest.json';
import ocr from '../../scripts/ocr-models.json';

let dir: string;
async function fixture() {
  dir = await mkdtemp('.model-test-');
  return { ...background('lite'), supplied: undefined, file: join(dir, 'lite.onnx'),
    bytes: 3, sha256: createHash('sha256').update('abc').digest('hex') };
}

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  if (dir) await rm(dir, { recursive: true, force: true });
});

it('pins all release inputs and gives each pack a unique release name', () => {
  const assets = Object.keys(manifest.models).map(background);
  for (const { repo, revision, assets: packs } of Object.values(ocr)) {
    expect(revision).toMatch(/^[a-f0-9]{40}$/);
    for (const [code, pin] of Object.entries(packs)) {
      expect(pin.bytes).toBeLessThanOrEqual(25 * 2 ** 20);
      assets.push(ocrPack(repo, revision, code, pin));
    }
  }
  expect(new Set(assets.map(a => a.filename)).size).toBe(22);
  for (const asset of assets) {
    expect(asset.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(asset.sources[0]).toEqual(['https://github.com/kim-mac/filekit/releases/download/models-v1/' + asset.filename]);
    for (const url of asset.sources.slice(1).flat()) expect(url).toMatch(/\/[a-f0-9]{40}(?:[a-f0-9]{24})?\//);
  }
});

it('honors Retry-After, backs off, replaces corrupt cache and then works offline', async () => {
  const asset = await fixture();
  await writeFile(asset.file, 'bad');
  const fetch = vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'Retry-After': '5' } }))
    .mockResolvedValueOnce(new Response(null, { status: 503, headers: { 'Retry-After': '900' } }))
    .mockResolvedValueOnce(new Response('abc'));
  vi.stubGlobal('fetch', fetch);
  const wait = vi.fn(async (_ms: number) => {});
  await acquire(asset, { wait });
  expect(wait.mock.calls.map(([ms]) => ms)).toEqual([5000, 180_000]);
  expect(await readFile(await acquire(asset), 'utf8')).toBe('abc');
  expect(fetch).toHaveBeenCalledTimes(3);
});

it('fails immediately on a same-length SHA-256 mismatch and discards partial data', async () => {
  const asset = await fixture();
  const fetch = vi.fn().mockResolvedValue(new Response('bad'));
  vi.stubGlobal('fetch', fetch);
  await expect(acquire(asset)).rejects.toThrow(/lite.onnx.*SHA-256/);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(await readdir(dir)).toEqual([]);
});

it('reassembles pinned chunks when the release is absent', async () => {
  const asset = await fixture();
  const fetch = vi.fn().mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(new Response('a')).mockResolvedValueOnce(new Response('bc'));
  vi.stubGlobal('fetch', fetch);
  asset.sources[1] = asset.sources[1].slice(0, 2);
  expect(await readFile(await acquire(asset), 'utf8')).toBe('abc');
  expect(fetch.mock.calls.map(([url]) => url)).toEqual(asset.sources.slice(0, 2).flat());
});

it('allows two seven-minute chunks to finish with independent ten-minute deadlines', async () => {
  const asset = await fixture();
  asset.sources = [asset.sources[1].slice(0, 2)];
  let elapsed = 0;
  const deadlines = new Map<AbortController, number>();
  vi.spyOn(AbortSignal, 'timeout').mockImplementation(ms => {
    const controller = new AbortController();
    deadlines.set(controller, elapsed + ms);
    return controller.signal;
  });
  vi.stubGlobal('fetch', async (url: string, { signal }: RequestInit) => {
    elapsed += 7 * 60_000;
    for (const [controller, deadline] of deadlines) {
      if (elapsed >= deadline) controller.abort();
    }
    signal?.throwIfAborted();
    return new Response(url === asset.sources[0][0] ? 'a' : 'bc');
  });
  expect(await readFile(await acquire(asset, { wait: async () => {} }), 'utf8')).toBe('abc');
  expect([...deadlines.values()]).toEqual([600_000, 1_020_000]);
});

it('switches to the pinned OCR commit after five failed release attempts', async () => {
  const asset = await fixture();
  const { repo, revision, assets } = ocr.fast;
  asset.sources = ocrPack(repo, revision, 'eng', assets.eng).sources;
  const fetch = vi.fn(async (url: string) =>
    url === asset.sources[0][0] ? new Response(null, { status: 503 }) : new Response('abc'));
  vi.stubGlobal('fetch', fetch);
  const wait = vi.fn(async (_ms: number) => {});
  await acquire(asset, { wait });
  expect(wait.mock.calls.map(([ms]) => ms)).toEqual([1000, 2000, 4000, 8000]);
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([...Array(5).fill(asset.sources[0][0]), asset.sources[1][0]]);
});

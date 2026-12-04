import models from '../../../scripts/ocr-models.json';
import { ocrLanguages, ocrQuality, type OcrOptions } from '../../tools/pdf/ocr-convert';
import type { ReportPdfProgress } from './types';
import { loadStaticAsset } from '../../core/engine-loader.mjs';

export const ocrAssetRoot = () => new URL('/workers/pdf/ocr/', self.location.origin);

interface Pack { code: string; label: string; revision: string; bytes: number; sha256: string }

async function verified(bytes: Uint8Array<ArrayBuffer>, pack: Pack) {
  if (bytes.length !== pack.bytes) return false;
  const checksum = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(checksum, value => value.toString(16).padStart(2, '0')).join('') === pack.sha256;
}

async function downloadPack(pack: Pack, cache: Cache | undefined, report: ReportPdfProgress) {
  const url = new URL(`${pack.revision}/${pack.code}.traineddata`, ocrAssetRoot());
  const request = new Request(url, { method: 'GET', mode: 'same-origin', redirect: 'error', credentials: 'omit' });
  const cached = await cache?.match(request).catch(() => undefined);
  if (cached) {
    const data = new Uint8Array(await cached.arrayBuffer());
    if (await verified(data, pack)) return data;
    await cache?.delete(request).catch(() => {});
  }
  const progress = (loaded: number) => report({
    message: `Loading ${pack.label}`, step: 1, totalSteps: 1,
    download: { id: url.pathname, name: pack.label, loaded, total: pack.bytes },
  });
  let streamStarted = false;
  progress(0);
  const bytes = await loadStaticAsset('OCR', request, undefined, { model: true, async read(response) {
    if (streamStarted) progress(0);
    streamStarted = true;
    if (!response.body) throw new Error('Missing OCR download body.');
    const data = new Uint8Array(pack.bytes);
    let loaded = 0;
    let last = -Infinity;
    const reader = response.body.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (loaded + value.length > data.length) throw new Error(`${pack.label} failed integrity verification.`);
        data.set(value, loaded);
        loaded += value.length;
        if (performance.now() - last >= 100 && loaded < data.length) {
          progress(loaded);
          last = performance.now();
        }
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
    if (loaded !== data.length) throw new Error('OCR download ended before it was complete.');
    if (!await verified(data, pack)) throw new Error(`${pack.label} failed integrity verification.`);
    return data;
  } });
  await cache?.put(request, new Response(bytes)).catch(() => {});
  return bytes;
}

export async function loadOcrPacks(options: OcrOptions, mobile: boolean, report: ReportPdfProgress) {
  const quality = ocrQuality(options.quality, mobile);
  const { assets, revision } = models[quality];
  const codes = options.language !== 'eng' && options.alsoEnglish ? ['eng', options.language] as const : [options.language];
  const cache = await globalThis.caches?.open('filekit-ocr-models-v1').catch(() => undefined);
  const languages = [];
  for (const code of codes) {
    const pack = { code, revision, label: `${ocrLanguages[code]} OCR language pack`, ...assets[code] };
    languages.push({ code, data: await downloadPack(pack, cache, report) });
  }
  const orientation = await downloadPack({
    code: 'osd', label: 'OCR orientation model', revision: models.fast.revision, ...models.fast.assets.osd,
  }, cache, report);
  return { languages, orientation };
}

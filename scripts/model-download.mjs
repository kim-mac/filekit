import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat, truncate } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import manifest from './model-manifest.json' with { type: 'json' };

export const { repository, tag, models } = manifest;
export const chunkSize = 23 * 2 ** 20;
const release = `https://github.com/${repository}/releases/download/${tag}`;

export function background(tier) {
  const { bytes, sha256, filename = tier + '.onnx', repository, revision } = models[tier];
  // The deployed chunks are content-addressed. This also bootstraps the iOS
  // export without depending on the mutable upstream preview deployment.
  const chunks = Array.from({ length: Math.ceil(bytes / chunkSize) }, (_, i) =>
    `https://filekit.xyz/bg-models/chunks/${sha256}/${i}.bin`);
  const sources = [[`${release}/${filename}`], chunks];
  if (tier !== 'ios') sources.push([`https://huggingface.co/${repository}/resolve/${revision}/onnx/model_fp16.onnx`]);
  const supplied = process.env.FILEKIT_BG_ASSET_DIR;
  return { bytes, sha256, filename, sources, supplied,
    file: join(supplied || '.cache/bg0-assets/downloads', filename) };
}

export function ocrPack(repo, revision, code, asset) {
  const name = code + '.traineddata';
  const filename = repo + '-' + name;
  return { ...asset, filename, file: join('.cache/ocr', revision, name),
    sources: [[`${release}/${filename}`], [`https://raw.githubusercontent.com/tesseract-ocr/${repo}/${revision}/${name}`]] };
}

export async function digestFile(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

export async function validated(file, bytes, sha256) {
  try {
    return (await stat(file)).size === bytes && await digestFile(file) === sha256;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

function retryAfter(value) {
  if (!value) return 0;
  return /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - Date.now() || 0;
}

async function download(url, temp, append, signal, wait) {
  const offset = append ? (await stat(temp)).size : 0;
  for (let attempt = 0; ; attempt++) {
    let delay = 1000 * 2 ** attempt;
    let permanent = false;
    try {
      const response = await fetch(url, { signal });
      if (!response.ok) {
        permanent = response.status < 500 && ![408, 429].includes(response.status);
        delay = Math.max(delay, retryAfter(response.headers.get('Retry-After')));
        await response.body?.cancel();
        throw new Error(`HTTP ${response.status}`);
      }
      await pipeline(response.body, createWriteStream(temp, { flags: append ? 'a' : 'w' }), { signal });
      return;
    } catch (error) {
      if (permanent || attempt === 4 || signal.aborted) throw error;
      if (append) await truncate(temp, offset);
      await wait(Math.min(delay, 180_000), undefined, { signal });
    }
  }
}

export async function acquire(asset, { wait = sleep, publishing = false } = {}) {
  const { file, filename, sources, bytes, sha256, supplied } = asset;
  if (await validated(file, bytes, sha256)) {
    console.log(`Verified cached ${filename} (${bytes} bytes)`);
    return file;
  }
  if (supplied) throw new Error(`${file} is missing or failed its pinned length/SHA-256 check`);
  await mkdir(dirname(file), { recursive: true });
  const temp = file + '.' + randomUUID() + '.download';
  try {
    for (const urls of sources.slice(publishing ? 1 : 0)) {
      const signal = AbortSignal.timeout(180_000);
      try {
        for (const [i, url] of urls.entries()) await download(url, temp, i > 0, signal, wait);
      } catch (error) {
        console.warn(`${filename} from ${new URL(urls[0]).host}: ${error.message}`);
        continue;
      }
      if (!await validated(temp, bytes, sha256)) {
        throw new Error(`${filename} from ${urls[0]} failed verification: expected ${bytes} bytes, SHA-256 ${sha256}`);
      }
      await rename(temp, file);
      console.log(`Verified downloaded ${filename} (${bytes} bytes)`);
      return file;
    }
    throw new Error(`All download sources failed for ${filename}`);
  } finally {
    await rm(temp, { force: true });
  }
}

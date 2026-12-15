import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { acquire, background, models, ocrPack, repository, tag } from './model-download.mjs';
import ocr from './ocr-models.json' with { type: 'json' };

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
git('fetch', 'origin', 'refs/heads/main:refs/remotes/origin/main');
const target = git('rev-parse', 'HEAD');
if (target !== git('rev-parse', 'refs/remotes/origin/main')) {
  throw new Error('Refusing to publish models. HEAD must match the latest origin/main.');
}
if (git('status', '--porcelain', '--untracked-files=normal', '--ignore-submodules=none')) {
  throw new Error('Refusing to publish models. The working tree must be clean, including untracked files.');
}

const assets = [
  ...Object.keys(models).map(background),
  ...Object.values(ocr).flatMap(({ repo, revision, assets }) =>
    Object.entries(assets).map(([code, asset]) => ocrPack(repo, revision, code, asset))),
];
const files = [
  'licenses/bg0/BiRefNet-MIT.txt',
  'licenses/pdf/ocr/tessdata_fast-Apache-2.0.txt',
  'licenses/pdf/ocr/tessdata_best-Apache-2.0.txt',
  'THIRD_PARTY_NOTICES.md', 'scripts/model-manifest.json', 'scripts/ocr-models.json',
];

// GitHub uses basenames for release assets. Give each OCR quality its own prefix.
await mkdir('.cache', { recursive: true });
const staging = await mkdtemp('.cache/model-release-');
try {
  for (const asset of assets) {
    const file = await acquire(asset, { publishing: true });
    const path = join(staging, asset.filename);
    await copyFile(file, path);
    files.push(path);
  }
  execFileSync('gh', ['release', 'create', tag, '--repo', repository, '--target', target,
    '--latest=false', '--title', tag, '--notes',
    'BiRefNet exports (MIT) and Tesseract language data (Apache-2.0). See attached notices, licenses and SHA-256 manifests.',
    ...files], { stdio: 'inherit' });
} finally {
  await rm(staging, { recursive: true, force: true });
}

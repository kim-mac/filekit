import { execFileSync, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const areas = {
  audio: ['audio', 'audio-preview'],
  image: [
    'background', 'beautify', 'blur', 'clipboard', 'crop', 'file-management', 'image-compression', 'image-ocr', 'image-redesign', 'image-text', 'layout', 'performance',
    'preview-view', 'privacy', 'responsive-ui', 'upscale', 'workspace', 'workspace-ui',
  ],
  pdf: ['pdf', 'pdf-edit', 'pdf-layout', 'pdf-ocr-convert', 'pdf-optimize'],
  video: ['video'],
};
const sharedSpecs = ['accessible-ui', 'navbar', 'option-tips', 'smoke'];

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 10_000 })
    .split('\0').filter(Boolean);
}

function changedSpecs() {
  let files;
  try {
    files = new Set([
      ...git('diff', '--name-only', '-z', 'origin/main...HEAD'),
      ...git('diff', '--name-only', '-z', 'HEAD'),
      ...git('ls-files', '--others', '--exclude-standard', '-z'),
    ]);
  } catch {
    // A checkout without origin/main still gets the full desktop suite.
    return [];
  }
  const specs = new Set(['smoke']);
  for (const file of files) {
    const e2e = /^test\/e2e\/([\w-]+)\.spec\.ts$/.exec(file);
    if (e2e) {
      specs.add(e2e[1]);
      continue;
    }
    const category = /^(?:app|components\/workspace|lib\/(?:tools|workers)|test\/fixtures)\/(audio|video|images?|pdf|bg0|bg|upscale)(?:\/|\.worker\.)/.exec(file)?.[1];
    if (category) {
      const area = category === 'audio' || category === 'pdf' || category === 'video' ? category : 'image';
      for (const name of [...areas[area], ...sharedSpecs]) specs.add(name);
      continue;
    }
    if (!/^(?:docs\/|.*\.md$)/.test(file)) return [];
  }
  return [...specs];
}

const requested = process.argv.slice(2);
if (requested.some(area => !Object.hasOwn(areas, area))) {
  console.error('Usage: npm run test:quick -- [audio] [image] [pdf] [video]');
  process.exit(1);
}
const specs = requested.length ? [...new Set([...requested.flatMap(area => areas[area]), ...sharedSpecs])] : changedSpecs();
const filters = specs.map(name => `(?:^|[/\\\\])${name}\\.spec\\.ts$`);

function run(cli, args) {
  const { status, error } = spawnSync(process.execPath, [cli, ...args], { stdio: 'inherit' });
  if (error) throw error;
  if (status !== 0) process.exit(status ?? 1);
}

console.log(`Desktop Chromium specs: ${specs.join(', ') || 'all'}`);
const vitestPackage = require.resolve('vitest/package.json');
run(resolve(dirname(vitestPackage), require(vitestPackage).bin.vitest), ['run']);
run(require.resolve('@playwright/test/cli'), ['test', '--project=desktop-chromium', ...filters]);

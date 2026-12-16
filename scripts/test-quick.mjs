import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { affectedSpecs, areas, gitPaths, specPath } from './e2e-affected.mjs';

const require = createRequire(import.meta.url);
const requested = process.argv.slice(2);
if (requested.some(area => !Object.hasOwn(areas, area))) {
  console.error('Usage: npm run test:quick -- [audio] [image] [pdf] [video] [social] [data] [pages]');
  process.exit(1);
}

const selected = requested.length
  ? ['smoke', ...requested.flatMap(area => areas[area])]
  : affectedSpecs([
    ...gitPaths('diff', '--name-only', '--no-renames', '-z', 'origin/main...HEAD'),
    ...gitPaths('diff', '--name-only', '--no-renames', '-z', 'HEAD'),
    ...gitPaths('ls-files', '--others', '--exclude-standard', '-z'),
  ]);
const specs = [...new Set(selected)].map(specPath).filter(path => existsSync(path));

function run(cli, args) {
  const { status, error } = spawnSync(process.execPath, [cli, ...args], { stdio: 'inherit' });
  if (error) throw error;
  if (status !== 0) process.exit(status ?? 1);
}

console.log(`Desktop Chromium specs: ${specs.join(', ')}`);
const vitestPackage = require.resolve('vitest/package.json');
run(resolve(dirname(vitestPackage), require(vitestPackage).bin.vitest), ['run']);
run(require.resolve('@playwright/test/cli'), ['test', '--project=desktop-chromium', ...specs]);

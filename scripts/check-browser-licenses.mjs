import { readFile, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import postcss from 'postcss';
import { browserNotices } from '../lib/launch/browser-notices.mjs';

const report = '.next/diagnostics/analyze/data';
const groups = { client: new Set(), workers: new Set() };
const clientCss = new Set();

function record(target, filename) {
  // Last package in a nested node_modules path owns that input.
  const path = filename.replaceAll('\\', '/').replace(/\/{2,}/g, '/');
  const pkg = [...path.matchAll(/(?:^|\/)node_modules\/((?:@[^/]+\/)?[^/]+)/g)].at(-1)?.[1];
  if (pkg && !pkg.startsWith('.')) target.add(pkg);
  const compiled = /\/next\/dist\/(?:esm\/)?compiled\/((?:@[^/]+\/)?[^/]+)\//.exec(path)?.[1];
  if (compiled && !compiled.endsWith('-experimental')) target.add(compiled);
  // Next aliases React and its RSC packages to its compiled experimental build.
  if (compiled?.endsWith('-experimental')) target.add(compiled.replace(/-experimental$/, ''));
}

for (const file of await readdir(report, { recursive: true })) {
  if (!file.endsWith('analyze.data')) continue;
  const data = await readFile(join(report, file));
  // Turbopack prefixes the JSON index with its four-byte big-endian length.
  const { schema_version, sources, chunk_parts, output_files } = JSON.parse(data.subarray(4, 4 + data.readUInt32BE()));
  if (schema_version !== 1) throw new Error(`Unsupported Turbopack analyzer schema ${schema_version}`);
  for (const part of chunk_parts) {
    const output = output_files[part.output_file_index].filename;
    if (!part.size || !output.startsWith('[client-fs]/_next/static/')) continue;
    const path = [];
    for (let source = sources[part.source_index]; source; source = sources[source.parent_source_index]) {
      path.unshift(source.path);
    }
    const source = path.join('/').replace(/\/{2,}/g, '/');
    record(groups.client, source);
    if (source.includes('[project]/') && source.endsWith('.css') && !source.includes('/node_modules/')) {
      clientCss.add(source.split('[project]/')[1]);
    }
  }
}
// Tailwind/PostCSS inline stylesheet imports before Turbopack sees the CSS.
for (const path of clientCss) {
  postcss.parse(await readFile(path, 'utf8'), { from: path }).walkAtRules('import', rule => {
    const specifier = /^['"]((?:@[^/'"]+\/)?[\w.-]+)[/'"]/.exec(rule.params)?.[1];
    if (specifier && !specifier.startsWith('.')) groups.client.add(specifier);
  });
}

const workerReports = await Promise.all(['workers', 'background'].map(async name =>
  JSON.parse(await readFile(`.cache/browser-build/${name}.json`, 'utf8'))));
const serviceWorker = JSON.parse(await readFile('.cache/browser-build/service-worker.json', 'utf8'));
for (const bundle of [...workerReports.flatMap(report => report.bundles), serviceWorker]) {
  for (const { inputs } of Object.values(bundle.outputs)) {
    for (const [path, { bytesInOutput }] of Object.entries(inputs)) {
      if (bytesInOutput) record(groups.workers, path);
    }
  }
}
for (const path of workerReports.flatMap(report => report.copiedInputs)) record(groups.workers, path);
for (const [kind, packages] of Object.entries(groups)) {
  if (!packages.size) throw new Error(`Missing ${kind} build inventory.`);
  console.log(`${kind} (${packages.size}): ${[...packages].sort().join(', ')}`);
}

const notices = await readFile('THIRD_PARTY_NOTICES.md', 'utf8');
const entries = new Map(browserNotices(notices).map(({ name, license }) => [name, license]));
const missing = [...new Set([...groups.client, ...groups.workers])].filter(pkg => !entries.has(pkg)).sort();
if (missing.length) {
  console.error(`Missing browser package notices: ${missing.join(', ')}`);
  process.exitCode = 1;
}
const licensePaths = new Set([...notices.matchAll(/\]\((\/licenses\/[^)]+)\)/g)].map(([, path]) => path));
for (const path of licensePaths) {
  if (!(await stat(join('out', path)).catch(() => null))?.isFile()) {
    console.error(`Missing distributed license or notice: ${path}`);
    process.exitCode = 1;
  }
}

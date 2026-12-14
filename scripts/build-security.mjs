import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isShellPage } from './shell-pages.mjs';

const output = 'out';
const flightPath = '_next/static/flight';
const flight = join(output, flightPath);
const hashes = new Set();
await mkdir(flight, { recursive: true });

for (const file of (await readdir(output, { recursive: true })).sort()) {
  if (!file.endsWith('.html')) continue;
  const path = join(output, file);
  const html = await readFile(path, 'utf8');
  // Next emits route-specific Flight data as synchronous queue pushes. Their
  // combined hashes exceed Pages' rule limits. Keep their order and move the
  // payloads to content-addressed, same-origin classic scripts.
  const scripts = new Map();
  const secured = html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/g, (tag, attrs, code) => {
    if (!code || /\btype="application\/ld\+json"/.test(attrs)) return tag;
    if (!attrs && code.startsWith('self.__next_f.push(')) {
      const hash = createHash('sha256').update(code).digest('hex');
      const shell = isShellPage(file);
      const name = `${shell ? 'shell-' : ''}${hash}.js`;
      scripts.set(name, code);
      return `<script src="/${flightPath}/${name}"></script>`;
    }
    const hash = createHash('sha256').update(code.replace(/\r\n?/g, '\n')).digest('base64');
    hashes.add(`'sha256-${hash}'`);
    return tag;
  });
  await Promise.all([...scripts].map(([name, code]) => writeFile(join(flight, name), code)));
  if (secured !== html) await writeFile(path, secured);
}

const source = await readFile('public/_headers', 'utf8');
const headers = source.replace('# SCRIPT_HASHES', [...hashes].sort().join(' ')).replace(/ +$/gm, '')
  .replace(/^\/(?:workers|bg-runtime)\//gm, '/_filekit/FILEKIT_BUILD_VERSION$&')
  .replace(/^\/\*\r?\n/, '/*\n  X-FileKit-Build: FILEKIT_BUILD_VERSION\n');
if (!hashes.size || headers.split(/\r?\n/).some(line => line.length > 2000)) {
  throw new Error('Static CSP hashes are missing or exceed the Cloudflare Pages header limit.');
}
await writeFile(join(output, '_headers'), headers);

// serve matches physical paths. Translate the same Pages rules, preserving
// the intersection of the global and worker-specific CSP policies.
const [global, ...rules] = headers.trim().split(/\r?\n\s*\r?\n/).map(block => {
  const [pattern, ...lines] = block.split(/\r?\n/);
  return {
    source: pattern === '/*' ? '**' : pattern.slice(1).replace(/\*$/, '**'),
    headers: lines.map(line => {
      const separator = line.indexOf(':');
      return { key: line.slice(0, separator).trim(), value: line.slice(separator + 1).trim() };
    }),
  };
});
for (const rule of rules) {
  for (const header of rule.headers) {
    const inherited = global.headers.find(item => item.key === header.key);
    if (inherited) header.value = `${inherited.value}, ${header.value}`;
  }
}
const redirects = (await readFile('public/_redirects', 'utf8')).trim().split(/\r?\n/).map(line => {
  const [source, destination, status] = line.split(/\s+/);
  return { source: source.replace(/\/$/, ''), destination, type: Number(status) };
});
await writeFile('.next/serve.json', JSON.stringify({ headers: [global, ...rules], redirects }));

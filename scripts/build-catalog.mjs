import { build } from 'esbuild';
import { writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL('../lib/launch/registry-index.ts', import.meta.url))],
  bundle: true, write: false, platform: 'node', packages: 'external', format: 'cjs', jsx: 'automatic', loader: { '.css': 'empty' },
});

// The editor registries import interactive tool panels. Load them in Node
// during the build and give Next's static routes just the serializable index.
const module = { exports: {} };
const require = createRequire(new URL('../package.json', import.meta.url));
new Function('module', 'exports', 'require', outputFiles[0].text)(module, module.exports, require);
await writeFile(new URL('../lib/launch/registry.generated.json', import.meta.url),
  JSON.stringify(module.exports.registryIndex(), null, 2) + '\n');

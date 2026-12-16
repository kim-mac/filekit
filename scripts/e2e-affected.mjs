import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const areas = {
  image: [
    'background', 'beautify', 'blur', 'clipboard', 'crop', 'edited-media-thumbnails',
    'file-management', 'image-compression', 'image-ocr',
    'image-composition', 'image-real-use', 'image-redesign', 'image-text', 'image-watermark', 'layout', 'performance',
    'preview-view', 'privacy', 'select', 'upscale', 'workspace', 'workspace-ui',
  ],
  pdf: ['edited-media-thumbnails', 'pdf', 'pdf-edit', 'pdf-layout', 'pdf-ocr-convert', 'pdf-optimize', 'preview-view'],
  audio: ['audio', 'audio-preview', 'edited-media-thumbnails', 'select'],
  video: ['edited-media-thumbnails', 'select', 'video'],
  data: ['data', 'navbar', 'landing'],
  social: ['social', 'offline-app', 'navbar', 'landing', 'launch', 'tool-deep-links'],
  pages: ['brand', 'info-pages', 'interaction-states', 'landing', 'launch', 'navbar', 'tool-deep-links'],
};

const workspaceSpecs = [
  'accessible-ui', 'conditional-options', 'engine-recovery', 'file-card-polish',
  'offline-app', 'option-tips', 'responsive-ui', 'tool-controls', 'tool-deep-links',
  'workspace-columns', 'workspace-discoverability', 'workspace-progress',
];
const areaPaths = {
  image: [
    /^(?:app|lib\/tools)\/images?\//,
    /^components\/workspace\/(?:image|use-beautify-preview\.)/,
    /^lib\/workers\/(?:image[./-]|bg0\/|upscale\/)/,
    /^lib\/core\/crop-bounds\./,
    /^public\/(?:fonts\/image\/|bg-|face-models\/|upscale-models\/)/,
    /^scripts\/(?:bg-assets\.|bg-bench\/|build-text-font-samples\.|upscale-eval\/)/,
    /^test\/fixtures\/(?!audio\/|pdf\/|video\/)/,
  ],
  pdf: [/^(?:app|components\/workspace|lib(?:\/(?:tools|workers))?|test\/fixtures)\/pdf[/.]/],
  audio: [/^(?:app|components\/workspace|lib(?:\/(?:tools|workers))?|test\/fixtures)\/audio[/.]/],
  video: [/^(?:app|components\/workspace|lib(?:\/(?:tools|workers))?|test\/fixtures)\/video[/.]/],
  data: [/^(?:app|components\/workspace|lib\/(?:tools|workers))\/data[./-]/],
  social: [/^(?:app|components\/workspace|lib(?:\/(?:tools|workers\/image))?)\/social[/.]/],
  pages: [
    /^app\/(?:page|not-found|robots|sitemap)\./,
    /^app\/(?:about|privacy|formats|compare|share|tools|llms(?:-full)?\.txt)\//,
    /^components\/(?:category-grid|home-intake|launch-article|site-footer)\./,
    /^lib\/launch\/(?:comparisons|discovery|formats|metadata)\./,
    /^(?:public\/brand\/|lib\/site-config\.)/,
  ],
};

export const specPath = name => `test/e2e/${name}.spec.ts`;

export function affectedSpecs(files) {
  const specs = new Set(['smoke']);
  for (const file of files) {
    const spec = /^test\/e2e\/([\w-]+)\.spec\.ts$/.exec(file)?.[1];
    if (spec && spec !== 'visual') {
      specs.add(spec);
      continue;
    }
    for (const [area, patterns] of Object.entries(areaPaths)) {
      if (!patterns.some(pattern => pattern.test(file))) continue;
      for (const name of areas[area]) specs.add(name);
      if (area !== 'pages' && area !== 'data') for (const name of workspaceSpecs) specs.add(name);
    }
  }
  return [...specs].sort();
}

export function gitPaths(...args) {
  return execFileSync('git', args, { encoding: 'utf8', timeout: 10_000 }).split('\0').filter(Boolean);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [base, head] = process.argv.slice(2);
  if (!base || !head) throw new Error('Usage: node scripts/e2e-affected.mjs <base> <head>');
  // Treat both sides of a rename as affected, including a move between categories.
  const change = gitPaths('diff', '--name-only', '--no-renames', '-z', base, head);
  const specs = affectedSpecs(change).map(specPath).filter(path => existsSync(path));
  console.log(specs.join(' '));
}

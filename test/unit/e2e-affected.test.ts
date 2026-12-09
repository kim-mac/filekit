import { describe, expect, test } from 'vitest';
import { affectedSpecs } from '../../scripts/e2e-affected.mjs';

describe('affected browser specs', () => {
  test.each([
    ['lib/tools/image/resize.tsx', 'crop'],
    ['components/workspace/image-canvas-card.tsx', 'image-redesign'],
    ['lib/workers/image-client.ts', 'image-compression'],
    ['components/workspace/pdf/page-grid.tsx', 'pdf'],
    ['lib/workers/pdf.worker.ts', 'pdf-edit'],
    ['app/audio/page.tsx', 'audio'],
    ['lib/workers/video/encode.ts', 'video'],
    ['app/about/licenses/page.tsx', 'info-pages'],
    ['components/category-grid.tsx', 'landing'],
  ] as const)('maps %s to %s', (path, spec) => {
    expect(affectedSpecs([path])).toContain(spec);
  });

  test('a shared change runs smoke, with category coverage added by the other changed files', () => {
    const shared = [
      'components/workspace/workspace-shell.tsx', 'components/ui/select.tsx',
      'app/globals.css', 'lib/pwa/service-worker.js', 'lib/launch/catalog.ts',
      'next.config.ts', 'public/_headers',
    ];
    expect(affectedSpecs(shared)).toEqual(['smoke']);
    expect(affectedSpecs([...shared, 'lib/workers/audio.worker.ts'])).toEqual(affectedSpecs(['lib/workers/audio.worker.ts']));
  });

  test('unions changed categories and directly touched functional specs', () => {
    const specs = affectedSpecs([
      'lib/tools/audio/index.ts', 'lib/workers/video/encode.ts',
      'test/e2e/security.spec.ts', 'test/e2e/visual.spec.ts',
    ]);
    expect(specs).toEqual(expect.arrayContaining(['audio', 'video', 'security', 'smoke']));
    for (const excluded of ['pdf', 'crop', 'visual']) expect(specs).not.toContain(excluded);
    expect(specs).toHaveLength(new Set(specs).size);
  });
});

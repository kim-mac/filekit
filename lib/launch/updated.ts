import { taskPages, toolHref } from './catalog';

export const SITE_FALLBACK_DATE = '2026-12-06';

// Dates for existing pages come from merged PRs, including #35–39, #41–42, and #44.
const updated: Readonly<Record<string, string>> = {
  '/': '2026-12-10',
  '/images/': '2026-12-11',
  '/pdf/': '2026-12-10',
  '/audio/': '2026-12-10',
  '/video/': '2026-12-13',
  '/social/': '2026-12-11',
  '/tools/': '2026-12-10',
  '/formats/': '2026-12-10',
  '/about/': '2026-12-08',
  '/about/licenses/': '2026-12-08',
  '/privacy/': '2026-12-08',
  '/compare/': '2026-12-08',
  '/tools/compress-image/': '2026-12-07',
  '/tools/compress-jpg/': '2026-12-07',
  '/tools/compress-png/': '2026-12-07',
  '/tools/beautify-screenshot/': '2026-12-08',
  '/tools/rounded-corners/': '2026-12-08',
  '/tools/screenshot-background/': '2026-12-08',
  '/tools/image-to-text/': '2026-12-08',
  '/tools/screenshot-to-text/': '2026-12-08',
  '/tools/jpg-to-text/': '2026-12-08',
  '/tools/add-text-to-image/': '2026-12-09',
  '/tools/circle-crop/': '2026-12-11',
  '/tools/combine-images/': '2026-12-13',
  '/tools/combine-videos/': '2026-12-13',
  '/tools/favicon-generator/': '2026-12-11',
  '/tools/watermark-image/': '2026-12-11',
  '/tools/meme-generator/': '2026-12-09',
  '/tools/caption-image/': '2026-12-09',
  '/tools/annotate-image/': '2026-12-09',
  '/tools/highlight-image/': '2026-12-09',
  '/tools/screenshot-arrow/': '2026-12-09',
  '/tools/blur-image/': '2026-12-09',
  '/tools/adjust-image/': '2026-12-10',
  '/tools/photo-filters/': '2026-12-10',
  '/tools/black-and-white-photo/': '2026-12-10',
  '/tools/convert-audio/': '2026-12-10',
  ...Object.fromEntries(taskPages.filter(({ pair }) => pair?.includes('opus'))
    .map(({ slug }) => [toolHref(slug), '2026-12-10'])),
  ...Object.fromEntries(taskPages.filter(({ workspace }) => workspace.category === 'social')
    .map(({ slug }) => [toolHref(slug), '2026-12-11'])),
  '/changelog/': '2026-12-13',
  '/tools/edit-pdf-without-uploading/': '2026-12-11',
  '/tools/offline-pdf-editor/': '2026-12-11',
};

export function lastUpdated(path: string) {
  return updated[path] ?? SITE_FALLBACK_DATE;
}

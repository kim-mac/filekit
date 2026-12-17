import type { CatalogCategory as Category } from '../core/categories';
import { taskPages, toolHref, type TaskPage } from './catalog';

const featured = {
  image: [['Compress image', 'compress-image'], ['Remove background', 'remove-background'], ['Upscale image', 'upscale-image']],
  pdf: [['Compress PDF', 'compress-pdf'], ['Merge PDFs', 'merge-pdf'], ['PDF to Word', 'pdf-to-word']],
  audio: [['Convert audio', 'convert-audio'], ['Trim audio', 'trim-audio'], ['MP3 to OPUS', 'mp3-to-opus']],
  video: [['Trim video', 'trim-video'], ['Compress video', 'compress-video'], ['Video to GIF', 'video-to-gif']],
  social: [['Social media image resizer', 'social-media-image-resizer'], ['Instagram grid maker', 'instagram-grid-maker'],
    ['Carousel splitter', 'instagram-carousel-splitter'], ['YouTube thumbnail resizer', 'youtube-thumbnail-resizer'],
    ['Post screenshot card', 'post-screenshot-card']],
} as const satisfies Record<Category, readonly (readonly [label: string, slug: string])[]>;

export function featuredToolLinks(category: Category) {
  return featured[category].map(([label, slug]) => ({ label, href: toolHref(slug) }));
}

const generalConversions = new Set(['video-to-mp3', 'extract-audio-from-video', 'jfif-to-jpg', 'jpeg-to-jpg', 'svg-to-png', 'svg-to-jpg',
  'jpg-to-pdf', 'png-to-pdf', 'heic-to-pdf', 'images-to-pdf', 'pdf-to-images', 'video-to-gif', 'video-to-webp']);
const watermarkRelatedTools = new Set(['text', 'markup', 'beautify']);

export function isConversion(page: TaskPage) {
  if (page.workspace.category === 'data') return page.workspace.tool === 'convert';
  return Boolean(page.pair) || generalConversions.has(page.slug);
}

export function relatedTools(page: TaskPage) {
  if (page.workspace.category === 'data') return [];
  const candidates = taskPages.filter(other => {
    if (other.slug === page.slug) return false;
    if (other.parent) return other.parent === page.slug;
    return other.workspace.category === page.workspace.category;
  });
  if (page.workspace.category === 'social') {
    const direct = (other: TaskPage) => Number(other.parent === page.slug || other.slug === page.parent);
    return candidates.sort((a, b) => direct(b) - direct(a)).slice(0, 4);
  }
  const [from, to] = page.pair ?? [];
  const featuredHrefs = featuredToolLinks(page.workspace.category).map(({ href }) => href);
  function relevance(other: TaskPage) {
    if (other.parent === page.slug || other.slug === page.parent) return 6;
    if (page.workspace.category === 'image') {
      const related: Record<string, string[]> = {
        'crop-image': ['circle-crop', 'combine-images'],
        'circle-crop': ['crop-image', 'favicon-generator'],
        'favicon-generator': ['circle-crop', 'resize-image'],
        'combine-images': ['crop-image', 'resize-image'],
        'resize-image': ['combine-images', 'favicon-generator'],
      };
      if (related[page.slug]?.includes(other.slug)) return 5;
    }
    if (other.slug === 'watermark-image' && page.workspace.tool && watermarkRelatedTools.has(page.workspace.tool)) return 4;
    if (!other.pair) return 3 * Number(Boolean(page.workspace.tool) && page.workspace.tool === other.workspace.tool) +
      Number(featuredHrefs.includes(toolHref(other.slug)));
    const [input, output] = other.pair;
    return 2 * Number(input === from) + 2 * Number(output === to) + Number(input === to) + Number(output === from);
  }
  const ranked = candidates.sort((a, b) => relevance(b) - relevance(a));
  const editLimit = page.slug === 'edit-pdf' ? 2 + ranked.filter(other => other.parent === page.slug).length : 2;
  const edits = page.slug === 'watermark-image'
    ? ranked.filter(other => ['add-text-to-image', 'annotate-image'].includes(other.slug))
    : ranked.filter(other => !isConversion(other)).slice(0, editLimit);
  return [...ranked.filter(isConversion).slice(0, 5), ...edits];
}

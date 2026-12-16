import type { CatalogCategory as Category } from '../core/categories';
import { outputFormats } from '../tools/image/formats';
import { audioFormats, oggOpusMime } from '../audio/settings';

export const imageInputs = ['jpg', 'png', 'webp', 'avif', 'gif', 'heic'] as const;
export const audioInputs = ['mp3', 'wav', 'aac', 'm4a', 'ogg', 'opus', 'flac'] as const;
export const videoInputs = ['mp4', 'mov', 'webm', 'mkv'] as const;
export const videoOutputs = ['mp4', 'webm'] as const;
export const formats = {
  image: { input: [...imageInputs, 'bmp'], output: Object.values(outputFormats).map(format => format.extension),
    detail: 'JPEG and HEIF aliases are accepted. Animated images use the first frame. Resize and Upscale cap output at 64 MP on desktop and 16 MP on mobile. Compress image and Beautify limit mobile output to 16 MP and 8,192 pixels per side. Background removal on iOS caps the original-stage export at 1,280 pixels on the long edge.' },
  pdf: { input: ['pdf', ...imageInputs], output: ['pdf', 'png', 'jpg', 'webp', 'txt', 'md', 'docx'],
    detail: 'Images can become PDF pages. PDF page images are limited to 64 MP on desktop and 16 MP on mobile. OCR needs a language pack on first use.' },
  audio: { input: [...audioInputs, ...videoInputs], output: Object.keys(audioFormats),
    detail: 'Audio can read a video’s primary audio track. Export uses AAC in M4A and Opus in Ogg (.opus or .ogg) or WebM. File size and duration depend on browser memory.' },
  video: { input: [...videoInputs, 'gif'], output: [...videoOutputs, 'gif', 'webp (animated)', 'png', 'jpg', 'mp3', 'm4a', 'wav'],
    detail: 'Codec availability varies by browser. GIF, animated WebP, still frames, and audio tracks are exported from their tool panels.' },
  social: { input: [...imageInputs, 'bmp'], output: ['jpg', 'png', 'webp', 'avif', 'gif', 'bmp', 'tiff'],
    detail: 'Social exports at the chosen platform size. Instagram grids and carousels download as ZIP archives. All tiles keep their full dimensions on mobile.' },
} satisfies Record<Category, { input: readonly string[]; output: readonly string[]; detail: string }>;

const mimeCategories = new Map<string, Category>([
  ['application/pdf', 'pdf'], ['image/jpeg', 'image'], ['image/png', 'image'],
  ['image/webp', 'image'], ['image/avif', 'image'], ['image/gif', 'image'],
  ['image/heic', 'image'], ['image/heif', 'image'], ['audio/mpeg', 'audio'],
  ['image/bmp', 'image'], ['image/x-ms-bmp', 'image'],
  ['audio/wav', 'audio'], ['audio/x-wav', 'audio'], ['audio/aac', 'audio'],
  ['audio/mp4', 'audio'], ['audio/ogg', 'audio'], ['audio/opus', 'audio'], [oggOpusMime, 'audio'],
  ['audio/flac', 'audio'], ['audio/webm', 'audio'], ['video/mp4', 'video'],
  ['video/quicktime', 'video'], ['video/webm', 'video'], ['video/x-matroska', 'video'],
]);
const extensions = new Map<string, Category>([
  ...[...imageInputs, 'jpeg', 'heif', 'bmp'].map(extension => [extension, 'image'] as const),
  ...audioInputs.map(extension => [extension, 'audio'] as const),
  ...[...videoInputs, 'm4v'].map(extension => [extension, 'video'] as const),
  ['pdf', 'pdf'],
]);

export function fileCategory(file: Pick<File, 'name' | 'type'>): Category | undefined {
  const extension = /\.([^./]+)$/.exec(file.name)?.[1]?.toLowerCase();
  return mimeCategories.get(file.type.toLowerCase()) ?? (extension ? extensions.get(extension) : undefined);
}

export function groupFiles(files: readonly File[]) {
  const groups = new Map<Category, File[]>();
  const unsupported: string[] = [];
  for (const file of files) {
    const category = fileCategory(file);
    if (!category) {
      unsupported.push(file.name);
      continue;
    }
    const group = groups.get(category) ?? [];
    group.push(file);
    groups.set(category, group);
  }
  // Ties follow the order in which the user added files.
  const first = [...groups].sort(([, a], [, b]) => b.length - a.length)[0]?.[0];
  return { groups, unsupported, first };
}

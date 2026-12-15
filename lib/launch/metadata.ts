import type { Metadata } from 'next';
import { SITE_NAME, SITE_URL } from '../site-config';
import { siteDescription } from './site';

export function absolute(path: string) {
  return new URL(path, SITE_URL).href;
}

export function pageMetadata(path: string, title: string, description: string, image = 'filekit') {
  const url = absolute(path);
  const share = {
    url: absolute('/share/' + image + '.png'), width: 1200, height: 630, alt: title,
  };
  return {
    title, description, alternates: { canonical: url },
    openGraph: { url, title, description, siteName: SITE_NAME, type: 'website', images: [share] },
    twitter: { card: 'summary_large_image', title, description, images: [share], site: '@kimwmac' },
  } satisfies Metadata;
}

export const homeMetadata = pageMetadata('/', 'FileKit – Free Online File Tools, No Signup, No Uploads', siteDescription.short);

export const categoryMetadata = {
  data: pageMetadata('/data/', 'CSV, Excel and JSON Tools | FileKit', 'Clean, convert and combine CSV, Excel and JSON. Files never leave your device.'),
  image: pageMetadata('/images/', 'Image Tools – Free, No Signup | FileKit',
    'Resize, crop, compress, upscale, convert, and remove backgrounds from images. Files never leave your device.', 'images'),
  pdf: pageMetadata('/pdf/', 'PDF Tools – Free, No Signup | FileKit',
    'Merge, split, compress, edit and sign, convert, and make scanned PDFs searchable. Files never leave your device.', 'pdf'),
  audio: pageMetadata('/audio/', 'Audio Tools – Free, No Signup | FileKit',
    'Trim, merge, fade, normalize, and convert audio. Files never leave your device.', 'audio'),
  video: pageMetadata('/video/', 'Video Tools – Free, No Signup | FileKit',
    'Trim, crop, compress, merge, and convert videos, or extract their audio. Files never leave your device.', 'video'),
  social: pageMetadata('/social/', 'Social Image Tools – Free, No Signup | FileKit',
    'Resize images for six social platforms, make Instagram grids and carousels, and style post screenshots on your device.', 'social'),
};

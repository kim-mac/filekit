import type { Metadata } from 'next';
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from '../site-config';

export function absolute(path: string) {
  return new URL(path, SITE_URL).href;
}

export function pageMetadata(path: string, title: string, description: string, image = 'filekit'): Metadata {
  const url = absolute(path);
  const share = {
    url: absolute('/share/' + image + '.png'), width: 1200, height: 630, alt: title,
  };
  return {
    title, description, alternates: { canonical: url },
    openGraph: { url, title, description, siteName: 'FileKit', type: 'website', images: [share] },
    twitter: { card: 'summary_large_image', title, description, images: [share], site: '@kimwmac' },
  };
}

export const homeMetadata = pageMetadata('/', SITE_NAME, SITE_DESCRIPTION);

export const categoryMetadata = {
  image: pageMetadata('/images/', 'Image editing and conversion · FileKit', 'Resize, crop, blur, upscale, remove backgrounds, and convert photos on your device.', 'images'),
  pdf: pageMetadata('/pdf/', 'PDF editing and conversion · FileKit', 'Merge, split, compress, edit, secure, and convert PDFs in your browser without uploading.', 'pdf'),
  audio: pageMetadata('/audio/', 'Audio editing and conversion · FileKit', 'Trim, merge, fade, normalize, and convert audio locally in your browser.', 'audio'),
  video: pageMetadata('/video/', 'Video editing and conversion · FileKit', 'Trim, compress, crop, and convert videos on your device, or extract audio and frames.', 'video'),
};

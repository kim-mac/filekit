import type { MetadataRoute } from 'next';

export const dynamic = 'force-static';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/', name: 'FileKit', short_name: 'FileKit', start_url: '/', scope: '/', lang: 'en',
    description: 'Private tools for images, PDFs, audio, and video.',
    theme_color: '#126c3c', background_color: '#ffffff', display: 'standalone',
    icons: [
      ...[48, 72, 96, 144, 192, 256, 384, 512].map(size => ({
        src: `/icons/filekit-${size}.png`, sizes: `${size}x${size}`, type: 'image/png', purpose: 'any' as const,
      })),
      { src: '/icons/filekit-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}

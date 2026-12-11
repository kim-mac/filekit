import type { MetadataRoute } from 'next';

import { siteDescription } from '../lib/launch/site';

export const dynamic = 'force-static';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/', name: 'FileKit', short_name: 'FileKit', start_url: '/', scope: '/', lang: 'en',
    description: siteDescription.short,
    categories: ['utilities', 'productivity'],
    shortcuts: [{ name: 'Browse FileKit tools', url: '/tools/' }],
    theme_color: '#126c3c', background_color: '#ffffff', display: 'standalone',
    icons: [192, 512].flatMap(size => [
      { src: `/brand/light/icon-${size}.png`, sizes: `${size}x${size}`, type: 'image/png', purpose: 'any' as const },
      { src: `/brand/maskable-${size}.png`, sizes: `${size}x${size}`, type: 'image/png', purpose: 'maskable' as const },
    ]),
  };
}

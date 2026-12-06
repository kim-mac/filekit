import type { MetadataRoute } from 'next';
import { absolute } from '../lib/launch/metadata';

export const dynamic = 'force-static';

export default function robots(): MetadataRoute.Robots {
  // Cloudflare can prepend its managed bot preferences. Keep the origin policy simple.
  return { rules: { userAgent: '*', allow: '/' }, sitemap: absolute('/sitemap.xml') };
}

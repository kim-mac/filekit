import type { MetadataRoute } from 'next';
import { knownPages } from '../lib/launch/discovery';
import { absolute } from '../lib/launch/metadata';

export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  return knownPages.map(path => ({ url: absolute(path) }));
}

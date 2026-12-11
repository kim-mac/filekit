import type { MetadataRoute } from 'next';
import { knownPages } from '../lib/launch/discovery';
import { absolute } from '../lib/launch/metadata';
import { lastUpdated } from '../lib/launch/updated';

export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  return knownPages.map(path => ({ url: absolute(path), lastModified: lastUpdated(path) }));
}

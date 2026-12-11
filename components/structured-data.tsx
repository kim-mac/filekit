import { absolute } from '../lib/launch/metadata';
import { organizationId, websiteId } from '../lib/launch/page-schema';
import { siteDescription } from '../lib/launch/site';
import { GITHUB_URL, SITE_NAME, SOCIAL_URL } from '../lib/site-config';

export const siteSchema = [
  { '@type': 'Organization', '@id': organizationId, name: SITE_NAME, url: absolute('/'),
    description: siteDescription.long, logo: absolute('/brand/light/icon-512.png'), sameAs: [GITHUB_URL, SOCIAL_URL] },
  { '@type': 'WebSite', '@id': websiteId, name: SITE_NAME,
    url: absolute('/'), description: siteDescription.long, publisher: { '@id': organizationId }, inLanguage: 'en' },
];

export function StructuredData({ nodes }: { nodes: readonly object[] }) {
  const json = JSON.stringify({ '@context': 'https://schema.org', '@graph': nodes }).replaceAll('<', '\\u003c');
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}

import { absolute } from '../lib/launch/metadata';
import { GITHUB_URL, SITE_DESCRIPTION, SITE_NAME, SOCIAL_URL } from '../lib/site-config';

const organization = absolute('/#organization');
export const siteSchema = [
  { '@type': 'Organization', '@id': organization, name: 'FileKit', url: absolute('/'),
    description: SITE_NAME, logo: absolute('/brand/light/icon-512.png'), sameAs: [GITHUB_URL, SOCIAL_URL] },
  { '@type': 'WebSite', '@id': absolute('/#website'), name: 'FileKit', alternateName: SITE_NAME,
    url: absolute('/'), description: SITE_DESCRIPTION, publisher: { '@id': organization }, sameAs: [GITHUB_URL, SOCIAL_URL], inLanguage: 'en' },
];

export function StructuredData({ nodes }: { nodes: readonly object[] }) {
  const json = JSON.stringify({ '@context': 'https://schema.org', '@graph': nodes }).replaceAll('<', '\u003c');
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}

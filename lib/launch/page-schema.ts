import { absolute, type pageMetadata } from './metadata';
import { lastUpdated } from './updated';

export const websiteId = absolute('/#website');
export const organizationId = absolute('/#organization');

export function webPageFields(path: string) {
  const url = absolute(path);
  return {
    '@id': url + '#webpage', url, dateModified: lastUpdated(path), isPartOf: { '@id': websiteId }, inLanguage: 'en',
  };
}

export function webPageSchema(metadata: ReturnType<typeof pageMetadata>) {
  const path = new URL(metadata.alternates.canonical).pathname;
  return { '@type': 'WebPage', ...webPageFields(path), name: metadata.title, description: metadata.description };
}

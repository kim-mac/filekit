import { absolute } from './metadata';
import { toolHref, type TaskPage } from './catalog';
import { organizationId, webPageFields } from './page-schema';

export function toolSchema(page: TaskPage, category: string) {
  const path = toolHref(page.slug);
  const url = absolute(path);
  const applicationId = url + '#application';
  const breadcrumbs = [{ name: 'FileKit', path: '/' }, { name: 'Tools', path: '/tools/' }, { name: page.task, path }];
  return [
    { '@type': 'SoftwareApplication', '@id': applicationId, name: page.heading, url, operatingSystem: 'Any',
      applicationCategory: 'UtilitiesApplication', applicationSubCategory: category, description: page.answer,
      offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' }, isAccessibleForFree: true,
      image: absolute('/share/' + page.slug + '.png'), publisher: { '@id': organizationId } },
    { '@type': 'FAQPage', ...webPageFields(path), name: page.heading, description: page.description,
      about: { '@id': applicationId }, mainEntity: page.faq.map(({ question, answer }) => ({
      '@type': 'Question', name: question, acceptedAnswer: { '@type': 'Answer', text: answer },
    })) },
    { '@type': 'HowTo', name: page.howTo, description: page.answer,
      step: page.steps.map((text, index) => ({ '@type': 'HowToStep', position: index + 1, text, url: `${url}#step-${index + 1}` })) },
    { '@type': 'BreadcrumbList', itemListElement: breadcrumbs.map(({ name, path }, index) =>
      ({ '@type': 'ListItem', position: index + 1, name, item: absolute(path) })) },
  ];
}

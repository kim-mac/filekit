import { absolute } from './metadata';
import { toolHref, type TaskPage } from './catalog';

export function toolSchema(page: TaskPage, category: string) {
  const path = toolHref(page.slug);
  const url = absolute(path);
  const breadcrumbs = [{ name: 'FileKit', path: '/' }, { name: 'Tools', path: '/tools/' }, { name: page.task, path }];
  return [
    { '@type': 'SoftwareApplication', name: page.heading, url, operatingSystem: 'Any',
      applicationCategory: 'UtilitiesApplication', applicationSubCategory: category, description: page.answer,
      offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' }, isAccessibleForFree: true,
      image: absolute('/share/' + page.slug + '.png'), publisher: { '@id': absolute('/#organization') } },
    { '@type': 'FAQPage', mainEntity: page.faq.map(({ question, answer }) => ({
      '@type': 'Question', name: question, acceptedAnswer: { '@type': 'Answer', text: answer },
    })) },
    { '@type': 'HowTo', name: page.howTo, description: page.answer,
      step: page.steps.map((text, index) => ({ '@type': 'HowToStep', position: index + 1, text, url: `${url}#step-${index + 1}` })) },
    { '@type': 'BreadcrumbList', itemListElement: breadcrumbs.map(({ name, path }, index) =>
      ({ '@type': 'ListItem', position: index + 1, name, item: absolute(path) })) },
  ];
}

import { categories } from '../core/categories';
import { GITHUB_URL, SITE_NAME } from '../site-config';
import { formatName, taskPages, toolHref } from './catalog';
import { comparisons } from './comparisons';
import { formats } from './formats';
import { absolute } from './metadata';

export const knownPages = ['/', ...categories.map(({ href }) => href), '/tools/', '/about/', '/about/licenses/',
  '/formats/', '/privacy/', '/compare/', ...Object.keys(comparisons).map(slug => '/compare/' + slug + '/'),
  ...taskPages.map(({ slug }) => toolHref(slug))];

export function llmsText(full = false) {
  const sections = [
    '# ' + SITE_NAME,
    '> FileKit is a free browser app for images, PDFs, audio, and video. It edits and converts local files without uploads, accounts, or tracking scripts.',
    'Originals, previews, edits, and exports stay on the device. Codecs and models download as same-origin static assets. After caching those assets, the tools can run offline.',
    'License: [MIT](' + GITHUB_URL + '/blob/main/LICENSE). [Source](' + GITHUB_URL + ') and [third-party licenses](' + absolute('/about/licenses/') + ').',
    '## Reference\n\n' + [
      ['About FileKit', '/about/'], ['Privacy and verification', '/privacy/'], ['Formats and limits', '/formats/'],
      ['Tool directory', '/tools/'], ['Web tool comparisons', '/compare/'],
      ...(!full ? [['Extended reference', '/llms-full.txt']] : []),
    ].map(([label, path]) => '- [' + label + '](' + absolute(path) + ')').join('\n'),
    ...categories.map(({ id, href, name }) => [
      '## ' + name,
      '[Open the ' + name + ' workspace](' + absolute(href) + ').',
      'Input: ' + formats[id].input.map(formatName).join(', ') + '. Output: ' + formats[id].output.map(formatName).join(', ') + '.',
      formats[id].detail,
      ...taskPages.filter(({ workspace }) => workspace.category === id).map(({ task, slug, answer, steps, faq }) => {
        const link = '[' + task + '](' + absolute(toolHref(slug)) + ')';
        if (!full) return '- ' + link;
        return [
          '### ' + link, answer, steps.map((step, index) => (index + 1) + '. ' + step).join('\n'),
          ...faq.map(({ question, answer }) => '**' + question + '** ' + answer),
        ].join('\n\n');
      }),
    ].join('\n\n')),
  ];
  return sections.join('\n\n') + '\n';
}

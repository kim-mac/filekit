import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SiteFooter } from '../../../components/site-footer';
import { SiteHeader } from '../../../components/site-header';
import { StructuredData } from '../../../components/structured-data';
import { EmbeddedWorkspace } from '../../../components/workspace/embedded-workspace';
import { categories } from '../../../lib/core/categories';
import { taskPages, toolHref } from '../../../lib/launch/catalog';
import { absolute, pageMetadata } from '../../../lib/launch/metadata';

type Props = { params: Promise<{ slug: string }> };
export const dynamicParams = false;

export function generateStaticParams() {
  return taskPages.map(({ slug }) => ({ slug }));
}

async function getTask({ params }: Props) {
  const { slug } = await params;
  const page = taskPages.find(task => task.slug === slug);
  if (!page) notFound();
  return page;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const page = await getTask(props);
  return pageMetadata(toolHref(page.slug), page.task + ' · FileKit', page.answer, page.slug);
}

export default async function ToolPage(props: Props) {
  const page = await getTask(props);
  const { task, workspace, answer, steps, faq, slug } = page;
  const category = categories.find(({ id }) => id === workspace.category)!;
  const href = toolHref(slug);
  const question = 'How do I ' + task[0].toLowerCase() + task.slice(1) + ' without uploading it?';
  const related = taskPages.filter(other => other.slug !== slug && other.workspace.category === category.id);
  const neighbors = related.filter(other => other.keywords.split(' ').some(word => word.length > 1 && page.keywords.split(' ').includes(word)));
  const links = [...new Map([...neighbors, ...related].map(other => [other.slug, other])).values()].slice(0, 5);
  const breadcrumbs = [{ name: 'FileKit', path: '/' }, { name: category.name, path: category.href }, { name: task, path: href }];
  const nodes = [
    { '@type': 'SoftwareApplication', name: task + ' · FileKit', url: absolute(href), operatingSystem: 'Any',
      applicationCategory: 'UtilitiesApplication', applicationSubCategory: category.name, description: answer,
      offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' }, isAccessibleForFree: true,
      image: absolute('/share/' + slug + '.png'), publisher: { '@id': absolute('/#organization') } },
    { '@type': 'FAQPage', mainEntity: faq.map(({ question, answer }) => ({
      '@type': 'Question', name: question, acceptedAnswer: { '@type': 'Answer', text: answer },
    })) },
    { '@type': 'HowTo', name: question, description: answer,
      step: steps.map((text, index) => ({ '@type': 'HowToStep', position: index + 1, text, url: absolute(href + '#step-' + (index + 1)) })) },
    { '@type': 'BreadcrumbList', itemListElement: breadcrumbs.map(({ name, path }, index) =>
      ({ '@type': 'ListItem', position: index + 1, name, item: absolute(path) })) },
  ];

  return <>
    <SiteHeader current={category.id} />
    <main>
      <article>
        <header className="launch-article tool-intro page-container">
          <h1>{task}</h1>
          <p>{answer}</p>
        </header>
        <EmbeddedWorkspace workspace={workspace} />
        <div className="launch-article page-container">
          <section aria-labelledby="how-it-works">
            <h2 id="how-it-works">{question}</h2>
            <ol>{steps.map((text, index) => <li id={'step-' + (index + 1)} key={text}>{text}</li>)}</ol>
          </section>
          <section>
            <h2>Why FileKit?</h2>
            <p>Files stay on your device. FileKit is free and open source, requires no account, and works offline after you cache the assets you need.</p>
            <p><a href="/privacy/">How to verify local processing</a> · <a href="/formats/">Supported formats and limits</a></p>
          </section>
          <section>
            <h2>Frequently asked questions</h2>
            {faq.map(({ question, answer }) => <div key={question}><h3>{question}</h3><p>{answer}</p></div>)}
          </section>
          <nav aria-label="Related tools">
            <h2>Related tools</h2>
            <ul>{links.map(link => <li key={link.slug}><a href={toolHref(link.slug)}>{link.task}</a></li>)}</ul>
          </nav>
          <StructuredData nodes={nodes} />
        </div>
      </article>
    </main>
    <div className="page-container"><SiteFooter /></div>
  </>;
}

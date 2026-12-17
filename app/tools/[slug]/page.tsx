import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SiteHeader } from '../../../components/site-header';
import { StructuredData } from '../../../components/structured-data';
import { ToolContent } from '../../../components/tool-content';
import { EmbeddedWorkspace } from '../../../components/workspace/embedded-workspace';
import { workspaceCategories as categories } from '../../../lib/core/categories';
import { convertHref, taskPages, toolHref } from '../../../lib/launch/catalog';
import { pageMetadata } from '../../../lib/launch/metadata';
import { toolSchema } from '../../../lib/launch/tool-schema';
import { socialHref } from '../../../lib/social/presets';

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
  return pageMetadata(toolHref(page.slug), page.title, page.description, page.slug);
}

export default async function ToolPage(props: Props) {
  const page = await getTask(props);
  const { heading, workspace, answer } = page;
  const convert = convertHref(workspace);
  const category = categories.find(({ id }) => id === workspace.category)!;

  return <div className="astra">
    <SiteHeader current={category.id} />
    <main>
      <article>
        <header className="launch-article tool-intro page-container">
          <h1>{heading}</h1>
          <p>{answer}</p>
          {workspace.category === 'data' && !convert && <p><a href={'/data/?tool=' + workspace.tool}>Open in Data</a></p>}
          {convert && <p><a href={convert}>Open Convert in {category.name}</a></p>}
          {page.slug === 'circle-crop' && <p><a href="/images/?tool=crop&shape=circle">Open Circle crop in Images</a></p>}
          {page.slug === 'combine-videos' && <p><a href="/video/?tool=combine">Open Combine in Video</a> · <a href="/tools/combine-images/">Combine Images</a></p>}
          {page.slug === 'combine-images' && <p><a href="/images/?tool=combine">Open Combine in Images</a> · <a href="/tools/combine-videos/">Combine Videos Side by Side</a></p>}
          {page.slug === 'favicon-generator' && <p><a href="/images/?tool=favicon">Open Favicon in Images</a></p>}
          {page.slug === 'watermark-image' && <p><a href="/images/?tool=watermark">Open Watermark in Images</a></p>}
          {workspace.category === 'social' && <p><a href={socialHref(workspace.platform, workspace.tool)}>Open in Social</a></p>}
        </header>
        <EmbeddedWorkspace workspace={workspace} />
        <div className="launch-article page-container">
          <ToolContent page={page} />
          <StructuredData nodes={toolSchema(page, category.name)} />
        </div>
      </article>
    </main>
  </div>;
}

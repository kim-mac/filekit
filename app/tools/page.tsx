import { LaunchArticle } from '../../components/launch-article';
import { categories } from '../../lib/core/categories';
import { taskPages, toolHref } from '../../lib/launch/catalog';
import { pageMetadata } from '../../lib/launch/metadata';

export const metadata = pageMetadata('/tools/', 'FileKit tool directory', 'Browse all on-device FileKit editing tools and file format conversions.');

export default function Tools() {
  return <LaunchArticle title="FileKit tools">
    <p>Open a tool to edit or convert a file directly in your browser.</p>
    {categories.map(({ id, name }) => <section key={id}>
      <h2>{name}</h2>
      <ul className="launch-tool-list">{taskPages.filter(page => page.workspace.category === id)
        .map(page => <li key={page.slug}><a href={toolHref(page.slug)}>{page.task}</a></li>)}</ul>
    </section>)}
  </LaunchArticle>;
}

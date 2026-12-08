import { ArrowUpRight, AudioLines, FileText, Image, Video } from 'lucide-react';
import { LaunchArticle } from '../../components/launch-article';
import { categories } from '../../lib/core/categories';
import { taskPages, toolHref } from '../../lib/launch/catalog';
import { pageMetadata } from '../../lib/launch/metadata';

export const metadata = pageMetadata('/tools/', 'FileKit tool directory', 'Browse all on-device FileKit editing tools and file format conversions.');

const icons = { image: Image, pdf: FileText, audio: AudioLines, video: Video };

export default function Tools() {
  return <LaunchArticle title="FileKit tools" intro="Open a tool to edit or convert a file directly in your browser.">
    {categories.map(({ id, name }) => {
      const Icon = icons[id];
      return <section key={id} className="reference-directory">
        <h2><span className="category-icon"><Icon size={22} aria-hidden /></span>{name}</h2>
        <ul className="reference-tool-grid" role="list">{taskPages.filter(page => page.workspace.category === id)
          .map(({ slug, task, steps }) => <li key={slug}>
            <a className="reference-tool" href={toolHref(slug)}>
              <Icon size={18} aria-hidden />
              <span><strong>{task}</strong><small>{steps[1]}</small></span>
              <ArrowUpRight size={16} aria-hidden />
            </a>
          </li>)}</ul>
      </section>;
    })}
  </LaunchArticle>;
}

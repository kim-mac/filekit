import { ArrowUpRight, AudioLines, FileText, Image, PanelsTopLeft, Table2, Video } from 'lucide-react';
import { LaunchArticle } from '../../components/launch-article';
import { workspaceCategories as categories } from '../../lib/core/categories';
import { taskPages, toolHref } from '../../lib/launch/catalog';
import { pageMetadata } from '../../lib/launch/metadata';
import { isConversion } from '../../lib/launch/tool-links';

export const metadata = pageMetadata('/tools/', 'File Tools – Free, No Signup | FileKit',
  'Browse free file tools with no signup or uploads. Edit images and PDFs, extract video soundtracks, or convert audio on your device.');

const icons = { image: Image, pdf: FileText, audio: AudioLines, video: Video, social: PanelsTopLeft, data: Table2 };
const groups = [{ conversion: false, label: 'Editing tools' }, { conversion: true, label: 'Format conversions' }];

export default function Tools() {
  return <LaunchArticle title="FileKit tools — free, no signup" intro="Find a tool to edit or convert images, PDFs, audio, video, and data. Every tool runs in your browser for free with no file uploads or account.">
    {categories.map(({ id, name }) => {
      const Icon = icons[id];
      const pages = taskPages.filter(page => page.workspace.category === id);
      return <section key={id} className="reference-directory" data-category={id}>
        <h2><span className="category-icon"><Icon size={22} aria-hidden /></span>{name}</h2>
        {groups.filter(({ conversion }) => !conversion || id !== 'social').map(({ conversion, label }) => <div key={label}>
          <h3>{label}</h3>
          <ul className="reference-tool-grid" role="list">{pages.filter(page => isConversion(page) === conversion)
            .map(({ slug, task }) => <li key={slug}>
              <a className="reference-tool" href={toolHref(slug)}>
                <Icon size={18} aria-hidden />
                <strong>{task}</strong>
                <ArrowUpRight size={16} aria-hidden />
              </a>
            </li>)}</ul>
        </div>)}
      </section>;
    })}
  </LaunchArticle>;
}

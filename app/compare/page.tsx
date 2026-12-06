import { LaunchArticle } from '../../components/launch-article';
import { comparisons } from '../../lib/launch/comparisons';
import { pageMetadata } from '../../lib/launch/metadata';

export const metadata = pageMetadata('/compare/', 'Compare FileKit with other file tools', 'Compare how FileKit and other web tools handle file processing, accounts, limits, and pricing.');

export default function Compare() {
  return <LaunchArticle title="Compare web file tools">
    <p>Compare FileKit with other web tools for common tasks. Each comparison refers to the named web tool and its published documentation.</p>
    <ul>{Object.entries(comparisons).map(([slug, { name, task }]) => <li key={slug}>
      <a href={'/compare/' + slug + '/'}>FileKit and {name}</a> for {task}
    </li>)}</ul>
  </LaunchArticle>;
}

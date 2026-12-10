import { categories } from '../lib/core/categories';
import type { Category } from '../lib/core/contracts';
import { featuredToolLinks } from '../lib/launch/tool-links';

export function CategoryToolLinks({ category }: { category: Category }) {
  const name = categories.find(({ id }) => id === category)?.name;
  return <div className="page-container home-footer">
    <nav aria-label={`${name} tool guides`}>
      {featuredToolLinks(category).map(({ label, href }) => <a key={href} href={href}>{label}</a>)}
      <a href="/tools/">All FileKit tools</a>
    </nav>
  </div>;
}

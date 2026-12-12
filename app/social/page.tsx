import { CategoryToolLinks } from '../../components/category-tool-links';
import { SiteHeader } from '../../components/site-header';
import { StructuredData } from '../../components/structured-data';
import { SocialWorkspace } from '../../components/workspace/social/social-workspace';
import { categoryMetadata } from '../../lib/launch/metadata';
import { webPageSchema } from '../../lib/launch/page-schema';

export const metadata = categoryMetadata.social;

export default function SocialPage() {
  return <div className="images-page social-page editor-page">
    <StructuredData nodes={[webPageSchema(metadata)]} />
    <SiteHeader current="social" />
    <div data-accent="green"><SocialWorkspace /></div>
    <CategoryToolLinks category="social" />
  </div>;
}

import { categoryMetadata } from '../../lib/launch/metadata';
import { CategoryToolLinks } from '../../components/category-tool-links';
import { SiteHeader } from '../../components/site-header';
import { StructuredData } from '../../components/structured-data';
import { webPageSchema } from '../../lib/launch/page-schema';
import { ImageWorkspace } from '../../components/workspace/image-workspace';

export const metadata = categoryMetadata.image;

export default function ImagesPage() {
  return (
    <div className="images-page editor-page">
      <StructuredData nodes={[webPageSchema(metadata)]} />
      <SiteHeader current="image" />
      <div data-accent="green"><ImageWorkspace /></div>
      <CategoryToolLinks category="image" />
    </div>
  );
}

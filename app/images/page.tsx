import { categoryMetadata } from '../../lib/launch/metadata';
import { CategoryToolLinks } from '../../components/category-tool-links';
import { SiteHeader } from '../../components/site-header';
import { ImageWorkspace } from '../../components/workspace/image-workspace';

export const metadata = categoryMetadata.image;

export default function ImagesPage() {
  return (
    <div className="images-page editor-page">
      <SiteHeader current="image" />
      <div data-accent="green"><ImageWorkspace /></div>
      <CategoryToolLinks category="image" />
    </div>
  );
}

import { categoryMetadata } from '../../lib/launch/metadata';
import { CategoryToolLinks } from '../../components/category-tool-links';
import { SiteHeader } from '../../components/site-header';
import { StructuredData } from '../../components/structured-data';
import { webPageSchema } from '../../lib/launch/page-schema';
import { VideoWorkspace } from '../../components/workspace/video/video-workspace';

export const metadata = categoryMetadata.video;

export default function VideoPage() {
  return <div className="video-page editor-page">
    <StructuredData nodes={[webPageSchema(metadata)]} />
    <SiteHeader current="video" />
    <div data-accent="green"><VideoWorkspace /></div>
    <CategoryToolLinks category="video" />
  </div>;
}

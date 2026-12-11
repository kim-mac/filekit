import { categoryMetadata } from '../../lib/launch/metadata';
import { CategoryToolLinks } from '../../components/category-tool-links';
import { SiteHeader } from '../../components/site-header';
import { StructuredData } from '../../components/structured-data';
import { webPageSchema } from '../../lib/launch/page-schema';
import { AudioWorkspace } from '../../components/workspace/audio/audio-workspace';

export const metadata = categoryMetadata.audio;

export default function AudioPage() {
  return <div className="audio-page editor-page">
    <StructuredData nodes={[webPageSchema(metadata)]} />
    <SiteHeader current="audio" />
    <div data-accent="green"><AudioWorkspace /></div>
    <CategoryToolLinks category="audio" />
  </div>;
}

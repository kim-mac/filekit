import { categoryMetadata } from '../../lib/launch/metadata';
import { SiteHeader } from '../../components/site-header';
import { VideoWorkspace } from '../../components/workspace/video/video-workspace';

export const metadata = categoryMetadata.video;

export default function VideoPage() {
  return <div className="video-page editor-page">
    <SiteHeader current="video" />
    <div data-accent="green"><VideoWorkspace /></div>
  </div>;
}

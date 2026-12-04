import type { Metadata } from 'next';
import { SiteHeader } from '../../components/site-header';
import { VideoWorkspace } from '../../components/workspace/video/video-workspace';

export const metadata: Metadata = { title: 'Video · FileKit' };

export default function VideoPage() {
  return <div className="video-page editor-page">
    <SiteHeader current="video" />
    <div data-accent="green"><VideoWorkspace /></div>
  </div>;
}

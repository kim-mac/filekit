import type { Metadata } from 'next';
import { SiteHeader } from '../../components/site-header';
import { ImageWorkspace } from '../../components/workspace/image-workspace';

export const metadata: Metadata = { title: 'Images · FileKit' };

export default function ImagesPage() {
  return (
    <div className="images-page editor-page">
      <SiteHeader current="image" />
      <div data-accent="green"><ImageWorkspace /></div>
    </div>
  );
}

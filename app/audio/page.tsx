import type { Metadata } from 'next';
import { SiteHeader } from '../../components/site-header';
import { AudioWorkspace } from '../../components/workspace/audio/audio-workspace';

export const metadata: Metadata = { title: 'Audio · FileKit' };

export default function AudioPage() {
  return <div className="audio-page editor-page">
    <SiteHeader current="audio" accent="green" />
    <div data-accent="green"><AudioWorkspace /></div>
  </div>;
}

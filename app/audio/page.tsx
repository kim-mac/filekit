import type { Metadata } from 'next';
import { SiteHeader } from '../../components/site-header';
import { AudioWorkspace } from '../../components/workspace/audio/audio-workspace';

export const metadata: Metadata = { title: 'Audio · FileKit' };

export default function AudioPage() {
  return <><SiteHeader current="audio" /><AudioWorkspace /></>;
}

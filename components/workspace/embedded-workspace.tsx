'use client';

import dynamic from 'next/dynamic';
import type { WorkspaceLaunch } from '../../lib/launch/workspace-launch';
import './pdf/pdf-workspace.css';

const Images = dynamic(() => import('./image-workspace').then(module => module.ImageWorkspace));
const Pdf = dynamic(() => import('./pdf/pdf-workspace').then(module => module.PdfWorkspace));
const Audio = dynamic(() => import('./audio/audio-workspace').then(module => module.AudioWorkspace));
const Video = dynamic(() => import('./video/video-workspace').then(module => module.VideoWorkspace));
const Social = dynamic(() => import('./social/social-workspace').then(module => module.SocialWorkspace));

export function EmbeddedWorkspace({ workspace }: { workspace: WorkspaceLaunch }) {
  switch (workspace.category) {
    case 'image': return <div className="images-page editor-page astra" data-accent="green"><Images embedded {...workspace} /></div>;
    case 'pdf': return <Pdf embedded {...workspace} />;
    case 'audio': return <div className="audio-page editor-page astra" data-accent="green"><Audio embedded {...workspace} /></div>;
    case 'video': return <div className="video-page editor-page astra" data-accent="green"><Video embedded {...workspace} /></div>;
    case 'social': return <div className="images-page social-page editor-page astra" data-accent="green"><Social embedded {...workspace} /></div>;
  }
}

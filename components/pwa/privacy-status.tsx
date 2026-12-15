'use client';

import { ScrollArea } from '../ui/scroll-area';
import { Download, ShieldCheck } from 'lucide-react';
import { Dialog, Popover } from 'radix-ui';
import { useState } from 'react';
import { workspaceCategories as categories } from '../../lib/core/categories';
import { Button } from '../ui/button';
import { useOfflineApp } from './offline-app';

const offlineTools = {
  image: 'Crop, resize, blur, and common image formats',
  pdf: 'Organize, edit, and export PDFs',
  audio: 'Trim, edit, and export audio',
  video: 'Trim, edit, and export video',
  data: 'Clean, convert, merge and split CSV, Excel and JSON files',
  social: 'Resize social images, split grids and carousels, and style post screenshots',
};

export function PrivacyStatus() {
  const { status, enabled, installed, installPrompt, refreshStatus } = useOfflineApp();
  const [installHelp, setInstallHelp] = useState(false);
  const imageModels = status?.models.filter(model => model.category === 'image') ?? [];
  const ocrPacks = status?.models.filter(model => model.category === 'pdf' && model.ready) ?? [];

  function install() {
    if (!installPrompt) setInstallHelp(true);
    else void installPrompt.prompt().catch(() => setInstallHelp(true));
  }

  return <Dialog.Root open={installHelp} onOpenChange={setInstallHelp}>
    <Popover.Root onOpenChange={open => { if (open) refreshStatus(); }}>
      <Popover.Trigger asChild>
        <button className="site-action privacy" type="button" aria-label="Files stay on this device" title="Files stay on this device">
          <ShieldCheck size={16} aria-hidden /><span className="privacy-long">Files stay on this device</span>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={8} aria-label="File privacy" className="privacy-status">
          <ScrollArea className="popover-scroll-area">
            <p>Files stay on this device</p>
            {enabled && <>
              <ul className="offline-categories">
                {categories.map(({ id, name }) => <li key={id}>
                  <strong>{name} · {status?.ready ? 'Offline ready' : 'Preparing offline tools'}</strong>
                  {status?.ready && <p>{offlineTools[id]}</p>}
                  {id === 'image' && status?.ready && <details>
                    <summary>Models and extra formats</summary>
                    <ul>{imageModels.map(({ label, ready }) => <li key={label}>{label} · {ready ? 'Ready' : 'One-time download'}</li>)}</ul>
                    <p>BMP, TIFF, ICO, and GIF export · {status.magickReady ? 'Ready' : 'One-time download'}</p>
                  </details>}
                  {id === 'pdf' && status?.ready && <details>
                    <summary>OCR language packs</summary>
                    {ocrPacks.length > 0 && <p>Available offline · {ocrPacks.map(pack => pack.label).join(', ')}</p>}
                    <p>New languages and quality modes download the first time you use them.</p>
                  </details>}
                  {id === 'pdf' && status?.ready && !status.qpdfReady && <p>Protect and Unlock need a one-time download.</p>}
                </li>)}
              </ul>
              {!installed && <Button type="button" variant="outline" onClick={install}><Download aria-hidden /> Install FileKit</Button>}
            </>}
          </ScrollArea>
          <Popover.Arrow className="privacy-status-arrow" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
    <Dialog.Portal>
      <Dialog.Overlay className="offline-install-overlay" />
      <Dialog.Content className="offline-install" data-accent="green">
        <Dialog.Title>Install FileKit</Dialog.Title>
        <Dialog.Description>Open FileKit directly from your home screen or apps list.</Dialog.Description>
        <ul>
          <li><strong>iPhone and iPad</strong><p>In Safari, tap Share, then Add to Home Screen.</p></li>
          <li><strong>Desktop and Android</strong><p>In Chrome or Edge, open the browser menu and choose Install FileKit or Add to Home screen.</p></li>
        </ul>
        <Dialog.Close asChild><Button type="button" variant="outline">Done</Button></Dialog.Close>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

'use client';

import { Clipboard, FolderOpen, Plus, ScanText, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { clipboardFiles } from '../lib/core/clipboard-files';
import { fileCategory, groupFiles } from '../lib/launch/formats';
import { imageOcrId } from '../lib/tools/image/ocr';
import { useFileIntake } from './file-intake';
import { Button } from './ui/button';

export function HomeIntake() {
  const intake = useFileIntake();
  const [dragging, setDragging] = useState(false);
  const [apple, setApple] = useState(false);
  const [pasteHint, setPasteHint] = useState('');
  const [suggestedFiles, setSuggestedFiles] = useState<File[]>();
  const offerTools = useCallback((files: File[]) => {
    if (groupFiles(files).first === 'image') {
      setSuggestedFiles(files);
      setPasteHint('');
    } else {
      setSuggestedFiles(undefined);
      intake?.routeFiles(files);
    }
  }, [intake]);

  useEffect(() => {
    setApple(/Mac|iPhone|iPad|iPod/.test(navigator.userAgent));
  }, []);

  useEffect(() => {
    let depth = 0;
    function enter(event: DragEvent) {
      if (!event.dataTransfer?.types.includes('Files')) return;
      event.preventDefault();
      depth++;
      setDragging(true);
    }
    function over(event: DragEvent) {
      if (!event.dataTransfer?.types.includes('Files')) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    }
    function leave() {
      depth = Math.max(0, depth - 1);
      if (!depth) setDragging(false);
    }
    function drop(event: DragEvent) {
      if (!event.dataTransfer?.types.includes('Files')) return;
      event.preventDefault();
      depth = 0;
      setDragging(false);
      offerTools(Array.from(event.dataTransfer.files));
    }
    function paste(event: ClipboardEvent) {
      if (event.defaultPrevented) return;
      const files = clipboardFiles(event.clipboardData);
      if (!files.length) return;
      event.preventDefault();
      offerTools(files);
    }
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    window.addEventListener('paste', paste);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
      window.removeEventListener('paste', paste);
    };
  }, [offerTools]);

  async function pasteFile() {
    setPasteHint('');
    try {
      const items = await navigator.clipboard.read();
      const files = await Promise.all(items.flatMap(item => {
        const type = item.types.find(type => fileCategory({ type, name: '' }));
        if (!type) return [];
        const extension = type === 'audio/mpeg' ? 'mp3' : type.split('/')[1].replace(/^x-/, '');
        return [item.getType(type).then(blob => new File([blob], `Pasted file.${extension}`, { type }))];
      }));
      if (files.length) offerTools(files);
      else setPasteHint('No supported file found on the clipboard.');
    } catch {
      setPasteHint(`Use ${apple ? 'Command' : 'Ctrl'}+V or your device’s Paste command.`);
    }
  }

  function openImages(tool?: string) {
    if (suggestedFiles) intake?.routeFiles(suggestedFiles, tool);
    setSuggestedFiles(undefined);
  }

  return <section className="home-intake" aria-labelledby="home-intake-title" data-drag-over={dragging || undefined}>
    <span className="category-icon"><Plus size={28} aria-hidden /></span>
    <div>
      <h2 id="home-intake-title">Drop a file</h2>
      <p role={suggestedFiles ? 'status' : undefined}>{suggestedFiles ? 'Choose a tool for your images.' : 'We’ll open the right tools for it.'}</p>
    </div>
    {suggestedFiles ? <div className="home-intake-actions" role="group" aria-label="Suggested image tools">
      <Button type="button" size="lg" onClick={() => openImages(imageOcrId)}><ScanText aria-hidden />Extract text</Button>
      <Button type="button" size="lg" variant="outline" onClick={() => openImages()}>Open in Images</Button>
      <Button type="button" size="lg" variant="ghost" onClick={() => setSuggestedFiles(undefined)}>Cancel</Button>
    </div> : <div className="home-intake-actions">
      <Button type="button" size="lg" onClick={intake?.openPicker}><FolderOpen aria-hidden />Choose file</Button>
      <Button type="button" size="lg" variant="outline" onClick={() => void pasteFile()} aria-keyshortcuts={apple ? 'Meta+V' : 'Control+V'}>
        <Clipboard aria-hidden />Paste <kbd aria-hidden="true">{apple ? '⌘' : 'Ctrl'} V</kbd>
      </Button>
    </div>}
    <p className="home-intake-private"><ShieldCheck size={14} aria-hidden />Nothing leaves this device</p>
    <p className={pasteHint ? 'home-intake-hint' : 'sr-only'} role="status">{pasteHint}</p>
  </section>;
}

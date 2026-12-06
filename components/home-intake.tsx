'use client';

import { FolderOpen } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useFileIntake } from './file-intake';
import { Button } from './ui/button';

export function HomeIntake() {
  const intake = useFileIntake();
  const [dragging, setDragging] = useState(false);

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
    function leave(event: DragEvent) {
      if (!event.dataTransfer?.types.includes('Files')) return;
      depth = Math.max(0, depth - 1);
      if (!depth) setDragging(false);
    }
    function drop(event: DragEvent) {
      if (!event.dataTransfer?.types.includes('Files')) return;
      event.preventDefault();
      depth = 0;
      setDragging(false);
      intake?.routeFiles(Array.from(event.dataTransfer.files));
    }
    function paste(event: ClipboardEvent) {
      if (event.defaultPrevented) return;
      const files = Array.from(event.clipboardData?.files ?? []);
      if (!files.length) return;
      event.preventDefault();
      intake?.routeFiles(files);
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
  }, [intake]);

  return <div className="home-intake">
    <Button onClick={intake?.openPicker}><FolderOpen aria-hidden />Open a file</Button>
    <span>or drop or paste files anywhere</span>
    {dragging && <div className="home-drop-overlay" aria-hidden="true">Drop files to open them</div>}
  </div>;
}

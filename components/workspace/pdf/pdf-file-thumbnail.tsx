import { FileText } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { PageRef } from '../../../lib/tools/pdf/pages';
import type { PreviewResult } from '../../../lib/workers/pdf/types';
import { useObjectUrl } from '../use-object-url';

export function PdfFileThumbnail({ page, render }: {
  page: PageRef;
  render: (page: PageRef, edge: number, includeEdits?: boolean) => Promise<PreviewResult>;
}) {
  const tile = useRef<HTMLSpanElement>(null);
  const [blob, setBlob] = useState<Blob>();
  const url = useObjectUrl(blob);

  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    const observer = new IntersectionObserver(([entry]) => {
      window.clearTimeout(timer);
      if (!entry.isIntersecting || !active) return;
      timer = window.setTimeout(() => {
        observer.disconnect();
        void render(page, 160, true).then(result => {
          if (active) setBlob(result.blob);
        }, () => {
          if (active) setBlob(undefined);
        });
      }, 150);
    });
    observer.observe(tile.current!);
    return () => {
      active = false;
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, [page, render]);

  return <span className="pdf-file-thumbnail" ref={tile}>
    {url ? <img src={url} alt="" draggable={false} /> : <FileText size={21} aria-hidden />}
  </span>;
}

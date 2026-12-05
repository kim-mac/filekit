import { useEffect, useRef } from 'react';
import { formatBytes } from '../../lib/tools/image/size-estimate';
import { Button } from '../ui/button';
import { useObjectUrl } from './use-object-url';

export function ExportDownload({ download }: { download?: { blob: Blob; name: string } }) {
  const url = useObjectUrl(download?.blob);
  const link = useRef<HTMLAnchorElement>(null);
  const attempted = useRef<string>(undefined);
  // A download triggered after worker processing can lose user activation on iOS.
  const manual = typeof navigator !== 'undefined' &&
    (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1));
  useEffect(() => {
    if (!manual && url && attempted.current !== url) {
      attempted.current = url;
      link.current?.click();
    }
  }, [manual, url]);

  if (!download || !url) return null;
  if (manual) return <Button asChild><a href={url} download={download.name}>Save to device</a></Button>;
  return <p className="section-note export-download">
    <span role="status">Downloaded {download.name}</span> · Didn't start?{' '}
    <a ref={link} href={url} download={download.name}>Save again</a>
  </p>;
}

export function ExportSummary({ detail, bytes, exact, unavailable, files }: {
  detail?: string;
  bytes?: number;
  exact?: boolean;
  unavailable?: boolean;
  files: readonly (number | undefined | null)[];
}) {
  const total = files.every(size => typeof size === 'number')
    ? files.reduce<number>((sum, size) => sum + (size ?? 0), 0) : undefined;
  return <div className="export-summary" aria-live="polite">
    {detail && <p className="section-note output-estimate" data-estimated-bytes={bytes}>
      <b>This file:</b> {detail} · <strong>{bytes === undefined ? unavailable ? 'Estimate unavailable' : 'Estimating…' : `${exact ? '' : '≈ '}${formatBytes(bytes)}`}</strong>
    </p>}
    {files.length > 1 && <p className="section-note" data-estimated-bytes={total}>
      <b>ZIP:</b> {files.length} files · <strong>{total === undefined
        ? files.includes(null) ? 'Estimate unavailable' : 'Estimating…' : `≈ ${formatBytes(total)}`}</strong>
    </p>}
  </div>;
}

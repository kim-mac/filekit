import { trackExport } from '@/lib/analytics/client';
import { useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { ImageComparison } from '../../../components/workspace/image-comparison';
import { useObjectUrl } from '../../../components/workspace/use-object-url';
import { Button } from '../../../components/ui/button';
import { OptionLabel } from '../../../components/ui/option-tip';
import { formatBytes, formatDimensions } from './size-estimate';
import { imageOptionTips } from './option-tips';
import type { CompressionFile } from './context';
import type { CompressionResult } from '../../workers/image/types';

export type CompletedCompression = {
  file: CompressionFile;
} & ({ result: CompressionResult; error?: never } | { error: string; result?: never });

export function CompressionRow({ item, comparing, onCompare }: {
  item: CompletedCompression;
  comparing: boolean;
  onCompare: () => void;
}) {
  const { file, result, error } = item;
  const url = useObjectUrl(result?.blob);
  const uploadBytes = file.original.size;
  const baseline = result?.baseline;
  const beforeBytes = baseline?.bytes ?? uploadBytes;
  const saved = result ? ((beforeBytes - result.blob.size) / beforeBytes) * 100 : 0;
  const format = result?.format === 'webp' ? 'WebP' : result?.format.toUpperCase();
  return <li className="compression-row">
    <strong className="compression-name" title={file.original.name}>{file.original.name}</strong>
    {error && <p className="section-note" role="status">{error}</p>}
    {result && <>
      <p className="compression-measure" data-original-bytes={uploadBytes} data-baseline-bytes={beforeBytes}
        data-compressed-bytes={result.blob.size}>
        {baseline && `${baseline.edited ? 'Edited image' : `${format} baseline`}: `}
        {formatBytes(beforeBytes)} → {formatBytes(result.blob.size)} · {Math.abs(saved).toFixed(1)}% {saved < 0 ? 'larger' : 'saved'}
      </p>
      {baseline && result.blob.size > uploadBytes && <p className="section-note">
        Larger than the original file ({formatBytes(uploadBytes)}){baseline.edited ? ' because of the edits.' : '.'}
      </p>}
      <p className="section-note">{formatDimensions(result)} · {format}</p>
      {url && <div className="compression-actions">
        <Button type="button" variant="outline" aria-expanded={comparing} onClick={onCompare}
          aria-label={`Compare ${file.original.name}`}>Compare</Button>
        <Button asChild variant="outline">
          <a href={url} download={result.name} onClick={() => trackExport('image', 'compress', file.original.name, result.name)} aria-label={`Download ${result.name}`}>Download</a>
        </Button>
      </div>}
      {result.alreadyOptimized && <p className="section-note">Already optimized</p>}
      {result.targetMissed && <p className="section-note">Target size could not be reached. The smallest result is available to download.</p>}
      {result.metadataUnavailable && <p className="section-note">Metadata could not be copied to this output.</p>}
      {result.firstFrameOnly && <p className="section-note">The output contains the first frame of the animation.</p>}
    </>}
  </li>;
}

export function CompressionComparison({ file, result, reference }: {
  file: CompressionFile;
  result: CompressionResult;
  reference: Blob;
}) {
  const before = useObjectUrl(reference);
  const after = useObjectUrl(result.blob);
  const [split, setSplit] = useState(50);
  const [actualSize, setActualSize] = useState(false);
  const zoomLabel = useId();
  const viewport = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = viewport.current;
    const media = node?.firstElementChild;
    if (!actualSize || !node || !media) return;
    const observer = new ResizeObserver(() => {
      if (media.getBoundingClientRect().width < result.width - 1) return;
      node.scrollTo((node.scrollWidth - node.clientWidth) / 2, (node.scrollHeight - node.clientHeight) / 2);
      observer.disconnect();
    });
    observer.observe(media);
    return () => observer.disconnect();
  }, [actualSize, result.width]);
  if (!before || !after) return null;
  return <div className="compression-comparison">
    <div role="group" aria-labelledby={zoomLabel}>
      <OptionLabel tip={imageOptionTips.compress.zoom} id={zoomLabel} />
      <div className="compression-actions">
        <Button type="button" variant="outline" aria-pressed={!actualSize} onClick={() => setActualSize(false)}>Fit</Button>
        <Button type="button" variant="outline" aria-pressed={actualSize} onClick={() => setActualSize(true)}>100%</Button>
      </div>
    </div>
    <div ref={viewport} className="compression-viewport checkerboard" role="region" aria-label="Compression comparison" tabIndex={0}>
      <div className="compression-media" data-actual-size={actualSize}
        style={{ '--compression-width': `${result.width}px`, '--comparison-ratio': result.width / result.height } as CSSProperties}>
        <ImageComparison name={`${file.original.name} after compression`} originalUrl={before} editedUrl={after}
          width={result.width} height={result.height} position={split} onPositionChange={setSplit} />
      </div>
    </div>
  </div>;
}

import { Minus, Plus } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { pageRenderKey, type PageRef } from '../../../lib/tools/pdf/pages';
import { engineFailure } from '../../../lib/core/processing-error';
import type { DraftStamp } from '../../../lib/tools/pdf/stamps';
import type { PreviewResult } from '../../../lib/workers/pdf/types';
import { Button } from '../../ui/button';
import { Notice } from '../../ui/notice';
import { Select, SelectOption } from '../../ui/select';
import { OptionField } from '../../ui/option-tip';
import { pdfOptionTips } from '../../../lib/tools/pdf/option-tips';
import { PreviewPanButton } from '../preview-pan';
import { useObjectUrl } from '../use-object-url';
import { usePreviewView } from '../use-preview-view';

export function SinglePage({ page, number, render, draft, controls }: {
  page: PageRef;
  number: number;
  render: (page: PageRef, edge: number, showStamps?: boolean) => Promise<PreviewResult>;
  draft?: DraftStamp;
  controls: HTMLElement | null;
}) {
  const [stage, setStage] = useState<HTMLDivElement | null>(null);
  const [preview, setPreview] = useState<{ key: string; value?: PreviewResult; error?: string }>();
  const [attempt, setAttempt] = useState(0);
  const key = pageRenderKey(page);
  const current = preview?.key === key ? preview : undefined;
  const pageRef = useRef(page);
  pageRef.current = page;
  const value = current?.value;
  const url = useObjectUrl(value?.blob);
  const viewport = usePreviewView(stage, value?.size, page.id);
  useEffect(() => {
    let live = true;
    const timer = window.setTimeout(() => {
      const ref = pageRef.current;
      const stamps = draft ? [
        ...(ref.stamps ?? []).filter(stamp => stamp.kind !== draft.kind), ...(draft.stamp ? [draft.stamp] : []),
      ] : ref.stamps;
      void render({ ...ref, stamps }, 2048, true).then(result => {
        if (live) setPreview({ key, value: result });
      }, error => {
        if (live) setPreview({ key, error: engineFailure(error, 'PDF')?.message });
      });
    }, draft ? 180 : 0);
    return () => { live = false; window.clearTimeout(timer); };
  }, [attempt, draft, key, page.stamps, render]);
  return <>
    <div ref={setStage}
      className={`preview-stage pdf-single ${url ? 'is-loaded' : ''} ${viewport.panning ? 'is-panning' : ''} ${viewport.panTool ? 'is-pan-tool' : ''}`}
      aria-busy={!current}>
      {url && value && <div className="preview-plane" style={{
        transform: `translate(${viewport.view.x}px, ${viewport.view.y}px) scale(${viewport.view.scale})`,
      }}>
        <div className="preview-media" style={{ '--preview-ratio': value.size.width / value.size.height } as CSSProperties}>
          <img src={url} alt={`Preview of page ${number}`} draggable={false} />
        </div>
      </div>}
      {!current && <p className="section-note" role="status">Rendering page {number}…</p>}
      {current && !value && <Notice variant="error" onRetry={current.error ? () => {
        setPreview(undefined);
        setAttempt(value => value + 1);
      } : undefined}>{current.error ?? 'This page preview is unavailable. Try another page or export the PDF.'}</Notice>}
    </div>
    {url && controls && createPortal(<div className="zoom-controls" role="group" aria-label="Preview zoom">
      <Button type="button" size="icon" variant="ghost" aria-label="Zoom out" title="Zoom out" onClick={() => viewport.zoom(.8)}><Minus aria-hidden /></Button>
      <OptionField tip={pdfOptionTips.organize.zoom} className="pdf-zoom-field">
        <Select value={viewport.atFit ? 'fit' : viewport.atActualSize ? '100' : 'custom'}
          onValueChange={selection => {
            if (selection === 'fit') viewport.reset();
            else if (selection === '100') viewport.actual();
          }}>
          <SelectOption value="fit">Fit page</SelectOption>
          <SelectOption value="100">100%</SelectOption>
          {!viewport.atFit && !viewport.atActualSize && <SelectOption value="custom">{viewport.percent}%</SelectOption>}
        </Select>
      </OptionField>
      <Button type="button" size="icon" variant="ghost" aria-label="Zoom in" title="Zoom in" onClick={() => viewport.zoom(1.25)}><Plus aria-hidden /></Button>
      <PreviewPanButton active={viewport.panTool} onChange={viewport.setPanTool} />
    </div>, controls)}
  </>;
}

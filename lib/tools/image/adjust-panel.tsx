import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../../../components/ui/button';
import { Notice } from '../../../components/ui/notice';
import { OptionLabel, type OptionTipText } from '../../../components/ui/option-tip';
import { Slider } from '../../../components/ui/slider';
import { adjustRaster } from '../../workers/image/adjust';
import { resizePreview } from '../../workers/image/pixels';
import {
  adjustmentFilters, adjustmentGroups, adjustmentMin, defaultAdjust, hasAdjustments, presetAdjust,
  type AdjustOptions, type Adjustment, type AdjustmentFilter,
} from './adjust-options';
import type { ImageToolContext } from './context';
import { imageOptionTips } from './option-tips';
import './adjust-panel.css';

const tips = imageOptionTips.adjust;
const thumbnails = new WeakMap<Blob, ReadonlyMap<AdjustmentFilter, ImageData>>();

function filterThumbnails(blob: Blob, frame: ImageData) {
  const cached = thumbnails.get(blob);
  if (cached) return cached;
  const small = resizePreview(frame, 144);
  const previews = new Map(adjustmentFilters.map(filter => [
    filter, adjustRaster(small, presetAdjust(filter), new ImageData(small.width, small.height)),
  ]));
  thumbnails.set(blob, previews);
  return previews;
}

function FilterThumbnail({ frame }: { frame: ImageData }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    canvas.current?.getContext('2d')?.putImageData(frame, 0, 0);
  }, [frame]);
  return <canvas ref={canvas} width={frame.width} height={frame.height} aria-hidden />;
}

function LiveAdjustPreview({ frame, options }: { frame: ImageData; options: AdjustOptions }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const output = useMemo(() => new ImageData(frame.width, frame.height), [frame]);
  useLayoutEffect(() => {
    const context = canvas.current?.getContext('2d');
    if (!context) return;
    const next = requestAnimationFrame(() => {
      context.putImageData(adjustRaster(frame, options, output), 0, 0);
      context.canvas.dataset.rendered = 'true';
    });
    return () => cancelAnimationFrame(next);
  }, [frame, options, output]);
  return <canvas ref={canvas} className="adjust-live-preview" width={frame.width} height={frame.height} aria-hidden />;
}

function AdjustmentRange({ name, tip, value, onChange }: {
  name: Adjustment | 'strength'; tip: OptionTipText; value: number; onChange: (value: number) => void;
}) {
  const id = useId();
  const reset = () => onChange(defaultAdjust[name]);
  return <div className="quality-field adjust-range">
    <div className="option-value-label">
      <OptionLabel tip={tip} descriptionId={id} />
      <output>{value}{name === 'strength' ? '%' : ''}</output>
    </div>
    <Slider className="h-11" aria-label={tip[0]} aria-describedby={id} aria-keyshortcuts="0"
      min={adjustmentMin(name)} max={100} value={[value]} onValueChange={([next]) => onChange(next)}
      onDoubleClick={reset} onKeyDown={event => {
        if (event.key !== '0') return;
        event.preventDefault();
        reset();
      }} />
  </div>;
}

export default function AdjustPanel({ value, context, onChange }: {
  value: AdjustOptions; context: ImageToolContext; onChange: (value: AdjustOptions) => void;
}) {
  const { disabled, previewBlob, renderDraft, adjustPreviewTarget, setAdjustPreview, mobile } = context;
  const [source, setSource] = useState<{ blob: Blob; frame?: ImageData }>();
  const [previewEdge, setPreviewEdge] = useState(0);
  const current = source?.blob === previewBlob ? source : undefined;
  useEffect(() => {
    if (disabled || !previewBlob) return;
    let canceled = false;
    const update = (frame?: ImageData) => {
      if (!canceled) setSource({ blob: previewBlob, frame });
    };
    renderDraft().then(update, () => update());
    return () => { canceled = true; };
  }, [disabled, previewBlob, renderDraft]);

  useLayoutEffect(() => {
    if (!adjustPreviewTarget) return;
    const measure = () => setPreviewEdge(Math.min(mobile ? 800 : 1280,
      Math.max(adjustPreviewTarget.clientWidth, adjustPreviewTarget.clientHeight, 1)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(adjustPreviewTarget);
    return () => observer.disconnect();
  }, [adjustPreviewTarget, mobile]);

  const draft = useMemo(() => current?.frame && previewEdge
    ? resizePreview(current.frame, previewEdge) : undefined, [current, previewEdge]);
  const previews = useMemo(() => current?.frame && filterThumbnails(current.blob, current.frame), [current]);
  const visible = Boolean(draft && adjustPreviewTarget && !disabled && hasAdjustments(value));
  useLayoutEffect(() => {
    setAdjustPreview?.(visible);
    return () => { if (visible) setAdjustPreview?.(false); };
  }, [setAdjustPreview, visible]);

  const filterTip = useId();
  const range = (name: Adjustment | 'strength') => <AdjustmentRange key={name} name={name} tip={tips[name]}
    value={value[name]} onChange={next => onChange({ ...value, [name]: next })} />;

  return <>
    {visible && draft && adjustPreviewTarget && createPortal(<LiveAdjustPreview frame={draft} options={value} />, adjustPreviewTarget)}
    <div className="option-fields adjust-fields" role="region" aria-label="Adjustment options" tabIndex={0}>
      <fieldset className="adjust-filters">
        <legend><OptionLabel tip={tips.filter} descriptionId={filterTip} /></legend>
        <div className="adjust-filter-grid">
          {adjustmentFilters.map(filter => {
            const frame = previews?.get(filter);
            return <Button key={filter} type="button" variant="outline"
              aria-pressed={value.filter === filter} aria-describedby={filterTip}
              onClick={() => onChange({ ...presetAdjust(filter), strength: value.strength })}>
              <span className="adjust-thumbnail checkerboard">{frame && <FilterThumbnail frame={frame} />}</span>
              {filter}
            </Button>;
          })}
        </div>
      </fieldset>
      {current && !current.frame && !disabled && <Notice>Live filter previews are unavailable. You can still apply adjustments.</Notice>}
      {range('strength')}
      {adjustmentGroups.map(([label, names]) => <fieldset key={label} className="adjust-group">
        <legend>{label}</legend>
        {names.map(range)}
      </fieldset>)}
    </div>
  </>;
}

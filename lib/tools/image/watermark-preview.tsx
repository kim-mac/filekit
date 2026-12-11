import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../../../components/ui/button';
import type { EditStack } from '../../core/edit-stack';
import { processingMessage } from '../../core/processing-error';
import type { WatermarkDraftResult } from '../../workers/image/types';
import type { ImageToolContext } from './context';
import { clamp, type Point } from './text-options';
import { watermarkTravel, type WatermarkOptions } from './watermark-options';

export function useWatermarkPreview(watermark: ImageToolContext['watermark'], options: WatermarkOptions, enabled: boolean) {
  const revision = watermark?.revision;
  const renderDraft = watermark?.renderDraft;
  const refreshPreview = watermark?.refreshPreview;
  const request = useMemo(() => enabled && revision && renderDraft ? { revision, renderDraft, options } : undefined,
    [enabled, revision, renderDraft, options]);
  const queue = useRef<typeof request>(undefined);
  const active = useRef<EditStack>(undefined);
  const missing = useRef<EditStack>(undefined);
  const rendering = useRef(false);
  const [preview, setPreview] = useState<{ revision: EditStack; draft?: WatermarkDraftResult; error?: string }>();
  useEffect(() => {
    active.current = request?.revision;
    queue.current = request;
    async function paint() {
      rendering.current = true;
      try {
        while (queue.current) {
          const { revision, renderDraft, options } = queue.current;
          queue.current = undefined;
          try {
            const draft = await renderDraft(options);
            if (active.current !== revision) continue;
            if (draft) {
              missing.current = undefined;
              setPreview({ revision, draft });
            } else if (missing.current !== revision && refreshPreview) {
              missing.current = revision;
              queue.current = undefined;
              refreshPreview();
            } else {
              setPreview({ revision, error: 'Could not preview the watermark. Select the image again to retry.' });
            }
          } catch (error) {
            if (active.current === revision) {
              setPreview({ revision, error: processingMessage(error, 'Could not preview the watermark. Try changing a setting.') });
            }
          }
        }
      } finally { rendering.current = false; }
    }
    if (request && !rendering.current) void paint();
    return () => { active.current = undefined; queue.current = undefined; };
  }, [request, refreshPreview]);
  return request && preview?.revision === revision ? preview : undefined;
}

export function WatermarkPreview({ draft, target, options, size, onMove }: {
  draft: WatermarkDraftResult;
  target: Element;
  options: WatermarkOptions;
  size: ImageToolContext['size'];
  onMove: (point: Point) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ id: number; start: Point; position: Point; horizontal: number; vertical: number } | null>(null);
  const { frame, bounds } = draft;
  useLayoutEffect(() => {
    const node = canvas.current;
    node?.getContext('2d')?.putImageData(frame, 0, 0);
  }, [frame]);

  function move(x: number, y: number) {
    const position = { x: clamp(x, 0, 100), y: clamp(y, 0, 100) };
    if (position.x !== options.position.x || position.y !== options.position.y) onMove(position);
  }

  return createPortal(<>
    <canvas className="watermark-preview" ref={canvas} width={frame.width} height={frame.height} aria-hidden />
    {options.layout === 'single' && bounds && <Button type="button" variant="ghost" className="watermark-drag"
      data-preview-edit aria-label="Move watermark" title="Move watermark" aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight"
      style={{ left: `${100 * (bounds.x + bounds.width / 2)}%`, top: `${100 * (bounds.y + bounds.height / 2)}%`,
        width: `${100 * bounds.width}%`, height: `${100 * bounds.height}%` }}
      onPointerDown={event => {
        if (event.button !== 0 || !event.isPrimary) return;
        const area = target.getBoundingClientRect();
        const travel = watermarkTravel(size, { width: bounds.width * size.width, height: bounds.height * size.height }, options.margin);
        drag.current = { id: event.pointerId, start: { x: event.clientX, y: event.clientY }, position: options.position,
          horizontal: area.width * travel.width / size.width, vertical: area.height * travel.height / size.height };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event => {
        const gesture = drag.current;
        if (gesture?.id !== event.pointerId) return;
        move(gesture.position.x + (gesture.horizontal ? 100 * (event.clientX - gesture.start.x) / gesture.horizontal : 0),
          gesture.position.y + (gesture.vertical ? 100 * (event.clientY - gesture.start.y) / gesture.vertical : 0));
      }}
      onLostPointerCapture={() => { drag.current = null; }}
      onKeyDown={event => {
        if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
        event.preventDefault();
        const step = event.shiftKey ? 5 : 1;
        move(options.position.x + (event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0),
          options.position.y + (event.key === 'ArrowDown' ? step : event.key === 'ArrowUp' ? -step : 0));
      }} />}
  </>, target);
}

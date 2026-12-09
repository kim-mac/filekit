import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Notice } from '../../../components/ui/notice';
import type { ImageToolContext } from './context';
import type { Size } from './geometry';
import {
  boxCenter, clampMarkup, drawMarkup, isMarkupStroke, isRoundMarkup, markupVisible,
  maxMarkupPoints, resizeMarkup, snapMarkup, type MarkupItem,
} from './markup-options';
import { framePoint, type Point } from './preview-view';

type Action = 'draw' | 'move' | 'resize' | 'source';
type Guides = { guideX?: number; guideY?: number };
type Gesture = { item: MarkupItem; guides?: Guides };
type Drag = {
  pointer: number; action: Action; start: Point; item: MarkupItem;
  points: Point[]; moved: boolean; current: Gesture;
};

function pointInImage(point: Point, size: Size) {
  return { x: clampMarkup(point.x, 0, size.width), y: clampMarkup(point.y, 0, size.height) };
}

function changePosition(item: MarkupItem, action: Exclude<Action, 'draw'>, delta: Point, size: Size, tolerance: number): Gesture {
  if (action === 'source') {
    return { item: { ...item, source: pointInImage({ x: item.source.x + delta.x, y: item.source.y + delta.y }, size) } };
  }
  if (action === 'resize') {
    const change = isRoundMarkup(item.kind) && Math.abs(delta.y) > Math.abs(delta.x) ? delta.y : delta.x;
    return { item: resizeMarkup(item, item.box.width + change, item.box.height + delta.y, size) };
  }
  const { x, y, guideX, guideY } = snapMarkup({ x: item.box.x + delta.x, y: item.box.y + delta.y }, item.box, size, tolerance);
  return { item: { ...item, box: { ...item.box, x, y } }, guides: { guideX, guideY } };
}

function startAt(template: MarkupItem, point: Point, size: Size): MarkupItem {
  const { width, height } = template.box;
  const box = { width, height, x: clampMarkup(point.x - width / 2, 0, size.width - width),
    y: clampMarkup(point.y - height / 2, 0, size.height - height) };
  return { ...template, source: point, box };
}

function DraftRaster({ items, source, enabled, renderDraft }: {
  items: readonly MarkupItem[]; source: Blob; enabled: boolean; renderDraft: ImageToolContext['renderDraft'];
}) {
  const [draft, setDraft] = useState<{ source: Blob; frame: ImageData }>();
  const [error, setError] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const queue = useRef(Promise.resolve());
  const visible = enabled && items.some(markupVisible);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    let timer: number;
    function render(attempt: number) {
      queue.current = queue.current.then(async () => {
        if (!active) return;
        try {
          const frame = await renderDraft({ toolId: 'markup', options: { items } });
          if (!active) return;
          if (frame) {
            setDraft({ source, frame });
            setError(false);
          } else if (attempt < 3) {
            // A draft from the previous tool may still be using the worker.
            timer = window.setTimeout(() => render(attempt + 1), 120);
          } else {
            setDraft(undefined);
            setError(true);
          }
        } catch {
          if (active) {
            setDraft(undefined);
            setError(true);
          }
        }
      });
    }
    timer = window.setTimeout(() => render(0), 45);
    return () => { active = false; window.clearTimeout(timer); };
  }, [items, renderDraft, source, visible]);

  const frame = visible && draft?.source === source ? draft.frame : undefined;
  useLayoutEffect(() => {
    if (frame) canvas.current?.getContext('2d')?.putImageData(frame, 0, 0);
  }, [frame]);
  return <>
    {frame && <canvas ref={canvas} className="markup-raster" width={frame.width} height={frame.height} aria-hidden="true" />}
    {visible && error && <div className="markup-preview-notice">
      <Notice variant="error">Could not preview markup. Apply markup to try again.</Notice>
    </div>}
  </>;
}

type Props = {
  size: Size; source: Blob; items: readonly MarkupItem[]; selected?: string; template: MarkupItem;
  enabled: boolean; canAdd: boolean; renderDraft: ImageToolContext['renderDraft'];
  label: (item: MarkupItem) => string;
  onSelect: (id: string) => void; onChange: (item: MarkupItem) => void;
  onRemove: (id: string) => void; onAdd: (item: MarkupItem) => void;
};

export function MarkupCanvas({ size, source, items, selected, template, enabled, canAdd, renderDraft,
  label, onSelect, onChange, onRemove, onAdd }: Props) {
  const editor = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [gesture, setGesture] = useState<Gesture>();
  const [unit, setUnit] = useState(1);
  const { width, height } = size;
  const gestureItem = gesture?.item;
  const selection = items.find(item => item.id === selected && !item.hidden);
  const active = gestureItem ?? selection;

  useLayoutEffect(() => {
    const element = editor.current;
    if (!element) return;
    const measure = () => {
      const display = element.getBoundingClientRect().width;
      if (display) setUnit(width / display);
    };
    const stage = element.closest('.preview-stage');
    const sizeObserver = new ResizeObserver(measure);
    sizeObserver.observe(element);
    const zoomObserver = new MutationObserver(measure);
    if (stage) zoomObserver.observe(stage, { attributeFilter: ['data-zoom'] });
    measure();
    return () => { sizeObserver.disconnect(); zoomObserver.disconnect(); };
  }, [width]);

  function pointer(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const point = framePoint({ x: event.clientX, y: event.clientY }, rect);
    return pointInImage({ x: point.x * width, y: point.y * height }, size);
  }

  function start(event: PointerEvent<HTMLDivElement>) {
    if (!enabled || event.button !== 0 || drag.current) return;
    const target = event.target instanceof Element ? event.target.closest<SVGGElement>('[data-markup-action]') : null;
    const hit = items.find(item => item.id === target?.dataset.markupId);
    if (!hit && !canAdd) return;
    const action = hit ? target?.dataset.markupAction as Exclude<Action, 'draw'> : 'draw';
    const point = pointer(event);
    const item = hit ?? startAt(template, point, size);
    if (hit) onSelect(hit.id);
    if (event.pointerType !== 'touch') {
      event.preventDefault();
      (target ?? event.currentTarget).focus({ preventScroll: true });
    }
    if (event.isTrusted) event.currentTarget.setPointerCapture(event.pointerId);
    const current = { item: !hit && isMarkupStroke(item.kind) ? drawMarkup(item, [point], size) : item };
    drag.current = { action, pointer: event.pointerId, start: point, item, points: [point], moved: false, current };
    setGesture(current);
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const state = drag.current;
    if (!enabled || !state || state.pointer !== event.pointerId) return;
    const point = pointer(event);
    const delta = { x: point.x - state.start.x, y: point.y - state.start.y };
    if (!state.moved && Math.hypot(delta.x, delta.y) < 2 * unit) return;
    state.moved = true;
    let next: Gesture;
    if (state.action === 'draw') {
      const last = state.points.at(-1)!;
      if (isMarkupStroke(state.item.kind) && Math.hypot(point.x - last.x, point.y - last.y) >= unit) {
        if (state.points.length === maxMarkupPoints) state.points = state.points.filter((_, index) => index % 2 === 0);
        state.points.push(point);
      }
      const points = isMarkupStroke(state.item.kind) ? state.points : [state.start, point];
      next = { item: drawMarkup(state.item, points, size) };
    } else next = changePosition(state.item, state.action, delta, size, 7 * unit);
    state.current = next;
    setGesture(next);
  }

  function end(event: PointerEvent<HTMLDivElement>) {
    const state = drag.current;
    if (!state || event.pointerId !== state.pointer) return;
    if (event.type === 'pointerup' && enabled) {
      move(event);
      if (state.action === 'draw') onAdd(state.current.item);
      else if (state.moved) onChange(state.current.item);
    }
    drag.current = null;
    setGesture(undefined);
  }

  function keyboard(event: KeyboardEvent<SVGGElement>, item: MarkupItem, action: Exclude<Action, 'draw'>) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      onRemove(item.id);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onSelect(item.id);
    } else {
      const amount = event.shiftKey ? 10 : 1;
      const directions: Record<string, Point> = {
        ArrowLeft: { x: -amount, y: 0 }, ArrowRight: { x: amount, y: 0 },
        ArrowUp: { x: 0, y: -amount }, ArrowDown: { x: 0, y: amount },
      };
      const delta = directions[event.key];
      if (!delta) return;
      event.preventDefault();
      onChange(changePosition(item, action, delta, size, 0).item);
    }
  }

  const draftItems = gestureItem ? gestureItem.id
    ? items.map(item => item.id === gestureItem.id ? gestureItem : item)
    : [...items, gestureItem] : items;
  const radius = 6 * unit;
  const hitRadius = 22 * unit;

  function handle(item: MarkupItem, action: 'resize' | 'source', point: Point, name: string) {
    const { x, y } = pointInImage(point, size);
    return <g className="markup-handle" data-markup-action={action} data-markup-id={item.id} role="button"
      aria-label={name} tabIndex={enabled ? 0 : -1} onKeyDown={event => keyboard(event, item, action)}>
      <circle cx={x} cy={y} r={hitRadius} fill="transparent" />
      <circle cx={x} cy={y} r={radius} className="markup-handle-dot" />
      {action === 'source' && <path className="markup-crosshair"
        d={`M${x - radius} ${y}h${2 * radius}M${x} ${y - radius}v${2 * radius}`} />}
    </g>;
  }

  return <div ref={editor} className="markup-canvas" data-preview-edit data-enabled={enabled}
    tabIndex={enabled ? 0 : undefined} role="group" aria-label="Markup canvas"
    onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}>
    <DraftRaster items={draftItems} source={source} enabled={enabled} renderDraft={renderDraft} />
    <svg className="markup-overlay" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
      {enabled && selected && items.filter(item => !item.hidden).map(item => {
        const { x, y, width, height } = item.box;
        const padX = Math.max(unit * 3, hitRadius - width / 2);
        const padY = Math.max(unit * 3, hitRadius - height / 2);
        return <g key={item.id} role="button" tabIndex={0} className="markup-target" data-markup-action="move"
          data-markup-id={item.id} aria-pressed={item.id === selected} aria-label={label(item) + ' on canvas'}
          onKeyDown={event => keyboard(event, item, 'move')}>
          <rect x={x - padX} y={y - padY} width={width + padX * 2} height={height + padY * 2} fill="transparent" />
          <rect {...item.box} className="markup-hover-outline" />
        </g>;
      })}
      {gesture?.guides?.guideX !== undefined && <line className="markup-guide" x1={gesture.guides.guideX}
        x2={gesture.guides.guideX} y1={0} y2={height} />}
      {gesture?.guides?.guideY !== undefined && <line className="markup-guide" y1={gesture.guides.guideY}
        y2={gesture.guides.guideY} x1={0} x2={width} />}
      {enabled && active && <rect {...active.box} className="markup-selection" />}
      {enabled && selection && !gesture && handle(selection, 'resize', {
        x: selection.box.x + selection.box.width, y: selection.box.y + selection.box.height,
      }, 'Resize markup item')}
      {enabled && selection?.kind === 'magnify' && !gesture && <>
        <line className="markup-guide" x1={selection.source.x} y1={selection.source.y}
          x2={boxCenter(selection.box).x} y2={boxCenter(selection.box).y} />
        {handle(selection, 'source', selection.source, 'Move magnify source')}
      </>}
    </svg>
  </div>;
}

import { useEffect, useRef, useState, type ComponentProps, type CSSProperties } from 'react';
import { WorkspaceCard } from './workspace-cards';
import './image-canvas-card.css';

const storageKey = 'filekit-image-canvas-height';
const minHeight = 320;
const maximumHeight = () => Math.max(480, Math.round(window.innerHeight * 1.05));
const clampHeight = (height: number) => Math.max(minHeight, Math.min(maximumHeight(), Math.round(height)));

function saveHeight(height?: number) {
  try {
    if (height === undefined) localStorage.removeItem(storageKey);
    else localStorage.setItem(storageKey, String(height));
  } catch { /* Resizing still works for the current workspace when storage is unavailable. */ }
}

export function ImageCanvasCard({ children, onClick, stageId }: Pick<ComponentProps<typeof WorkspaceCard>, 'children' | 'onClick'> & {
  stageId: string;
}) {
  const [height, setHeight] = useState<number>();
  const [measured, setMeasured] = useState({ height: minHeight, max: 480 });
  const handle = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; y: number; initial: number; value: number } | null>(null);

  useEffect(() => {
    try {
      const stored = Number(localStorage.getItem(storageKey));
      if (Number.isFinite(stored) && stored >= minHeight) setHeight(stored);
    } catch { /* Use the default height when storage is unavailable. */ }
    const card = handle.current?.parentElement;
    if (!card) return;
    const measure = () => setMeasured({ height: Math.round(card.getBoundingClientRect().height), max: maximumHeight() });
    const observer = new ResizeObserver(measure);
    observer.observe(card);
    measure();
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  function commit(next?: number) {
    setHeight(next);
    saveHeight(next);
  }

  function finish(pointer: number) {
    if (drag.current?.id !== pointer) return;
    const { initial, value } = drag.current;
    drag.current = null;
    if (initial !== value) saveHeight(value);
  }

  return <WorkspaceCard title="Canvas" area="preview" className={`image-canvas-card${height === undefined ? '' : ' has-custom-height'}`}
    onClick={onClick} style={height === undefined ? undefined : { '--image-canvas-height': `${height}px` } as CSSProperties}>
    {children}
    <div ref={handle} className="canvas-size-handle" role="separator" aria-label="Resize canvas"
      aria-orientation="horizontal" aria-controls={stageId} aria-valuemin={minHeight} aria-valuemax={measured.max}
      aria-valuenow={measured.height} aria-valuetext={`${measured.height} pixels`}
      aria-keyshortcuts="ArrowUp ArrowDown Home End Enter" tabIndex={0}
      title="Drag or use the arrow keys to resize. Double-click or press Enter to reset."
      onClick={event => event.stopPropagation()}
      onPointerDown={event => {
        if (event.button !== 0 || drag.current) return;
        event.preventDefault();
        event.currentTarget.focus({ preventScroll: true });
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { id: event.pointerId, y: event.clientY, initial: measured.height, value: measured.height };
      }}
      onPointerMove={event => {
        const start = drag.current;
        if (start?.id !== event.pointerId) return;
        start.value = clampHeight(start.initial + event.clientY - start.y);
        setHeight(start.value);
      }}
      onPointerUp={event => finish(event.pointerId)}
      onPointerCancel={event => finish(event.pointerId)}
      onLostPointerCapture={event => finish(event.pointerId)}
      onDoubleClick={() => commit()}
      onKeyDown={event => {
        const step = event.shiftKey ? 64 : 16;
        const current = event.currentTarget.parentElement?.getBoundingClientRect().height ?? measured.height;
        switch (event.key) {
          case 'ArrowUp': commit(clampHeight(current - step)); break;
          case 'ArrowDown': commit(clampHeight(current + step)); break;
          case 'Home': commit(minHeight); break;
          case 'End': commit(maximumHeight()); break;
          case 'Enter': commit(); break;
          default: return;
        }
        event.preventDefault();
      }}>
      <span aria-hidden />
    </div>
  </WorkspaceCard>;
}

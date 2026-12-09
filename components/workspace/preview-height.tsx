import { useEffect, useRef, useState } from 'react';
import './image-canvas-card.css';

function saveHeight(storageKey: string, height?: number) {
  try {
    if (height === undefined) localStorage.removeItem(storageKey);
    else localStorage.setItem(storageKey, String(height));
  } catch { /* Resizing still works for the current workspace when storage is unavailable. */ }
}

export function usePreviewHeight(storageKey: string, label: string, stageId: string) {
  const [height, setHeight] = useState<number>();
  const [measured, setMeasured] = useState({ height: 320, min: 320, max: 320 });
  const clampHeight = (height: number) => Math.max(measured.min, Math.min(measured.max, Math.round(height)));
  const handle = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; y: number; initial: number; value: number } | null>(null);

  useEffect(() => {
    try {
      const stored = Number(localStorage.getItem(storageKey));
      if (Number.isFinite(stored) && stored > 0) setHeight(stored);
    } catch { /* Use the default height when storage is unavailable. */ }
    const card = handle.current?.parentElement;
    if (!card) return;
    const layout = card.parentElement;
    if (!layout) return;
    const measure = () => {
      const style = getComputedStyle(card);
      const current = Math.round(card.getBoundingClientRect().height);
      const min = Number.parseFloat(style.minHeight) || 0;
      const max = Number.parseFloat(style.maxHeight) || current;
      setMeasured(previous => previous.height === current && previous.min === min && previous.max === Math.round(max)
        ? previous : { height: current, min, max: Math.round(max) });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(card);
    observer.observe(layout);
    measure();
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [storageKey]);

  function commit(next?: number) {
    setHeight(next);
    saveHeight(storageKey, next);
  }

  function finish(pointer: number) {
    if (drag.current?.id !== pointer) return;
    const { initial, value } = drag.current;
    drag.current = null;
    if (initial !== value) saveHeight(storageKey, value);
  }

  return { height, handle: (
    <div ref={handle} className="canvas-size-handle" role="separator" aria-label={label}
      aria-orientation="horizontal" aria-controls={stageId} aria-valuemin={measured.min} aria-valuemax={measured.max}
      aria-valuenow={measured.height} aria-valuetext={`${measured.height} pixels`}
      aria-keyshortcuts="ArrowUp ArrowDown Home End Enter" tabIndex={0}
      title="Drag or use the arrow keys to resize. Double-click or press Enter to reset."
      onClick={event => event.stopPropagation()}
      onPointerDown={event => {
        if (event.button !== 0 || drag.current) return;
        event.preventDefault();
        event.currentTarget.focus({ preventScroll: true });
        event.currentTarget.setPointerCapture(event.pointerId);
        const initial = Math.round(cardHeight(event.currentTarget));
        drag.current = { id: event.pointerId, y: event.clientY, initial, value: initial };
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
        const current = cardHeight(event.currentTarget);
        switch (event.key) {
          case 'ArrowUp': commit(clampHeight(current - step)); break;
          case 'ArrowDown': commit(clampHeight(current + step)); break;
          case 'Home': commit(measured.min); break;
          case 'End': commit(measured.max); break;
          case 'Enter': commit(); break;
          default: return;
        }
        event.preventDefault();
      }}>
      <span aria-hidden />
    </div>
  ) };
}

function cardHeight(handle: HTMLElement) {
  return handle.parentElement!.getBoundingClientRect().height;
}

import { useEffect, useRef, useState } from 'react';
import './image-canvas-card.css';

function saveHeight(storageKey: string, height?: number) {
  try {
    if (height === undefined) localStorage.removeItem(storageKey);
    else localStorage.setItem(storageKey, String(height));
  } catch { /* Resizing still works for the current workspace when storage is unavailable. */ }
}

export function usePreviewHeight(storageKey: string, minHeight: number, label: string, stageId: string) {
  const [height, setHeight] = useState<number>();
  const [measured, setMeasured] = useState({ height: minHeight, min: minHeight, max: Math.max(480, minHeight) });
  const clampHeight = (height: number) => Math.max(measured.min, Math.min(measured.max, Math.round(height)));
  const handle = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; y: number; initial: number; value: number } | null>(null);

  useEffect(() => {
    try {
      const stored = Number(localStorage.getItem(storageKey));
      if (Number.isFinite(stored) && stored >= minHeight) setHeight(stored);
    } catch { /* Use the default height when storage is unavailable. */ }
    const card = handle.current?.parentElement;
    if (!card) return;
    const sidebar = card.parentElement?.querySelector<HTMLElement>(':scope > .workspace-sidebar');
    const tools = sidebar?.querySelector<HTMLElement>(':scope > :is(.settings-panel, .workspace-context)');
    const output = sidebar?.querySelector<HTMLElement>(':scope > .export-panel');
    const measure = () => {
      let min = minHeight;
      if (sidebar && tools && output) {
        const style = getComputedStyle(sidebar);
        if (style.display === 'flex') {
          const toolsMin = Number.parseFloat(getComputedStyle(tools).minHeight) || 0;
          const gap = Number.parseFloat(style.rowGap) || 0;
          min = Math.max(min, Math.ceil(toolsMin + gap + output.getBoundingClientRect().height));
        }
      }
      setMeasured({ height: Math.round(card.getBoundingClientRect().height), min, max: Math.max(min, 480, Math.round(window.innerHeight * 1.05)) });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(card);
    if (output) observer.observe(output);
    measure();
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [storageKey, minHeight]);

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

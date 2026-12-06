'use client';

import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { useDisabledReason } from '../../../components/ui/control-hint';
import { adjustCropBounds, cropHandles, type CropHandle } from '../../core/crop-bounds';
import type { Bounds, Orientation, Size } from '../image/geometry';

const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as const;

export function VideoCropOverlay({ target, size, bounds, aspect, orientation, setOrientation, onChange }: {
  target: HTMLElement;
  size: Size;
  bounds: Bounds;
  aspect: number;
  orientation: Orientation;
  setOrientation: (orientation: Orientation) => void;
  onChange: (bounds: Bounds) => void;
}) {
  const [dragging, setDragging] = useState(false);
  const disabled = Boolean(useDisabledReason());
  const instructions = useId();
  const drag = useRef<{ id: number; handle: CropHandle; bounds: Bounds; x: number; y: number; frame: DOMRect }>(null);
  useLayoutEffect(() => { setOrientation(orientation); }, [orientation, setOrientation]);
  useLayoutEffect(() => () => setOrientation(1), [setOrientation]);

  function start(event: PointerEvent<HTMLElement>, handle: CropHandle) {
    if (disabled || event.button !== 0 || drag.current) return;
    event.stopPropagation();
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: event.pointerId, handle, bounds, x: event.clientX, y: event.clientY, frame: target.getBoundingClientRect() };
    setDragging(true);
  }

  function move(event: PointerEvent) {
    const current = drag.current;
    if (!current || event.pointerId !== current.id || disabled) return;
    const dx = (event.clientX - current.x) / current.frame.width;
    const dy = (event.clientY - current.y) / current.frame.height;
    onChange(adjustCropBounds(current.bounds, current.handle, dx, dy, size, aspect));
  }

  function stop(event: PointerEvent) {
    if (drag.current?.id !== event.pointerId) return;
    if (event.type === 'pointercancel' && !disabled) onChange(drag.current.bounds);
    drag.current = null;
    setDragging(false);
  }

  function nudge(event: KeyboardEvent, handle: CropHandle) {
    const direction = arrows[event.key as keyof typeof arrows];
    if (!direction || disabled) return;
    event.preventDefault();
    event.stopPropagation();
    const frame = target.getBoundingClientRect();
    const step = event.shiftKey ? 10 : 1;
    onChange(adjustCropBounds(bounds, handle, direction[0] * step / Math.min(frame.width, size.width),
      direction[1] * step / Math.min(frame.height, size.height), size, aspect));
  }

  return createPortal(<div className="video-crop-box" role="group" aria-label="Crop box" aria-describedby={instructions}
    aria-disabled={disabled || undefined} tabIndex={disabled ? -1 : 0} data-dragging={dragging}
    style={{ inset: `${bounds.top * 100}% ${(1 - bounds.right) * 100}% ${(1 - bounds.bottom) * 100}% ${bounds.left * 100}%` }}
    onPointerDown={event => start(event, 'move')} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop}
    onLostPointerCapture={stop} onKeyDown={event => nudge(event, 'move')}>
    <span id={instructions} className="sr-only">Drag to move the crop, or use the arrow keys. Hold Shift to move faster.</span>
    <div className="video-crop-guides" aria-hidden />
    {(Object.keys(cropHandles) as Exclude<CropHandle, 'move'>[]).map(handle => {
      const [x, y] = cropHandles[handle];
      const label = `Resize crop from ${handle.replace('-', ' ')}`;
      const horizontalEdge = x === -1 && bounds.left === 0 ? 'start' : x === 1 && bounds.right === 1 ? 'end' : undefined;
      const verticalEdge = y === -1 && bounds.top === 0 ? 'start' : y === 1 && bounds.bottom === 1 ? 'end' : undefined;
      return <button key={handle} type="button" aria-label={label} title={label}
        disabled={disabled} data-handle={handle} data-horizontal-edge={horizontalEdge} data-vertical-edge={verticalEdge}
        style={{ left: `${(x + 1) * 50}%`, top: `${(y + 1) * 50}%` }}
        onPointerDown={event => start(event, handle)} onKeyDown={event => nudge(event, handle)} />;
    })}
  </div>, target);
}

import { useRef, type PointerEvent } from 'react';
import { adjustCropBounds, type CropHandle } from '../../core/crop-bounds';
import type { Bounds, Size } from './geometry';
import { framePoint } from './preview-view';

export function useCropDrag(disabled: boolean, size: Size, aspect: number) {
  const drag = useRef<{
    pointerId: number; handle: CropHandle; bounds: Bounds; x: number; y: number; viewport: DOMRect;
  } | null>(null);

  function startDrag(event: PointerEvent<HTMLElement>, handle: CropHandle, bounds: Bounds, viewport: HTMLElement | null) {
    if (disabled || event.button !== 0 || drag.current || !viewport) return;
    event.stopPropagation();
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    if (event.isTrusted) event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      pointerId: event.pointerId, handle, bounds, x: event.clientX, y: event.clientY,
      viewport: viewport.getBoundingClientRect(),
    };
  }

  function moveDrag(event: PointerEvent<HTMLElement>, panImage = false) {
    const start = drag.current;
    if (disabled || !start || start.pointerId !== event.pointerId) return;
    const before = framePoint(start, start.viewport);
    const after = framePoint({ x: event.clientX, y: event.clientY }, start.viewport);
    // Moving the image behind a fixed frame reverses the crop motion.
    const { bounds } = start;
    const dx = (after.x - before.x) * (panImage ? bounds.left - bounds.right : 1);
    const dy = (after.y - before.y) * (panImage ? bounds.top - bounds.bottom : 1);
    return adjustCropBounds(bounds, start.handle, dx, dy, size, aspect);
  }

  function finishDrag(event: PointerEvent<HTMLElement>) {
    const start = drag.current;
    if (!start || start.pointerId !== event.pointerId) return;
    drag.current = null;
    return start.bounds;
  }

  return { startDrag, moveDrag, finishDrag };
}

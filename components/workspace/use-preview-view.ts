import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { Size } from '../../lib/tools/image/geometry';
import { fitScale, fitView, zoomAt, type Point, type View } from '../../lib/tools/image/preview-view';

interface Touch extends Point { target: EventTarget }
interface Pinch { view: View; center: Point; distance: number }
interface Pan { id: number; view: View; origin: Point; swipe: boolean }
const hintStorageKey = 'filekit-canvas-pan-hints';
const editingSurface = '.blur-editor, .crop-editor, [data-preview-edit]';

const pinchSample = ([a, b]: Touch[], stage: HTMLElement) => ({
  center: relativePoint(stage, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }),
  distance: Math.hypot(a.x - b.x, a.y - b.y),
});

function relativePoint(stage: HTMLElement, point: Point): Point {
  const rect = stage.getBoundingClientRect();
  return { x: point.x - rect.left - rect.width / 2, y: point.y - rect.top - rect.height / 2 };
}

function pointerPoint(event: PointerEvent): Point {
  return { x: event.clientX, y: event.clientY };
}

export function usePreviewView(stage: HTMLDivElement | null, size: Size | undefined, file: string | undefined,
  { onSwipe, drawing = false }: { onSwipe?: (direction: number) => void; drawing?: boolean } = {}) {
  const [view, setView] = useState<View>(fitView);
  const [viewport, setViewport] = useState<Size>();
  const [panning, setPanning] = useState(false);
  const [panTool, setPanTool] = useState(false);
  const [panHint, setPanHint] = useState<string>();
  const hintsShown = useRef(0);
  const current = useRef(view);
  const space = useRef(false);
  const spacePan = useRef(false);
  const touches = useRef(new Map<number, Touch>());
  const pan = useRef<Pan | null>(null);
  const pinch = useRef<Pinch | null>(null);
  const cancellingTouch = useRef(false);
  const scaleAtFit = size && viewport ? fitScale(size, viewport) : 1;
  const oneToOne = 1 / scaleAtFit;

  function update(next: View) {
    const startedZoom = current.current.scale <= 1 && next.scale > 1;
    current.current = next;
    setView(next);
    if (next.scale <= 1) setPanHint(undefined);
    if (!drawing || panTool || !startedZoom || hintsShown.current >= 3) return;
    try {
      const stored = Number(localStorage.getItem(hintStorageKey));
      if (Number.isInteger(stored)) hintsShown.current = Math.max(hintsShown.current, stored);
    } catch { /* The count is also tracked in memory for this workspace. */ }
    if (hintsShown.current >= 3) return;
    hintsShown.current++;
    try { localStorage.setItem(hintStorageKey, String(hintsShown.current)); }
    catch { /* The hint remains available when storage is blocked. */ }
    setPanHint(window.matchMedia('(pointer: coarse)').matches
      ? 'Use two fingers to move around' : 'Hold Space and drag to move around');
  }

  useEffect(() => {
    update(fitView);
    setPanTool(false);
    pan.current = pinch.current = null;
    touches.current.clear();
    setPanning(false);
  }, [file]);

  useEffect(() => {
    if (!panHint) return;
    const timeout = window.setTimeout(() => setPanHint(undefined), 6000);
    return () => window.clearTimeout(timeout);
  }, [panHint]);

  useEffect(() => {
    if (!stage) return;
    // The canvas plane is inset by 12 CSS pixels on each side.
    const measure = () => setViewport({ width: Math.max(1, stage.clientWidth - 24), height: Math.max(1, stage.clientHeight - 24) });
    const observer = new ResizeObserver(measure);
    measure();
    observer.observe(stage);
    return () => observer.disconnect();
  }, [stage]);

  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if (event.code !== 'Space' || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target;
      if (!target) return;
      if (target instanceof Element && target.closest('input:not([type=range]), textarea, select, [role=combobox], [contenteditable]')) return;
      space.current = true;
      if (stage && target instanceof Element && !target.closest('button, a') &&
          (stage.contains(target) || stage.matches(':hover'))) event.preventDefault();
    }
    function clearSpace(event?: KeyboardEvent) {
      if (event && event.code !== 'Space') return;
      if (spacePan.current) event?.preventDefault();
      space.current = spacePan.current = false;
    }
    window.addEventListener('keydown', keydown);
    window.addEventListener('keyup', clearSpace);
    const blur = () => clearSpace();
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('keyup', clearSpace);
      window.removeEventListener('blur', blur);
    };
  }, [stage]);

  function limit(scale: number) {
    return Math.min(Math.max(8, oneToOne * 2), Math.max(Math.min(0.25, oneToOne / 4), scale));
  }

  useEffect(() => {
    if (!stage || !size) return;
    let trackpad: { view: View; center: Point } | undefined;
    const bounded = (scale: number) => Math.min(Math.max(8, oneToOne * 2), Math.max(Math.min(0.25, oneToOne / 4), scale));
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const view = current.current;
      const x = event.deltaX * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stage.clientWidth : 1);
      const y = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stage.clientHeight : 1);
      if (event.ctrlKey || event.metaKey) {
        const point = relativePoint(stage, { x: event.clientX, y: event.clientY });
        update(zoomAt(view, bounded(view.scale * Math.exp(-y * 0.002)), point));
      } else {
        update({ ...view, x: view.x - x, y: view.y - y });
      }
    };
    // Safari reports some trackpad pinches as GestureEvents instead of wheel.
    const gesture = (event: Event) => {
      event.preventDefault();
      const { scale, clientX, clientY } = event as MouseEvent & { scale: number };
      const center = relativePoint(stage, { x: clientX, y: clientY });
      if (event.type === 'gesturestart') trackpad = { view: current.current, center };
      else if (event.type === 'gestureend') trackpad = undefined;
      else if (trackpad) update(zoomAt(trackpad.view, bounded(trackpad.view.scale * scale), trackpad.center, center));
    };
    stage.addEventListener('wheel', wheel, { passive: false });
    for (const type of ['gesturestart', 'gesturechange', 'gestureend']) stage.addEventListener(type, gesture);
    return () => {
      stage.removeEventListener('wheel', wheel);
      for (const type of ['gesturestart', 'gesturechange', 'gestureend']) stage.removeEventListener(type, gesture);
    };
  }, [stage, size, oneToOne, drawing, panTool]);

  function capture(event: PointerEvent, id = event.pointerId) {
    if (event.isTrusted && event.type === 'pointerdown') (event.currentTarget as HTMLElement).setPointerCapture(id);
    event.stopPropagation();
    event.preventDefault();
  }

  function pointerDown(event: PointerEvent) {
    if (!size) return;
    const point = pointerPoint(event);
    const target = event.target;
    if (!target) return;
    if (event.pointerType === 'touch') {
      touches.current.set(event.pointerId, { ...point, target });
      if (touches.current.size > 1) {
        if (touches.current.size === 2) {
          const [first] = touches.current.keys();
          cancellingTouch.current = true;
          try {
            if (!pan.current) touches.current.get(first)?.target.dispatchEvent(new PointerEvent('pointercancel', {
              bubbles: true, pointerId: first, pointerType: 'touch',
            }));
          } finally {
            cancellingTouch.current = false;
          }
          capture(event, first);
          pinch.current = { ...pinchSample([...touches.current.values()], event.currentTarget as HTMLElement), view: current.current };
          pan.current = null;
          setPanning(true);
        }
        capture(event);
        return;
      }
    }
    const editing = target instanceof Element && Boolean(target.closest(editingSurface));
    const overSlider = target instanceof Element && Boolean(target.closest('[data-slot=slider]'));
    const overControl = !editing && target instanceof Element && Boolean(target.closest('button, a[href]'));
    const override = event.button === 1 || (event.button === 0 && (space.current || panTool));
    if (pan.current || overControl || (!override && (event.button !== 0 || editing || overSlider))) return;
    const view = current.current;
    if (override && space.current) spacePan.current = true;
    pan.current = {
      id: event.pointerId, origin: point, view,
      swipe: !panTool && event.pointerType === 'touch' && view === fitView && Boolean(onSwipe),
    };
    capture(event);
    setPanning(true);
  }

  function pointerMove(event: PointerEvent) {
    const point = pointerPoint(event);
    const touch = touches.current.get(event.pointerId);
    if (touch) touches.current.set(event.pointerId, { ...point, target: touch.target });
    if (touch && pinch.current) {
      if (touches.current.size < 2) return;
      const start = pinch.current;
      const { center, distance } = pinchSample([...touches.current.values()], event.currentTarget as HTMLElement);
      update(zoomAt(start.view, limit(start.view.scale * distance / Math.max(1, start.distance)), start.center, center));
      capture(event);
    } else if (pan.current?.id === event.pointerId) {
      const { origin, view } = pan.current;
      update({ ...view, x: view.x + point.x - origin.x, y: view.y + point.y - origin.y });
      capture(event);
    }
  }

  function pointerEnd(event: PointerEvent) {
    if (cancellingTouch.current) return;
    const touch = touches.current.delete(event.pointerId);
    if (touch && pinch.current) {
      capture(event);
      if (touches.current.size >= 2) {
        pinch.current = { ...pinchSample([...touches.current.values()], event.currentTarget as HTMLElement), view: current.current };
      } else if (!touches.current.size) {
        pinch.current = null;
        setPanning(false);
      }
    } else if (pan.current?.id === event.pointerId) {
      const { origin, swipe } = pan.current;
      pan.current = null;
      setPanning(false);
      const dx = event.clientX - origin.x;
      if (swipe && event.type === 'pointerup' && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(event.clientY - origin.y)) {
        update(fitView);
        onSwipe?.(dx < 0 ? 1 : -1);
      }
      capture(event);
    }
  }

  const actual = () => update({ scale: oneToOne, x: 0, y: 0 });
  const reset = () => update(fitView);
  const down = useEffectEvent(pointerDown);
  const move = useEffectEvent(pointerMove);
  const end = useEffectEvent(pointerEnd);
  const lost = useEffectEvent((event: PointerEvent) => {
    if (event.target === stage) pointerEnd(event);
  });
  const doubleClick = useEffectEvent((event: MouseEvent) => {
    if (!size || !(event.target instanceof Element) || event.target.closest(`button, [data-slot=slider], ${editingSurface}`)) return;
    if (current.current === fitView) actual();
    else reset();
  });
  useEffect(() => {
    if (!stage) return;
    // Listen on the physical canvas so captured gestures reach portaled tools.
    stage.addEventListener('pointerdown', down, true);
    stage.addEventListener('pointermove', move, true);
    stage.addEventListener('pointerup', end, true);
    stage.addEventListener('pointercancel', end, true);
    stage.addEventListener('lostpointercapture', lost, true);
    stage.addEventListener('dblclick', doubleClick, true);
    return () => {
      stage.removeEventListener('pointerdown', down, true);
      stage.removeEventListener('pointermove', move, true);
      stage.removeEventListener('pointerup', end, true);
      stage.removeEventListener('pointercancel', end, true);
      stage.removeEventListener('lostpointercapture', lost, true);
      stage.removeEventListener('dblclick', doubleClick, true);
    };
  }, [stage]);

  return {
    view, percent: Math.round(view.scale * scaleAtFit * 100), panning, panTool, setPanTool,
    panHint: drawing && !panTool && view.scale > 1 ? panHint : undefined,
    atFit: view === fitView, atActualSize: view !== fitView && view.scale === oneToOne,
    zoom: (factor: number) => {
      const view = current.current;
      update(zoomAt(view, limit(view.scale * factor), { x: 0, y: 0 }));
    },
    actual, reset,
  };
}

import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { formatTime } from '../../../lib/audio/settings';
import { limit, moveSelectionEdge, rulerTicks, timeAt, zoomTimeline, type AudioSelection, type AudioTimeline } from './preview-view';
import styles from './audio-preview.module.css';

type Point = { x: number; y: number };
type Drag = { id: number; x: number; anchor: number; edge?: 0 | 1; selection: AudioSelection; moved: boolean };
type Pinch = { distance: number; anchor: number; view: AudioTimeline };

function clockKeys(event: KeyboardEvent, time: number, step: number, duration: number) {
  switch (event.key) {
    case 'ArrowLeft': case 'ArrowDown': return time - step;
    case 'ArrowRight': case 'ArrowUp': return time + step;
    case 'Home': return 0;
    case 'End': return duration;
    default: return undefined;
  }
}

function distanceBetween(a: Point, b: Point) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function WaveformTimeline({ peaks, duration, sampleRate, view, onView, time, onSeek, selection, onSelection, showSelection, selectable, disabled }: {
  peaks: Float32Array;
  duration: number;
  sampleRate: number;
  view: AudioTimeline;
  onView: (view: AudioTimeline) => void;
  time: number;
  onSeek: (time: number) => void;
  selection: AudioSelection;
  onSelection: (selection: AudioSelection) => void;
  showSelection: boolean;
  selectable: boolean;
  disabled: boolean;
}) {
  const timeline = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const playhead = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const drag = useRef<Drag | null>(null);
  const pinch = useRef<Pinch | null>(null);
  const trackpad = useRef<{ anchor: number; view: AudioTimeline } | null>(null);
  const keyboardAnchor = useRef<number | null>(null);
  const instructions = useId();
  const [{ width, height }, setSize] = useState({ width: 0, height: 0 });
  const [draft, setDraft] = useState<AudioSelection>();
  const shown = draft ?? selection;
  const region = (showSelection || draft) && shown[1] > shown[0] ? shown : undefined;

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const observer = new ResizeObserver(([{ contentRect }]) => setSize({ width: contentRect.width, height: contentRect.height }));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = canvas.current;
    if (!element || !width || !height) return;
    const theme = window.matchMedia('(prefers-color-scheme: dark)');
    const draw = () => paintWaveform(element, width, height, peaks, view, duration, region);
    theme.addEventListener('change', draw);
    draw();
    return () => theme.removeEventListener('change', draw);
  }, [duration, height, peaks, region, view, width]);

  useEffect(() => {
    const element = timeline.current;
    if (!element || disabled || !width) return;
    function wheel(event: WheelEvent) {
      if (!event.ctrlKey && event.deltaY >= 0 && view.length >= duration) return;
      event.preventDefault();
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
        onView({ ...view, start: limit(view.start + event.deltaX / width * view.length, 0, duration - view.length) });
        return;
      }
      const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1);
      const scale = Math.exp(limit(-pixels / 250, -.6, .6));
      const anchor = (event.clientX - element!.getBoundingClientRect().left) / width;
      onView(zoomTimeline(view, duration, scale, anchor));
    }
    // Safari trackpads can report pinch through GestureEvent without wheel events.
    function gesture(event: Event) {
      event.preventDefault();
      const { clientX, scale } = event as MouseEvent & { scale: number };
      const center = (clientX - element!.getBoundingClientRect().left) / width;
      if (event.type === 'gesturestart') trackpad.current = { anchor: center, view };
      else if (event.type === 'gestureend') trackpad.current = null;
      else if (trackpad.current) onView(zoomTimeline(trackpad.current.view, duration, scale, trackpad.current.anchor, center));
    }
    element.addEventListener('wheel', wheel, { passive: false });
    const gestures = ['gesturestart', 'gesturechange', 'gestureend'];
    for (const type of gestures) element.addEventListener(type, gesture);
    return () => {
      element.removeEventListener('wheel', wheel);
      for (const type of gestures) element.removeEventListener(type, gesture);
    };
  }, [disabled, duration, onView, view, width]);

  function fraction(x: number) {
    const bounds = timeline.current!.getBoundingClientRect();
    return (x - bounds.left) / bounds.width;
  }

  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if (disabled || event.button !== 0 || pointers.current.size >= 2) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (event.isTrusted) event.currentTarget.setPointerCapture(event.pointerId);
    keyboardAnchor.current = null;
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { distance: Math.max(1, distanceBetween(a, b)), anchor: fraction((a.x + b.x) / 2), view };
      drag.current = null;
      setDraft(undefined);
      return;
    }
    const handle = (event.target as Element).closest<HTMLElement>('[data-selection-edge]');
    let edge: 0 | 1 | undefined;
    if (handle) {
      const position = timeAt(view, fraction(event.clientX));
      edge = Math.abs(position - selection[0]) < Math.abs(position - selection[1]) ? 0 : 1;
    }
    (handle ?? playhead.current)?.focus({ preventScroll: true });
    drag.current = { id: event.pointerId, x: event.clientX, anchor: timeAt(view, fraction(event.clientX)), edge, selection, moved: false };
  }

  function draggedSelection(current: Drag, x: number): AudioSelection {
    const position = timeAt(view, fraction(x));
    if (current.edge !== undefined) {
      return moveSelectionEdge(current.selection, current.edge, current.selection[current.edge] + position - current.anchor, duration, sampleRate);
    }
    return moveSelectionEdge([Math.min(current.anchor, position), Math.max(current.anchor, position)], 1,
      Math.max(current.anchor, position), duration, sampleRate);
  }

  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pinch.current && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const { view: start, distance, anchor } = pinch.current;
      onView(zoomTimeline(start, duration, distanceBetween(a, b) / distance, anchor, fraction((a.x + b.x) / 2)));
      return;
    }
    const current = drag.current;
    if (!current || current.id !== event.pointerId || !selectable || disabled) return;
    current.moved ||= Math.abs(event.clientX - current.x) >= 4;
    if (current.moved) setDraft(draggedSelection(current, event.clientX));
  }

  function pointerEnd(event: PointerEvent<HTMLDivElement>, commit: boolean) {
    if (!pointers.current.delete(event.pointerId)) return;
    pinch.current = null;
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    if (commit && !disabled) {
      if (current.moved && selectable) onSelection(draggedSelection(current, event.clientX));
      else if (current.edge === undefined) onSeek(timeAt(view, fraction(event.clientX)));
    }
    drag.current = null;
    setDraft(undefined);
  }

  function showPosition(position: number) {
    if (position < view.start || position > view.start + view.length) {
      onView({ ...view, start: limit(position - view.length / 2, 0, duration - view.length) });
    }
  }

  function seekKey(event: KeyboardEvent) {
    if (disabled || event.altKey || event.ctrlKey || event.metaKey) return;
    const next = clockKeys(event, time, Math.min(1, view.length / 20), duration);
    if (next === undefined) return;
    event.preventDefault();
    const position = limit(next, 0, duration);
    if (event.shiftKey && selectable) {
      keyboardAnchor.current ??= time;
      const start = Math.min(position, keyboardAnchor.current);
      const end = Math.max(position, keyboardAnchor.current);
      onSelection(moveSelectionEdge([start, end], 1, end, duration, sampleRate));
    } else {
      keyboardAnchor.current = null;
    }
    onSeek(position);
    showPosition(position);
  }

  function edgeKey(event: KeyboardEvent, edge: 0 | 1) {
    if (disabled || event.altKey || event.ctrlKey || event.metaKey) return;
    const next = clockKeys(event, selection[edge], event.shiftKey ? .1 : 1 / sampleRate, duration);
    if (next === undefined) return;
    event.preventDefault();
    const updated = moveSelectionEdge(selection, edge, next, duration, sampleRate);
    onSelection(updated);
    showPosition(updated[edge]);
  }

  const ticks = rulerTicks(view, Math.max(2, Math.floor(width / 76)));
  const percent = (seconds: number) => (seconds - view.start) / view.length * 100;
  const at = (seconds: number): CSSProperties => ({ left: `${limit(percent(seconds), 0, 100)}%` });
  const digits = view.length < 1 ? 3 : view.length < 6 ? 1 : 0;
  const regionVisible = region && percent(shown[1]) >= 0 && percent(shown[0]) <= 100;

  return <div ref={timeline} className={styles.timeline} data-selectable={selectable || undefined}
    onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={event => pointerEnd(event, true)}
    onPointerCancel={event => pointerEnd(event, false)} onLostPointerCapture={event => pointerEnd(event, false)}>
    <div ref={playhead} className={styles.waveformTarget} role="slider" tabIndex={disabled ? -1 : 0}
      aria-label="Waveform playhead" aria-disabled={disabled || undefined} aria-valuemin={0} aria-valuemax={duration}
      aria-valuenow={time} aria-valuetext={formatTime(time)} aria-describedby={instructions}
      onBlur={() => { keyboardAnchor.current = null; }} onKeyDown={seekKey} />
    <span id={instructions} className="sr-only">Use the arrow keys to seek.{selectable && ' Hold Shift and use the arrows to select a range.'}</span>
    <div className={styles.ruler} aria-hidden="true">
      {ticks.map(tick => <div key={tick} className={styles.tick} style={at(tick)}>
        <span data-edge={percent(tick) < 8 ? 'start' : percent(tick) > 92 ? 'end' : undefined}>{formatTime(tick, digits)}</span>
      </div>)}
    </div>
    <div className={styles.plot} aria-hidden="true">
      <div className={styles.centerline} />
      {regionVisible && <div className={styles.selectedRegion} data-selection-region style={{ ...at(shown[0]), right: `${100 - limit(percent(shown[1]), 0, 100)}%` }} />}
      <canvas ref={canvas} />
    </div>
    {percent(time) >= 0 && percent(time) <= 100 && <div className={styles.playhead} data-playhead-marker style={at(time)} aria-hidden="true" />}
    {regionVisible && ([0, 1] as const).map(edge => {
      const position = percent(shown[edge]);
      if (position < 0 || position > 100) return null;
      const label = edge === 0 ? 'Start of selection' : 'End of selection';
      return <div key={edge} className={styles.handle} style={at(shown[edge])} title={label} data-selection-edge={selectable ? edge : undefined}
        role="slider" tabIndex={disabled || !selectable ? -1 : 0} aria-label={label} aria-disabled={disabled || !selectable || undefined}
        aria-valuemin={edge === 0 ? 0 : shown[0]} aria-valuemax={edge === 0 ? shown[1] : duration}
        aria-valuenow={shown[edge]} aria-valuetext={formatTime(shown[edge], 6)} onKeyDown={event => edgeKey(event, edge)} />;
    })}
  </div>;
}

function paintWaveform(canvas: HTMLCanvasElement, width: number, height: number, peaks: Float32Array, view: AudioTimeline, duration: number, selection?: AudioSelection) {
  const ratio = Math.min(window.devicePixelRatio, 2);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const context = canvas.getContext('2d');
  if (!context || !peaks.length) return;
  context.scale(canvas.width / width, canvas.height / height);
  const colors = getComputedStyle(canvas);
  const selectedColor = colors.getPropertyValue('--audio-waveform-selected');
  const bins = Math.floor(peaks.length / 2);
  const center = height / 2;
  const amplitude = center * .84;
  const step = width < 420 ? 2 : 3;
  const bucket = (x: number) => (view.start + x / width * view.length) / duration * bins;
  const [left, right] = selection?.map(time => (time - view.start) / view.length * width) ?? [0, 0];
  for (let x = 0; x < width; x += step) {
    const from = limit(Math.floor(bucket(x)), 0, bins - 1);
    const to = limit(Math.ceil(bucket(x + step)), from + 1, bins);
    let min = 1;
    let max = -1;
    for (let position = from; position < to; position++) {
      min = Math.min(min, peaks[position * 2]);
      max = Math.max(max, peaks[position * 2 + 1]);
    }
    const top = center - limit(max, -1, 1) * amplitude;
    const bottom = center - limit(min, -1, 1) * amplitude;
    const barHeight = Math.max(1, bottom - top);
    context.fillStyle = colors.color;
    context.fillRect(x, top, step - 1, barHeight);
    const start = Math.max(x, left);
    const end = Math.min(x + step - 1, right);
    if (end > start) {
      context.fillStyle = selectedColor;
      context.fillRect(start, top, end - start, barHeight);
    }
  }
}

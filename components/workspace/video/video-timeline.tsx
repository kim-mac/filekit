import { useId, useMemo, useRef, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { formatTime } from '../../../lib/audio/settings';
import { limit, moveSelectionEdge, rulerTicks, timeAt, type AudioSelection, type AudioTimeline } from '../audio/preview-view';
import { useObjectUrl } from '../use-object-url';
import styles from './video-preview.module.css';

type Drag = { id: number; x: number; anchor: number; edge?: 0 | 1; selection: AudioSelection; moved: boolean };

function clockKey(event: KeyboardEvent, time: number, step: number, duration: number) {
  switch (event.key) {
    case 'ArrowLeft': case 'ArrowDown': return time - step;
    case 'ArrowRight': case 'ArrowUp': return time + step;
    case 'Home': return 0;
    case 'End': return duration;
  }
}

function FilmFrame({ frame, style }: { frame: Blob; style: CSSProperties }) {
  const url = useObjectUrl(frame);
  return <img src={url} alt="" draggable={false} style={style} />;
}

function plotWaveform(waveform: Float32Array, view: AudioTimeline, duration: number) {
  const bars = Math.min(320, waveform.length);
  return Array.from({ length: bars }, (_, index) => {
    const binAt = (position: number) => (view.start + position / bars * view.length) / duration * waveform.length;
    const start = limit(Math.floor(binAt(index)), 0, waveform.length - 1);
    const end = limit(Math.ceil(binAt(index + 1)), start + 1, waveform.length);
    let peak = 0;
    for (let bin = start; bin < end; bin++) peak = Math.max(peak, waveform[bin]);
    const height = Math.max(1, Math.min(1, peak) * 34);
    return `M${index + .5} ${(36 - height) / 2}v${height}`;
  }).join('');
}

export function VideoTimeline({ filmstrip, waveform, view, duration, fps, time, selection, editable, disabled, onSelection, onSeek }: {
  filmstrip?: readonly Blob[];
  waveform?: Float32Array;
  view: AudioTimeline;
  duration: number;
  fps: number;
  time: number;
  selection: AudioSelection;
  editable: boolean;
  disabled: boolean;
  onSelection: (selection: AudioSelection) => void;
  onSeek: (time: number) => void;
}) {
  const track = useRef<HTMLDivElement>(null);
  const seekTarget = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const keyboardAnchor = useRef<number | null>(null);
  const instructions = useId();
  const rate = Math.max(fps || 30, 1 / duration);
  const waveformPath = useMemo(() => waveform && plotWaveform(waveform, view, duration), [duration, view, waveform]);

  function positionAt(x: number) {
    const bounds = track.current!.getBoundingClientRect();
    return timeAt(view, (x - bounds.left) / bounds.width);
  }

  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if (disabled || !event.isPrimary || event.button !== 0) return;
    const handle = (event.target as Element).closest<HTMLElement>('[data-selection-edge]');
    const anchor = positionAt(event.clientX);
    const edge = handle ? Math.abs(anchor - selection[0]) < Math.abs(anchor - selection[1]) ? 0 : 1 : undefined;
    drag.current = { id: event.pointerId, x: event.clientX, anchor, edge, selection, moved: false };
    keyboardAnchor.current = null;
    (handle ?? seekTarget.current)?.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    if (!handle) onSeek(anchor);
  }

  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    const current = drag.current;
    if (!current || current.id !== event.pointerId || disabled) return;
    const time = positionAt(event.clientX);
    current.moved ||= Math.abs(event.clientX - current.x) >= 4;
    if (!current.moved) return;
    if (current.edge !== undefined) {
      const result = moveSelectionEdge(current.selection, current.edge,
        current.selection[current.edge] + time - current.anchor, duration, rate);
      onSelection(result);
      onSeek(result[current.edge]);
    } else if (editable) {
      const start = Math.min(time, current.anchor);
      const end = Math.max(time, current.anchor);
      onSelection(moveSelectionEdge([start, end], 1, end, duration, rate));
      onSeek(time);
    } else {
      onSeek(time);
    }
  }

  function pointerEnd(event: PointerEvent<HTMLDivElement>, canceled: boolean) {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    if (canceled && current.moved && editable) onSelection(current.selection);
    drag.current = null;
  }

  function seekKey(event: KeyboardEvent) {
    if (disabled || event.altKey || event.ctrlKey || event.metaKey) return;
    const next = clockKey(event, time, Math.max(1 / rate, Math.min(1, view.length / 20)), duration);
    if (next === undefined) return;
    event.preventDefault();
    const position = limit(next, 0, duration);
    if (event.shiftKey && editable) {
      keyboardAnchor.current ??= time;
      const start = Math.min(position, keyboardAnchor.current);
      const end = Math.max(position, keyboardAnchor.current);
      onSelection(moveSelectionEdge([start, end], 1, end, duration, rate));
    } else {
      keyboardAnchor.current = null;
    }
    onSeek(position);
  }

  function edgeKey(event: KeyboardEvent, edge: 0 | 1) {
    if (disabled || !editable || event.altKey || event.ctrlKey || event.metaKey) return;
    const next = clockKey(event, selection[edge], event.shiftKey ? 1 : 1 / rate, duration);
    if (next === undefined) return;
    event.preventDefault();
    const result = moveSelectionEdge(selection, edge, next, duration, rate);
    onSelection(result);
    onSeek(result[edge]);
  }

  const percent = (seconds: number) => (seconds - view.start) / view.length * 100;
  const at = (seconds: number): CSSProperties => ({ left: `${percent(seconds)}%` });
  const visible = (seconds: number) => percent(seconds) >= 0 && percent(seconds) <= 100;
  const selectionVisible = editable && percent(selection[1]) >= 0 && percent(selection[0]) <= 100;
  const filmFrameDuration = duration / (filmstrip?.length || 1);
  const ticks = rulerTicks(view, 5);

  return <div className={styles.timeline} data-video-timeline>
    <div className={styles.ruler} aria-hidden="true">
      {ticks.map(tick => <span key={tick} style={at(tick)}
        data-edge={percent(tick) < 8 ? 'start' : percent(tick) > 92 ? 'end' : undefined}>
        {formatTime(tick, view.length < 2 ? 2 : view.length < 10 ? 1 : 0)}
      </span>)}
    </div>
    <div ref={track} className={styles.timelineTrack} onPointerDown={pointerDown} onPointerMove={pointerMove}
      onPointerUp={event => pointerEnd(event, false)} onPointerCancel={event => pointerEnd(event, true)}
      onLostPointerCapture={event => pointerEnd(event, true)}>
      <div className={styles.filmstrip} data-video-filmstrip aria-hidden="true">
        {filmstrip?.map((frame, index) => {
          const start = index * filmFrameDuration;
          const end = start + filmFrameDuration;
          if (percent(end) <= 0 || percent(start) >= 100) return null;
          return <FilmFrame key={index} frame={frame} style={{ ...at(start), width: `${percent(end) - percent(start)}%` }} />;
        })}
      </div>
      <div className={styles.waveform} data-video-waveform aria-hidden="true">
        {waveformPath && <svg viewBox={`0 0 ${Math.min(320, waveform!.length)} 36`} preserveAspectRatio="none">
          <path d={waveformPath} fill="none" stroke="currentColor" strokeWidth=".7" />
        </svg>}
      </div>
      <div ref={seekTarget} className={styles.seekTarget} role="slider" tabIndex={disabled ? -1 : 0}
        aria-label="Video playhead" aria-disabled={disabled || undefined} aria-describedby={instructions}
        aria-valuemin={0} aria-valuemax={duration} aria-valuenow={time} aria-valuetext={formatTime(time)}
        onBlur={() => { keyboardAnchor.current = null; }} onKeyDown={seekKey} />
      <span id={instructions} className="sr-only">Use the arrow keys to seek. Use comma and period to step one frame.
        {editable && ' Hold Shift and use the arrow keys to select a range.'}</span>
      {selectionVisible && <div className={styles.range} style={{ left: `${Math.max(0, percent(selection[0]))}%`,
        right: `${Math.max(0, 100 - percent(selection[1]))}%` }} data-selection-region aria-hidden="true" />}
      {visible(time) && <div className={styles.playhead} style={at(time)} data-playhead-marker aria-hidden="true" />}
      {selectionVisible && ([0, 1] as const).map(edge => visible(selection[edge]) &&
        <div key={edge} className={styles.handle} style={at(selection[edge])} data-selection-edge={edge} role="slider"
          aria-label={edge ? 'End of selection' : 'Start of selection'} tabIndex={disabled ? -1 : 0}
          aria-disabled={disabled || undefined} aria-valuemin={edge ? selection[0] : 0} aria-valuemax={edge ? duration : selection[1]}
          aria-valuenow={selection[edge]} aria-valuetext={formatTime(selection[edge])} onKeyDown={event => edgeKey(event, edge)} />)}
    </div>
  </div>;
}

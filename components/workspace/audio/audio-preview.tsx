import { List, Maximize, Minus, Pause, Play, Plus, Repeat, RotateCcw, RotateCw, Volume2, VolumeX } from 'lucide-react';
import { ScrollArea } from '../../ui/scroll-area';
import { Popover } from 'radix-ui';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { formatAudioSize, formatTime } from '../../../lib/audio/settings';
import type { AudioInfo, AudioPreviewData } from '../../../lib/audio/types';
import { Button } from '../../ui/button';
import { Notice } from '../../ui/notice';
import { Slider } from '../../ui/slider';
import { Toggle } from '../../ui/toggle';
import { Tooltip, TooltipContent, TooltipTrigger } from '../../ui/tooltip';
import { useObjectUrl } from '../use-object-url';
import { PreviewToolbar } from '../workspace-cards';
import { WorkspacePreviewStage } from '../workspace-progress';
import { limit, zoomTimeline, type AudioSelection, type AudioTimeline } from './preview-view';
import { usePreviewVolume } from './use-preview-volume';
import { WaveformTimeline } from './waveform-timeline';
import styles from './audio-preview.module.css';

export function AudioPreview({ info, original, edited, selection, showSelection, onSelection, selectionEnabled, disabled, history }: {
  info: AudioInfo;
  original?: AudioPreviewData;
  edited?: AudioPreviewData;
  selection: AudioSelection;
  showSelection: boolean;
  onSelection: (range: AudioSelection) => void;
  selectionEnabled: boolean;
  disabled: boolean;
  history?: ReactNode;
}) {
  const [before, setBefore] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [loop, setLoop] = useState(false);
  const [error, setError] = useState(false);
  const [viewport, setViewport] = useState<{ duration: number; view: AudioTimeline }>();
  const audio = useRef<HTMLAudioElement>(null);
  const { volume, setVolume, syncVolume, prepareVolume } = usePreviewVolume(audio);
  const pendingSwitch = useRef<{ position: number; playing: boolean }>(null);
  const canCompare = Boolean(original && edited && original !== edited);
  const showOriginal = canCompare && before;
  const current = showOriginal ? original : edited ?? original;
  const url = useObjectUrl(current?.blob);
  const duration = current?.duration ?? info.duration;
  const fitted = useMemo(() => ({ start: 0, length: duration }), [duration]);
  const view = viewport?.duration === duration ? viewport.view : fitted;
  const setView = useCallback((next: AudioTimeline) => setViewport({ duration, view: next }), [duration]);
  const canSelect = selectionEnabled && !showOriginal;
  const canLoop = !showOriginal && selection[1] > selection[0];
  const loopStart = canLoop && loop ? limit(selection[0], 0, duration) : undefined;
  const loopEnd = canLoop && loop ? limit(selection[1], 0, duration) : undefined;
  const unavailable = disabled || !url;
  const now = limit(position, 0, duration);

  const play = useCallback((element: HTMLAudioElement) => {
    const source = element.src;
    setError(false);
    prepareVolume(element);
    void element.play().catch(error => {
      if (audio.current === element && element.src === source && error?.name !== 'AbortError') setError(true);
    });
  }, [prepareVolume]);

  const seek = useCallback((time: number) => {
    const element = audio.current;
    if (!element) return;
    element.currentTime = limit(time, 0, Number.isFinite(element.duration) ? Math.min(duration, element.duration) : duration);
    setPosition(element.currentTime);
  }, [duration]);

  const togglePlay = useCallback(() => {
    const element = audio.current;
    if (!element || unavailable) return;
    if (!element.paused) {
      element.pause();
      return;
    }
    if (loopStart !== undefined && loopEnd !== undefined && (element.currentTime < loopStart || element.currentTime >= loopEnd)) seek(loopStart);
    play(element);
  }, [loopEnd, loopStart, play, seek, unavailable]);

  const skip = useCallback((seconds: number) => {
    const element = audio.current;
    if (!element || unavailable) return;
    const next = limit(element.currentTime + seconds, 0, duration);
    seek(next);
    if (next < view.start || next > view.start + view.length) {
      setView({ ...view, start: limit(next - view.length / 2, 0, duration - view.length) });
    }
  }, [duration, seek, setView, unavailable, view]);

  useEffect(() => {
    if (disabled) audio.current?.pause();
  }, [disabled]);

  useEffect(() => { setBefore(false); }, [edited]);

  useEffect(() => {
    const space = (event: globalThis.KeyboardEvent) => {
      if (event.code !== 'Space' || event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey || unavailable) return;
      const target = event.target;
      if (target instanceof Element && target.closest('input, textarea, select, summary, button, a, [contenteditable], [role="button"], [role="tab"], [role="menu"], [role="listbox"], [role="dialog"], [role="slider"][data-slot]')) return;
      event.preventDefault();
      togglePlay();
    };
    window.addEventListener('keydown', space);
    return () => window.removeEventListener('keydown', space);
  }, [togglePlay, unavailable]);

  function seekShortcut(event: KeyboardEvent) {
    if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || unavailable) return;
    if (!(event.target instanceof Node) || !event.currentTarget.contains(event.target)) return;
    const key = event.key.toLowerCase();
    if (key !== 'j' && key !== 'l') return;
    event.preventDefault();
    skip(key === 'j' ? -5 : 5);
  }

  const updateClock = useCallback(() => {
    const element = audio.current;
    if (!element) return;
    if (!element.paused && loopStart !== undefined && loopEnd !== undefined && loopEnd > loopStart
      && (element.currentTime >= loopEnd || element.currentTime < loopStart)) {
      seek(loopStart);
    } else {
      setPosition(element.currentTime);
    }
  }, [loopEnd, loopStart, seek]);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const tick = () => {
      updateClock();
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, updateClock]);

  function switchComparison(value: boolean) {
    const element = audio.current;
    if (element) pendingSwitch.current = { position: element.currentTime, playing: !element.paused };
    setBefore(value);
    setError(false);
  }

  function zoom(scale: number) {
    const anchor = (now - view.start) / view.length;
    setView(zoomTimeline(view, duration, scale, anchor >= 0 && anchor <= 1 ? anchor : .5));
  }

  return <div className={styles.preview} onKeyDown={seekShortcut}>
    <audio ref={audio} src={url} preload="metadata"
      onLoadedMetadata={event => {
        const element = event.currentTarget;
        if (element.currentSrc !== url) return;
        const pending = pendingSwitch.current;
        pendingSwitch.current = null;
        syncVolume(element);
        if (!pending) return;
        seek(pending.position);
        if (pending.playing && !disabled) play(element);
      }}
      onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onTimeUpdate={updateClock}
      onError={() => { if (url) setError(true); }} onEnded={event => {
        if (loopStart !== undefined && loopEnd !== undefined && loopEnd > loopStart && !disabled) {
          seek(loopStart);
          play(event.currentTarget);
        } else {
          setPlaying(false);
        }
      }} />
    <PreviewToolbar>
      <div className={styles.zoom} role="group" aria-label="Waveform zoom">
        <Button type="button" variant="outline" size="sm" title="Fit waveform" aria-pressed={view.length >= duration}
          disabled={!current || disabled} onClick={() => setView(fitted)}><Maximize aria-hidden /> Fit</Button>
        <Button type="button" variant="outline" size="icon-sm" title="Zoom out" aria-label="Zoom out"
          disabled={!current || disabled || view.length >= duration} onClick={() => zoom(.5)}><Minus aria-hidden /></Button>
        <output aria-label="Waveform zoom level">{view.length > 0 ? `${Number((duration / view.length).toFixed(1))}×` : '1×'}</output>
        <Button type="button" variant="outline" size="icon-sm" title="Zoom in" aria-label="Zoom in"
          disabled={!current || disabled || view.length <= .05} onClick={() => zoom(2)}><Plus aria-hidden /></Button>
      </div>
      <div className={styles.utilities}>
        {canCompare && <Toggle type="button" variant="outline" size="sm" pressed={showOriginal} disabled={unavailable}
          onPressedChange={switchComparison}>Play original</Toggle>}
        <AudioDetails info={info} />
        {history}
      </div>
    </PreviewToolbar>
    <WorkspacePreviewStage>
    {current && duration > 0 ? <WaveformTimeline peaks={current.peaks} duration={duration} sampleRate={current.timelineRate}
      view={view} onView={setView} time={now} onSeek={seek} selection={selection} onSelection={onSelection}
      showSelection={!showOriginal && showSelection} selectable={canSelect} disabled={unavailable} />
      : <div className={styles.waiting} role="status">Preparing waveform…</div>}
    </WorkspacePreviewStage>
    {view.length < duration && <div className={styles.scroll}>
      <span>Timeline position</span>
      <Slider aria-label="Timeline position" min={0} max={duration - view.length} step={view.length / 100}
        value={[view.start]} onValueChange={([start]) => setView({ ...view, start })} disabled={unavailable} />
    </div>}
    <div className={styles.transport}>
      <div className={styles.transportControls}>
        <Button type="button" size="sm" className={styles.playButton} title={playing ? 'Pause (Space)' : 'Play (Space)'}
          aria-keyshortcuts="Space" onClick={togglePlay} disabled={unavailable}>
          {playing ? <Pause aria-hidden /> : <Play aria-hidden />}{playing ? 'Pause' : 'Play'}
        </Button>
        <SkipButton direction="back" disabled={unavailable} onClick={() => skip(-5)} />
        <SkipButton direction="forward" disabled={unavailable} onClick={() => skip(5)} />
        <p className={styles.clock}>
          <span aria-hidden="true">{formatTime(now, 1)}</span><span aria-hidden="true"> / {formatTime(duration, 1)}</span>
          <span className="sr-only">Playback position {formatTime(now, 1)} of {formatTime(duration, 1)}</span>
        </p>
      </div>
      <div className={styles.transportControls}>
        <Toggle type="button" variant="outline" size="sm" title="Loop selection" aria-label="Loop selection"
          pressed={loop && canLoop} disabled={unavailable || !canLoop} onPressedChange={setLoop}><Repeat aria-hidden /> <span>Loop</span></Toggle>
        <div className={styles.volume}>
          {volume ? <Volume2 size={16} aria-hidden /> : <VolumeX size={16} aria-hidden />}
          <Slider aria-label="Volume" value={[volume]} onValueChange={([next]) => setVolume(next)} disabled={unavailable} />
        </div>
      </div>
    </div>
    {error && <Notice variant="error" onDismiss={() => setError(false)}>The preview couldn’t play. Try playing it again.</Notice>}
    {current?.clipping && <Notice variant="warning">This edit may clip. Lower the gain or choose a lower normalization target.</Notice>}
  </div>;
}

function SkipButton({ direction, disabled, onClick }: { direction: 'back' | 'forward'; disabled: boolean; onClick: () => void }) {
  const back = direction === 'back';
  const Icon = back ? RotateCcw : RotateCw;
  const label = `Skip ${direction} 5 seconds`;
  const shortcut = back ? 'J' : 'L';
  return <Tooltip>
    <TooltipTrigger asChild>
      <Button type="button" variant="ghost" size="icon-sm" className={styles.skipButton}
        aria-label={label} aria-keyshortcuts={shortcut} disabled={disabled} onClick={onClick}>
        <Icon aria-hidden /><span aria-hidden="true">5</span>
      </Button>
    </TooltipTrigger>
    <TooltipContent sideOffset={4}>{label} ({shortcut})</TooltipContent>
  </Tooltip>;
}

function AudioDetails({ info }: { info: AudioInfo }) {
  const cover = useObjectUrl(info.tags?.cover);
  const data = [
    ['Format', info.format],
    ['Codec', info.codec],
    ['Duration', formatTime(info.duration)],
    ['Sample rate', `${info.sampleRate.toLocaleString('en-US')} Hz`],
    ['Channels', info.channels === 1 ? 'Mono' : info.channels === 2 ? 'Stereo' : String(info.channels)],
    ['Bitrate', info.bitrate > 0 ? `${Math.round(info.bitrate / 1000)} kbps` : 'Unknown'],
    ['File size', formatAudioSize(info.size)],
    ['Title', info.tags?.title],
    ['Artist', info.tags?.artist],
    ['Album', info.tags?.album],
  ];
  return <Popover.Root>
    <Popover.Trigger asChild>
      <Button type="button" variant="outline" size="sm"><List aria-hidden /> Details</Button>
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Content className="image-details" data-accent="green" aria-label="Original audio details" align="end" sideOffset={8} collisionPadding={12}>
        <ScrollArea className="popover-scroll-area">
          <dl>{data.map(([label, value]) => value && <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
          {cover && <img className={styles.cover} src={cover} alt="Cover art" />}
        </ScrollArea>
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>;
}

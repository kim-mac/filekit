import { List, Maximize, Minimize, Minus, Pause, Play, Plus, Repeat, RotateCcw, RotateCw, SkipBack, SkipForward, Volume2, VolumeX } from 'lucide-react';
import { ScrollArea } from '../../ui/scroll-area';
import { Select, SelectOption } from '../../ui/select';
import { Popover } from 'radix-ui';
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { formatAudioSize, formatTime } from '../../../lib/audio/settings';
import { videoOptionTips as tips } from '../../../lib/tools/video/option-tips';
import type { VideoInfo, VideoPreview as PreviewData } from '../../../lib/video/types';
import { Button } from '../../ui/button';
import { Notice } from '../../ui/notice';
import { ControlHint } from '../../ui/control-hint';
import { OptionTip } from '../../ui/option-tip';
import { Slider } from '../../ui/slider';
import { Toggle } from '../../ui/toggle';
import { limit, zoomTimeline, type AudioSelection, type AudioTimeline } from '../audio/preview-view';
import { usePreviewVolume } from '../audio/use-preview-volume';
import { useObjectUrl } from '../use-object-url';
import { PreviewToolbar } from '../workspace-cards';
import { WorkspacePreviewProgress } from '../workspace-progress';
import { orientationMatrix, orientedSize, type Orientation, type Size } from '../../../lib/tools/image/geometry';
import { VideoTimeline } from './video-timeline';
import styles from './video-preview.module.css';

const playbackRates = [.25, .5, 1, 1.25, 1.5, 2];

function adjacentFrame(times: readonly number[], current: number, direction: number) {
  let low = 0;
  let high = times.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (times[middle] <= current + 1e-6) low = middle + 1;
    else high = middle;
  }
  return times[limit(low - 1 + direction, 0, times.length - 1)];
}

export function VideoPreview({ file, info, original, edited, changed, revision, duration, time, onTime, selection, onSelection, findFrame, disabled, history, crop }: {
  file: File;
  info: VideoInfo;
  original?: PreviewData;
  edited?: PreviewData;
  changed: boolean;
  revision: object;
  duration: number;
  time: number;
  onTime: (time: number) => void;
  selection: AudioSelection;
  onSelection: (selection: AudioSelection) => void;
  findFrame: (media: Blob, time: number, direction: -1 | 1) => Promise<number>;
  disabled: boolean;
  history?: ReactNode;
  crop?: { size: Size; orientation: Orientation; target: (target: HTMLDivElement | null) => void };
}) {
  const video = useRef<HTMLVideoElement>(null);
  const player = useRef<HTMLDivElement>(null);
  const fullscreenButton = useRef<HTMLButtonElement>(null);
  const exitFullscreenButton = useRef<HTMLButtonElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [fullscreenError, setFullscreenError] = useState('');
  const speedId = useId();
  const { volume, setVolume, syncVolume, prepareVolume } = usePreviewVolume(video);
  const [speed, setSpeed] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [loop, setLoop] = useState(false);
  const [comparison, setComparison] = useState<{ revision: object; time: number }>();
  const [error, setError] = useState<{ url: string; message: string; fatal?: boolean }>();
  const [viewport, setViewport] = useState<{ duration: number; view: AudioTimeline }>();
  const pendingSwitch = useRef<{ position: number; playing: boolean }>(null);
  const seeking = useRef(0);
  const lookingUpFrame = useRef(false);
  const showOriginal = !crop && changed && comparison?.revision === revision;
  const cropSize = crop && orientedSize(crop.size, crop.orientation);
  const transposed = Boolean(crop && crop.orientation >= 5);
  const current = showOriginal ? original : edited ?? original;
  const media = current?.playback ?? file;
  const frameDuration = 1 / (info.fps || 30);
  const length = showOriginal ? info.duration : edited?.duration ?? duration;
  const fitted = useMemo(() => ({ start: 0, length }), [length]);
  const view = viewport?.duration === length ? viewport.view : fitted;
  const setView = useCallback((next: AudioTimeline) => setViewport({ duration: length, view: next }), [length]);
  // Loading the raw animation in <video> can stall WebKit before playback is ready.
  const url = useObjectUrl(info.codec === 'gif' ? current?.playback : media);
  const poster = useObjectUrl(current?.filmstrip[0] ?? info.thumbnail);
  const unavailable = disabled || !url || (error?.url === url && error?.fatal === true);
  const currentTime = limit(showOriginal ? comparison.time : time, 0, length);
  const loopStart = showOriginal ? 0 : limit(selection[0], 0, length);
  const loopEnd = showOriginal ? length : limit(selection[1], loopStart, length);

  const updateTime = useCallback((position: number) => {
    if (showOriginal) setComparison(current => current?.revision === revision && current.time === position ? current : { revision, time: position });
    else onTime(position);
  }, [onTime, revision, showOriginal]);

  const play = useCallback((element: HTMLVideoElement) => {
    const source = element.src;
    setError(undefined);
    prepareVolume(element);
    void element.play().catch(reason => {
      if (video.current === element && element.src === source && reason?.name !== 'AbortError') {
        setError({ url: source, message: 'The preview couldn’t play. Try playing it again.' });
      }
    });
  }, [prepareVolume]);

  const seek = useCallback((target: number, reveal = true) => {
    seeking.current++;
    const next = limit(target, 0, length);
    const element = video.current;
    if (element && element.readyState > 0 && Number.isFinite(element.duration)) {
      element.currentTime = Math.min(next, element.duration);
    }
    updateTime(next);
    if (reveal && (next < view.start || next > view.start + view.length)) {
      setView({ ...view, start: limit(next - view.length / 2, 0, length - view.length) });
    }
  }, [length, setView, updateTime, view]);

  const togglePlay = useCallback(() => {
    const element = video.current;
    if (!element || unavailable) return;
    if (!element.paused) {
      element.pause();
      return;
    }
    if (loop && (currentTime < loopStart || currentTime >= loopEnd)) seek(loopStart);
    else if (element.ended) seek(0);
    play(element);
  }, [currentTime, loop, loopEnd, loopStart, play, seek, unavailable]);

  const stepFrame = useCallback((direction: -1 | 1) => {
    if (disabled || lookingUpFrame.current) return;
    video.current?.pause();
    const frameTimes = current?.frameTimes;
    const frame = Math.floor(currentTime / frameDuration + 1e-5);
    if (frameTimes?.length) {
      seek(adjacentFrame(frameTimes, currentTime, direction));
      return;
    }
    if (!current) {
      seek((frame + direction) * frameDuration);
      return;
    }
    lookingUpFrame.current = true;
    const ticket = seeking.current;
    const apply = (position: number) => {
      const element = video.current;
      if (seeking.current === ticket && element && element.src === url && element.paused) seek(position);
    };
    void findFrame(media, currentTime, direction)
      .then(apply, () => apply((frame + direction) * frameDuration))
      .finally(() => { lookingUpFrame.current = false; });
  }, [current, currentTime, disabled, findFrame, frameDuration, media, seek, url]);

  const updateClock = useCallback(() => {
    const element = video.current;
    if (!element || element.readyState === 0) return;
    if (!element.paused && loop && loopEnd > loopStart && (element.currentTime < loopStart || element.currentTime >= loopEnd)) {
      seek(loopStart, false);
    } else {
      updateTime(limit(element.currentTime, 0, length));
    }
  }, [length, loop, loopEnd, loopStart, seek, updateTime]);

  useEffect(() => { if (disabled) video.current?.pause(); }, [disabled]);

  useEffect(() => {
    if (video.current) video.current.playbackRate = speed;
  }, [speed]);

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

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const target = event.target;
      if (target instanceof Element && target.closest('input, textarea, select, summary, a, [contenteditable], [role="menu"], [role="dialog"], [role="combobox"], [role="listbox"], [data-slot="slider"]')) return;
      if (event.key === ',' || event.key === '.') {
        event.preventDefault();
        stepFrame(event.key === ',' ? -1 : 1);
      } else if (event.code === 'Space' && !event.repeat && !unavailable &&
        !(target instanceof Element && target.closest('button, [role="button"], [role="tab"]'))) {
        event.preventDefault();
        togglePlay();
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [stepFrame, togglePlay, unavailable]);

  function switchComparison(next: boolean) {
    const nextMedia = (next ? original : edited ?? original)?.playback ?? file;
    const element = video.current;
    if (element && nextMedia !== media) pendingSwitch.current = { position: time, playing: !element.paused };
    else if (element && !next && element.readyState > 0 && Number.isFinite(element.duration)) {
      element.currentTime = Math.min(time, element.duration);
    }
    setComparison(next ? { revision, time: currentTime } : undefined);
    setError(undefined);
  }

  function zoom(factor: number) {
    const anchor = (currentTime - view.start) / view.length;
    setView(zoomTimeline(view, length, factor, anchor >= 0 && anchor <= 1 ? anchor : .5));
  }

  useEffect(() => {
    function syncFullscreen() {
      const expanded = Boolean(player.current && document.fullscreenElement === player.current);
      setFullscreen(expanded);
      requestAnimationFrame(() => (expanded ? exitFullscreenButton : fullscreenButton).current?.focus({ preventScroll: true }));
    }
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => document.removeEventListener('fullscreenchange', syncFullscreen);
  }, []);

  async function enterFullscreen() {
    setFullscreenError('');
    const element = video.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    try {
      if (document.fullscreenEnabled && player.current?.requestFullscreen) await player.current.requestFullscreen();
      else if (element?.webkitEnterFullscreen) element.webkitEnterFullscreen();
      else setFullscreenError('Fullscreen is unavailable in this browser. Use Theater to expand the preview.');
    } catch {
      setFullscreenError('Could not open fullscreen. Try again or use Theater to expand the preview.');
    }
  }

  return <div className={styles.preview} data-video-preview>
    <PreviewToolbar>
      <div className={styles.group} role="group" aria-label="Timeline zoom">
        <Button type="button" variant="outline" size="sm" title="Fit timeline" aria-pressed={view.length >= length}
          disabled={disabled} onClick={() => setView(fitted)}><Maximize aria-hidden /> Fit</Button>
        <Button type="button" variant="outline" size="icon-sm" title="Zoom out" aria-label="Zoom out"
          disabled={disabled || view.length >= length} onClick={() => zoom(.5)}><Minus aria-hidden /></Button>
        <output className={styles.zoomLevel} aria-label="Timeline zoom level">{view.length > 0 ? `${Number((length / view.length).toFixed(1))}×` : '1×'}</output>
        <Button type="button" variant="outline" size="icon-sm" title="Zoom in" aria-label="Zoom in"
          disabled={disabled || view.length <= .05} onClick={() => zoom(2)}><Plus aria-hidden /></Button>
      </div>
      <div className={styles.group}>
        {changed && <Toggle type="button" variant="outline" size="sm" aria-label="Show original video"
          title="Toggle before and after" pressed={showOriginal} disabled={disabled || Boolean(crop)} onPressedChange={switchComparison}>
          {showOriginal ? 'Before' : 'After'}
        </Toggle>}
        <VideoDetails info={info} />
        {history}
        <ControlHint text={tips.fullscreen[1]}>
          <Button ref={fullscreenButton} type="button" variant="outline" size="icon-sm" aria-label="Fullscreen"
            onClick={() => void enterFullscreen()}><Maximize aria-hidden /></Button>
        </ControlHint>
      </div>
    </PreviewToolbar>
    <div ref={player} className={styles.player}>
      <WorkspacePreviewProgress />
      <div ref={crop?.target} data-video-crop-frame={Boolean(crop)} className={styles.frame}
        style={cropSize && { aspectRatio: cropSize.width / cropSize.height, width: `min(100cqw, ${100 * cropSize.width / cropSize.height}cqh)` }}>
      <video ref={video} src={url} poster={poster} preload="auto" playsInline controls={fullscreen && !crop}
        style={crop && cropSize && {
          width: transposed ? `${100 * cropSize.height / cropSize.width}%` : '100%',
          height: transposed ? `${100 * cropSize.width / cropSize.height}%` : '100%',
          transform: `translate(-50%, -50%) matrix(${orientationMatrix[crop.orientation].join(',')},0,0)`,
        }}
        data-video-player aria-label="Video preview"
        onLoadedMetadata={event => {
          const element = event.currentTarget;
          if (element.currentSrc !== url) return;
          const pending = pendingSwitch.current;
          pendingSwitch.current = null;
          syncVolume(element);
          element.playbackRate = speed;
          seek(pending?.position ?? currentTime, false);
          if (pending?.playing && !disabled) play(element);
        }}
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onTimeUpdate={updateClock}
        onError={() => { if (url) setError({ url, fatal: true, message: 'This browser couldn’t play the preview. You can still try exporting the video.' }); }}
        onEnded={event => {
          if (loop && loopEnd > loopStart && !disabled) {
            seek(loopStart, false);
            play(event.currentTarget);
          } else {
            setPlaying(false);
          }
        }} />
      </div>
      {fullscreen && <Button ref={exitFullscreenButton} className={styles.exitFullscreen} type="button"
        variant="outline" size="icon" aria-label="Exit fullscreen" title="Exit fullscreen"
        onClick={() => void document.exitFullscreen()}><Minimize aria-hidden /></Button>}
    </div>
    {fullscreenError && <Notice onDismiss={() => setFullscreenError('')}>{fullscreenError}</Notice>}
    {length > 0 && <VideoTimeline filmstrip={current?.filmstrip} waveform={current?.waveform} view={view} duration={length}
      fps={info.fps} time={currentTime} selection={selection} editable={!showOriginal} disabled={disabled}
      onSelection={onSelection} onSeek={position => { video.current?.pause(); seek(position); }} />}
    {view.length < length && <div className={styles.scroll}>
      <span>Timeline position</span>
      <Slider aria-label="Timeline position" min={0} max={length - view.length} step={view.length / 100} value={[view.start]}
        onValueChange={([start]) => setView({ ...view, start })} disabled={disabled} />
    </div>}
    <div className={styles.transport} role="group" aria-label="Video playback">
      <PlaybackControls playing={playing} unavailable={unavailable} togglePlay={togglePlay} seek={seek} currentTime={currentTime} length={length} />
      <div className={styles.group}>
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Previous frame" aria-keyshortcuts="," title="Previous frame (,)"
          disabled={disabled} onClick={() => stepFrame(-1)}><SkipBack aria-hidden /></Button>
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Next frame" aria-keyshortcuts="." title="Next frame (.)"
          disabled={disabled} onClick={() => stepFrame(1)}><SkipForward aria-hidden /></Button>
        <Toggle type="button" variant="outline" size="sm" aria-label="Loop selection" pressed={loop}
          hint={tips.loop[1]} disabledReason={unavailable ? 'Wait for the video preview to load.' :
            loopEnd <= loopStart ? 'Select a range on the timeline to loop.' : undefined}
          onPressedChange={setLoop}><Repeat aria-hidden /> Loop</Toggle>
      </div>
      <div className={styles.playbackSettings}>
        <div className={styles.volume}>
          {volume ? <Volume2 size={16} aria-hidden /> : <VolumeX size={16} aria-hidden />}
          <Slider aria-label="Volume" hint={tips.volume[1]} value={[volume]}
            onValueChange={([next]) => setVolume(next)} disabled={unavailable} />
        </div>
        <div className={styles.speed}>
          <label className="sr-only" htmlFor={speedId}>{tips.playbackSpeed[0]}</label>
          <Select id={speedId} value={speed} disabled={unavailable} onValueChange={selection => setSpeed(Number(selection))}>
            {playbackRates.map(rate => <SelectOption key={rate} value={rate}>{rate}×</SelectOption>)}
          </Select>
          <OptionTip tip={tips.playbackSpeed} />
        </div>
      </div>
    </div>
    {error && error.url === url && <Notice variant="error" onDismiss={error.fatal ? undefined : () => setError(undefined)}>{error.message}</Notice>}
    {current?.notice && <Notice variant="warning">{current.notice}</Notice>}
  </div>;
}

function SkipButton({ direction, disabled, onClick }: { direction: 'back' | 'forward'; disabled: boolean; onClick: () => void }) {
  const Icon = direction === 'back' ? RotateCcw : RotateCw;
  const label = `Skip ${direction} 5 seconds`;
  return <Button type="button" variant="ghost" size="icon-sm" className={styles.skipButton}
    aria-label={label} title={label} disabled={disabled} onClick={onClick}>
    <Icon aria-hidden /><span aria-hidden="true">5</span>
  </Button>;
}

function VideoDetails({ info }: { info: VideoInfo }) {
  const rate = info.fps > 0 ? `${Number(info.fps.toFixed(2))} fps` : 'Unknown';
  const data: readonly (readonly [string, string])[] = [
    ['Container', info.container],
    ['Video codec', info.codec],
    ['Dimensions', `${info.width} × ${info.height} px`],
    ['Frame rate', info.variableFrameRate ? `${rate} (variable)` : rate],
    ['Bitrate', info.bitrate > 0 ? `${Math.round(info.bitrate / 1000).toLocaleString('en-US')} kbps` : 'Unknown'],
    ['Duration', formatTime(info.duration)],
    ['Rotation', `${info.rotation}°`],
    ['Mirrored', info.flip ? 'Yes' : 'No'],
    ['File size', formatAudioSize(info.size)],
    ['Audio codec', info.audio?.codec ?? 'No audio track'],
    ...(info.audio ? [
      ['Audio channels', String(info.audio.channels)] as const,
      ['Sample rate', `${info.audio.sampleRate.toLocaleString('en-US')} Hz`] as const,
    ] : []),
    ...Object.entries(info.metadata),
  ];
  return <Popover.Root>
    <Popover.Trigger asChild><Button type="button" variant="outline" size="sm"><List aria-hidden /> Details</Button></Popover.Trigger>
    <Popover.Portal>
      <Popover.Content className="image-details" data-accent="green" aria-label="Original video details"
        align="end" sideOffset={8} collisionPadding={12}>
        <ScrollArea className="popover-scroll-area">
          <dl>{data.map(([label, value], index) => <div key={`${label}-${index}`}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
          {info.gps && <p className="section-note">Contains GPS location data. Exports remove it by default.</p>}
        </ScrollArea>
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>;
}

export function PlaybackControls({ playing, unavailable, togglePlay, seek, currentTime, length }: {
  playing: boolean; unavailable: boolean; togglePlay: () => void; seek: (time: number) => void; currentTime: number; length: number;
}) {
  return <div className={styles.group}>
    <Button type="button" size="sm" className={styles.playButton} title={playing ? 'Pause (Space)' : 'Play (Space)'}
      aria-keyshortcuts="Space" onClick={togglePlay} disabled={unavailable}>
      {playing ? <Pause aria-hidden /> : <Play aria-hidden />}{playing ? 'Pause' : 'Play'}
    </Button>
    <SkipButton direction="back" disabled={unavailable} onClick={() => seek(currentTime - 5)} />
    <SkipButton direction="forward" disabled={unavailable} onClick={() => seek(currentTime + 5)} />
    <p className={styles.clock}>
      <span aria-hidden="true">{formatTime(currentTime, 2)}</span><span aria-hidden="true"> / {formatTime(length, 2)}</span>
      <span className="sr-only">Playback position {formatTime(currentTime, 2)} of {formatTime(length, 2)}</span>
    </p>
  </div>;
}

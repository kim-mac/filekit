import { useEffect, useRef, useState } from 'react';
import { clipTime, drawLabels, loadLabelFont, type CombineGraph } from '../../../lib/video/combine';
import type { VideoSource } from '../../../lib/video/types';
import { VideoWorkerClient } from '../../../lib/workers/video/client';
import { Notice } from '../../ui/notice';
import { WorkspacePreviewProgress } from '../workspace-progress';
import { PlaybackControls } from './video-preview';
import { Slider } from '../../ui/slider';
import styles from './video-preview.module.css';

export function CombinePreview({ plan, sources, disabled }: {
  plan: CombineGraph; sources: VideoSource[]; disabled: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const media = useRef<HTMLVideoElement[]>([]);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const position = useRef(0);
  const { duration, tiles } = plan;
  const master = tiles.findIndex(tile => tile.length === duration);
  // The parent keys this player by ordered file IDs and edit revisions.
  // Thumbnail updates must not interrupt playback or restart a decode.
  const [inputs] = useState(sources);

  useEffect(() => {
    const worker = new VideoWorkerClient();
    const urls: string[] = [];
    const videos = media.current;
    let active = true;
    async function load() {
      setReady(false);
      setError('');
      for (const [i, source] of inputs.entries()) {
        let blob: Blob = source.file;
        if (source.commands.length || /quicktime|matroska/i.test(source.info.container)) {
          const preview = await worker.run((remote, report) => remote.preview(source, report), () => {});
          if (!active) return;
          if (preview.playback) blob = preview.playback;
          else if (preview.notice && source.commands.length) throw new Error(preview.notice);
        }
        const url = URL.createObjectURL(blob);
        urls.push(url);
        videos[i].src = url;
      }
    }
    void load().catch(reason => { if (active) setError(reason.message); });
    return () => {
      active = false;
      worker.stop();
      videos.forEach(video => video.pause());
      urls.forEach(url => URL.revokeObjectURL(url));
    };
  }, [inputs]);

  function pause() {
    media.current.forEach(video => video.pause());
    setPlaying(false);
  }

  function seek(value: number) {
    if (playing) pause();
    const next = Math.max(0, Math.min(value, duration));
    position.current = next;
    setTime(next);
    media.current.forEach((video, i) => { video.currentTime = clipTime(tiles[i], next); });
  }

  function togglePlay() {
    if (playing) return pause();
    if (position.current >= duration - .001) seek(0);
    setPlaying(true);
    void Promise.all(media.current.map((video, i) => position.current < tiles[i].length && video.play())).catch(reason => {
      pause();
      if (reason.name !== 'AbortError') setError('Could not play these clips together. Try another browser.');
    });
  }

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (!ready || disabled || event.defaultPrevented || event.repeat || event.code !== 'Space' ||
        event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
      if (event.target instanceof Element && event.target.closest('button, input, textarea, select, summary, a, [contenteditable], [role]')) return;
      event.preventDefault();
      togglePlay();
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  });

  useEffect(() => {
    if (!ready) return;
    const videos = media.current;
    const ctx = canvas.current!.getContext('2d')!;
    let frame = 0;
    let active = true;
    let fontReady = false;
    function paint() {
      ctx.fillStyle = plan.color;
      ctx.fillRect(0, 0, plan.width, plan.height);
      videos.forEach((video, i) => {
        if (video.readyState < 2) return;
        const { target, crop, source } = tiles[i];
        const sx = video.videoWidth / source.width, sy = video.videoHeight / source.height;
        if (crop) ctx.drawImage(video, crop.left * sx, crop.top * sy, (crop.right - crop.left) * sx,
          (crop.bottom - crop.top) * sy, target.x, target.y, target.width, target.height);
        else ctx.drawImage(video, target.x, target.y, target.width, target.height);
      });
      if (fontReady) drawLabels(ctx, plan);
    }
    if (tiles.some(tile => tile.label)) void loadLabelFont().then(() => {
      if (active) { fontReady = true; paint(); }
    }).catch(() => { if (active) setError('Could not load the label font.'); });
    function tick() {
      cancelAnimationFrame(frame);
      const clock = videos[master];
      if (!clock.paused || clock.ended) {
        const next = clock.ended ? duration : Math.max(0, clock.currentTime - tiles[master].offset);
        position.current = Math.min(next, duration);
        setTime(position.current);
        if (next >= duration) {
          pause();
          videos.forEach((video, i) => {
            if (i !== master) video.currentTime = clipTime(tiles[i], duration);
          });
        }
      }
      paint();
      if (!clock.paused) frame = requestAnimationFrame(tick);
    }
    function sync() {
      const now = videos[master].currentTime - tiles[master].offset;
      if (videos[master].paused) return;
      videos.forEach((video, i) => {
        const target = clipTime(tiles[i], now);
        if (i !== master && Math.abs(video.currentTime - target) > .1) video.currentTime = target;
      });
    }
    if (disabled || position.current >= duration || tiles.some((tile, i) =>
      Math.abs(videos[i].currentTime - clipTime(tile, position.current)) > .1)) pause();
    position.current = Math.min(position.current, duration);
    setTime(position.current);
    videos.forEach((video, i) => {
      video.muted = !tiles[i].gain;
      video.volume = tiles[i].gain;
      const target = clipTime(tiles[i], position.current);
      if (Math.abs(video.currentTime - target) > .001) video.currentTime = target;
      video.addEventListener('seeked', paint);
    });
    const clock = videos[master];
    clock.addEventListener('timeupdate', sync);
    clock.addEventListener('play', tick);
    clock.addEventListener('ended', tick);
    tick();
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      videos.forEach(video => video.removeEventListener('seeked', paint));
      clock.removeEventListener('timeupdate', sync);
      clock.removeEventListener('play', tick);
      clock.removeEventListener('ended', tick);
    };
  }, [plan, tiles, duration, master, ready, disabled]);

  return <div className={styles.preview} data-video-preview>
    <div hidden>{tiles.map((_, i) => <video key={i} ref={node => { if (node) media.current[i] = node; }}
      data-video-player playsInline preload="auto" muted onLoadedData={() => {
        if (media.current.every(video => video.readyState >= 2)) setReady(true);
      }} onError={() => setError('Could not play a clip. Try an MP4 or WebM video.')} />)}</div>
    <div className={styles.player}>
      <WorkspacePreviewProgress />
      <canvas ref={canvas} width={plan.width} height={plan.height} className="absolute inset-0 size-full object-contain" aria-label="Combined video preview" />
    </div>
    <Slider className="h-11" aria-label="Video playhead" value={[time]} min={0} max={duration}
      step={1 / plan.fps} disabled={disabled || !ready} onValueChange={([value]) => seek(value)} />
    <div className={styles.transport} role="group" aria-label="Video playback">
      <PlaybackControls playing={playing} unavailable={disabled || !ready} togglePlay={togglePlay} seek={seek} currentTime={time} length={duration} />
    </div>
    {!ready && !error && <p role="status" className="section-note">Preparing video comparison…</p>}
    {error && <Notice variant="error">{error}</Notice>}
  </div>;
}

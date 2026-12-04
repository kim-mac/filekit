'use client';

import { Archive, ArrowDownToLine, FileUp, Redo2, Undo2, Video } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { formatAudioSize, formatTime } from '../../../lib/audio/settings';
import { isMobileDevice } from '../../../lib/core/device';
import { activeCommands, createEditStack, recordEdit, redo, undo, type EditStack } from '../../../lib/core/edit-stack';
import { originalBaseName } from '../../../lib/core/file-name';
import { isMemoryError } from '../../../lib/core/processing-error';
import { videoTools } from '../../../lib/tools/video';
import { canCopyVideo, createVideoState, replayVideo, videoDuration, videoPreviewUsesOriginal, videoSettings, type VideoRange, type VideoState } from '../../../lib/video/model';
import type { VideoExportRequest, VideoExportSettings, VideoInfo, VideoJob, VideoPreview as PreviewData, VideoProgress, VideoResult, VideoSource } from '../../../lib/video/types';
import { VideoWorkerClient } from '../../../lib/workers/video/client';
import { Button } from '../../ui/button';
import { JobProgress } from '../../ui/job-progress';
import { Notice } from '../../ui/notice';
import { FilesStrip } from '../files-strip';
import { useObjectUrl } from '../use-object-url';
import { WorkspaceCard, WorkspaceTools } from '../workspace-cards';
import { WorkspaceShell } from '../workspace-shell';
import { nativeFilmstrip } from './native-filmstrip';
import { VideoExportSettingsFields } from './video-export-settings';
import { VideoPreview } from './video-preview';
import './video-workspace.css';

const inputFormats = 'video/*,.mp4,.m4v,.mov,.webm,.mkv';

interface Entry {
  id: string;
  baseName: string;
  stack: EditStack;
  overrides: Partial<VideoExportSettings>;
  info?: VideoInfo;
  state?: VideoState;
  thumbnail?: Blob | null;
  error?: string;
}

type ReadyEntry = Entry & { info: VideoInfo; state: VideoState };
type Progress = Parameters<VideoProgress>[0];
type Preview = { source: VideoSource; original: PreviewData; edited: PreviewData };

function isReady(entry: Entry): entry is ReadyEntry {
  return Boolean(entry.info && entry.state);
}

function sourceOf(stack: EditStack, info: VideoInfo): VideoSource {
  return { file: stack.original, info, commands: activeCommands(stack) };
}

function originalExtension(name: string) {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot) : '';
}

function videoError(error: unknown, fallback: string) {
  if (isMemoryError(error)) return 'This device ran out of memory. Close other tabs, then retry with a shorter video or use a desktop.';
  return error instanceof Error && error.message ? error.message : fallback;
}

function alternateAction(job: VideoJob) {
  if (job.kind === 'audio') return 'Export audio';
  if (job.kind === 'animation') return 'Export animation';
  return job.mode === 'current' ? 'Export frame' : 'Export frames';
}

export function VideoWorkspace() {
  const picker = useRef<HTMLInputElement>(null);
  const emptyPicker = useRef<HTMLButtonElement>(null);
  const filesList = useRef<HTMLUListElement>(null);
  const focusNext = useRef<{ id?: string }>(null);
  const save = useRef<HTMLAnchorElement>(null);
  const intakeId = useRef<symbol>(null);
  const cancelPreview = useRef<() => void>(null);
  const editing = useRef(false);
  const [intakeWorker] = useState(() => new VideoWorkerClient());
  const [previewWorker] = useState(() => new VideoWorkerClient());
  const [exportWorker] = useState(() => new VideoWorkerClient());
  const [trimWorker] = useState(() => new VideoWorkerClient());
  const [frameWorker] = useState(() => new VideoWorkerClient());
  const [entries, setEntries] = useState<Entry[]>([]);
  const [preparingEdit, setPreparingEdit] = useState(false);
  const [applyingEdit, setApplyingEdit] = useState(false);
  const [selectedId, setSelectedId] = useState('');
  const [intakeProgress, setIntakeProgress] = useState<Progress>();
  const [previewProgress, setPreviewProgress] = useState<Progress>();
  const [exportProgress, setExportProgress] = useState<Progress>();
  const [preview, setPreview] = useState<Preview>();
  const rendered = useRef<Preview>(null);
  const originalCache = useRef<{ file: File; preview: PreviewData }>(null);
  const [retry, setRetry] = useState(0);
  const [previewFailure, setPreviewFailure] = useState<{ message: string; canceled?: boolean }>();
  const [editError, setEditError] = useState('');
  const [exportError, setExportError] = useState('');
  const [status, setStatus] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const [selection, setSelection] = useState<VideoRange>();
  const [time, setTime] = useState(0);
  const [download, setDownload] = useState<VideoResult>();

  const selected = entries.find(entry => entry.id === selectedId);
  const stack = selected?.stack;
  const info = selected?.info;
  const state = selected?.state;
  const source = useMemo(() => stack && info ? sourceOf(stack, info) : undefined, [info, stack]);
  const ready = useMemo(() => entries.filter(isReady), [entries]);
  const sources = useMemo(() => ready.map(entry => sourceOf(entry.stack, entry.info)), [ready]);
  const initialOptions = useMemo(() => Object.fromEntries(source?.commands
    .filter(command => videoTools.get(command.toolId).rememberOptions)
    .map(command => [command.toolId, command.options]) ?? []), [source]);
  const current = preview?.source === source ? preview : undefined;
  const inspecting = Boolean(intakeProgress);
  const exporting = Boolean(exportProgress);
  const locked = inspecting || exporting;
  const previewPending = Boolean(source && !current && !locked && !previewFailure);
  const actionsLocked = locked || preparingEdit || applyingEdit ||
    Boolean(previewPending && originalCache.current?.file !== source?.file);
  const duration = info && state ? videoDuration(state) : 0;
  const selectionDuration = Math.min(duration, current?.edited.duration ?? duration);
  const range: VideoRange = selection ? [Math.min(selection[0], selectionDuration), Math.min(selection[1], selectionDuration)] : [0, selectionDuration];
  const settings = state && videoSettings(state, selected?.overrides);
  const downloadUrl = useObjectUrl(download?.blob);

  const clearOutput = useCallback(() => {
    setDownload(undefined);
    setExportError('');
    setStatus('');
  }, []);

  useEffect(() => () => {
    intakeId.current = null;
    intakeWorker.stop();
    previewWorker.stop();
    exportWorker.stop();
    trimWorker.stop();
    frameWorker.stop();
  }, [exportWorker, frameWorker, intakeWorker, previewWorker, trimWorker]);

  const findFrame = useCallback((file: Blob, time: number, direction: -1 | 1) =>
    frameWorker.run(worker => worker.stepFrame(file, time, direction), () => {}), [frameWorker]);

  useEffect(() => {
    if (!source || locked || previewFailure || rendered.current?.source === source) return;
    const controller = new AbortController();
    let active = true;
    let running = true;
    cancelPreview.current = () => {
      controller.abort();
      previewWorker.stop();
    };
    setPreviewProgress({ message: 'Preparing filmstrip and waveform', step: 1, totalSteps: 2 });

    async function load(request: VideoSource) {
      const data = await previewWorker.run((remote, report) => remote.preview(request, report), update => {
        if (active) setPreviewProgress(update);
      });
      if (!active || request.info.decodable || data.filmstrip.length || (!data.playback && request.commands.length)) return data;
      const duration = data.duration ?? request.info.duration;
      setPreviewProgress({ message: 'Building the filmstrip', step: 1, totalSteps: 1 });
      const frames = await nativeFilmstrip(data.playback ?? request.file, duration, 8, controller.signal);
      return frames.length ? { ...data, filmstrip: frames } : data;
    }

    void (async () => {
      try {
        const original = originalCache.current?.file === source.file ? originalCache.current.preview :
          await load({ ...source, commands: [] });
        if (!active) return;
        originalCache.current = { file: source.file, preview: original };
        const edited = state && !videoPreviewUsesOriginal(state, source.info) ? await load(source) : original;
        if (!active) return;
        const result = { source, original, edited };
        rendered.current = result;
        setPreview(result);
        const thumbnail = original.filmstrip[0];
        if (thumbnail) setEntries(previous => previous.map(entry => entry.id === selectedId && !entry.thumbnail ? { ...entry, thumbnail } : entry));
      } catch (error) {
        if (!active) return;
        if (error instanceof Error && error.name === 'AbortError') setPreviewFailure({ message: 'Preview canceled.', canceled: true });
        else setPreviewFailure({ message: videoError(error, 'Could not prepare the preview. Try a shorter video.') });
      } finally {
        running = false;
        if (active) setPreviewProgress(undefined);
      }
    })();
    return () => {
      active = false;
      if (running) cancelPreview.current?.();
      cancelPreview.current = null;
    };
  }, [locked, previewFailure, previewWorker, retry, selectedId, source, state]);

  const thumbnailEntry = locked || previewPending ? undefined : ready.find(entry => entry.id !== selectedId &&
    !entry.info.decodable && !entry.info.thumbnail && entry.thumbnail === undefined);
  useEffect(() => {
    if (!thumbnailEntry) return;
    const controller = new AbortController();
    const { id, stack: { original }, info: { duration } } = thumbnailEntry;
    void nativeFilmstrip(original, duration, 1, controller.signal).then(
      ([thumbnail]) => {
        if (!controller.signal.aborted) setEntries(previous => previous.map(entry => entry.id === id ? { ...entry, thumbnail: thumbnail ?? null } : entry));
      },
      () => {},
    );
    return () => controller.abort();
  }, [thumbnailEntry]);

  const addFiles = useCallback(async (files: File[]) => {
    if (!files.length || locked || editing.current || intakeId.current) return;
    const id = Symbol();
    intakeId.current = id;
    const active = () => intakeId.current === id;
    const items = files.map(file => ({ id: crypto.randomUUID(), baseName: originalBaseName(file.name, 'video'),
      stack: createEditStack(file), overrides: {} }));
    setEntries(previous => [...previous, ...items]);
    setSelectedId(items[0].id);
    setSelection(undefined);
    setTime(0);
    setPreviewFailure(undefined);
    setPreviewProgress(undefined);
    setEditError('');
    clearOutput();
    let firstReady: string | undefined;
    try {
      for (const [index, item] of items.entries()) {
        if (!active()) return;
        const file = item.stack.original;
        const batch = { index: index + 1, count: items.length };
        setIntakeProgress({ message: 'Reading video', step: 1, totalSteps: 1, ...batch });
        try {
          const original = await intakeWorker.run((remote, report) => remote.inspect(file, report),
            update => { if (active()) setIntakeProgress({ ...update, ...batch }); });
          if (!active()) return;
          const next = createVideoState({ file, info: original, commands: [] });
          firstReady ??= item.id;
          setEntries(previous => previous.map(entry => entry.id === item.id ? { ...entry, info: original, state: next } : entry));
        } catch (error) {
          if (!active()) return;
          setEntries(previous => previous.map(entry => entry.id === item.id
            ? { ...entry, error: videoError(error, 'Could not read this video. Try a different file.') } : entry));
        }
      }
      if (firstReady) setSelectedId(firstReady);
    } finally {
      if (active()) {
        intakeId.current = null;
        setIntakeProgress(undefined);
      }
    }
  }, [clearOutput, intakeWorker, locked]);

  useEffect(() => {
    function paste(event: ClipboardEvent) {
      const files = Array.from(event.clipboardData?.files ?? []);
      if (!files.length || locked) return;
      event.preventDefault();
      void addFiles(files);
    }
    window.addEventListener('paste', paste);
    return () => window.removeEventListener('paste', paste);
  }, [addFiles, locked]);

  function cancelIntake() {
    intakeId.current = null;
    intakeWorker.stop();
    setIntakeProgress(undefined);
    setEntries(previous => previous.map(entry => !entry.info && !entry.error
      ? { ...entry, error: 'Reading this video was canceled. Add the file again to retry.' } : entry));
  }

  function select(id: string) {
    if (id === selectedId) return;
    setSelection(undefined);
    setTime(0);
    setPreviewFailure(undefined);
    setPreviewProgress(undefined);
    setEditError('');
    clearOutput();
    setSelectedId(id);
  }

  const edit = useCallback(async (entry: ReadyEntry, next: EditStack) => {
    if (next === entry.stack || locked || editing.current) return;
    editing.current = true;
    setApplyingEdit(true);
    setEditError('');
    try {
      const state = await replayVideo(sourceOf(next, entry.info));
      setEntries(previous => previous.map(item => item.id === entry.id ? { ...item, stack: next, state } : item));
      setPreviewFailure(undefined);
      clearOutput();
      if (videoDuration(state) !== videoDuration(entry.state)) {
        setSelection(undefined);
        setTime(0);
      }
    } catch (error) {
      setEditError(videoError(error, 'This edit could not be applied. Try a different selection.'));
    } finally {
      editing.current = false;
      setApplyingEdit(false);
    }
  }, [clearOutput, locked]);

  useEffect(() => {
    function history(event: KeyboardEvent) {
      if ((!event.ctrlKey && !event.metaKey) || event.key.toLowerCase() !== 'z' || actionsLocked || !selected || !isReady(selected) ||
        (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable]'))) return;
      event.preventDefault();
      void edit(selected, event.shiftKey ? redo(selected.stack) : undo(selected.stack));
    }
    window.addEventListener('keydown', history);
    return () => window.removeEventListener('keydown', history);
  }, [actionsLocked, edit, selected]);

  useEffect(() => { if (downloadUrl) save.current?.click(); }, [downloadUrl]);

  useLayoutEffect(() => {
    const next = focusNext.current;
    if (!next) return;
    focusNext.current = null;
    const tile = filesList.current?.querySelector<HTMLButtonElement>(`[data-file-id="${next.id}"] .select-file`);
    (tile ?? emptyPicker.current)?.focus();
  }, [entries]);

  function remove(id: string) {
    const from = entries.findIndex(entry => entry.id === id);
    const remaining = entries.filter(entry => entry.id !== id);
    const next = remaining[Math.min(from, remaining.length - 1)];
    focusNext.current = { id: next?.id };
    if (selectedId === id) {
      select(next?.id ?? '');
      rendered.current = null;
      originalCache.current = null;
      setPreview(undefined);
    }
    setEntries(remaining);
    clearOutput();
    setAnnouncement(`Removed ${entries[from].baseName}.`);
  }

  function move(id: string, index: number) {
    const from = entries.findIndex(entry => entry.id === id);
    if (from < 0 || index < 0 || index >= entries.length || from === index) return;
    const reordered = [...entries];
    const [entry] = reordered.splice(from, 1);
    reordered.splice(index, 0, entry);
    setEntries(reordered);
    clearOutput();
    setAnnouncement(`Moved ${entry.baseName} to position ${index + 1} of ${entries.length}.`);
  }

  function copy(entry: Entry) {
    const extension = originalExtension(entry.stack.original.name);
    const names = new Set(entries.map(item => (item.baseName + originalExtension(item.stack.original.name)).toLowerCase()));
    const prefix = `${entry.baseName} copy`;
    let baseName = prefix;
    for (let index = 2; names.has((baseName + extension).toLowerCase()); index++) baseName = `${prefix} ${index}`;
    const duplicate = { ...entry, id: crypto.randomUUID(), baseName, stack: { ...entry.stack } };
    const index = entries.indexOf(entry);
    setEntries([...entries.slice(0, index + 1), duplicate, ...entries.slice(index + 1)]);
    clearOutput();
    setAnnouncement(`Added ${baseName}${extension}.`);
  }

  async function startExport(items: ReadyEntry[], zip = false, videoOnly = true) {
    if (!items.length || actionsLocked || editing.current) return;
    const requests: VideoExportRequest[] = items.map(entry => ({ ...sourceOf(entry.stack, entry.info), baseName: entry.baseName,
      settings: videoSettings(entry.state, entry.overrides), videoOnly }));
    clearOutput();
    setExportProgress({ message: 'Preparing export', step: 1, totalSteps: zip ? 3 : 2 });
    try {
      const result = await exportWorker.run((remote, report) => zip ? remote.exportZip(requests, report) : remote.exportVideo(requests[0], report),
        setExportProgress);
      setDownload(result);
      setStatus(zip ? 'ZIP ready to save.' : 'Export ready to save.');
      if (result.failures?.length) setExportError(result.failures.join(' · '));
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') setStatus('Export canceled.');
      else setExportError(videoError(error, 'Could not export this video. Try MP4 or a lower resolution.'));
    } finally {
      setExportProgress(undefined);
    }
  }

  function changeSettings(changes: Partial<VideoExportSettings>) {
    clearOutput();
    setEntries(previous => previous.map(entry => entry.id === selectedId ? { ...entry, overrides: { ...entry.overrides, ...changes } } : entry));
  }

  const canEdit = Boolean(selected && isReady(selected) && !actionsLocked);
  const progress = exportProgress ?? intakeProgress ?? (previewPending ? previewProgress : undefined);
  const job = state?.job;
  const fastTrim = source?.commands.some(command => command.toolId === 'trim') && state && settings && canCopyVideo(state, settings);

  return <WorkspaceShell title="Video" description="Trim, compress, and convert videos" icon={Video} locked={locked}
    onFiles={files => void addFiles(files)}
    picker={<input ref={picker} aria-label="Video files" type="file" accept={inputFormats} multiple hidden
      onChange={event => { void addFiles(Array.from(event.currentTarget.files ?? [])); event.currentTarget.value = ''; }} />}>
    <WorkspaceCard title="Preview" area="preview">
      {!selected && <div className="preview-stage">
        <button ref={emptyPicker} type="button" className="empty-state empty-picker" onClick={() => picker.current?.click()}>
          <span className="empty-icon"><FileUp size={30} aria-hidden /></span>
          <strong>Drop videos here</strong><span><b>Choose files</b> or paste from the clipboard</span>
          <small>MP4, MOV, WebM, MKV</small>
        </button>
      </div>}
      {selected?.error && <p className="section-note">Preview unavailable.</p>}
      {selected && !info && !selected.error && <p className="section-note">Reading video…</p>}
      {source && info && selected && <VideoPreview key={selectedId} file={source.file} info={info} original={current?.original}
        edited={current?.edited} changed={source.commands.length > 0} revision={selected.stack} duration={duration} time={time} onTime={setTime}
        selection={range} onSelection={setSelection} findFrame={findFrame} disabled={locked}
        history={<div className="history-buttons" role="group" aria-label="Edit history">
          <Button type="button" variant="outline" size="icon-sm" title="Undo video edit" aria-label="Undo video edit"
            aria-keyshortcuts="Control+Z Meta+Z" disabled={!canEdit || !selected.stack.cursor}
            onClick={() => { if (isReady(selected)) void edit(selected, undo(selected.stack)); }}><Undo2 aria-hidden /></Button>
          <Button type="button" variant="outline" size="icon-sm" title="Redo video edit" aria-label="Redo video edit"
            aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z" disabled={!canEdit || selected.stack.cursor === selected.stack.commands.length}
            onClick={() => { if (isReady(selected)) void edit(selected, redo(selected.stack)); }}><Redo2 aria-hidden /></Button>
        </div>} />}
      {previewFailure && <div className="option-fields">
        <Notice variant={previewFailure.canceled ? 'info' : 'error'}>{previewFailure.message}</Notice>
        <div><Button variant="outline" onClick={() => { setPreviewFailure(undefined); setRetry(count => count + 1); }}>Retry preview</Button></div>
      </div>}
      {info && current && isMobileDevice() && <p className="section-note">Compact preview on this device.</p>}
    </WorkspaceCard>
    <FilesStrip layout="grid" tiles={entries.map(entry => {
      const extension = originalExtension(entry.stack.original.name);
      return {
        id: entry.id, name: entry.baseName + extension, baseName: entry.baseName, extension, fallbackIcon: Video,
        thumbnail: entry.thumbnail ?? entry.info?.thumbnail, accent: 'green' as const, menuOnly: true,
        selected: entry.id === selectedId, processing: !entry.info && !entry.error, disabled: locked, error: entry.error,
        ready: isReady(entry) && !actionsLocked,
        status: entry.error ? 'Unable to open' : entry.info
          ? `${entry.info.container} · ${formatTime(entry.info.duration, 1)} · ${formatAudioSize(entry.info.size)}` : 'Reading video',
        onSelect: () => select(entry.id), onDownload: () => { if (isReady(entry)) void startExport([entry], false, !entry.state.job); },
        onRemove: () => remove(entry.id), copyLabel: 'Copy file', onCopy: isReady(entry) ? () => copy(entry) : undefined,
        onRename: baseName => {
          clearOutput();
          setEntries(previous => previous.map(item => item.id === entry.id ? { ...item, baseName } : item));
        },
      };
    })} locked={locked} onAdd={() => picker.current?.click()} addLabel="Add more videos" addText="Add file"
      empty="Added videos will appear here." onMove={move} announcement={announcement} listRef={filesList} />
    <aside className="workspace-sidebar">
      <WorkspaceTools registry={videoTools} disabled={!canEdit} onBusyChange={setPreparingEdit} emptyMessage="Add a video to start"
        feedback={editError && <Notice variant="error" onDismiss={() => setEditError('')}>{editError}</Notice>}
        session={selected && isReady(selected) && source ? {
          context: {
            state: selected.state, source, selection: range, time: Math.min(time, duration), sources,
            async snapTrim(options, signal, onProgress) {
              if (signal.aborted) throw signal.reason;
              const abort = () => trimWorker.stop();
              signal.addEventListener('abort', abort, { once: true });
              try { return await trimWorker.run((remote, report) => remote.snapTrim(source, options, report), onProgress); }
              finally { signal.removeEventListener('abort', abort); }
            },
          },
          initialOptions, revision: selected.stack, onApply: command => void edit(selected, recordEdit(selected.stack, command)),
        } : undefined} />
      <WorkspaceCard title="Export" area="export">
        <div className="option-fields">
          {info && state && settings ? <VideoExportSettingsFields info={info} state={state} settings={settings} disabled={locked}
            onChange={changeSettings} /> : <p className="section-note">Add a video to export it.</p>}
          {fastTrim && <Notice announce={false}>Fast trim may move cuts to nearby keyframes.</Notice>}
          <div className="export-buttons">
            <Button disabled={!canEdit} onClick={() => { if (selected && isReady(selected)) void startExport([selected]); }}>
              <ArrowDownToLine aria-hidden /> Export video
            </Button>
            {ready.length > 1 && <Button variant="outline" disabled={actionsLocked} onClick={() => void startExport(ready, true)}>
              <Archive aria-hidden /> Export ZIP
            </Button>}
          </div>
          {job && <Button variant="outline" disabled={!canEdit}
            onClick={() => { if (selected && isReady(selected)) void startExport([selected], false, false); }}>
            <ArrowDownToLine aria-hidden /> {alternateAction(job)}
          </Button>}
          {progress && <JobProgress update={{ ...progress, fraction: progress.fraction === undefined ? undefined :
            (progress.step - 1 + progress.fraction) / progress.totalSteps }}
            label={exporting ? 'Export progress' : inspecting ? 'File progress' : 'Preview progress'}
            file={progress.index && progress.count ? { index: progress.index, total: progress.count } : undefined} />}
          {exporting && <Button variant="outline" onClick={() => exportWorker.stop()}>Cancel export</Button>}
          {inspecting && <Button variant="outline" onClick={cancelIntake}>Cancel reading</Button>}
          {!locked && previewPending && previewProgress && <Button variant="outline" onClick={() => cancelPreview.current?.()}>Cancel preview</Button>}
          {status && <p className="section-note" role="status" data-video-export-elapsed-ms={download?.metrics?.elapsedMs}
            data-video-export-peak-raw-bytes={download?.metrics?.peakRawBytes} data-video-export-mode={download?.metrics?.mode}>{status}</p>}
          {exportError && <Notice variant="error" onDismiss={() => setExportError('')}>{exportError}</Notice>}
          {download?.notice && <Notice variant="warning">{download.notice}</Notice>}
          {download && downloadUrl && <Button asChild variant="secondary">
            <a ref={save} href={downloadUrl} download={download.name}>Save to device</a>
          </Button>}
        </div>
      </WorkspaceCard>
    </aside>
  </WorkspaceShell>;
}

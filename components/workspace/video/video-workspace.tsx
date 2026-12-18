'use client';

import { trackExport } from '@/lib/analytics/client';

import { useFileVisibility } from '../use-file-visibility';
import { useIntakeFiles } from '../../file-intake';
import { useOpenFiles } from '../../../lib/pwa/open-files';
import type { LaunchProps } from '../../../lib/launch/workspace-launch';

import { Archive, ArrowDownToLine, FileUp, RectangleHorizontal, Redo2, Undo2, Video } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { formatTime } from '../../../lib/audio/settings';
import { isMobileDevice } from '../../../lib/core/device';
import { activeCommands, createEditStack, hasUnexportedEdits, recordEdit, redo, undo, type EditStack } from '../../../lib/core/edit-stack';
import type { EditCommand } from '../../../lib/core/contracts';
import { originalBaseName } from '../../../lib/core/file-name';
import { engineFailure, isMemoryError } from '../../../lib/core/processing-error';
import { videoTools } from '../../../lib/tools/video';
import { videoOptionTips } from '../../../lib/tools/video/option-tips';
import type { Orientation } from '../../../lib/tools/image/geometry';
import { canCopyVideo, createVideoState, defaultVideoSettings, replayVideo, videoDimensions, videoDuration, videoEstimate, videoPreviewUsesOriginal, videoSettings, type VideoRange, type VideoState } from '../../../lib/video/model';
import type { VideoExportRequest, VideoExportSettings, VideoInfo, VideoJob, VideoPreview as PreviewData, VideoProgress, VideoResult, VideoSource } from '../../../lib/video/types';
import { VideoWorkerClient } from '../../../lib/workers/video/client';
import { Button } from '../../ui/button';
import { Toggle } from '../../ui/toggle';
import { JobProgress } from '../../ui/job-progress';
import { Notice } from '../../ui/notice';
import { ControlHint, EnabledOptions } from '../../ui/control-hint';
import { FilesStrip } from '../files-strip';
import { ExportDownload, ExportSummary } from '../export-feedback';
import { insertMergedFile, useMergeHistory, type MergeOrigin } from '../merge-history';
import { ToolPanel } from '../tool-panel';
import { convertTarget, updateExport } from '../../../lib/tools/convert';
import { useToolSelection } from '../use-tool-selection';
import { WorkspaceCard } from '../workspace-cards';
import { WorkspaceShell } from '../workspace-shell';
import { InlineWorkspaceProgress, workerProgress, WorkspacePreviewProgress } from '../workspace-progress';
import { useWorkspaceSidebars, WorkspaceOptionsSidebar, WorkspaceToolSidebar } from '../workspace-sidebars';
import { nativeFilmstrip } from './native-filmstrip';
import { VideoExportSettingsFields, videoTargets, audioJob, type AudioJob } from './video-export-settings';
import { CombinePreview } from './combine-preview';
import { buildCombineGraph, combineDefaults } from '../../../lib/video/combine';
import { VideoPreview } from './video-preview';
import './video-workspace.css';

const inputFormats = 'video/*,.mp4,.m4v,.mov,.webm,.mkv,image/gif,.gif';
const toolGroups = [
  { label: 'Edit', ids: ['convert', 'trim', 'crop', 'speed', 'merge', 'combine'] },
  { label: 'Audio', ids: ['audio'] },
  { label: 'Optimize', ids: ['resize'] },
  { label: 'Export as', ids: ['animation', 'frames'] },
];

interface Entry {
  id: string;
  baseName: string;
  stack: EditStack;
  overrides: Partial<VideoExportSettings>;
  audioJob?: AudioJob;
  info?: VideoInfo;
  state?: VideoState;
  thumbnail?: Blob | null;
  editedThumbnail?: { stack: EditStack; blob?: Blob };
  merge?: MergeOrigin;
  exported?: EditStack;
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

function entryExtension(entry: Entry) {
  if (entry.merge && entry.info) return `.${entry.info.format}`;
  const name = entry.stack.original.name;
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot) : '';
}

function fileSummary({ info, state, overrides, audioJob }: ReadyEntry) {
  const settings = videoSettings(state, overrides);
  const format = settings.format === 'original' ? info.format : settings.format === 'av1' ? 'webm' : settings.format;
  return {
    format: audioJob ? audioJob.format.toUpperCase() : format === 'mp4' ? 'MP4' : 'WebM', ...videoDimensions(state, settings),
    duration: videoDuration(state), bytes: videoEstimate({ ...state, job: audioJob }, settings),
  };
}

function videoError(error: unknown, fallback: string) {
  const loading = engineFailure(error, 'Video');
  if (loading) return loading.message;
  if (isMemoryError(error)) return 'This device ran out of memory. Close other tabs, then retry with a shorter video or use a desktop.';
  return error instanceof Error && error.message ? error.message : fallback;
}

export function VideoWorkspace({ embedded, tool, format: initialFormat, animation }: LaunchProps<'video'> = {}) {
  const picker = useRef<HTMLInputElement>(null);
  const emptyPicker = useRef<HTMLButtonElement>(null);
  const filesList = useRef<HTMLUListElement>(null);
  const focusNext = useRef<{ id?: string }>(null);
  const intakeId = useRef<symbol>(null);
  const cancelPreview = useRef<() => void>(null);
  const editing = useRef(false);
  const applyToken = useRef<EditStack>(null);
  const [intakeWorker] = useState(() => new VideoWorkerClient());
  const [previewWorker] = useState(() => new VideoWorkerClient());
  const [exportWorker] = useState(() => new VideoWorkerClient());
  const [replacementWorker] = useState(() => new VideoWorkerClient());
  const [trimWorker] = useState(() => new VideoWorkerClient());
  const [frameWorker] = useState(() => new VideoWorkerClient());
  const [thumbnailWorker] = useState(() => new VideoWorkerClient());
  const [entries, setEntries] = useState<Entry[]>([]);
  useOpenFiles(entries.length > 0);
  const [preparingEdit, setPreparingEdit] = useState(false);
  const [applyingEdit, setApplyingEdit] = useState(false);
  const [toolEdit, setToolEdit] = useState<{ entry: ReadyEntry; next: EditStack; selection?: VideoRange; time: number; merge?: boolean }>();
  const [requestedId, setSelectedId] = useState('');
  const [intakeProgress, setIntakeProgress] = useState<Progress>();
  const [previewProgress, setPreviewProgress] = useState<Progress>();
  const [exportProgress, setExportProgress] = useState<Progress>();
  const [fileExport, setFileExport] = useState<string>();
  const [downloadTool, setDownloadTool] = useState<VideoJob['kind']>();
  const [preview, setPreview] = useState<Preview>();
  const rendered = useRef<Preview>(null);
  const originalCache = useRef<{ file: File; preview: PreviewData }>(null);
  const [retry, setRetry] = useState(0);
  const [previewFailure, setPreviewFailure] = useState<{ message: string; canceled?: boolean }>();
  const [editError, setEditError] = useState('');
  const [exportError, setExportError] = useState('');
  const [retryExport, setRetryExport] = useState<() => void>();
  const [status, setStatus] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const [selection, setSelection] = useState<VideoRange>();
  const [time, setTime] = useState(0);
  const [download, setDownload] = useState<VideoResult & { file?: string }>();
  const mergeHistory = useMergeHistory<ReadyEntry>(addMerged);
  const [requestedTool, setActiveTool, , to] = useToolSelection(videoTools, tool);
  const format = convertTarget(to, videoTargets) ?? initialFormat;
  const [theater, setTheater] = useState(false);
  const [cropTarget, setCropTarget] = useState<HTMLDivElement | null>(null);
  const [cropOrientation, setCropOrientation] = useState<Orientation>(1);
  const sidebars = useWorkspaceSidebars('video', theater);

  const visibility = useFileVisibility(entries);
  const { visible } = visibility;
  const selectedId = visibility.hidden.has(requestedId) ? visible[0]?.id ?? '' : requestedId;
  const selected = visible.find(entry => entry.id === selectedId);
  const stack = selected?.stack;
  const info = selected?.info;
  const state = selected?.state;
  const source = useMemo(() => stack && info ? sourceOf(stack, info) : undefined, [info, stack]);
  const ready = useMemo(() => visible.filter(isReady), [visible]);
  const hasGif = ready.some(entry => entry.info.codec === 'gif');
  const allowedTools = info?.codec === 'gif' ? ['convert', 'trim', 'speed'] :
    hasGif ? videoTools.list().map(tool => tool.id).filter(id => id !== 'merge' && id !== 'combine') : undefined;
  const activeTool = allowedTools && !allowedTools.includes(requestedTool) ? 'convert' : requestedTool;
  const sources = useMemo(() => ready.map(entry => sourceOf(entry.stack, entry.info)), [ready]);
  const [options, setOptions] = useState(combineDefaults);
  const combining = activeTool === 'combine';
  const plan = useMemo(() => combining ? buildCombineGraph(ready, options) : undefined, [combining, ready, options]);
  const comparison = useMemo(() => sources.slice(0, 4).map((source, i) => ({ ...source, id: ready[i].id })), [sources, ready]);
  const initialOptions = useMemo(() => Object.fromEntries(source?.commands
    .filter(command => videoTools.get(command.toolId).rememberOptions)
    .map(command => [command.toolId, command.options]) ?? []), [source]);
  const current = preview?.source === source ? preview : undefined;
  const cropPreviewReady = Boolean(current && (current.edited.playback ||
    state?.segments.every(segment => segment.file === source?.file && !segment.transforms.length)));
  const inspecting = Boolean(intakeProgress);
  const exporting = Boolean(exportProgress);
  const locked = inspecting || exporting;
  const previewPending = Boolean(source && !current && !locked && !previewFailure);
  const filesLocked = locked || preparingEdit || applyingEdit || Boolean(toolEdit);
  const actionsLocked = filesLocked ||
    Boolean(previewPending && originalCache.current?.file !== source?.file);
  const duration = info && state ? videoDuration(state) : 0;
  const selectionDuration = Math.min(duration, current?.edited.duration ?? duration);
  const range: VideoRange = selection ? [Math.min(selection[0], selectionDuration), Math.min(selection[1], selectionDuration)] : [0, selectionDuration];
  const settings = state && videoSettings(state, selected?.overrides);

  const clearOutput = useCallback(() => {
    setDownloadTool(undefined);
    setDownload(undefined);
    setExportError('');
    setRetryExport(undefined);
    setStatus('');
  }, []);

  useEffect(() => () => {
    intakeId.current = null;
    intakeWorker.stop();
    previewWorker.stop();
    exportWorker.stop();
    replacementWorker.stop();
    trimWorker.stop();
    frameWorker.stop();
    thumbnailWorker.stop();
  }, [exportWorker, frameWorker, intakeWorker, previewWorker, replacementWorker, thumbnailWorker, trimWorker]);

  const audioDuration = useCallback(async (file: File, signal: AbortSignal) => {
    signal.throwIfAborted();
    const stop = () => replacementWorker.stop();
    signal.addEventListener('abort', stop, { once: true });
    try { return await replacementWorker.run(remote => remote.audioDuration(file), () => {}); }
    finally { signal.removeEventListener('abort', stop); }
  }, [replacementWorker]);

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
      const gifPlayback = request.info.codec === 'gif' && data.playback;
      if (!active || (request.info.decodable && !gifPlayback) || data.filmstrip.length || (!data.playback && request.commands.length)) return data;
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
        // The timeline filmstrip is letterboxed to 16:9. Use the thumbnail worker
        // for the actual edited aspect ratio when the track can be decoded there.
        const editedThumbnail = (!source.info.decodable || source.info.codec === 'gif') && edited !== original && edited.playback ? edited.filmstrip[0] : undefined;
        if (thumbnail || editedThumbnail) setEntries(previous => previous.map(entry =>
          entry.id === selectedId && entry.stack === stack ? {
            ...entry, thumbnail: entry.thumbnail ?? thumbnail,
            editedThumbnail: editedThumbnail ? { stack, blob: editedThumbnail } : entry.editedThumbnail,
          } : entry));
      } catch (error) {
        if (!active) return;
        if (error instanceof Error && error.name === 'AbortError') setPreviewFailure({ message: 'Preview canceled.', canceled: true });
        else setPreviewFailure({ message: videoError(error, 'Could not prepare the preview. Try a shorter video.') });
      } finally {
        running = false;
        if (active) {
          setPreviewProgress(undefined);
          setToolEdit(previous => previous?.next === stack ? undefined : previous);
        }
      }
    })();
    return () => {
      active = false;
      if (running) cancelPreview.current?.();
      cancelPreview.current = null;
    };
  }, [locked, previewFailure, previewWorker, retry, selectedId, source, stack, state]);

  const editedThumbnailEntry = locked || previewPending ? undefined : ready.find(entry =>
    entry.info.codec !== 'gif' && entry.info.decodable && !videoPreviewUsesOriginal(entry.state, entry.info) && entry.editedThumbnail?.stack !== entry.stack);
  useEffect(() => {
    if (!editedThumbnailEntry) return;
    const { id, stack, info } = editedThumbnailEntry;
    let active = true;
    let running = false;
    const timer = window.setTimeout(() => {
      running = true;
      void thumbnailWorker.run(remote => remote.thumbnail(sourceOf(stack, info)), () => {})
        .then(finish, () => finish(undefined));
    }, 150);
    function finish(blob: Blob | undefined) {
      running = false;
      if (!active) return;
      thumbnailWorker.stop();
      setEntries(previous => previous.map(entry => entry.id === id && entry.stack === stack
        ? { ...entry, editedThumbnail: { stack, blob } } : entry));
    }
    return () => {
      active = false;
      window.clearTimeout(timer);
      if (running) thumbnailWorker.stop();
    };
  }, [editedThumbnailEntry, thumbnailWorker]);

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

  const inspectFiles = useCallback(async (items: Entry[]) => {
    if (!items.length || filesLocked || editing.current || intakeId.current) return;
    const id = Symbol();
    intakeId.current = id;
    const active = () => intakeId.current === id;
    setEntries(previous => previous.map(entry => items.some(item => item.id === entry.id) ? { ...entry, error: undefined } : entry));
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
          setEntries(previous => previous.map(entry => entry.id === item.id ? {
            ...entry, info: original, state: next,
            ...(original.codec === 'gif' && !entry.overrides.format ? { audioJob: undefined, overrides: { format: 'mp4' as const } } : {}),
          } : entry));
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
  }, [clearOutput, filesLocked, intakeWorker]);

  const addFiles = useCallback((files: File[]) => {
    if (!files.length || filesLocked || editing.current || intakeId.current) return;
    const items: Entry[] = files.map(file => ({ id: crypto.randomUUID(), baseName: originalBaseName(file.name, 'video'),
      stack: createEditStack(file), audioJob: audioJob(format),
      overrides: format === 'webm' || format === 'mp4' ? { format } : {} }));
    setEntries(previous => [...previous, ...items]);
    void inspectFiles(items);
  }, [filesLocked, format, inspectFiles]);
  useIntakeFiles('video', filesLocked, addFiles);

  useEffect(() => {
    function paste(event: ClipboardEvent) {
      const files = Array.from(event.clipboardData?.files ?? []);
      if (!files.length || filesLocked) return;
      event.preventDefault();
      void addFiles(files);
    }
    window.addEventListener('paste', paste);
    return () => window.removeEventListener('paste', paste);
  }, [addFiles, filesLocked]);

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

  function addMerged(entry: ReadyEntry, sources: readonly string[]) {
    setEntries(previous => insertMergedFile(previous, entry, sources));
    select(entry.id);
    setAnnouncement(`Created ${entry.baseName}${entryExtension(entry)}.`);
  }

  async function edit(entry: ReadyEntry, next: EditStack, fromTool = false, merged?: ReadyEntry) {
    if (next === entry.stack || locked || editing.current) return;
    editing.current = true;
    setApplyingEdit(true);
    if (fromTool) {
      applyToken.current = next;
      setToolEdit({ entry, next, selection, time, merge: Boolean(merged) });
    }
    setEditError('');
    try {
      const state = await replayVideo(sourceOf(next, merged?.info ?? entry.info));
      if (fromTool && applyToken.current !== next) return;
      if (merged) addMerged({ ...merged, state }, merged.merge!.sources);
      else {
        setEntries(previous => previous.map(item => item.id === entry.id ? { ...item, stack: next, state } : item));
        setPreviewFailure(undefined);
        clearOutput();
      }
      if (videoDuration(state) !== videoDuration(entry.state)) {
        setSelection(undefined);
        setTime(0);
      }
    } catch (error) {
      if (!fromTool || applyToken.current === next) {
        setToolEdit(undefined);
        setEditError(videoError(error, 'This edit could not be applied. Try a different selection.'));
      }
    } finally {
      editing.current = false;
      setApplyingEdit(false);
    }
  }

  function apply(entry: ReadyEntry, command: EditCommand) {
    mergeHistory.clear();
    if (command.toolId !== 'merge') {
      void edit(entry, recordEdit(entry.stack, command), true);
      return;
    }
    const first = ready[0];
    const stack = recordEdit(createEditStack(first.stack.original), command);
    const merged: ReadyEntry = {
      id: crypto.randomUUID(), baseName: `Merged video (${ready.length} clips)`, stack,
      info: first.info, state: first.state, overrides: {},
      merge: { sources: ready.map(item => item.id), selected: entry.id },
    };
    void edit(entry, stack, true, merged);
  }

  function changeHistory(entry: ReadyEntry, direction: 'undo' | 'redo') {
    if (direction === 'redo' && mergeHistory.removed?.origin.selected === entry.id) {
      mergeHistory.redoMerge();
      return;
    }
    if (direction === 'undo' && entry.merge && entry.stack.cursor === 1) {
      const origin = entries.some(item => item.id === entry.merge?.selected) ? entry.merge
        : { ...entry.merge, selected: entries.find(item => item.id !== entry.id)?.id ?? '' };
      mergeHistory.rememberRemoved(entry, origin);
      setEntries(previous => previous.filter(item => item.id !== entry.id));
      select(origin.selected);
      return;
    }
    void edit(entry, direction === 'undo' ? undo(entry.stack) : redo(entry.stack));
  }

  useEffect(() => {
    function history(event: KeyboardEvent) {
      if ((!event.ctrlKey && !event.metaKey) || event.key.toLowerCase() !== 'z' || actionsLocked || !selected || !isReady(selected) ||
        (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable]'))) return;
      event.preventDefault();
      changeHistory(selected, event.shiftKey ? 'redo' : 'undo');
    }
    window.addEventListener('keydown', history);
    return () => window.removeEventListener('keydown', history);
  });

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
    const extension = entryExtension(entry);
    const names = new Set(entries.map(item => (item.baseName + entryExtension(item)).toLowerCase()));
    const prefix = `${entry.baseName} copy`;
    let baseName = prefix;
    for (let index = 2; names.has((baseName + extension).toLowerCase()); index++) baseName = `${prefix} ${index}`;
    const duplicate = { ...entry, id: crypto.randomUUID(), baseName, stack: { ...entry.stack } };
    const index = entries.indexOf(entry);
    setEntries([...entries.slice(0, index + 1), duplicate, ...entries.slice(index + 1)]);
    clearOutput();
    setAnnouncement(`Added ${baseName}${extension}.`);
  }

  async function startExport(items: ReadyEntry[], zip = false, fromFile = false, job?: VideoJob) {
    if (!items.length || actionsLocked || editing.current) return;
    const requests: VideoExportRequest[] = items.map(entry => ({ ...sourceOf(entry.stack, entry.info), baseName: entry.baseName,
      settings: videoSettings(entry.state, entry.overrides), videoOnly: true, job: job ?? entry.audioJob }));
    const combined = combining && !fromFile && !zip && !job;
    if (combined) requests[0].combine = { sources: comparison, options };
    clearOutput();
    setDownloadTool(job?.kind);
    setFileExport(fromFile ? items[0].id : undefined);
    setExportProgress({ message: 'Preparing export', step: 1, totalSteps: zip ? 3 : 2 });
    try {
      const result = await exportWorker.run((remote, report) => zip ? remote.exportZip(requests, report) : remote.exportVideo(requests[0], report),
        setExportProgress);
      trackExport('video', activeTool, items[0].stack.original.name, result.name);
      setDownload({ ...result, file: fromFile ? items[0].id : undefined });
      if (!job && !combined) {
        const exported = new Set((result.exportedIndexes ?? [0]).map(index => items[index].id));
        setEntries(previous => previous.map(entry => exported.has(entry.id) ? { ...entry, exported: entry.stack } : entry));
      }
      if (result.failures?.length) setExportError(result.failures.join(' · '));
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') setStatus('Export canceled.');
      else {
        setExportError(videoError(error, 'Could not export this video. Try MP4 or a lower resolution.'));
        if (engineFailure(error, 'Video')) setRetryExport(() => () => void startExport(items, zip, fromFile, job));
      }
    } finally {
      setFileExport(undefined);
      setExportProgress(undefined);
    }
  }

  function changeSettings(changes: Partial<VideoExportSettings>, audioJob?: AudioJob) {
    clearOutput();
    setEntries(previous => updateExport(previous, visibility.hidden, selectedId, activeTool === 'convert',
      entry => entry.info?.codec === 'gif' && audioJob ? entry : ({ ...entry, audioJob, overrides: { ...entry.overrides, ...changes } })));
  }

  const canEdit = Boolean(selected && isReady(selected) && !actionsLocked);
  const previewWork = intakeProgress ?? (previewPending && !toolEdit ? previewProgress : undefined);
  const exportJob = exportProgress && {
    ...workerProgress(exportProgress), label: 'Export progress', cancelLabel: 'Cancel export', cancel: () => exportWorker.stop(),
  };
  const applyJob = toolEdit && {
    ...workerProgress(previewProgress ?? { message: 'Preparing video preview', step: 1, totalSteps: 2 }),
    label: 'Tool progress', cancelLabel: 'Cancel edit',
    cancel: () => {
      applyToken.current = null;
      setToolEdit(undefined);
      if (toolEdit.merge) {
        setEntries(previous => previous.filter(entry => entry.stack !== toolEdit.next));
        select(toolEdit.entry.id);
      } else setEntries(previous => previous.map(entry => entry.stack === toolEdit.next ?
        { ...entry, stack: toolEdit.entry.stack, state: toolEdit.entry.state } : entry));
      setSelection(toolEdit.selection);
      setTime(toolEdit.time);
      setStatus('Edit canceled.');
    },
  };
  const feedback = <>
    {status && <p className="section-note" role="status">{status}</p>}
    {exportError && <Notice variant="error" onDismiss={() => setExportError('')} onRetry={retryExport}>{exportError}</Notice>}
    {download?.notice && <Notice variant="warning">{download.notice}</Notice>}
    {download && !download.file && <div data-video-export-elapsed-ms={download.metrics?.elapsedMs}
      data-video-export-peak-raw-bytes={download.metrics?.peakRawBytes} data-video-export-mode={download.metrics?.mode}>
      <ExportDownload download={download} />
    </div>}
  </>;
  const summary = selected && isReady(selected) ? fileSummary(selected) : undefined;
  const audio = selected ? selected.audioJob : audioJob(format);
  const exportSettings = { info, state, settings: settings ?? { ...defaultVideoSettings,
    ...(format === 'mp4' || format === 'webm' ? { format } : {}) }, audio, disabled: locked, onChange: changeSettings };
  const convertPanel = <VideoExportSettingsFields {...exportSettings} inputs={ready.map(entry => entry.info.container)} />;
  const fastTrim = !audio && source?.commands.some(command => command.toolId === 'trim') && state && settings && canCopyVideo(state, settings);

  return <WorkspaceShell embedded={embedded} title={embedded ? 'Video' : 'Private video tools'} description="Trim, compress, and convert videos" icon={Video} locked={filesLocked}
    columns={{ category: 'video', ...sidebars.layout }}
    onFiles={files => void addFiles(files)}
    picker={<input ref={picker} aria-label="Video files" type="file" accept={inputFormats} multiple hidden
      onChange={event => { void addFiles(Array.from(event.currentTarget.files ?? [])); event.currentTarget.value = ''; }} />}>
    <WorkspaceToolSidebar title="Video tools" sidebars={sidebars} />
    <WorkspaceCard title="Preview" area="preview" actions={<ControlHint text={videoOptionTips.theater[1]}>
      <Toggle type="button" variant="outline" size="sm" pressed={theater} onPressedChange={setTheater}>
        <RectangleHorizontal aria-hidden /> Theater
      </Toggle>
    </ControlHint>}>
      {!info && <WorkspacePreviewProgress />}
      {!selected && <div className="preview-stage">
        <button ref={emptyPicker} type="button" className="empty-state empty-picker" onClick={() => picker.current?.click()}>
          <span className="empty-icon"><FileUp size={30} aria-hidden /></span>
          <strong>Drop videos here</strong><span><b>Choose files</b> or paste from the clipboard</span>
          <small>MP4, MOV, WebM, MKV, GIF</small>
        </button>
      </div>}
      {selected?.error && <p className="section-note">Preview unavailable.</p>}
      {selected && !info && !selected.error && <p className="section-note">Reading video…</p>}
      {plan ? <CombinePreview key={comparison.map(item => item.id + ':' + item.commands.length).join()} plan={plan} sources={comparison} disabled={locked} /> :
        source && info && selected && <VideoPreview key={selectedId} file={source.file} info={info} original={current?.original}
        edited={current?.edited} changed={source.commands.length > 0} revision={selected.stack} duration={duration} time={time} onTime={setTime}
        crop={activeTool === 'crop' && cropPreviewReady && state?.segments.length ? {
          size: state.segments[0], orientation: cropOrientation, target: setCropTarget,
        } : undefined}
        selection={range} onSelection={setSelection} findFrame={findFrame} disabled={locked}
        history={<div className="history-buttons" role="group" aria-label="Edit history">
          <Button type="button" variant="outline" size="icon-sm" title="Undo video edit" aria-label="Undo video edit"
            aria-keyshortcuts="Control+Z Meta+Z" disabled={!canEdit || !selected.stack.cursor}
            onClick={() => { if (isReady(selected)) changeHistory(selected, 'undo'); }}><Undo2 aria-hidden /></Button>
          <Button type="button" variant="outline" size="icon-sm" title="Redo video edit" aria-label="Redo video edit"
            aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z" disabled={!canEdit ||
              (selected.stack.cursor === selected.stack.commands.length && mergeHistory.removed?.origin.selected !== selectedId)}
            onClick={() => { if (isReady(selected)) changeHistory(selected, 'redo'); }}><Redo2 aria-hidden /></Button>
        </div>} />}
      {previewFailure && <div className="option-fields">
        <Notice variant={previewFailure.canceled ? 'info' : 'error'}>{previewFailure.message}</Notice>
        <div><Button variant="outline" onClick={() => { setPreviewFailure(undefined); setRetry(count => count + 1); }}>Retry preview</Button></div>
      </div>}
      {previewWork && <JobProgress {...workerProgress(previewWork)} label={inspecting ? 'File progress' : 'Preview progress'} />}
      {inspecting && <Button variant="outline" onClick={cancelIntake}>Cancel reading</Button>}
      {!locked && previewPending && previewProgress && !toolEdit &&
        <Button variant="outline" onClick={() => cancelPreview.current?.()}>Cancel preview</Button>}
      {info && current && isMobileDevice() && <p className="section-note">Compact preview on this device.</p>}
    </WorkspaceCard>
    <WorkspaceOptionsSidebar sidebars={sidebars} icon={videoTools.get(activeTool).icon}>
      <ToolPanel registry={videoTools} allowedTools={allowedTools} disabled={!canEdit} onBusyChange={setPreparingEdit} addFileHint="Add a video"
        emptyContext={{ convertPanel, state: { segments: [], fast: true }, selection: [0, 0], time: 0, sources: [] }}
        actionProgress={applyJob}
        navigation={{ container: sidebars.toolList, groups: toolGroups, label: 'Video tools', onActivate: sidebars.openOptions }}
        verticalLayout="(width >= 840px)" selectedTool={activeTool} onToolChange={id => {
          if (downloadTool || combining || id === 'combine') clearOutput();
          setActiveTool(id);
        }}
        defaults={animation ? { animation: { ...(videoTools.get('animation').defaultOptions as object), format: animation } } : undefined}
        session={selected && isReady(selected) && source ? {
          context: {
            convertPanel, combine: { clips: ready, options, change: next => { clearOutput(); setOptions(next); } },
            state: selected.state, selection: range, time: Math.min(time, duration), sources, audioDuration,
            cropTarget, cropPreviewReady, setCropOrientation, revision: selected.stack,
            download: job => void startExport([selected], false, false, job),
            downloading: downloadTool === activeTool && exporting,
            downloadFeedback: downloadTool === activeTool && <EnabledOptions>
              {exportJob ? <InlineWorkspaceProgress job={exportJob} /> : feedback}
            </EnabledOptions>,
            async snapTrim(options, signal, onProgress) {
              if (signal.aborted) throw signal.reason;
              const abort = () => trimWorker.stop();
              signal.addEventListener('abort', abort, { once: true });
              try { return await trimWorker.run((remote, report) => remote.snapTrim(source, options, report), onProgress); }
              finally { signal.removeEventListener('abort', abort); }
            },
          },
          initialOptions, revision: selected.stack, onApply: command => apply(selected, command),
        } : undefined} />
      {editError && <Notice variant="error" onDismiss={() => setEditError('')}>{editError}</Notice>}
    </WorkspaceOptionsSidebar>
    <div className="workspace-files-row">
      <FilesStrip visibility={combining ? { ...visibility, toggle: id => { clearOutput(); visibility.toggle(id); } } : visibility} layout="grid" tiles={entries.map(entry => {
        const extension = entryExtension(entry);
        const edited = isReady(entry) && !videoPreviewUsesOriginal(entry.state, entry.info);
        const summary = isReady(entry) ? fileSummary(entry) : undefined;
        return {
          id: entry.id, name: entry.baseName + extension, baseName: entry.baseName, extension, fallbackIcon: Video,
          thumbnail: edited && entry.editedThumbnail?.stack === entry.stack
            ? entry.editedThumbnail.blob : entry.thumbnail ?? entry.info?.thumbnail,
          accent: 'green' as const, menuOnly: true,
          selected: entry.id === selectedId, processing: !entry.info && !entry.error, disabled: filesLocked, error: entry.error,
          onRetry: entry.error ? () => void inspectFiles([entry]) : undefined,
          ready: isReady(entry) && !actionsLocked,
          details: entry.error ? 'Unable to open' : summary
            ? [summary.format, formatTime(summary.duration, 1), ...(entry.audioJob ? [] : [`${summary.width} × ${summary.height}`])] : 'Reading video',
          estimatedBytes: summary?.bytes, originalBytes: entry.merge ? undefined : entry.info?.size,
          edited: hasUnexportedEdits(entry.stack, entry.exported),
          exportProgress: fileExport === entry.id ? exportJob : undefined,
          exportDownload: download?.file === entry.id ? <ExportDownload download={download} /> : undefined,
          onSelect: () => select(entry.id), onDownload: () => {
            if (isReady(entry)) void startExport([entry], false, true);
          },
          onRemove: () => remove(entry.id), copyLabel: 'Copy file', onCopy: isReady(entry) ? () => copy(entry) : undefined,
          onRename: baseName => {
            clearOutput();
            setEntries(previous => previous.map(item => item.id === entry.id ? { ...item, baseName } : item));
          },
        };
      })} locked={filesLocked} onAdd={() => picker.current?.click()} addLabel="Add more videos" addText="Add file"
        empty="Added videos will appear here." onMove={move} announcement={announcement} listRef={filesList} />
      <WorkspaceCard title="Export" area="export">
        <div className="option-fields">
          {combining ? <>
            <p className="section-note">MP4 · H.264 · Up to 1080 px on the longest side and 60 fps</p>
            {plan && <p className="setting-row">Combined video <output>{plan.width} × {plan.height} · {formatTime(plan.duration, 1)}</output></p>}
            {exportJob && !fileExport ? <InlineWorkspaceProgress job={exportJob} /> :
              <div className="export-buttons"><Button disabled={!canEdit || !plan} onClick={() => void startExport(ready.slice(0, 4))}>
                <ArrowDownToLine aria-hidden /> Export video
              </Button></div>}
          </> : <>
          <VideoExportSettingsFields {...exportSettings} />
          <ExportSummary detail={summary && (audio ? summary.format + ' · ' + formatTime(summary.duration, 1) : `${summary.format} · ${summary.width} × ${summary.height} px`)}
            bytes={summary?.bytes} files={ready.map(entry => fileSummary(entry).bytes)} />
          {fastTrim && <Notice announce={false}>Fast trim may move cuts to nearby keyframes.</Notice>}
          {exportJob && !fileExport && !downloadTool ? <InlineWorkspaceProgress job={exportJob} /> :
          <div className="export-buttons">
            <Button disabled={!canEdit} disabledReason={!info ? 'Add a file to export' : undefined}
              onClick={() => { if (selected && isReady(selected)) void startExport([selected]); }}>
              <ArrowDownToLine aria-hidden /> {audio ? 'Export audio' : 'Export video'}
            </Button>
            <Button variant="outline" disabled={actionsLocked}
              disabledReason={!ready.length ? 'Add a file to export' : ready.length < 2 ? 'Add another video to export a ZIP.' : undefined}
              onClick={() => void startExport(ready, true)}>
              <Archive aria-hidden /> Export ZIP
            </Button>
          </div>
          }
          </>}
          {!downloadTool && feedback}
        </div>
      </WorkspaceCard>
    </div>
    {mergeHistory.toast(actionsLocked)}
  </WorkspaceShell>;
}

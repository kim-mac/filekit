'use client';

import { trackExport } from '@/lib/analytics/client';

import { useFileVisibility } from '../use-file-visibility';
import { useIntakeFiles } from '../../file-intake';
import { useOpenFiles } from '../../../lib/pwa/open-files';
import type { LaunchProps } from '../../../lib/launch/workspace-launch';

import { Archive, ArrowDownToLine, AudioLines, FileUp, Music, Redo2, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { audioError } from '../../../lib/audio/errors';
import { audioFormats, canCopyOggOpus, defaultAudioConvert, estimateAudioBytes, formatBitrate, formatChannels, formatRate, formatTime, outputFormat } from '../../../lib/audio/settings';
import type { AudioCardPreview, AudioConvert, AudioInfo, AudioMerge, AudioPreviewData, AudioSource } from '../../../lib/audio/types';
import type { EditCommand } from '../../../lib/core/contracts';
import { isMobileDevice } from '../../../lib/core/device';
import { isEngineLoadError } from '../../../lib/core/engine-loader.mjs';
import { activeCommands, createEditStack, hasUnexportedEdits, recordEdit, redo, undo, type EditStack } from '../../../lib/core/edit-stack';
import { originalBaseName } from '../../../lib/core/file-name';
import { audioTools } from '../../../lib/tools/audio';
import { AudioWorkerClient } from '../../../lib/workers/audio/client';
import type { AudioExport, AudioExportRequest, AudioProgress } from '../../../lib/workers/audio/protocol';
import { Button } from '../../ui/button';
import { JobProgress } from '../../ui/job-progress';
import { Notice } from '../../ui/notice';
import { FilesStrip } from '../files-strip';
import { ExportDownload, ExportSummary } from '../export-feedback';
import { insertMergedFile, useMergeHistory, type MergeOrigin } from '../merge-history';
import { WorkspaceCard, WorkspaceTools } from '../workspace-cards';
import { ConvertTargets } from '../convert-targets';
import { audioOptionTips } from '../../../lib/tools/audio/option-tips';
import { convertTarget, updateExport } from '../../../lib/tools/convert';
import { useToolSelection } from '../use-tool-selection';
import { WorkspaceShell } from '../workspace-shell';
import { InlineWorkspaceProgress, workerProgress, WorkspacePreviewProgress } from '../workspace-progress';
import { AudioExportSettings } from './audio-export-settings';
import { AudioPreview } from './audio-preview';
import { MiniWaveform } from './mini-waveform';
import './audio-workspace.css';

const inputFormats = 'audio/*,video/*,.mp3,.wav,.aac,.m4a,.ogg,.opus,.flac,.mp4,.mov,.webm,.mkv';

interface Entry {
  id: string;
  baseName: string;
  stack: EditStack;
  output?: AudioConvert;
  info?: AudioInfo;
  card?: AudioCardPreview;
  waveformStack?: EditStack;
  merge?: MergeOrigin;
  exported?: EditStack;
  error?: string;
}

interface Preview {
  id: string;
  stack: EditStack;
  output: AudioConvert;
  original: AudioPreviewData;
  edited: AudioPreviewData;
}

function needsWaveform(entry: Entry) {
  return entry.info && entry.waveformStack !== entry.stack;
}

function sourceOf({ stack }: Entry): AudioSource {
  return { file: stack.original, commands: activeCommands(stack) };
}

function originalExtension(name: string) {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot) : '';
}

function entryExtension(entry: Entry) {
  return entry.merge ? '.mp3' : originalExtension(entry.stack.original.name);
}

function samePreviewOutput(a: AudioConvert, b: AudioConvert) {
  return a.format === b.format && a.sampleRate === b.sampleRate && a.channels === b.channels;
}

function conversionOf(entry: Entry | undefined) {
  if (entry?.output) return entry.output;
  const command = entry && activeCommands(entry.stack).findLast(command => command.toolId === 'convert');
  if (command) return command.options as AudioConvert;
  if (entry?.info && !entry.info.originalFormat) return { ...defaultAudioConvert, format: 'wav' } satisfies AudioConvert;
  return defaultAudioConvert;
}

function fileSummary(entry: Entry) {
  const { info, card, stack, waveformStack } = entry;
  if (!info) return;
  const conversion = conversionOf(entry);
  const timeline = waveformStack === stack ? card : undefined;
  const duration = timeline?.duration ?? (stack.cursor ? undefined : info.duration);
  const format = outputFormat(conversion.format, info.originalFormat);
  if (canCopyOggOpus(conversion, info, Boolean(stack.cursor))) {
    return { format, duration, rate: info.sampleRate, bytes: info.size, copied: true };
  }
  const rate = formatRate(format, conversion.sampleRate || (timeline?.timelineRate ?? info.sampleRate));
  const channels = formatChannels(format, conversion.channels || (timeline?.timelineChannels ?? info.channels));
  const bitrate = formatBitrate(format, rate, conversion.bitrate, channels);
  return { format, duration, rate, bytes: duration === undefined ? undefined : estimateAudioBytes(format, duration, rate, channels, bitrate), copied: false };
}

export function AudioWorkspace({ embedded, tool, format: initialFormat, preserveMetadata = false }: LaunchProps<'audio'> = {}) {
  const [activeTool, setActiveTool, requested, to] = useToolSelection(audioTools, tool);
  const targets = Object.keys(audioFormats) as (keyof typeof audioFormats)[];
  const launchFormat = convertTarget(to, targets) ?? initialFormat;
  const picker = useRef<HTMLInputElement>(null);
  const emptyPicker = useRef<HTMLButtonElement>(null);
  const filesList = useRef<HTMLUListElement>(null);
  const fileFocus = useRef<{ id?: string }>(null);
  const [worker] = useState(() => new AudioWorkerClient());
  const [intakeWorker] = useState(() => new AudioWorkerClient());
  const [thumbnailWorker] = useState(() => new AudioWorkerClient());
  const intakeJob = useRef<symbol>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  useOpenFiles(entries.length > 0);
  const [requestedId, setSelectedId] = useState('');
  const [inspecting, setInspecting] = useState(false);
  const [intakeProgress, setIntakeProgress] = useState<Parameters<AudioProgress>[0]>();
  const [preview, setPreview] = useState<Preview>();
  const rendered = useRef<Preview>(null);
  const originalCache = useRef<Pick<Preview, 'id' | 'original'>>(null);
  const [previewProgress, setPreviewProgress] = useState<Parameters<AudioProgress>[0]>();
  const [previewError, setPreviewError] = useState('');
  const [pendingEdit, setPendingEdit] = useState<{ id: string; base: EditStack; next: EditStack; resetSelection: boolean; merged?: Entry }>();
  const [editError, setEditError] = useState('');
  const [retryCount, setRetryCount] = useState(0);
  const [selection, setSelection] = useState<readonly [number, number]>();
  const [exporting, setExporting] = useState<{ file?: string }>();
  const [exportProgress, setExportProgress] = useState<Parameters<AudioProgress>[0]>();
  const [download, setDownload] = useState<AudioExport & { file?: string }>();
  const [status, setStatus] = useState('');
  const [exportError, setExportError] = useState('');
  const [retryExport, setRetryExport] = useState<() => void>();
  const [announcement, setAnnouncement] = useState('');
  const mergeHistory = useMergeHistory<Entry>(addMerged);

  const visibility = useFileVisibility(entries);
  const { visible } = visibility;
  const selectedId = visibility.hidden.has(requestedId) ? visible[0]?.id ?? '' : requestedId;
  const selected = visible.find(entry => entry.id === selectedId);
  const stack = selected?.stack;
  const staged = pendingEdit?.id === selectedId && pendingEdit.base === stack ? pendingEdit : undefined;
  const targetStack = staged?.next ?? stack;
  const info = selected?.info;
  const ready = visible.filter(entry => entry.info);
  const launchOutput = useMemo(() => launchFormat
    ? { ...defaultAudioConvert, format: launchFormat, keepMetadata: preserveMetadata } : undefined, [launchFormat, preserveMetadata]);
  const conversion = selected ? conversionOf(selected) : launchOutput ?? defaultAudioConvert;
  const { sampleRate, channels } = conversion;
  const format = outputFormat(conversion.format, info?.originalFormat);
  // Playback uses the chosen rate and channels. Bitrate and tags only affect the exported bytes.
  const previewOutput = useMemo(() => ({ ...defaultAudioConvert, format, sampleRate, channels }), [format, sampleRate, channels]);
  const current = preview?.id === selectedId && preview.stack === targetStack && samePreviewOutput(preview.output, previewOutput);
  const activePreview = preview?.id === selectedId ? preview : undefined;
  const previewPending = Boolean(info && !current && !previewError);
  const locked = inspecting || Boolean(exporting);
  const filesLocked = locked || Boolean(staged);
  const toolsDisabled = locked || !current;
  const duration = activePreview?.edited.duration ?? info?.duration ?? 0;
  const range = selection ? [Math.min(selection[0], duration), Math.min(selection[1], duration)] as const : [0, duration] as const;
  const timelineRate = activePreview?.edited.timelineRate ?? info?.sampleRate ?? 48000;
  const timelineChannels = activePreview?.edited.timelineChannels ?? info?.channels ?? 2;

  useEffect(() => () => {
    intakeJob.current = null;
    worker.stop();
    intakeWorker.stop();
    thumbnailWorker.stop();
  }, [worker, intakeWorker, thumbnailWorker]);

  const thumbnailEntry = locked || previewPending ? undefined
    : selected && needsWaveform(selected) ? selected : entries.find(needsWaveform);
  const cardPreview = preview && preview.id === thumbnailEntry?.id && preview.stack === thumbnailEntry.stack
    ? preview.edited : undefined;
  useEffect(() => {
    if (!thumbnailEntry) {
      thumbnailWorker.stop();
      return;
    }
    const { id, stack } = thumbnailEntry;
    let active = true;
    let running = false;
    const timer = window.setTimeout(() => {
      if (cardPreview?.thumbnail) {
        finish({ peaks: cardPreview.thumbnail, duration: cardPreview.duration,
          timelineRate: cardPreview.timelineRate, timelineChannels: cardPreview.timelineChannels });
        return;
      }
      running = true;
      void thumbnailWorker.run((remote, report) => remote.thumbnail(sourceOf(thumbnailEntry), report), () => {}).then(
        finish,
        () => finish(undefined),
      );
    }, 150);
    function finish(card: AudioCardPreview | undefined) {
      running = false;
      if (active) setEntries(previous => previous.map(entry =>
        entry.id === id && entry.stack === stack ? { ...entry, card, waveformStack: stack } : entry));
    }
    return () => {
      active = false;
      window.clearTimeout(timer);
      if (running) thumbnailWorker.stop();
    };
  }, [cardPreview, thumbnailEntry, thumbnailWorker]);

  const clearOutput = useCallback(() => {
    setDownload(undefined);
    setStatus('');
    setExportError('');
    setRetryExport(undefined);
  }, []);

  useEffect(() => {
    if (!targetStack || !info || inspecting || exporting) return;
    const stackToRender = targetStack;
    if (rendered.current?.id === selectedId && rendered.current.stack === stackToRender &&
      samePreviewOutput(rendered.current.output, previewOutput)) return;
    let active = true;
    let running = true;
    setPreviewError('');
    const cached = originalCache.current?.id === selectedId ? originalCache.current.original : undefined;
    if (!cached) originalCache.current = null;
    const renderOutput = staged?.merged?.output ?? previewOutput;
    const needsEdited = stackToRender.cursor > 0 ||
      formatRate(format, sampleRate || info.sampleRate) !== formatRate(info.originalFormat ?? 'wav', info.sampleRate) ||
      formatChannels(format, channels || info.channels) !== formatChannels(info.originalFormat ?? 'wav', info.channels);
    const needsOriginal = !cached && needsEdited;
    const starting = { message: 'Preparing playback', step: 1, totalSteps: needsOriginal ? 4 : 2 };
    setPreviewProgress(starting);
    async function render() {
      const file = stackToRender.original;
      const mobile = isMobileDevice();
      const progress: AudioProgress = update => {
        if (active) setPreviewProgress({ ...update, totalSteps: needsOriginal ? 4 : 2 });
      };
      try {
        const original = cached ?? await worker.run((remote, report) => remote.preview({ file, commands: [] }, mobile, report), progress);
        if (!active) return;
        originalCache.current = { id: selectedId, original };
        const edited = needsEdited ? await worker.run((remote, report) =>
          remote.preview({ file, commands: activeCommands(stackToRender), output: renderOutput }, mobile, report),
        update => progress({ ...update, step: needsOriginal ? update.step + 2 : update.step })) : original;
        if (active) {
          const result = { id: staged?.merged?.id ?? selectedId, stack: stackToRender, output: renderOutput, original, edited };
          rendered.current = result;
          setPreview(result);
          if (staged) {
            const card = { peaks: edited.thumbnail ?? edited.peaks, duration: edited.duration,
              timelineRate: edited.timelineRate, timelineChannels: edited.timelineChannels };
            const merged = staged.merged;
            if (merged) {
              originalCache.current = { id: merged.id, original };
              addMerged({ ...merged, card, waveformStack: stackToRender }, merged.merge!.sources);
            } else setEntries(previous => previous.map(entry => entry.id === selectedId && entry.stack === staged.base
              ? { ...entry, stack: stackToRender, card, waveformStack: stackToRender } : entry));
            setPendingEdit(undefined);
            if (staged.resetSelection) setSelection(undefined);
          }
        }
      } catch (error) {
        if (!active) return;
        if (staged) {
          setPendingEdit(undefined);
          if (error instanceof Error && error.name === 'AbortError') setStatus('Edit canceled.');
          else setEditError(audioError(error, 'The edit could not be applied. Try different settings.'));
        } else setPreviewError(audioError(error, 'Playback preparation failed. Try again or undo the last edit.'));
      } finally {
        running = false;
        if (active) setPreviewProgress(undefined);
      }
    }
    void render();
    return () => {
      active = false;
      if (running) worker.stop();
    };
  }, [channels, exporting, format, info, inspecting, previewOutput, retryCount, sampleRate, selectedId, staged, targetStack, worker]);

  const inspectFiles = useCallback(async (items: readonly Entry[], add: boolean) => {
    if (!items.length || filesLocked || intakeJob.current) return;
    const job = Symbol();
    intakeJob.current = job;
    const active = () => intakeJob.current === job;
    if (add) {
      setEntries(previous => [...previous, ...items]);
    } else {
      intakeWorker.stop();
      setEntries(previous => previous.map(entry => entry.id === items[0].id ? { ...entry, error: undefined } : entry));
    }
    setSelectedId(items[0].id);
    setSelection(undefined);
    setPendingEdit(undefined);
    setEditError('');
    setPreview(undefined);
    rendered.current = null;
    setPreviewError('');
    setInspecting(true);
    clearOutput();
    let firstReady: string | undefined;
    try {
      for (const [index, item] of items.entries()) {
        if (!active()) return;
        try {
          setIntakeProgress({ message: 'Reading audio track', step: 1, totalSteps: 1, index: index + 1, count: items.length });
          const result = await intakeWorker.run((remote, report) => remote.inspect(item.stack.original, report),
            update => setIntakeProgress({ ...update, index: index + 1, count: items.length }));
          if (!active()) return;
          firstReady ??= item.id;
          setEntries(previous => previous.map(entry => entry.id === item.id ? { ...entry, info: result } : entry));
        } catch (error) {
          if (!active()) return;
          setEntries(previous => previous.map(entry => entry.id === item.id
            ? { ...entry, error: audioError(error, 'Could not read this audio track. Try a different file.') } : entry));
        }
      }
      if (firstReady) setSelectedId(firstReady);
    } finally {
      if (active()) {
        intakeJob.current = null;
        setInspecting(false);
        setIntakeProgress(undefined);
      }
    }
  }, [clearOutput, filesLocked, intakeWorker]);

  const addFiles = useCallback((files: File[]) => inspectFiles(files.map(file => ({
    id: crypto.randomUUID(), baseName: originalBaseName(file.name, 'audio'), stack: createEditStack(file),
    output: launchOutput,
  })), true), [launchOutput, inspectFiles]);
  useIntakeFiles('audio', filesLocked, addFiles);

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

  function addMerged(entry: Entry, sources: readonly string[]) {
    setEntries(previous => insertMergedFile(previous, entry, sources));
    setSelectedId(entry.id);
    setSelection(undefined);
    setPreviewError('');
    clearOutput();
    setAnnouncement(`Created ${entry.baseName}.mp3.`);
  }

  function changeHistory(entry: Entry, direction: 'undo' | 'redo') {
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
    edit(entry, direction === 'undo' ? undo(entry.stack) : redo(entry.stack));
  }

  function edit(entry: Entry, next: EditStack) {
    if (entry.stack === next) return;
    setPreviewError('');
    setEditError('');
    clearOutput();
    setEntries(previous => previous.map(item => item.id === entry.id ? { ...item, stack: next } : item));
  }
  useEffect(() => {
    function history(event: KeyboardEvent) {
      if ((!event.ctrlKey && !event.metaKey) || event.key.toLowerCase() !== 'z' || locked || staged || !selected ||
        (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable]'))) return;
      event.preventDefault();
      changeHistory(selected, event.shiftKey ? 'redo' : 'undo');
    }
    window.addEventListener('keydown', history);
    return () => window.removeEventListener('keydown', history);
  });

  useLayoutEffect(() => {
    const focus = fileFocus.current;
    if (!focus) return;
    fileFocus.current = null;
    const tile = filesList.current?.querySelector(`[data-file-id="${focus.id}"] .select-file`);
    (tile instanceof HTMLButtonElement ? tile : emptyPicker.current)?.focus();
  }, [entries]);

  async function startExport(items: Entry[], zip = false, fromFile = false) {
    if (!items.length || locked || previewPending) return;
    const requests: AudioExportRequest[] = items.map(entry => ({ ...sourceOf(entry), output: conversionOf(entry), baseName: entry.baseName }));
    setExporting({ file: fromFile ? items[0].id : undefined });
    clearOutput();
    setExportProgress({ message: 'Preparing export', step: 1, totalSteps: zip ? 3 : 2 });
    try {
      const result = await worker.run((remote, report) => zip ? remote.exportZip(requests, report) : remote.exportAudio(requests[0], report),
        setExportProgress);
      trackExport('audio', activeTool, items[0].stack.original.name, result.name);
      setDownload({ ...result, file: fromFile ? items[0].id : undefined });
      const exported = new Set((result.exportedIndexes ?? [0]).map(index => items[index].id));
      setEntries(previous => previous.map(entry => exported.has(entry.id) ? { ...entry, exported: entry.stack } : entry));
      if (result.failures?.length) setExportError(result.failures.join(' · '));
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') setStatus('Export canceled.');
      else {
        setExportError(audioError(error, 'Audio could not be exported. Try a different format.'));
        if (isEngineLoadError(error)) setRetryExport(() => () => void startExport(items, zip, fromFile));
      }
    } finally {
      setExporting(undefined);
      setExportProgress(undefined);
    }
  }

  function select(id: string) {
    if (selectedId === id) return;
    setSelection(undefined);
    setPendingEdit(undefined);
    setEditError('');
    setPreviewError('');
    clearOutput();
    setSelectedId(id);
  }

  function remove(id: string) {
    const index = entries.findIndex(entry => entry.id === id);
    const remaining = entries.filter(entry => entry.id !== id);
    const next = remaining[Math.min(index, remaining.length - 1)];
    fileFocus.current = { id: next?.id };
    if (selectedId === id) {
      select(next?.id ?? '');
      setPreview(undefined);
      rendered.current = null;
      originalCache.current = null;
    }
    setEntries(remaining);
    clearOutput();
    setAnnouncement(`Removed ${entries[index].baseName}.`);
  }

  function move(id: string, index: number) {
    if (index < 0 || index >= entries.length) return;
    const from = entries.findIndex(entry => entry.id === id);
    if (from < 0 || from === index) return;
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

  function apply(command: EditCommand) {
    if (!selected || toolsDisabled) return;
    setEditError('');
    clearOutput();
    mergeHistory.clear();
    if (command.toolId === 'merge') {
      const options = command.options as AudioMerge;
      const next = recordEdit(createEditStack(selected.stack.original), {
        ...command, options: { ...options, primaryCommands: activeCommands(selected.stack) },
      });
      const merged: Entry = {
        id: crypto.randomUUID(), baseName: `Merged audio (${ready.length} files)`, stack: next, info: selected.info,
        output: { ...defaultAudioConvert, format: 'mp3' },
        merge: { sources: ready.map(entry => entry.id), selected: selected.id },
      };
      setPendingEdit({ id: selected.id, base: selected.stack, next, resetSelection: true, merged });
      return;
    }
    setPendingEdit({ id: selected.id, base: selected.stack, next: recordEdit(selected.stack, command),
      resetSelection: command.toolId === 'trim' });
  }

  function changeOutput(output: AudioConvert) {
    if (!selected?.info || filesLocked) return;
    clearOutput();
    setEntries(previous => updateExport(previous, visibility.hidden, selected.id, activeTool === 'convert', item => ({ ...item, output })));
  }

  const previewWork = intakeProgress ?? (previewPending && !staged ? previewProgress : undefined);
  const exportJob = exportProgress && {
    ...workerProgress(exportProgress), label: 'Export progress', cancelLabel: 'Cancel export', cancel: () => worker.stop(),
  };
  const applyJob = staged && {
    ...workerProgress(previewProgress ?? { message: 'Preparing playback', step: 1, totalSteps: 2 }),
    label: 'Tool progress', cancelLabel: 'Cancel edit', cancel: () => worker.stop(),
  };
  const selectedSummary = selected && fileSummary(selected);
  const copyAvailable = info && canCopyOggOpus({ ...conversion, bitrate: defaultAudioConvert.bitrate, reencode: false }, info, Boolean(stack?.cursor));

  const exportSettings = { value: conversion, onChange: changeOutput, info, timelineRate, timelineChannels,
    disabled: filesLocked, copyOriginal: selectedSummary?.copied, copyAvailable };
  const convertPanel = <AudioExportSettings {...exportSettings} targets={<ConvertTargets tip={audioOptionTips.convert.format}
    inputs={ready.flatMap(({ info }) => info ? [info.originalFormat ?? info.format] : [])} formats={targets} value={conversion.format}
    onChange={format => changeOutput({ ...conversion, format })} />} />;

  return <WorkspaceShell embedded={embedded} title={embedded ? 'Audio' : 'Private audio tools'} description="Edit, enhance, and convert audio files" icon={AudioLines} locked={filesLocked}
    onFiles={files => void addFiles(files)}
    picker={<input ref={picker} aria-label="Audio and video files" type="file" accept={inputFormats} multiple hidden
      onChange={event => { void addFiles(Array.from(event.currentTarget.files ?? [])); event.currentTarget.value = ''; }} />}>
    <WorkspaceCard title="Preview" area="preview">
      {!info && <WorkspacePreviewProgress />}
      {!selected && <div className="preview-stage">
        <button ref={emptyPicker} type="button" className="empty-state empty-picker" onClick={() => picker.current?.click()}>
          <span className="empty-icon"><FileUp size={30} aria-hidden /></span>
          <strong>{requested === 'extract' ? 'Drop a video to extract its audio' : 'Drop audio or video here'}</strong>
          <span><b>Choose files</b> or paste from the clipboard</span>
          <small>MP3, WAV, AAC, Opus, FLAC, MP4, MOV, WebM, MKV</small>
        </button>
      </div>}
      {selected?.error && <p className="section-note">Preview unavailable.</p>}
      {selected && !info && !selected.error && <p className="section-note">Reading audio track…</p>}
      {info && <AudioPreview key={selectedId} info={info} original={activePreview?.original}
        edited={activePreview?.edited} selection={range} showSelection={Boolean(selection)} onSelection={setSelection}
        selectionEnabled={current} disabled={toolsDisabled} history={stack && <div className="history-buttons" role="group" aria-label="Edit history">
          <Button variant="outline" size="icon-sm" aria-label="Undo audio edit" title="Undo audio edit"
            aria-keyshortcuts="Control+Z Meta+Z" disabled={locked || Boolean(staged) || !stack.cursor} onClick={() => selected && changeHistory(selected, 'undo')}><Undo2 aria-hidden /></Button>
          <Button variant="outline" size="icon-sm" aria-label="Redo audio edit" title="Redo audio edit"
            aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z" disabled={locked || Boolean(staged) ||
              (stack.cursor === stack.commands.length && mergeHistory.removed?.origin.selected !== selectedId)}
            onClick={() => selected && changeHistory(selected, 'redo')}><Redo2 aria-hidden /></Button>
        </div>} />}
      {previewError && <div className="option-fields">
        <Notice variant="error">{previewError}</Notice>
        <div className="audio-actions">
          <Button variant="outline" onClick={() => { setPreviewError(''); setRetryCount(count => count + 1); }}>Retry preview</Button>
        </div>
      </div>}
      {previewWork && <JobProgress {...workerProgress(previewWork)} label={inspecting ? 'File progress' : 'Preview progress'} />}
      {!locked && previewPending && !staged && <Button variant="outline" onClick={() => worker.stop()}>Cancel preview</Button>}
      {info?.video && <Notice announce={false}>The video’s primary audio track is ready to edit.</Notice>}
      {info && isMobileDevice() && duration > 900 && <Notice variant="warning" announce={false}>
        This recording is longer than 15 minutes. Playback uses a smaller mono preview on this device. Export uses the original audio.
      </Notice>}
      {info && isMobileDevice() && duration > 60 && duration <= 900 && <p className="section-note">
        Compact mono playback. Export uses the original audio.
      </p>}
    </WorkspaceCard>
    <FilesStrip visibility={visibility} layout="list" tiles={entries.map(entry => {
      const extension = entryExtension(entry);
      const name = entry.baseName + extension;
      const summary = fileSummary(entry);
      return {
        id: entry.id, name, baseName: entry.baseName, extension, fallbackIcon: Music,
        menuOnly: true, accent: 'green' as const, preview: entry.card && <MiniWaveform peaks={entry.card.peaks} selected={entry.id === selectedId} />,
        selected: entry.id === selectedId, processing: !entry.info && !entry.error, error: entry.error,
        details: entry.error ? 'Unable to open' : summary
          ? [audioFormats[summary.format], summary.duration === undefined ? 'Updating…' : formatTime(summary.duration, 1)]
          : 'Reading audio',
        estimatedBytes: summary?.bytes, originalBytes: entry.merge ? undefined : entry.info?.size,
        edited: hasUnexportedEdits(entry.stack, entry.exported),
        disabled: filesLocked, ready: Boolean(entry.info && !previewPending),
        exportProgress: exporting?.file === entry.id ? exportJob : undefined,
        exportDownload: download?.file === entry.id ? <ExportDownload download={download} /> : undefined,
        onSelect: () => select(entry.id), onDownload: () => void startExport([entry], false, true), onRemove: () => remove(entry.id),
        onRetry: entry.error ? () => void inspectFiles([entry], false) : undefined,
        copyLabel: 'Copy file', onCopy: entry.info ? () => copy(entry) : undefined,
        onRename: baseName => {
          clearOutput();
          setEntries(previous => previous.map(item => item.id === entry.id ? { ...item, baseName } : item));
        },
      };
    })} locked={filesLocked} onAdd={() => picker.current?.click()} addLabel="Add more audio or video files" addText="Add file"
      empty="Added audio and video files will appear here." onMove={move} announcement={announcement} listRef={filesList} />
    <aside className="workspace-sidebar">
        <WorkspaceTools registry={audioTools} selectedTool={activeTool} onToolChange={setActiveTool}
          disabled={toolsDisabled} actionProgress={applyJob} addFileHint="Add an audio or video file"
          emptyContext={{ convertPanel, duration: 0, timelineRate: 48000, timelineChannels: 2, selection: [0, 0],
            onSelection: setSelection, otherSources: [], position: 0 }}
          feedback={editError && <Notice variant="error" onDismiss={() => setEditError('')}>{editError}</Notice>}
          session={selected && info ? {
            context: { convertPanel, info, duration, timelineRate, timelineChannels, selection: range, onSelection: setSelection,
              otherSources: ready.filter(entry => entry.id !== selectedId).map(sourceOf),
              position: ready.findIndex(entry => entry.id === selectedId) },
            initialOptions: {}, revision: selected.stack, onApply: apply,
          } : undefined} />
      <WorkspaceCard title="Export" area="export">
        <div className="option-fields">
          <AudioExportSettings {...exportSettings} />
          <ExportSummary detail={selectedSummary && `${audioFormats[selectedSummary.format]} · ${selectedSummary.rate.toLocaleString('en-US')} Hz`}
            bytes={selectedSummary?.bytes} exact={selectedSummary?.copied} files={ready.map(entry => fileSummary(entry)?.bytes)} />
          {exportJob && !exporting?.file ? <InlineWorkspaceProgress job={exportJob} /> : <div className="export-buttons">
            <Button disabled={locked || previewPending || !selected?.info}
              disabledReason={!info ? 'Add a file to export' : undefined} onClick={() => selected && void startExport([selected])}>
              <ArrowDownToLine aria-hidden /> Export audio
            </Button>
            <Button variant="outline" disabled={locked || previewPending}
              disabledReason={!ready.length ? 'Add a file to export' : ready.length < 2 ? 'Add another file to export a ZIP.' : undefined}
              onClick={() => void startExport(ready, true)}>
              <Archive aria-hidden /> Export ZIP
            </Button>
          </div>}
          {status && <p className="section-note" role="status">{status}</p>}
          {exportError && <Notice variant="error" onDismiss={() => setExportError('')} onRetry={retryExport}>{exportError}</Notice>}
          {!download?.file && <ExportDownload download={download} />}
        </div>
      </WorkspaceCard>
    </aside>
    {mergeHistory.toast(filesLocked)}
  </WorkspaceShell>;
}

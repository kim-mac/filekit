'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Archive, ArrowDownToLine, ChevronDown, ImagePlus, PanelsTopLeft } from 'lucide-react';
import { clipboardFiles } from '../../../lib/core/clipboard-files';
import { originalBaseName } from '../../../lib/core/file-name';
import { processingMessage } from '../../../lib/core/processing-error';
import { fileCategory } from '../../../lib/launch/formats';
import type { LaunchProps } from '../../../lib/launch/workspace-launch';
import { useOpenFiles } from '../../../lib/pwa/open-files';
import { defaultSocialOptions, socialComposition, type SocialOptions } from '../../../lib/social/options';
import { platforms, socialPresets, type Platform } from '../../../lib/social/presets';
import { savePlatform, socialSelection } from '../../../lib/social/selection';
import { keepOriginalOptions, resolveOutput, type ConvertOptions } from '../../../lib/tools/image/formats';
import { formatBytes, formatDimensions } from '../../../lib/tools/image/size-estimate';
import { socialTools } from '../../../lib/tools/social';
import { socialOptionTips } from '../../../lib/tools/social/option-tips';
import { ImageWorkerClient } from '../../../lib/workers/image-client';
import type { SocialSource } from '../../../lib/workers/image/social';
import type { ImageExport, ImageProgress, PreviewResult } from '../../../lib/workers/image/types';
import { Button } from '../../ui/button';
import { Notice } from '../../ui/notice';
import { OptionTip } from '../../ui/option-tip';
import { ExportDownload } from '../export-feedback';
import { FilesStrip } from '../files-strip';
import { ImageCanvasCard } from '../image-canvas-card';
import { ImageExportSettings } from '../image-export-settings';
import { useObjectUrl } from '../use-object-url';
import { WorkspaceCard, WorkspaceTools } from '../workspace-cards';
import { InlineWorkspaceProgress, WorkspacePreviewStage } from '../workspace-progress';
import { WorkspaceShell } from '../workspace-shell';
import { SocialCanvas } from './social-canvas';
import './social-workspace.css';

interface Entry {
  id: string;
  original: File;
  baseName?: string;
  options: Readonly<Record<string, SocialOptions>>;
  result?: PreviewResult;
  error?: string;
}

const inputFormats = '.jpg,.jpeg,.png,.webp,.avif,.gif,.heic,.heif,.bmp';

export function SocialWorkspace({ embedded, platform: launchPlatform, tool: launchTool }: LaunchProps<'social'> = {}) {
  const launch = useMemo(() => ({ platform: launchPlatform, tool: launchTool }), [launchPlatform, launchTool]);
  const [selection, setSelection] = useState<ReturnType<typeof socialSelection>>(() => launchPlatform
    ? socialSelection('', launch) : { platform: undefined, tool: undefined });
  const [switching, setSwitching] = useState(false);
  const [entries, setEntries] = useState<readonly Entry[]>([]);
  const [selectedId, setSelectedId] = useState<string>();
  const [output, setOutput] = useState<ConvertOptions>(keepOriginalOptions);
  const [intake] = useState(() => new ImageWorkerClient());
  const [client] = useState(() => new ImageWorkerClient());
  const [preview, setPreview] = useState<{ key: string; blob: Blob }>();
  const [previewError, setPreviewError] = useState<{ key: string; message: string }>();
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const [download, setDownload] = useState<ImageExport>();
  const [progress, setProgress] = useState<ImageProgress>();
  const [exporting, setExporting] = useState(false);
  const exportToken = useRef<symbol>(undefined);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const intakeQueue = useRef<Promise<void>>(Promise.resolve());
  const picker = useRef<HTMLInputElement>(null);
  const platformSwitch = useRef<HTMLButtonElement>(null);
  const pickerGrid = useRef<HTMLDivElement>(null);
  const stageId = useId();
  const platformPickerId = useId();
  useOpenFiles(entries.length > 0);

  useEffect(() => {
    if (embedded) return;
    const sync = () => setSelection(socialSelection(window.location.search, launch));
    sync();
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, [embedded, launch]);
  useEffect(() => () => { intake.stop(); client.stop(); }, [client, intake]);

  const { platform } = selection;
  const tool = platform && socialPresets[platform].find(item => item.id === selection.tool);
  const registry = platform && socialTools[platform];
  const selected = entries.find(entry => entry.id === selectedId) ?? entries[0];
  const info = selected?.result?.info;
  const key = tool && platform ? `${platform}/${tool.id}` : undefined;
  const defaultOptions = useMemo(() => tool ? defaultSocialOptions(tool) : undefined, [tool]);
  const options = key && selected?.options[key] || defaultOptions;
  const choosing = !platform || switching;
  const pending = entries.find(entry => !entry.result && !entry.error);
  const pendingId = pending?.id;
  const pendingFile = pending?.original;
  const hasBackground = !(options?.kind === 'card' && options.style.background === 'custom-image' && !options.style.customImage);
  const layout = tool && options && info ? socialComposition(tool, options, info) : undefined;
  const previewKey = key && selected ? `${selected.id}/${key}` : undefined;
  const source = selected?.result;
  const original = selected?.original;
  const id = selected?.id;
  const previewUrl = useObjectUrl(preview?.key === previewKey && hasBackground ? preview?.blob : undefined);
  const displayError = previewError?.key === previewKey ? previewError?.message : undefined;
  const isSplit = tool?.kind === 'grid' || tool?.kind === 'carousel';

  const addFiles = useCallback((files: File[]) => {
    const added = files.filter(file => fileCategory(file) === 'image')
      .map(original => ({ id: crypto.randomUUID(), original, options: {} }));
    setError(added.length < files.length ? 'Some files could not be added. Choose a supported image.' : '');
    if (!added.length) return;
    setEntries(list => [...list, ...added]);
    setSelectedId(added[0].id);
    setDownload(undefined);
  }, []);

  useEffect(() => {
    function paste(event: ClipboardEvent) {
      if (exporting || event.defaultPrevented || (event.target instanceof Element &&
        event.target.closest('input, textarea, [contenteditable]'))) return;
      const files = clipboardFiles(event.clipboardData);
      if (files.length) { event.preventDefault(); addFiles(files); }
    }
    document.addEventListener('paste', paste);
    return () => document.removeEventListener('paste', paste);
  }, [addFiles, exporting]);

  useEffect(() => {
    if (!pendingId || !pendingFile) return;
    let active = true;
    intakeQueue.current = intakeQueue.current.then(async () => {
      if (!active) return;
      let result: PreviewResult | undefined;
      let error: string | undefined;
      try {
        result = await intake.run((worker, report) => worker.renderPreview({ id: pendingId, original: pendingFile,
          commands: [], thumbnail: true, maxEdge: 1440, cache: false }, report), () => {});
      } catch (cause) {
        error = processingMessage(cause, 'Could not open this image. Try a supported format.');
      }
      if (active) setEntries(list => list.map(entry => entry.id === pendingId ? { ...entry, result, error } : entry));
    });
    return () => { active = false; };
  }, [intake, pendingFile, pendingId]);

  useEffect(() => {
    if (!id || !source || !original || !tool || !options || !registry || !previewKey || !hasBackground || exporting) return;
    let active = true;
    setPreviewError(undefined);
    const timer = setTimeout(() => {
      queue.current = queue.current.then(async () => {
        if (!active) return;
        try {
          const edit = await registry.get(tool.id).apply(undefined, options);
          if (!edit || !active) return;
          const previewSource = { ...edit, id, original, commands: [], size: source.info,
            previewBlob: source.blob, output: source.info.output };
          const result = await client.run((worker, report) => worker.renderSocial({ sources: [previewSource], preview: true }, report), () => {});
          if (active) setPreview({ key: previewKey, blob: result.blob });
        } catch (cause) {
          if (active) setPreviewError({ key: previewKey, message: processingMessage(cause, 'Could not prepare the preview. Try again.') });
        }
      });
    }, 70);
    return () => { active = false; clearTimeout(timer); };
  }, [client, exporting, hasBackground, id, options, original, previewKey, registry, retry, source, tool]);

  function choose(next: Platform, nextTool?: string) {
    savePlatform(next);
    setSelection({ platform: next, tool: nextTool ?? socialPresets[next][0].id });
    setSwitching(false);
    setDownload(undefined);
    if (switching) requestAnimationFrame(() => platformSwitch.current?.focus());
  }

  function updateOptions(next: SocialOptions, all = false) {
    if (!key || !selected) return;
    setEntries(list => list.map(entry => entry.id === selected.id || all
      ? { ...entry, options: { ...entry.options, [key]: next } } : entry));
    setDownload(undefined);
    if (all) setAnnouncement(`Applied ${tool && tool.name} to ${entries.length} images.`);
  }

  function cancelExport() {
    exportToken.current = undefined;
    client.stop();
    setExporting(false);
    setAnnouncement('Export canceled.');
  }

  async function startExport(files: readonly Entry[]) {
    if (!tool || !registry || !defaultOptions || !key || exportToken.current) return;
    const token = Symbol();
    exportToken.current = token;
    setError('');
    setDownload(undefined);
    setProgress(undefined);
    setExporting(true);
    try {
      await queue.current;
      if (exportToken.current !== token) return;
      const sources: SocialSource[] = [];
      for (const entry of files) {
        if (!entry.result) continue;
        const edit = await registry.get(tool.id).apply(undefined, entry.options[key] ?? defaultOptions);
        if (edit) sources.push({ ...edit, id: entry.id, original: entry.original, baseName: entry.baseName,
          commands: [], size: entry.result.info, output: resolveOutput(entry.result.info.format, output) });
      }
      if (!sources.length || exportToken.current !== token) return;
      const result = await client.run((worker, report) => worker.renderSocial({ sources }, report), update => {
        if (exportToken.current === token) setProgress(update);
      });
      if (exportToken.current === token) setDownload(result);
    } catch (cause) {
      if (exportToken.current === token) setError(processingMessage(cause, 'Could not export the image. Try again.'));
    } finally {
      if (exportToken.current === token) { exportToken.current = undefined; setExporting(false); }
    }
  }

  const ready = entries.filter(entry => entry.result);
  const toolContext = { disabled: exporting || !info, update: updateOptions,
    applyToAll: options && entries.length > 1 ? () => updateOptions(options, true) : undefined };

  return <WorkspaceShell embedded={embedded} title="Social" description="Format images for social platforms" icon={PanelsTopLeft}
    locked={exporting} onFiles={addFiles} picker={<input ref={picker} type="file" accept={inputFormats} multiple hidden aria-label="Social image files"
      onChange={event => { addFiles(Array.from(event.currentTarget.files ?? [])); event.currentTarget.value = ''; }} />}>
    {choosing && <WorkspaceCard title="Choose a platform" area="settings" className="social-platform-card"
      actions={<OptionTip tip={socialOptionTips.platform} />}>
      <div className="social-platform-grid" id={platformPickerId} ref={pickerGrid} role="group" aria-label="Platforms">
        {(Object.keys(platforms) as Platform[]).map(item => <Button key={item} type="button" variant="outline"
          aria-pressed={platform === item} onClick={() => choose(item)}>{platforms[item]}</Button>)}
      </div>
      {platform && <Button variant="ghost" onClick={() => {
        setSwitching(false);
        requestAnimationFrame(() => platformSwitch.current?.focus());
      }}>Cancel</Button>}
      {error && <Notice variant="error" onDismiss={() => setError('')}>{error}</Notice>}
    </WorkspaceCard>}

    {!choosing && tool && platform && registry && options && <>
      <ImageCanvasCard stageId={stageId} heightKey="filekit-social-canvas-height">
        <WorkspacePreviewStage>
          <div className={`preview-stage${previewUrl ? ' checkerboard' : ''}`} id={stageId}
            aria-busy={Boolean(selected && !selected.error && !displayError && !previewUrl && hasBackground)}>
            {previewUrl && info && layout ? <SocialCanvas key={previewKey} url={previewUrl} source={info} tool={tool}
              options={options} layout={layout} disabled={exporting} onPosition={position => {
                if (options.kind !== 'card') updateOptions({ ...options, position });
              }} /> : !selected ? <button type="button" className="empty-state empty-picker" onClick={() => picker.current?.click()}>
                <span className="empty-icon"><ImagePlus size={30} aria-hidden /></span>
                <strong>Drop {tool.kind === 'card' ? 'a post screenshot' : 'images'} here</strong>
                <span><b>Choose files</b> or paste an image</span>
                <small>JPG, PNG, WebP, AVIF, GIF, HEIC, BMP</small>
              </button> : <p role="status">{selected.error ? 'Could not open image.' : !hasBackground ? 'Choose a background image.'
                : displayError ? 'Preview unavailable.' : 'Preparing preview…'}</p>}
          </div>
        </WorkspacePreviewStage>
        {displayError && <Notice variant="error" onRetry={() => setRetry(value => value + 1)}>{displayError}</Notice>}
        {layout && info && <div className="preview-footer">
          <p><span className="preview-dimensions">{formatDimensions(layout.tile)}</span>{isSplit ? ` · ${layout.columns * layout.rows} ${tool.kind === 'grid' ? 'tiles' : 'slides'}` : ''}</p>
          <p className="section-note">{formatBytes(selected!.original.size)} original</p>
        </div>}
        {options.kind === 'size' && options.safeZone && previewUrl && <p className="section-note">{tool.kind === 'size' && tool.zones.map(zone => zone.name).join(' · ')}</p>}
        {tool.kind === 'grid' && previewUrl && <p className="section-note">Post in number order, starting at the bottom right.</p>}
      </ImageCanvasCard>

      <FilesStrip layout="grid" tiles={entries.map(entry => {
        const extension = entry.original.name.slice(originalBaseName(entry.original.name).length);
        return { id: entry.id, name: entry.baseName ? entry.baseName + extension : entry.original.name,
          baseName: entry.baseName ?? originalBaseName(entry.original.name), extension, thumbnail: entry.result?.thumbnail,
          selected: entry.id === selected?.id, processing: entry.id === pending?.id, ready: Boolean(entry.result),
          details: entry.result ? [formatDimensions(entry.result.info), formatBytes(entry.original.size)] : entry.error ? 'Could not open' : 'Preparing',
          error: entry.error, disabled: exporting, menuOnly: true, accent: 'green' as const,
          onSelect: () => { setSelectedId(entry.id); setDownload(undefined); },
          onDownload: () => void startExport([entry]),
          onRemove: () => { setEntries(list => list.filter(item => item.id !== entry.id)); setDownload(undefined); },
          onRename: baseName => setEntries(list => list.map(item => item.id === entry.id ? { ...item, baseName } : item)),
          onRetry: entry.error ? () => setEntries(list => list.map(item => item.id === entry.id ? { ...item, error: undefined } : item)) : undefined,
        };
      })} locked={exporting} onAdd={() => picker.current?.click()} addLabel="Add more images" addText="Add file"
        empty="Added images appear here." announcement={announcement} onMove={(id, index) => {
          setEntries(list => {
            const from = list.findIndex(entry => entry.id === id);
            if (from < 0 || index < 0 || index >= list.length) return list;
            const moved = [...list];
            moved.splice(index, 0, ...moved.splice(from, 1));
            return moved;
          });
        }} />

      <aside className="workspace-sidebar" aria-label="Editing and export">
        <div className="social-tools">
          <Button ref={platformSwitch} type="button" variant="outline" aria-label={`Change platform, current: ${platforms[platform]}`}
            disabled={exporting} onClick={() => {
              setSwitching(true);
              requestAnimationFrame(() => pickerGrid.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus());
            }}>{platforms[platform]} <ChevronDown aria-hidden /></Button>
          <WorkspaceTools key={platform} registry={registry} selectedTool={tool.id} onToolChange={next => choose(platform, next)}
            disabled={exporting} emptyContext={{ ...toolContext, disabled: true, applyToAll: undefined }}
            session={selected && info && key ? { revision: selected.original, context: toolContext,
              initialOptions: { [tool.id]: options }, onApply: () => {} } : undefined} />
        </div>
        <WorkspaceCard title="Export" area="export">
          <div className="export-content">
            <ImageExportSettings fixedSize value={output} info={info} disabled={exporting || !info}
              onChange={value => { setOutput(value); setDownload(undefined); }} />
            {exporting ? <InlineWorkspaceProgress job={{
              label: 'Export progress', cancelLabel: 'Cancel export', cancel: cancelExport, file: progress,
              update: { message: progress?.stage ?? 'Preparing export', step: progress?.stage === 'Packaging' ? 3 : progress?.stage === 'Encoding' ? 2 : 1, totalSteps: 3 },
            }} /> : <div className="export-buttons">
              <Button disabledReason={!info ? 'Add an image to export.' : !hasBackground ? 'Choose a background image.' : undefined}
                onClick={() => selected && void startExport([selected])}>
                {isSplit ? <Archive aria-hidden /> : <ArrowDownToLine aria-hidden />}{isSplit ? 'Export ZIP' : 'Export image'}
              </Button>
              {tool.kind === 'size' && <Button variant="outline" disabledReason={ready.length < 2 || pending ? 'Add two or more ready images.' : undefined}
                onClick={() => void startExport(ready)}><Archive aria-hidden /> Export ZIP</Button>}
            </div>}
            {error && <Notice variant="error" onDismiss={() => setError('')}>{error}</Notice>}
            <ExportDownload download={download} />
          </div>
        </WorkspaceCard>
      </aside>
    </>}
  </WorkspaceShell>;
}

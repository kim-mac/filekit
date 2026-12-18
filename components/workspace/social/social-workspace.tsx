'use client';

import { trackExport } from '@/lib/analytics/client';

import { useFileVisibility } from '../use-file-visibility';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Archive, ArrowDownToLine, ImagePlus, PanelsTopLeft } from 'lucide-react';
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
import { ImageWorkerClient } from '../../../lib/workers/image-client';
import type { SocialSource } from '../../../lib/workers/image/social';
import type { ImageExport, ImageProgress, PreviewResult } from '../../../lib/workers/image/types';
import { Button } from '../../ui/button';
import { Notice } from '../../ui/notice';
import { Tabs, TabsList, TabsTrigger } from '../../ui/tabs';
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
  const [selection, setSelection] = useState(() => socialSelection('', { ...launch, platform: launchPlatform ?? 'x' }));
  const [entries, setEntries] = useState<readonly Entry[]>([]);
  const [selectedId, setSelectedId] = useState<string>();
  const [output, setOutput] = useState<ConvertOptions>(keepOriginalOptions);
  const [intake] = useState(() => new ImageWorkerClient());
  const [client] = useState(() => new ImageWorkerClient());
  const [blurCache] = useState(() => new WeakMap<PreviewResult, Map<string, Blob>>());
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
  const platformTabs = useRef<HTMLDivElement>(null);
  const stageId = useId();
  const platformId = useId();
  useOpenFiles(entries.length > 0);

  useEffect(() => {
    const sync = () => setSelection(socialSelection(embedded ? '' : window.location.search, launch));
    sync();
    if (embedded) return;
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, [embedded, launch]);
  useEffect(() => () => { intake.stop(); client.stop(); }, [client, intake]);

  const { platform } = selection;
  const presets = socialPresets[platform];
  const tool = presets.find(item => item.id === selection.tool) ?? presets[0];
  const registry = socialTools[platform];
  const visibility = useFileVisibility(entries);
  const { visible } = visibility;
  const selected = visible.find(entry => entry.id === selectedId) ?? visible[0];
  const info = selected?.result?.info;
  const key = `${platform}/${tool.id}`;
  const defaultOptions = useMemo(() => defaultSocialOptions(tool), [tool]);
  const options = selected?.options[key] ?? defaultOptions;
  const pending = entries.find(entry => !entry.result && !entry.error);
  const pendingId = pending?.id;
  const pendingFile = pending?.original;
  const hasBackground = !(options?.kind === 'card' && options.style.background === 'custom-image' && !options.style.customImage);
  const layout = info ? socialComposition(tool, options, info) : undefined;
  const previewKey = selected ? `${selected.id}/${key}` : undefined;
  const source = selected?.result;
  const original = selected?.original;
  const id = selected?.id;
  const fill = options.kind !== 'card' && options.mode === 'fill';
  const blurKey = options.kind !== 'card' && !fill && options.background === 'blur' && layout
    ? `${key}/${layout.width}x${layout.height}` : undefined;
  const cached = source && blurKey ? blurCache.get(source)?.get(blurKey) : undefined;
  const previewUrl = useObjectUrl(fill ? source?.blob : cached ??
    (preview?.key === previewKey && hasBackground ? preview?.blob : undefined));
  const displayError = !fill && !cached && previewError?.key === previewKey ? previewError?.message : undefined;
  const isSplit = tool.kind === 'grid' || tool.kind === 'carousel';

  useEffect(() => {
    const list = platformTabs.current;
    const tab = list?.querySelector('[aria-selected="true"]');
    if (!list || !tab) return;
    const visible = list.getBoundingClientRect();
    const active = tab.getBoundingClientRect();
    if (active.left < visible.left) list.scrollLeft += active.left - visible.left;
    else if (active.right > visible.right) list.scrollLeft += active.right - visible.right;
  }, [platform]);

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
    if (fill || cached || !id || !source || !original || !previewKey || !hasBackground || exporting) return;
    let active = true;
    setPreviewError(undefined);
    const timer = setTimeout(() => {
      queue.current = queue.current.then(async () => {
        if (!active) return;
        try {
          if (blurKey) {
            const previous = blurCache.get(source)?.get(blurKey);
            if (previous) {
              setPreview({ key: previewKey, blob: previous });
              return;
            }
          }
          const edit = await registry.get(tool.id).apply(undefined, options);
          if (!edit || !active) return;
          const previewSource = { ...edit, id, original, commands: [], size: source.info,
            previewBlob: source.blob, output: source.info.output };
          const result = await client.run((worker, report) => worker.renderSocial({ sources: [previewSource], preview: true }, report), () => {});
          if (blurKey) {
            const images = blurCache.get(source) ?? new Map<string, Blob>();
            images.set(blurKey, result.blob);
            blurCache.set(source, images);
          }
          if (active) setPreview({ key: previewKey, blob: result.blob });
        } catch (cause) {
          if (active) setPreviewError({ key: previewKey, message: processingMessage(cause, 'Could not prepare the preview. Try again.') });
        }
      });
    }, 70);
    return () => { active = false; clearTimeout(timer); };
  }, [blurCache, blurKey, cached, fill, client, exporting, hasBackground, id, options, original, previewKey, registry, retry, source, tool]);

  function choose(next: Platform, nextTool?: string) {
    savePlatform(next);
    setSelection({ platform: next, tool: nextTool ?? socialPresets[next][0].id });
    setDownload(undefined);
  }

  function updateOptions(next: SocialOptions, all = false) {
    if (!selected) return;
    setEntries(list => list.map(entry => entry.id === selected.id || (all && !visibility.hidden.has(entry.id))
      ? { ...entry, options: { ...entry.options, [key]: next } } : entry));
    setDownload(undefined);
    if (all) setAnnouncement(`Applied ${tool.name} to ${visible.length} images.`);
  }

  function cancelExport() {
    exportToken.current = undefined;
    client.stop();
    setExporting(false);
    setAnnouncement('Export canceled.');
  }

  async function startExport(files: readonly Entry[]) {
    if (exportToken.current) return;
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
      if (exportToken.current === token) {
        trackExport('social', tool.id, sources[0].original.name, result.name);
        setDownload(result);
      }
    } catch (cause) {
      if (exportToken.current === token) setError(processingMessage(cause, 'Could not export the image. Try again.'));
    } finally {
      if (exportToken.current === token) { exportToken.current = undefined; setExporting(false); }
    }
  }

  const ready = visible.filter(entry => entry.result);
  const toolContext = { disabled: exporting || !info, update: updateOptions,
    applyToAll: visible.length > 1 ? () => updateOptions(options, true) : undefined };

  return <WorkspaceShell embedded={embedded} title={embedded ? 'Social' : 'Social image tools'} description="Format images for social platforms" icon={PanelsTopLeft}
    locked={exporting} onFiles={addFiles} picker={<input ref={picker} type="file" accept={inputFormats} multiple hidden aria-label="Social image files"
      onChange={event => { addFiles(Array.from(event.currentTarget.files ?? [])); event.currentTarget.value = ''; }} />}>
    <ImageCanvasCard stageId={stageId} heightKey="filekit-social-canvas-height"
      onClick={selected ? undefined : event => {
        if (!(event.target as HTMLElement).closest('button')) picker.current?.click();
      }}>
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

    <FilesStrip visibility={visibility} layout="grid" tiles={entries.map(entry => {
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
      <WorkspaceTools registry={registry} selectedTool={tool.id} onToolChange={next => choose(platform, next)}
        disabled={exporting} emptyContext={{ ...toolContext, disabled: true, applyToAll: undefined }}
        tabPanel={{ id: platformId, labelledBy: `${platformId}-${platform}` }}
        beforeTools={<Tabs value={platform} onValueChange={value => choose(value as Platform)}>
          <TabsList ref={platformTabs} aria-label="Platforms" className="social-platform-tabs">
            {(Object.keys(platforms) as Platform[]).map(item => <TabsTrigger key={item} value={item}
              id={`${platformId}-${item}`} aria-controls={platformId} disabled={exporting}>{platforms[item]}</TabsTrigger>)}
          </TabsList>
        </Tabs>}
        session={selected && info ? { revision: selected.original, context: toolContext,
          initialOptions: { [tool.id]: options }, onApply: () => {} } : undefined} />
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
  </WorkspaceShell>;
}

'use client';

import { trackExport } from '@/lib/analytics/client';

import { visibleFiles } from '../use-file-visibility';
import { useIntakeFiles } from '../../file-intake';
import { useOpenFiles } from '../../../lib/pwa/open-files';
import type { LaunchProps } from '../../../lib/launch/workspace-launch';

import { Archive, ArrowDownToLine, ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, FilePlus2, FileText, LayoutGrid, Redo2, ShieldCheck, Square, Undo2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import type { EditCommand, ToolProgress } from '../../../lib/core/contracts';
import { isMobileDevice } from '../../../lib/core/device';
import { loadPageEngine } from '../../../lib/core/page-engine';
import { activeCommands, hasUnexportedEdits, redo, undo } from '../../../lib/core/edit-stack';
import { engineFailure, isMemoryError } from '../../../lib/core/processing-error';
import { formatBytes } from '../../../lib/tools/image/size-estimate';
import { pdfTools, type OrganizeAction, type PdfToolContext } from '../../../lib/tools/pdf';
import type { CompressionOptions } from '../../../lib/tools/pdf/compression';
import { cachedCompressionEstimate, type CompressionTarget } from '../../../lib/tools/pdf/compression-estimates';
import { documentOptions, isDocumentOperation, type DocumentOperation, type SecurityRequest } from '../../../lib/tools/pdf/document-operations';
import { compressionSummary } from '../../../lib/tools/pdf/document-tools';
import { emptyPdfMetadata, type PdfMetadata } from '../../../lib/tools/pdf/metadata';
import { hasRedactions, redactionWarning } from '../../../lib/tools/pdf/overlay';
import { pageRenderKey, type PageRef, type PdfPageOperation } from '../../../lib/tools/pdf/pages';
import type { DraftStamp } from '../../../lib/tools/pdf/stamps';
import { PdfWorkerClient } from '../../../lib/workers/pdf/client';
import type { ExportRequest, ExportResult, PdfTextOperation, RasterOptions } from '../../../lib/workers/pdf/types';
import type { ConversionOptions } from '../../../lib/tools/pdf/ocr-convert';
import { Button } from '../../ui/button';
import { Toggle } from '../../ui/toggle';
import { DisabledOptions } from '../../ui/control-hint';
import { Select, SelectOption } from '../../ui/select';
import { OptionCheckbox, OptionField, OptionLabel } from '../../ui/option-tip';
import { Slider } from '../../ui/slider';
import { SiteHeader } from '../../site-header';
import { pdfOptionTips } from '../../../lib/tools/pdf/option-tips';
import { Card } from '../../ui/card';
import { JobProgress } from '../../ui/job-progress';
import { Notice } from '../../ui/notice';
import { lazyEngine } from '../../ui/lazy-engine';
import { FilesStrip } from '../files-strip';
import { ExportDownload, ExportSummary } from '../export-feedback';
import { usePreviewHeight } from '../preview-height';
import { ToolPanel } from '../tool-panel';
import { useToolSelection } from '../use-tool-selection';
import { WorkspaceShell } from '../workspace-shell';
import { InlineWorkspaceProgress, WorkspacePreviewProgress, WorkspacePreviewStage } from '../workspace-progress';
import { useWorkspaceSidebars, WorkspaceOptionsSidebar, WorkspaceToolSidebar } from '../workspace-sidebars';
import { PreviewToolbar, WorkspaceCard } from '../workspace-cards';
import { PageGrid } from './page-grid';
import { PasswordDialog } from './password-dialog';
import { PdfDetails } from './pdf-details';
import { PdfFileThumbnail } from './pdf-file-thumbnail';
import { SinglePage } from './single-page';
import { documentBaseName, documentName, documentPages, documentPrimary, usePdfDocuments, type PdfEntry } from './use-pdf-documents';

type FocusedEditorProps = ComponentProps<typeof import('./embed-editor')['FocusedPdfEditor']>;
const FocusedPdfEditor = lazyEngine<FocusedEditorProps>('PDF',
  () => import('./embed-editor').then(module => ({ default: module.FocusedPdfEditor })));
const accepted = '.pdf,.jpg,.jpeg,.png,.webp,.avif,.gif,.heic,.heif,application/pdf,image/jpeg,image/png,image/webp,image/avif,image/gif,image/heic,image/heif';
const emptyPages: readonly PageRef[] = [];
const pageCount = (count: number) => `${count} ${count === 1 ? 'page' : 'pages'}`;
const exportStart = { message: 'Preparing export', step: 1, totalSteps: 2 };
const uniquePages = (pages: readonly PageRef[]) => pages.map(page => ({ ...page, id: crypto.randomUUID() }));
const encryptedTools = ['unlock'];
const toolGroups = [
  { label: 'Edit', ids: ['organize', 'edit', 'merge', 'split'] },
  { label: 'Convert', ids: ['ocr', 'pdf-convert', 'images', 'page-images'] },
  { label: 'Secure', ids: ['protect', 'unlock', 'watermark', 'metadata'] },
  { label: 'Optimize', ids: ['compress', 'page-numbers'] },
];

interface Selection { document: string; ids: Set<string>; anchor: string; focus: string }
interface Download extends ExportResult { file?: string; tool?: string; pdf: boolean; originalBytes?: number }
type ExportOrigin = 'card' | 'tool' | 'file';
interface ExportOptions {
  groups?: number[][];
  archive?: boolean;
  suffix?: string;
  raster?: RasterOptions;
  compression?: CompressionOptions;
  security?: SecurityRequest;
  text?: PdfTextOperation;
}

export function PdfWorkspace({ embedded, tool, format, editPreset }: LaunchProps<'pdf'> = {}) {
  const [device, setDevice] = useState<'desktop' | 'mobile'>();
  useEffect(() => setDevice(isMobileDevice() ? 'mobile' : 'desktop'), []);
  const mobile = device === 'mobile';
  const { height, handle } = usePreviewHeight('filekit-pdf-preview-height', 560, 'Resize PDF preview', 'pdf-preview');
  const documents = usePdfDocuments(mobile);
  const { entries, visibility, selected, work, sources } = documents;
  const { visible } = visibility;
  useOpenFiles(entries.length > 0);
  const [exporter] = useState(() => new PdfWorkerClient());
  const [exporting, setExporting] = useState<{ id: string; progress: ToolProgress; origin: ExportOrigin; ocr: boolean }>();
  const exportToken = useRef<AbortController>(undefined);
  const [download, setDownload] = useState<Download>();
  const [separateTool, setSeparateTool] = useState<string>();
  const [estimates, setEstimates] = useState<{ files: typeof openFiles; values: readonly (number | null)[] }>();
  const [missingText, setMissingText] = useState<{ options: ConversionOptions; pages: number[] }>();
  const [notice, setNotice] = useState<{ type: 'info' | 'error' | 'warning'; text: string; retry?: () => void }>();
  const settings = useRef<HTMLDivElement>(null);
  const [announcement, setAnnouncement] = useState('');
  const [strip, setStrip] = useState(false);
  const [editableHighlights, setEditableHighlights] = useState(false);
  const [flattenFields, setFlattenFields] = useState(false);
  const [activeTool, setActiveTool] = useToolSelection(pdfTools, tool ?? 'organize');
  const [draftStamp, setDraftStamp] = useState<DraftStamp>();
  const [readMetadata, setReadMetadata] = useState<{ primary: Blob; value?: PdfMetadata; failed?: boolean }>();
  const [zoomControls, setZoomControls] = useState<HTMLDivElement | null>(null);
  const [view, setView] = useState<'grid' | 'single'>('grid');
  const [thumbnailSize, setThumbnailSize] = useState(144);
  const [multi, setMulti] = useState(false);
  const [selection, setSelection] = useState<Selection>();
  const [dragTarget, setDragTarget] = useState<string>();
  const picker = useRef<HTMLInputElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const fileStrip = useRef<HTMLUListElement>(null);
  const emptyPicker = useRef<HTMLButtonElement>(null);
  const ready = selected?.status === 'ready';
  const locked = Boolean(exporting);
  const activeId = selected?.id;
  const commands = selected ? activeCommands(selected.stack) : [];
  const saved = documentOptions(commands);
  const primary = selected ? documentPrimary(selected) : undefined;
  const primaryBlob = primary ? sources.get(primary)?.blob : undefined;
  const protectedPdf = saved.protectedPdf;
  const encrypted = Boolean(protectedPdf || selected?.status === 'locked');
  const loadedFiles = useMemo(() => entries.filter(entry => entry.status === 'ready').map(entry => {
    const pages = documentPages(entry);
    return { id: entry.id, name: documentName(entry), image: pages.every(page => page.kind === 'image'),
      primary: documentPrimary(entry), pages, protected: Boolean(documentOptions(activeCommands(entry.stack)).protectedPdf) };
  }), [entries]);
  const openFiles = useMemo(() => visibleFiles(loadedFiles, visibility.hidden), [loadedFiles, visibility.hidden]);
  const pages = openFiles.find(file => file.id === activeId)?.pages ?? emptyPages;
  const first = pages[0]?.id;
  const selectionHere = selection?.document === activeId ? selection : undefined;
  const chosenPages = pages.filter(page => selectionHere ? selectionHere.ids.has(page.id) : page.id === first);
  const chosen = new Set(chosenPages.map(page => page.id));
  const pageIndex = Math.max(0, pages.findIndex(page => page.id === (selectionHere?.focus ?? first)));
  const currentView = selectionHere ? view : 'grid';
  const { canRender } = documents;
  const { mergeHistory } = documents;
  const exportSettings = JSON.stringify([strip, editableHighlights, flattenFields]);
  const editing = activeTool === 'edit' && ready && !encrypted;
  useIntakeFiles('pdf', locked || !device || editing, documents.addFiles);
  const sidebars = useWorkspaceSidebars('pdf', false, editing || Boolean(documents.lockedFile));
  const { toolList, openOptions } = sidebars;
  const primarySources = new Set(pages.flatMap(page => page.kind === 'blank' ? [] : [page.source]));
  const containsEncrypted = [...primarySources].some(source => sources.get(source)?.encrypted);
  const containsForms = [...primarySources].some(source => sources.get(source)?.forms);
  const containsHighlights = pages.some(page => page.objects?.some(object => object.kind === 'highlight'));
  const containsEditorPages = pages.some(page => page.kind === 'pdf' && page.lineage !== undefined);
  const appliedRedactions = pages.some(page => hasRedactions(page.objects));
  const selectedIndex = openFiles.findIndex(file => file.id === activeId);
  const approx = estimates?.files === openFiles ? estimates.values : [];
  const originalBytes = selected?.stack.original.size || approx[selectedIndex] || 0;
  const exportable = visible.filter(entry => entry.status === 'ready');
  const fileEstimates = new Map(exportable.map((entry, index) => {
    const file = openFiles[index];
    const commands = activeCommands(entry.stack);
    const saved = documentOptions(commands);
    const measured = entry.exported?.settings === exportSettings && !hasUnexportedEdits(entry.stack, entry.exported.stack) &&
      entry.stack.cursor === entry.exported.stack.cursor ? entry.exported.bytes : undefined;
    const original = entry.kind === 'pdf' && file.primary === entry.id && commands.every(isDocumentOperation) &&
      !strip && !editableHighlights && !flattenFields && !saved.compression && saved.metadata === undefined ? sources.get(entry.id)?.size : undefined;
    const exact = saved.protectedPdf?.size ?? measured ?? original;
    return [entry.id, { bytes: exact ?? approx[index], exact: exact !== undefined }];
  }));
  const summary = selected && fileEstimates.get(selected.id);
  const metadata = saved.metadata !== undefined ? saved.metadata : !primaryBlob ? emptyPdfMetadata()
    : readMetadata?.primary === primaryBlob ? readMetadata?.value : undefined;
  const metadataError = readMetadata?.primary === primaryBlob && readMetadata?.failed
    ? 'Could not read this PDF’s metadata. You can still remove it.' : undefined;
  const compressionTarget = useMemo<CompressionTarget | undefined>(() => {
    if (!selected || !ready || encrypted || (activeTool !== 'compress' && !saved.compression)) return;
    return {
      revision: selected.stack, settings: JSON.stringify([exportSettings, mobile]), request: exportRequest(selected, pages),
      flatten: containsEditorPages ? signal => annotationExporter(signal) : undefined,
    };
  }, [selected, ready, encrypted, activeTool, exportSettings, mobile, pages, sources, containsEditorPages, saved.compression]);
  const context = selected && (ready || encrypted)
    ? { activeId: selected.id, pages, selected: chosenPages, documents: openFiles.filter(file => !file.protected), mobile, canRender,
      pageIndex, onDraftStamp: setDraftStamp, prepareImage: documents.prepareImage, originalBytes, compressionTarget,
      metadata, metadataError, encrypted, requestUnlock: selected.status === 'locked' ? () => documents.select(selected) : undefined
    } satisfies PdfToolContext : undefined;
  const numbering = pages.find(page => page.stamps?.some(stamp => stamp.kind === 'number'))?.stamps?.find(stamp => stamp.kind === 'number');
  const large = pages.length >= 200 || (summary?.bytes ?? originalBytes) >= 64 * 1024 * 1024;

  useEffect(() => {
    if (!openFiles.length) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void documents.estimate(openFiles.map(file => file.pages)).then(values => {
        if (active) setEstimates({ files: openFiles, values });
      }, () => {
        if (active) setEstimates({ files: openFiles, values: openFiles.map(() => null) });
      });
    }, 150);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [documents.estimate, openFiles]);

  useEffect(() => {
    if (activeTool !== 'metadata' || !primaryBlob || saved.metadata !== undefined || !ready || encrypted) return;
    let live = true;
    void documents.metadata(primaryBlob).then(value => {
      if (live) setReadMetadata({ primary: primaryBlob, value });
    }, () => {
      if (live) setReadMetadata({ primary: primaryBlob, failed: true });
    });
    return () => { live = false; };
  }, [activeTool, documents.metadata, encrypted, primaryBlob, ready, saved.metadata]);

  useEffect(() => () => {
    exportToken.current?.abort();
    exportToken.current = undefined;
    exporter.stop();
  }, [exporter]);
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (editing || event.defaultPrevented || locked || !ready || documents.lockedFile || event.altKey ||
        (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable]:not([contenteditable=false]), [role=dialog], [role=menu]'))) return;
      const key = event.key.toLowerCase();
      if (event.metaKey || event.ctrlKey) {
        const action = key === 'z' ? () => changeHistory(event.shiftKey ? 'redo' : 'undo')
          : !event.shiftKey && key === 'a' ? selectAll
            : !event.shiftKey && key === 'd' ? () => organizePages('duplicate') : undefined;
        if (action) {
          event.preventDefault();
          if (!event.repeat) action();
        }
        return;
      }
      if (!encrypted && (key === 'r' || key === 'delete' || key === 'backspace')) {
        event.preventDefault();
        if (!event.repeat) organizePages(key === 'r' ? event.shiftKey ? 'rotateLeft' : 'rotateRight' : 'delete');
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  function clearOutput() {
    setSeparateTool(undefined);
    setMissingText(undefined);
    setDownload(undefined);
    setNotice(undefined);
  }

  function selectPage(id: string, range: boolean, toggle: boolean) {
    if (!activeId || locked) return;
    const index = pages.findIndex(page => page.id === id);
    const anchor = selectionHere?.anchor ?? first ?? id;
    const origin = pages.findIndex(page => page.id === anchor);
    let ids = new Set([id]);
    if (range && origin >= 0) {
      ids = new Set(pages.slice(Math.min(index, origin), Math.max(index, origin) + 1).map(page => page.id));
    } else if (toggle || multi) {
      ids = new Set(chosen);
      if (ids.has(id)) ids.delete(id);
      else ids.add(id);
    }
    setSelection({ document: activeId, ids, anchor: range ? anchor : id, focus: id });
  }

  function selectAll() {
    if (!activeId || !first || locked) return;
    setSelection({ document: activeId, ids: new Set(pages.map(page => page.id)), anchor: first, focus: selectionHere?.focus ?? first });
  }

  function selectMarquee(ids: Set<string>) {
    if (!activeId || !first || locked) return;
    const focus = ids.values().next().value ?? selectionHere?.focus ?? first;
    setSelection({ document: activeId, ids, anchor: focus, focus });
  }

  function focusPage(index: number, preserveSelection = false) {
    const id = pages[index]?.id;
    if (!activeId || !id) return;
    setSelection({ document: activeId, ids: preserveSelection ? chosen : new Set([id]), anchor: id, focus: id });
  }

  function selectFile(entry: PdfEntry) {
    if (entry.id !== activeId) {
      clearOutput();
      setSelection(undefined);
      setView('grid');
    }
    documents.select(entry);
  }

  function changeHistory(action: 'undo' | 'redo') {
    if (!selected || locked) return;
    if (action === 'redo' && mergeHistory.removed?.origin.selected === selected.id) {
      mergeHistory.redoMerge();
      setSelection(undefined);
      clearOutput();
      return;
    }
    if (action === 'undo' && selected.merge && selected.stack.cursor === 1) {
      documents.undoMerge(selected, selected.merge);
      setSelection(undefined);
      clearOutput();
      return;
    }
    const stack = action === 'undo' ? undo(selected.stack) : redo(selected.stack);
    if (stack !== selected.stack) {
      documents.setEntry(selected.id, { stack });
      clearOutput();
      setAnnouncement(action === 'undo' ? 'Undid PDF edit.' : 'Redid PDF edit.');
    }
  }

  function edit(operation: PdfPageOperation | DocumentOperation, message: string, id = activeId, tool = 'organize') {
    if (!id || locked || openFiles.some(file => file.id === id && file.protected)) return;
    if (id === activeId && operation.kind === 'delete') {
      const focused = document.activeElement?.closest<HTMLElement>('[data-pdf-page]')?.dataset.pdfPage;
      const removed = new Set(operation.ids);
      if (focused && removed.has(focused)) {
        const index = pages.findIndex(page => page.id === focused);
        const next = pages.find((page, position) => position > index && !removed.has(page.id))
          ?? pages.findLast(page => !removed.has(page.id));
        const button = next && preview.current?.querySelector<HTMLButtonElement>(`[data-pdf-page="${next.id}"] .pdf-select-page`);
        (button || preview.current?.querySelector<HTMLButtonElement>('.preview-controls button'))?.focus();
      }
    }
    documents.edit(id, operation, tool);
    clearOutput();
    setAnnouncement(message);
  }

  function movePage(id: string, target: string, after: boolean) {
    if (!activeId || id === target || locked || encrypted) return;
    const ids = chosen.has(id) ? chosenPages.map(page => page.id) : [id];
    if (ids.includes(target)) return;
    setSelection({ document: activeId, ids: new Set(ids), anchor: id, focus: id });
    edit({ kind: 'move', ids, target, after }, `Moved ${pageCount(ids.length)}.`);
  }

  function nudge(direction: -1 | 1) {
    const moving = chosenPages.map(page => pages.indexOf(page));
    const from = direction < 0 ? moving[0] : moving.at(-1);
    if (from === undefined) return;
    const target = pages[from + direction];
    if (target) movePage(pages[from].id, target.id, direction > 0);
  }

  function insertPage(id: string, target: string) {
    if (encrypted || target === activeId || !openFiles.some(file => file.id === target && !file.image && !file.protected)) return;
    const copies = uniquePages(chosen.has(id) ? chosenPages : pages.filter(page => page.id === id));
    edit({ kind: 'insert', pages: copies }, `Copied ${pageCount(copies.length)} to ${openFiles.find(file => file.id === target)?.name}.`, target, 'merge');
  }

  function organizePages(action: OrganizeAction, id?: string) {
    const target = id ? pages.filter(page => page.id === id) : chosenPages;
    if (!target.length) return;
    void useTool({ toolId: 'organize', options: { action } }, target);
  }

  async function useTool(command: EditCommand, target?: readonly PageRef[]) {
    const password = command.toolId === 'protect' || command.toolId === 'unlock'
      ? (command.options as { password?: Uint8Array }).password : undefined;
    try {
      if (!context || !selected || locked || encrypted && command.toolId !== 'unlock') return;
      const tool = pdfTools.get(command.toolId);
      const input = target ? { ...context, selected: target } : context;
      const message = tool.getApplyError?.(command.options, input);
      if (message) {
        setNotice({ type: 'info', text: message });
        return;
      }
      const state = await tool.apply(input, command.options);
      const result = state.result;
      if (!result) return;
      if (result.kind === 'edit') edit(result.operation, result.message, activeId, command.toolId);
      if (result.kind === 'document' || result.kind === 'merge') {
        documents.addDocument(result.name, result.pages, result.primary,
          result.kind === 'merge' ? { sources: result.sources, selected: selected.id } : undefined);
        setSelection(undefined);
        setView('grid');
        clearOutput();
        setAnnouncement(`Created ${result.name}.pdf with ${pageCount(result.pages.length)}.`);
      }
      if (result.kind === 'output') void startExport(selected, 'tool', result);
      if (result.kind === 'compression') void startExport(selected, 'tool', { compression: result.options });
      if (result.kind === 'ocr' || result.kind === 'conversion') void startExport(selected, 'tool', { text: result });
      if (result.kind === 'security') void startExport(selected, 'tool', { security: result.request });
    } catch (error) {
      const loading = engineFailure(error, 'PDF');
      setNotice({ type: 'error', text: loading?.message ?? (error instanceof Error ? error.message : 'This PDF operation failed. Try again.'),
        retry: loading && !password ? () => void useTool(command, target) : undefined });
    } finally {
      password?.fill(0);
    }
  }

  function cancelExport() {
    exportToken.current?.abort();
    exportToken.current = undefined;
    exporter.stop();
    setExporting(undefined);
    setNotice({ type: 'info', text: exporting?.ocr ? 'OCR canceled.' : 'Export canceled.' });
    if (exporting?.ocr) requestAnimationFrame(() =>
      toolList?.querySelector<HTMLButtonElement>('[role=tab][aria-selected=true]')?.focus({ preventScroll: true }));
  }

  function exportRequest(entry: PdfEntry, final: readonly PageRef[], options?: ExportOptions): ExportRequest {
    const groups = options?.groups ?? [final.map((_, index) => index)];
    const primary = documentPrimary(entry);
    const commands = activeCommands(entry.stack);
    const originalPdf = entry.kind === 'pdf' && primary === entry.id &&
      commands.every(isDocumentOperation)
      ? sources.get(primary)?.blob : undefined;
    const ids = new Set(primary ? [primary] : []);
    for (const group of groups) {
      for (const index of group) {
        const page = final[index];
        if (page.kind !== 'blank') ids.add(page.source);
      }
    }
    const input = Object.fromEntries([...ids].map(id => [id, sources.get(id)!.blob]));
    return {
      baseName: documentBaseName(entry) + (options?.suffix ?? ''), sources: input,
      primary, strip, initial: entry.initial, commands, groups, originalPdf,
      editableHighlights, flattenFields, mobile,
      archive: options?.archive,
      compression: options?.compression,
      security: options?.security,
      raster: options?.raster && { ...options.raster, mobile, pageNumbers: groups.map(([index]) => index + 1) },
    };
  }

  function annotationExporter(signal: AbortSignal) {
    let engine: Awaited<ReturnType<typeof import('../../../lib/tools/pdf/embed-engine')['createPdfEditorEngine']>> | undefined;
    return {
      async flatten(blob: Blob) {
        const { createPdfEditorEngine, flattenEditorAnnotations } = await loadPageEngine('PDF',
          () => import('../../../lib/tools/pdf/embed-engine'));
        signal.throwIfAborted();
        engine ??= await createPdfEditorEngine(signal);
        return flattenEditorAnnotations(blob, engine.engine, editableHighlights, signal);
      },
      destroy() { if (engine) void engine.destroy().catch(() => {}); },
    };
  }

  async function startZip() {
    if (exportable.length < 2 || exportToken.current) return;
    const token = new AbortController();
    const annotations = annotationExporter(token.signal);
    exportToken.current = token;
    clearOutput();
    setExporting({ id: '', progress: exportStart, ocr: false, origin: 'card' });
    try {
      const requests = exportable.map(entry => exportRequest(entry, documentPages(entry)));
      const result = await exporter.exportZip(requests, progress => {
        if (exportToken.current === token) setExporting({ id: '', progress, ocr: false, origin: 'card' });
      }, annotations.flatten);
      if (exportToken.current !== token) return;
      for (const file of result.files) documents.markExported(exportable[file.index].id, exportSettings, file.bytes);
      trackExport('pdf', activeTool, exportable[0].stack.original.name, result.name);
      setDownload({ ...result, pdf: false });
      if (result.failures.length) setNotice({ type: 'error', text: result.failures.join(' · ') });
      else if (result.limited) setNotice({ type: 'warning', text: 'Some redacted pages were saved at a lower effective resolution.' });
    } catch (error) {
      if (exportToken.current === token) {
        const loading = engineFailure(error, 'PDF');
        setNotice({ type: 'error', text: loading?.message ?? (error instanceof Error ? error.message : 'Could not export the ZIP.'),
          retry: loading ? () => void startZip() : undefined });
      }
    } finally {
      annotations.destroy();
      if (exportToken.current === token) {
        exportToken.current = undefined;
        exporter.stop();
        setExporting(undefined);
      }
    }
  }

  async function startExport(entry: PdfEntry, origin: ExportOrigin, options?: ExportOptions) {
    if (entry.status !== 'ready' || exportToken.current) {
      options?.security?.password.fill(0);
      return;
    }
    const final = documentPages(entry);
    const token = new AbortController();
    const annotations = annotationExporter(token.signal);
    const compression = options?.compression ?? documentOptions(activeCommands(entry.stack)).compression;
    const compressionEstimate = compression && compressionTarget?.revision === entry.stack && !options?.groups && !options?.raster
      ? cachedCompressionEstimate(compressionTarget, compression) : undefined;
    exportToken.current = token;
    clearOutput();
    const text = options?.text;
    const ocr = text?.kind === 'ocr';
    const tool = origin === 'tool' && (options?.raster || options?.groups || text?.kind === 'conversion') ? activeTool : undefined;
    setSeparateTool(tool);
    setExporting({ id: entry.id, progress: exportStart, ocr, origin });
    try {
      const needsFlatten = !options?.raster && final.some(page => page.kind === 'pdf' && page.lineage !== undefined);
      const request = exportRequest(entry, final, options);
      const report = (progress: ToolProgress) => {
        if (exportToken.current === token) setExporting({ id: entry.id, progress, ocr, origin });
      };
      const flatten = needsFlatten ? annotations.flatten : undefined;
      if (text) {
        const result = await exporter.processText({ ...request,
          originalPdf: saved.metadata === undefined ? request.originalPdf : undefined,
        }, text, report, ocr ? flatten : undefined);
        if (exportToken.current !== token) return;
        if (result.kind === 'ocr') {
          const { blob, recognized, skipped, empty, limited } = result.result;
          if (recognized) documents.checkpoint(entry, final, blob, containsForms && !appliedRedactions, 'ocr');
          documents.markExported(entry.id, exportSettings, (result.download ?? blob).size);
          setNotice({ type: limited ? 'warning' : 'info', text: [
            recognized ? `Added searchable text to ${pageCount(recognized)}.` : 'No new text was added.',
            skipped ? `Skipped ${pageCount(skipped)} with existing text.` : '',
            empty ? `Could not recognize text on ${pageCount(empty)}.` : '',
            limited ? 'Large pages used a lower recognition resolution.' : '',
          ].filter(Boolean).join(' ') });
          trackExport('pdf', activeTool, entry.stack.original.name, 'output.pdf');
          setDownload({ blob: result.download ?? blob, name: `${request.baseName}-searchable.pdf`,
            pdf: true, originalBytes });
        } else if (result.blob && text.kind === 'conversion') {
          trackExport('pdf', activeTool, entry.stack.original.name, `output.${text.options.format}`);
          setDownload({ blob: result.blob, name: `${request.baseName}.${text.options.format}`,
            pdf: false, tool });
          if (result.limited) setNotice({ type: 'warning', text: 'Some page images were resized to fit Word or this device’s export limits.' });
        } else if (result.kind === 'conversion' && text.kind === 'conversion') {
          setMissingText({ pages: result.missingPages, options: text.options });
        }
        return;
      }
      const operation = exporter.export(request, report, flatten);
      options?.security?.password.fill(0);
      const result = await operation;
      if (exportToken.current !== token) return;
      const command = options?.security?.kind;
      if (options?.compression) documents.edit(entry.id, { kind: 'compress', value: options.compression }, 'compress');
      if (command === 'protect') documents.edit(entry.id, { kind: 'protect', blob: result.blob }, command);
      if (command === 'unlock') documents.checkpointUnlocked(entry, final, result.blob);
      if (!options?.groups && !options?.raster && !options?.archive) documents.markExported(entry.id, exportSettings, result.blob.size);
      trackExport('pdf', activeTool, entry.stack.original.name, result.name);
      setDownload({ ...result, file: origin === 'file' ? entry.id : undefined, tool, pdf: !options?.raster && !options?.archive,
        originalBytes: entry.stack.original.size || fileEstimates.get(entry.id)?.bytes || result.blob.size });
      if (result.compression && compressionEstimate &&
        Math.abs(result.compression.after - compressionEstimate.after) / compressionEstimate.after > .1) {
        setNotice({ type: 'info', text: `The PDF is ${formatBytes(result.compression.after)}. The estimated size was ${formatBytes(compressionEstimate.after)}.` });
      } else if (result.compression && result.compression.after === result.compression.before) {
        setNotice({ type: 'info', text: 'Compression did not reduce the size. The original PDF was kept.' });
      }
      if (command) setNotice({ type: 'info', text: command === 'protect'
        ? 'The exported PDF requires your password to open.' : 'The exported PDF opens without a password.' });
      if (result.limited) setNotice({ type: 'warning', text: mobile
        ? 'Some images reached the mobile limit of 16 MP and 8,192 pixels per side and were exported at a lower effective DPI.'
        : 'Some redacted pages reached the desktop raster limit and were saved at a lower effective DPI.' });
    } catch (error) {
      if (exportToken.current === token) {
        const loading = engineFailure(error, ocr ? 'OCR' : 'PDF');
        const message = loading?.message ?? (isMemoryError(error) ? 'This device ran out of memory. Try fewer pages, a lower DPI, or a desktop.'
          : error instanceof Error && /too large at the selected DPI|PDF worker stopped|Apply or remove|bundled PDF font|selected PDF font|removal of unused PDF resources|redaction is outside|password|Could not protect|Could not unlock|^Could not download|integrity verification/.test(error.message) ? error.message
          : ocr ? 'Could not recognize this PDF. Try Fast quality, fewer pages, or another browser.'
          : 'Could not export this PDF. Try fewer pages or open the original in another PDF reader.');
        const retry = !loading ? undefined : options?.security
          ? () => settings.current?.querySelector<HTMLInputElement>('input[type="password"]')?.focus()
          : () => void startExport(entry, origin, options);
        setNotice({ type: 'error', text: message, retry });
      }
    } finally {
      options?.security?.password.fill(0);
      annotations.destroy();
      if (exportToken.current === token) {
        exportToken.current = undefined;
        exporter.stop();
        setExporting(undefined);
      }
    }
  }

  if (editing && selected) {
    return <FocusedPdfEditor editPreset={editPreset} embedded={embedded} entry={selected} pages={pages} initialPage={pageIndex} sources={sources}
      mobile={mobile} prepareImage={documents.prepareImage} onCheckpoint={(blob, forms) => {
        documents.checkpoint(selected, pages, blob, forms);
        clearOutput();
        setAnnouncement('Saved PDF edits.');
      }} onDone={index => {
        focusPage(index);
        setView('grid');
        setActiveTool('organize');
        requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('.workspace-tool-list [role=tab][aria-selected=true]')?.focus());
      }} />;
  }

  const jobFeedback = exporting && {
    update: exporting.progress, label: exporting.origin === 'tool' ? 'Tool progress' : 'Export progress',
    cancelLabel: exporting.ocr ? 'Cancel OCR' : 'Cancel export', cancel: cancelExport,
  };


  return (
    <div className="pdf-workspace editor-page astra" data-accent="green">
    {!embedded && <SiteHeader current="pdf" />}
    <WorkspaceShell embedded={embedded} title={embedded ? 'PDF' : 'Private PDF tools'} description="Organize, edit, convert, and secure PDFs" icon={FileText}
      columns={{ category: 'pdf', ...sidebars.layout, height }}
      locked={locked || !device} onFiles={documents.addFiles} picker={<input ref={picker} aria-label="PDF and image files" type="file"
        multiple accept={accepted} disabled={locked || !device} hidden onChange={event => {
          documents.addFiles(Array.from(event.currentTarget.files ?? []));
          event.currentTarget.value = '';
        }} />}>
      <WorkspaceToolSidebar title="PDF tools" sidebars={sidebars} />
      <Card ref={preview} id="pdf-preview" className="workspace-card preview-panel pdf-preview" role="region" aria-label="Preview">
        {!ready && <WorkspacePreviewProgress />}
        <div className="panel-heading pdf-document-heading">
          <div className="pdf-document-title">
            <span className="pdf-document-icon"><FileText size={20} aria-hidden /></span>
            <div><h2 title={selected && documentName(selected)}>{selected ? documentName(selected) : 'Preview'}</h2>
              {selected && <p className="section-note">{ready ? `${pageCount(pages.length)} · ` : ''}{formatBytes(originalBytes)}</p>}
            </div>
          </div>
          <PreviewToolbar>
          {ready && <div className="preview-controls">
            <div className="history-buttons" role="group" aria-label="Edit history">
              <Button variant="ghost" size="icon" aria-label="Undo" title="Undo (Ctrl/⌘ Z)"
                disabled={locked || selected.stack.cursor === 0} onClick={() => changeHistory('undo')}><Undo2 aria-hidden /></Button>
              <Button variant="ghost" size="icon" aria-label="Redo" title="Redo (Ctrl/⌘ Shift Z)"
                disabled={locked || (selected.stack.cursor === selected.stack.commands.length && mergeHistory.removed?.origin.selected !== activeId)}
                onClick={() => changeHistory('redo')}><Redo2 aria-hidden /></Button>
            </div>
            <div ref={setZoomControls} />
            <Button type="button" size="sm" variant="outline" aria-pressed={currentView === 'grid'}
              onClick={() => setView('grid')}><LayoutGrid aria-hidden /> Page grid</Button>
            <Button type="button" size="sm" variant="outline" aria-pressed={currentView === 'single'} disabled={!canRender} onClick={() => {
              if (!selectionHere) focusPage(pageIndex);
              setView('single');
            }}><Square aria-hidden /> Single page</Button>
          </div>}
          </PreviewToolbar>
        </div>
        {!selected && <div className="preview-stage">
          <button ref={emptyPicker} type="button" className="empty-state empty-picker" disabled={!device} onClick={() => picker.current?.click()}>
            <span className="empty-icon"><FilePlus2 size={30} aria-hidden /></span>
            <strong>Drop PDFs or images here</strong><span><b>Choose files</b> from your device</span>
            <small>PDF, JPG, PNG, WebP, AVIF, GIF, HEIC</small>
          </button>
        </div>}
        {selected && !ready && <div className="preview-stage">
          {selected.status === 'queued' && <p className="section-note" role="status">Opening {documentName(selected)}…</p>}
          {selected.status === 'error' && <Button variant="outline" onClick={() => picker.current?.click()}>Choose another file</Button>}
          {selected.status === 'locked' && <Button variant="outline" onClick={() => documents.select(selected)}>Enter password</Button>}
        </div>}
        {ready && currentView === 'grid' &&
          <div className="pdf-actions pdf-selection" role="group" aria-label="Page selection">
            <span role="status" aria-label="Page grid selection">{chosenPages.length} selected</span>
            <Button type="button" size="sm" variant="ghost" aria-keyshortcuts="Control+A Meta+A"
              disabled={locked || chosenPages.length === pages.length} onClick={selectAll}>Select all pages</Button>
            {mobile && <Toggle type="button" size="sm" variant="outline" pressed={multi} onPressedChange={setMulti}>Multi-select</Toggle>}
            <div className="pdf-thumbnail-size">
              <OptionLabel tip={pdfOptionTips.organize.thumbnailSize} />
              <Slider aria-label="Thumbnail size" min={128} max={248} step={8} value={[thumbnailSize]}
                onValueChange={([size]) => setThumbnailSize(size)} />
            </div>
            <div className="pdf-move">
              <Button aria-label="Move selected pages earlier" title="Move selected pages earlier" variant="ghost" size="icon"
                disabled={locked || encrypted || !chosenPages.length || chosenPages[0] === pages[0]} onClick={() => nudge(-1)}><ArrowLeft aria-hidden /></Button>
              <Button aria-label="Move selected pages later" title="Move selected pages later" variant="ghost" size="icon"
                disabled={locked || encrypted || !chosenPages.length || chosenPages.at(-1) === pages.at(-1)} onClick={() => nudge(1)}><ArrowRight aria-hidden /></Button>
            </div>
          </div>}
        {ready && <WorkspacePreviewStage>
          {currentView === 'grid' && <PageGrid key={activeId} pages={pages} selected={chosen} locked={locked || encrypted} render={canRender ? documents.render : undefined}
            currentPage={pages[pageIndex]?.id} thumbnailSize={thumbnailSize} onMarquee={selectMarquee} onSelectAll={selectAll}
            onSelect={selectPage} onDelete={id => organizePages('delete', id)} onOpen={id => {
              if (!canRender) return;
              focusPage(pages.findIndex(page => page.id === id));
              setView('single');
            }} onMove={movePage} onInsert={insertPage} onFileTarget={setDragTarget} />}
          {currentView === 'single' && pages[pageIndex] && <SinglePage page={pages[pageIndex]} number={pageIndex + 1}
            render={documents.render} controls={zoomControls}
            draft={!encrypted && draftStamp?.pageId === pages[pageIndex].id ? draftStamp : undefined} />}
        </WorkspacePreviewStage>}
        {ready && currentView === 'grid' && !encrypted && <p className="section-note pdf-grid-hint">Drag to select · Ctrl/Cmd + A to select all
          {openFiles.length > 1 && ' · Drop onto another PDF to copy pages'}</p>}
        {ready && selected && <div className="preview-footer">
          <div className="preview-facts">
            <span>{pageCount(chosenPages.length)} selected</span>
            <span className="pdf-local"><ShieldCheck size={15} aria-hidden /> Processed locally</span>
            {pages[pageIndex] &&
            <PdfDetails entry={selected} count={pages.length} page={pages[pageIndex]}
              getSize={documents.size} bytes={selected.stack.original.size || undefined} />}</div>
          <div className="preview-navigation pdf-page-navigation" role="group" aria-label="Page navigation">
            <Button variant="ghost" size="icon" aria-label="Previous page" title="Previous page"
              disabled={locked || pageIndex === 0} onClick={() => focusPage(pageIndex - 1, chosen.size > 1)}><ChevronLeft aria-hidden /></Button>
            <output aria-label="Current page">{pageIndex + 1} / {pages.length}</output>
            <Button variant="ghost" size="icon" aria-label="Next page" title="Next page"
              disabled={locked || pageIndex + 1 === pages.length} onClick={() => focusPage(pageIndex + 1, chosen.size > 1)}><ChevronRight aria-hidden /></Button>
          </div>
        </div>}
        {large && <Notice announce={false}>Large document. Thumbnails load as you scroll. Exports can take longer on this device.</Notice>}
        {work && !documents.lockedFile && !exporting && <JobProgress label="Open progress" update={work.progress} />}
        {ready && !canRender && <Notice variant="warning">Page previews are unavailable in this browser. You can still organize and export PDFs.</Notice>}
        {handle}
      </Card>

      <WorkspaceOptionsSidebar sidebars={sidebars} icon={pdfTools.get(encrypted && activeTool !== 'unlock' ? 'unlock' : activeTool).icon}>
        <div className="pdf-settings" ref={settings}>
          <ToolPanel registry={pdfTools} disabled={locked} allowedTools={encrypted ? encryptedTools : undefined} selectedTool={activeTool}
            actionProgress={exporting?.origin === 'tool' ? jobFeedback : undefined}
            navigation={{ container: toolList, groups: toolGroups, label: 'PDF tools', onActivate: openOptions }} verticalLayout="(width >= 840px)"
            emptyContext={{ activeId: '', pages: [], selected: [], documents: [], mobile, canRender, metadata: null }}
            addFileHint="Add a PDF or image" onToolChange={id => {
            if (separateTool) {
              setSeparateTool(undefined);
              setDownload(undefined);
              setNotice(undefined);
            }
            setActiveTool(id);
            if ((id === 'watermark' || id === 'page-numbers') && ready && canRender) {
              focusPage(pageIndex);
              setView('single');
            }
          }}
            defaults={format ? { 'pdf-convert': { ...(pdfTools.get('pdf-convert').defaultOptions as object), format } } : undefined}
            session={selected && context ? {
              revision: selected.stack, context,
              initialOptions: { compress: saved.compression, metadata: metadata === undefined ? undefined : { value: metadata },
                'page-numbers': numbering?.options },
              onApply: command => { void useTool(command); },
            } : undefined} />
          {notice && separateTool === activeTool && <Notice variant={notice.type} onDismiss={() => setNotice(undefined)}
            onRetry={notice.retry}>{notice.text}</Notice>}
          {download?.tool === activeTool && <ExportDownload download={download} />}
          {missingText && selected && activeTool === 'pdf-convert' && <div className="tool-feedback">
            <Notice onDismiss={() => setMissingText(undefined)}>
              <p>{missingText.pages.length === 1 ? 'Page' : 'Pages'} {missingText.pages.slice(0, 8).join(', ')}
                {missingText.pages.length > 8 && ` and ${missingText.pages.length - 8} more`}
                {missingText.pages.length === 1 ? ' has' : ' have'} no extractable text. Run OCR before converting to include their text.</p>
              <Button variant="outline" onClick={() => {
                setActiveTool('ocr');
                requestAnimationFrame(() => toolList?.querySelector<HTMLButtonElement>('[role=tab][aria-selected=true]')?.focus());
              }}>Set up OCR</Button>{' '}
              <Button variant="outline" onClick={() => void startExport(selected, 'tool', { text: {
                kind: 'conversion', options: { ...missingText.options, allowMissing: true },
              } })}>Export without OCR</Button>
            </Notice>
          </div>}
        </div>
      </WorkspaceOptionsSidebar>
      <div className="workspace-files-row">
        <FilesStrip visibility={visibility} listRef={fileStrip} layout="grid" locked={locked} onAdd={() => picker.current?.click()} addText="Add file" addLabel="Add more PDFs or images"
          empty="Added PDFs and images appear here." externalTarget={dragTarget && openFiles.some(file => file.id === dragTarget && !file.image && !file.protected && file.id !== activeId) ? dragTarget : undefined}
          onMove={(id, index) => {
            documents.move(id, index);
            clearOutput();
            if (index >= 0 && index < entries.length) setAnnouncement(`Moved file to position ${index + 1}.`);
          }}
          announcement={announcement} tiles={entries.map(entry => {
            const file = loadedFiles.find(file => file.id === entry.id);
            const count = file?.pages.length ?? 0;
            const cover = file?.pages[0];
            const thumbnail = entry.stack.cursor === 0 ? entry.thumbnail : undefined;
            const index = entries.indexOf(entry);
            const processing = exporting?.id === entry.id || work?.id === entry.id;
            const details = exporting?.id === entry.id ? exporting.ocr ? 'OCR in progress…' : 'Exporting…' : processing ? 'Opening…'
              : entry.status === 'ready' ? pageCount(count) : entry.status === 'locked' ? 'Password required'
                : entry.status === 'queued' ? 'Queued' : 'Could not open';
            return {
              id: entry.id, name: documentName(entry), baseName: documentBaseName(entry), extension: '.pdf',
              thumbnail,
              fallbackIcon: file?.image ? undefined : FileText,
              thumbnailContent: !thumbnail && cover && canRender
                ? <PdfFileThumbnail key={pageRenderKey(cover)} page={cover} render={documents.render} /> : undefined,
              accent: 'green' as const, menuOnly: true, selected: entry.id === activeId, details,
              estimatedBytes: fileEstimates.get(entry.id)?.bytes ?? undefined, originalBytes: entry.stack.original.size || undefined,
              edited: hasUnexportedEdits(entry.stack, entry.exported?.stack),
              processing, error: entry.error, disabled: locked, ready: entry.status === 'ready',
              onRetry: entry.error ? () => documents.setEntry(entry.id, { status: 'queued', error: undefined }) : undefined,
              onSelect: () => selectFile(entry), onRemove: () => {
                const next = entries[index + 1] ?? entries[index - 1];
                documents.remove(entry.id);
                clearOutput();
                setAnnouncement(`Removed ${documentName(entry)}.`);
                requestAnimationFrame(() => {
                  const target = next && fileStrip.current?.querySelector<HTMLButtonElement>(`[data-file-id="${next.id}"] .select-file`);
                  (target || emptyPicker.current)?.focus();
                });
              },
              onRename: name => {
                documents.setEntry(entry.id, { baseName: name });
                clearOutput();
                setAnnouncement(`Renamed to ${name}.pdf.`);
              },
              exportProgress: exporting?.origin === 'file' && exporting.id === entry.id ? jobFeedback : undefined,
              exportDownload: download?.file === entry.id ? <ExportDownload download={download} /> : undefined,
              onDownload: () => void startExport(entry, 'file'),
            };
          })} />
        <WorkspaceCard title="Export" area="export">
          <div className="export-content">
            <ExportSummary detail={ready ? `PDF · ${pageCount(pages.length)}` : undefined}
              bytes={summary?.bytes ?? undefined} exact={summary?.exact} unavailable={summary?.bytes === null}
              files={exportable.map(entry => fileEstimates.get(entry.id)?.bytes)} />
            <DisabledOptions reason={!ready ? 'Add a file to export' : encrypted ? 'Unlock this PDF to change export settings.' : locked ? 'Wait for the current operation to finish.' : undefined}>
              <OptionCheckbox className="pdf-checkbox" tip={pdfOptionTips.export.metadata} checked={strip} onChange={event => {
                  setStrip(event.target.checked);
                  clearOutput();
                }} />
              {(!ready || containsHighlights || containsEditorPages) && <OptionField className="field pdf-field" tip={pdfOptionTips.export.annotations}>
                <Select value={editableHighlights ? 'editable' : 'flatten'} onValueChange={selection => {
                  setEditableHighlights(selection === 'editable');
                  clearOutput();
                }}><SelectOption value="flatten">Flatten everything</SelectOption><SelectOption value="editable">Keep annotations editable</SelectOption></Select>
              </OptionField>}
              {(!ready || containsForms && !appliedRedactions) && <OptionCheckbox className="pdf-checkbox" tip={pdfOptionTips.export.flatten}
                checked={flattenFields} onChange={event => {
                  setFlattenFields(event.target.checked);
                  clearOutput();
                }} />}
            </DisabledOptions>
            {ready && selected && <>
              {containsForms && appliedRedactions && <p className="section-note">Secure redaction keeps filled values visible and makes form fields non-editable.</p>}
              {protectedPdf && <Notice variant="warning" announce={false}>Unlock this PDF to make further edits or change export settings.</Notice>}
              {containsEncrypted && !protectedPdf && <Notice variant="warning" announce={false}>The exported PDF will open without a password.</Notice>}
              {appliedRedactions && !editing && <Notice variant="warning" announce={false}>{redactionWarning}</Notice>}
              {appliedRedactions && mobile && <p className="section-note">Redacted pages are limited to 16 MP and 8,192 pixels per side on mobile.</p>}
            </>}
            {exporting?.origin === 'card' && jobFeedback ? <InlineWorkspaceProgress job={jobFeedback} /> :
              <div className="export-buttons">
                <Button disabled={locked} disabledReason={!ready ? 'Add a file to export' : undefined}
                  onClick={() => { if (selected && ready) void startExport(selected, 'card'); }}><ArrowDownToLine aria-hidden /> Export PDF</Button>
                {exportable.length > 1 && <Button variant="outline" disabled={locked} onClick={() => void startZip()}>
                  <Archive aria-hidden /> Export ZIP
                </Button>}
              </div>}
            {notice && !separateTool && <Notice variant={notice.type} onDismiss={() => setNotice(undefined)} onRetry={notice.retry}>{notice.text}</Notice>}
            {download?.pdf && !download.file && !download.tool && <p className="section-note pdf-size-result" role="status" aria-label="PDF size result">
              {download.compression ? compressionSummary(download.compression.before, download.compression.after)
                : `${formatBytes(download.originalBytes ?? download.blob.size)} → ${formatBytes(download.blob.size)}`}
            </p>}
            {!download?.file && !download?.tool && <ExportDownload download={download} />}
          </div>
        </WorkspaceCard>
      </div>

      <PasswordDialog name={documents.lockedFile && documentName(documents.lockedFile)} error={documents.passwordError}
        unlocking={documents.unlocking} progress={work?.id === documents.lockedFile?.id ? work?.progress : undefined}
        onClose={documents.closePassword} onUnlock={password => void documents.unlock(password)} />
      {mergeHistory.toast(locked || Boolean(documents.lockedFile), () => {
        setSelection(undefined);
        setView('grid');
        clearOutput();
      })}
    </WorkspaceShell>
    </div>
  );
}

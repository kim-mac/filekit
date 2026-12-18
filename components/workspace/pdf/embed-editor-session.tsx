import { trackExport } from '@/lib/analytics/client';
import { AnnotationLayer, useAnnotation, useAnnotationEvent, useAnnotationState, type AnnotationPatch, type StampInput } from '@embedpdf/react/annotation';
import { FormLayer, useForm, useFormEvent, useFormState, type FormFieldRef } from '@embedpdf/react/form';
import { useHistory, useHistoryState } from '@embedpdf/react/history';
import { useInteraction, useInteractionState } from '@embedpdf/react/interaction';
import { useRedaction, useRedactionState } from '@embedpdf/react/redaction';
import { RenderLayer, usePictureState } from '@embedpdf/react/render';
import { useCapability, useDocuments, useKernel, usePage, usePageList, type PageRef } from '@embedpdf/react/runtime';
import { SearchLayer, useSearch, useSearchState } from '@embedpdf/react/search';
import { copySelection, SelectionClipboard, SelectionHandles, SelectionLayer, SelectionMenu, useSelection } from '@embedpdf/react/selection';
import { Stage, useScrollMetrics, useStage, useStageState, type StageTokenProp } from '@embedpdf/react/stage';
import { Dialog, Popover } from 'radix-ui';
import { ArrowDownToLine, ChevronLeft, ChevronRight, FileText, LayoutGrid, List, Minus, PanelLeft, Plus, Redo2, ScanLine, Settings2, Square, Undo2, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ToolProgress } from '../../../lib/core/contracts';
import { formatBytes } from '../../../lib/tools/image/size-estimate';
import { editorPageLineage, imagePage } from '../../../lib/tools/pdf/pages';
import { flattenEditorAnnotations } from '../../../lib/tools/pdf/embed-engine';
import type { FormSpot } from '../../../lib/tools/pdf/form-spots';
import { mapImageMask, type PageSize } from '../../../lib/tools/pdf/layout';
import type { Overlay, Point } from '../../../lib/tools/pdf/overlay';
import type { PdfWorkerClient } from '../../../lib/workers/pdf/client';
import { Button } from '../../ui/button';
import { Notice } from '../../ui/notice';
import { ScrollArea } from '../../ui/scroll-area';
import { Select, SelectOption } from '../../ui/select';
import { OptionCheckbox } from '../../ui/option-tip';
import { pdfOptionTips } from '../../../lib/tools/pdf/option-tips';
import { ExportDownload } from '../export-feedback';
import { InlineWorkspaceProgress, WorkspacePreviewProgress, WorkspaceProgress } from '../workspace-progress';
import { thumbnailsToken, type EditorProps } from './embed-editor';
import { compactQuery, EditorToolBar, IconButton, type EditorPanel } from './embed-editor-toolbar';
import { EditorProperties } from './embed-editor-properties';
import { SignField, formFieldControls, signatureFieldsToken } from './embed-editor-form-fields';
import { FormTypingLayer, formTextOverflow, isFormText, useEditorFormTyping, type FormTyping, type Placement } from './embed-editor-form-typing';
import { documentBaseName } from './use-pdf-documents';
import styles from './embed-editor.module.css';

const nudgeDirection = new Map([
  ['ArrowLeft', [-1, 0]], ['ArrowRight', [1, 0]], ['ArrowUp', [0, -1]], ['ArrowDown', [0, 1]],
] as const);
const formTextHandles = { Handle: () => null, RotationHandle: () => null };

function EditorPage({ index, place, type, typing, spots, focusPage }: {
  index: number; place?: (page: PageRef, center: Point, rotation: number) => void;
  type?: (placement: Placement) => void;
  typing: FormTyping; spots: readonly FormSpot[]; focusPage: () => void;
}) {
  const picture = usePictureState();
  const selectedFormText = useAnnotationState(state => isFormText(state.selected[0]));
  const page = usePage();
  const gesture = useRef<AbortController>(undefined);
  const placing = Boolean(place || type);
  function typeAt(point: Point, spot?: FormSpot) {
    const { transform, ref } = page;
    type?.({
      page: ref, point, spot, turn: -transform.rotation,
      width: transform.contentWidth / transform.viewScale, height: transform.contentHeight / transform.viewScale,
    });
  }
  useEffect(() => () => gesture.current?.abort(), []);
  useEffect(() => { if (!placing) gesture.current?.abort(); }, [placing]);
  return <div data-editor-page={index + 1} className={styles.paper} data-placement={placing}
    onPointerDownCapture={event => {
      if (!placing || event.button !== 0 || !event.isPrimary ||
        (event.target instanceof Element && event.target.closest('[data-filekit-placement-control]'))) return;
      gesture.current?.abort();
      const controller = new AbortController();
      gesture.current = controller;
      const { pointerId, clientX, clientY } = event;
      const options = { capture: true, signal: controller.signal };
      window.addEventListener('pointerdown', next => {
        if (next.pointerId !== pointerId) controller.abort();
      }, options);
      window.addEventListener('pointercancel', next => {
        if (next.pointerId === pointerId) controller.abort();
      }, options);
      window.addEventListener('pointerup', next => {
        if (next.pointerId !== pointerId) return;
        controller.abort();
        if (Math.hypot(next.clientX - clientX, next.clientY - clientY) <= 8) {
          const point = page.toPagePoint(next.clientX, next.clientY);
          if (place) place(page.ref, point, -page.transform.rotation);
          else typeAt(point);
        }
      }, options);
    }}>
    <RenderLayer />
    <SearchLayer />
    <SelectionLayer />
    <AnnotationLayer components={typing.enabled && selectedFormText ? formTextHandles : undefined} />
    <FormLayer controls={formFieldControls} />
    <FormTypingLayer typing={typing} spots={spots} focusPage={focusPage} place={spot => typeAt(spot.box, spot)} />
    {picture.slow && picture.status === 'loading' && <span className={styles.pageLoading}>Rendering page {index + 1}…</span>}
  </div>;
}

function ThumbnailRail({ count, current, jump }: { count: number; current: number; jump: (index: number) => void }) {
  const rail = useStage(thumbnailsToken);
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const listPage = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (view === 'grid' && !rail.isPageVisible(current)) rail.goToPage(current, { behavior: 'instant' });
    if (view === 'list') listPage.current?.scrollIntoView({ block: 'nearest' });
  }, [current, rail, view]);
  return <nav aria-label="Page thumbnails" className={styles.thumbnails}>
    <div className={styles.thumbHeader}><h2>Pages</h2>
      <IconButton label="Thumbnail grid" icon={LayoutGrid} aria-pressed={view === 'grid'} onClick={() => setView('grid')} />
      <IconButton label="Page list" icon={List} aria-pressed={view === 'list'} onClick={() => setView('list')} />
    </div>
    {view === 'grid' ? <div className={styles.thumbStage}>
      <Stage token={thumbnailsToken} className={styles.stage}
        pageChrome={page => <button type="button" className={styles.thumbButton}
          aria-label={`Go to page ${page.pageIndex + 1}`} aria-current={current === page.pageIndex ? 'page' : undefined}
          onClick={() => jump(page.pageIndex)}><span>{page.pageIndex + 1}</span></button>}>
        {() => <RenderLayer thumbnail />}
      </Stage>
      <StageScrollArea axis="y" token={thumbnailsToken} />
    </div> : <ScrollArea className={styles.thumbStage}><ol className={styles.thumbList}>
      {Array.from({ length: count }, (_, index) => <li key={index}>
        <Button ref={current === index ? listPage : undefined} variant="ghost" aria-current={current === index ? 'page' : undefined}
          aria-label={`Go to page ${index + 1}`} onClick={() => jump(index)}>Page {index + 1}</Button>
      </li>)}
    </ol></ScrollArea>}
  </nav>;
}

function StageScrollArea({ axis, token }: { axis: 'x' | 'y'; token?: StageTokenProp }) {
  const stage = useStage(token);
  const metrics = useScrollMetrics(token);
  const viewport = useRef<HTMLDivElement>(null);
  const synchronized = useRef<number>(undefined);
  const vertical = axis === 'y';
  const position = vertical ? metrics.scrollTop : metrics.scrollLeft;
  useLayoutEffect(() => {
    const area = viewport.current;
    if (!area) return;
    const property = vertical ? 'scrollTop' : 'scrollLeft';
    if (Math.abs(area[property] - position) >= 1) {
      area[property] = position;
      synchronized.current = area[property];
    }
  }, [vertical, position, metrics.scrollHeight, metrics.scrollWidth]);

  // The stage virtualizes page surfaces. The spacer mirrors its document
  // extent so the shared scrollbar can drive the stage without mounting pages.
  return <ScrollArea className={styles.stageScroll} direction={vertical ? 'vertical' : 'horizontal'} style={{ position: 'absolute' }} viewport={{
    ref: viewport, tabIndex: -1,
    onScroll(event) {
      const offset = vertical ? event.currentTarget.scrollTop : event.currentTarget.scrollLeft;
      if (offset !== synchronized.current) stage.scrollTo(vertical ? { top: offset } : { left: offset });
      synchronized.current = undefined;
    },
  }}>
    <div aria-hidden style={vertical ? { height: metrics.scrollHeight } : { width: metrics.scrollWidth, height: 1 }} />
  </ScrollArea>;
}

export function EditorSession({ entry, pages, sources, initialPage, editPreset, embedded, mobile, prepareImage, onCheckpoint, onDone, worker, source }: EditorProps & {
  worker: PdfWorkerClient; source: Blob;
}) {
  const documents = useDocuments();
  const { engine } = useKernel();
  const editorPages = usePageList();
  const stage = useStage();
  const current = useStageState(state => state.currentPageIndex);
  const zoom = useStageState(state => state.zoomLevel);
  const zoomMode = useStageState(state => state.zoomMode);
  const annotation = useAnnotation();
  const selection = useAnnotationState(state => state.selected);
  const annotationStatus = useAnnotationState(state => state.status);
  const interaction = useInteraction();
  const activeTool = useInteractionState(state => state.activeToolId) ?? 'pointer';
  const history = useHistory();
  const { canUndo, canRedo } = useHistoryState();
  const redaction = useRedaction();
  const pending = useRedactionState(state => state.pendingCount);
  const form = useForm();
  const { fields, status: formStatus, formKind } = useFormState();
  const signatureFields = useCapability(signatureFieldsToken);
  const search = useSearch();
  const searchState = useSearchState();
  const textSelection = useSelection();
  const [rail, setRail] = useState(!mobile);
  const [panel, setPanel] = useState<EditorPanel | undefined>(editPreset === 'signature' || editPreset === 'forms' ? editPreset : undefined);
  const [find, setFind] = useState(false);
  const [query, setQuery] = useState('');
  const [flatten, setFlatten] = useState(editPreset === 'flatten');
  const [editable, setEditable] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [status, setStatus] = useState<{ error?: boolean; text: string }>();
  const [busy, setBusy] = useState('');
  const [saving, setSaving] = useState<{ exit: boolean; update: ToolProgress; controller: AbortController }>();
  const [output, setOutput] = useState<Blob>();
  const [stamp, setStamp] = useState<StampInput>();
  const [signatureTarget, setSignatureTarget] = useState<FormFieldRef>();
  const [repairing, setRepairing] = useState(false);
  const [spotSource, setSpotSource] = useState(source);
  const repaired = useRef(false);
  const needsRepair = !repaired.current && fields.some(field => field.origin === 'recovered');
  const searchInput = useRef<HTMLInputElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const dirty = useRef(false);
  const applied = useRef(new Set<number>());
  const redactionFailed = useRef(false);
  const sanitized = useRef<Blob>(undefined);
  const job = useRef(false);
  const alive = useRef(true);
  const insertGeneration = useRef(0);
  const typing = useEditorFormTyping(spotSource, worker, panel === 'type-on-form', current, run);

  useEffect(() => {
    alive.current = true;
    viewport.current?.focus();
    if (initialPage > 0) stage.goToPage(initialPage, { behavior: 'instant' });
    return () => { alive.current = false; };
  }, [initialPage, stage]);

  const [openAnnotate] = useState(() => editPreset === 'annotate' && !window.matchMedia(compactQuery).matches);
  const presetApplied = useRef(false);
  useEffect(() => {
    if (presetApplied.current || openAnnotate) return;
    if (editPreset === 'free-text' || editPreset === 'highlight' || editPreset === 'annotate') {
      interaction.activateTool(editPreset === 'annotate' ? 'ink' : editPreset);
    }
    presetApplied.current = true;
  }, [editPreset, interaction, openAnnotate]);

  function changed() {
    dirty.current = true;
    sanitized.current = undefined;
    setOutput(undefined);
    setStatus(previous => previous?.text === formTextOverflow ? undefined : previous);
  }
  useAnnotationEvent(api => api.onCreated, changed);
  useAnnotationEvent(api => api.onUpdated, changed);
  useAnnotationEvent(api => api.onDeleted, changed);
  useAnnotationEvent(api => api.onReordered, changed);
  useAnnotationEvent(api => api.onWriteFailed, () => setStatus({ error: true, text: 'Could not save this annotation. Try another tool or page.' }));
  useFormEvent(api => api.onValueChanged, changed);

  useEffect(() => {
    form.updateSettings({ fillable: panel === 'forms' ? ['text', 'checkbox', 'radio', 'combobox', 'listbox', 'signature'] : false });
  }, [form, panel]);

  useEffect(() => {
    if (!needsRepair || repaired.current) return;
    repaired.current = true;
    setRepairing(true);
    void form.repair({ bakeAppearances: true }).then(result => {
      if (result.fieldsLinked || result.widgetsLinked || result.acroformCreated || result.appearancesBaked) changed();
    }, () => setStatus({ error: true, text: 'Could not repair these form fields. Try Type on form to fill the page.' }))
      .finally(() => setRepairing(false));
  }, [form, needsRepair]);

  function reportError(cause: unknown, error: string) {
    if (alive.current) setStatus({ error: true, text: cause instanceof Error && cause.message === formTextOverflow ? cause.message : error });
  }

  function run(action: () => Promise<unknown>, error: string) {
    void action().catch(cause => reportError(cause, error));
  }

  function focusPage() {
    viewport.current?.focus({ preventScroll: true });
  }

  function activate(tool: string, nextPanel?: EditorPanel) {
    if (typing.hasOverflow()) {
      reportError(new Error(formTextOverflow), formTextOverflow);
      return;
    }
    insertGeneration.current++;
    setStamp(undefined);
    setSignatureTarget(undefined);
    run(() => typing.finish(), 'Could not save the text entry.');
    if (tool !== activeTool || nextPanel !== panel) annotation.selection.clear();
    interaction.activateTool(tool);
    setPanel(nextPanel);
    setStatus(undefined);
    focusPage();
  }

  function openSearch() {
    setFind(true);
    requestAnimationFrame(() => searchInput.current?.focus());
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented || job.current || event.altKey || confirm) return;
      const key = event.key.toLowerCase();
      // The tip's dismiss handler runs on document capture, after this listener.
      if (key === 'escape' && document.querySelector('[data-option-tip-open]')) return;
      const shortcut = event.ctrlKey || event.metaKey;
      if (shortcut && key === 'f') {
        event.preventDefault();
        openSearch();
        return;
      }
      if (event.target instanceof Element) {
        if (event.target.closest('[role=dialog], [role=menu]')) return;
        if (event.target.closest('[data-form-text-box]') && (key.startsWith('arrow') || key === 'enter' || key === 'escape')) return;
        if (event.target.closest('input, select, textarea, [role=combobox], [role=listbox], [contenteditable=true]') && !(key === 'escape' && find)) return;
      }
      let action: (() => void) | undefined;
      if (shortcut) {
        if (key === 'z') action = () => event.shiftKey ? history.redo() : history.undo();
      } else if (key === 'v' || key === 'h' || key === 't') {
        action = () => activate(key === 'v' ? 'pointer' : key === 'h' ? 'pan' : 'free-text');
      } else if (key === 'escape') {
        action = () => {
          if (find) { setFind(false); search.clear(); }
          annotation.cancel();
          annotation.selection.clear();
          activate('pointer');
        };
      } else if (key === 'delete' || key === 'backspace') {
        if (selection.length) action = () => run(() => annotation.selection.delete(), 'Could not delete the selected object.');
      } else {
        const direction = nudgeDirection.get(event.key as Parameters<typeof nudgeDirection.get>[0]);
        if (direction && selection.some(item => annotation.isMovable(item.ref))) action = () => {
          const step = event.shiftKey ? 10 : 1;
          run(() => annotation.selection.update(item => annotation.isMovable(item.ref) ? {
            rect: { ...item.rect, x: item.rect.x + direction[0] * step, y: item.rect.y + direction[1] * step },
          } : {}), 'Could not move the selected object.');
        };
      }
      if (action) { event.preventDefault(); event.stopPropagation(); action(); }
    }
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  async function perform(message: string, action: () => Promise<void>, error: string) {
    if (job.current) return;
    job.current = true;
    setBusy(message);
    setStatus(undefined);
    try {
      await action();
    } catch (cause) {
      reportError(cause, error);
    } finally {
      job.current = false;
      if (alive.current) setBusy('');
    }
  }

  async function bytesForWorkspace(signal?: AbortSignal) {
    if (sanitized.current && !documents.get()?.hasUnsavedChanges) return sanitized.current;
    const bytes = await documents.download(undefined, { mode: 'rewrite', signal });
    signal?.throwIfAborted();
    if (redaction.getPendingCount()) throw new Error('Redaction marks are still pending.');
    const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
    if (!applied.current.size) return blob;
    const result = await worker.sanitizeEditorPdf(blob, [...applied.current]);
    signal?.throwIfAborted();
    sanitized.current = result;
    return result;
  }

  function saveDocument(exit: boolean) {
    if (job.current || annotationStatus === 'loading') return;
    if (redaction.getPendingCount()) {
      setStatus({ error: true, text: 'Apply or remove the marked redactions before continuing.' });
      return;
    }
    if (redactionFailed.current) {
      setStatus({ error: true, text: 'Some redactions could not be verified. Mark and apply those areas again before continuing.' });
      return;
    }
    setOutput(undefined);
    const controller = new AbortController();
    const { signal } = controller;
    const message = exit ? 'Saving PDF edits' : 'Preparing PDF download';
    const report = (update: ToolProgress) => {
      if (alive.current && !signal.aborted) setSaving({ exit, update, controller });
    };
    report({ message, step: 1, totalSteps: 3 });
    void perform(message, async () => {
      try {
        await typing.finish();
        signal.throwIfAborted();
        await annotation.text.end();
        signal.throwIfAborted();
        if (exit) {
          if (dirty.current || documents.get()?.hasUnsavedChanges) {
            const checkpoint = await bytesForWorkspace(signal);
            signal.throwIfAborted();
            onCheckpoint(checkpoint, form.list().length > 0);
          }
          onDone(current);
          return;
        }
        let blob = await bytesForWorkspace(signal);
        signal.throwIfAborted();
        if (flatten && form.list().length) {
          const id = 'editor-output';
          const result = await worker.export({
            sources: { [id]: blob }, primary: id, baseName: documentBaseName(entry), strip: false,
            initial: pages.map((page, index) => ({ id: page.id, kind: 'pdf', source: id, index, rotation: 0 })),
            commands: [], groups: [pages.map((_, index) => index)], flattenFields: true, mobile,
          }, update => report({ ...update, fraction: (update.fraction ?? (update.step - 1) / update.totalSteps) / 3 + 1 / 3 }));
          blob = result.blob;
        }
        signal.throwIfAborted();
        if (annotation.list().length) {
          report({ message: 'Preparing annotations', step: 3, totalSteps: 3 });
          blob = await flattenEditorAnnotations(blob, engine, editable, signal);
        }
        signal.throwIfAborted();
        if (alive.current) {
          trackExport('pdf', 'edit', entry.stack.original.name, outputName);
          setOutput(blob);
        }
      } catch (error) {
        if (!signal.aborted) throw error;
        if (alive.current) setStatus({ text: exit ? 'Saving edits canceled.' : 'Export canceled.' });
      } finally {
        if (alive.current) setSaving(undefined);
      }
    }, exit ? 'Could not save the PDF edits. Try again.' : 'Could not prepare the PDF download. Try again.');
  }

  function applyRedactions() {
    setConfirm(false);
    setOutput(undefined);
    void perform('Applying redactions…', async () => {
      await typing.finish();
      const marks = [...redaction.listPending()];
      const keys = pages.map(editorPageLineage);
      const existing = new Set(marks.map(mark => JSON.stringify([mark.pageIndex, mark.bounds])));
      const imageSizes = new Map<string, PageSize>();
      for (const mark of marks) {
        const origin = keys[mark.pageIndex];
        if (!origin || origin.kind === 'blank') continue;
        for (const [index, key] of keys.entries()) {
          if (index === mark.pageIndex || key.kind === 'blank' || key.source !== origin.source) continue;
          let bounds = mark.bounds;
          if (key.kind === 'pdf' && origin.kind === 'pdf') {
            if (key.index !== origin.index) continue;
          } else if (key.kind === 'image' && origin.kind === 'image') {
            if (JSON.stringify(key.layout) !== JSON.stringify(origin.layout)) {
              let size = imageSizes.get(key.source);
              if (!size) {
                const blob = sources.get(key.source)?.blob;
                if (!blob) throw new Error('The original image could not be located for redaction.');
                size = await worker.size(imagePage(key.source), blob, mobile);
                imageSizes.set(key.source, size);
              }
              const mapped = mapImageMask(bounds, size, origin.layout, key.layout);
              if (!mapped) continue;
              bounds = mapped;
            }
          } else continue;
          const identity = JSON.stringify([index, bounds]);
          if (existing.has(identity)) continue;
          await redaction.markArea(index, bounds);
          existing.add(identity);
        }
      }
      const affected = [...new Set(redaction.listPending().map(mark => mark.pageIndex))];
      const result = await redaction.applyPages(affected);
      for (const index of affected) applied.current.add(index);
      changed();
      await annotation.refresh();
      if (result.results.length !== affected.length || result.results.some(item => item.status !== 'applied') || redaction.getPendingCount()) {
        redactionFailed.current = true;
        throw new Error('Some redactions could not be applied.');
      }
      redactionFailed.current = false;
      setSpotSource(await bytesForWorkspace());
      activate('pointer', 'redact');
      setStatus({ text: 'Redactions applied. Text outside the marked areas stays selectable.' });
    }, 'Could not finish securing this PDF. Apply or remove remaining marks and try again before sharing the file.');
  }

  async function stampAsset(object: Overlay) {
    let source: Blob;
    let size = { width: object.box.width, height: object.box.height };
    if ('image' in object) source = object.image;
    else {
      const border = Math.max(3, 'thickness' in object ? object.thickness : 0);
      size = { width: size.width + border * 2, height: size.height + border * 2 };
      source = (await worker.export({
        sources: {}, baseName: 'stamp', strip: true, commands: [], groups: [[0]],
        initial: [{ id: 'stamp', kind: 'blank', rotation: 0, size, objects: [{ ...object, box: { ...object.box, x: border, y: border } }] }],
      }, () => {})).blob;
    }
    return { source, size };
  }

  async function insert(object: Overlay, subject: string) {
    const generation = ++insertGeneration.current;
    if (signatureTarget && subject === 'Signature') {
      await perform('Placing signature…', async () => {
        const { source } = await stampAsset(object);
        await signatureFields.apply(signatureTarget, source);
        activate('pointer', 'forms');
        changed();
        setStatus({ text: 'Signature placed in the field.' });
      }, 'Could not place this signature in the field. Try again.');
      return;
    }
    const { source, size } = await stampAsset(object);
    if (!alive.current || generation !== insertGeneration.current) return;
    setStamp({
      source, subject, intrinsicSize: size,
      targetWidth: Math.min(subject === 'Signature' ? 155 : 110, size.width),
    });
    setPanel(undefined);
    viewport.current?.focus();
  }

  function place(page: PageRef, center: Point, rotation: number) {
    if (!stamp) return;
    void perform('Placing item…', async () => {
      await annotation.stamps.place(stamp, { page, center, rotation, select: true });
      setStamp(undefined);
    }, 'Could not place this item. Try another position on the page.');
  }

  async function addTextAtCenter() {
    const page = editorPages[current];
    if (page) typing.place({
      page: page.ref, point: { x: 32, y: 32 }, turn: -page.rotation, ...page.size,
    }, panel === 'type-on-form');
  }

  const selected = selection[0];
  const fillable = fields.filter(field => field.kind !== 'unknown' && field.kind !== 'pushbutton').length;
  const flat = panel === 'type-on-form';
  const allowProperties = !stamp && Boolean(selected || panel || annotation.tools.get(activeTool));
  const ready = annotationStatus !== 'loading' && formStatus !== 'loading' && !needsRepair && !repairing;
  const outputName = `${documentBaseName(entry)}.pdf`;
  const facts = `${pages.length} ${pages.length === 1 ? 'page' : 'pages'} · ${formatBytes(source.size)}`;
  const compactViewActions = [
    { label: 'Fit page', icon: Square, run: () => stage.fitPage() },
    { label: 'Fit width', icon: ScanLine, run: () => stage.fitWidth() },
    { label: 'Zoom out', icon: Minus, run: () => stage.zoomOut() },
    { label: 'Zoom in', icon: Plus, run: () => stage.zoomIn() },
    { label: 'Undo', icon: Undo2, disabled: !canUndo, run: () => history.undo() },
    { label: 'Redo', icon: Redo2, disabled: !canRedo, run: () => history.redo() },
  ];
  const saveJob = saving && {
    update: saving.update, label: saving.exit ? 'Tool progress' : 'Export progress',
    cancelLabel: saving.exit ? 'Cancel save' : 'Cancel export', cancel: () => {
      saving.controller.abort();
      worker.stop();
    },
  };
  return <WorkspaceProgress>
    <header className={styles.header}>
      <div className={styles.title}>
        <FileText size={22} aria-hidden />{embedded ? <h2>PDF Editor</h2> : <h1>PDF Editor</h1>}
        <div><span title={outputName}>{outputName}</span><small>{facts}</small></div>
      </div>
      <div className={styles.headerActions}>
        {saving?.exit && saveJob ? <InlineWorkspaceProgress job={saveJob} /> :
          <Button variant="outline" onClick={() => saveDocument(true)} disabled={Boolean(busy) || !ready}>Done editing</Button>}
        <Popover.Root>
          <Popover.Trigger asChild>
            <Button size="icon" variant="ghost" className={styles.iconButton} aria-label="Export options" title="Export options"><Settings2 aria-hidden /></Button>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content className={styles.menu} data-accent="green" sideOffset={6} align="end" collisionPadding={12} aria-label="PDF export options">
              <ScrollArea className="popover-scroll-area">
                <div className={styles.exportOptions}>
                  <OptionCheckbox className="pdf-checkbox" tip={pdfOptionTips.export.editable} checked={editable} disabled={Boolean(busy)}
                    onChange={event => { setEditable(event.target.checked); setOutput(undefined); }} />
                  {fields.length > 0 && <OptionCheckbox className="pdf-checkbox" tip={pdfOptionTips.export.flatten}
                    checked={flatten} disabled={Boolean(busy)}
                    onChange={event => { setFlatten(event.target.checked); setOutput(undefined); }} />}
                  {entry.details?.encrypted && <p>The exported PDF opens without a password.</p>}
                </div>
              </ScrollArea>
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
        {saving && !saving.exit && saveJob ? <InlineWorkspaceProgress job={saveJob} /> :
          <Button onClick={() => saveDocument(false)} disabled={Boolean(busy) || !ready}><ArrowDownToLine aria-hidden /> Export PDF</Button>}
      </div>
    </header>
    <div className={styles.bar}>
      <div className={styles.navigation} role="group" aria-label="Page view">
        <IconButton label="Page thumbnails" icon={PanelLeft} aria-expanded={rail} onClick={() => setRail(!rail)} />
        <IconButton label="Previous page" icon={ChevronLeft} disabled={current <= 0} onClick={() => stage.previousPage()} />
        <output className={styles.pageNumber} aria-label="Current page">{Math.max(0, current) + 1} / {pages.length}</output>
        <IconButton label="Next page" icon={ChevronRight} disabled={current + 1 >= pages.length} onClick={() => stage.nextPage()} />
        <div className={styles.expandedView}>
        <IconButton label="Zoom out" icon={Minus} onClick={() => stage.zoomOut()} />
        <Select aria-label="Page zoom" className={styles.zoom}
          value={zoomMode === 'fit-width' || zoomMode === 'fit-page' ? zoomMode : 'custom'}
          onValueChange={selection => {
            const mode = selection;
            if (mode === 'fit-width') stage.fitWidth();
            else if (mode === 'fit-page') stage.fitPage();
            else if (mode !== 'custom') stage.zoomTo(Number(mode));
          }}>
          <SelectOption value="custom">{Math.round(zoom * 100)}%</SelectOption>
          <SelectOption value="fit-width">Fit width</SelectOption><SelectOption value="fit-page">Fit page</SelectOption>
          {[.5, 1, 1.5, 2, 3].map(level => <SelectOption key={level} value={level}>{level * 100}%</SelectOption>)}
        </Select>
        <IconButton label="Zoom in" icon={Plus} onClick={() => stage.zoomIn()} />
        <span className={styles.divider} />
        <IconButton label="Undo" icon={Undo2} disabled={Boolean(busy) || !canUndo} onClick={() => history.undo()} />
        <IconButton label="Redo" icon={Redo2} disabled={Boolean(busy) || !canRedo} onClick={() => history.redo()} />
        </div>
      </div>
      <EditorToolBar openAnnotate={openAnnotate} tool={activeTool} panel={panel} disabled={Boolean(busy) || !ready} find={find}
        activate={activate} search={openSearch} compactViewActions={compactViewActions} />
    </div>
    {find && <form className={styles.search} role="search" onSubmit={event => {
      event.preventDefault();
      if (query === searchState.query?.text) search.nextHit();
      else run(async () => { await search.search({ text: query }); search.revealActiveHit(); }, 'Could not search this PDF.');
    }}>
      <input ref={searchInput} aria-label="Search document text" type="search" value={query} onChange={event => setQuery(event.target.value)} />
      <Button type="submit" variant="outline">Find</Button>
      <output aria-live="polite">{searchState.status === 'searching' ? 'Searching…' : searchState.query
        ? `${searchState.hitCount} ${searchState.hitCount === 1 ? 'match' : 'matches'}` : ''}</output>
      <IconButton label="Previous match" icon={ChevronLeft} disabled={!searchState.hitCount} onClick={() => search.previousHit()} />
      <IconButton label="Next match" icon={ChevronRight} disabled={!searchState.hitCount} onClick={() => search.nextHit()} />
      <IconButton label="Close search" icon={X} onClick={() => { setFind(false); search.clear(); viewport.current?.focus(); }} />
    </form>}
    <div className={styles.body} data-forms-panel={panel === 'forms' && fillable > 0}>
      <WorkspacePreviewProgress />
      {rail && <ThumbnailRail count={pages.length} current={current} jump={index => {
        stage.goToPage(index, { behavior: 'instant' });
        if (mobile) setRail(false);
        viewport.current?.focus();
      }} />}
      <div ref={viewport} tabIndex={0} role="region" aria-label="PDF pages" data-tool={activeTool}
        className={styles.viewport} aria-busy={Boolean(busy)} inert={Boolean(busy)}>
        <SelectionClipboard target={viewport}
          onRefused={() => setStatus({ error: true, text: 'This PDF restricts copying text.' })} />
        <SignField.Provider value={field => {
          activate('pointer', 'signature');
          setSignatureTarget(field);
        }}>
          <Stage className={styles.stage} overlay={<>
            {activeTool === 'pointer' && <>
              {mobile && <SelectionHandles />}
              {textSelection.canCopy() && <SelectionMenu>
                <Button type="button" variant="secondary" onPointerDown={event => event.stopPropagation()}
                  onClick={() => run(async () => {
                    if (await copySelection(textSelection)) setStatus({ text: 'Copied selected text.' });
                  }, 'Could not copy the selected text. Check your clipboard permissions.')}>Copy text</Button>
              </SelectionMenu>}
            </>}
          </>}>
            {page => <EditorPage index={page.pageIndex} place={stamp ? place : undefined}
              type={flat || activeTool === 'free-text' ? placement => typing.place(placement, flat) : undefined}
              typing={typing} spots={flat ? typing.pageSpots[page.pageIndex] ?? [] : []} focusPage={focusPage} />}
          </Stage>
        </SignField.Provider>
        <StageScrollArea axis="y" /><StageScrollArea axis="x" />
      </div>
      {allowProperties && <EditorProperties key={panel ?? (selected ? 'selection' : activeTool)} activeTool={activeTool} panel={panel} selected={selected} current={current}
        prepareImage={prepareImage} insert={insert} pending={pending} fields={fillable} xfa={formKind === 'xfa'} flatten={flatten}
        setFlatten={value => { setFlatten(value); setOutput(undefined); }} lock={Boolean(busy)} confirm={() => setConfirm(true)}
        close={() => activate('pointer')} addText={addTextAtCenter} typeOnForm={mark => {
          typing.setMark(mark ?? 'text');
          activate('pointer', 'type-on-form');
        }} typing={typing}
        run={run} update={(patch: AnnotationPatch) => run(() => annotation.selection.update(patch), 'Could not change the selected object.')} />}
    </div>
    <footer className={styles.footer}>
      <p>{flat ? 'Click a marker or anywhere on the page. Double-click a text box to edit it.' :
        'Editing existing PDF text isn’t supported. Add a text box to place new text.'}</p>
      {flat && typing.pending && <span role="status">Finding form spots…</span>}
      {flat && typing.failed && <span role="status">Form spots are unavailable. You can still type anywhere.</span>}
      {repairing && <span role="status">Preparing form fields…</span>}
      {stamp && <>
        <span role="status">Click or tap a page to place the item.</span>
        <Button variant="ghost" size="sm" disabled={Boolean(busy)} onClick={() => {
          const page = editorPages[current];
          if (page) place(page.ref, { x: page.size.width / 2, y: page.size.height / 2 }, -page.rotation);
        }}>Place on current page</Button>
      </>}
      {busy && !saving && <span role="status">{busy}</span>}
      <span className={styles.statusFacts}>{facts}</span>
      {output && <ExportDownload download={{ blob: output, name: outputName }} />}
    </footer>
    {status && <div className={styles.notice}><Notice variant={status.error ? 'error' : 'info'} onDismiss={() => setStatus(undefined)}>{status.text}</Notice></div>}
    <Dialog.Root open={confirm} onOpenChange={setConfirm}>
      <Dialog.Portal>
        <Dialog.Overlay className="pdf-dialog-overlay" />
        <Dialog.Content className="pdf-dialog" data-accent="green">
          <ScrollArea className="dialog-scroll-area">
            <Dialog.Title>Apply redactions?</Dialog.Title>
            <Dialog.Description>This permanently removes content in {pending === 1 ? 'the marked area' : `all ${pending} marked areas`}, including copies of those pages in this document. You can’t undo this in the editor.</Dialog.Description>
            <div className="pdf-actions">
              <Dialog.Close asChild><Button variant="outline">Cancel</Button></Dialog.Close>
              <Button onClick={applyRedactions}>Confirm redactions</Button>
            </div>
          </ScrollArea>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  </WorkspaceProgress>;
}

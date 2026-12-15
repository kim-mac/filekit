'use client';

import { annotationPlugin } from '@embedpdf/react/annotation';
import { formPlugin } from '@embedpdf/react/form';
import { historyPlugin } from '@embedpdf/react/history';
import { interactionPlugin } from '@embedpdf/react/interaction';
import { redactionPlugin } from '@embedpdf/react/redaction';
import { renderPlugin } from '@embedpdf/react/render';
import { createCapabilityToken, DocumentGate, Viewer } from '@embedpdf/react/runtime';
import { searchPlugin } from '@embedpdf/react/search';
import { selectionPlugin } from '@embedpdf/react/selection';
import { stagePlugin, type StageCapability } from '@embedpdf/react/stage';
import { useEffect, useRef, useState } from 'react';
import { createPdfEditorEngine } from '../../../lib/tools/pdf/embed-engine';
import { type PageRef } from '../../../lib/tools/pdf/pages';
import { PdfWorkerClient } from '../../../lib/workers/pdf/client';
import type { PdfWorkerApi } from '../../../lib/workers/pdf/types';
import type { LaunchProps } from '../../../lib/launch/workspace-launch';
import type { ToolProgress } from '../../../lib/core/contracts';
import { engineFailure } from '../../../lib/core/processing-error';
import { Button } from '../../ui/button';
import { JobProgress } from '../../ui/job-progress';
import { Notice } from '../../ui/notice';
import { TooltipProvider } from '../../ui/tooltip';
import { EditorSession } from './embed-editor-session';
import { signatureFieldsPlugin } from './embed-editor-form-fields';
import { documentBaseName, documentPrimary, type PdfEntry } from './use-pdf-documents';
import styles from './embed-editor.module.css';

export const thumbnailsToken = createCapabilityToken<StageCapability>('filekit-thumbnails');

const ink = { color: '#252525', strokeWidth: 2 };
const drawOnly = ['annotation-draw'];
const markupOnly = ['text-select'];
const plugins = [
  stagePlugin({ zoom: { mode: 'fit-page' }, maxZoom: 5, gap: 16, padding: 12 }),
  stagePlugin({
    id: 'filekit-thumbnails', token: thumbnailsToken, zoom: { mode: 'fit-width' },
    interaction: false, zoomGestures: false, padding: 10, gap: 8, pageFrame: { bottom: 28 }, responsive: [],
  }),
  renderPlugin(),
  interactionPlugin(),
  selectionPlugin(),
  historyPlugin(),
  annotationPlugin({
    editable: ['free-text', 'highlight', 'underline', 'strikeout', 'ink', 'square', 'circle', 'line', 'stamp', 'redact'],
    tools: [
      { id: 'square', enables: drawOnly, defaults: ink },
      { id: 'circle', enables: drawOnly, defaults: ink },
      { id: 'line', enables: drawOnly, defaults: ink },
      { id: 'arrow', extends: 'line', defaults: { ...ink, lineEndings: { start: 'none', end: 'closed-arrow' } } },
      { id: 'ink', enables: drawOnly, defaults: ink, ink: { groupStrokesMs: 0 } },
      { id: 'free-text', enables: [], defaults: { color: '#252525', strokeWidth: 0, fontFamily: 'lato', fontColor: '#252525', fontSize: 18 } },
      { id: 'highlight', enables: markupOnly },
      { id: 'underline', enables: markupOnly, defaults: { color: '#216795' } },
      { id: 'strikeout', enables: markupOnly, defaults: { color: '#252525' } },
      { id: 'redact', enables: drawOnly },
    ],
  }),
  redactionPlugin(),
  formPlugin({ validation: 'none', fillable: false }),
  signatureFieldsPlugin,
  searchPlugin(),
];

export interface EditorProps {
  entry: PdfEntry;
  pages: readonly PageRef[];
  initialPage: number;
  editPreset?: LaunchProps<'pdf'>['editPreset'];
  embedded?: boolean;
  sources: ReadonlyMap<string, { blob: Blob; pages: number }>;
  mobile: boolean;
  prepareImage: PdfWorkerApi['prepareImage'];
  onCheckpoint: (blob: Blob, forms: boolean) => void;
  onDone: (index: number) => void;
}

export function FocusedPdfEditor(props: EditorProps) {
  const [worker] = useState(() => new PdfWorkerClient());
  const initial = useRef(props).current;
  const [session, setSession] = useState<{ blob: Blob; engine: Awaited<ReturnType<typeof createPdfEditorEngine>> }>();
  const [progress, setProgress] = useState<ToolProgress>({ message: 'Preparing editor', step: 1, totalSteps: 2 });
  const [failure, setFailure] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const retry = () => {
    setSession(undefined);
    setFailure(undefined);
    setAttempt(value => value + 1);
  };
  const { blob, engine } = session ?? {};

  useEffect(() => {
    const { entry, pages, sources, mobile } = initial;
    const primary = documentPrimary(entry);
    const source = primary ? sources.get(primary) : undefined;
    const hasAllPages = source?.pages === pages.length && pages.every((page, index) => page.kind === 'pdf' && page.source === primary &&
      page.index === index && page.rotation === 0 && !page.objects?.length && !page.fields && !page.stamps?.length);
    let live = true;
    const controller = new AbortController();
    let editor: Awaited<ReturnType<typeof createPdfEditorEngine>> | undefined;
    async function prepare() {
      if (hasAllPages && source) return source.blob;
      const ids = new Set(primary ? [primary] : []);
      for (const page of pages) if (page.kind !== 'blank') ids.add(page.source);
      const result = await worker.export({
        sources: Object.fromEntries([...ids].map(id => [id, sources.get(id)!.blob])),
        primary, baseName: 'editor', strip: false, initial: pages, commands: [],
        groups: [pages.map((_, index) => index)], mobile, editableHighlights: true,
      }, update => { if (live) setProgress(update); });
      return result.blob;
    }
    void prepare().then(async sourceBlob => {
      controller.signal.throwIfAborted();
      setProgress({ message: 'Opening PDFium', step: 2, totalSteps: 2 });
      editor = await createPdfEditorEngine(controller.signal);
      if (live) setSession({ blob: sourceBlob, engine: editor });
      else await editor.destroy();
    }).catch(error => {
      if (live) setFailure(editorError(error));
    });
    return () => {
      live = false;
      controller.abort();
      worker.stop();
      void editor?.destroy().catch(error => console.warn('FileKit could not close PDFium', error));
    };
  }, [attempt, initial, worker]);

  const loading = <div className={styles.loading} role="status">Opening PDFium and document pages…</div>;
  function editorError(error?: unknown) {
    return engineFailure(error, 'PDF')?.message ?? 'Could not open this PDF for editing. Try again.';
  }
  const failed = (message: string) => <div className={styles.loading}><Notice variant="error" onRetry={retry}>{message}</Notice></div>;
  const back = <Button variant="outline" onClick={() => props.onDone(initial.initialPage)}>Done editing</Button>;
  const Frame = props.embedded ? 'div' : 'main';
  const Title = props.embedded ? 'h2' : 'h1';
  const header = <header className={styles.header}><Title>PDF editor</Title>{back}</header>;
  return <Frame className={styles.editorMain} data-accent="green">
    <section aria-label="PDF editor" className={styles.editor}>
      <TooltipProvider delayDuration={350}>
        {!blob && <>
          {header}
          {failure ? failed(failure) : <div className={styles.loading}><JobProgress label="Editor progress" update={progress} /></div>}
        </>}
        {blob && engine && <Viewer key={attempt} engine={engine.engine} plugins={plugins} accent="var(--accent)"
          fetch={() => Promise.reject(new Error('Open PDFs from this device.'))}
          initialDocuments={[{
            name: documentBaseName(initial.entry),
            source: async () => ({ kind: 'bytes', bytes: new Uint8Array(await blob.arrayBuffer()) }),
          }]}
          fallback={<>{header}{loading}</>}
          renderError={error => <>{header}{failed(editorError(error))}</>}>
          <DocumentGate fallback={<>{header}{loading}</>}
            error={() => <>{header}{failed(editorError())}</>}>
            <EditorSession {...initial} onCheckpoint={props.onCheckpoint} onDone={props.onDone} worker={worker} source={blob} />
          </DocumentGate>
        </Viewer>}
      </TooltipProvider>
    </section>
  </Frame>;
}

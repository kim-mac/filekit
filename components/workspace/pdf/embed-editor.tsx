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
import type { ToolProgress } from '../../../lib/core/contracts';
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
  sources: ReadonlyMap<string, { blob: Blob; pages: number }>;
  mobile: boolean;
  prepareImage: PdfWorkerApi['prepareImage'];
  onCheckpoint: (blob: Blob, forms: boolean) => void;
  onDone: (index: number) => void;
}

export function FocusedPdfEditor(props: EditorProps) {
  const [worker] = useState(() => new PdfWorkerClient());
  const initial = useRef(props).current;
  const [blob, setBlob] = useState<Blob>();
  const [progress, setProgress] = useState<ToolProgress>({ message: 'Preparing editor', step: 1, totalSteps: 2 });
  const [failure, setFailure] = useState(false);

  useEffect(() => {
    const { entry, pages, sources, mobile } = initial;
    const primary = documentPrimary(entry);
    const source = primary ? sources.get(primary) : undefined;
    const hasAllPages = source?.pages === pages.length && pages.every((page, index) => page.kind === 'pdf' && page.source === primary &&
      page.index === index && page.rotation === 0 && !page.objects?.length && !page.fields && !page.stamps?.length);
    let live = true;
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
    void prepare().then(result => { if (live) setBlob(result); }, () => { if (live) setFailure(true); });
    return () => { live = false; worker.stop(); };
  }, [initial, worker]);

  const loading = <div className={styles.loading} role="status">Opening PDFium and document pages…</div>;
  const failed = <div className={styles.loading}><Notice variant="error">Could not open this PDF for editing. Try reopening it from the workspace.</Notice></div>;
  const back = <Button variant="outline" onClick={() => props.onDone(initial.initialPage)}>Done editing</Button>;
  return <main className={styles.editorMain} data-accent="green">
    <section aria-label="PDF editor" className={styles.editor}>
      <TooltipProvider delayDuration={350}>
        {!blob && <>
          <header className={styles.header}><h1>PDF editor</h1>{back}</header>
          {failure ? failed : <div className={styles.loading}><JobProgress label="Editor progress" update={progress} /></div>}
        </>}
        {blob && <Viewer engine={createPdfEditorEngine} plugins={plugins} accent="var(--accent)"
          fetch={() => Promise.reject(new Error('Open PDFs from this device.'))}
          initialDocuments={[{
            name: documentBaseName(initial.entry),
            source: async () => ({ kind: 'bytes', bytes: new Uint8Array(await blob.arrayBuffer()) }),
          }]}
          fallback={<><header className={styles.header}><h1>PDF editor</h1>{back}</header>{loading}</>}
          renderError={() => <><header className={styles.header}><h1>PDF editor</h1>{back}</header>{failed}</>}>
          <DocumentGate fallback={<><header className={styles.header}><h1>PDF editor</h1>{back}</header>{loading}</>}
            error={() => <><header className={styles.header}><h1>PDF editor</h1>{back}</header>{failed}</>}>
            <EditorSession {...initial} onCheckpoint={props.onCheckpoint} onDone={props.onDone} worker={worker} source={blob} />
          </DocumentGate>
        </Viewer>}
      </TooltipProvider>
    </section>
  </main>;
}

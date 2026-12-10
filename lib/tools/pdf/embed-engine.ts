import { versionedAssetPath } from '../../pwa/asset-version.mjs';
import { localEngine, type Engine, type AnnotationRef, type PageRef } from '@embedpdf/engine';
import { loadStaticAsset } from '../../core/engine-loader.mjs';
import { startEngineWorker } from '../../workers/start-engine-worker';
import { flatFormSubject } from './form-spots';
import { fontFaces, textFonts } from './overlay';

const staticPdf = '/workers/pdf/';
export async function createPdfEditorEngine(signal?: AbortSignal) {
  const url = (name: string) => new URL(versionedAssetPath(staticPdf + name), window.location.origin).href;
  const read = (asset: string) => loadStaticAsset('PDF', new URL(asset, location.origin), { signal },
    { read: response => response.arrayBuffer() });
  const fontSpecs = textFonts.flatMap(key => {
    const font = fontFaces[key];
    return [
      { key, file: font.regular, familyName: font.label, weight: 400 },
      { key: `${key}-bold`, file: font.bold, familyName: font.label, weight: 700 },
    ];
  });
  const [wasmBinary, fonts] = await Promise.all([
    read(url('embedpdf-3.4.0.wasm')),
    Promise.all(fontSpecs.map(async ({ file, ...font }) => ({ ...font, data: await read(`/fonts/pdf/${file}`) }))),
  ]);
  const worker = await startEngineWorker('/workers/pdf/embedpdf-worker.js', 'PDF', signal);
  const engine = localEngine({ wasmBinary, worker, encoderWorker: url('encoder-worker.js'), fonts });
  return { engine, async destroy() {
    try { await engine.destroy(); }
    finally { worker.terminate(); }
  } };
}

const editorAnnotations = new Set(['free-text', 'ink', 'square', 'circle', 'line', 'stamp', 'highlight', 'underline', 'strikeout']);

export async function flattenEditorAnnotations(blob: Blob, existingEngine: Engine, keepEditable: boolean, signal: AbortSignal) {
  const bytes = await blob.arrayBuffer();
  signal.throwIfAborted();
  const document = await existingEngine.open({ kind: 'bytes', bytes }).abortWith(signal);
  try {
    const { annotations } = await document.annotations.list().abortWith(signal);
    const byPage = new Map<number, { page: PageRef; refs: AnnotationRef[] }>();
    for (const annotation of annotations) {
      const { page, ref, subtype } = annotation;
      if (!editorAnnotations.has(subtype) || keepEditable &&
        !('subject' in annotation && annotation.subject?.startsWith(flatFormSubject))) continue;
      if (!byPage.has(page.objectNumber)) byPage.set(page.objectNumber, { page, refs: [] });
      byPage.get(page.objectNumber)!.refs.push(ref);
    }
    if (!byPage.size) return blob;
    for (const { page, refs } of byPage.values()) {
      await document.page(page).annotations.flatten(refs, { usage: 'display' }).abortWith(signal);
    }
    const result = await document.download({ mode: 'rewrite' }).abortWith(signal);
    return new Blob([new Uint8Array(result)], { type: 'application/pdf' });
  } finally {
    await document.close().catch(error => { if (!signal.aborted) throw error; });
  }
}

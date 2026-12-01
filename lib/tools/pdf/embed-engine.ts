import { localEngine, type Engine, type AnnotationRef, type PageRef } from '@embedpdf/engine';
import { flatFormSubject } from './form-spots';
import { fontFaces, textFonts } from './overlay';

const staticPdf = '/workers/pdf/';
export function createPdfEditorEngine() {
  const url = (name: string) => new URL(staticPdf + name, window.location.origin).href;
  return localEngine({
    wasmUrl: url('embedpdf-3.4.0.wasm'),
    worker: url('embedpdf-worker.js'),
    encoderWorker: url('encoder-worker.js'),
    fonts: textFonts.flatMap(key => {
      const font = fontFaces[key];
      return [
        { key, url: `/fonts/pdf/${font.regular}`, family: font.label, weight: 400 },
        { key: `${key}-bold`, url: `/fonts/pdf/${font.bold}`, family: font.label, weight: 700 },
      ];
    }),
  });
}

const editorAnnotations = new Set(['free-text', 'ink', 'square', 'circle', 'line', 'stamp', 'highlight', 'underline', 'strikeout']);

export async function flattenEditorAnnotations(blob: Blob, existingEngine?: Engine, keepEditable = false) {
  const engine = existingEngine ?? createPdfEditorEngine();
  try {
    const document = await engine.open({ kind: 'bytes', bytes: await blob.arrayBuffer() });
    try {
      const { annotations } = await document.annotations.list();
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
        await document.page(page).annotations.flatten(refs, { usage: 'display' });
      }
      const bytes = await document.download({ mode: 'rewrite' });
      return new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
    } finally {
      await document.close();
    }
  } finally {
    if (!existingEngine) await engine.destroy();
  }
}

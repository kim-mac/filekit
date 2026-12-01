import { expose, releaseProxy } from 'comlink';
import { exportPdf } from './pdf/export';
import type { PdfWorkerApi, ReportPdfProgress } from './pdf/types';

let renderer: Promise<import('./pdf/render').PdfRenderer> | undefined;
let spotAnalyzer: Awaited<ReturnType<typeof import('./pdf/form-spot-document').openFormSpotDocument>> | undefined;
const getRenderer = () => renderer ??= import('./pdf/render').then(({ PdfRenderer }) => new PdfRenderer());

// A preview or intake owns the rendering surface and cache until it finishes.
let queue = Promise.resolve();
function serial<T>(run: () => Promise<T>) {
  const result = queue.then(run);
  queue = result.then(() => {}, () => {});
  return result;
}

async function reportUntilDone<T>(report: ReportPdfProgress, run: () => Promise<T>) {
  try {
    return await run();
  } finally {
    (report as ReportPdfProgress & { [releaseProxy]?: () => void })[releaseProxy]?.();
  }
}

expose({
  inspect: (id, file, kind, password, mobile, report) => serial(() => reportUntilDone(report, async () => {
    const render = await getRenderer();
    return render.inspect(id, file, kind, password, mobile, report);
  })),
  preview: (page, source, edge, mobile, showStamps) => serial(async () => {
    const render = await getRenderer();
    if (showStamps && page.stamps?.length) {
      const { writePdf } = await import('./pdf/write');
      const id = crypto.randomUUID();
      const sources = source && page.kind !== 'blank' ? { [page.source]: source } : {};
      const bytes = await writePdf(sources, [page], undefined, false, undefined, undefined, { rasterSource: true });
      const preview = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
      try {
        return await render.preview({ kind: 'pdf', id, source: id, index: 0, rotation: 0 }, preview, edge, mobile);
      } finally {
        await render.discard(id);
      }
    }
    return render.preview(page, source, edge, mobile);
  }),
  size: (page, source, mobile) => serial(async () => (await getRenderer()).size(page, source, mobile)),
  prepareImage: (blob, removeBackground) => serial(async () => (await import('./pdf/editor-image')).prepareImage(blob, removeBackground)),
  sanitizeEditorPdf: (blob, pages) => serial(async () => (await import('./pdf/write')).sanitizeEditorPdf(blob, pages)),
  setFormSpotSource: blob => serial(async () => {
    spotAnalyzer?.close();
    spotAnalyzer = undefined;
    const { openFormSpotDocument } = await import('./pdf/form-spot-document');
    spotAnalyzer = await openFormSpotDocument(new Uint8Array(await blob.arrayBuffer()), {
      wasmUrl: new URL('/workers/pdf/embedpdf-3.4.0.wasm', self.location.origin).href,
    });
  }),
  formSpots: index => serial(async () => spotAnalyzer?.spots(index) ?? []),
  estimateCompression: async (blob, options) => (await import('./pdf/compress')).estimateCompression(blob, options),
  metadata: async blob => (await import('./pdf/metadata')).readPdfMetadata(blob),
  retain: ids => serial(async () => { await (await renderer)?.retain(ids); }),
  export: (request, report, processPdf) => reportUntilDone(report, async () => {
    try {
      return await exportPdf(request, report, getRenderer, processPdf);
    } finally {
      request.security?.password.fill(0);
      (processPdf as typeof processPdf & { [releaseProxy]?: () => void })?.[releaseProxy]?.();
    }
  }),
} satisfies PdfWorkerApi);

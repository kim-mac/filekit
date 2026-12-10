import { versionedAssetPath } from '../pwa/asset-version.mjs';
import { expose, releaseProxy, transfer } from 'comlink';
import { estimatePdfBytes, exportPdf, exportPdfZip } from './pdf/export';
import type { PdfWorkerApi, ReportPdfProgress } from './pdf/types';

let renderer: Promise<import('./pdf/render').PdfRenderer> | undefined;
let spotAnalyzer: Awaited<ReturnType<typeof import('./pdf/form-spot-document').openFormSpotDocument>> | undefined;
const getRenderer = () => renderer ??= import('./pdf/render').then(({ PdfRenderer }) => new PdfRenderer(), error => {
  renderer = undefined;
  throw error;
});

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
  preview: (page, source, edge, mobile, includeEdits) => serial(async () => {
    const render = await getRenderer();
    const result = includeEdits && (page.stamps?.length || page.objects?.length || page.fields)
      ? await render.withSinglePagePdf(page, source, (ref, blob) => render.preview(ref, blob, edge, mobile))
      : await render.preview(page, source, edge, mobile);
    return 'pixels' in result ? transfer(result, [result.pixels.buffer]) : result;
  }),
  size: (page, source, mobile) => serial(async () => (await getRenderer()).size(page, source, mobile)),
  estimate: async (documents, sources) => documents.map(pages => estimatePdfBytes(pages, sources)),
  prepareImage: (blob, removeBackground) => serial(async () => (await import('./pdf/editor-image')).prepareImage(blob, removeBackground)),
  sanitizeEditorPdf: (blob, pages) => serial(async () => (await import('./pdf/write')).sanitizeEditorPdf(blob, pages)),
  setFormSpotSource: blob => serial(async () => {
    spotAnalyzer?.close();
    spotAnalyzer = undefined;
    const { openFormSpotDocument } = await import('./pdf/form-spot-document');
    spotAnalyzer = await openFormSpotDocument(new Uint8Array(await blob.arrayBuffer()), {
      wasmUrl: new URL(versionedAssetPath('/workers/pdf/embedpdf-3.4.0.wasm'), self.location.origin).href,
    });
  }),
  formSpots: index => serial(async () => spotAnalyzer?.spots(index) ?? []),
  estimateCompression: async (blob, options, report) => {
    try {
      const estimate = await (await import('./pdf/compress')).prepareCompressionTrials(blob);
      for (const [index, setting] of options.entries()) {
        const bytes = await estimate(setting).catch(() => undefined);
        await report(index, bytes);
      }
    } finally {
      (report as typeof report & { [releaseProxy]?: () => void })[releaseProxy]?.();
    }
  },
  metadata: async blob => (await import('./pdf/metadata')).readPdfMetadata(blob),
  retain: ids => serial(async () => { await (await renderer)?.retain(ids); }),
  processText: (request, operation, report, processPdf) => reportUntilDone(report, async () => {
    const commands = request.commands.filter(command => command.toolId !== 'compress');
    try {
      const preparation = request.originalPdf ? 0 : .15;
      const blob = request.originalPdf ?? (await exportPdf({
        ...request, commands, strip: false, flattenFields: false, editableHighlights: true,
      }, update => report({ ...update, fraction: preparation * update.step / update.totalSteps }), getRenderer)).blob;
      const reportText: ReportPdfProgress = update => report({ ...update,
        fraction: preparation + (1 - preparation) * (update.fraction ?? (update.step - 1) / update.totalSteps),
      });
      const count = request.groups[0].length;
      const render = await getRenderer();
      const mobile = request.mobile ?? false;
      if (operation.kind === 'ocr') {
        const { ocrPdf } = await import('./pdf/ocr');
        const result = await ocrPdf(blob, count, operation.options, mobile, render, reportText);
        if (!request.strip && !request.flattenFields && !processPdf) return { kind: 'ocr', result };
        report({ message: 'Applying PDF export settings', step: count, totalSteps: count, fraction: .98 });
        const { writePdf } = await import('./pdf/write');
        const { pdfPages } = await import('../tools/pdf/pages');
        const id = 'ocr-result';
        const bytes = await writePdf({ [id]: result.blob }, pdfPages(id, count), id, request.strip,
          undefined, undefined, { flattenFields: request.flattenFields });
        const output = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
        return { kind: 'ocr', result, download: processPdf ? await processPdf(output) : output };
      }
      const { convertPdf } = await import('./pdf/conversion');
      return { kind: 'conversion', ...await convertPdf(blob, count, operation.options, mobile, render, reportText) };
    } finally {
      (processPdf as typeof processPdf & { [releaseProxy]?: () => void })?.[releaseProxy]?.();
    }
  }),
  export: (request, report, processPdf) => reportUntilDone(report, async () => {
    try {
      return await exportPdf(request, report, getRenderer, processPdf);
    } finally {
      request.security?.password.fill(0);
      (processPdf as typeof processPdf & { [releaseProxy]?: () => void })?.[releaseProxy]?.();
    }
  }),
  exportZip: (requests, report, processPdf) => reportUntilDone(report, async () => {
    try {
      return await exportPdfZip(requests, report, getRenderer, processPdf);
    } finally {
      (processPdf as typeof processPdf & { [releaseProxy]?: () => void })?.[releaseProxy]?.();
    }
  }),
} satisfies PdfWorkerApi);

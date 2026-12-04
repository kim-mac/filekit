import { PDFDocument } from 'pdf-lib';
import { createWorker, OEM, PSM, type Worker as OcrEngine } from 'tesseract.js';
import { simd } from 'wasm-feature-detect';
import { loadEngine } from '../../core/engine-loader.mjs';
import type { OcrOptions } from '../../tools/pdf/ocr-convert';
import { loadOcrPacks, ocrAssetRoot } from './ocr-assets';
import { addOcrText, hasExtractableText, placeOcrLine, type PlacedOcrWord } from './ocr-text';
import type { PdfRenderer } from './render';
import type { ReportPdfProgress } from './types';

export interface OcrResult { blob: Blob; skipped: number; recognized: number; empty: number; limited: boolean }

export async function ocrPdf(blob: Blob, count: number, options: OcrOptions, mobile: boolean,
  renderer: PdfRenderer, report: ReportPdfProgress): Promise<OcrResult> {
  const id = crypto.randomUUID();
  const pending: number[] = [];
  const layers = new Map<number, PlacedOcrWord[]>();
  const engines = new Set<OcrEngine>();
  let limited = false;
  try {
    for (let index = 0; index < count; index++) {
      report({ message: `Page ${index + 1} of ${count} — checking for text`, step: index + 1, totalSteps: count,
        fraction: index / count * .1 });
      if (!options.allPages) {
        const page = await renderer.page(id, blob, index, mobile);
        const { items } = await page.getTextContent();
        if (hasExtractableText(items)) continue;
      }
      pending.push(index);
    }
    const skipped = count - pending.length;
    if (!pending.length) return { blob, skipped, recognized: 0, empty: 0, limited };
    // Open one PDF.js document before any concurrent render requests use it.
    if (options.allPages) await renderer.page(id, blob, pending[0], mobile);
    const { languages, orientation } = await loadOcrPacks(options, mobile, report);
    const corePath = new URL(`tesseract-core${await simd() ? '-simd' : ''}.js`, ocrAssetRoot()).href;
    const workerPath = new URL('tesseract-worker.js', ocrAssetRoot()).href;
    let next = 0;
    let completed = 0;
    let error: unknown;
    const current = new Map<number, number>();
    const concurrency = mobile ? 1 : Math.min(4, Math.max(2, Math.floor(navigator.hardwareConcurrency / 2) || 2));
    function progress(index: number, message: string) {
      const done = completed + [...current.values()].reduce((sum, value) => sum + value, 0);
      report({ message: `Page ${index + 1} of ${count} — ${message}`, step: index + 1, totalSteps: count,
        fraction: .1 + .85 * done / pending.length });
    }
    report({ message: 'Starting OCR engine', step: 1, totalSteps: count, fraction: .1 });
    async function run() {
      let index = -1;
      let last = -Infinity;
      const engine = await loadEngine('OCR', async () => {
        let rejectInit!: (reason: unknown) => void;
        const initError = new Promise<never>((_, reject) => { rejectInit = reject; });
        return Promise.race([createWorker(languages, OEM.LSTM_ONLY, {
          corePath, workerPath, langPath: ocrAssetRoot().href, workerBlobURL: false, cacheMethod: 'none',
          legacyCore: true, errorHandler: rejectInit,
          logger: update => {
            if (index < 0 || update.status !== 'recognizing text' || performance.now() - last < 100) return;
            last = performance.now();
            current.set(index, .15 + .85 * Math.min(1, Math.max(0, update.progress)));
            progress(index, 'recognizing text');
          },
        }), initError]);
      });
      engines.add(engine);
      await engine.FS('writeFile', ['/osd.traineddata', orientation]);
      await engine.setParameters({ tessedit_pageseg_mode: PSM.AUTO_OSD, user_defined_dpi: '300', debug_file: '/dev/null' });
      while (!error && next < pending.length) {
        index = pending[next++];
        current.set(index, 0);
        progress(index, 'rendering for OCR');
        const page = await renderer.page(id, blob, index, mobile);
        const { image, viewport, width, height, limited: smaller } = await renderer.ocrInput(id, blob, page);
        limited ||= smaller;
        current.set(index, .15);
        progress(index, 'recognizing text');
        const { data } = await engine.recognize(image, { rotateAuto: true }, { text: false, blocks: true });
        // Leptonica's deskew rotates about the raster center. Invert it before
        // mapping back through PDF.js's crop box, user unit and page rotation.
        const angle = -(data.rotateRadians ?? 0);
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const toPdf = (x: number, y: number) => viewport.convertToPdfPoint(
          (x - width / 2) * cos - (y - height / 2) * sin + width / 2,
          (x - width / 2) * sin + (y - height / 2) * cos + height / 2,
        );
        const words = (data.blocks ?? []).flatMap(block => block.paragraphs.flatMap(paragraph =>
          paragraph.lines.flatMap(line => placeOcrLine(line, toPdf, !paragraph.is_ltr))));
        if (words.length) layers.set(index, words);
        current.delete(index);
        completed++;
        index = -1;
      }
    }
    const workers = Array.from({ length: Math.min(concurrency, pending.length) }, () => run().catch(reason => {
      error = reason || new Error('The OCR engine stopped.');
    }));
    await Promise.all(workers);
    if (error) throw error;
    if (!layers.size) return { blob, skipped, recognized: 0, empty: pending.length, limited };
    report({ message: 'Adding searchable text to PDF', step: count, totalSteps: count, fraction: .96 });
    const pdf = await PDFDocument.load(await blob.arrayBuffer(), { updateMetadata: false });
    addOcrText(pdf, layers);
    const bytes = await pdf.save({ updateFieldAppearances: false });
    return { blob: new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }),
      skipped, recognized: layers.size, empty: pending.length - layers.size, limited };
  } finally {
    await Promise.all([...engines].map(engine => engine.terminate()));
    await renderer.discard(id);
  }
}

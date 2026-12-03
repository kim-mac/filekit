import { proxy, releaseProxy, wrap, type Remote } from 'comlink';
import type { CompressionOptions } from '../../tools/pdf/compression';
import { imagePage, type PageRef } from '../../tools/pdf/pages';
import type {
  ExportRequest, IntakeResult, PdfTextOperation, PdfTextResult, PdfWorkerApi, PreviewResult, ProcessPdf, ReportPdfProgress, WorkerPreview,
} from './types';

export class PdfWorkerClient {
  private worker?: Worker;
  private remote?: Remote<PdfWorkerApi>;
  private readonly jobs = new Set<(reason: Error) => void>();

  private connect() {
    if (this.remote) return this.remote;
    const worker = new Worker(new URL('/workers/pdf.worker.js', window.location.origin), { type: 'module' });
    const failed = () => {
      if (this.worker === worker) this.stop(new Error('The PDF worker stopped. Try again with fewer pages or a smaller file.'));
    };
    worker.addEventListener('error', failed);
    worker.addEventListener('messageerror', failed);
    this.worker = worker;
    return this.remote = wrap<PdfWorkerApi>(worker);
  }

  private async call<T>(run: (worker: Remote<PdfWorkerApi>) => Promise<T>) {
    const remote = this.connect();
    let rejectJob!: (reason: Error) => void;
    const interrupted = new Promise<never>((_, reject) => { rejectJob = reject; });
    this.jobs.add(rejectJob);
    try {
      return await Promise.race([run(remote), interrupted]);
    } finally {
      this.jobs.delete(rejectJob);
    }
  }

  async inspect(id: string, file: File, kind: 'pdf' | 'image', password: string | undefined, mobile: boolean,
    report: ReportPdfProgress) {
    const result = await this.call<IntakeResult>(worker => worker.inspect(id, file, kind, password, mobile, proxy(report)));
    if (result.kind === 'password' || result.canRender || !document.createElement('canvas').getContext('2d')) return result;
    if (result.kind === 'pdf') return { ...result, canRender: true };
    const thumbnail = await this.preview(imagePage(id), file, 160, mobile).then(value => value.blob, () => undefined);
    return { ...result, thumbnail, canRender: true };
  }

  async preview(page: PageRef, source: Blob | undefined, edge: number, mobile: boolean, showStamps?: boolean): Promise<PreviewResult> {
    const result = await this.call<WorkerPreview>(worker => worker.preview(page, source, edge, mobile, showStamps));
    if (!('pixels' in result)) return result;

    // PDFium draws the bounded preview in the worker. Older Safari needs a
    // regular canvas to turn those pixels into a preview URL on the page.
    const { pixels, width, height, size, transform } = result;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    try {
      const context = canvas.getContext('2d');
      if (!context) throw new Error('This browser could not create a PDF preview surface.');
      context.putImageData(new ImageData(pixels, width, height), 0, 0);
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not create the PDF preview.')));
      });
      return { blob, size, transform };
    } finally {
      canvas.width = canvas.height = 0;
    }
  }

  size(page: PageRef, source: Blob | undefined, mobile: boolean) {
    return this.call(worker => worker.size(page, source, mobile));
  }

  prepareImage(blob: Blob, removeBackground: boolean) {
    return this.call(worker => worker.prepareImage(blob, removeBackground));
  }

  sanitizeEditorPdf(blob: Blob, pages: readonly number[]) {
    return this.call(worker => worker.sanitizeEditorPdf(blob, pages));
  }

  setFormSpotSource(blob: Blob) {
    return this.call(worker => worker.setFormSpotSource(blob));
  }

  formSpots(index: number) {
    return this.call(worker => worker.formSpots(index));
  }

  estimateCompression(blob: Blob, options: CompressionOptions) {
    return this.call(worker => worker.estimateCompression(blob, options));
  }

  metadata(blob: Blob) {
    return this.call(worker => worker.metadata(blob));
  }

  retain(ids: string[]) {
    if (this.remote) void this.call(worker => worker.retain(ids)).catch(() => {});
  }

  export(request: ExportRequest, report: ReportPdfProgress, processPdf?: ProcessPdf) {
    return this.call(worker => worker.export(request, proxy(report), processPdf && proxy(processPdf)));
  }

  processText(request: ExportRequest, operation: PdfTextOperation, report: ReportPdfProgress, processPdf?: ProcessPdf) {
    return this.call<PdfTextResult>(worker => worker.processText(request, operation, proxy(report), processPdf && proxy(processPdf)));
  }

  stop(error: Error = new DOMException('PDF processing canceled.', 'AbortError')) {
    for (const reject of this.jobs) reject(error);
    this.jobs.clear();
    this.remote?.[releaseProxy]();
    this.worker?.terminate();
    this.remote = undefined;
    this.worker = undefined;
  }
}

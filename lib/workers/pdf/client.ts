import { proxy, releaseProxy, wrap, type Remote } from 'comlink';
import { engineFailure } from '../../core/processing-error';
import { startEngineWorker } from '../start-engine-worker';
import type { CompressionOptions } from '../../tools/pdf/compression';
import { imagePage, type PageRef } from '../../tools/pdf/pages';
import type {
  ExportRequest, IntakeResult, PdfSourceSizes, PdfTextOperation, PdfTextResult, PdfWorkerApi, PreviewResult, ProcessPdf, ReportPdfProgress, WorkerPreview,
} from './types';

export class PdfWorkerClient {
  private worker?: Worker;
  private remote?: Remote<PdfWorkerApi>;
  private opening?: { worker: Promise<Remote<PdfWorkerApi>>; controller: AbortController };
  private readonly jobs = new Set<(reason: Error) => void>();

  private connect() {
    if (this.remote) return Promise.resolve(this.remote);
    if (this.opening) return this.opening.worker;
    const controller = new AbortController();
    const opening = startEngineWorker('/workers/pdf.worker.js', 'PDF', controller.signal).then(worker => {
      const failed = () => {
        if (this.worker === worker) this.stop(new Error('The PDF worker stopped. Try again with fewer pages or a smaller file.'));
      };
      worker.addEventListener('error', failed);
      worker.addEventListener('messageerror', failed);
      this.worker = worker;
      return this.remote = wrap<PdfWorkerApi>(worker);
    }).finally(() => {
      if (this.opening?.controller === controller) this.opening = undefined;
    });
    this.opening = { worker: opening, controller };
    return opening;
  }

  private async call<T>(run: (worker: Remote<PdfWorkerApi>) => Promise<T>) {
    const connected = this.connect();
    let rejectJob!: (reason: Error) => void;
    const interrupted = new Promise<never>((_, reject) => { rejectJob = reject; });
    this.jobs.add(rejectJob);
    try {
      return await Promise.race([connected.then(run), interrupted]);
    } catch (error) {
      const failure = engineFailure(error, 'PDF');
      if (failure && this.jobs.has(rejectJob)) this.stop(failure);
      throw failure ?? error;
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

  async preview(page: PageRef, source: Blob | undefined, edge: number, mobile: boolean, includeEdits?: boolean): Promise<PreviewResult> {
    const result = await this.call<WorkerPreview>(worker => worker.preview(page, source, edge, mobile, includeEdits));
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

  estimate(documents: readonly (readonly PageRef[])[], sources: PdfSourceSizes) {
    return this.call(worker => worker.estimate(documents, sources));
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

  estimateCompression(blob: Blob, options: readonly CompressionOptions[], report: (index: number, bytes?: number) => void) {
    return this.call(worker => worker.estimateCompression(blob, options, proxy(report)));
  }

  metadata(blob: Blob) {
    return this.call(worker => worker.metadata(blob));
  }

  retain(ids: string[]) {
    if (this.remote) void this.call(worker => worker.retain(ids)).catch(() => {});
  }

  export(request: ExportRequest, report: ReportPdfProgress, processPdf?: ProcessPdf) {
    if (!request.security) return this.call(worker => worker.export(request, proxy(report), processPdf && proxy(processPdf)));
    // The workspace clears its password immediately. Keep a separate copy
    // until the worker starts and Comlink has synchronously cloned the request.
    const password = request.security.password.slice();
    const security = { ...request.security, password };
    return this.call(worker => {
      try {
        return worker.export({ ...request, security }, proxy(report), processPdf && proxy(processPdf));
      } finally {
        password.fill(0);
      }
    }).finally(() => password.fill(0));
  }

  processText(request: ExportRequest, operation: PdfTextOperation, report: ReportPdfProgress, processPdf?: ProcessPdf) {
    return this.call<PdfTextResult>(worker => worker.processText(request, operation, proxy(report), processPdf && proxy(processPdf)));
  }

  exportZip(requests: readonly ExportRequest[], report: ReportPdfProgress, processPdf?: ProcessPdf) {
    return this.call(worker => worker.exportZip(requests, proxy(report), processPdf && proxy(processPdf)));
  }

  stop(error: Error = new DOMException('PDF processing canceled.', 'AbortError')) {
    this.opening?.controller.abort(error);
    this.opening = undefined;
    for (const reject of this.jobs) reject(error);
    this.jobs.clear();
    this.remote?.[releaseProxy]();
    this.worker?.terminate();
    this.remote = undefined;
    this.worker = undefined;
  }
}

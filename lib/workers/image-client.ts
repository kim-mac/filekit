import { engineFailure, workerRecovery } from '../core/processing-error';
import { proxy, releaseProxy, wrap, type Remote } from 'comlink';
import type { BeautifyImage } from '../tools/image/beautify-options';
import type { BeautifyDraftRequest, ComparisonRequest, ImageProgress, ImageRequest, ImageWorkerApi } from './image/types';
import { startEngineWorker } from './start-engine-worker';

export class ImageWorkerClient {
  private worker?: Worker;
  private remote?: Remote<ImageWorkerApi>;
  private rejectJob?: (error: Error) => void;
  private rejectDraft?: (error: Error) => void;
  private rejectComparison?: (error: Error) => void;
  private rejectBeautifyImage?: (error: Error) => void;

  private async connect(signal: AbortSignal) {
    if (this.remote) return this.remote;
    const worker = await startEngineWorker('/workers/image.worker.js', 'image', signal);
    worker.addEventListener('error', () => {
      if (this.worker === worker) this.stop(new Error(workerRecovery));
    });
    worker.addEventListener('messageerror', () => {
      if (this.worker === worker) this.stop(new Error('The image worker could not read the request. Try again.'));
    });
    this.worker = worker;
    this.remote = wrap<ImageWorkerApi>(worker);
    return this.remote;
  }

  async run<Result, Update = ImageProgress>(
    invoke: (worker: Remote<ImageWorkerApi>, progress: (update: Update) => void) => Promise<Result>,
    onProgress: (update: Update) => void,
  ): Promise<Result> {
    if (this.rejectJob) throw new Error('An image job is already running.');
    const controller = new AbortController();
    let rejectJob!: (error: Error) => void;
    const interrupted = new Promise<never>((_, reject) => {
      rejectJob = error => { controller.abort(error); reject(error); };
    });
    this.rejectJob = rejectJob;
    try {
      return await Promise.race([this.connect(controller.signal).then(worker => invoke(worker, proxy(onProgress))), interrupted]);
    } catch (error) {
      const failure = engineFailure(error, 'image');
      if (failure && this.rejectJob === rejectJob) this.stop(failure);
      throw failure ?? error;
    } finally {
      if (this.rejectJob === rejectJob) this.rejectJob = undefined;
    }
  }

  renderDraft(request: Pick<ImageRequest, 'id' | 'commands'>) {
    return this.runDraft(worker => worker.renderDraft(request));
  }

  renderBeautifyDraft(request: BeautifyDraftRequest) {
    return this.runDraft(worker => worker.renderBeautifyDraft(request));
  }

  async prepareBeautifyImage(image: BeautifyImage) {
    if (!this.remote) throw new Error(workerRecovery);
    this.rejectBeautifyImage?.(new DOMException('Background image changed.', 'AbortError'));
    let rejectPreparation!: (error: Error) => void;
    const interrupted = new Promise<never>((_, reject) => { rejectPreparation = reject; });
    this.rejectBeautifyImage = rejectPreparation;
    try {
      return await Promise.race([this.remote.prepareBeautifyImage(image), interrupted]);
    } finally {
      if (this.rejectBeautifyImage === rejectPreparation) this.rejectBeautifyImage = undefined;
    }
  }

  private async runDraft<Result>(invoke: (worker: Remote<ImageWorkerApi>) => Promise<Result>) {
    if (!this.remote || this.rejectDraft) return;
    let rejectDraft!: (error: Error) => void;
    const interrupted = new Promise<never>((_, reject) => { rejectDraft = reject; });
    this.rejectDraft = rejectDraft;
    try {
      return await Promise.race([invoke(this.remote), interrupted]);
    } finally {
      if (this.rejectDraft === rejectDraft) this.rejectDraft = undefined;
    }
  }

  async renderComparison(request: ComparisonRequest) {
    if (!this.remote) return;
    let rejectComparison!: (error: Error) => void;
    const interrupted = new Promise<never>((_, reject) => { rejectComparison = reject; });
    this.rejectComparison?.(new DOMException('Comparison changed.', 'AbortError'));
    this.rejectComparison = rejectComparison;
    try {
      return await Promise.race([this.remote.renderComparison(request), interrupted]);
    } finally {
      if (this.rejectComparison === rejectComparison) this.rejectComparison = undefined;
    }
  }

  retainPreview(id: string) {
    void this.remote?.retainPreview(id);
  }

  releaseFullPreview() {
    return this.remote?.releaseFullPreview();
  }

  stop(reason: Error = new DOMException('Image processing canceled.', 'AbortError')) {
    this.rejectJob?.(reason);
    this.rejectJob = undefined;
    this.rejectDraft?.(reason);
    this.rejectDraft = undefined;
    this.rejectComparison?.(reason);
    this.rejectComparison = undefined;
    this.rejectBeautifyImage?.(reason);
    this.rejectBeautifyImage = undefined;
    this.remote?.[releaseProxy]();
    this.worker?.terminate();
    this.worker = undefined;
    this.remote = undefined;
  }
}

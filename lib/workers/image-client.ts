import { engineFailure, workerRecovery } from '../core/processing-error';
import { proxy, releaseProxy, wrap, type Remote } from 'comlink';
import type { BeautifyImage } from '../tools/image/beautify-options';
import type { TextShapeStyle } from '../tools/image/text-options';
import type { BeautifyDraftRequest, ComparisonRequest, ImageProgress, ImageRequest, ImageWorkerApi, WatermarkDraftRequest } from './image/types';
import { startEngineWorker } from './start-engine-worker';

export class ImageWorkerClient {
  private worker?: Worker;
  private remote?: Remote<ImageWorkerApi>;
  private connecting?: { controller: AbortController; result: Promise<Remote<ImageWorkerApi>> };
  private rejectJob?: (error: Error) => void;
  private rejectDraft?: (error: Error) => void;
  private activeDraft?: Promise<unknown>;
  private rejectComparison?: (error: Error) => void;
  private rejectBeautifyImage?: (error: Error) => void;
  private pendingText = new Set<(error: Error) => void>();

  private async connect() {
    if (this.remote) return this.remote;
    if (this.connecting) return this.connecting.result;
    const controller = new AbortController();
    const result = startEngineWorker('/workers/image.worker.js', 'image', controller.signal).then(worker => {
      if (controller.signal.aborted) {
        worker.terminate();
        throw controller.signal.reason;
      }
      worker.addEventListener('error', () => {
        if (this.worker === worker) this.stop(new Error(workerRecovery));
      });
      worker.addEventListener('messageerror', () => {
        if (this.worker === worker) this.stop(new Error('The image worker could not read the request. Try again.'));
      });
      this.worker = worker;
      this.remote = wrap<ImageWorkerApi>(worker);
      return this.remote;
    }).finally(() => {
      if (this.connecting?.controller === controller) this.connecting = undefined;
    });
    this.connecting = { controller, result };
    return result;
  }

  async run<Result, Update = ImageProgress>(
    invoke: (worker: Remote<ImageWorkerApi>, progress: (update: Update) => void) => Promise<Result>,
    onProgress: (update: Update) => void,
  ): Promise<Result> {
    if (this.rejectJob) throw new Error('An image job is already running.');
    let rejectJob!: (error: Error) => void;
    const interrupted = new Promise<never>((_, reject) => {
      rejectJob = reject;
    });
    this.rejectJob = rejectJob;
    try {
      return await Promise.race([this.connect().then(worker => invoke(worker, proxy(onProgress))), interrupted]);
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

  async renderAdjustSource(request: Pick<ImageRequest, 'id' | 'commands'>) {
    // A tool that just closed may still be drawing from the preview cache.
    while (this.activeDraft) await this.activeDraft.catch(() => {});
    return this.renderDraft(request);
  }

  renderBeautifyDraft(request: BeautifyDraftRequest) {
    return this.runDraft(worker => worker.renderBeautifyDraft(request));
  }

  async renderWatermarkDraft(request: WatermarkDraftRequest) {
    while (this.activeDraft) await this.activeDraft.catch(() => {});
    return this.runDraft(worker => worker.renderWatermarkDraft(request));
  }

  async prepareWatermarkLogo(file: File) {
    await this.connect();
    while (this.activeDraft) await this.activeDraft.catch(() => {});
    const logo = await this.runDraft(worker => worker.prepareWatermarkLogo(file));
    if (!logo) throw new Error(workerRecovery);
    return logo;
  }

  async shapeText(style: TextShapeStyle) {
    let rejectText!: (error: Error) => void;
    const interrupted = new Promise<never>((_, reject) => { rejectText = reject; });
    this.pendingText.add(rejectText);
    try {
      return await Promise.race([this.connect().then(worker => worker.shapeText(style)), interrupted]);
    } finally {
      this.pendingText.delete(rejectText);
    }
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
    let result: Promise<Result> | undefined;
    try {
      result = Promise.race([invoke(this.remote), interrupted]);
      this.activeDraft = result;
      return await result;
    } finally {
      if (this.rejectDraft === rejectDraft) this.rejectDraft = undefined;
      if (this.activeDraft === result) this.activeDraft = undefined;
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
    this.activeDraft = undefined;
    this.rejectComparison?.(reason);
    this.rejectComparison = undefined;
    this.rejectBeautifyImage?.(reason);
    this.rejectBeautifyImage = undefined;
    for (const reject of this.pendingText) reject(reason);
    this.pendingText.clear();
    this.connecting?.controller.abort(reason);
    this.connecting = undefined;
    this.remote?.[releaseProxy]();
    this.worker?.terminate();
    this.worker = undefined;
    this.remote = undefined;
  }
}

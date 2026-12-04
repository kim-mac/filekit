import { proxy, releaseProxy, wrap, type Remote } from 'comlink';
import type { AudioProgress, AudioWorkerApi } from './protocol';
import { startEngineWorker } from '../start-engine-worker';
import { engineFailure } from '../../core/processing-error';

export class AudioWorkerClient {
  private worker?: Worker;
  private remote?: Remote<AudioWorkerApi>;
  private active?: (error: Error) => void;

  private async connect(signal: AbortSignal) {
    if (this.remote) return this.remote;
    const worker = await startEngineWorker('/workers/audio.worker.js', 'Audio', signal);
    const failed = () => {
      if (this.worker === worker) this.stop(new Error('Audio processing stopped. Try again with a shorter recording.'));
    };
    worker.addEventListener('error', failed);
    worker.addEventListener('messageerror', failed);
    this.worker = worker;
    return this.remote = wrap<AudioWorkerApi>(worker);
  }

  async run<T>(operation: (worker: Remote<AudioWorkerApi>, report: AudioProgress) => Promise<T>, report: AudioProgress) {
    if (this.active) throw new Error('An audio job is already running.');
    const controller = new AbortController();
    let rejectJob!: (error: Error) => void;
    const interrupted = new Promise<never>((_, reject) => {
      rejectJob = error => { controller.abort(error); reject(error); };
    });
    this.active = rejectJob;
    let lastReport = 0;
    let previousStep = 0;
    try {
      return await Promise.race([this.connect(controller.signal).then(worker => operation(worker, proxy(update => {
        const now = performance.now();
        if (this.active !== rejectJob || (update.step === previousStep && now - lastReport < 100 && update.fraction !== 1)) return;
        lastReport = now;
        previousStep = update.step;
        report(update);
      }))), interrupted]);
    } catch (error) {
      const failure = engineFailure(error, 'Audio');
      if (failure && this.active === rejectJob) this.stop(failure);
      throw failure ?? error;
    } finally {
      if (this.active === rejectJob) this.active = undefined;
    }
  }

  stop(error: Error = new DOMException('Audio processing canceled.', 'AbortError')) {
    this.active?.(error);
    this.active = undefined;
    this.remote?.[releaseProxy]();
    this.worker?.terminate();
    this.worker = undefined;
    this.remote = undefined;
  }
}

import { proxy, releaseProxy, wrap, type Remote } from 'comlink';
import type { VideoProgress, VideoWorkerApi } from '../../video/types';
import { engineFailure } from '../../core/processing-error';
import { startEngineWorker } from '../start-engine-worker';

export class VideoWorkerClient {
  private worker?: Worker;
  private remote?: Remote<VideoWorkerApi>;
  private active?: (error: Error) => void;

  private async connect(signal: AbortSignal) {
    if (this.remote) return this.remote;
    const worker = await startEngineWorker('/workers/video.worker.js', 'Video', signal);
    const failed = () => {
      if (this.worker === worker) this.stop(new Error('Video processing stopped. Try again at a lower resolution or close other tabs.'));
    };
    worker.addEventListener('error', failed);
    worker.addEventListener('messageerror', failed);
    this.worker = worker;
    return this.remote = wrap<VideoWorkerApi>(worker);
  }

  async run<T>(operation: (worker: Remote<VideoWorkerApi>, report: VideoProgress) => Promise<T>, report: VideoProgress) {
    if (this.active) throw new Error('A video job is already running.');
    const controller = new AbortController();
    let rejectJob!: (error: Error) => void;
    const interrupted = new Promise<never>((_, reject) => {
      rejectJob = error => { controller.abort(error); reject(error); };
    });
    this.active = rejectJob;
    try {
      return await Promise.race([this.connect(controller.signal).then(worker => operation(worker, proxy(update => {
        if (this.active === rejectJob) report(update);
      }))), interrupted]);
    } catch (error) {
      const failure = engineFailure(error, 'Video');
      if (failure && this.active === rejectJob) this.stop(failure);
      throw failure ?? error;
    } finally {
      if (this.active === rejectJob) this.active = undefined;
    }
  }

  stop(error: Error = new DOMException('Video processing canceled.', 'AbortError')) {
    this.active?.(error);
    this.active = undefined;
    this.remote?.[releaseProxy]();
    this.worker?.terminate();
    this.worker = undefined;
    this.remote = undefined;
  }
}

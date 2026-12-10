import { versionedAssetPath } from '../../pwa/asset-version.mjs';
import { createWorker, OEM, type LoggerMessage, type Worker as TesseractWorker } from 'tesseract.js';
import { simd } from 'wasm-feature-detect';
import { loadEngine } from '../../core/engine-loader.mjs';
import { ocrAssetRoot, type loadOcrPacks } from './ocr-assets';

export async function createOcrEngine(packs: Awaited<ReturnType<typeof loadOcrPacks>>, logger: (update: LoggerMessage) => void) {
  const { languages, orientation } = packs;
  const packRoot = ocrAssetRoot();
  const root = new URL(versionedAssetPath(packRoot.pathname), packRoot);
  const corePath = new URL(`tesseract-core${await simd() ? '-simd' : ''}.js`, root).href;
  const workerPath = new URL('tesseract-worker.js', root).href;
  const engine = await loadEngine('OCR', async () => {
    let rejectInit!: (reason: unknown) => void;
    const initError = new Promise<never>((_, reject) => { rejectInit = reject; });
    const timeout = setTimeout(() => rejectInit(new Error('The OCR engine took too long to start.')), 30_000);
    let expired = false;
    const starting = createWorker(languages, OEM.LSTM_ONLY, {
      corePath, workerPath, langPath: root.href, workerBlobURL: false, cacheMethod: 'none',
      legacyCore: true, errorHandler: rejectInit, logger,
    }).then(async worker => {
      if (expired) await worker.terminate();
      return worker;
    });
    try {
      return await Promise.race([starting, initError]);
    } finally {
      expired = true;
      clearTimeout(timeout);
    }
  });
  // Tesseract v7 only forwards native worker errors to its initialization promise.
  // After startup, surface a crash to the operation waiting on that worker.
  const native = (engine as TesseractWorker & { worker: Worker }).worker;
  let fail!: (error: Error) => void;
  const failed = new Promise<never>((_, reject) => { fail = reject; });
  void failed.catch(() => {});
  const stop = () => fail(new Error('Text recognition stopped. Try again with a smaller image.'));
  native.addEventListener('error', stop, { once: true });
  native.addEventListener('messageerror', stop, { once: true });
  const watch = <Result>(operation: Promise<Result>) => Promise.race([operation, failed]);
  const terminate = () => {
    native.removeEventListener('error', stop);
    native.removeEventListener('messageerror', stop);
    return engine.terminate();
  };
  try {
    await watch(engine.FS('writeFile', ['/osd.traineddata', orientation]));
    await watch(engine.setParameters({ user_defined_dpi: '300', debug_file: '/dev/null' }));
    return {
      recognize: (...args: Parameters<TesseractWorker['recognize']>) => watch(engine.recognize(...args)),
      setParameters: (...args: Parameters<TesseractWorker['setParameters']>) => watch(engine.setParameters(...args)),
      terminate,
    };
  } catch (error) {
    await terminate();
    throw error;
  }
}

export type OcrEngine = Awaited<ReturnType<typeof createOcrEngine>>;

import { EngineLoadError, isEngineLoadError, isNetworkLoadError, updatedMessage } from './engine-loader.mjs';

export const memoryRecovery = 'This device ran out of memory. Close other tabs, then retry with a smaller image or use a desktop.';
export const workerRecovery = 'Image processing stopped. Close other tabs and try again, or use a smaller image.';

export function isMemoryError(error: unknown): boolean {
  let cause = error;
  const seen = new Set<unknown>();
  while (cause instanceof Error && !seen.has(cause)) {
    if (/out of memory|\boom\b|memory access out of bounds|allocation failed|could not allocate|array buffer allocation|invalid typed array length/i.test(cause.message)) return true;
    seen.add(cause);
    cause = cause.cause;
  }
  return false;
}
export function engineFailure(error: unknown, engine: string): Error | undefined {
  if (isEngineLoadError(error)) return error;
  const detail = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  if (detail.includes(updatedMessage)) return new EngineLoadError(engine, 'updated');
  if (/needs a one-time download|aren't available offline yet/.test(detail)) {
    return new EngineLoadError(engine, detail.includes('one-time') ? 'model-offline' : 'offline');
  }
  if (detail.includes('Check your connection and try again.') || isNetworkLoadError(error) ||
      /(?:https?:\/\/|\/workers\/).+\.(?:js|mjs|wasm|onnx|traineddata)\b/i.test(detail)) {
    console.warn(`FileKit could not initialize ${engine}`, error);
    return new EngineLoadError(engine);
  }
}

export function processingMessage(error: unknown, fallback = 'Image processing failed. Try again.') {
  const loading = engineFailure(error, 'image');
  if (loading) return loading.message;
  if (isMemoryError(error)) return memoryRecovery;
  return error instanceof Error ? error.message : fallback;
}

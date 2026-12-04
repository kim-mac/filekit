import { engineFailure } from '../core/processing-error';

export function audioError(error: unknown, fallback: string) {
  const loading = engineFailure(error, 'Audio');
  if (loading) return loading.message;
  if (error instanceof Error && error.name === 'AbortError') return 'Audio processing canceled.';
  if (error instanceof Error && /out of memory|allocation failed|array buffer allocation/i.test(error.message)) {
    return 'This device ran out of memory. Close other tabs or try a shorter file.';
  }
  if (error instanceof Error && /Assertion failed|operation is insecure|could not be cloned/i.test(error.message)) return fallback;
  return error instanceof Error && error.message ? error.message : fallback;
}

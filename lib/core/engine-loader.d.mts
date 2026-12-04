export const updatedMessage: string;
export class EngineLoadError extends Error {
  constructor(engine: string, reason?: 'offline' | 'model-offline' | 'updated');
}
export function isEngineLoadError(error: unknown): error is EngineLoadError;
export function isNetworkLoadError(error: unknown): boolean;
export function loadEngine<T>(engine: string, load: (attempt: number) => Promise<T>, options?: {
  signal?: AbortSignal;
  model?: boolean;
  shouldRetry?: (error: unknown) => boolean;
}): Promise<T>;
export const hashedWorkerAsset: RegExp;
export function loadStaticAsset<T = Response>(engine: string, input: RequestInfo | URL, init?: RequestInit, options?: {
  fetcher?: typeof fetch;
  model?: boolean;
  read?: (response: Response) => Promise<T>;
}): Promise<T>;

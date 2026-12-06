import type { ExportRequest, ProcessPdf } from '../../workers/pdf/types';
import { PdfWorkerClient } from '../../workers/pdf/client';
import { parseCompressionOptions, type CompressionOptions } from './compression';

export interface CompressionTarget {
  revision: object;
  settings: string;
  request: ExportRequest;
  flatten?: (signal: AbortSignal) => { flatten: ProcessPdf; destroy: () => void };
}

export interface CompressionEstimate { before: number; after: number }

const cache = new WeakMap<object, Map<string, CompressionEstimate>>();
const keyFor = (target: CompressionTarget, options: CompressionOptions) =>
  JSON.stringify([target.settings, parseCompressionOptions(options)]);

export function cachedCompressionEstimate(target: CompressionTarget, options: CompressionOptions) {
  return cache.get(target.revision)?.get(keyFor(target, options));
}

export async function trialCompression(target: CompressionTarget, options: readonly CompressionOptions[],
  signal: AbortSignal, report: (option: CompressionOptions, result?: CompressionEstimate) => void) {
  const missing = options.filter(option => !cachedCompressionEstimate(target, option));
  if (!missing.length) return;
  const client = new PdfWorkerClient();
  const annotations = target.flatten?.(signal);
  const cancel = () => client.stop();
  signal.addEventListener('abort', cancel, { once: true });
  try {
    signal.throwIfAborted();
    const { request } = target;
    const { blob } = await client.export({
      ...request, commands: request.commands.filter(command => command.toolId !== 'compress'),
    }, () => {}, annotations?.flatten);
    const results = cache.get(target.revision) ?? new Map<string, CompressionEstimate>();
    cache.set(target.revision, results);
    await client.estimateCompression(blob, missing.map(parseCompressionOptions), (index, after) => {
      if (signal.aborted) return;
      const option = missing[index];
      const result = after === undefined ? undefined : { before: blob.size, after };
      if (result) {
        results.set(keyFor(target, option), result);
        if (results.size > 24) results.delete(results.keys().next().value!);
      }
      report(option, result);
    });
  } finally {
    signal.removeEventListener('abort', cancel);
    client.stop();
    annotations?.destroy();
  }
}

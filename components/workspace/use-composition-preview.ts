import { useEffect, useState } from 'react';
import { processingMessage } from '../../lib/core/processing-error';
import { ImageWorkerClient } from '../../lib/workers/image-client';
import type { CompositionRequest } from '../../lib/workers/image/composition';

export function useCompositionPreview(request?: CompositionRequest) {
  const [result, setResult] = useState<{ request: CompositionRequest; blob?: Blob; icons?: Blob[]; error?: string }>();
  useEffect(() => {
    if (!request) {
      setResult(undefined);
      return;
    }
    const client = new ImageWorkerClient();
    let active = true;
    const timer = setTimeout(() => {
      client.run((worker, report) => worker.compose({ ...request, preview: true }, report), () => {}).then(
        value => { if (active) setResult({ ...value, request }); },
        error => { if (active) setResult({ request, error: processingMessage(error) }); });
    }, 120);
    return () => {
      active = false;
      clearTimeout(timer);
      client.stop();
    };
  }, [request]);
  return request === result?.request ? result : undefined;
}

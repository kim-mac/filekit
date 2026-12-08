import { useEffect, useRef, useState } from 'react';
import { processingMessage } from '../../lib/core/processing-error';
import type { ImageWorkerClient } from '../../lib/workers/image-client';
import type { BeautifyDraftRequest, BeautifyDraftResult } from '../../lib/workers/image/types';

export function useBeautifyPreview(
  client: ImageWorkerClient, request: BeautifyDraftRequest | undefined, paused: boolean, refreshPreview: () => void,
) {
  const [result, setResult] = useState<{ request: BeautifyDraftRequest; error?: string } & Partial<BeautifyDraftResult>>();
  const pending = useRef<Promise<void>>(undefined);
  const cacheMiss = useRef<BeautifyDraftRequest['commands']>(undefined);
  useEffect(() => {
    if (!request) {
      setResult(undefined);
      return;
    }
    if (paused) return;
    let current = true;
    const timer = window.setTimeout(() => {
      const next = (pending.current ?? Promise.resolve()).then(async () => {
        if (!current) return;
        try {
          const preview = await client.renderBeautifyDraft(request);
          if (!current) return;
          if (preview) {
            cacheMiss.current = undefined;
            setResult({ request, ...preview });
          } else if (cacheMiss.current !== request.commands) {
            cacheMiss.current = request.commands;
            refreshPreview();
          } else {
            setResult({ request, error: 'Could not preview Beautify. Select the image again to retry.' });
          }
        } catch (error) {
          if (current) setResult({ request, error: processingMessage(error, 'Could not preview Beautify. Change a setting to try again.') });
        }
      });
      pending.current = next;
    }, 85);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [client, request, paused, refreshPreview]);
  // Keep the last rendered draft visible while sliders move, but never
  // show pixels from another file or history revision.
  return request && result?.request.id === request.id && result.request.commands === request.commands ? result : undefined;
}

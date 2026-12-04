import { expect, it, vi } from 'vitest';
import { loadEngine, EngineLoadError, updatedMessage } from '../../lib/core/engine-loader.mjs';

it('shares three attempts with exponential backoff and returns a recovered engine', async () => {
  vi.useFakeTimers();
  try {
    const load = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValue('engine');
    const ready = loadEngine('PDF', load);
    await vi.advanceTimersByTimeAsync(200);
    expect(load).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(400);
    await expect(ready).resolves.toBe('engine');
    expect(load.mock.calls).toEqual([[0], [1], [2]]);
  } finally {
    vi.useRealTimers();
  }
});

it('keeps network details out of the displayed error and supports a fresh retry', async () => {
  const load = vi.fn().mockRejectedValue(new TypeError('Failed to fetch https://example.com/private.js'));
  await expect(loadEngine('PDF', load)).rejects.toMatchObject({
    name: 'EngineLoadError', message: "Couldn't load the PDF tools. Check your connection and try again.",
  });
  expect(load).toHaveBeenCalledTimes(3);
  load.mockResolvedValue(true);
  await expect(loadEngine('PDF', load)).resolves.toBe(true);
});

it('stops without retrying a stale deployment or an aborted operation', async () => {
  const stale = vi.fn().mockRejectedValue(new EngineLoadError('PDF', 'updated'));
  await expect(loadEngine('PDF', stale)).rejects.toThrow(updatedMessage);
  expect(stale).toHaveBeenCalledTimes(1);
  const signal = AbortSignal.abort();
  await expect(loadEngine('PDF', stale, { signal })).rejects.toMatchObject({ name: 'AbortError' });
  expect(stale).toHaveBeenCalledTimes(1);
});

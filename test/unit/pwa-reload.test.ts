import { afterEach, expect, test, vi } from 'vitest';
import { reloadFileKit } from '../../lib/pwa/reload';

afterEach(() => vi.unstubAllGlobals());

test('activates the waiting release before reloading a stale app', async () => {
  const reload = vi.fn();
  const update = vi.fn(async () => { registration.waiting = waiting; });
  const registration = { waiting: undefined as typeof waiting | undefined, update };
  const workers = Object.assign(new EventTarget(), { controller: {}, getRegistration: async () => registration });
  const waiting = { postMessage: vi.fn(() => {
    expect(reload).not.toHaveBeenCalled();
    workers.controller = waiting;
    workers.dispatchEvent(new Event('controllerchange'));
  }) };
  vi.stubGlobal('navigator', { onLine: true, serviceWorker: workers });
  vi.stubGlobal('location', { reload });

  await reloadFileKit({ checkForUpdate: true });

  expect(update).toHaveBeenCalledOnce();
  expect(waiting.postMessage).toHaveBeenCalledWith('filekit-activate');
  expect(reload).toHaveBeenCalledOnce();
});

test('keeps a normal service-worker reload available offline', async () => {
  const update = vi.fn();
  const reload = vi.fn();
  vi.stubGlobal('navigator', { onLine: false, serviceWorker: { controller: {}, getRegistration: async () => ({ update }) } });
  vi.stubGlobal('location', { reload });

  await reloadFileKit({ checkForUpdate: true });

  expect(update).not.toHaveBeenCalled();
  expect(reload).toHaveBeenCalledOnce();
});

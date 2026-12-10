const updateTimeout = 30_000;

function waitForChange(target: EventTarget, event: string, ready: () => boolean, start?: () => void) {
  return new Promise<boolean>((resolve, reject) => {
    const timeout = setTimeout(() => finish(false), updateTimeout);
    function cleanup() {
      clearTimeout(timeout);
      target.removeEventListener(event, check);
    }
    function finish(changed: boolean) {
      cleanup();
      resolve(changed);
    }
    function check() {
      if (ready()) finish(true);
    }
    target.addEventListener(event, check);
    try {
      start?.();
      check();
    } catch (error) {
      cleanup();
      reject(error);
    }
  });
}

export async function reloadFileKit({ checkForUpdate = false, onlyAfterActivation = false, canReload = () => true }: {
  checkForUpdate?: boolean;
  onlyAfterActivation?: boolean;
  canReload?: () => boolean;
} = {}) {
  let activated = false;
  try {
    const workers = navigator.serviceWorker;
    const previous = workers?.controller;
    const registration = previous && await workers.getRegistration();
    if (registration && !registration.waiting && checkForUpdate && navigator.onLine) {
      await registration.update();
      const installing = registration.installing;
      if (installing) await waitForChange(installing, 'statechange', () =>
        installing.state === 'installed' || installing.state === 'activated' || installing.state === 'redundant');
    }
    const waiting = registration && registration.waiting;
    if (!canReload()) return false;
    activated = waiting ? await waitForChange(workers, 'controllerchange', () => Boolean(workers.controller && workers.controller !== previous),
      () => waiting.postMessage('filekit-activate')) : Boolean(previous && workers.controller && workers.controller !== previous);
  } catch (error) {
    console.warn('FileKit could not activate the update before reloading.', error);
  }
  if ((onlyAfterActivation && !activated) || !canReload()) return false;
  location.reload();
  return true;
}

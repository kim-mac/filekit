const updateTimeout = 30_000;

function waitForChange(target: EventTarget, event: string, ready: () => boolean, start?: () => void) {
  return new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(finish, updateTimeout);
    function cleanup() {
      clearTimeout(timeout);
      target.removeEventListener(event, check);
    }
    function finish() {
      cleanup();
      resolve();
    }
    function check() {
      if (ready()) finish();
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

export async function reloadFileKit({ checkForUpdate = false } = {}) {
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
    if (waiting) await waitForChange(workers, 'controllerchange', () => workers.controller !== previous,
      () => waiting.postMessage('filekit-activate'));
  } catch (error) {
    console.warn('FileKit could not activate the update before reloading.', error);
  }
  location.reload();
}

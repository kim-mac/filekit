'use client';

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Category } from '../../lib/core/contracts';
import { serviceWorkerHost } from '../../lib/pwa/hosts';
import { reloadFileKit } from '../../lib/pwa/reload';
import { Button } from '../ui/button';
import { Notice } from '../ui/notice';
import './offline-app.css';

interface OfflineStatus {
  ready: boolean;
  magickReady: boolean;
  qpdfReady: boolean;
  models: { category: Category; label: string; ready: boolean }[];
}

interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
}

interface OfflineAppState {
  status?: OfflineStatus;
  enabled: boolean;
  installed: boolean;
  installPrompt?: InstallPrompt;
  refreshStatus(): void;
}

const OfflineContext = createContext<OfflineAppState>({ enabled: false, installed: false, refreshStatus() {} });
export const useOfflineApp = () => useContext(OfflineContext);

export function OfflineApp({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<OfflineStatus>();
  const [enabled, setEnabled] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<InstallPrompt>();
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [reloading, setReloading] = useState(false);
  const registration = useRef<ServiceWorkerRegistration>(null);
  const statusRequest = useRef<MessagePort>(null);

  function refreshStatus() {
    const controller = navigator.serviceWorker?.controller;
    if (!controller) return;
    statusRequest.current?.close();
    const channel = new MessageChannel();
    statusRequest.current = channel.port1;
    channel.port1.onmessage = (event: MessageEvent<OfflineStatus>) => {
      setStatus(event.data);
      channel.port1.close();
    };
    controller.postMessage('filekit-offline-status', [channel.port2]);
  }

  useEffect(() => {
    const display = window.matchMedia('(display-mode: standalone)');
    const updateInstalled = () => setInstalled(display.matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone));
    const saveInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPrompt);
    };
    const appInstalled = () => {
      setInstalled(true);
      setInstallPrompt(undefined);
    };
    updateInstalled();
    display.addEventListener('change', updateInstalled);
    window.addEventListener('beforeinstallprompt', saveInstallPrompt);
    window.addEventListener('appinstalled', appInstalled);
    return () => {
      display.removeEventListener('change', updateInstalled);
      window.removeEventListener('beforeinstallprompt', saveInstallPrompt);
      window.removeEventListener('appinstalled', appInstalled);
    };
  }, []);

  useEffect(() => {
    const workers = navigator.serviceWorker;
    if (!workers) return;
    const host = serviceWorkerHost(location.hostname);
    if (host === 'retire') {
      void workers.getRegistrations().then(registrations =>
        Promise.allSettled(registrations.map(current => current.unregister()))).catch(() => {});
      return;
    }
    if (process.env.NODE_ENV !== 'production' || host !== 'register') return;
    let previous = workers.controller;
    let active = true;
    function changeController() {
      if (previous && workers.controller !== previous) setUpdateAvailable(true);
      previous = workers.controller;
      refreshStatus();
    }
    function checkWaiting() {
      if (active && workers.controller && registration.current?.waiting) setUpdateAvailable(true);
    }
    function trackInstall() {
      const pending = registration.current?.installing;
      pending?.addEventListener('statechange', () => {
        checkWaiting();
        if (pending.state === 'redundant' && !workers.controller && active) setEnabled(false);
      });
    }
    function checkForUpdate() {
      if (document.visibilityState === 'visible') {
        void registration.current?.update().catch(() => {});
        refreshStatus();
      }
    }
    workers.addEventListener('controllerchange', changeController);
    document.addEventListener('visibilitychange', checkForUpdate);
    window.addEventListener('online', checkForUpdate);
    void workers.register('/sw.js', { updateViaCache: 'none' }).then(current => {
      if (!active) return;
      registration.current = current;
      setEnabled(true);
      current.addEventListener('updatefound', trackInstall);
      trackInstall();
      checkWaiting();
      refreshStatus();
    }, error => {
      if (active) console.warn('FileKit offline setup failed.', error);
    });
    return () => {
      active = false;
      statusRequest.current?.close();
      registration.current?.removeEventListener('updatefound', trackInstall);
      workers.removeEventListener('controllerchange', changeController);
      document.removeEventListener('visibilitychange', checkForUpdate);
      window.removeEventListener('online', checkForUpdate);
    };
  }, []);

  function reload() {
    setReloading(true);
    void reloadFileKit();
  }

  return <OfflineContext.Provider value={{ status, enabled, installed, installPrompt, refreshStatus }}>
    {children}
    {updateAvailable && <div className="offline-update" data-accent="green">
      <Notice>
        <div className="offline-update-content">
          <div><strong>Update available</strong><p>Save your work before reloading.</p></div>
          <Button type="button" disabled={reloading} onClick={reload}>Reload</Button>
        </div>
      </Notice>
    </div>}
  </OfflineContext.Provider>;
}

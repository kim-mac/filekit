import { defaultWatermark, isWatermarkLogo, parseWatermarkSettings, type WatermarkLogo, type WatermarkSettings } from './watermark-options';

const settingsKey = 'filekit:image-watermark';
const logoKey = `${settingsKey}:logo`;
const browserStorage = () => localStorage;
type PickStorage<Key extends keyof Storage> = () => Pick<Storage, Key>;

export function loadWatermarkSettings(storage: PickStorage<'getItem'> = browserStorage) {
  try {
    return parseWatermarkSettings(JSON.parse(storage().getItem(settingsKey) ?? 'null'));
  } catch {
    return defaultWatermark();
  }
}

export function saveWatermarkSettings(settings: WatermarkSettings, storage: PickStorage<'setItem'> = browserStorage) {
  try { storage().setItem(settingsKey, JSON.stringify(parseWatermarkSettings(settings))); } catch { /* storage is optional */ }
}

export function clearWatermarkSettings() {
  try { localStorage.removeItem(settingsKey); } catch { /* storage is optional */ }
}

function openLogoStore() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(settingsKey, 1);
    let blocked = false;
    request.onupgradeneeded = () => request.result.createObjectStore('logos');
    request.onblocked = () => { blocked = true; reject(new Error('Logo storage is blocked.')); };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => { if (blocked) request.result.close(); else resolve(request.result); };
  });
}

async function withLogoStore<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>) {
  const database = await openLogoStore();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction('logos', mode);
      const request = operation(transaction.objectStore('logos'));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

let pendingWrite = Promise.resolve();

export async function loadWatermarkLogo() {
  try {
    await pendingWrite;
    const value: unknown = await withLogoStore('readonly', store => store.get('last'));
    if (!isWatermarkLogo(value)) return;
    let id: string | null = null;
    try { id = localStorage.getItem(logoKey); } catch { /* IndexedDB can work independently */ }
    return id === null || id === value.id ? value : undefined;
  } catch {
    return undefined;
  }
}

export function saveWatermarkLogo(logo?: WatermarkLogo) {
  // Keep a rapid reload from restoring the previous logo before the IndexedDB write finishes.
  try { localStorage.setItem(logoKey, logo?.id ?? ''); } catch { /* IndexedDB can work independently */ }
  pendingWrite = pendingWrite.then(async () => {
    try {
      if (logo) await withLogoStore('readwrite', store => store.put(logo, 'last'));
      else await withLogoStore('readwrite', store => store.delete('last'));
    } catch { /* the current session keeps working without storage */ }
  });
  return pendingWrite;
}

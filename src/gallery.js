/**
 * Temporary Screenshot Gallery backed by IndexedDB.
 * Automatically clears stored frames if the tab remained closed longer than GALLERY_TTL_MS (30 min).
 */

const DB_NAME = 'pangea_temp_gallery_db_v1';
const STORE_NAME = 'screenshots';
const LAST_SEEN_KEY = 'pangea_gallery_last_seen_ms_v1';
export const GALLERY_TTL_MS = 30 * 60 * 1000; // 30 minutes closed -> auto-clear

export function isGalleryExpired(lastSeenMs, nowMs = Date.now(), ttlMs = GALLERY_TTL_MS) {
  if (!lastSeenMs || !Number.isFinite(lastSeenMs)) return false;
  return nowMs - lastSeenMs > ttlMs;
}

export function touchGalleryHeartbeat(storage = globalThis.localStorage, nowMs = Date.now()) {
  if (!storage) return;
  try {
    storage.setItem(LAST_SEEN_KEY, String(nowMs));
  } catch {
    // Ignore storage errors
  }
}

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no disponible'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function clearGallery() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

/**
 * Checks whether the tab was closed longer than GALLERY_TTL_MS and purges stale captures.
 */
export async function initTemporaryGallery(storage = globalThis.localStorage) {
  let expired = false;
  if (storage) {
    const raw = Number(storage.getItem(LAST_SEEN_KEY) || 0);
    if (raw > 0 && isGalleryExpired(raw)) {
      await clearGallery().catch(() => {});
      expired = true;
    }
  }
  touchGalleryHeartbeat(storage);
  return { expired };
}

export async function saveScreenshotToGallery({ blob, filename, width, height, meta }) {
  const db = await openDb();
  const item = {
    id: `shot_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    blob,
    filename,
    width,
    height,
    meta,
    createdAt: new Date().toISOString(),
  };

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(item);
    tx.oncomplete = () => {
      db.close();
      touchGalleryHeartbeat();
      resolve(item);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function listGalleryScreenshots() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => {
      db.close();
      const items = Array.isArray(req.result) ? req.result : [];
      items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      resolve(items);
    };
    req.onerror = () => {
      db.close();
      reject(req.error);
    };
  });
}

export async function deleteGalleryScreenshot(id) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

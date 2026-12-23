/**
 * IndexedDB binary store for local/cached workspace files (DWG, DXF, PDF, Images).
 * Avoids localStorage 5 MB quota errors and lets the in-app CAD/PDF viewer reopen files instantly.
 * Automatically prunes least-recently-used (LRU) cached blobs beyond MAX_CACHED_FILES and wipes cleanly on logout.
 */

const FILE_DB_NAME = 'f-crm-files';
const FILE_STORE_NAME = 'blobs';
export const MAX_CACHED_FILES = 40;

export interface StoredFileBlob {
  id: string;
  fileName: string;
  mimeType: string;
  buffer: ArrayBuffer;
  savedAt: string;
  lastAccessedAt?: number;
}

export interface EvictionCandidate {
  id: string;
  savedAt: string;
  lastAccessedAt?: number;
}

function recencyTimestamp(item: EvictionCandidate): number {
  if (typeof item.lastAccessedAt === 'number' && Number.isFinite(item.lastAccessedAt)) {
    return item.lastAccessedAt;
  }
  const parsed = Date.parse(item.savedAt || '');
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Pure LRU selector: returns the IDs to evict so at most `maxCount` most-recently-accessed entries remain.
 */
export function selectLruEvictionIds(
  items: EvictionCandidate[],
  maxCount = MAX_CACHED_FILES,
): string[] {
  if (items.length <= maxCount) return [];
  const sorted = [...items].sort((a, b) => {
    const diff = recencyTimestamp(a) - recencyTimestamp(b);
    if (diff !== 0) return diff;
    return a.id.localeCompare(b.id);
  });
  return sorted.slice(0, items.length - maxCount).map((entry) => entry.id);
}

function openFileDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB не се поддържа'));
      return;
    }
    const req = indexedDB.open(FILE_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(FILE_STORE_NAME)) {
        db.createObjectStore(FILE_STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Хранилището за файлове не може да бъде отворено'));
  });
}

export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const clean = base64.includes(',') ? base64.slice(base64.indexOf(',') + 1) : base64;
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes.buffer;
}

async function pruneOldBlobs(db: IDBDatabase): Promise<void> {
  try {
    const items = await new Promise<EvictionCandidate[]>((resolve) => {
      const tx = db.transaction(FILE_STORE_NAME, 'readonly');
      const req = tx.objectStore(FILE_STORE_NAME).getAll();
      req.onsuccess = () => {
        const all = (req.result as StoredFileBlob[] | undefined) ?? [];
        resolve(
          all.map((r) => ({
            id: r.id,
            savedAt: r.savedAt || '',
            lastAccessedAt: r.lastAccessedAt,
          })),
        );
      };
      req.onerror = () => resolve([]);
    });
    const toRemove = selectLruEvictionIds(items, MAX_CACHED_FILES);
    if (toRemove.length === 0) return;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(FILE_STORE_NAME, 'readwrite');
      const store = tx.objectStore(FILE_STORE_NAME);
      for (const id of toRemove) {
        store.delete(id);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // Non-fatal cleanup
  }
}

export async function saveLocalFileBlob(
  id: string,
  buffer: ArrayBuffer,
  fileName: string,
  mimeType: string,
): Promise<void> {
  try {
    const db = await openFileDb();
    const nowMs = Date.now();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(FILE_STORE_NAME, 'readwrite');
      const record: StoredFileBlob = {
        id,
        fileName,
        mimeType,
        buffer,
        savedAt: new Date(nowMs).toISOString(),
        lastAccessedAt: nowMs,
      };
      tx.objectStore(FILE_STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Записът на файла беше отменен'));
    });
    await pruneOldBlobs(db);
  } catch {
    // Non-fatal in private browsing or test environments without IndexedDB
  }
}

export async function getLocalFileBlob(id: string): Promise<StoredFileBlob | null> {
  try {
    const db = await openFileDb();
    return await new Promise<StoredFileBlob | null>((resolve) => {
      const tx = db.transaction(FILE_STORE_NAME, 'readwrite');
      const store = tx.objectStore(FILE_STORE_NAME);
      let found: StoredFileBlob | null = null;
      const req = store.get(id);
      req.onsuccess = () => {
        const res = req.result as StoredFileBlob | undefined;
        if (!res || !res.buffer) {
          found = null;
          return;
        }
        const updated: StoredFileBlob = { ...res, lastAccessedAt: Date.now() };
        found = updated;
        try {
          const putReq = store.put(updated);
          putReq.onerror = () => {
            // Non-fatal LRU touch error; keep resolved blob in memory
          };
        } catch {
          // Non-fatal LRU touch error; keep resolved blob in memory
        }
      };
      req.onerror = () => {
        found = null;
      };
      tx.oncomplete = () => resolve(found);
      tx.onerror = () => resolve(found);
      tx.onabort = () => resolve(found);
    });
  } catch {
    return null;
  }
}

export async function deleteLocalFileBlob(id: string): Promise<void> {
  try {
    const db = await openFileDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(FILE_STORE_NAME, 'readwrite');
      tx.objectStore(FILE_STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // Ignore cleanup errors
  }
}

export async function clearAllLocalFileBlobs(): Promise<void> {
  try {
    const db = await openFileDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(FILE_STORE_NAME, 'readwrite');
      tx.objectStore(FILE_STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // Ignore cleanup errors
  }
}

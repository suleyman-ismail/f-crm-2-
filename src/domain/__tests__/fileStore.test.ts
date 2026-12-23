import { afterEach, describe, expect, it, vi } from 'vitest';
import { getLocalFileBlob, selectLruEvictionIds, type StoredFileBlob } from '@/data/fileStore';

describe('fileStore LRU eviction & transaction commit', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('evicts least-recently-accessed files while preserving recently reopened older files', () => {
    const items = [
      { id: 'old_reopened', savedAt: '2026-12-01T10:00:00Z', lastAccessedAt: 5000 },
      { id: 'mid_stale', savedAt: '2026-12-10T10:00:00Z', lastAccessedAt: 2000 },
      { id: 'legacy_no_access_field', savedAt: '2026-12-02T10:00:00Z' },
      { id: 'newest', savedAt: '2026-12-20T10:00:00Z', lastAccessedAt: 4000 },
    ];

    const epochItems = [
      {
        id: 'old_reopened',
        savedAt: '2026-12-01T10:00:00Z',
        lastAccessedAt: Date.parse('2026-12-21T12:00:00Z'),
      },
      {
        id: 'mid_stale',
        savedAt: '2026-12-10T10:00:00Z',
        lastAccessedAt: Date.parse('2026-12-10T10:00:00Z'),
      },
      {
        id: 'legacy_oldest',
        savedAt: '2026-12-02T10:00:00Z',
      },
      {
        id: 'newest',
        savedAt: '2026-12-20T10:00:00Z',
        lastAccessedAt: Date.parse('2026-12-20T10:00:00Z'),
      },
    ];

    expect(selectLruEvictionIds(items, 4)).toEqual([]);
    expect(selectLruEvictionIds(epochItems, 2)).toEqual(['legacy_oldest', 'mid_stale']);
  });

  it('waits for tx.oncomplete after updating lastAccessedAt before resolving getLocalFileBlob', async () => {
    const stored: StoredFileBlob = {
      id: 'wrk_dwg_1',
      fileName: 'plan.dwg',
      mimeType: 'application/octet-stream',
      buffer: new Uint8Array([1, 2, 3]).buffer,
      savedAt: '2026-12-01T10:00:00Z',
      lastAccessedAt: 1000,
    };
    let committedRecord: StoredFileBlob | null = null;
    let triggerTxComplete: (() => void) | null = null;

    const fakeIndexedDb = {
      open: () => {
        const openReq: Record<string, unknown> = {};
        queueMicrotask(() => {
          openReq.result = {
            objectStoreNames: { contains: () => true },
            transaction: () => {
              const tx: Record<string, unknown> = {
                objectStore: () => ({
                  get: () => {
                    const getReq: Record<string, unknown> = {};
                    queueMicrotask(() => {
                      getReq.result = stored;
                      (getReq.onsuccess as (() => void) | undefined)?.();
                    });
                    return getReq;
                  },
                  put: (record: StoredFileBlob) => {
                    committedRecord = record;
                    return {};
                  },
                }),
              };
              triggerTxComplete = () => {
                (tx.oncomplete as (() => void) | undefined)?.();
              };
              return tx;
            },
          };
          (openReq.onsuccess as (() => void) | undefined)?.();
        });
        return openReq;
      },
    };
    vi.stubGlobal('indexedDB', fakeIndexedDb);

    let resolved = false;
    const promise = getLocalFileBlob('wrk_dwg_1').then((res) => {
      resolved = true;
      return res;
    });

    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    // Must NOT resolve before tx.oncomplete fires
    expect(resolved).toBe(false);
    expect(committedRecord).not.toBeNull();
    expect((committedRecord as StoredFileBlob | null)?.lastAccessedAt).toBeGreaterThan(1000);

    (triggerTxComplete as (() => void) | null)?.();
    const result = await promise;
    expect(resolved).toBe(true);
    expect(result?.id).toBe('wrk_dwg_1');
    expect(result?.lastAccessedAt).toBe((committedRecord as StoredFileBlob | null)?.lastAccessedAt);
  });

  it('still resolves the read blob cleanly if tx.onerror fires during LRU touch', async () => {
    const stored: StoredFileBlob = {
      id: 'wrk_pdf_1',
      fileName: 'teklif.pdf',
      mimeType: 'application/pdf',
      buffer: new Uint8Array([9, 8, 7]).buffer,
      savedAt: '2026-12-01T10:00:00Z',
      lastAccessedAt: 1000,
    };

    const fakeIndexedDb = {
      open: () => {
        const openReq: Record<string, unknown> = {};
        queueMicrotask(() => {
          openReq.result = {
            objectStoreNames: { contains: () => true },
            transaction: () => {
              const tx: Record<string, unknown> = {
                objectStore: () => ({
                  get: () => {
                    const getReq: Record<string, unknown> = {};
                    queueMicrotask(() => {
                      getReq.result = stored;
                      (getReq.onsuccess as (() => void) | undefined)?.();
                      queueMicrotask(() => {
                        (tx.onerror as (() => void) | undefined)?.();
                      });
                    });
                    return getReq;
                  },
                  put: () => ({}),
                }),
              };
              return tx;
            },
          };
          (openReq.onsuccess as (() => void) | undefined)?.();
        });
        return openReq;
      },
    };
    vi.stubGlobal('indexedDB', fakeIndexedDb);

    const result = await getLocalFileBlob('wrk_pdf_1');
    expect(result?.id).toBe('wrk_pdf_1');
  });
});

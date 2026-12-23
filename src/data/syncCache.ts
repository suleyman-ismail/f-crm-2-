/**
 * Session-scoped client snapshot cache & persistent background mutation queue.
 * Enables < 50 ms startup hydration and 0 ms optimistic UI writes with automatic Drive sync.
 * Security: bound to the active session fingerprint and completely wiped on logout / 401 / URL change.
 */

import type { BootstrapPayload, SyncMetadata } from '@/types/crm';

const LS_SNAPSHOT_CACHE = 'fcrm_snapshot_cache_v1';
const LS_MUTATION_QUEUE = 'fcrm_mutation_queue_v1';
const MAX_INLINE_PREVIEW_CHARS = 80_000;
const MAX_TOTAL_LETTERHEAD_CACHE_CHARS = 300_000;

export interface CachedSnapshotRecord {
  scopeKey: string;
  cachedAt: string;
  syncMeta: SyncMetadata | null;
  payload: BootstrapPayload;
}

export interface QueuedMutation {
  id: string;
  scopeKey: string;
  action: string;
  payload: Record<string, unknown>;
  tempId?: string;
  entityKind?:
    | 'customer'
    | 'workspaceItem'
    | 'itemComment'
    | 'pricingItem'
    | 'customerMessage'
    | 'task'
    | 'calendarEvent'
    | 'journalEntry';
  createdAt: string;
  attempts: number;
  lastError?: string;
}

export function secureUid(prefix: string): string {
  if (typeof crypto !== 'undefined') {
    if (typeof crypto.randomUUID === 'function') {
      return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
    }
    if (typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(6);
      crypto.getRandomValues(bytes);
      const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      return `${prefix}_${hex}`;
    }
  }
  return `${prefix}_${Date.now().toString(36)}`;
}

/**
 * Computes a short, non-reversible scope fingerprint for (apiUrl, token)
 * so cached snapshots & queued mutations never bleed across users or environments.
 */
export function computeScopeKey(apiUrl: string, token: string): string {
  if (!token) return '';
  const input = `${apiUrl.trim()}|${token}`;
  let h1 = 2166136261;
  let h2 = 16777619;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 16777619);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 2246822519);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

function compactPayloadForStorage(
  payload: BootstrapPayload,
  stripAllBinary = false,
): BootstrapPayload {
  let remainingLetterheadBudget = stripAllBinary ? 0 : MAX_TOTAL_LETTERHEAD_CACHE_CHARS;
  const compactedTemplates = (payload.quoteTemplates ?? []).map((tpl) => {
    const raw = tpl.letterheadDataUrl || '';
    if (!raw) return tpl;
    if (stripAllBinary || raw.length > remainingLetterheadBudget) {
      return { ...tpl, letterheadDataUrl: '' };
    }
    remainingLetterheadBudget -= raw.length;
    return tpl;
  });

  return {
    ...payload,
    quoteTemplates: compactedTemplates,
    customerEmails: stripAllBinary
      ? (payload.customerEmails ?? []).map((em) =>
          em.bodyText.length > 1200 ? { ...em, bodyText: em.bodyText.slice(0, 1200) } : em,
        )
      : payload.customerEmails,
    workspaceItems: payload.workspaceItems.map((item) =>
      stripAllBinary || (item.previewDataUrl && item.previewDataUrl.length > MAX_INLINE_PREVIEW_CHARS)
        ? { ...item, previewDataUrl: undefined }
        : item,
    ),
  };
}

export function readCachedSnapshot(apiUrl: string, token: string): CachedSnapshotRecord | null {
  if (typeof localStorage === 'undefined') return null;
  const scopeKey = computeScopeKey(apiUrl, token);
  if (!scopeKey) return null;
  try {
    const raw = localStorage.getItem(LS_SNAPSHOT_CACHE);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedSnapshotRecord;
    if (!parsed || parsed.scopeKey !== scopeKey || !parsed.payload?.user?.id) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function writeCachedSnapshot(
  apiUrl: string,
  token: string,
  payload: BootstrapPayload,
  syncMeta: SyncMetadata | null,
): void {
  if (typeof localStorage === 'undefined') return;
  const scopeKey = computeScopeKey(apiUrl, token);
  if (!scopeKey) return;
  const record: CachedSnapshotRecord = {
    scopeKey,
    cachedAt: new Date().toISOString(),
    syncMeta,
    payload: compactPayloadForStorage(payload),
  };
  try {
    localStorage.setItem(LS_SNAPSHOT_CACHE, JSON.stringify(record));
  } catch {
    // Storage quota exceeded: retry once without binary previews/letterheads before clearing
    try {
      const strippedRecord: CachedSnapshotRecord = {
        ...record,
        payload: compactPayloadForStorage(payload, true),
      };
      localStorage.setItem(LS_SNAPSHOT_CACHE, JSON.stringify(strippedRecord));
    } catch {
      try {
        localStorage.removeItem(LS_SNAPSHOT_CACHE);
      } catch {
        // ignore
      }
    }
  }
}

export function clearCachedSnapshot(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(LS_SNAPSHOT_CACHE);
  } catch {
    // ignore
  }
}

export function readMutationQueue(apiUrl: string, token: string): QueuedMutation[] {
  if (typeof localStorage === 'undefined') return [];
  const scopeKey = computeScopeKey(apiUrl, token);
  if (!scopeKey) return [];
  try {
    const raw = localStorage.getItem(LS_MUTATION_QUEUE);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as QueuedMutation[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((m) => m && m.scopeKey === scopeKey);
  } catch {
    return [];
  }
}

export function writeMutationQueue(queue: QueuedMutation[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    if (queue.length === 0) {
      localStorage.removeItem(LS_MUTATION_QUEUE);
    } else {
      localStorage.setItem(LS_MUTATION_QUEUE, JSON.stringify(queue));
    }
  } catch {
    // ignore
  }
}

export function clearMutationQueue(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(LS_MUTATION_QUEUE);
  } catch {
    // ignore
  }
}

export function remapTempIdInQueue(
  queue: QueuedMutation[],
  tempId: string,
  realId: string,
): QueuedMutation[] {
  return queue.map((item) => {
    let changed = false;
    const nextPayload: Record<string, unknown> = { ...item.payload };
    for (const key of ['id', 'itemId', 'customerId', 'messageId']) {
      if (nextPayload[key] === tempId) {
        nextPayload[key] = realId;
        changed = true;
      }
    }
    return changed ? { ...item, payload: nextPayload } : item;
  });
}

export function isLikelyNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  if (!(err instanceof Error)) return false;
  if (err.name === 'TypeError') return true;
  const msg = err.message.toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('timeout') ||
    msg.includes('сървърна грешка (50') ||
    msg.includes('сървърна грешка (503') ||
    msg.includes('сървърна грешка (504') ||
    msg.includes('записва друга операция') ||
    msg.includes('sunucu hatası (50') ||
    msg.includes('sunucu hatası (503') ||
    msg.includes('sunucu hatası (504') ||
    msg.includes('başka bir işlemi kaydediyor')
  );
}

import { api, type FoodLog, type QuickSaveReceipt } from '../api/client';

interface LocalDraftBase { id: string; owner: string; dateKey: string; created: number }
type QuickDraftInput = { kind: 'text'; text: string; mealType?: FoodLog['mealType']; attempted?: true; reference?: { query: string; grams: number } } |
  { kind: 'activity'; text: string; attempted?: true };
type DraftInput = QuickDraftInput | { kind: 'photo'; image: string };
export type QuickDraft = LocalDraftBase & QuickDraftInput;
export type LocalDraft = QuickDraft | (LocalDraftBase & { kind: 'photo'; image: string });
const profileKey = 'kalre-draft-profile';
const draftStore = 'drafts';
const fallbackPrefix = 'kalre-quick-draft:';
const maxAge = 30 * 86_400_000;

async function draftsDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('kalre-drafts', 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore(draftStore, { keyPath: 'id' });
      store.createIndex('owner', 'owner');
      store.createIndex('created', 'created');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export function rememberDraftProfile(owner: string, timezone?: string) {
  try { localStorage.setItem(profileKey, JSON.stringify({ owner, timezone })); } catch {}
}

export function forgetDraftProfile() {
  try { localStorage.removeItem(profileKey); } catch {}
}

export function lastDraftProfile(): { owner: string; timezone?: string } | null {
  try {
    const value = JSON.parse(localStorage.getItem(profileKey) ?? 'null');
    return typeof value?.owner === 'string' ? value : null;
  } catch { return null; }
}

export function makeDraft<T extends DraftInput>(owner: string, dateKey: string, content: T): LocalDraftBase & T {
  return { id: crypto.randomUUID(), owner, dateKey, created: Date.now(), ...content };
}

export async function submitQuickDraft(draft: QuickDraft): Promise<QuickSaveReceipt> {
  if (draft.kind === 'activity') {
    return { kind: 'activity', log: await api.logActivityText(draft.text, draft.dateKey, draftRequest(draft)) };
  }
  const { batchLogs, batchRequestId: _batchId, ...log } =
    await api.logFoodText(draft.text, draft.mealType, draft.dateKey, draftRequest(draft), draft.reference);
  return { kind: 'food', logs: batchLogs ?? [log] };
}

export function draftRequest(draft: LocalDraft) {
  return { requestId: draft.id, draftOwner: draft.owner };
}

export async function listLocalDrafts(owner: string): Promise<LocalDraft[]> {
  const fallback: QuickDraft[] = [];
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(fallbackPrefix)) continue;
      const entry = JSON.parse(localStorage.getItem(key) ?? 'null') as QuickDraft | null;
      if (entry && entry.owner === owner && entry.created >= Date.now() - maxAge) fallback.push(entry);
    }
  } catch { /* IndexedDB is used when available. */ }
  const db = await draftsDatabase().catch(() => null);
  if (!db) return fallback.sort((a, b) => b.created - a.created);
  try {
    const stored = await new Promise<LocalDraft[]>((resolve, reject) => {
      const transaction = db.transaction(draftStore, 'readwrite');
      const store = transaction.objectStore(draftStore);
      const cutoff = Date.now() - maxAge;
      const expired = store.index('created').openCursor(IDBKeyRange.upperBound(cutoff, true));
      expired.onsuccess = () => {
        if (expired.result) { expired.result.delete(); expired.result.continue(); }
      };
      const request = store.index('owner').getAll(owner);
      transaction.oncomplete = () => resolve((request.result as LocalDraft[]).filter((draft) => draft.created >= cutoff)
        .sort((a, b) => b.created - a.created));
      transaction.onabort = () => reject(transaction.error);
    }).catch(() => []);
    const unique = new Map([...fallback, ...stored].map((draft) => [draft.id, draft]));
    return [...unique.values()].sort((a, b) => b.created - a.created);
  } finally { db.close(); }
}

async function updateStore(update: (store: IDBObjectStore) => void) {
  const db = await draftsDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(draftStore, 'readwrite');
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
      update(transaction.objectStore(draftStore));
    });
  } finally { db.close(); }
}

export async function saveLocalDraft(draft: LocalDraft) {
  const existing = await listLocalDrafts(draft.owner);
  if (existing.length >= 20 && !existing.some((item) => item.id === draft.id)) throw new Error('Local draft limit reached');
  try { await updateStore((store) => store.put(draft)); }
  catch (error) {
    if (draft.kind === 'photo') throw error;
    localStorage.setItem(fallbackPrefix + draft.id, JSON.stringify(draft));
  }
}

export async function removeLocalDraft(id: string) {
  let removedFallback = false;
  try {
    const key = fallbackPrefix + id;
    removedFallback = localStorage.getItem(key) !== null;
    localStorage.removeItem(key);
  } catch { /* The main store can still remove this draft. */ }
  await updateStore((store) => store.delete(id)).catch((error) => { if (!removedFallback) throw error; });
}

const TOKEN_KEY = 'kalre_device_token_v1';
const DB_NAME = 'kalre_device_identity';
const STORE_NAME = 'kv';

let cachedToken: string | null = null;
let cachedFingerprint: string | null = null;

function generateToken(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `dt_${crypto.randomUUID().replace(/-/g, '')}`;
    }
  } catch { /* fallback */ }
  return `dt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 16)}`;
}

function readLocalToken(): string | null {
  try {
    const value = localStorage.getItem(TOKEN_KEY);
    return value && value.length >= 12 ? value : null;
  } catch {
    return null;
  }
}

function writeLocalToken(token: string): void {
  try {
    localStorage.setItem(TOKEN_KEY, token);
  } catch { /* ignore */ }
}

function openIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readIdbToken(): Promise<string | null> {
  const db = await openIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(TOKEN_KEY);
      req.onsuccess = () => {
        const val = typeof req.result === 'string' ? req.result : null;
        db.close();
        resolve(val && val.length >= 12 ? val : null);
      };
      req.onerror = () => { db.close(); resolve(null); };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

async function writeIdbToken(token: string): Promise<void> {
  const db = await openIdb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(token, TOKEN_KEY);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); resolve(); };
    } catch {
      db.close();
      resolve();
    }
  });
}

async function sha256Hex(input: string): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const bytes = new TextEncoder().encode(input);
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
    }
  } catch { /* fallback */ }
  let hash = 5381;
  for (let i = 0; i < input.length; i++) {
    hash = ((hash << 5) + hash) ^ input.charCodeAt(i);
  }
  return `fb_${(hash >>> 0).toString(16)}`;
}

export async function getDeviceIdentity(): Promise<{ token: string; fingerprint: string }> {
  if (!cachedToken) {
    const fromLocal = readLocalToken();
    const fromIdb = await readIdbToken();
    const resolved = fromLocal ?? fromIdb ?? generateToken();
    cachedToken = resolved;
    if (!fromLocal) writeLocalToken(resolved);
    if (!fromIdb) void writeIdbToken(resolved);
  }
  if (!cachedFingerprint) {
    const nav = typeof navigator !== 'undefined' ? navigator : undefined;
    const scr = typeof screen !== 'undefined' ? screen : undefined;
    const parts = [
      nav?.userAgent?.slice(0, 120) ?? '',
      nav?.language ?? '',
      (nav?.languages ?? []).slice(0, 4).join(','),
      nav?.platform ?? '',
      String(nav?.hardwareConcurrency ?? ''),
      String((nav as { deviceMemory?: number } | undefined)?.deviceMemory ?? ''),
      Intl.DateTimeFormat().resolvedOptions().timeZone ?? '',
      `${scr?.width ?? 0}x${scr?.height ?? 0}x${scr?.colorDepth ?? 0}`,
      String(typeof window !== 'undefined' ? window.devicePixelRatio ?? 1 : 1)
    ].join('|');
    cachedFingerprint = `fp_${await sha256Hex(parts)}`;
  }
  return { token: cachedToken, fingerprint: cachedFingerprint };
}

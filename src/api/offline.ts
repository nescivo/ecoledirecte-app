// Data kept on the device when "Stay signed in" is checked: the site opens and stays
// usable without a network. Nothing is kept otherwise; everything is cleared on logout.
// The password is never saved, only the session tokens and the displayed data.

const REMEMBER_KEY = 'ed-remember';
const DB_NAME = 'mon-ecole';
const STORE = 'data';

export function rememberEnabled(): boolean {
  try {
    return localStorage.getItem(REMEMBER_KEY) === '1';
  } catch {
    return false;
  }
}

export function setRemember(on: boolean) {
  try {
    if (on) localStorage.setItem(REMEMBER_KEY, '1');
    else localStorage.removeItem(REMEMBER_KEY);
  } catch {
    /* storage unavailable */
  }
}

/** Session storage: the device if "Stay signed in", otherwise the tab only. */
export function sessionStore(): Storage | undefined {
  try {
    return rememberEnabled() ? localStorage : sessionStorage;
  } catch {
    return undefined;
  }
}

let dbPromise: Promise<IDBDatabase> | undefined;
function db(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB indisponible'));
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    dbPromise.catch(() => (dbPromise = undefined));
  }
  return dbPromise;
}

function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return db().then(
    (d) =>
      new Promise<T | undefined>((resolve, reject) => {
        const t = d.transaction(STORE, mode);
        const req = run(t.objectStore(STORE));
        t.oncomplete = () => resolve(req ? req.result : undefined);
        t.onerror = () => reject(t.error);
      }),
  );
}

export interface Saved<T> {
  /** Time it was saved (ms). */
  t: number;
  v: T;
}

export const offline = {
  async put<T>(key: string, v: T) {
    if (!rememberEnabled()) return;
    try {
      await tx('readwrite', (s) => s.put({ t: Date.now(), v } satisfies Saved<T>, key));
    } catch {
      /* quota or private mode: harmless */
    }
  },
  async get<T>(key: string): Promise<Saved<T> | undefined> {
    if (!rememberEnabled()) return undefined;
    try {
      return (await tx<Saved<T>>('readonly', (s) => s.get(key))) ?? undefined;
    } catch {
      return undefined;
    }
  },
  async clear() {
    try {
      await tx('readwrite', (s) => s.clear());
    } catch {
      /* ignored */
    }
  },
};

/** Error caused by the network (offline, EcoleDirecte or the proxy unreachable), not by the session or the data. */
export function isNetworkError(e: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  if (e instanceof TypeError) return true;
  const code = (e as { code?: number } | null)?.code;
  return code === 502 || code === 503 || code === 504;
}

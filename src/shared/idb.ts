/** Minimal promise wrapper over IndexedDB key-value stores. No dependency, no schema migrations. */
export interface KV<T> {
  get(key: string): Promise<T | undefined>;
  set(key: string, value: T): Promise<void>;
  delete(key: string): Promise<void>;
  getAll(): Promise<T[]>;
  keys(): Promise<string[]>;
}

const dbs = new Map<string, Promise<IDBDatabase>>();

function open(dbName: string, stores: readonly string[]): Promise<IDBDatabase> {
  let p = dbs.get(dbName);
  if (!p) {
    p = new Promise((resolve, reject) => {
      // Version = number of stores, so adding a store later upgrades the DB.
      const req = indexedDB.open(dbName, stores.length);
      req.onupgradeneeded = () => {
        for (const s of stores) if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    dbs.set(dbName, p);
  }
  return p;
}

const wrap = <R>(req: IDBRequest<R>) =>
  new Promise<R>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

/** All stores of a DB must be declared up front (same list every call). */
export function kv<T>(dbName: string, stores: readonly string[], store: string): KV<T> {
  const tx = async (mode: IDBTransactionMode) => (await open(dbName, stores)).transaction(store, mode).objectStore(store);
  return {
    get: async (key) => wrap<T | undefined>((await tx('readonly')).get(key)),
    set: async (key, value) => void (await wrap((await tx('readwrite')).put(value, key))),
    delete: async (key) => void (await wrap((await tx('readwrite')).delete(key))),
    getAll: async () => wrap<T[]>((await tx('readonly')).getAll()),
    keys: async () => (await wrap((await tx('readonly')).getAllKeys())).map(String),
  };
}

/** Hex SHA-256 of some bytes; stable id for a file regardless of its name. */
export async function sha256(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

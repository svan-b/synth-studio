'use client';

/**
 * Sound kept on the device, by name, in the browser's own file store.
 *
 * Kept as plain bytes with their type beside them. Older iPads can lose the
 * thread of a stored file object when the app is closed, and bytes they keep.
 */

interface Kept {
  data: ArrayBuffer;
  type: string;
}

export interface BlobStore {
  save(key: string, blob: Blob): Promise<boolean>;
  load(key: string): Promise<Blob | null>;
  remove(key: string): Promise<void>;
  keys(): Promise<string[]>;
  clear(): void;
}

export function blobStore(name: string): BlobStore {
  const STORE = 'files';
  const open = (): Promise<IDBDatabase | null> =>
    new Promise((resolve) => {
      try {
        if (typeof indexedDB === 'undefined') return resolve(null);
        const req = indexedDB.open(name, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(STORE);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  const read = async <T>(ask: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> => {
    const db = await open();
    if (!db) return null;
    return new Promise((resolve) => {
      const end = (v: T | null) => {
        db.close();
        resolve(v);
      };
      try {
        const req = ask(db.transaction(STORE, 'readonly').objectStore(STORE));
        req.onsuccess = () => end(req.result ?? null);
        req.onerror = () => end(null);
      } catch {
        end(null);
      }
    });
  };
  const write = async (change: (s: IDBObjectStore) => void): Promise<boolean> => {
    const db = await open();
    if (!db) return false;
    return new Promise((resolve) => {
      const end = (ok: boolean) => {
        db.close();
        resolve(ok);
      };
      try {
        const tx = db.transaction(STORE, 'readwrite');
        change(tx.objectStore(STORE));
        tx.oncomplete = () => end(true);
        tx.onerror = () => end(false);
        // With no room left the save is called off, not failed, and would otherwise never answer.
        tx.onabort = () => end(false);
      } catch {
        end(false);
      }
    });
  };
  return {
    async save(key, blob) {
      const kept: Kept = { data: await blob.arrayBuffer(), type: blob.type };
      return write((s) => s.put(kept, key));
    },
    async load(key) {
      const kept = await read<Kept | undefined>((s) => s.get(key));
      return kept?.data ? new Blob([kept.data], { type: kept.type }) : null;
    },
    async remove(key) {
      await write((s) => s.delete(key));
    },
    async keys() {
      return ((await read((s) => s.getAllKeys())) ?? []).map(String);
    },
    clear() {
      try {
        if (typeof indexedDB !== 'undefined') indexedDB.deleteDatabase(name);
      } catch {
        /* nothing kept */
      }
    },
  };
}

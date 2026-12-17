// In-memory PrivateStore for cloud development. Nothing touches the disk.
import type { PrivateStore, StoreNamespace } from '../../src/contracts/index.ts';

export function createMemoryStore(): PrivateStore {
  const data = new Map<string, Uint8Array>();
  const k = (ns: StoreNamespace, key: string) => {
    if (typeof key !== 'string' || key.length === 0 || key.length > 256) throw new Error('invalid key');
    return `${ns}\u0000${key}`;
  };
  return {
    async get(ns, key) { const v = data.get(k(ns, key)); return v === undefined ? null : v.slice(); },
    async put(ns, key, value) { data.set(k(ns, key), value.slice()); },
    async putIfAbsent(ns, key, value) { const id = k(ns, key); if (data.has(id)) return false; data.set(id, value.slice()); return true; },
    async delete(ns, key) { data.delete(k(ns, key)); },
    async keys(ns) { return [...data.keys()].filter((x) => x.startsWith(`${ns}\u0000`)).map((x) => x.slice(ns.length + 1)).sort(); },
  };
}

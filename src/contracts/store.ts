// Shared contract (owner: Agent 1). Types only. The production implementation lives under the
// private data root outside the repository (SECURITY.md §4); cloud agents use the in-memory store
// in tests/mocks/memoryStore.ts. Keys are opaque and namespaced per agent area.
export type StoreNamespace = 'recognition' | 'activation' | 'ledger' | 'lock' | 'subjects' | 'study' | 'learning-memory';
export interface PrivateStore {
  get(ns: StoreNamespace, key: string): Promise<Uint8Array | null>;
  /** Atomic replace. */
  put(ns: StoreNamespace, key: string, value: Uint8Array): Promise<void>;
  /** Atomic create; false if the key already exists (used for ledger reservations). */
  putIfAbsent(ns: StoreNamespace, key: string, value: Uint8Array): Promise<boolean>;
  delete(ns: StoreNamespace, key: string): Promise<void>;
  keys(ns: StoreNamespace): Promise<readonly string[]>;
}

// SYNTHETIC test-only helper (Agent 4): a PrivateStore view with interleaving hooks.
// Several views over one in-memory store behave like several processes sharing one store:
// separate objects, so no shared in-process lock, deletion generation or listener. Hooks run
// before or after the next matching operation of THIS view, so a test can place another
// process's work at an exact point (between a write and its check, for example).
import type { PrivateStore, StoreNamespace } from '../../../src/contracts/index.ts';

export type Op = 'get' | 'put' | 'create' | 'delete' | 'keys';
type Match = (ns: StoreNamespace, key: string) => boolean;
interface Hook { readonly op: Op; readonly when: 'before' | 'after'; readonly match: Match; readonly run: () => Promise<void> }

export interface StoreView extends PrivateStore {
  /** Runs `run` before the next `op` of this view whose namespace and key match. */
  before(op: Op, match: Match, run: () => Promise<void>): void;
  /** Runs `run` after the next matching `op` of this view completes (its result is returned afterwards). */
  after(op: Op, match: Match, run: () => Promise<void>): void;
  /** The create-if-absent binding an integrator would supply for this view. */
  readonly create: (ns: 'study' | 'learning-memory', key: string, value: Uint8Array) => Promise<boolean>;
  /** Number of store calls made through this view. */
  readonly calls: number;
}

export function storeView(base: PrivateStore): StoreView {
  const hooks: Hook[] = [];
  let calls = 0;
  const take = (op: Op, when: 'before' | 'after', ns: StoreNamespace, key: string): Hook | undefined => {
    const i = hooks.findIndex((h) => h.op === op && h.when === when && h.match(ns, key));
    return i < 0 ? undefined : hooks.splice(i, 1)[0];
  };
  async function around<T>(op: Op, ns: StoreNamespace, key: string, call: () => Promise<T>): Promise<T> {
    calls++;
    const b = take(op, 'before', ns, key);
    if (b !== undefined) await b.run();
    const result = await call();
    const a = take(op, 'after', ns, key);
    if (a !== undefined) await a.run();
    return result;
  }
  const view: StoreView = {
    get: (ns, key) => around('get', ns, key, () => base.get(ns, key)),
    put: (ns, key, value) => around('put', ns, key, () => base.put(ns, key, value)),
    putIfAbsent: (ns, key, value) => around('create', ns, key, () => base.putIfAbsent(ns, key, value)),
    delete: (ns, key) => around('delete', ns, key, () => base.delete(ns, key)),
    keys: (ns) => around('keys', ns, '', () => base.keys(ns)),
    before(op, match, run) { hooks.push({ op, when: 'before', match, run }); },
    after(op, match, run) { hooks.push({ op, when: 'after', match, run }); },
    create: (ns, key, value) => around('create', ns, key, () => base.putIfAbsent(ns, key, value)),
    get calls() { return calls; },
  };
  return view;
}

/** Every value in both study namespaces, decoded as text (what a disk reader could find). */
export async function rawText(store: PrivateStore): Promise<string> {
  const dec = new TextDecoder();
  let out = '';
  for (const ns of ['study', 'learning-memory'] as const) {
    for (const k of await store.keys(ns)) out += `${ns}/${k}=${dec.decode((await store.get(ns, k)) ?? new Uint8Array())}\n`;
  }
  return out;
}

/** Raw keys of both namespaces, prefixed with the namespace. */
export async function rawKeys(store: PrivateStore): Promise<string[]> {
  const out: string[] = [];
  for (const ns of ['study', 'learning-memory'] as const) for (const k of await store.keys(ns)) out.push(`${ns}/${k}`);
  return out;
}

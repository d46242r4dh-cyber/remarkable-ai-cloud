// SYNTHETIC test-only model of Agent 5's I6 storage PROPOSAL (opaque revision ids, deletion
// generations, putIfAbsent with observed generation, delete, redact, retained revisions). Written
// to test Agent 4's adapter (storeAdapter.ts); it is not Agent 1's store and not production code.
import type { ProposedDataClass, ProposedI6Read, ProposedI6Store, ProposedI6Write } from '../../../src/study/index.ts';

type Ns = 'study' | 'learning-memory';
interface Slot { generation: number; rev: number; current: ProposedI6Read; history: Uint8Array[]; classes: Set<ProposedDataClass> }

export interface I6Model extends ProposedI6Store {
  /** Every byte sequence still held (current and older revisions), as text. */
  everything(): string;
  classesUsed(): ReadonlySet<ProposedDataClass>;
}

export function i6Model(o: { readonly listKeys?: boolean; readonly writer?: string } = {}): I6Model {
  const slots = new Map<string, Slot>();
  const dec = new TextDecoder();
  let counter = 0;
  const classes = new Set<ProposedDataClass>();
  const slot = (ns: Ns, key: string): Slot => {
    const id = `${ns}/${key}`;
    let s = slots.get(id);
    if (s === undefined) { s = { generation: 0, rev: 0, current: { status: 'absent', generation: 0 }, history: [], classes: new Set() }; slots.set(id, s); }
    return s;
  };
  // Opaque: generation, revision, a digest-like counter and the writer; callers must not parse it.
  const newId = (s: Slot) => `g${s.generation}~r${++s.rev}~${(++counter * 2654435761 >>> 0).toString(36)}~${o.writer ?? 'w'}`;
  const ok = (s: Slot, value: Uint8Array): ProposedI6Write => {
    if (s.current.status === 'ok') s.history.push(s.current.value);
    const id = newId(s);
    s.current = { status: 'ok', generation: s.generation, id, value: value.slice() };
    return { ok: true, id };
  };
  const curId = (s: Slot) => (s.current.status === 'ok' || s.current.status === 'deleted' ? s.current.id : null);
  const model: I6Model = {
    limits: { maxValueBytes: 65_536, keyPattern: '^[a-z0-9][a-z0-9_-]{0,127}$' },
    async read(ns, key) { await Promise.resolve(); return slot(ns, key).current; },
    async replace(ns, key, cls, expected, value) {
      await Promise.resolve();
      classes.add(cls);
      const s = slot(ns, key);
      if (s.current.status !== 'ok' || curId(s) !== expected) return { ok: false, reason: 'conflict' };
      return ok(s, value);
    },
    async create(ns, key, cls, observedGeneration, value) {
      await Promise.resolve();
      classes.add(cls);
      const s = slot(ns, key);
      if (s.current.status === 'ok' || s.current.status === 'corrupt') return { ok: false, reason: 'lost-race' };
      if (observedGeneration !== s.generation) return { ok: false, reason: 'stale-generation' };
      return ok(s, value);
    },
    async remove(ns, key, cls, expected) {
      await Promise.resolve();
      classes.add(cls);
      const s = slot(ns, key);
      if (curId(s) !== expected) return { ok: false, reason: 'conflict' };
      // ST-4: tombstone, then generation n+1; older revisions and backups removed.
      s.generation++;
      s.history = [];
      const id = newId(s);
      s.current = { status: 'deleted', generation: s.generation, id };
      return { ok: true, id };
    },
    async redact(ns, key, cls, expected, replacement) {
      await Promise.resolve();
      classes.add(cls);
      const s = slot(ns, key);
      if (s.current.status !== 'ok' || curId(s) !== expected) return { ok: false, reason: 'conflict' };
      const r = ok(s, replacement);
      s.history = []; // ST-5: every older revision and backup removed
      return r;
    },
    ...(o.listKeys === false ? {} : { async keys(ns: Ns) { return [...slots.entries()].filter(([k, v]) => k.startsWith(`${ns}/`) && v.current.status !== 'absent' && v.current.status !== 'deleted').map(([k]) => k.slice(ns.length + 1)).sort(); } }),
    everything() { return [...slots.values()].flatMap((s) => [...s.history, ...(s.current.status === 'ok' ? [s.current.value] : [])]).map((b) => dec.decode(b)).join('\n'); },
    classesUsed() { return classes; },
  };
  return model;
}

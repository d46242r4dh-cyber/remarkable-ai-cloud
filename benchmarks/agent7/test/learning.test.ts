// Agent 7 P7.2 Part G framework tests. Self-contained: Agent 4's code is not needed (local stand-ins for its
// tokenizer and record envelope). The comparisons against Agent 4 itself are in results/a4-*.md.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { candidatesPrefix } from '../learning/dedupe.ts';
import { Conflict, createSegmentedMemory, view } from '../learning/segmented.ts';
import { accountingStore } from '../resilience/lib.ts';

const tokens = (s: string): string[] => s.toLowerCase().split(/\s+/).filter((t) => t.length > 0);
const jac = (a: string[], b: string[]): number => { const A = new Set(a), B = new Set(b); if (A.size === 0 && B.size === 0) return 1; let x = 0; for (const t of A) if (B.has(t)) x++; return x / (A.size + B.size - x); };
const rng = (seed: number) => () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 2 ** 32; };

describe('dedupe prefix filter', () => {
  test('never misses a pair with front Jaccard ≥ 0.85 (small vocabulary, many near-duplicates, empty fronts)', () => {
    const r = rng(7);
    for (let round = 0; round < 20; round++) {
      const vocab = Array.from({ length: 6 + round }, (_, i) => `w${i}`);
      const cards = Array.from({ length: 60 }, () => ({ front: Array.from({ length: Math.floor(r() * 9) }, () => vocab[Math.floor(r() * vocab.length)]).join(' ') }));
      const cand = candidatesPrefix(cards, tokens);
      for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) {
        if (jac(tokens(cards[i]!.front), tokens(cards[j]!.front)) >= 0.85) assert.ok(cand.get(i)?.includes(j), `round ${round}: missed pair ${i},${j}`);
      }
    }
  });
});

describe('segmented learning-memory model', () => {
  const enc = new TextEncoder(), dec = new TextDecoder();
  const sum = (s: string): string => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; return h.toString(16); };
  const deps = {
    encodeRecord: (kind: string, rev: number, data: unknown) => { const body = JSON.stringify(data); return enc.encode(JSON.stringify({ kind, rev, sum: sum(`${kind}${rev}${body}`), data })); },
    decodeRecord: (b: Uint8Array, kind: string) => { const r = JSON.parse(dec.decode(b)); if (r.kind !== kind || sum(`${kind}${r.rev}${JSON.stringify(r.data)}`) !== r.sum) throw Object.assign(new Error('corrupt'), { code: 'STORAGE_CORRUPT' }); return { rev: r.rev, data: r.data }; },
  };
  let t = Date.parse('2026-01-01T00:00:00Z');
  const clock = { now: () => new Date(t) };
  const ev = (k: number, topic = 't1') => ({ topicId: topic, at: new Date(t + k).toISOString(), k });
  const retention = { maxEvents: 50, maxEventAgeDays: 30 };

  test('memory off performs zero store writes', async () => {
    const base = accountingStore(); let writes = 0;
    const v = { ...view(base), put: async () => { writes++; }, putIfAbsent: async () => { writes++; return true; }, delete: async () => { writes++; } };
    assert.equal(await createSegmentedMemory(v, deps, clock, { defaultRetention: retention }).record('nb', ev(1)), 'disabled');
    assert.equal(writes, 0);
  });

  test('retention and ordering match the whole-list reference (filter by age, keep last maxEvents, stable by at)', async () => {
    const sm = createSegmentedMemory(view(accountingStore()), deps, clock, { cap: 4, defaultRetention: retention });
    await sm.enable();
    const r = rng(3); let ref: ReturnType<typeof ev>[] = [];
    for (let k = 0; k < 300; k++) {
      const e = { ...ev(0), at: new Date(t - Math.floor(r() * 3) * 3_600_000).toISOString(), k };
      await sm.record('nb', e);
      ref.push(e); ref.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
      if (k % 37 === 0) t += 2 * 86_400_000;
      const cutoff = t - retention.maxEventAgeDays * 86_400_000;
      ref = ref.filter((x) => Date.parse(x.at) >= cutoff); ref = ref.slice(Math.max(0, ref.length - retention.maxEvents));
      assert.deepEqual((await sm.events('nb')).map((x) => x.k), ref.map((x) => x.k), `step ${k}`);
    }
  });

  test('a stale writer from another process cannot restore events after deleteScope', async () => {
    const base = accountingStore();
    const A = createSegmentedMemory(view(base), deps, clock, { cap: 4, defaultRetention: retention }); await A.enable();
    for (let k = 0; k < 9; k++) await A.record('nb', ev(k));
    let release!: () => void, reached!: () => void;
    const gate = new Promise<void>((res) => { release = res; }), at = new Promise<void>((res) => { reached = res; });
    const B = createSegmentedMemory(view(base), deps, clock, { cap: 4, defaultRetention: retention, onBeforeCommit: async () => { reached(); await gate; } });
    const pending = B.record('nb', ev(99)).then(() => 'committed', (e) => e);
    await at; await A.deleteScope('nb'); release();
    assert.ok((await pending) instanceof Conflict);
    await A.sweep('nb');
    assert.deepEqual(await A.events('nb'), []);
    assert.equal(((await base.keys('learning-memory')) as string[]).filter((k) => k.startsWith('seg.')).length, 0);
  });
});

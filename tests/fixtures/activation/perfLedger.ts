// P1f section J measurement (cloud container only; NOT a laptop measurement).
// Run: node --expose-gc tests/fixtures/activation/perfLedger.ts
// list() of the open delivery states with 10 open entries among N records: the first (full,
// reconciling) scan versus the steady-state indexed list. Latency and memory reported separately.
import { createLedger } from '../../../src/activation/index.ts';
import type { LedgerState } from '../../../src/activation/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';

const OPEN: LedgerState[] = ['composed', 'delivery-pending', 'delivery-unknown', 'needs-owner'];
const k = (i: number) => 'act-v2-' + i.toString(16).padStart(64, '0');
const gc = (globalThis as { gc?: () => void }).gc ?? (() => undefined);
let t = 0;
const clock = () => new Date(Date.UTC(2026, 11, 15, 0, 0, 0, t++));

async function measure(fn: () => Promise<unknown>) {
  gc(); const h0 = process.memoryUsage().heapUsed; const t0 = performance.now();
  await fn();
  return { ms: +(performance.now() - t0).toFixed(1), heapDeltaKB: Math.round((process.memoryUsage().heapUsed - h0) / 1024) };
}
const rows = [];
for (const total of [100, 1_000, 5_000, 10_000]) {
  const store = createMemoryStore();
  const l0 = createLedger(store, clock, async () => 'e1');
  for (let i = 0; i < total; i++) {
    await l0.reserve(k(i), 'ANSWER');
    for (const s of ['processing', 'composed'] as const) await l0.advance(k(i), s);
    if (i >= 10) for (const s of ['delivery-pending', 'delivered'] as const) await l0.advance(k(i), s);
  }
  const l = createLedger(store, clock, async () => 'e1');
  const fullScan = await measure(() => l.list(OPEN));
  const samples = [];
  for (let i = 0; i < 5; i++) samples.push(await measure(() => l.list(OPEN)));
  const keysLedger = await measure(() => store.keys('ledger'));
  const keysActivation = await measure(() => store.keys('activation'));
  const counts = { ledgerKeys: (await store.keys('ledger')).length, activationKeys: (await store.keys('activation')).length };
  rows.push({ records: total, open: 10, entryReads: { fullScan: total, indexed: 10 }, fullScan, indexedMedian: samples.sort((a, b) => a.ms - b.ms)[2], enumerationOnly: { keysLedger, keysActivation }, counts });
}
console.log(JSON.stringify({ environment: 'cloud container (NOT a laptop measurement)', node: process.version, note: 'memoryStore.keys() itself is O(all keys) with a sort; a real store may differ (Agent 1)', rows }, null, 1));

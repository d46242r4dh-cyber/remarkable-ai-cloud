// Agent 5 (I7) journal-on-storage tests: two processes, crashes, leases, cancellation, ambiguous outcomes,
// eventually consistent listing (tests/agent5/models/journalStore.ts). 400 seeded schedules per property.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { runSchedule, reconciliationKeyFor, Coordinator, EventualTablet, rng, storeKeyFor } from './models/journalStore.ts';
import { ContractStoreModel, SimFs } from './models/storeContract.ts';

const SEEDS = Array.from({ length: 400 }, (_, i) => i + 1);

test('[I7 journal] safe rules: no duplicate, no delivered-without-document, nothing re-uploadable once a document exists (400 schedules)', () => {
  const bad = SEEDS.map((s) => [s, runSchedule(s).violations] as const).filter(([, v]) => v.length > 0);
  assert.deepEqual(bad.slice(0, 3), []);
});

test('[I7 journal] the schedules are not vacuous: deliveries, uncertain outcomes, needs-owner and abandonment all occur', () => {
  const finals = new Set(SEEDS.map((s) => runSchedule(s).final.state));
  for (const st of ['delivered', 'needs-owner', 'abandoned'] as const) assert.ok(finals.has(st), `reached ${st}: ${[...finals].join(', ')}`);
  assert.ok(SEEDS.some((s) => runSchedule(s).tablet.docs.length === 1), 'some schedule uploads exactly once');
});

test('[I7 journal] a cancelled response is never uploaded after the cancellation', () => {
  for (const s of SEEDS) assert.equal(runSchedule(s).uploadsAfterCancel, 0, `seed ${s}`);
});

test('[I7 journal] negative control: an unsafe claim (read then blind write) produces a duplicate in some schedule', () => {
  assert.ok(SEEDS.some((s) => runSchedule(s, { unsafeClaim: true }).violations.some((v) => v.startsWith('duplicate'))));
});

test('[I7 journal] negative control: trusting an absent listing produces a duplicate in some schedule', () => {
  assert.ok(SEEDS.some((s) => runSchedule(s, { trustAbsent: true }).violations.some((v) => v.startsWith('duplicate'))));
});

test('[I7 journal] stable reconciliation key: deterministic, independent of process and time; different for another request or other bytes', () => {
  const k = reconciliationKeyFor('req-a', 'f'.repeat(64));
  assert.equal(k, reconciliationKeyFor('req-a', 'f'.repeat(64)));
  assert.match(k, /^rk_[0-9a-f]{32}$/);
  assert.notEqual(k, reconciliationKeyFor('req-a|replacement|owner-auth-0001', 'f'.repeat(64)));
  assert.notEqual(k, reconciliationKeyFor('req-a', 'e'.repeat(64)));
  assert.match(storeKeyFor('req-a'), /^[a-z0-9][a-z0-9_-]{0,127}$/, 'the store key is Windows-safe');
});

test('[I7 journal] restart: a record left "uploading" by a crashed process becomes uncertain and is reconciled, never re-sent', () => {
  const fs = new SimFs();
  const enc = new TextEncoder();
  const a = new Coordinator(new ContractStoreModel(fs, 'proc-a'), 'proc-a');
  const tablet = new EventualTablet(() => 0.5);                   // upload stores the document, confirmation 'ok'
  const bytes = enc.encode('%PDF-synthetic');
  Coordinator.create(a.store, 'req-r', bytes);
  assert.ok(a.claim('req-r', 0));
  assert.ok(a.send('req-r', 1, tablet, bytes));
  a.crash();                                                      // the 'ok' was never recorded
  const b = new Coordinator(new ContractStoreModel(fs, 'proc-b'), 'proc-b');
  assert.equal(b.claim('req-r', 50), false, 'not claimable while uploading');
  b.recover('req-r', 50);
  assert.equal(b.load('req-r')!.rec.state, 'uncertain');
  assert.equal(b.claim('req-r', 51), false);
  for (let i = 0; i < 5 && b.load('req-r')!.rec.state === 'uncertain'; i++) b.reconcile('req-r', tablet);
  assert.ok(['delivered', 'needs-owner'].includes(b.load('req-r')!.rec.state));
  assert.equal(tablet.docs.length, 1);
});

test('[I7 journal] rng is deterministic (reproducible schedules)', () => {
  const a = rng(7); const b = rng(7);
  assert.deepEqual([a(), a(), a()], [b(), b(), b()]);
});

test('[I7 journal] a holder never starts a transport on an expired lease (defence in depth beside the CAS)', () => {
  const fs = new SimFs();
  const enc = new TextEncoder();
  const a = new Coordinator(new ContractStoreModel(fs, 'proc-a'), 'proc-a');
  const tablet = new EventualTablet(() => 0.5);
  const bytes = enc.encode('%PDF-synthetic-lease');
  Coordinator.create(a.store, 'req-l', bytes);
  assert.ok(a.claim('req-l', 0));
  assert.equal(a.send('req-l', 10, tablet, bytes), false, 'lease expired at 10: no upload may start');
  assert.equal(tablet.docs.length, 0);
  assert.equal(a.load('req-l')!.rec.state, 'claimed', 'left for recovery, not advanced');
});

// ---- I8 (Agent 6 S7 R4 = S6-I04c in this journal; R3 composition binding) -------------------------
// The bound digest must be the rendering of the stored composition, and a transport may start only with
// exactly the bound bytes. `Coordinator.create` (I7) is kept so the behaviour Agent 6 reported stays reproducible.
const renderComposition = (c: string) => new TextEncoder().encode(`%PDF-synthetic|${c}`);
const hex = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

test('[I8 S6-R4] journal: the first bytes bind only when they equal a deterministic re-render of the stored composition', () => {
  const a = new Coordinator(new ContractStoreModel(new SimFs(), 'proc-a'), 'proc-a');
  const derived = renderComposition('x = 4');
  assert.equal(Coordinator.createVerified(a.store, 'req-c1', 'x = 4', derived, renderComposition), 'bound');
  assert.equal(a.load('req-c1')!.rec.state, 'rendered');
  assert.equal(a.load('req-c1')!.rec.pdfSha, hex(new TextEncoder().encode('%PDF-synthetic|x = 4')));
  const substituted = new TextEncoder().encode('%PDF-synthetic|x = 5');
  assert.equal(Coordinator.createVerified(a.store, 'req-c2', 'x = 4', substituted, renderComposition), 'not-derived');
  const bad = a.load('req-c2')!.rec;
  assert.equal(bad.state, 'needs-owner');
  assert.equal(bad.reason, 'pdf-not-derived');
  assert.equal(bad.pdfSha, '', 'nothing is bound');
  assert.equal(a.claim('req-c2', 0), false, 'never claimable');
  assert.equal(Coordinator.createVerified(a.store, 'req-c1', 'x = 5', renderComposition('x = 5'), renderComposition), 'exists');
  assert.equal(a.load('req-c1')!.rec.pdfSha, hex(derived), 'an existing binding is never replaced');
  Coordinator.create(a.store, 'req-c3', substituted);
  assert.equal(a.load('req-c3')!.rec.state, 'rendered', 'I7 create kept for reproducibility: binds the bytes it is given');
});

test('[I8 S6-R4] journal: a transport starts only with exactly the bound bytes; other bytes go to the owner with 0 uploads', () => {
  const a = new Coordinator(new ContractStoreModel(new SimFs(), 'proc-a'), 'proc-a');
  const tablet = new EventualTablet(() => 0.5);                   // upload stores the document, confirmation 'ok'
  const bound = renderComposition('x = 4');
  Coordinator.create(a.store, 'req-b1', bound);
  assert.ok(a.claim('req-b1', 0));
  assert.equal(a.send('req-b1', 1, tablet, renderComposition('x = 5')), false);
  assert.equal(tablet.docs.length, 0);
  assert.equal(a.load('req-b1')!.rec.state, 'needs-owner');
  assert.equal(a.load('req-b1')!.rec.reason, 'bytes-not-bound');
  Coordinator.create(a.store, 'req-b2', bound);                   // positive control
  assert.ok(a.claim('req-b2', 2));
  assert.equal(a.send('req-b2', 3, tablet, bound), true);
  assert.deepEqual(tablet.docs.map((d) => d.sha), [hex(bound)]);
});

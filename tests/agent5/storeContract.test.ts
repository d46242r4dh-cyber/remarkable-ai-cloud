// Agent 5 (I6) reference tests for the storage-contract proposal (I6-CONTRACT-STORAGE.md).
// Synthetic data only. Each safety property has a positive control (the legitimate operation
// succeeds) next to its negative case, so a model that refused everything would fail.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ContractStoreModel, SimFs, CrashError, StoreError, LockHighWater, effectiveLock, RETENTION, REVISIONS } from './models/storeContract.ts';

const enc = new TextEncoder();
const dec = new TextDecoder();
const text = (r: { status: string; value?: Uint8Array }) => (r.status === 'ok' ? dec.decode(r.value!) : r.status);
const two = () => { const fs = new SimFs(); return { fs, a: new ContractStoreModel(fs, 'proc-a'), b: new ContractStoreModel(fs, 'proc-b') }; };
const okId = (r: { ok: boolean; id?: string }) => { assert.equal(r.ok, true); return (r as { id: string }).id; };

test('[I6 storage] put-if-absent creates once; a second creator gets a conflict (positive + negative)', () => {
  const { a, b } = two();
  const g = a.read('deck-1');
  assert.deepEqual(g, { status: 'absent', generation: 0 });
  okId(a.putIfAbsent('deck-1', 'learning', 0, enc.encode('v1')));
  assert.deepEqual(b.putIfAbsent('deck-1', 'learning', 0, enc.encode('other')), { ok: false, reason: 'conflict' });
  assert.equal(text(b.read('deck-1')), 'v1');
});

test('[I6 storage] cross-process CAS: of two writers holding the same revision id exactly one wins', () => {
  const { a, b } = two();
  const id = okId(a.putIfAbsent('ledger-1', 'ledger', 0, enc.encode('reserved')));
  const ra = a.compareAndSet('ledger-1', 'ledger', id, enc.encode('composed-by-a'));
  const rb = b.compareAndSet('ledger-1', 'ledger', id, enc.encode('composed-by-b'));
  assert.equal(ra.ok, true);
  assert.deepEqual(rb, { ok: false, reason: 'conflict' });
  assert.equal(text(a.read('ledger-1')), 'composed-by-a');
});

test('[I6 storage] cross-process race inside the publish window: the exclusive publish decides (lost-race)', () => {
  const { a, b } = two();
  const id = okId(a.putIfAbsent('ledger-2', 'ledger', 0, enc.encode('reserved')));
  a.beforePublish = () => { a.beforePublish = null; assert.equal(b.compareAndSet('ledger-2', 'ledger', id, enc.encode('b')).ok, true); };
  assert.deepEqual(a.compareAndSet('ledger-2', 'ledger', id, enc.encode('a')), { ok: false, reason: 'lost-race' });
  assert.equal(text(a.read('ledger-2')), 'b');
  assert.deepEqual(a.recover().leftovers, []);
});

test('[I6 storage] revision ids are opaque and carry the writer; equal content from two writers is still distinguishable', () => {
  const { a, b } = two();
  const id1 = okId(a.putIfAbsent('pref-a', 'preferences', 0, enc.encode('same')));
  const id2 = okId(b.putIfAbsent('pref-b', 'preferences', 0, enc.encode('same')));
  assert.match(id1, /proc-a$/);
  assert.match(id2, /proc-b$/);
  assert.notEqual(id1, id2);
});

test('[I6 storage] stale writer after deletion is rejected (CAS and put-if-absent), even after all records are gone', () => {
  const { a, b } = two();
  const id = okId(a.putIfAbsent('memo-1', 'learning', 0, enc.encode('old content')));
  const staleObserved = b.read('memo-1');                     // b reads before the deletion
  assert.equal(staleObserved.status, 'ok');
  okId(a.delete('memo-1', 'learning', id));
  assert.equal(a.read('memo-1').status, 'deleted');
  assert.equal(a.generation('memo-1'), 1);
  // stale CAS from b
  assert.deepEqual(b.compareAndSet('memo-1', 'learning', (staleObserved as { id: string }).id, enc.encode('old content again')), { ok: false, reason: 'stale-generation' });
  // stale put-if-absent bound to the old generation
  assert.deepEqual(b.putIfAbsent('memo-1', 'learning', 0, enc.encode('old content again')), { ok: false, reason: 'stale-generation' });
  // purge every record: the generation marker survives
  for (const p of a.fs.list('v/memo-1/')) a.fs.remove(p);
  assert.deepEqual(a.read('memo-1'), { status: 'absent', generation: 1 });
  assert.deepEqual(b.putIfAbsent('memo-1', 'learning', 0, enc.encode('old content again')), { ok: false, reason: 'stale-generation' });
  // positive control: a writer that observed the new generation may create the key again
  okId(b.putIfAbsent('memo-1', 'learning', 1, enc.encode('new content')));
  assert.equal(text(a.read('memo-1')), 'new content');
});

test('[I6 storage] deletion removes older revisions and backups; non-deleted keys keep their history (control)', () => {
  const { a } = two();
  let id = okId(a.putIfAbsent('deck-2', 'learning', 0, enc.encode('alpha-content')));
  a.backup('deck-2', 'learning');
  id = okId(a.compareAndSet('deck-2', 'learning', id, enc.encode('beta-content')));
  a.backup('deck-2', 'learning');
  let other = okId(a.putIfAbsent('deck-3', 'preferences', 0, enc.encode('keep-1')));
  other = okId(a.compareAndSet('deck-3', 'preferences', other, enc.encode('keep-2')));
  a.backup('deck-3', 'preferences');
  okId(a.delete('deck-2', 'learning', id));
  assert.deepEqual(a.fs.list('v/deck-2/').length, 1, 'only the tombstone remains');
  assert.deepEqual(a.backups('deck-2'), []);
  const leftover = [...a.fs.files.entries()].filter(([p, v]) => p.includes('deck-2') && /alpha-content|beta-content/.test(dec.decode(v)));
  assert.deepEqual(leftover, [], 'no deleted content anywhere');
  assert.equal(a.fs.list('v/deck-3/').length, 2, 'control: the other key keeps its previous revision');
  assert.equal(a.backups('deck-3').length, 1);
});

test('[I6 storage] content-removing rewrite (redact) removes old revisions and backups; ordinary CAS keeps history', () => {
  const { a } = two();
  let id = okId(a.putIfAbsent('note-1', 'preferences', 0, enc.encode('secret-synthetic-text')));
  a.backup('note-1', 'preferences');
  id = okId(a.compareAndSet('note-1', 'preferences', id, enc.encode('edited')));
  assert.equal(a.fs.list('v/note-1/').length, 2, 'control: ordinary CAS keeps the previous revision');
  okId(a.redact('note-1', 'preferences', id, enc.encode('[removed]')));
  const holders = [...a.fs.files.entries()].filter(([, v]) => /secret-synthetic-text|edited/.test(dec.decode(v)));
  assert.deepEqual(holders.map(([p]) => p), []);
  assert.equal(text(a.read('note-1')), '[removed]');
});

test('[I6 storage] per-class backup retention; memory and transient classes are never backed up', () => {
  const { a } = two();
  let id = okId(a.putIfAbsent('pref-1', 'preferences', 0, enc.encode('p0')));
  for (let i = 1; i <= 5; i++) { a.backup('pref-1', 'preferences'); id = okId(a.compareAndSet('pref-1', 'preferences', id, enc.encode(`p${i}`))); }
  assert.equal(a.backups('pref-1').length, RETENTION.preferences);
  okId(a.putIfAbsent('mem-1', 'memory', 0, enc.encode('turn')));
  assert.equal(a.backup('mem-1', 'memory'), false);
  assert.deepEqual(a.backups('mem-1'), []);
  okId(a.putIfAbsent('led-1', 'ledger', 0, enc.encode('l')));
  assert.equal(a.backup('led-1', 'ledger'), true, 'control: ledger is backed up');
});

test('[I6 storage] corrupt current revision: read reports it, writes refuse, no fallback to the older revision', () => {
  const { a } = two();
  let id = okId(a.putIfAbsent('lock-1', 'lock', 0, enc.encode('unlocked')));
  id = okId(a.compareAndSet('lock-1', 'lock', id, enc.encode('locked')));
  const top = a.fs.list('v/lock-1/').at(-1)!;
  const raw = a.fs.read(top)!; raw[raw.length - 1] ^= 1; a.fs.files.set(top, raw);
  const r = a.read('lock-1');
  assert.equal(r.status, 'corrupt');
  assert.throws(() => a.compareAndSet('lock-1', 'lock', id, enc.encode('unlocked')), (e: unknown) => e instanceof StoreError && e.code === 'CORRUPT');
  assert.throws(() => a.putIfAbsent('lock-1', 'lock', 0, enc.encode('unlocked')), (e: unknown) => e instanceof StoreError && e.code === 'CORRUPT');
});

test('[I6 storage] repair is explicit and owner-authorized; restores only a same-generation backup', () => {
  const { a } = two();
  let id = okId(a.putIfAbsent('deck-9', 'learning', 0, enc.encode('good')));
  a.backup('deck-9', 'learning');
  id = okId(a.compareAndSet('deck-9', 'learning', id, enc.encode('newer')));
  const top = a.fs.list('v/deck-9/').at(-1)!;
  const raw = a.fs.read(top)!; raw[raw.length - 1] ^= 1; a.fs.files.set(top, raw);
  assert.throws(() => a.repair('deck-9', 'learning', 'restore-backup', 'x'), (e: unknown) => e instanceof StoreError && e.code === 'UNAUTHORIZED');
  okId(a.repair('deck-9', 'learning', 'restore-backup', 'owner-auth-0001'));
  assert.equal(text(a.read('deck-9')), 'good');
  assert.equal(a.fs.list('q/deck-9/').length, 1, 'the repair is recorded');
});

test('[I6 storage] repair never restores a backup from before a deletion (no resurrection)', () => {
  const { a } = two();
  let id = okId(a.putIfAbsent('deck-8', 'learning', 0, enc.encode('deleted-content')));
  // a backup taken before deletion, smuggled back in (for example from an owner copy restored by hand)
  a.backup('deck-8', 'learning');
  const smuggled = [...a.fs.files.entries()].filter(([p]) => p.startsWith('b/learning/deck-8/')).map(([p, v]) => [p, v.slice()] as const);
  okId(a.delete('deck-8', 'learning', id));
  id = okId(a.putIfAbsent('deck-8', 'learning', 1, enc.encode('after-delete')));
  for (const [p, v] of smuggled) a.fs.files.set(p, v);
  const top = a.fs.list('v/deck-8/').at(-1)!;
  const raw = a.fs.read(top)!; raw[raw.length - 1] ^= 1; a.fs.files.set(top, raw);
  okId(a.repair('deck-8', 'learning', 'restore-backup', 'owner-auth-0002'));
  assert.notEqual(text(a.read('deck-8')), 'deleted-content');
  assert.equal(a.read('deck-8').status, 'deleted', 'no same-generation backup: the key becomes deleted, not resurrected');
});

test('[I6 storage] crash recovery: temps are never published; an interrupted deletion is completed', () => {
  const { a } = two();
  const id = okId(a.putIfAbsent('deck-5', 'learning', 0, enc.encode('content')));
  assert.throws(() => a.compareAndSet('deck-5', 'learning', id, enc.encode('half'), 'crash-after-temp-write'), CrashError);
  assert.equal(text(a.read('deck-5')), 'content');
  a.backup('deck-5', 'learning');
  assert.throws(() => a.delete('deck-5', 'learning', id, 'crash-after-tombstone'), CrashError);
  assert.equal(a.read('deck-5').status, 'deleted', 'tombstone is already authoritative before recovery');
  const rep = a.recover();
  assert.equal(rep.leftovers.length, 1);
  assert.deepEqual(rep.completedDeletions, ['deck-5']);
  assert.equal(a.generation('deck-5'), 1);
  assert.deepEqual(a.backups('deck-5'), []);
  assert.equal(a.fs.list('v/deck-5/').length, 1);
});

test('[I6 storage] crash after the generation marker: recovery finishes history removal', () => {
  const { a } = two();
  let id = okId(a.putIfAbsent('deck-6', 'ledger', 0, enc.encode('x1')));
  id = okId(a.compareAndSet('deck-6', 'ledger', id, enc.encode('x2')));
  assert.throws(() => a.delete('deck-6', 'ledger', id, 'crash-after-generation'), CrashError);
  assert.ok(a.fs.list('v/deck-6/').length > 1);
  a.recover();
  assert.equal(a.fs.list('v/deck-6/').length, 1);
});

test('[I6 storage] torn publish is reported as corrupt, not skipped', () => {
  const { a } = two();
  const id = okId(a.putIfAbsent('deck-7', 'learning', 0, enc.encode('v1')));
  assert.throws(() => a.compareAndSet('deck-7', 'learning', id, enc.encode('v2'), 'torn-publish'), CrashError);
  assert.equal(a.read('deck-7').status, 'corrupt');
});

test('[I6 storage] Windows-unsafe keys and writer ids are refused (controls: safe keys accepted)', () => {
  const { a } = two();
  for (const k of ['Deck', 'a.b', 'con', 'aux', 'com1', 'lpt9', 'x ', '', '..']) assert.throws(() => a.putIfAbsent(k, 'learning', 0, enc.encode('v')), StoreError, k);
  for (const k of ['console', 'com10', 'deck_1-a']) assert.equal(a.putIfAbsent(k, 'learning', 0, enc.encode('v')).ok, true, k);
  assert.throws(() => new ContractStoreModel(new SimFs(), 'Proc/A'), StoreError);
});

test('[I6 lock] high-water mark: a restored older lock record fails closed (S6-D08 / C-S3-1)', () => {
  const fs = new SimFs();
  const hw = new LockHighWater(fs, 'lock');
  assert.deepEqual(effectiveLock('absent', hw), { locked: false, reason: 'never-locked' });
  hw.advance(1);
  assert.deepEqual(effectiveLock({ locked: true, epoch: 1 }, hw), { locked: true, reason: 'current' });
  hw.advance(2);
  // positive control: the current unlocked record unlocks
  assert.deepEqual(effectiveLock({ locked: false, epoch: 2 }, hw), { locked: false, reason: 'current' });
  // the old record (epoch 1, perhaps unlocked) restored from a backup: fails closed
  assert.deepEqual(effectiveLock({ locked: false, epoch: 1 }, hw), { locked: true, reason: 'rollback-detected' });
  assert.deepEqual(effectiveLock({ locked: false, epoch: 7 }, hw), { locked: true, reason: 'ahead-of-mark' });
  assert.deepEqual(effectiveLock('absent', hw), { locked: true, reason: 'lock-record-missing' });
  assert.deepEqual(effectiveLock('corrupt', hw), { locked: true, reason: 'lock-record-corrupt' });
  assert.throws(() => hw.advance(2), StoreError);
  assert.throws(() => hw.advance(1), StoreError);
  // the mark survives a restart (a new instance on the same durable files)
  assert.equal(new LockHighWater(fs, 'lock').mark(), 2);
});

test('[I6 storage] revision retention per class (C-S3-3): learning keeps 1, ledger keeps 4; the newest is never lost', () => {
  const { a } = two();
  let l = okId(a.putIfAbsent('deck-r', 'learning', 0, enc.encode('l0')));
  let g = okId(a.putIfAbsent('led-r', 'ledger', 0, enc.encode('g0')));
  for (let i = 1; i <= 6; i++) {
    l = okId(a.compareAndSet('deck-r', 'learning', l, enc.encode(`l${i}`)));
    g = okId(a.compareAndSet('led-r', 'ledger', g, enc.encode(`g${i}`)));
  }
  assert.equal(a.fs.list('v/deck-r/').length, REVISIONS.learning);
  assert.equal(a.fs.list('v/led-r/').length, REVISIONS.ledger);
  assert.equal(text(a.read('deck-r')), 'l6');
  assert.equal(text(a.read('led-r')), 'g6');
});

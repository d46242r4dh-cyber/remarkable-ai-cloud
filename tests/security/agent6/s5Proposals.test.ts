// Agent 6 S5-B/C/D — adversarial review of Agent 5's I6 REFERENCE MODELS (test-only proposals, not
// production code and not contracts): storeContract.ts (versioned store, generations, lock high-water
// mark) and deliveryJournal.ts (delivery journal). A weak specification would be inherited by every
// implementation built against it, so the proposals are attacked directly. Synthetic only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadOptional, needs } from './support.ts';

const SC = 'tests/agent5/models/storeContract.ts';
const VS = 'tests/agent5/models/versionedStore.ts';
const DJ = 'tests/agent5/models/deliveryJournal.ts';
const M: any = await loadOptional(SC);
const J: any = await loadOptional(DJ);
const JS = 'tests/agent5/models/journalStore.ts';
const JST: any = await loadOptional(JS);
const enc = new TextEncoder();
const fsText = (fs: any) => [...fs.files.values()].map((b: Uint8Array) => new TextDecoder().decode(b)).join('\n');

describe('S5-D store contract proposal: keys, containment, generations, cleanup', () => {
  test('keys: Windows-unsafe, case-variant, path-escaping and reserved names are all refused', needs(SC, VS), () => {
    const bad = ['A', 'Key', 'a.b', '..', 'a/b', 'a\\b', 'a:b', 'con', 'nul', 'com1', 'lpt9', 'aux', 'prn', '-a', '_a', 'a b', 'a\u0000', 'café', '', 'x'.repeat(129)];
    for (const k of bad) assert.equal(M.isWindowsSafeKey(k), false, JSON.stringify(k));
    for (const k of ['a', 'con1x', 'console', 'com10', 'ledger_1', 'act-v2-' + 'f'.repeat(64), 'x'.repeat(128)]) assert.equal(M.isWindowsSafeKey(k), true, `control: ${k}`);
  });

  test('no two accepted keys can collide on a case-insensitive file system (the alphabet has no upper case)', needs(SC, VS), () => {
    const accepted = ['abc', 'ABC', 'Abc', 'aBc'].filter((k) => M.isWindowsSafeKey(k));
    assert.deepEqual(accepted, ['abc']);
  });

  test('a single key restored from an older copy (revision files, tombstone removed) is not served after deletion', needs(SC, VS), () => {
    const fs = new M.SimFs(); const s = new M.ContractStoreModel(fs, 'w1');
    assert.equal(s.putIfAbsent('topic', 'learning', 0, enc.encode('A6-RESTORE-MARK')).ok, true);
    const old = new Map([...fs.files].filter(([p]) => p.startsWith('v/topic/')));
    const cur = s.read('topic');
    assert.equal(s.delete('topic', 'learning', cur.id).ok, true);
    for (const p of fs.list('v/topic/')) fs.remove(p);                // T1: the key's own files restored
    for (const [p, b] of old) fs.files.set(p, b);
    assert.equal(s.read('topic').status, 'deleted', 'restored pre-deletion content is served');
  });

  test('boundary (T3): restoring the key AND its generation markers together serves deleted data — documented limit', needs(SC, VS), () => {
    const fs = new M.SimFs(); const s = new M.ContractStoreModel(fs, 'w1');
    s.putIfAbsent('topic', 'learning', 0, enc.encode('A6-T3'));
    const snap = new Map(fs.files);
    s.delete('topic', 'learning', s.read('topic').id);
    fs.files.clear(); for (const [p, b] of snap) fs.files.set(p, b);   // whole-store restore
    assert.equal(s.read('topic').status, 'ok', 'expected: a whole-store restore is not detectable from inside the store');
  });

  test('a stale writer that observed the pre-deletion generation cannot re-create the key', needs(SC, VS), () => {
    const fs = new M.SimFs(); const s = new M.ContractStoreModel(fs, 'w1'); const b = new M.ContractStoreModel(fs, 'w2');
    s.putIfAbsent('sess', 'learning', 0, enc.encode('v1'));
    const observed = b.read('sess').generation;
    s.delete('sess', 'learning', s.read('sess').id);
    assert.equal(b.putIfAbsent('sess', 'learning', observed, enc.encode('A6-STALE')).ok, false);
    assert.ok(!fsText(fs).includes('A6-STALE'));
    assert.equal(b.putIfAbsent('sess', 'learning', b.read('sess').generation, enc.encode('fresh')).ok, true, 'control: a writer at the current generation may create it');
  });

  test('two writers racing on the same revision: exactly one wins', needs(SC, VS), () => {
    const fs = new M.SimFs(); const a = new M.ContractStoreModel(fs, 'wa'); const b = new M.ContractStoreModel(fs, 'wb');
    a.putIfAbsent('deck', 'learning', 0, enc.encode('[]'));
    const id = a.read('deck').id;
    let inner: any = null;
    a.beforePublish = () => { a.beforePublish = null; inner = b.compareAndSet('deck', 'learning', id, enc.encode('["b"]')); };
    const outer = a.compareAndSet('deck', 'learning', id, enc.encode('["a"]'));
    assert.notEqual(inner, null, 'non-vacuity: the interleaved writer ran');
    assert.equal([outer.ok, inner?.ok].filter(Boolean).length, 1, `outer ${JSON.stringify(outer)} inner ${JSON.stringify(inner)}`);
  });

  test('learning rewrites keep no older revision; redaction also removes backups (G10b at proposal level)', needs(SC, VS), () => {
    const fs = new M.SimFs(); const s = new M.ContractStoreModel(fs, 'w1');
    s.putIfAbsent('prof', 'learning', 0, enc.encode('A6-OLD-TOPIC,keep'));
    s.compareAndSet('prof', 'learning', s.read('prof').id, enc.encode('keep'));
    assert.ok(!fsText(fs).includes('A6-OLD-TOPIC'), 'an older learning revision survived a rewrite');
    s.compareAndSet('prof', 'learning', s.read('prof').id, enc.encode('A6-BACKED-UP,keep'));
    assert.equal(s.backup('prof', 'learning'), true, 'non-vacuity: a backup exists');
    s.redact('prof', 'learning', s.read('prof').id, enc.encode('keep'));
    assert.ok(!fsText(fs).includes('A6-BACKED-UP'), 'redaction left the removed content in a backup');
  });

  test('requirement R-DEL-6: an ordinary compare-and-set that removes content does NOT purge backups — removal must use redact()', needs(SC, VS), () => {
    // Documents the API obligation for Agent 4: a content-removing change written through compareAndSet
    // keeps the removed value in up to RETENTION.learning backups. This is the proposal's stated design.
    const fs = new M.SimFs(); const s = new M.ContractStoreModel(fs, 'w1');
    s.putIfAbsent('prof', 'learning', 0, enc.encode('A6-REMOVED,keep'));
    s.backup('prof', 'learning');
    s.compareAndSet('prof', 'learning', s.read('prof').id, enc.encode('keep'));
    assert.ok(fsText(fs).includes('A6-REMOVED'), 'expected under the proposal: only redact() purges backups');
  });

  test('a torn publish is reported as corrupt, never served, and repair needs an owner authorization', needs(SC, VS), () => {
    const fs = new M.SimFs(); const s = new M.ContractStoreModel(fs, 'w1');
    s.putIfAbsent('k', 'preferences', 0, enc.encode('v1'));
    assert.throws(() => s.compareAndSet('k', 'preferences', s.read('k').id, enc.encode('v2'), 'torn-publish'));
    assert.equal(s.read('k').status, 'corrupt');
    assert.throws(() => s.compareAndSet('k', 'preferences', 'g0.r1.x.w1', enc.encode('v3')));
    assert.throws(() => s.repair('k', 'preferences', 'tombstone', 'short'), /owner authorization/);
    assert.equal(s.repair('k', 'preferences', 'tombstone', 'a6-owner-auth-0001').ok, true, 'control: an authorized repair succeeds');
    assert.equal(s.read('k').status, 'deleted');
  });
});

describe('S5-B lock high-water mark proposal (C-S3-1)', () => {
  test('single-record rollback, a record ahead of the mark, corrupt records and a missing record with a mark all fail closed', needs(SC, VS), () => {
    const fs = new M.SimFs(); const hw = new M.LockHighWater(fs, 'lock');
    hw.advance(1); hw.advance(2);
    assert.equal(M.effectiveLock({ locked: false, epoch: 2 }, hw).locked, false, 'control: the current record is honoured');
    assert.equal(M.effectiveLock({ locked: false, epoch: 1 }, hw).locked, true);
    assert.equal(M.effectiveLock({ locked: false, epoch: 3 }, hw).locked, true);
    assert.equal(M.effectiveLock('corrupt', hw).locked, true);
    assert.equal(M.effectiveLock('absent', hw).locked, true);
    assert.throws(() => hw.advance(2));
    assert.throws(() => hw.advance(1.5));
  });

  test('S6-D08e: when the lock record AND every high-water marker are missing, the AI is locked (fail closed), not "never-locked" (independently verified fixed in the Agent 5 reference model at 3505741, effectiveLockStrict; failed at 028746d)', needs(SC, VS), () => {
    // Losing both is indistinguishable from a first run. The S5 restoration policy requires "AI starts
    // locked; explicit owner unlock required". Agent 5 I7 keeps the I6 effectiveLock unchanged for reproducibility
    // and proposes effectiveLockStrict for the contract, so the strict rule is the one checked when present.
    const decide = typeof M.effectiveLockStrict === 'function' ? M.effectiveLockStrict : M.effectiveLock;
    const hw = new M.LockHighWater(new M.SimFs(), 'lock');
    assert.equal(decide('absent', hw).locked, true, `got ${JSON.stringify(decide('absent', hw))}`);
    assert.equal(decide({ locked: false, epoch: 1 }, hw).locked, true, 'an unlocked record with no marker (marker lost) stays locked');
  });

  test('boundary (T3): restoring the lock record together with older markers is not detected', needs(SC, VS), () => {
    const fs = new M.SimFs(); const hw = new M.LockHighWater(fs, 'lock');
    hw.advance(1);
    const snap = new Map(fs.files);
    hw.advance(2);
    fs.files.clear(); for (const [p, b] of snap) fs.files.set(p, b);
    assert.equal(M.effectiveLock({ locked: false, epoch: 1 }, hw).locked, false, 'expected: an in-store mark cannot detect a whole-store restore');
  });
});

describe('S5-C delivery journal proposal (C-S3-6)', () => {
  const okPort = (r: any) => ({ upload: (title: string, bytes: Uint8Array) => ({ kind: 'ok', documentTitle: title, byteLength: bytes.length, sha256: J.sha(bytes) }) });
  const ready = (key = 'act-v2-' + 'a'.repeat(64)) => { const r = J.compose(key, 'synthetic composed response'); J.storeRendered(r, J.render(r)); return r; };

  test('an absent listing after an uncertain outcome never returns the record to an uploadable state by itself', needs(DJ), () => {
    const r = ready(); const t = new J.ClaimTable();
    t.claim(r, 'p1', 0);
    J.attempt(r, t, 'p1', { upload: () => ({ kind: 'lost-confirmation' }) });
    J.reconcile(r, { kind: 'absent' });
    assert.equal(r.state, 'needs-owner');
    assert.equal(t.claim(r, 'p1', 1), false);
    assert.equal(J.regenerate(r, J.render), 'refused-uncertain');
  });

  test('a self-declared idempotent port and a title-only match are not trusted', needs(DJ), () => {
    const r = ready(); const t = new J.ClaimTable();
    t.claim(r, 'p1', 0);
    J.attempt(r, t, 'p1', { guarantees: { idempotentUploads: true }, upload: () => ({ kind: 'lost-confirmation' }) });
    assert.equal(r.state, 'uncertain');
    J.reconcile(r, { kind: 'present', requestKey: r.requestKey, sha256: 'f'.repeat(64), byteLength: r.byteLength });
    assert.equal(r.state, 'needs-owner', 'a present entry with the wrong digest was accepted');
  });

  test('a confirmation whose digest or title differs is uncertain, not delivered; an exact one is delivered', needs(DJ), () => {
    const r = ready(); const t = new J.ClaimTable();
    t.claim(r, 'p1', 0);
    J.attempt(r, t, 'p1', { upload: (title: string, b: Uint8Array) => ({ kind: 'ok', documentTitle: title, byteLength: b.length, sha256: '0'.repeat(64) }) });
    assert.equal(r.state, 'uncertain');
    const r2 = ready('act-v2-' + 'b'.repeat(64)); const t2 = new J.ClaimTable();
    t2.claim(r2, 'p1', 0); J.attempt(r2, t2, 'p1', okPort(r2));
    assert.equal(r2.state, 'delivered', 'control');
  });

  test('S6-I04c: the first rendered bytes must match the COMPOSITION (a different valid PDF rendered first is refused) (independently verified fixed in the Agent 5 reference model at 3505741, storeRenderedVerified; failed at 028746d)', needs(DJ), () => {
    // Agent 5 I7 keeps the I6 storeRendered unchanged and proposes storeRenderedVerified for the contract.
    const bind = typeof J.storeRenderedVerified === 'function'
      ? (r: any, bytes: Uint8Array) => { const v = J.storeRenderedVerified(r, bytes, J.render); if (v !== 'bound') throw new Error(v); }
      : (r: any, bytes: Uint8Array) => J.storeRendered(r, bytes);
    for (const substitute of [enc.encode('%PDF-synthetic a different, valid-looking document'), null]) {
      const r = J.compose('act-v2-' + 'c'.repeat(64), 'synthetic composed response');
      // null: the true rendering with an appended incremental-update trailer.
      const bytes = substitute ?? new Uint8Array([...J.render(r), ...enc.encode('\n%%EOF')]);
      let accepted = true;
      try { bind(r, bytes); } catch { accepted = false; }
      assert.equal(accepted, false, 'the journal bound bytes that are not the rendering of the composition');
      assert.equal(r.pdfSha ?? null, null, 'nothing was bound');
    }
    const ok = J.compose('act-v2-' + 'd'.repeat(64), 'synthetic composed response');
    assert.doesNotThrow(() => bind(ok, J.render(ok)), 'control: the true rendering binds');
  });

  test('control for I04c: once bound, different bytes are refused (immutability after binding holds)', needs(DJ), () => {
    const r = ready();
    assert.throws(() => J.storeRendered(r, enc.encode('%PDF-other')));
  });

  const strictShape = typeof M?.effectiveLockStrict === 'function' ? needs(SC) : { skip: 'effectiveLockStrict absent (before Agent 5 3505741)' };
  test('S7 Info (Agent 5 model): a lock record of the wrong shape reads as locked, never as locked undefined (independently verified fixed in the Agent 5 reference model at c2835ae; failed at bed19a9)', strictShape, () => {
    const hw = new M.LockHighWater(new M.SimFs(), 'lock');
    hw.advance(2);
    for (const rec of [{ epoch: 2 }, { locked: 'no', epoch: 2 }, { locked: false, epoch: '2' }, null]) {
      assert.equal(M.effectiveLockStrict(rec, hw).locked, true, `${JSON.stringify(rec)} does not read as locked`);
    }
    assert.equal(M.effectiveLockStrict({ locked: false, epoch: 2 }, hw).locked, false, 'control: a current unlocked record is unlocked');
  });

  const verifiedCreate = typeof JST?.Coordinator?.createVerified === 'function' ? needs(JS, SC) : { skip: 'Coordinator.createVerified absent (before Agent 5 I8)' };
  test('S7-R4 (Agent 5 journal-store model, I8 bed19a9): createVerified binds only a re-rendered PDF; other bytes become needs-owner, are never claimable and never replace a record', verifiedCreate, () => {
    const rerender = (c: string) => enc.encode(`%PDF-synthetic\n${c}\n%%EOF`);
    const coordinator = () => new JST.Coordinator(new M.ContractStoreModel(new M.SimFs(), 'proc-a'), 'proc-a');
    const wrong = [enc.encode('%PDF-synthetic a different, valid-looking document'), new Uint8Array([...rerender('synthetic composed response'), ...enc.encode('\n%%EOF')])];
    for (const [i, bytes] of wrong.entries()) {
      const c = coordinator();
      assert.equal(JST.Coordinator.createVerified(c.store, `req-${i}`, 'synthetic composed response', bytes, rerender), 'not-derived');
      assert.equal(c.load(`req-${i}`)?.rec.pdfSha, '', 'bytes that are not the rendering were bound');
      assert.equal(c.claim(`req-${i}`, 0), false, 'a not-derived record was claimable');
    }
    const c = coordinator();
    assert.equal(JST.Coordinator.createVerified(c.store, 'req-ok', 'synthetic composed response', rerender('synthetic composed response'), rerender), 'bound', 'control: the true rendering binds');
    assert.equal(c.claim('req-ok', 0), true, 'control: a bound record is claimable');
    assert.equal(JST.Coordinator.createVerified(c.store, 'req-ok', 'other', rerender('other'), rerender), 'exists');
    assert.equal(c.load('req-ok')?.rec.state, 'claimed', 'an existing record was replaced');
  });

  test('lease expiry during an upload makes the record uncertain; it is never re-claimed for a second upload', needs(DJ), () => {
    const r = ready(); const t = new J.ClaimTable();
    t.claim(r, 'p1', 0, 10);
    J.move(r, 'uploading');                                            // holder died mid-upload
    assert.equal(t.claim(r, 'p2', 1_000), false);
    assert.equal(r.state, 'uncertain');
  });
});

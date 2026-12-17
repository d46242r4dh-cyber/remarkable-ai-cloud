// Compare-and-set over TODAY's store contract (Agent 4, production readiness batch).
// R-K1-1, R-K1-2, R-K1-4, R-K1-5 and R-K1-6 on synthetic data. Simulated processes are separate
// views over one in-memory store; this is not evidence about a real store across real processes
// (R-K1-8 stays open).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryStore } from '../../mocks/memoryStore.ts';
import { rawKeys, rawText, storeView } from '../../fixtures/study/instrumentedStore.ts';
import { PROPOSED_KEY_PATTERN, REVISION_EPOCH_SPAN, isOwnedStudyKey, parseRevisionKey, versionedFromPrivateStore } from '../../../src/study/index.ts';

const enc = new TextEncoder();
const dec = new TextDecoder();
const bytes = (s: string) => enc.encode(s);
const KEY = 'deck-pdefault';
const isSlotOf = (base: string) => (_ns: string, k: string) => k.startsWith(`${base}_`);

function processes(n = 2) {
  const raw = createMemoryStore();
  const views = Array.from({ length: n }, () => storeView(raw));
  const stores = views.map((v) => versionedFromPrivateStore(v, v.create));
  return { raw, views, stores };
}
async function valueOf(vs: ReturnType<typeof versionedFromPrivateStore>, key = KEY, ns: 'study' | 'learning-memory' = 'study'): Promise<string | null> {
  const r = await vs.read(ns, key);
  return r.status === 'ok' ? dec.decode(r.value) : null;
}

describe('compare-and-set over the store contract (R-K1-1)', () => {
  test('creates, reads and replaces a record by revision', async () => {
    const { stores: [a] } = processes(1);
    assert.deepEqual(await a!.read('study', KEY), { status: 'absent' });
    assert.equal(await a!.compareAndSet('study', KEY, 0, bytes('one')), true);
    const r = await a!.read('study', KEY);
    assert.equal(r.status, 'ok');
    assert.equal(r.status === 'ok' && r.revision, 1);
    assert.equal(await a!.compareAndSet('study', KEY, 1, bytes('two')), true);
    assert.equal(await valueOf(a!), 'two');
  });

  test('a stale expected revision is refused and writes nothing', async () => {
    const { raw, stores: [a] } = processes(1);
    await a!.compareAndSet('study', KEY, 0, bytes('one'));
    await a!.compareAndSet('study', KEY, 1, bytes('two'));
    const before = await rawKeys(raw);
    assert.equal(await a!.compareAndSet('study', KEY, 1, bytes('stale')), false);
    assert.equal(await a!.compareAndSet('study', KEY, 0, bytes('stale')), false);
    assert.equal(await valueOf(a!), 'two');
    assert.deepEqual(await rawKeys(raw), before);
  });

  test('exactly one of many concurrent writers from separate processes wins', async () => {
    const { stores } = processes(8);
    await stores[0]!.compareAndSet('study', KEY, 0, bytes('base'));
    const results = await Promise.all(stores.map((s, i) => s.compareAndSet('study', KEY, 1, bytes(`writer-${i}`))));
    assert.equal(results.filter(Boolean).length, 1);
    const winner = results.indexOf(true);
    assert.equal(await valueOf(stores[3]!), `writer-${winner}`);
  });

  test('concurrent creates of an absent record: exactly one wins', async () => {
    const { stores } = processes(5);
    const results = await Promise.all(stores.map((s, i) => s.compareAndSet('learning-memory', 'scope-pdefault', 0, bytes(`first-${i}`))));
    assert.equal(results.filter(Boolean).length, 1);
  });

  test('a slot re-created after it was pruned is detected, and the late write is refused', async () => {
    const { raw, views: [va], stores: [a, b] } = processes(2);
    await b!.compareAndSet('study', KEY, 0, bytes('v1'));
    // Process A has checked revision 1; before it creates revision 2, process B writes 2 and 3
    // (pruning 2), so A's create of slot 2 succeeds on a slot that no longer exists.
    va!.before('create', isSlotOf(KEY), async () => {
      assert.equal(await b!.compareAndSet('study', KEY, 1, bytes('v2')), true);
      assert.equal(await b!.compareAndSet('study', KEY, 2, bytes('v3')), true);
    });
    assert.equal(await a!.compareAndSet('study', KEY, 1, bytes('late-A')), false);
    assert.equal(await valueOf(b!), 'v3');
    assert.ok(!(await rawText(raw)).includes('late-A'), 'the refused write leaves no content');
  });

  test('a write that another process built on before the check is reported as written', async () => {
    const { views: [va], stores: [a, b] } = processes(2);
    await b!.compareAndSet('study', KEY, 0, bytes('v1'));
    // A creates revision 2; B reads it and writes 3 on top before A checks its write.
    va!.after('create', isSlotOf(KEY), async () => {
      assert.equal(await valueOf(b!), 'A2');
      assert.equal(await b!.compareAndSet('study', KEY, 2, bytes('B3')), true);
    });
    assert.equal(await a!.compareAndSet('study', KEY, 1, bytes('A2')), true);
    assert.equal(await valueOf(a!), 'B3');
  });

  test('deletion is a revision: the record reads as deleted and the expected revision moves on', async () => {
    const { stores: [a] } = processes(1);
    await a!.compareAndSet('study', KEY, 0, bytes('one'));
    assert.equal(await a!.compareAndSet('study', KEY, 1, null), true);
    assert.deepEqual(await a!.read('study', KEY), { status: 'deleted', revision: 2 });
    assert.deepEqual(await a!.keys('study'), []);
    assert.equal(await a!.compareAndSet('study', KEY, 1, bytes('resurrect')), false, 'a writer that read revision 1 cannot undo the deletion');
    assert.equal(await a!.compareAndSet('study', KEY, 2, bytes('again')), true);
    assert.deepEqual(await a!.keys('study'), [KEY]);
  });
});

describe('content removal, listing and key rules (R-K1-2, R-K1-4, R-K1-5)', () => {
  test('a rewrite removes the older content from the store', async () => {
    const { raw, stores: [a] } = processes(1);
    await a!.compareAndSet('learning-memory', 'scope-pdefault', 0, bytes('OLD-ALPHA'));
    await a!.compareAndSet('learning-memory', 'scope-pdefault', 1, bytes('OLD-BETA'));
    await a!.compareAndSet('learning-memory', 'scope-pdefault', 2, bytes('CURRENT'));
    const text = await rawText(raw);
    assert.ok(text.includes('CURRENT'));
    assert.ok(!text.includes('OLD-ALPHA') && !text.includes('OLD-BETA'));
    assert.equal(a!.limits.retainedRevisions, 0);
  });

  test('a deletion removes the content and keeps only a content-free revision', async () => {
    const { raw, stores: [a] } = processes(1);
    await a!.compareAndSet('study', KEY, 0, bytes('SECRET-CARD-TEXT'));
    await a!.compareAndSet('study', KEY, 1, null);
    assert.ok(!(await rawText(raw)).includes('SECRET-CARD-TEXT'));
  });

  test('keys lists live records only and ignores keys this layout never writes', async () => {
    const { raw, stores: [a] } = processes(1);
    await raw.put('study', 'agent7-notes', bytes('foreign'));
    await raw.put('study', 'deck.legacy', bytes('plain-layout record'));
    await a!.compareAndSet('study', 'deck-pa', 0, bytes('a'));
    await a!.compareAndSet('study', 'deck-pb', 0, bytes('b'));
    await a!.compareAndSet('study', 'deck-pb', 1, null);
    assert.deepEqual(await a!.keys('study'), ['deck-pa']);
  });

  test('every key written to the store meets the CC-2 caller rule', async () => {
    const { raw, stores: [a] } = processes(1);
    await a!.compareAndSet('learning-memory', 'settings', 0, bytes('{}'));
    await a!.compareAndSet('learning-memory', 'session-pdefault-ps-m0123456789abcdef', 0, bytes('{}'));
    await a!.compareAndSet('study', KEY, 0, bytes('{}'));
    await a!.purge(isOwnedStudyKey);
    await a!.compareAndSet('study', KEY, REVISION_EPOCH_SPAN, bytes('{}'));
    for (const k of await rawKeys(raw)) {
      const key = k.slice(k.indexOf('/') + 1);
      assert.match(key, PROPOSED_KEY_PATTERN, k);
      assert.doesNotMatch(key, /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/, k);
    }
  });

  test('record keys must be encoded store keys short enough for a revision suffix', async () => {
    const { stores: [a] } = processes(1);
    await assert.rejects(a!.compareAndSet('study', 'deck.default', 0, bytes('x')), (e: any) => e?.code === 'INVALID_INPUT');
    await assert.rejects(a!.compareAndSet('study', 'has_underscore', 0, bytes('x')), (e: any) => e?.code === 'INVALID_INPUT');
    await assert.rejects(a!.read('study', 'a'.repeat(110)), (e: any) => e?.code === 'INVALID_INPUT');
    assert.equal(await a!.compareAndSet('study', 'a'.repeat(109), 0, bytes('x')), true);
  });

  test('values over the limit are refused before anything is written', async () => {
    const raw = createMemoryStore();
    const v = storeView(raw);
    const small = versionedFromPrivateStore(v, v.create, { maxValueBytes: 16 });
    await assert.rejects(small.compareAndSet('study', KEY, 0, new Uint8Array(17)), (e: any) => e?.code === 'LIMIT_EXCEEDED');
    assert.deepEqual(await raw.keys('study'), []);
  });

  test('an unreadable current revision reads as corrupt and can be replaced by revision', async () => {
    const { raw, stores: [a] } = processes(1);
    await a!.compareAndSet('study', KEY, 0, bytes('fine'));
    const slot = (await raw.keys('study'))[0]!;
    await raw.put('study', slot, bytes('garbage without a header'));
    assert.deepEqual(await a!.read('study', KEY), { status: 'corrupt', revision: 1 });
    assert.equal(await a!.compareAndSet('study', KEY, 1, bytes('repaired')), true);
    assert.equal(await valueOf(a!), 'repaired');
  });

  test('parseRevisionKey recognises record slots and nothing else', () => {
    assert.deepEqual(parseRevisionKey('deck-pdefault_0-3'), { base: 'deck-pdefault', epoch: 0, n: 3 });
    assert.deepEqual(parseRevisionKey('scope-pa_12-1'), { base: 'scope-pa', epoch: 12, n: 1 });
    for (const k of ['deck.default', 'deck-pdefault', 'epoch_1', 'a_01-1', 'a_1-0', 'a_b_1-1', 'A_1-1']) assert.equal(parseRevisionKey(k), null, k);
  });
});

describe('delete-all as a new deletion epoch (S6-G11 preparation)', () => {
  test('a purge deletes every owned record at once and leaves foreign keys', async () => {
    const { raw, stores: [a, b] } = processes(2);
    await raw.put('study', 'agent7-notes', bytes('foreign'));
    await raw.put('study', 'deck.legacy', bytes('LEGACY-PLAIN-DECK'));
    await raw.put('learning-memory', 'scope.default', bytes('LEGACY-PLAIN-EVENTS'));
    await a!.compareAndSet('study', KEY, 0, bytes('DECK-CONTENT'));
    await a!.compareAndSet('learning-memory', 'scope-pdefault', 0, bytes('EVENT-CONTENT'));
    const r = await a!.purge(isOwnedStudyKey);
    assert.equal(r.epoch, 1);
    assert.deepEqual(await b!.read('study', KEY), { status: 'deleted', revision: REVISION_EPOCH_SPAN });
    assert.deepEqual(await b!.keys('learning-memory'), []);
    const text = await rawText(raw);
    for (const s of ['DECK-CONTENT', 'EVENT-CONTENT', 'LEGACY-PLAIN-DECK', 'LEGACY-PLAIN-EVENTS']) assert.ok(!text.includes(s), s);
    assert.ok(text.includes('foreign'));
    assert.deepEqual(await raw.keys('learning-memory'), ['epoch_1']);
  });

  test('a writer that read before the purge cannot write after it, and does not even try', async () => {
    const { views: [, vb], stores: [a, b] } = processes(2);
    await a!.compareAndSet('study', KEY, 0, bytes('v1'));
    const seen = await b!.read('study', KEY);
    await a!.purge(isOwnedStudyKey);
    vb!.before('create', () => true, async () => { throw new Error('a stale writer must be refused before it creates anything'); });
    assert.equal(await b!.compareAndSet('study', KEY, seen.status === 'ok' ? seen.revision : -1, bytes('STALE')), false);
    assert.equal(await b!.compareAndSet('study', 'deck-pnew', 0, bytes('STALE-NEW')), false, 'absent-before is not absent-after');
  });

  test('a write that lands after the deletion record is refused and removed', async () => {
    const { raw, views: [va], stores: [a, b] } = processes(2);
    await a!.compareAndSet('learning-memory', 'settings', 0, bytes('{"enabled":true}'));
    va!.before('create', isSlotOf('session-pdefault-ps-m0123456789abcdef'), async () => { await b!.purge(isOwnedStudyKey); });
    assert.equal(await a!.compareAndSet('learning-memory', 'session-pdefault-ps-m0123456789abcdef', 0, bytes('SESSION-AFTER')), false);
    assert.ok(!(await rawText(raw)).includes('SESSION-AFTER'));
    assert.deepEqual(await b!.keys('learning-memory'), []);
  });

  test('a write made just before the deletion record is invisible afterwards and its content removed', async () => {
    const { raw, views: [va], stores: [a, b] } = processes(2);
    va!.after('create', isSlotOf('session-pdefault-ps-m0123456789abcdef'), async () => { await b!.purge(isOwnedStudyKey); });
    await a!.compareAndSet('learning-memory', 'session-pdefault-ps-m0123456789abcdef', 0, bytes('SESSION-BEFORE'));
    assert.deepEqual(await b!.keys('learning-memory'), []);
    assert.ok(!(await rawText(raw)).includes('SESSION-BEFORE'));
  });

  test('known limit: a process that dies between its write and its check leaves invisible content until the next purge', async () => {
    const { raw, views: [va], stores: [a, b] } = processes(2);
    va!.before('create', isSlotOf('scope-pdefault'), async () => { await b!.purge(isOwnedStudyKey); });
    va!.after('create', isSlotOf('scope-pdefault'), async () => { throw new Error('process stopped'); });
    await assert.rejects(a!.compareAndSet('learning-memory', 'scope-pdefault', 0, bytes('ORPHAN-EVENTS')));
    assert.deepEqual(await b!.keys('learning-memory'), [], 'never visible');
    assert.ok((await rawText(raw)).includes('ORPHAN-EVENTS'), 'the residual this test documents (R-K1-3)');
    await b!.purge(isOwnedStudyKey);
    assert.ok(!(await rawText(raw)).includes('ORPHAN-EVENTS'));
  });

  test('two purges at once both complete and leave one deletion record', async () => {
    const { raw, stores: [a, b] } = processes(2);
    await a!.compareAndSet('study', KEY, 0, bytes('x'));
    const [r1, r2] = await Promise.all([a!.purge(isOwnedStudyKey), b!.purge(isOwnedStudyKey)]);
    assert.ok(r1.epoch >= 1 && r2.epoch >= 1);
    assert.equal((await raw.keys('learning-memory')).filter((k) => k.startsWith('epoch_')).length, 1);
    assert.equal(await a!.compareAndSet('study', KEY, (await a!.currentEpoch()) * REVISION_EPOCH_SPAN, bytes('fresh')), true);
  });

  test('a lost deletion record is detected, never silent (R-K1-6)', async () => {
    const { raw, stores: [a] } = processes(1);
    await a!.compareAndSet('study', KEY, 0, bytes('old'));
    await a!.purge(isOwnedStudyKey);
    await a!.compareAndSet('study', KEY, REVISION_EPOCH_SPAN, bytes('new'));
    await raw.delete('learning-memory', 'epoch_1');
    await assert.rejects(a!.read('study', KEY), (e: any) => e?.code === 'STORAGE_CORRUPT');
    await assert.rejects(a!.keys('study'), (e: any) => e?.code === 'STORAGE_CORRUPT');
  });

  test('a purge cancelled during removal has already deleted logically, reports failure and can be repeated', async () => {
    const { raw, views: [va], stores: [a] } = processes(1);
    await a!.compareAndSet('study', KEY, 0, bytes('CANCEL-CONTENT'));
    const ac = new AbortController();
    va!.after('create', (_ns, k) => k.startsWith('epoch_'), async () => { ac.abort(); });
    await assert.rejects(a!.purge(isOwnedStudyKey, ac.signal), (e: any) => e?.name === 'AbortError');
    assert.deepEqual(await a!.read('study', KEY), { status: 'deleted', revision: REVISION_EPOCH_SPAN });
    assert.ok((await rawText(raw)).includes('CANCEL-CONTENT'), 'content is only removed when the purge finishes');
    await a!.purge(isOwnedStudyKey);
    assert.ok(!(await rawText(raw)).includes('CANCEL-CONTENT'));
  });
});

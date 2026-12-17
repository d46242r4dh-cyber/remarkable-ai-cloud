// K-1 integration adapter proposal (batch 5 part B): casStorage.ts running unchanged over a
// SYNTHETIC model of Agent 5's I6 storage proposal, through versionedFromI6. Each "process" has its
// own adapter (its own revision-id interning), so revision ids are never shared or parsed.
// This verifies the mapping only; no production store exists yet (Agent 1, K-1).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { PROPOSED_KEY_PATTERN, createCasLearningStore, dataClassOf, encodeStoreKey, versionedFromI6 } from '../../../src/study/index.ts';
import { i6Model } from '../../fixtures/study/i6Model.ts';

const card = (id: string, front: string) => ({ id, front, back: 'synthetic back' });
const SID = 's-00000000000000a1';
async function world(o: { listKeys?: boolean } = {}) {
  const m = i6Model(o);
  const a = createCasLearningStore(versionedFromI6(m));
  const b = createCasLearningStore(versionedFromI6(m));
  await a.enable();
  return { m, a, b };
}

describe('casStorage over the I6 proposal', () => {
  test('two processes add cards concurrently; both are kept', async () => {
    const { a } = await world();
    const { b } = { b: a };
    const r = await Promise.all([a.addCards('bio', [card('c1', 'one')], await a.begin()), b.addCards('bio', [card('c2', 'two')], await b.begin())]);
    assert.deepEqual(r, ['written', 'written']);
    assert.equal((await a.readDeck('bio')).length, 2);
  });

  test('separate processes: concurrent additions and a stale writer after delete-all', async () => {
    const { m, a, b } = await world();
    await Promise.all([a.addCards('bio', [card('c1', 'one')], await a.begin()), b.addCards('bio', [card('c2', 'two')], await b.begin())]);
    assert.equal((await b.readDeck('bio')).length, 2);
    const stale = await b.begin();
    await a.deleteAll();
    await a.enable();
    assert.equal(await b.addCards('bio', [card('c3', 'I6-STALE')], stale), 'stale');
    assert.equal(await b.createSession('bio', SID, { x: 'I6-STALE-2' }, stale), 'stale');
    assert.doesNotMatch(m.everything(), /I6-STALE|"one"|"two"/, 'delete removed older revisions too (ST-4)');
  });

  test('removal and corrections purge older revisions through redact (R-DEL-6)', async () => {
    const { m, a } = await world();
    await a.addCards('bio', [card('c1', 'WRONG-FACT'), card('c2', 'keep')], await a.begin());
    assert.equal(await a.correctCard('bio', 'c1', { front: 'right fact' }, 0, await a.begin()), 'written');
    // The correction keeps a bounded history inside the card by design; removing the card purges it.
    assert.equal(await a.removeCards('bio', ['c1'], await a.begin()), 'written');
    assert.doesNotMatch(m.everything(), /WRONG-FACT|right fact/);
    assert.match(m.everything(), /keep/);
  });

  test('S6-G11c over I6: a crash after the deletion intent keeps data hidden; recovery removes it', async () => {
    const { m, a } = await world();
    await a.addCards('bio', [card('c1', 'I6-HIDDEN')], await a.begin());
    let writes = 0;
    const die = () => { if (++writes > 1) throw new Error('process stopped'); };
    const crashing: typeof m = {
      ...m,
      replace: async (...x: Parameters<typeof m.replace>) => { die(); return m.replace(...x); },
      create: async (...x: Parameters<typeof m.create>) => { die(); return m.create(...x); },
      remove: async (...x: Parameters<typeof m.remove>) => { die(); return m.remove(...x); },
    };
    await assert.rejects(createCasLearningStore(versionedFromI6(crashing)).deleteAll()); // intent written, then the process dies
    const c = createCasLearningStore(versionedFromI6(m));
    assert.deepEqual(await c.readDeck('bio'), []);
    await c.recover();
    assert.doesNotMatch(m.everything(), /I6-HIDDEN/);
  });

  test('keys follow ST-10; data classes follow the logical key; unknown revisions are refused', async () => {
    const { m, a } = await world();
    const t = await a.begin();
    await a.addCards('bio', [card('c1', 'x')], t);
    await a.createSession('bio', SID, {}, t);
    await a.addProfilePoints('bio', [{ topicId: 't', day: 1, mastery: 0.1 }], t);
    const keys = [...(await m.keys!('study', new AbortController().signal)), ...(await m.keys!('learning-memory', new AbortController().signal))];
    assert.ok(keys.length >= 5 && keys.every((k) => PROPOSED_KEY_PATTERN.test(k)), keys.join());
    assert.deepEqual([...m.classesUsed()].sort(), ['learning', 'memory', 'preferences', 'transient']);
    assert.equal(dataClassOf(encodeStoreKey('deck.bio')), 'learning');
    assert.equal(dataClassOf(encodeStoreKey('profile.bio')), 'memory');
    assert.throws(() => dataClassOf('BAD.KEY'));
    const vs = versionedFromI6(m);
    assert.equal(await vs.compareAndSet('study', encodeStoreKey('deck.bio'), 987654, new Uint8Array([1])), false, 'a revision number this adapter never issued');
  });

  test('a store that cannot list keys is reported (R-K1-4), not silently incomplete', async () => {
    const m = i6Model({ listKeys: false });
    const a = createCasLearningStore(versionedFromI6(m));
    await a.enable();
    await assert.rejects(a.deleteAll(), (e: Error & { code?: string }) => e.code === 'UNSUPPORTED');
  });
});

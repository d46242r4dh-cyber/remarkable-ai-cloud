// K-1 storage acceptance tests (batch 5 part B). SYNTHETIC: several simulated processes share one
// in-memory model of the PROPOSED K-1 store. These tests specify what the study protocol needs and
// verify it against the model; they do not verify any production store. S6-G11 / G11b stay open
// until Agent 1's real store passes the same tests across real processes (see K1_ADAPTER_PROPOSAL.md).
// Each scenario runs twice: plain compare-and-set, and with the proposed guarded compare-and-set.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { CAS_LIMITS, PROPOSED_KEY_PATTERN, createCasLearningStore, decodeStoreKey } from '../../../src/study/index.ts';
import type { CasLearningStore, DeckPolicy } from '../../../src/study/index.ts';
import { gate, seeded, versionedModel } from '../../fixtures/study/versionedModel.ts';
import type { ModelOptions } from '../../fixtures/study/versionedModel.ts';

const SID = (n: number) => `s-${n.toString(16).padStart(16, '0')}`;
const card = (id: string, front: string) => ({ id, front, back: 'synthetic back' });
const code = (c: string) => (e: Error & { code?: string }) => e.code === c;
const tick = () => new Promise((r) => setImmediate(r));
const MODES = [{ name: 'plain CAS', guarded: false }, { name: 'guarded CAS', guarded: true }] as const;

async function world(o: ModelOptions & { processes?: number; deckPolicy?: DeckPolicy } = {}) {
  const vs = versionedModel(o);
  const ps: CasLearningStore[] = Array.from({ length: o.processes ?? 2 }, () => createCasLearningStore(vs, o.deckPolicy === undefined ? {} : { deckPolicy: o.deckPolicy }));
  await ps[0]!.enable();
  return { vs, ps, a: ps[0]!, b: ps[1]! };
}

for (const mode of MODES) {
  describe(`acceptance (${mode.name})`, () => {
    test('atomic creation: six processes create the same session; exactly one succeeds', async () => {
      const { ps } = await world({ guarded: mode.guarded, processes: 6, jitter: (() => { const r = seeded(7); return () => Math.floor(r() * 3); })() });
      const r = await Promise.all(ps.map(async (p, i) => p.createSession('default', SID(1), { by: i }, await p.begin())));
      assert.deepEqual(r.filter((x) => x === 'created').length, 1, JSON.stringify(r));
      assert.ok(r.every((x) => x === 'created' || x === 'exists'));
    });

    test('concurrent writers: six processes add cards and profile points; nothing is lost', async () => {
      for (const seed of [1, 2, 3]) {
        const rnd = seeded(seed);
        const { ps, a } = await world({ guarded: mode.guarded, processes: 6, jitter: () => Math.floor(rnd() * 4) });
        const r = await Promise.all(ps.flatMap((p, i) => [
          p.begin().then((t) => p.addCards('default', [card(`c-${i}-a`, `card ${i}a`), card(`c-${i}-b`, `card ${i}b`)], t)),
          p.begin().then((t) => p.addProfilePoints('default', [{ topicId: `t${i}`, day: 10, mastery: 0.5 }], t)),
        ]));
        // Retries are bounded: under heavy contention a writer may report 'conflict' instead of looping.
        const lostCards = r.filter((x, k) => k % 2 === 0 && x !== 'written').length;
        assert.equal((await a.readDeck('default')).length, 12 - 2 * lostCards, `seed ${seed}`);
        assert.ok(r.every((x) => x === 'written' || x === 'conflict'), JSON.stringify(r));
        assert.equal(r.filter((x) => x === 'written').length + r.filter((x) => x === 'conflict').length, 12);
        const points = await a.readProfile('default');
        assert.equal(points.length, r.filter((x, k) => k % 2 === 1 && x === 'written').length);
      }
    });

    test('memory disabled during a write in another process: nothing new is recorded', async () => {
      const { vs, a, b } = await world({ guarded: mode.guarded, purge: true });
      await a.addProfilePoints('default', [{ topicId: 'before', day: 1, mastery: 0.2 }], await a.begin());
      const g = gate();
      vs.beforeNextWrite((_ns, k) => k === 'profile.default', () => g.promise);
      const p = a.addProfilePoints('default', [{ topicId: 'during', day: 2, mastery: 0.9 }], await a.begin());
      await tick();
      await b.disable();
      g.open();
      assert.equal(await p, 'disabled');
      assert.doesNotMatch(vs.everything(), /during/, 'not even in a retained revision');
      await b.enable();
      assert.deepEqual((await b.readProfile('default')).map((x) => x.topicId), ['before']);
    });

    test('deletion generations: deleting one scope or one part never touches another, and stale writers lose', async () => {
      const { a, b } = await world({ guarded: mode.guarded });
      const t = await a.begin();
      for (const s of ['a', 'a.b']) {
        await a.createSession(s, SID(1), { s }, t);
        await a.addCards(s, [card('c1', `card of ${s}`)], t);
        await a.addProfilePoints(s, [{ topicId: 'topic', day: 1, mastery: 0.3 }], t);
      }
      const staleB = await b.begin();
      const r = await a.deleteScope('a', 'profile');
      assert.equal(r.removed, 1);
      assert.deepEqual(await a.readProfile('a'), []);
      assert.equal((await a.readDeck('a')).length, 1, 'deleting the profile keeps the deck');
      assert.equal(await b.addProfilePoints('a', [{ topicId: 'revive', day: 2, mastery: 1 }], staleB), 'stale', 'a writer from before the deletion cannot restore the profile');
      assert.equal(await b.addCards('a', [card('c2', 'x')], staleB), 'written', 'other parts of the scope are unaffected');
      await a.deleteScope('a');
      assert.deepEqual(await a.listSessions('a'), []);
      assert.deepEqual(await a.readDeck('a'), []);
      assert.deepEqual(await a.listSessions('a.b'), [SID(1)], 'scope "a.b" is untouched');
      assert.equal((await a.readDeck('a.b')).length, 1);
      assert.equal(await b.createSession('a', SID(2), {}, staleB), 'stale');
      assert.equal(await b.addCards('a.b', [card('c3', 'y')], staleB), 'written');
      assert.equal(await a.createSession('a', SID(3), {}, await a.begin()), 'created', 'a fresh token works after the deletion');
    });

    test('a writer paused across a scope deletion cannot restore it, even after a restart', async () => {
      const { vs, a, b } = await world({ guarded: mode.guarded, purge: true });
      await a.addCards('s1', [card('c1', 'original')], await a.begin());
      const g = gate();
      vs.beforeNextWrite((_ns, k) => k === 'deck.s1', () => g.promise);
      const p = b.addCards('s1', [card('c2', 'STALE-REVIVAL')], await b.begin());
      await tick();
      await a.deleteScope('s1', 'deck');
      g.open();
      assert.equal(await p, 'stale');
      const restarted = createCasLearningStore(vs);
      assert.deepEqual(await restarted.readDeck('s1'), []);
      await restarted.recover();
      assert.doesNotMatch(vs.everything(), /STALE-REVIVAL/);
    });

    test('corrected flashcard revisions: stale corrections are refused, history is kept, removed cards stay removed', async () => {
      const { a, b } = await world({ guarded: mode.guarded, purge: true });
      await a.addCards('default', [card('c1', 'Mitochondria make proteins')], await a.begin());
      const [r1, r2] = await Promise.all([
        a.correctCard('default', 'c1', { front: 'Mitochondria release energy' }, 0, await a.begin()),
        b.correctCard('default', 'c1', { front: 'Mitochondria store DNA only' }, 0, await b.begin()),
      ]);
      assert.deepEqual([r1, r2].sort(), ['conflict', 'written'], 'both corrected version 0: only one wins');
      const c = (await a.readDeck('default'))[0]!;
      assert.equal(c.rev, 1);
      assert.deepEqual(c.history?.map((h) => h.front), ['Mitochondria make proteins']);
      const staleT = await b.begin();
      assert.equal(await a.removeCards('default', ['c1'], await a.begin()), 'written');
      assert.equal(await b.correctCard('default', 'c1', { back: 'x' }, 1, staleT), 'missing', 'a removed card is never recreated by a correction');
      assert.equal(await b.addCards('default', [card('c1', 'Mitochondria make proteins')], staleT), 'unchanged', 'a stale re-add cannot restore it');
      assert.deepEqual(await a.readDeck('default'), []);
      assert.equal(await a.addCards('default', [card('c1', 'Re-added on purpose')], await a.begin(), { restoreRemoved: true }), 'written', 'only an explicit restore brings it back');
    });

    test('retention: required before reading, applied before returning, and enforced in storage', async () => {
      const { vs, a } = await world({ guarded: mode.guarded, purge: true });
      const t = await a.begin();
      await a.addProfilePoints('default', [{ topicId: 'old', day: 10, mastery: 0.1 }, { topicId: 'new', day: 95, mastery: 0.8 }], t);
      assert.equal(await a.setRetention('default', { maxProfileAgeDays: 30 }, t), 'written');
      await assert.rejects(a.readProfile('default'), /today/);
      assert.deepEqual((await a.readProfile('default', { today: 100 })).map((p) => p.topicId), ['new']);
      const r = await a.enforceRetention('default', 100, t);
      assert.deepEqual(r, { outcome: 'written', purged: 1 });
      assert.doesNotMatch(vs.retainedText('learning-memory', 'profile.default'), /"old"/, 'expired points are gone from retained revisions too');
      assert.deepEqual(await a.enforceRetention('default', 100, t), { outcome: 'unchanged', purged: 0 });
      await assert.rejects(a.setRetention('default', { maxProfileAgeDays: 0 }, t), /retention/);
      await assert.rejects(a.setRetention('default', { maxProfileAgeDays: 30, extra: 1 } as never, t), /retention/);
    });

    test('deleted learning profiles leave nothing readable in current or retained revisions', async () => {
      const { vs, a } = await world({ guarded: mode.guarded, purge: true });
      await a.addProfilePoints('default', [{ topicId: 'private-topic', day: 1, mastery: 0.2 }], await a.begin());
      await a.addProfilePoints('default', [{ topicId: 'private-topic', day: 2, mastery: 0.4 }], await a.begin());
      await a.deleteScope('default', 'profile');
      assert.deepEqual(await a.readProfile('default'), []);
      assert.doesNotMatch(vs.everything(), /private-topic/);
    });

    test('restart recovery: an interrupted scope deletion keeps the scope hidden and is completed by recover()', async () => {
      const { vs, a } = await world({ guarded: mode.guarded, purge: true });
      await a.addCards('s1', [card('c1', 'HIDE-ME')], await a.begin());
      await a.addCards('s2', [card('c1', 'KEEP-ME')], await a.begin());
      vs.crashAfterWrites(1); // only the deletion intent is written
      await assert.rejects(a.deleteScope('s1'));
      vs.restart();
      const c = createCasLearningStore(vs);
      assert.deepEqual(await c.readDeck('s1'), [], 'hidden while the deletion is pending');
      assert.equal(await c.addCards('s1', [card('c9', 'x')], await c.begin()), 'stale', 'no writes into a scope being deleted');
      assert.equal((await c.readDeck('s2')).length, 1, 'other scopes stay usable');
      const r = await c.recover();
      assert.equal(r.completedDeletions, 1);
      assert.doesNotMatch(vs.everything(), /HIDE-ME/);
      assert.match(vs.everything(), /KEEP-ME/);
      assert.equal(await c.addCards('s1', [card('c9', 'new')], await c.begin()), 'written');
    });

    test('S6-G11c: a lost or rolled-back epoch record never makes deleted records visible', async () => {
      // Lost: the deletion crashed after its intent; then the epoch record disappears.
      {
        const { vs, a } = await world({ guarded: mode.guarded, purge: true });
        await a.addCards('bio', [card('c1', 'A4-RESURRECT')], await a.begin());
        vs.crashAfterWrites(2); // intent and epoch bump written, then the process dies
        await assert.rejects(a.deleteAll());
        vs.restart();
        vs.drop('learning-memory', 'meta.epoch');
        const c = createCasLearningStore(vs);
        assert.deepEqual(await c.readDeck('bio'), []);
        vs.drop('learning-memory', 'meta.intent'); // even with the intent gone too, the epoch is "lost", not 0
        assert.deepEqual(await c.readDeck('bio'), []);
        await assert.rejects(c.enable(), code('STORAGE_CORRUPT'), 'memory cannot be turned on over a lost deletion record');
        const r = await c.recover();
        assert.equal(r.epochRebuilt, true);
        assert.deepEqual(await c.readDeck('bio'), []);
        assert.doesNotMatch(vs.everything(), /A4-RESURRECT/);
        await c.enable();
        assert.equal(await c.addCards('bio', [card('c2', 'fresh')], await c.begin()), 'written');
      }
      // Rolled back: an older epoch revision is put back after the bump.
      {
        const { vs, a } = await world({ guarded: mode.guarded, purge: true });
        await a.deleteAll(); await a.enable();
        await a.addCards('bio', [card('c1', 'A4-ROLLBACK')], await a.begin());
        const older = vs.get('learning-memory', 'meta.epoch');
        vs.crashAfterWrites(2);
        await assert.rejects(a.deleteAll());
        vs.restart();
        vs.restore('learning-memory', 'meta.epoch', older);
        assert.deepEqual(await createCasLearningStore(vs).readDeck('bio'), [], 'the pending intent still hides it');
        await createCasLearningStore(vs).recover();
        assert.doesNotMatch(vs.everything(), /A4-ROLLBACK/);
      }
    });

    test('corrupted records: meta records fail closed; data records are reported, never overwritten', async () => {
      for (const k of ['meta.gens', 'meta.intent', 'meta.epoch']) {
        const { vs, a } = await world({ guarded: mode.guarded });
        await a.addCards('default', [card('c1', 'x')], await a.begin());
        await a.deleteScope('x'); // creates meta.gens
        vs.crashAfterWrites(1); // leaves a pending intent for scope z (creates meta.intent)
        await assert.rejects(a.deleteScope('z'));
        vs.restart();
        vs.corrupt('learning-memory', k);
        await assert.rejects(a.begin(), code('STORAGE_CORRUPT'), k);
        await assert.rejects(a.readDeck('default'), code('STORAGE_CORRUPT'), k);
      }
      const { vs, a } = await world({ guarded: mode.guarded });
      vs.corrupt('learning-memory', 'meta.settings');
      assert.equal(await a.isEnabled(), false, 'corrupt settings read as memory off');
      await a.enable();
      await a.addCards('default', [card('c1', 'x')], await a.begin());
      vs.corrupt('study', 'deck.default');
      await assert.rejects(a.addCards('default', [card('c2', 'y')], await a.begin()), code('STORAGE_CORRUPT'));
      assert.equal((await a.deleteAll()).removed >= 1, true, 'a corrupt record can still be deleted');
    });

    test('every key written fits the proposed ST-10 rule (S6-C05d) and decodes back', async () => {
      const { vs, a } = await world({ guarded: mode.guarded });
      const t = await a.begin();
      await a.addCards('syn.course-1', [card('c1', 'x')], t);
      await a.createSession('syn.course-1', SID(1), {}, t);
      await a.addProfilePoints('syn.course-1', [{ topicId: 't', day: 1, mastery: 0.1 }], t);
      await a.setRetention('syn.course-1', { maxProfileAgeDays: 30 }, t);
      await a.deleteScope('other_scope');
      const keys = [...(await vs.keys('study')), ...(await vs.keys('learning-memory'))];
      assert.ok(keys.length >= 6);
      assert.deepEqual(keys.filter((k) => !PROPOSED_KEY_PATTERN.test(k)), []);
      assert.ok(keys.every((k) => decodeStoreKey(k) !== null));
    });
  });
}

describe('cross-scope privacy (reproduced batch 4 defect)', () => {
  test('listSessions("a") never lists the sessions of scope "a.b"', async () => {
    const { a } = await world();
    await a.createSession('a.b', SID(1), { owner: 'a.b' }, await a.begin());
    assert.deepEqual(await a.listSessions('a'), []);
    assert.deepEqual(await a.listSessions('a.b'), [SID(1)]);
  });
});

describe('flashcard saving with memory off (owner decision OD-9 pending)', () => {
  test("default 'memory-required' (batch 5 proposal): no deck record while memory is off", async () => {
    const { vs, a } = await world();
    await a.disable();
    assert.equal(await a.addCards('bio', [card('c1', 'Deliberate card')], await a.begin(), { intentional: true }), 'disabled');
    assert.doesNotMatch(vs.everything(), /Deliberate card/);
  });

  test("'intentional-allowed' (Agent 6 C-S3-4 / S6-G13): intentional cards are saved; automatic memory is still refused", async () => {
    const { a } = await world({ deckPolicy: 'intentional-allowed' });
    await a.disable();
    assert.equal(await a.addCards('bio', [card('c1', 'Deliberate card')], await a.begin(), { intentional: true }), 'written');
    assert.equal(await a.addCards('bio', [card('c2', 'Generated card')], await a.begin()), 'disabled', 'generated cards are not saved without intent');
    assert.equal(await a.addProfilePoints('bio', [{ topicId: 't', day: 1, mastery: 0.2 }], await a.begin()), 'disabled');
    assert.equal(await a.createSession('bio', SID(1), {}, await a.begin()), 'disabled');
    assert.throws(() => createCasLearningStore(versionedModel(), { deckPolicy: 'always' as never }), /deckPolicy/);
  });
});

describe('the post-write window without guarded writes (K-1 requirement R-K1-3)', () => {
  test('plain CAS: a process that dies between its write and its re-check leaves the write after memory-off; guarded CAS refuses it', async () => {
    for (const guarded of [false, true]) {
      const { vs, a, b } = await world({ guarded });
      const g = gate();
      vs.beforeNextWrite((_ns, k) => k === 'profile.default', () => g.promise);
      const p = a.addProfilePoints('default', [{ topicId: 'window-marker', day: 1, mastery: 0.5 }], await a.begin());
      await tick();
      await b.disable();
      vs.crashAfterWrites(1); // the paused write is the next one; the process dies right after it
      g.open();
      if (guarded) {
        assert.equal(await p, 'disabled', 'the guarded write cannot land after memory-off');
        assert.doesNotMatch(vs.everything(), /window-marker/);
      } else {
        await assert.rejects(p);
        assert.match(vs.everything(), /window-marker/, 'documented limit of single-key CAS: the write survives the crash');
      }
      vs.restart();
    }
  });
});

describe('retained revisions (G10 / G10b, K-1 requirement R-K1-2)', () => {
  test('without purgeOlder, deleted content survives in retained revisions; with it, nothing is left', async () => {
    for (const purge of [false, true]) {
      const { vs, a } = await world({ purge });
      await a.addCards('default', [card('c1', 'RETAINED-COPY')], await a.begin());
      await a.addCards('default', [card('c2', 'other')], await a.begin());
      await a.deleteAll();
      assert.deepEqual(await a.readDeck('default'), []);
      if (purge) assert.doesNotMatch(vs.everything(), /RETAINED-COPY/);
      else assert.match(vs.everything(), /RETAINED-COPY/, 'documented: the study protocol alone cannot erase backups');
    }
  });
});

describe('limits', () => {
  test('bounded inputs', async () => {
    const { a } = await world();
    const t = await a.begin();
    await assert.rejects(a.removeCards('default', new Array(CAS_LIMITS.deckCards + 1).fill('c'), t), /ids/);
    await assert.rejects(a.correctCard('default', 'c1', {}, 0, t), /change/);
    await assert.rejects(a.deleteScope('default', 'everything' as never), /part/);
    await assert.rejects(a.addProfilePoints('default', [{ topicId: 't', day: 1, mastery: 2 }], t), /point/);
    await assert.rejects(a.addCards(`s${'.'.repeat(62)}x`, [card('c1', 'x')], t), /store key|scope/);
  });
});

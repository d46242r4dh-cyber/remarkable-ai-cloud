// Compare-and-set preparation (batch 4 part A). Two simulated processes share one SYNTHETIC
// K-1 model; interleavings are forced with gates. This verifies the study-side protocol only;
// S6-G11 / G11b remain open until Agent 1's real store passes independent cross-process tests.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { CAS_LIMITS, createCasLearningStore, decodeStoreKey } from '../../../src/study/index.ts';
import { gate, versionedModel } from '../../fixtures/study/versionedModel.ts';

const SID = (n: number) => `s-${n.toString(16).padStart(16, '0')}`;
async function setup() {
  const vs = versionedModel();
  const a = createCasLearningStore(vs);
  const b = createCasLearningStore(vs); // a second process: no shared in-memory state
  await a.enable();
  return { vs, a, b };
}

describe('concurrency', () => {
  test('concurrent session creation: distinct ids both persist; the same id is created once', async () => {
    const { a, b } = await setup();
    const [ta, tb] = [await a.begin(), await b.begin()];
    const r = await Promise.all([a.createSession('default', SID(1), { step: 0 }, ta), b.createSession('default', SID(2), { step: 0 }, tb)]);
    assert.deepEqual(r, ['created', 'created']);
    const same = await Promise.all([a.createSession('default', SID(3), { by: 'a' }, ta), b.createSession('default', SID(3), { by: 'b' }, tb)]);
    assert.deepEqual([...same].sort(), ['created', 'exists']);
    assert.deepEqual([...(await a.listSessions('default'))].sort(), [SID(1), SID(2), SID(3)]);
  });

  test('concurrent flashcard additions from two processes are both kept (G11b scenario, protocol level)', async () => {
    const { vs, a, b } = await setup();
    const g = gate();
    // Process A reads the empty deck, then pauses before writing; B writes meanwhile.
    vs.beforeNextWrite((ns, k) => ns === 'study' && k === 'deck.default', () => g.promise);
    const pa = a.addCards('default', [{ id: 'c-osmosis', front: 'Osmosis', back: 'water across a membrane' }], await a.begin());
    await new Promise((r) => setImmediate(r));
    const pb = b.addCards('default', [{ id: 'c-mitosis', front: 'Mitosis', back: 'nuclear division' }], await b.begin());
    await pb;
    g.open();
    assert.equal(await pa, 'written');
    assert.deepEqual((await a.readDeck('default')).map((c) => c.id).sort(), ['c-mitosis', 'c-osmosis']);
  });

  test('concurrent profile updates merge instead of losing points', async () => {
    const { a, b } = await setup();
    await Promise.all([
      a.addProfilePoints('default', [{ topicId: 'math.arithmetic', day: 1, mastery: 0.5 }], await a.begin()),
      b.addProfilePoints('default', [{ topicId: 'physics.forces', day: 1, mastery: 0.6 }], await b.begin()),
    ]);
    assert.equal((await a.readProfile('default')).length, 2);
  });

  test('bounded conflict recovery: a key that keeps changing yields "conflict", not an endless loop', async () => {
    const vs = versionedModel();
    const a = createCasLearningStore(vs, { retries: 2 });
    const b = createCasLearningStore(vs);
    await a.enable();
    await a.createSession('default', SID(9), { n: 0 }, await a.begin());
    let interfere = 0;
    const tb = await b.begin();
    const arm = () => vs.beforeNextWrite((_ns, k) => k === `session.default.${SID(9)}`, async () => {
      interfere++;
      await b.updateSession('default', SID(9), (c) => ({ n: (c as { n: number }).n + 100 }), tb);
      if (interfere < 10) arm();
    });
    arm();
    const r = await a.updateSession('default', SID(9), (c) => ({ n: (c as { n: number }).n + 1 }), await a.begin());
    assert.equal(r, 'conflict');
    assert.ok(interfere <= 4, `retries bounded (${interfere})`);
  });
});

describe('deletion, stale writers and memory-off', () => {
  test('deletion during an active session creation in another process: nothing survives (G11 scenario, protocol level)', async () => {
    const { vs, a, b } = await setup();
    const g = gate();
    vs.beforeNextWrite((ns, k) => ns === 'learning-memory' && k.startsWith('session.'), () => g.promise);
    const tb = await b.begin();
    const pb = b.createSession('default', SID(4), { step: 0 }, tb);
    await new Promise((r) => setImmediate(r));
    const del = await a.deleteAll();
    g.open();
    assert.ok(['stale', 'disabled'].includes(await pb));
    assert.deepEqual(await a.listSessions('default'), []);
    assert.equal(await a.readSession('default', SID(4)), null);
    assert.ok(del.epoch >= 1);
  });

  test('a stale writer that captured the epoch before deletion cannot restore data', async () => {
    const { a, b } = await setup();
    await a.addCards('default', [{ id: 'c-old', front: 'Old', back: 'card' }], await a.begin());
    const staleToken = await b.begin();
    await a.deleteAll();
    await a.enable();
    assert.equal(await b.addCards('default', [{ id: 'c-old', front: 'Old', back: 'card' }], staleToken), 'stale');
    assert.deepEqual(await a.readDeck('default'), []);
    assert.equal(await b.createSession('default', SID(5), {}, staleToken), 'stale');
    // A fresh operation after re-enabling works.
    assert.equal(await b.addCards('default', [{ id: 'c-new', front: 'New', back: 'card' }], await b.begin()), 'written');
  });

  test('memory disabled during an operation: the write is rolled back and earlier data is kept', async () => {
    const { vs, a, b } = await setup();
    await a.createSession('default', SID(6), { step: 1 }, await a.begin());
    const g = gate();
    vs.beforeNextWrite((_ns, k) => k === `session.default.${SID(6)}`, () => g.promise);
    const pa = a.updateSession('default', SID(6), () => ({ step: 2 }), await a.begin());
    await new Promise((r) => setImmediate(r));
    await b.disable();
    g.open();
    assert.equal(await pa, 'disabled');
    await a.enable();
    assert.deepEqual(await a.readSession('default', SID(6)), { step: 1 }, 'earlier data kept, new step not recorded');
    await a.disable();
    assert.equal(await a.createSession('default', SID(7), {}, await a.begin()), 'disabled');
  });

  test('process interruption during deletion: stale records are invisible, then swept on restart', async () => {
    const { vs, a } = await setup();
    await a.createSession('default', SID(8), { step: 0 }, await a.begin());
    await a.addCards('default', [{ id: 'c-x', front: 'X', back: 'Y' }], await a.begin());
    // Crash right after the epoch bump, before keys are removed.
    vs.beforeNextWrite((_ns, k) => k.startsWith('session.') || k.startsWith('deck.'), async () => { vs.crash(); });
    await assert.rejects(a.deleteAll());
    vs.restart();
    const restarted = createCasLearningStore(vs);
    assert.equal(await restarted.readSession('default', SID(8)), null, 'hidden by the epoch even before cleanup');
    assert.deepEqual(await restarted.readDeck('default'), []);
    const { swept } = await restarted.recover();
    assert.ok(swept >= 1);
    assert.deepEqual((await vs.keys('learning-memory')).map((k) => decodeStoreKey(k) ?? k).filter((k) => k.startsWith('session.')), []);
  });

  test('corrupt records are reported, never overwritten by an update, and can still be deleted', async () => {
    const { vs, a } = await setup();
    await a.createSession('default', SID(10), { step: 0 }, await a.begin());
    vs.corrupt('learning-memory', `session.default.${SID(10)}`);
    await assert.rejects(a.readSession('default', SID(10)), (e: Error & { code?: string }) => e.code === 'STORAGE_CORRUPT');
    await assert.rejects(a.updateSession('default', SID(10), () => ({}), await a.begin()), (e: Error & { code?: string }) => e.code === 'STORAGE_CORRUPT');
    const r = await a.deleteAll();
    assert.ok(r.removed >= 1);
  });

  test('validation and limits', async () => {
    const { a } = await setup();
    const t = await a.begin();
    await assert.rejects(a.createSession('bad scope', SID(1), {}, t), /scope/);
    await assert.rejects(a.createSession('default', 'not-an-id', {}, t), /session id/);
    await assert.rejects(a.addCards('default', new Array(CAS_LIMITS.deckCards + 1).fill({ id: 'c', front: 'a', back: 'b' }), t), /cards/);
  });
});

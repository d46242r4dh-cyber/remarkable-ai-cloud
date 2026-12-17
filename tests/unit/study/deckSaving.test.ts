// OD-9 is PENDING (src/study/PENDING_OWNER_DECISIONS.md). These tests prepare the engine side of
// Agent 5's option (a) as an opt-in (`deckSaving: 'explicit-with-memory'`, one setting for memory
// and learning storage) and pin that the default (today's engine) is unchanged. Nothing here
// chooses a policy: the default stays 'automatic' until the owner decides. Synthetic notes only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createStudyEngine, deleteAllLearningData, fixedClock, withStoreLock } from '../../../src/study/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';

const T0 = '2026-03-01T10:00:00Z';
function page(lines: string[]): any {
  return { snapshot: 'snap-SYNTH-OD9', pageIndex: 0, blocks: lines.map((content) => ({ kind: 'text', content, confidence: 0.95, bbox: { x: 0, y: 0, width: 10, height: 10 } })) };
}
const NOTES = [page(['Osmosis is the movement of water across a membrane'])];
const MORE = [page(['Diffusion is the movement of particles from high to low concentration'])];
const tick = () => new Promise((r) => setImmediate(r));
const code = (c: string) => (e: Error & { code?: string }) => e.code === c;
const deckKeys = async (store: any) => (await store.keys('study')).filter((k: string) => k.startsWith('deck.'));
function setup(deckSaving?: unknown) {
  const store = createMemoryStore();
  const eng = createStudyEngine({ store, clock: fixedClock(T0), ...(deckSaving === undefined ? {} : { deckSaving: deckSaving as never }) });
  return { store, eng };
}

describe('OD-9 pending: the default engine behaviour is unchanged', () => {
  test('unset or automatic: saved automatically while memory is on; an explicit save with memory off stores content', async () => {
    for (const option of [undefined, 'automatic']) {
      const { store, eng } = setup(option);
      const auto = await eng.addCardsFromNotes('default', NOTES);
      assert.equal(auto.saved, false, 'memory off: unsaved');
      assert.equal(auto.notSavedReason, undefined);
      assert.deepEqual(await deckKeys(store), []);
      assert.equal((await eng.addCardsFromNotes('default', MORE, undefined, { save: true })).saved, true, 'explicit save with memory off');
      assert.deepEqual(await deckKeys(store), ['deck.default']);
      await eng.memory.enable();
      assert.equal((await eng.addCardsFromNotes('nb-2', NOTES)).saved, true, 'memory on: automatic');
      assert.deepEqual(await deckKeys(store), ['deck.default', 'deck.nb-2']);
    }
  });
});

describe("OD-9 option (a), opt-in only: deckSaving 'explicit-with-memory'", () => {
  test('memory on: generated cards stay unsaved until an explicit save', async () => {
    const { store, eng } = setup('explicit-with-memory');
    await eng.memory.enable();
    const r = await eng.addCardsFromNotes('default', NOTES);
    assert.equal(r.added, 1);
    assert.equal(r.saved, false);
    assert.equal(r.notSavedReason, undefined, 'no save was asked for');
    assert.deepEqual(await deckKeys(store), []);
    assert.equal((await eng.deck('default')).size, 1, 'kept in the unsaved working deck of this process');
    await eng.saveDeck('default', await eng.deck('default'));
    assert.deepEqual(await deckKeys(store), ['deck.default']);
    const more = await eng.addCardsFromNotes('default', MORE, undefined, { save: true });
    assert.equal(more.saved, true);
    assert.equal((await createStudyEngine({ store, clock: fixedClock(T0) }).deck('default')).size, 2, 'a restarted process reads both cards');
  });

  test('memory off: an explicit save is refused visibly and nothing is written', async () => {
    const { store, eng } = setup('explicit-with-memory');
    const r = await eng.addCardsFromNotes('default', NOTES, undefined, { save: true });
    assert.equal(r.saved, false, 'never presented as saved');
    assert.match(r.notSavedReason ?? '', /memory is off/i);
    assert.equal((await eng.deck('default')).size, 1, 'still previewable in this process');
    await assert.rejects(eng.saveDeck('default', await eng.deck('default')), code('MEMORY_DISABLED'));
    assert.deepEqual(await store.keys('study'), []);
    assert.deepEqual(await store.keys('learning-memory'), []);
  });

  test('memory turned off before a queued explicit save runs: refused, nothing written', async () => {
    const { store, eng } = setup('explicit-with-memory');
    await eng.memory.enable();
    await eng.addCardsFromNotes('default', NOTES);
    const deck = await eng.deck('default');
    let release!: () => void;
    const held = withStoreLock(store as any, () => new Promise<void>((r) => { release = r; }));
    await tick();
    const off = eng.memory.disable();
    const saving = eng.saveDeck('default', deck);
    release();
    await Promise.all([held, off]);
    await assert.rejects(saving, code('MEMORY_DISABLED'));
    assert.deepEqual(await deckKeys(store), []);
  });

  test('delete-all still removes explicitly saved decks (S6-G01 holds under (a))', async () => {
    const { store, eng } = setup('explicit-with-memory');
    await eng.memory.enable();
    assert.equal((await eng.addCardsFromNotes('default', NOTES, undefined, { save: true })).saved, true);
    await deleteAllLearningData(store);
    assert.deepEqual(await store.keys('study'), []);
    assert.equal((await eng.deck('default')).size, 0);
  });

  test('an unknown deckSaving value is refused', () => {
    for (const bad of ['explicit', 'EXPLICIT-WITH-MEMORY', 1, null, {}]) assert.throws(() => setup(bad), code('INVALID_INPUT'), String(bad));
  });
});

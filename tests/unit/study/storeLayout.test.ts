// The opt-in production store layout for the study engine (Agent 4, production readiness batch):
// I8-K1 (every stored key meets the CC-2 caller rule) and the engine side of S6-G11 / G11b across
// simulated processes. Synthetic data, in-memory store. Simulated processes are separate store
// views (no shared lock, generation or listener); this does not resolve G11/G11b, which stay open
// until the real store is verified across real processes (R-K1-8, Agent 6).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryStore } from '../../mocks/memoryStore.ts';
import { rawKeys, rawText, storeView } from '../../fixtures/study/instrumentedStore.ts';
import type { StoreView } from '../../fixtures/study/instrumentedStore.ts';
import { PROPOSED_KEY_PATTERN, createCourseWorkspace, createStudyEngine, deleteAllLearningData, fixedClock, storedLogicalKeys, studyStoreFor, withStoreLock } from '../../../src/study/index.ts';

const T0 = '2026-03-01T10:00:00Z';
const EV = { topicId: 'alg.linear', subject: 'mathematics', activity: 'practice', outcome: 'incorrect' } as const;

function page(lines: string[]): any {
  return { snapshot: 'snap-SYNTH-LAYOUT', pageIndex: 0, blocks: lines.map((content) => ({ kind: 'text', content, confidence: 0.95, bbox: { x: 0, y: 0, width: 10, height: 10 } })) };
}
function req(text: string): any {
  return { subject: 'mathematics', mode: 'tutor', hintsFirst: true, detail: 'concise', question: [{ kind: 'text', content: text, confidence: 1, bbox: { x: 0, y: 0, width: 1, height: 1 } }] };
}
const production = (v: StoreView) => ({ kind: 'production' as const, create: v.create });
function processes(n = 2) {
  const raw = createMemoryStore();
  const views = Array.from({ length: n }, () => storeView(raw));
  const engines = views.map((v) => createStudyEngine({ store: v, clock: fixedClock(T0), storeLayout: production(v) }));
  return { raw, views, engines };
}
const sessionKeys = async (raw: any) => (await storedLogicalKeys(raw, 'learning-memory')).filter((k) => k.startsWith('session.'));
const isSlot = (prefix: string) => (_ns: string, k: string) => k.startsWith(prefix);

describe('production layout: stored keys (I8-K1)', () => {
  test('without the option the engine keeps the plain layout', async () => {
    const raw = createMemoryStore();
    const eng = createStudyEngine({ store: raw, clock: fixedClock(T0) });
    await eng.memory.enable();
    await eng.memory.record('default', EV);
    assert.deepEqual(await raw.keys('learning-memory'), ['scope.default', 'settings']);
  });

  test('every key written by a typical workload meets the CC-2 caller rule', async () => {
    const { raw, engines: [eng] } = processes(1);
    await eng!.memory.enable();
    await eng!.memory.record('default', EV);
    await eng!.memory.record('nb-0123456789abcdef', EV);
    await eng!.memory.setGoals('default', [{ topicId: 'alg.linear', priority: 2 }]);
    const s = await eng!.startSession(req('Solve 2x + 3 = 11'), { scope: 'default', mode: 'tutor' });
    assert.equal(s.persisted, true);
    await eng!.addCardsFromNotes('default', [page(['Osmosis is the movement of water across a membrane'])]);
    const keys = await rawKeys(raw);
    assert.ok(keys.length >= 5, keys.join());
    for (const k of keys) {
      const key = k.slice(k.indexOf('/') + 1);
      assert.match(key, PROPOSED_KEY_PATTERN, k);
      assert.ok(!key.includes('.'), k);
    }
    assert.deepEqual((await storedLogicalKeys(raw, 'learning-memory')).filter((k) => !k.startsWith('session.')), ['scope.default', 'scope.nb-0123456789abcdef', 'settings']);
    assert.deepEqual(await storedLogicalKeys(raw, 'study'), ['deck.default']);
  });

  test('storedLogicalKeys reads both layouts the same way', async () => {
    const plain = createMemoryStore();
    const a = createStudyEngine({ store: plain, clock: fixedClock(T0) });
    await a.memory.enable();
    await a.memory.record('default', EV);
    const { raw, engines: [b] } = processes(1);
    await b!.memory.enable();
    await b!.memory.record('default', EV);
    assert.deepEqual(await storedLogicalKeys(plain, 'learning-memory'), await storedLogicalKeys(raw, 'learning-memory'));
  });
});

describe('production layout: same behaviour, across restarts', () => {
  test('memory is off by default and nothing is stored', async () => {
    const { raw, engines: [eng] } = processes(1);
    assert.equal(await eng!.memory.isEnabled(), false);
    assert.equal(await eng!.memory.record('default', EV), 'disabled');
    const r = await eng!.addCardsFromNotes('default', [page(['Osmosis is the movement of water across a membrane'])]);
    assert.equal(r.saved, false);
    assert.deepEqual(await rawKeys(raw), []);
  });

  test('memory off: an explicit save stores the deck and nothing else', async () => {
    const { raw, engines: [eng] } = processes(1);
    const r = await eng!.addCardsFromNotes('default', [page(['Osmosis is the movement of water across a membrane'])]);
    await eng!.saveDeck('default', r.deck);
    assert.deepEqual(await storedLogicalKeys(raw, 'study'), ['deck.default']);
    assert.deepEqual(await raw.keys('learning-memory'), []);
  });

  for (const layout of ['plain', 'production'] as const) {
    test(`memory off (${layout}): a refused explicit save takes its cards back out of the working deck`, async () => {
      const raw = createMemoryStore();
      const [va, vb] = [storeView(raw), storeView(raw)];
      const make = (v: StoreView) => createStudyEngine({ store: v, clock: fixedClock(T0), ...(layout === 'production' ? { storeLayout: production(v) } : {}) });
      const [eng, engB] = [make(va), make(vb)];
      await eng.addCardsFromNotes('default', [page(['Osmosis is the movement of water across a membrane'])]);
      await engB.addCardsFromNotes('default', [page(['Mitosis is the division of a nucleus into two'])], undefined, { save: true });
      await assert.rejects(eng.addCardsFromNotes('default', [page(['Meiosis is the division that makes gametes'])], undefined, { save: true }), (e: any) => e?.code === 'CONFLICT');
      assert.deepEqual((await eng.deck('default')).cards().map((c) => c.front).length, 1, 'the refused card is not left in the unsaved deck');
    });
  }

  // Found in this batch, in both layouts and in one process too: a re-created deck starts again at
  // revision 1, so a handle loaded before delete-all matched it and brought the deleted cards back.
  for (const layout of ['plain', 'production'] as const) {
    for (const count of [1, 2]) {
      test(`a deck handle loaded before delete-all cannot overwrite the re-created deck (${layout}, ${count} process${count === 1 ? '' : 'es'})`, async () => {
        const raw = createMemoryStore();
        const views = [storeView(raw), storeView(raw)];
        const make = (v: StoreView) => createStudyEngine({ store: v, clock: fixedClock(T0), ...(layout === 'production' ? { storeLayout: production(v) } : {}) });
        const eng = make(views[0]!);
        const other = count === 1 ? eng : make(views[1]!);
        await eng.memory.enable();
        assert.equal((await eng.addCardsFromNotes('default', [page(['Photosynthesis is the process by which plants make glucose ABAMARKER'])])).added, 1);
        const stale = await other.deck('default');
        assert.equal(stale.cards().length, 1);
        await eng.memory.deleteAll();
        await eng.memory.enable();
        assert.equal((await eng.addCardsFromNotes('default', [page(['Osmosis is the movement of water across a membrane'])])).added, 1);
        await assert.rejects(other.saveDeck('default', stale), (e: any) => e?.code === 'CONFLICT');
        assert.ok(!(await rawText(raw)).includes('ABAMARKER'));
        assert.deepEqual((await eng.deck('default')).cards().map((c) => c.front), ['Define: Osmosis']);
      });
    }
  }

  test('a restarted process sees the settings, events and deck', async () => {
    const { raw, engines: [eng] } = processes(1);
    await eng!.memory.enable();
    await eng!.memory.record('default', EV);
    await eng!.addCardsFromNotes('default', [page(['Osmosis is the movement of water across a membrane'])]);
    const v = storeView(raw);
    const restarted = createStudyEngine({ store: v, clock: fixedClock(T0), storeLayout: production(v) });
    assert.equal(await restarted.memory.isEnabled(), true);
    assert.equal((await restarted.memory.events('default')).length, 1);
    assert.equal((await restarted.deck('default')).cards().length, 1);
    assert.deepEqual(await restarted.decks(), ['default']);
  });

  test('a stale deck handle is still refused, and one from another process cannot resurrect a deck deleted by delete-all', async () => {
    const { raw, engines: [eng, engB] } = processes(2);
    await eng!.memory.enable();
    assert.equal((await eng!.addCardsFromNotes('default', [page(['Photosynthesis is the process by which plants make glucose LAYOUTMARKER'])])).added, 1);
    const h1 = await eng!.deck('default'); const h2 = await eng!.deck('default');
    await eng!.saveDeck('default', h1);
    await assert.rejects(eng!.saveDeck('default', h2), (e: any) => e?.code === 'CONFLICT');
    const stale = await engB!.deck('default');
    await eng!.memory.deleteAll();
    await engB!.saveDeck('default', stale).catch(() => {});
    assert.ok(!(await rawText(raw)).includes('LAYOUTMARKER'));
  });
});

describe('production layout across simulated processes (S6-G11, G11b preparation)', () => {
  test('S6-G11 replica: a tutoring session started in another process does not survive delete-all', async () => {
    const { raw, engines: [eng, engB] } = processes(2);
    await eng!.memory.enable();
    const p = engB!.startSession(req('Solve 2x + 3 = 11'), { scope: 'default', mode: 'tutor' });
    const d = eng!.memory.deleteAll();
    const [ps] = await Promise.allSettled([p, d]);
    assert.deepEqual(await sessionKeys(raw), []);
    if (ps.status === 'fulfilled') assert.ok(!(await rawText(raw)).includes(ps.value.session.id));
  });

  for (const when of ['before', 'after'] as const) {
    test(`S6-G11 replica, delete-all exactly ${when} the session record is created`, async () => {
      const { raw, views: [, vb], engines: [eng, engB] } = processes(2);
      await eng!.memory.enable();
      vb![when]('create', isSlot('session-p'), async () => { await eng!.memory.deleteAll(); });
      const r = await engB!.startSession(req('Solve 2x + 3 = 11'), { scope: 'default', mode: 'tutor' }).catch((e) => e);
      assert.deepEqual(await sessionKeys(raw), []);
      if (r?.session !== undefined) assert.ok(!(await rawText(raw)).includes(r.session.id));
      assert.equal(await eng!.memory.isEnabled(), false);
    });
  }

  test('S6-G11b replica: concurrent card additions from two processes are not lost', async () => {
    const { engines: [eng, engB] } = processes(2);
    await eng!.memory.enable();
    await Promise.allSettled([
      eng!.addCardsFromNotes('default', [page(['Osmosis is the movement of water across a membrane'])]),
      engB!.addCardsFromNotes('default', [page(['Mitosis is the division of a nucleus into two'])]),
    ]);
    assert.equal((await eng!.deck('default')).cards().length, 2);
  });

  test('S6-G11b replica, the other process saves between this one reading and writing the deck', async () => {
    const { views: [va], engines: [eng, engB] } = processes(2);
    await eng!.memory.enable();
    va!.before('create', isSlot('deck-p'), async () => {
      await engB!.addCardsFromNotes('default', [page(['Mitosis is the division of a nucleus into two'])]);
    });
    const r = await eng!.addCardsFromNotes('default', [page(['Osmosis is the movement of water across a membrane'])]);
    assert.equal(r.added, 1);
    assert.equal(r.saved, true);
    assert.equal((await engB!.deck('default')).cards().length, 2);
  });

  test('learning events recorded at the same time by two processes are all kept', async () => {
    const { engines: [eng, engB] } = processes(2);
    await eng!.memory.enable();
    const results = await Promise.all([
      eng!.memory.record('default', EV),
      engB!.memory.record('default', { ...EV, topicId: 'alg.quadratic' }),
    ]);
    assert.deepEqual(results, ['recorded', 'recorded']);
    assert.deepEqual((await eng!.memory.events('default')).map((e) => e.topicId).sort(), ['alg.linear', 'alg.quadratic']);
  });

  test('an event being recorded while another process deletes everything is not kept', async () => {
    const { raw, views: [, vb], engines: [eng, engB] } = processes(2);
    await eng!.memory.enable();
    await eng!.memory.record('default', EV);
    vb!.before('create', isSlot('scope-p'), async () => { await eng!.memory.deleteAll(); });
    const r = await engB!.memory.record('default', { ...EV, topicId: 'alg.quadratic' }).catch((e) => e);
    assert.notEqual(r, 'recorded');
    assert.deepEqual(await storedLogicalKeys(raw, 'learning-memory'), []);
    assert.deepEqual(await eng!.memory.events('default'), []);
  });
});

// The casStorage protocol's "memory disabled during a write in another process" case, on the
// production layout: a write must not land on a switch that changed after the section read it.
describe('production layout: memory turned off in another process during a write', () => {
  test('turned off after this process read the switch: refused before writing, nothing recorded', async () => {
    const { raw, views: [, vb], engines: [eng, engB] } = processes(2);
    await eng!.memory.enable();
    await eng!.memory.record('default', EV);
    let created = false;
    vb!.after('get', isSlot('settings_'), async () => { await eng!.memory.disable(); });
    vb!.before('create', isSlot('scope-p'), async () => { created = true; });
    assert.equal(await engB!.memory.record('default', { ...EV, topicId: 'alg.quadratic' }), 'disabled');
    assert.equal(created, false, 'no slot was created after the switch changed');
    assert.deepEqual((await eng!.memory.events('default')).map((e) => e.topicId), ['alg.linear']);
    assert.ok(!(await rawText(raw)).includes('alg.quadratic'));
  });

  test('turned off between this process writing and checking: the write is undone', async () => {
    const { raw, views: [, vb], engines: [eng, engB] } = processes(2);
    await eng!.memory.enable();
    await eng!.memory.record('default', EV);
    vb!.after('create', isSlot('scope-p'), async () => { await eng!.memory.disable(); });
    assert.equal(await engB!.memory.record('default', { ...EV, topicId: 'alg.quadratic' }), 'disabled');
    assert.deepEqual((await eng!.memory.events('default')).map((e) => e.topicId), ['alg.linear']);
    assert.ok(!(await rawText(raw)).includes('alg.quadratic'));
  });

  test('turned off while cards are being saved automatically: they stay in the unsaved deck', async () => {
    const { raw, views: [, vb], engines: [eng, engB] } = processes(2);
    await eng!.memory.enable();
    vb!.after('create', isSlot('deck-p'), async () => { await eng!.memory.disable(); });
    const r = await engB!.addCardsFromNotes('default', [page(['Osmosis is the movement of water across a membrane MEMOFFDECK'])]);
    assert.equal(r.saved, false);
    assert.equal(r.added, 1);
    assert.equal((await engB!.deck('default')).cards().length, 1);
    assert.deepEqual(await storedLogicalKeys(raw, 'study'), []);
    assert.ok(!(await rawText(raw)).includes('MEMOFFDECK'));
  });

  test('a scope deletion completes while another process records to that scope', async () => {
    const { raw, views: [, vb], engines: [eng, engB] } = processes(2);
    await eng!.memory.enable();
    await eng!.memory.record('default', EV);
    await eng!.startSession(req('Solve 2x + 3 = 11'), { scope: 'default', mode: 'tutor' });
    vb!.after('delete', isSlot('session-p'), async () => { await eng!.memory.record('default', { ...EV, topicId: 'alg.quadratic' }); });
    await engB!.memory.deleteScope('default');
    assert.deepEqual(await sessionKeys(raw), []);
    assert.deepEqual(await storedLogicalKeys(raw, 'learning-memory'), ['settings']);
    assert.ok(!(await rawText(raw)).includes('alg.quadratic'));
  });

  test('a deletion is never refused because the switch or the deleted record changed after the section read them', async () => {
    const raw = createMemoryStore();
    const [va, vb] = [storeView(raw), storeView(raw)];
    const [a, b] = [studyStoreFor(va, production(va)), studyStoreFor(vb, production(vb))];
    const text = (s: string) => new TextEncoder().encode(s);
    await a.put('learning-memory', 'settings', text('{"version":1,"enabled":true}'));
    await a.put('learning-memory', 'profile.default', text('P1'));
    await withStoreLock(b, async () => {
      await b.get('learning-memory', 'settings');
      await b.get('learning-memory', 'profile.default');
      await a.put('learning-memory', 'settings', text('{"version":1,"enabled":false}'));
      await a.put('learning-memory', 'profile.default', text('P2'));
      await b.delete('learning-memory', 'profile.default');
    });
    assert.deepEqual(await storedLogicalKeys(raw, 'learning-memory'), ['settings']);
  });
});

describe('production layout: delete-all', () => {
  test('memory.deleteAll removes every record, leaves foreign keys and turns memory off', async () => {
    const { raw, engines: [eng] } = processes(1);
    await raw.put('study', 'agent7-notes', new TextEncoder().encode('foreign'));
    await eng!.memory.enable();
    await eng!.memory.record('default', { ...EV });
    assert.equal((await eng!.addCardsFromNotes('default', [page(['Photosynthesis is the process by which plants make glucose DELMARKER'])])).added, 1);
    await eng!.startSession(req('Solve 2x + 3 = 11'), { scope: 'default', mode: 'tutor' });
    await eng!.memory.deleteAll();
    assert.equal(await eng!.memory.isEnabled(), false);
    assert.deepEqual(await storedLogicalKeys(raw, 'learning-memory'), []);
    assert.deepEqual(await raw.keys('learning-memory'), ['epoch_1']);
    assert.deepEqual(await raw.keys('study'), ['agent7-notes']);
    assert.ok(!(await rawText(raw)).includes('DELMARKER'));
  });

  test('disable with deleteRecords leaves memory off and no records', async () => {
    const { raw, engines: [eng] } = processes(1);
    await eng!.memory.enable();
    await eng!.memory.record('default', EV);
    await eng!.memory.disable({ deleteRecords: true });
    assert.equal(await eng!.memory.isEnabled(), false);
    assert.deepEqual(await storedLogicalKeys(raw, 'learning-memory'), ['settings']);
    assert.deepEqual(await eng!.memory.events('default'), []);
  });

  test('deleteAllLearningData with the layout removes everything and reports it', async () => {
    const { raw, views: [v], engines: [eng] } = processes(1);
    await eng!.memory.enable();
    await eng!.memory.record('default', EV);
    await eng!.addCardsFromNotes('default', [page(['Osmosis is the movement of water across a membrane'])]);
    const report = await deleteAllLearningData(v!, undefined, { storeLayout: production(v!) });
    assert.equal(report.remaining, 0);
    assert.ok(report.learningMemoryKeys >= 2 && report.studyKeys >= 1, JSON.stringify(report));
    assert.deepEqual(await storedLogicalKeys(raw, 'learning-memory'), []);
    assert.deepEqual(await storedLogicalKeys(raw, 'study'), []);
    assert.equal(await eng!.memory.isEnabled(), false);
  });

  test('deleteAllLearningData without the layout option still removes production-layout records', async () => {
    const { raw, engines: [eng] } = processes(1);
    await raw.put('study', 'agent7-notes', new TextEncoder().encode('foreign'));
    await eng!.memory.enable();
    await eng!.memory.record('default', EV);
    assert.equal((await eng!.addCardsFromNotes('default', [page(['Photosynthesis is the process by which plants make glucose PLAINDEL'])])).added, 1);
    const report = await deleteAllLearningData(raw);
    assert.equal(report.remaining, 0);
    assert.deepEqual(await raw.keys('learning-memory'), []);
    assert.deepEqual(await raw.keys('study'), ['agent7-notes']);
    assert.ok(!(await rawText(raw)).includes('PLAINDEL'));
  });
});

describe('production layout: course selection while another process changes memory', () => {
  const activeKeys = async (raw: any) => (await storedLogicalKeys(raw, 'study')).filter((k) => k.startsWith('course.active.'));
  function twoProcesses() {
    const raw = createMemoryStore();
    const [va, vb] = [storeView(raw), storeView(raw)];
    const ws = createCourseWorkspace({ store: va, clock: fixedClock(T0), storeLayout: production(va) });
    const engB = createStudyEngine({ store: vb, clock: fixedClock(T0), storeLayout: production(vb) });
    return { raw, va, vb, ws, engB };
  }
  const isActiveSlot = isSlot('course-pactive');

  test('memory turned off just before the selection is written: refused, then kept in this process only', async () => {
    const { raw, va, ws, engB } = twoProcesses();
    await engB.memory.enable();
    va.before('create', isActiveSlot, async () => { await engB.memory.disable(); });
    assert.equal((await ws.select('default', 'syn-math-secondary')).course.id, 'syn-math-secondary');
    assert.deepEqual(await activeKeys(raw), []);
    assert.equal((await ws.active('default'))?.course.id, 'syn-math-secondary');
  });

  test('memory turned off just after the selection is written: undone, then kept in this process only', async () => {
    const { raw, va, ws, engB } = twoProcesses();
    await engB.memory.enable();
    va.after('create', isActiveSlot, async () => { await engB.memory.disable(); });
    await ws.select('default', 'syn-math-secondary');
    assert.deepEqual(await activeKeys(raw), []);
    assert.equal((await ws.active('default'))?.course.id, 'syn-math-secondary');
  });

  test('delete-all in another process while the selection is written: nothing is stored', async () => {
    const { raw, va, vb, ws, engB } = twoProcesses();
    await engB.memory.enable();
    va.before('create', isActiveSlot, async () => { await deleteAllLearningData(vb, undefined, { storeLayout: production(vb) }); });
    await ws.select('default', 'syn-math-secondary');
    assert.deepEqual(await activeKeys(raw), []);
    assert.equal(await engB.memory.isEnabled(), false);
  });

  test('both processes select at once: one selection is stored, and both read the same one', async () => {
    const { raw, va, vb, ws } = twoProcesses();
    const wsB = createCourseWorkspace({ store: vb, clock: fixedClock(T0), storeLayout: production(vb) });
    await createStudyEngine({ store: va, clock: fixedClock(T0), storeLayout: production(va) }).memory.enable();
    va.before('create', isActiveSlot, async () => { await wsB.select('default', 'syn-physics-secondary'); });
    await ws.select('default', 'syn-math-secondary');
    assert.deepEqual(await activeKeys(raw), ['course.active.default']);
    const [a, b] = [await ws.active('default'), await wsB.active('default')];
    assert.equal(a?.course.id, b?.course.id);
    assert.equal(a?.course.id, 'syn-math-secondary', 'the later write wins');
  });
});

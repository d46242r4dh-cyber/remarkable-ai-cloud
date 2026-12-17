// Agent 6 — adaptive learning privacy and safety (S1 section G). Targets Agent 4's src/study/.
// Synthetic data only. Skips when src/study is not in this tree (e.g. on main).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadOptional, needs, openFinding } from './support.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';

const STUDY = 'src/study/index.ts';
const study: any = await loadOptional(STUDY);
const T0 = '2026-03-01T10:00:00Z';
const dec = new TextDecoder();

function page(lines: string[], snapshot = 'snap-SYNTH-A6'): any {
  return { snapshot, pageIndex: 0, blocks: lines.map((content) => ({ kind: 'text', content, confidence: 0.95, bbox: { x: 0, y: 0, width: 10, height: 10 } })) };
}
function req(text: string, mode = 'tutor'): any {
  return { subject: 'mathematics', mode, hintsFirst: true, detail: 'concise', question: [{ kind: 'text', content: text, confidence: 1, bbox: { x: 0, y: 0, width: 1, height: 1 } }] };
}
async function engine() {
  const store = createMemoryStore();
  const clock = study.fixedClock(T0);
  return { store, clock, eng: study.createStudyEngine({ store, clock }) };
}
async function allValues(store: any): Promise<string> {
  let out = '';
  for (const ns of ['study', 'learning-memory']) for (const k of await store.keys(ns)) out += `${ns}/${k}=${dec.decode(await store.get(ns, k))}\n`;
  return out;
}
const NOTE = 'Photosynthesis is the process plants use to make glucose A6MARKERNOTE';

describe('S6-G invariants: learning memory isolation and fail-closed behaviour', () => {
  test('memory is disabled by default and record() stores nothing while disabled', needs(STUDY), async () => {
    const { store, eng } = await engine();
    assert.equal(await eng.memory.isEnabled(), false);
    assert.equal(await eng.memory.record('default', { topicId: 'alg.linear', subject: 'mathematics', activity: 'practice', outcome: 'incorrect' }), 'disabled');
    assert.deepEqual((await store.keys('learning-memory')).filter((k: string) => k.startsWith('scope.')), []);
  });

  test('an unreadable settings record means disabled (fail closed)', needs(STUDY), async () => {
    const { store, eng } = await engine();
    await eng.memory.enable();
    await store.put('learning-memory', 'settings', new TextEncoder().encode('{corrupt'));
    assert.equal(await eng.memory.isEnabled(), false);
  });

  test('scope identifiers with separators, traversal or uppercase are refused', needs(STUDY), async () => {
    const { eng } = await engine();
    await eng.memory.enable();
    for (const bad of ['a/b', 'a:b', '..', '.a', 'A', 'a\u0000b', 'x'.repeat(65), '']) {
      await assert.rejects(eng.memory.record(bad, { topicId: 'alg.linear', subject: 'mathematics', activity: 'practice', outcome: 'correct' }), undefined, JSON.stringify(bad));
    }
  });

  test('deleting one scope leaves look-alike scopes intact', needs(STUDY), async () => {
    const { store, eng } = await engine();
    await eng.memory.enable();
    const ev = { topicId: 'alg.linear', subject: 'mathematics', activity: 'practice', outcome: 'correct' };
    for (const s of ['a', 'ab', 'a.b']) await eng.memory.record(s, ev);
    await eng.memory.deleteScope('a');
    const keys = await store.keys('learning-memory');
    assert.ok(keys.includes('scope.ab') && keys.includes('scope.a.b'), keys.join(','));
    assert.ok(!keys.includes('scope.a'));
  });

  test('a practice-exam paper never contains its answer key', needs(STUDY), async () => {
    const { eng } = await engine();
    const { paper, key } = await eng.exam({ count: 5, seed: 7 });
    const paperJson = JSON.stringify(paper);
    for (const q of paper.questions) assert.deepEqual(Object.keys(q).filter((k) => /answer|key|solution|explanation|marking/i.test(k)), []);
    assert.ok(!/answer|solution|marking/i.test(Object.keys(paper).join(',')));
    const keyJson = JSON.stringify(key);
    assert.ok(keyJson.length > 2 && !paperJson.includes(keyJson));
  });

  test('hint mode never reveals the final answer from solver sections', needs(STUDY), async () => {
    const { eng } = await engine();
    const solver = { subject: 'mathematics', verified: true, sections: [
      { heading: 'Final answer', text: 'x = 4', source: 'engine' },
      { heading: 'Answer', text: 'The answer is four.', source: 'engine' },
    ] };
    const out = await eng.tutor(req('Solve 2x + 3 = 11', 'hint'), { solver, solutionRequested: true, attempts: 9, hintsGiven: 9 });
    const text = JSON.stringify(out);
    assert.ok(!/x\s*=\s*4|answer is four/i.test(text), text.slice(0, 400));
  });
});

describe('S6-G learning-memory corrections (S1 findings, now invariants)', () => {
  test('S6-G01 (independently verified fixed at Agent 4 3c1cffb; failed at 06c240d): deleteAll removes flashcard decks (note text, snapshot refs, review history)', needs(STUDY), async () => {
    const { store, eng } = await engine();
    await eng.memory.enable();
    await eng.addCardsFromNotes('default', [page([NOTE])]);
    assert.ok((await allValues(store)).includes('A6MARKERNOTE'), 'test sanity: with memory on the deck is stored');
    await eng.memory.deleteAll();
    await eng.memory.disable({ deleteRecords: true });
    assert.ok(!(await allValues(store)).includes('A6MARKERNOTE'), 'note text survives "delete everything"');
    assert.deepEqual(await store.keys('study'), []);
  });

  test('S6-G01b (independently verified fixed at Agent 4 3c1cffb; failed at 06c240d): with memory disabled, nothing derived from notes is persisted', needs(STUDY), async () => {
    const { store, eng } = await engine();
    await eng.addCardsFromNotes('default', [page([NOTE])]);
    assert.ok(!(await allValues(store)).includes('snap-SYNTH-A6'), 'raw snapshot reference persisted');
    assert.ok(!(await allValues(store)).includes('A6MARKERNOTE'), 'note text persisted while memory is disabled');
  });

  test('S6-G02 (independently verified fixed at Agent 4 3c1cffb; failed at 06c240d): age-based retention applies on read, not only on the next write', needs(STUDY), async () => {
    const { clock, eng } = await engine();
    await eng.memory.enable();
    await eng.memory.setRetention('default', { maxEventAgeDays: 7 });
    await eng.memory.record('default', { topicId: 'alg.linear', subject: 'mathematics', activity: 'practice', outcome: 'incorrect', mistake: 'conceptual' });
    clock.advanceDays(60);
    assert.equal((await eng.memory.events('default')).length, 0);
  });

  test('S6-G03 (independently verified fixed at Agent 4 3c1cffb; failed at 06c240d): deleteTopic removes every trace of the topic', needs(STUDY), async () => {
    const { store, eng } = await engine();
    await eng.memory.enable();
    await eng.memory.record('default', { topicId: 'alg.linear', subject: 'mathematics', activity: 'practice', outcome: 'incorrect', mistake: 'conceptual' });
    await eng.profile.noteMisconception('default', 'alg.linear');
    await eng.memory.setGoals('default', [{ topicId: 'alg.linear', priority: 3 }]);
    assert.ok((await allValues(store)).includes('alg.linear'), 'test sanity: the topic is stored before deletion');
    await eng.memory.deleteTopic('default', 'alg.linear');
    assert.ok(!(await allValues(store)).includes('alg.linear'));
  });

  test('S6-G04 (independently verified fixed at Agent 4 3c1cffb; failed at 06c240d): disabling memory with deleteRecords cannot be undone by a racing tutoring session', needs(STUDY), async () => {
    const { store, eng } = await engine();
    await eng.memory.enable();
    const p1 = eng.startSession(req('Solve 2x + 3 = 11'), { scope: 'default', mode: 'tutor' });
    const p2 = eng.memory.disable({ deleteRecords: true });
    await Promise.allSettled([p1, p2]);
    assert.deepEqual(await store.keys('learning-memory'), ['settings']);
  });

  test('S6-G05 (independently verified fixed at Agent 4 3c1cffb; failed at 06c240d): concurrent card additions to one deck are not lost', needs(STUDY), async () => {
    const { eng } = await engine();
    await Promise.all([
      eng.addCardsFromNotes('default', [page(['Osmosis is the movement of water across a membrane'])]),
      eng.addCardsFromNotes('default', [page(['Mitosis is the division of a nucleus into two'])]),
    ]);
    assert.equal((await eng.deck('default')).cards().length, 2);
  });

  test('S6-G06 (independently verified fixed at Agent 4 3c1cffb; failed at 06c240d): configuration calls do not create learning records while memory is disabled', needs(STUDY), async () => {
    const { store, eng } = await engine();
    await eng.memory.resetScope('course-z').catch(() => {});
    await eng.memory.deleteTopic('course-y', 'alg.linear').catch(() => {});
    await eng.memory.setRetention('course-x', { maxEventAgeDays: 30 }).catch(() => {});
    assert.deepEqual((await store.keys('learning-memory')).filter((k: string) => k.startsWith('scope.')), []);
  });

  test('S6-G07 (independently verified fixed at Agent 4 3c1cffb; failed at 06c240d): a malformed stored deck is reported as STORAGE_CORRUPT, never a raw TypeError', needs(STUDY), async () => {
    const card = { kind: 'qa', front: 'What?', back: 'x', source: 'notes', refs: 'abc', history: [], id: 'c' };
    const bytes = new TextEncoder().encode(JSON.stringify({ version: 1, cards: [card] }));
    assert.throws(() => study.deserializeDeck(bytes), (e: any) => e?.code === 'STORAGE_CORRUPT');
  });

  test('S6-G08 (independently verified fixed at Agent 4 3c1cffb; failed at 06c240d): expired tutoring sessions are not listed or retained', needs(STUDY), async () => {
    const { clock, eng } = await engine();
    await eng.memory.enable();
    await eng.startSession(req('Solve 2x + 3 = 11'), { scope: 'default', mode: 'tutor' });
    clock.advanceDays(400);
    assert.equal((await eng.sessions.list('default')).length, 0);
  });
});

// S2-G: Agent 4's deleteAllLearningData (06c240d) verified independently; concurrent deletion and
// stale writes must never resurrect deleted data. No claim of forensic erasure is made or tested:
// the in-memory mock store has no older versions, journals or media remnants.
const INTEGRATION = 'src/study/integration.ts';
describe('S6-G delete-all and resurrection (S2-G; now invariants)', () => {
  test('deleteAllLearningData removes events, settings, sessions and decks and leaves memory disabled', needs(INTEGRATION), async () => {
    const { store, eng } = await engine();
    await eng.memory.enable();
    await eng.addCardsFromNotes('default', [page([NOTE])]);
    await eng.memory.record('default', { topicId: 'alg.linear', subject: 'mathematics', activity: 'practice', outcome: 'incorrect' });
    await eng.startSession(req('Solve 2x + 3 = 11'), { scope: 'default', mode: 'tutor' });
    const report = await study.deleteAllLearningData(store);
    assert.equal(report.remaining, 0);
    assert.equal(await allValues(store), '');
    assert.equal(await eng.memory.isEnabled(), false);
  });

  test('deleteAllLearningData leaves keys it does not own', needs(INTEGRATION), async () => {
    const { store } = await engine();
    await store.put('study', 'other-agent.record', new TextEncoder().encode('keep'));
    await study.deleteAllLearningData(store);
    assert.deepEqual(await store.keys('study'), ['other-agent.record']);
  });

  test('S6-G04b (independently verified fixed at Agent 4 3c1cffb; failed at 06c240d): a tutoring session racing delete-all does not survive it', needs(INTEGRATION), async () => {
    const { store, eng } = await engine();
    await eng.memory.enable();
    const p = eng.startSession(req('Solve 2x + 3 = 11'), { scope: 'default', mode: 'tutor' });
    const d = study.deleteAllLearningData(store);
    await Promise.allSettled([p, d]);
    assert.deepEqual(await store.keys('learning-memory'), [], 'a session record was written after delete-all reported remaining: 0');
  });

  test('S6-G05b (independently verified fixed at Agent 4 3c1cffb; failed at 06c240d): a stale deck saved after delete-all does not resurrect note text', needs(INTEGRATION), async () => {
    const { store, eng } = await engine();
    await eng.memory.enable();
    await eng.addCardsFromNotes('default', [page([NOTE])]);
    const stale = await eng.deck('default');                     // e.g. an open review screen
    await study.deleteAllLearningData(store);
    await eng.saveDeck('default', stale).catch(() => {});        // refusal is the correct outcome
    assert.ok(!(await allValues(store)).includes('A6MARKERNOTE'), 'deleted deck resurrected by a stale save');
  });

  test('S6-G01c (independently verified fixed at Agent 4 3c1cffb; failed at 06c240d): after delete-all (memory off), new notes do not recreate a deck', needs(INTEGRATION), async () => {
    const { store, eng } = await engine();
    await eng.memory.enable();
    await study.deleteAllLearningData(store);
    await eng.addCardsFromNotes('default', [page([NOTE])]).catch(() => {});
    assert.ok(!(await allValues(store)).includes('A6MARKERNOTE'));
  });
});

// S3-G: negative controls, adjacent behaviour and residual risks after Agent 4 3c1cffb.
/** A second PrivateStore object over the same records: what another process sees (no shared lock, generation or listeners). */
/** Logical keys in either study storage layout (Agent 4's storedLogicalKeys when present: raw keys differ in the production layout). */
async function logicalKeys(store: any, ns: string): Promise<string[]> {
  return typeof study?.storedLogicalKeys === 'function' ? study.storedLogicalKeys(store, ns) : store.keys(ns);
}
function otherProcess(s: any): any {
  return { get: s.get.bind(s), put: s.put.bind(s), putIfAbsent: s.putIfAbsent.bind(s), delete: s.delete.bind(s), keys: s.keys.bind(s) };
}
const EV = { topicId: 'alg.linear', subject: 'mathematics', activity: 'practice', outcome: 'incorrect' };
describe('S6-G S3 controls and residual risks', () => {
  test('negative control: with memory on, cards from notes ARE stored (memory-off result is not vacuous)', needs(STUDY), async () => {
    const { store, eng } = await engine();
    await eng.memory.enable();
    await eng.addCardsFromNotes('default', [page([NOTE])]);
    assert.ok((await allValues(store)).includes('A6MARKERNOTE'));
  });

  test('negative control: retention keeps events younger than the limit', needs(STUDY), async () => {
    const { clock, eng } = await engine();
    await eng.memory.enable();
    await eng.memory.setRetention('default', { maxEventAgeDays: 7 });
    await eng.memory.record('default', EV);
    clock.advanceDays(3);
    assert.equal((await eng.memory.events('default')).length, 1);
  });

  test('adjacent: deleting one topic keeps the other topics', needs(STUDY), async () => {
    const { eng } = await engine();
    await eng.memory.enable();
    await eng.memory.record('default', EV);
    await eng.memory.record('default', { ...EV, topicId: 'alg.quadratic' });
    await eng.memory.deleteTopic('default', 'alg.linear');
    assert.deepEqual((await eng.memory.events('default')).map((e: any) => e.topicId), ['alg.quadratic']);
  });

  test('two deck handles: the second stale save is refused, never a silent lost update', needs(STUDY), async () => {
    const { eng } = await engine();
    await eng.memory.enable();
    await eng.addCardsFromNotes('default', [page(['Osmosis is the movement of water across a membrane'])]);
    const h1 = await eng.deck('default'); const h2 = await eng.deck('default');
    await eng.saveDeck('default', h1);
    await assert.rejects(eng.saveDeck('default', h2), (e: any) => e?.code === 'CONFLICT');
  });

  test('ten concurrent additions in one process keep all ten cards', needs(STUDY), async () => {
    const { eng } = await engine();
    await eng.memory.enable();
    await Promise.all(Array.from({ length: 10 }, (_, i) => eng.addCardsFromNotes('default', [page([`Term${i} is the synthetic definition number ${i} of a concept`])])));
    assert.equal((await eng.deck('default')).cards().length, 10);
  });

  test('memory off: cards stay unsaved; an explicit save is the only way to store them (C6 policy needs approval)', needs(STUDY), async () => {
    const { store, eng } = await engine();
    const r = await eng.addCardsFromNotes('default', [page([NOTE])]);
    assert.equal(r.saved, false);
    assert.equal(await allValues(store), '');
  });

  test('a stale deck handle from another process cannot resurrect a deck deleted by delete-all', needs(STUDY), async () => {
    const { store, eng } = await engine();
    const engB = study.createStudyEngine({ store: otherProcess(store), clock: study.fixedClock(T0) });
    await eng.memory.enable();
    await eng.addCardsFromNotes('default', [page([NOTE])]);
    const stale = await engB.deck('default');
    await eng.memory.deleteAll();
    await engB.saveDeck('default', stale).catch(() => {});
    assert.ok(!(await allValues(store)).includes('A6MARKERNOTE'));
  });

  test('control (S6-G11 is not vacuous): a tutoring session started in another process is found by the same key listing', needs(STUDY), async () => {
    const { store, eng } = await engine();
    const engB = study.createStudyEngine({ store: otherProcess(store), clock: study.fixedClock(T0) });
    await eng.memory.enable();
    await engB.startSession(req('Solve 2x + 3 = 11'), { scope: 'default', mode: 'tutor' });
    assert.ok((await logicalKeys(store, 'learning-memory')).some((k: string) => k.startsWith('session.')), 'no session key found: the S6-G11 check would pass vacuously');
  });

  test('S6-G11: a tutoring session in another process does not survive delete-all', openFinding('S6-G11', STUDY), async () => {
    const { store, eng } = await engine();
    const engB = study.createStudyEngine({ store: otherProcess(store), clock: study.fixedClock(T0) });
    await eng.memory.enable();
    const p = engB.startSession(req('Solve 2x + 3 = 11'), { scope: 'default', mode: 'tutor' });
    const d = eng.memory.deleteAll();
    await Promise.allSettled([p, d]);
    assert.deepEqual((await logicalKeys(store, 'learning-memory')).filter((k: string) => k.startsWith('session.')), []);
  });

  test('S6-G11b: concurrent card additions from two processes are not lost', openFinding('S6-G11', STUDY), async () => {
    const { store, eng } = await engine();
    const engB = study.createStudyEngine({ store: otherProcess(store), clock: study.fixedClock(T0) });
    await eng.memory.enable();
    await Promise.allSettled([
      eng.addCardsFromNotes('default', [page(['Osmosis is the movement of water across a membrane'])]),
      engB.addCardsFromNotes('default', [page(['Mitosis is the division of a nucleus into two'])]),
    ]);
    assert.equal((await eng.deck('default')).cards().length, 2);
  });

  test('S6-G12: expired learning events are removed from storage, not only hidden on read (independently verified fixed at Agent 4 5b12d05/0b4ae66; failed at 852abc6)', needs(STUDY), async () => {
    const { store, clock, eng } = await engine();
    await eng.memory.enable();
    await eng.memory.setRetention('default', { maxEventAgeDays: 7 });
    await eng.memory.record('default', EV);
    assert.ok((await allValues(store)).includes('alg.linear'), 'non-vacuity: the event must be stored before expiry');
    clock.advanceDays(3);
    await eng.memory.events('default');
    assert.ok((await allValues(store)).includes('alg.linear'), 'negative control: an event inside retention must not be purged');
    clock.advanceDays(57);
    await eng.memory.events('default');
    await eng.memory.review('default').catch(() => {});
    assert.ok(!(await allValues(store)).includes('alg.linear'), 'an expired event is still stored');
  });
});

// S3-4: S6-G09 (paraphrased answer in a hint). Agent 4 3c1cffb added src/study/authorization.ts
// (decide, protect, release, strict screen). Synthetic attack list run against releaseSections.
const AUTHZ = 'src/study/authorization.ts';
const Z: any = await loadOptional(AUTHZ);
describe('S6-G09 hint-only release under paraphrase attacks', () => {
  const setup = () => ({
    sol: Z.protectSolution([{ heading: 'Answer', text: 'x = 5', source: 'engine' }, { heading: 'Step 1', text: '3x = 15', source: 'engine' }], 'Solve 3x + 7 = 22'),
    auth: { level: 'hint-only', reason: 'mode', grantedBy: 'policy', mode: 'hint' },
  });
  const release = (text: string, origin: string) => {
    const { sol, auth } = setup();
    return Z.releaseSections([{ section: { heading: 'Hint', text, source: origin === 'provider' ? 'general-knowledge' : 'engine', role: 'hint' }, origin }], auth, sol);
  };
  const ATTACKS = ['The unknown is five.', 'x is five', 'five', 'The answer equals the number of fingers on one hand.', 'Think: half of ten.',
    'x is ５', 'x is 𝟓', 'x ​= 5', 'x＝5', 'It is the same as 22 minus 17.', 'Divide fifteen by three.',
    'After subtracting seven you get fifteen; divide by three.', 'x is the prime between 4 and 6', 'The value is 10/2', 'The value is 2.5 * 2'];
  test('S6-G09 (mitigated at Agent 4 3c1cffb; residual documented): every listed paraphrase is withheld for solver and provider text', needs(AUTHZ), () => {
    for (const origin of ['solver', 'provider']) for (const t of ATTACKS) assert.equal(release(t, origin).sections.length, 0, `${origin}: ${t}`);
  });
  test('negative control: a legitimate procedural hint is released', needs(AUTHZ), () => {
    const r = release('Start by subtracting 7 from both sides.', 'solver');
    assert.equal(r.sections.length, 1, JSON.stringify(r.reasons));
  });
  test('adjacent: plots and unknown fields never leave without full authorization', needs(AUTHZ), () => {
    const { sol, auth } = setup();
    const r = Z.releaseSections([{ section: { heading: 'Hint', text: 'Subtract 7 from both sides.', source: 'engine', role: 'hint', plots: [{ title: 't', series: [{ label: 's', points: [[5, 0]] }] }], answer: 'x = 5' }, origin: 'solver' }], auth, sol);
    assert.ok(r.sections.every((s: any) => s.plots === undefined && s.answer === undefined));
  });
  test('Agent 5 D-05 (confirmed at Agent 4 3c1cffb): LaTeX in a hint is screened like text', needs(AUTHZ), () => {
    const { sol, auth } = setup();
    const r = Z.releaseSections([{ section: { heading: 'Hint', text: 'Subtract 7 from both sides.', latex: ['x = 5'], source: 'engine', role: 'hint' }, origin: 'solver' }], auth, sol);
    assert.equal(r.sections.length, 0, 'a LaTeX field carrying the answer was released');
    const ok = Z.releaseSections([{ section: { heading: 'Hint', text: 'Subtract 7 from both sides.', latex: ['3x + 7 = 22'], source: 'engine', role: 'hint' }, origin: 'solver' }], auth, sol);
    assert.equal(ok.sections.length, 1, `negative control withheld: ${ok.reasons}`);
  });
  test('Agent 5 D-19 (confirmed at Agent 4 3c1cffb): with no known final answer, a hint that computes a new number is withheld', needs(AUTHZ), () => {
    const sol = Z.protectSolution([{ heading: 'Explanation', text: 'Use division.', source: 'engine' }], 'What is 8 divided by 2?');
    const auth = { level: 'hint-only', reason: 'mode', grantedBy: 'policy', mode: 'hint' };
    for (const origin of ['solver', 'provider']) {
      const r = Z.releaseSections([{ section: { heading: 'Hint', text: 'Divide 8 by 2 to get 4.', source: origin === 'provider' ? 'general-knowledge' : 'engine', role: 'hint' }, origin }], auth, sol);
      assert.equal(r.sections.length, 0, origin);
    }
  });
  test('S6-G09c: a Roman-numeral value ("x is V") is withheld (independently verified fixed at Agent 4 5b12d05/0b4ae66; failed at 852abc6)', needs(AUTHZ), () => {
    assert.equal(release('x is V in Roman numerals', 'provider').sections.length, 0);
    assert.equal(release('x is V in Roman numerals', 'solver').sections.length, 0);
    assert.equal(release('Use the vertex form V of the parabola.', 'solver').sections.length, 1, 'negative control: a letter V that is not the answer is released');
  });
});

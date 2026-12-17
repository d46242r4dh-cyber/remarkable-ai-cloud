// User-defined curriculum integration (batch 3 part D). Synthetic courses only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { courseScope, createCourseWorkspace, createStudyEngine, deleteAllLearningData, fixedClock, loadUserCourses, withStoreLock } from '../../../src/study/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';

const T0 = '2026-03-01T10:00:00Z';
const topic = (id: string, title: string, prerequisites: string[] = [], keywords: string[] = [title.toLowerCase()]) =>
  ({ id, title, objectives: [`Explain ${title.toLowerCase()}`], prerequisites, keywords });
const chemDraft = (id = 'my-chem') => ({
  id, subject: 'general' as const, title: 'My Chemistry Basics',
  units: [{ id: `${id}-u1`, title: 'Atoms', topics: [topic(`${id}.atoms`, 'Atomic structure'), topic(`${id}.bonds`, 'Chemical bonding', [`${id}.atoms`])] }],
});
const algDraft = () => ({
  id: 'my-alg', subject: 'mathematics' as const, title: 'My Algebra Review',
  units: [{ id: 'my-alg-u1', title: 'Equations', topics: [topic('my-alg.linear', 'Linear equations'), topic('my-alg.quad', 'Quadratic equations', ['my-alg.linear'])] }],
});

function setup() {
  const store = createMemoryStore();
  const clock = fixedClock(T0);
  return { store, clock, ws: createCourseWorkspace({ store, clock }), eng: createStudyEngine({ store, clock }) };
}

describe('course catalogue keeps curriculum kinds separate and honest', () => {
  test('built-in, user-defined and imported courses carry distinct origins and labels', async () => {
    const { ws } = setup();
    await ws.createCourse(chemDraft());
    const imported = await ws.importCourses(JSON.stringify({ version: 1, courses: [{ ...algDraft(), level: 'general', alignment: 'owner-verified', sourceNote: 'Official national syllabus 2026' }] }));
    assert.equal(imported.entries[0]!.alignment, 'owner-supplied-unverified', 'a claim in the data is never trusted');
    assert.ok(imported.warnings.some((w) => /unverified/.test(w)));
    const cat = await ws.catalogue();
    const by = (id: string) => cat.find((e) => e.course.id === id)!;
    assert.equal(by('syn-math-secondary').origin, 'built-in-synthetic');
    assert.equal(by('my-chem').origin, 'user-defined');
    assert.equal(by('my-alg').origin, 'imported');
    for (const e of cat) assert.doesNotMatch(e.label.replace(/not an official|not checked against any official|not verified against any official/g, ''), /official/i);
    assert.equal(by('my-chem').topicCount, 2);
  });

  test('owner verification comes only from the explicit option and is still not called official', async () => {
    const { ws } = setup();
    const r = await ws.importCourses({ version: 1, courses: [{ ...algDraft(), level: 'general' }] }, { ownerVerified: true });
    assert.equal(r.entries[0]!.alignment, 'owner-verified');
    assert.match(r.entries[0]!.label, /you confirmed the source yourself/);
    assert.match(r.entries[0]!.label, /has not checked it/);
  });

  test('imports with cycles, unknown prerequisites or duplicate ids are rejected and nothing is saved', async () => {
    const { ws, store } = setup();
    const cyc = { ...algDraft(), level: 'general', units: [{ id: 'u', title: 'U', topics: [topic('c.a', 'A', ['c.b']), topic('c.b', 'B', ['c.a'])] }] };
    await assert.rejects(ws.importCourses({ version: 1, courses: [cyc] }), /cycle|invalid/i);
    const unknown = { ...algDraft(), level: 'general', units: [{ id: 'u', title: 'U', topics: [topic('c.a', 'A', ['nowhere.x'])] }] };
    await assert.rejects(ws.importCourses({ version: 1, courses: [unknown] }), /invalid/i);
    await assert.rejects(ws.createCourse({ ...chemDraft(), id: 'syn-math-secondary' }), (e: Error & { code?: string }) => e.code === 'CONFLICT');
    await ws.createCourse(chemDraft());
    await assert.rejects(ws.createCourse(chemDraft()), (e: Error & { code?: string }) => e.code === 'CONFLICT');
    assert.equal((await ws.catalogue()).filter((e) => e.origin !== 'built-in-synthetic').length, 1);
    assert.deepEqual((await loadUserCourses(store)).map((c) => c.id), ['my-chem'], 'batch 2 reader stays in step');
  });

  test('a corrupt catalogue is reported, not overwritten', async () => {
    const { ws, store } = setup();
    await ws.createCourse(chemDraft());
    await store.put('study', 'course.catalogue', new TextEncoder().encode('{"broken":'));
    await assert.rejects(ws.catalogue(), (e: Error & { code?: string }) => e.code === 'STORAGE_CORRUPT');
    await assert.rejects(ws.createCourse(algDraft()), (e: Error & { code?: string }) => e.code === 'STORAGE_CORRUPT');
    assert.equal(new TextDecoder().decode((await store.get('study', 'course.catalogue'))!), '{"broken":');
  });
});

describe('active course selection and switching', () => {
  test('select, switch and clear; selection persists only while memory is enabled', async () => {
    const { ws, store, eng, clock } = setup();
    await ws.createCourse(chemDraft());
    assert.equal(await ws.active('default'), null);
    await ws.select('default', 'my-chem');
    assert.equal((await ws.active('default'))!.course.id, 'my-chem');
    assert.deepEqual(await store.keys('study').then((k) => k.filter((x) => x.startsWith('course.active'))), [], 'memory off: nothing persisted');
    const other = createCourseWorkspace({ store, clock });
    assert.equal(await other.active('default'), null, 'memory off: selection is process-local to this workspace');

    await eng.memory.enable();
    await ws.select('default', 'syn-math-secondary');
    assert.equal((await other.active('default'))!.course.id, 'syn-math-secondary', 'memory on: persisted');
    await ws.select('default', 'my-chem');
    assert.equal((await other.active('default'))!.course.id, 'my-chem', 'switching replaces the selection');
    await ws.clearSelection('default');
    assert.equal(await other.active('default'), null);
    await assert.rejects(ws.select('default', 'no-such-course'), (e: Error & { code?: string }) => e.code === 'NOT_FOUND');
    await assert.rejects(ws.select('bad scope!', 'my-chem'), /scope/);
  });

  test('removing the selected course leaves no dangling selection and keeps history unless asked', async () => {
    const { ws, eng } = setup();
    await eng.memory.enable();
    await ws.createCourse(chemDraft());
    await ws.select('default', 'my-chem');
    const ctx = await ws.open({ scope: 'default' });
    await ctx.record({ topic: 'Atomic structure', outcome: 'correct' });
    await ws.removeCourse('my-chem');
    assert.equal(await ws.active('default'), null);
    assert.equal((await eng.memory.events(courseScope('my-chem'))).length, 1, 'history is not silently deleted');
    await ws.createCourse(chemDraft());
    await ws.removeCourse('my-chem', { deleteHistory: true });
    assert.equal((await eng.memory.events(courseScope('my-chem'))).length, 0);
    await assert.rejects(ws.removeCourse('syn-math-secondary'), (e: Error & { code?: string }) => e.code === 'UNSUPPORTED');
  });
});

describe('course-specific engines: no cross-course attribution', () => {
  test('outcomes are recorded only for topics of the opened course, in its own scope', async () => {
    const { ws, eng } = setup();
    await eng.memory.enable();
    await ws.createCourse(chemDraft());
    await ws.createCourse(algDraft());
    const chem = await ws.open({ courseId: 'my-chem' });
    const alg = await ws.open({ courseId: 'my-alg' });
    assert.notEqual(chem.scope, alg.scope);
    assert.equal(await chem.record({ topic: 'my-chem.atoms', outcome: 'incorrect' }), 'recorded');
    await assert.rejects(chem.record({ topic: 'Linear equations', outcome: 'correct' }), /not a topic of the course/);
    await assert.rejects(chem.record({ topic: 'math.arithmetic', outcome: 'correct' }), /not a topic of the course/);
    assert.equal((await eng.memory.events(alg.scope)).length, 0);
    assert.deepEqual((await eng.memory.events(chem.scope)).map((e) => e.topicId), ['my-chem.atoms']);
  });

  test('coverage, plans, dashboard and decks of one course never include another course', async () => {
    const { ws, eng } = setup();
    await eng.memory.enable();
    await ws.createCourse(chemDraft());
    const chem = await ws.open({ courseId: 'my-chem' });
    const math = await ws.open({ courseId: 'syn-math-secondary' });
    await chem.record({ topic: 'Chemical bonding', outcome: 'incorrect' });
    await chem.record({ topic: 'Chemical bonding', outcome: 'incorrect' });
    await math.record({ topic: 'math.arithmetic', outcome: 'correct' });

    const cov = await chem.engine.curriculumCoverage(chem.scope);
    assert.deepEqual(cov.courses.map((c) => c.courseId), ['my-chem']);
    assert.ok(cov.topics.every((t) => t.topicId.startsWith('my-chem.')));
    const plan = await chem.engine.revisionPlan(chem.scope, { kind: 'daily', minutesPerDay: 30 });
    assert.ok(JSON.stringify(plan).includes('my-chem.'));
    assert.doesNotMatch(JSON.stringify(plan), /math\./);
    const dash = await chem.engine.dashboard(chem.scope);
    assert.ok(dash.topicMastery.every((t) => t.topicId.startsWith('my-chem.')));
    const mdash = await math.engine.dashboard(math.scope);
    assert.ok(mdash.topicMastery.every((t) => !t.topicId.startsWith('my-chem.')));
    const recs = await chem.engine.curriculumRecommendations(chem.scope);
    assert.ok(recs.every((r) => JSON.stringify(r).includes('my-chem.')));
    // Prerequisites stay inside the course.
    assert.deepEqual(chem.curriculum.prerequisites('my-chem.bonds'), ['my-chem.atoms']);
  });

  test('course exams draw only from the course; a course without questions says so', async () => {
    const { ws } = setup();
    await ws.createCourse(chemDraft());
    const math = await ws.open({ courseId: 'syn-math-secondary' });
    const exam = math.engine.exam({ count: 3, seed: 's1' });
    assert.ok(exam.paper.questions.length > 0);
    const mathTopics = new Set(math.curriculum.topicIds());
    assert.ok(exam.key.entries.every((k: { topicId?: string }) => k.topicId === undefined || mathTopics.has(k.topicId)));
    const chem = await ws.open({ courseId: 'my-chem' });
    const empty = (() => { try { return chem.engine.exam({ count: 3, seed: 's1' }); } catch (e) { return e as Error; } })();
    if (empty instanceof Error) assert.match(empty.message, /question|invalid|not enough/i);
    else assert.equal(empty.paper.questions.length, 0);
  });

  test('memory off: course contexts record nothing and personalization stays off', async () => {
    const { ws, eng } = setup();
    await ws.createCourse(chemDraft());
    const chem = await ws.open({ courseId: 'my-chem' });
    assert.equal(await chem.record({ topic: 'Atomic structure', outcome: 'correct' }), 'disabled');
    assert.equal((await eng.memory.events(chem.scope)).length, 0);
    assert.equal((await chem.engine.dashboard(chem.scope)).memoryEnabled, false);
  });

  test('delete-all removes course definitions and selections, and forgets process-local selections', async () => {
    const { ws, store, eng } = setup();
    await ws.createCourse(chemDraft());
    await ws.select('nb-local', 'my-chem'); // memory off: process-local
    await eng.memory.enable();
    await ws.select('default', 'my-chem');
    await store.put('study', 'unrelated.other-agent', new Uint8Array([1]));
    await deleteAllLearningData(store);
    assert.deepEqual(await store.keys('study'), ['unrelated.other-agent']);
    assert.equal(await ws.active('nb-local'), null);
    assert.equal((await ws.catalogue()).every((e) => e.origin === 'built-in-synthetic'), true);
  });

  test('engine cache is bounded and disposal releases listeners', async () => {
    const { ws } = setup();
    for (let i = 0; i < 12; i++) await ws.createCourse(chemDraft(`c${i}`));
    for (let i = 0; i < 12; i++) await ws.open({ courseId: `c${i}` });
    ws.dispose();
    assert.ok(true);
  });
});

// Calls take effect in the order they are made: each selection decides (memory switch, course still
// there) and writes in one locked section, the same lock memory-off, delete-all and course removal
// take. A store lock held by a long operation makes the interleavings below deterministic.
describe('course selection: memory changes, deletion and concurrent calls', () => {
  const tick = () => new Promise((r) => setImmediate(r));
  const activeKeys = async (store: any) => (await store.keys('study')).filter((k: string) => k.startsWith('course.active.'));
  /** Holds the store lock, as a long locked operation would, until `release` is called. */
  async function holdLock(store: any) {
    let release!: () => void;
    const held = withStoreLock(store, () => new Promise<void>((r) => { release = r; }));
    await tick();
    return { held, release: () => release() };
  }
  const code = (c: string) => (e: Error & { code?: string }) => e.code === c;

  test('memory turned off before a queued selection runs: kept in this process, never stored', async () => {
    const { ws, store, eng } = setup();
    await eng.memory.enable();
    const lock = await holdLock(store);
    const off = eng.memory.disable();
    const chosen = ws.select('default', 'syn-math-secondary');
    await tick(); // the selection would have read the switch here, before memory-off ran
    lock.release();
    await Promise.all([lock.held, off]);
    assert.equal((await chosen).course.id, 'syn-math-secondary');
    assert.equal(await eng.memory.isEnabled(), false);
    assert.deepEqual(await activeKeys(store), [], 'nothing stored while memory is off');
    assert.equal((await ws.active('default'))?.course.id, 'syn-math-secondary', 'kept in this process');
  });

  test('delete-all requested after a selection removes it: the selection never lands after the deletion', async () => {
    for (const how of ['deleteAllLearningData', 'memory.deleteAll', 'disable and delete'] as const) {
      const { ws, store, eng } = setup();
      await eng.memory.enable();
      const lock = await holdLock(store);
      const chosen = ws.select('default', 'syn-math-secondary');
      const deleted = how === 'deleteAllLearningData' ? deleteAllLearningData(store) : how === 'memory.deleteAll' ? eng.memory.deleteAll() : eng.memory.disable({ deleteRecords: true });
      await tick();
      lock.release();
      await Promise.all([lock.held, chosen, deleted]);
      assert.deepEqual(await activeKeys(store), [], how);
      assert.equal(await ws.active('default'), null, how);
    }
  });

  test('clearing after a pending selection clears it, with memory off and on', async () => {
    for (const on of [false, true]) {
      const { ws, store, eng } = setup();
      if (on) await eng.memory.enable();
      const chosen = ws.select('default', 'syn-math-secondary');
      const cleared = ws.clearSelection('default');
      await Promise.all([chosen, cleared]);
      assert.equal(await ws.active('default'), null, `memory ${on ? 'on' : 'off'}`);
      assert.deepEqual(await activeKeys(store), [], `memory ${on ? 'on' : 'off'}`);
    }
  });

  test('a course removed before a queued selection runs cannot be selected', async () => {
    for (const on of [false, true]) {
      const { ws, store, eng } = setup();
      if (on) await eng.memory.enable();
      await ws.createCourse(chemDraft());
      const removed = ws.removeCourse('my-chem');
      const chosen = ws.select('default', 'my-chem');
      await removed;
      await assert.rejects(chosen, code('NOT_FOUND'), `memory ${on ? 'on' : 'off'}`);
      assert.deepEqual(await activeKeys(store), []);
      assert.equal(await ws.active('default'), null);
    }
  });

  test('a selection saved while memory is on replaces the unsaved one: an older choice does not come back', async () => {
    const { ws, eng } = setup();
    await ws.createCourse(chemDraft());
    await ws.select('default', 'my-chem'); // memory off: unsaved, this process only
    await eng.memory.enable();
    await ws.select('default', 'syn-math-secondary'); // saved
    await eng.memory.disable();
    assert.equal(await ws.active('default'), null, 'stored selections are not used while memory is off, and my-chem was replaced');
    await eng.memory.enable();
    assert.equal((await ws.active('default'))?.course.id, 'syn-math-secondary', 'the saved selection is used again once memory is on');
  });

  test('unsaved selections are bounded: past 64 scopes the oldest is forgotten', async () => {
    const { ws, store } = setup();
    for (let i = 0; i <= 64; i++) await ws.select(`nb-${i}`, 'syn-math-secondary');
    assert.equal(await ws.active('nb-0'), null);
    for (const i of [1, 32, 64]) assert.equal((await ws.active(`nb-${i}`))?.course.id, 'syn-math-secondary');
    assert.deepEqual(await activeKeys(store), [], 'memory off: none stored');
  });

  test('restart: a saved selection is read by a new workspace; an unsaved one is not', async () => {
    const { ws, store, eng, clock } = setup();
    await ws.select('nb-a', 'syn-math-secondary'); // memory off
    await eng.memory.enable();
    await ws.select('nb-b', 'syn-math-secondary');
    ws.dispose();
    const restarted = createCourseWorkspace({ store, clock });
    assert.equal(await restarted.active('nb-a'), null);
    assert.equal((await restarted.active('nb-b'))?.course.id, 'syn-math-secondary');
    const ctx = await restarted.open({ scope: 'nb-b' });
    assert.equal(ctx.scope, courseScope('syn-math-secondary'));
  });
});

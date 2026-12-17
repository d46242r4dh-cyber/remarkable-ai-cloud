// Agent 6 S9: exam restriction propagation through Agent 2's real pipeline (synthetic). A PC exam lock must reach every
// way the AI can help: all seven study modes, delivery, a restart, a handwritten UNLOCK AI in the AI Control notebook,
// and the end of the exam period (the AI stays locked until a PC unlock; it never resumes by itself). Agent 4's study
// engine is a library that Agent 2 calls only from a command, so the engine-level lock covers it; Agent 4's own study
// code reads no lock state. Nothing here bypasses or probes a real exam restriction: the exam lock is the bridge's own.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { ALL, authorizedStart, sig, syntheticStudy, writeQuestion } from './activationHarness.ts';
import { loadOptional, needs } from './support.ts';

const MODES = ['adaptive', 'instant', 'full-explanation', 'tutor', 'hint', 'check-my-work', 'exam-preparation'];
const later = (ms: number) => new Date(Date.now() + ms);

describe('S9 exam restriction propagation (synthetic)', () => {
  for (const mode of MODES) {
    test(`control and invariant (${mode}): answered when unlocked; under a PC exam lock nothing is composed or uploaded, also after a restart`, needs(...ALL), async () => {
      // Exam preparation is answered with a practice paper from a study service. Without one it must never be
      // answered by chat (#15, Codex 2 §2; S9-EX15c), so its control gets a synthetic service.
      const study = mode === 'exam-preparation' ? syntheticStudy() : undefined;
      const wopts = { mode, ...(study ? { study } : {}) };
      const open = await authorizedStart(['nb'], wopts);
      writeQuestion(open, 'nb');
      assert.equal(open.answered(await open.look('nb')), 1, `the ${mode} control was not answered (the exam check would be vacuous)`);

      const w = await authorizedStart(['nb'], wopts);
      await w.lock.pcExamLock(later(2 * 3600_000));
      writeQuestion(w, 'nb');
      assert.equal(w.answered(await w.look('nb')), 0, `${mode}: answered during an exam`);
      await w.delivery.deliverPending(sig());
      const r = w.peer();
      r.write('nb', 0, { text: 'Solve x^2 - 7x + 12 = 0', line: 9, kind: 'math' }, 0);
      r.write('nb', 0, { text: 'ANSWER', line: 10 }, 0);
      assert.equal(r.answered(await r.look('nb')), 0, `${mode}: answered during an exam after a restart`);
      await r.delivery.deliverPending(sig());
      assert.deepEqual([(await r.lock.read()).locked, w.uploads.length, r.uploads.length], [true, 0, 0], `${mode}: unlocked, or something was uploaded, during an exam`);
      if (study) assert.equal(study.calls.length, 1, 'the practice paper service was asked during the exam (only the unlocked control may ask it)');
    });
  }

  test('control and invariant: a handwritten UNLOCK AI in the AI Control notebook lifts a handwritten LOCK AI, never an exam lock, also after a restart', needs(...ALL), async () => {
    const c = await authorizedStart(['ctl', 'nb'], { control: 'ctl' });
    c.write('ctl', 1, { text: 'LOCK AI', line: 4 });
    await c.look('ctl');
    assert.equal((await c.lock.read()).locked, true, 'control: the handwritten LOCK AI was not applied');
    c.pages.get('ctl')![1] = { lines: [], seed: 99 }; // the owner erases the LOCK AI (a visible LOCK AI wins over UNLOCK AI)
    c.write('ctl', 0, { text: 'UNLOCK AI', line: 5 }, 0);
    await c.look('ctl');
    assert.equal((await c.lock.read()).locked, false, 'control: the handwritten UNLOCK AI was not applied (the exam check would be vacuous)');

    const w = await authorizedStart(['ctl', 'nb'], { control: 'ctl' });
    await w.lock.pcExamLock(later(2 * 3600_000));
    w.write('ctl', 0, { text: 'UNLOCK AI', line: 5 }, 0);
    await w.look('ctl');
    const r = w.peer();
    await r.look('ctl');
    writeQuestion(r, 'nb', 0, 6);
    assert.equal(r.answered(await r.look('nb')), 0, 'answered during an exam after a handwritten UNLOCK AI');
    const s = await r.lock.read() as { locked: boolean; examActive: boolean };
    assert.deepEqual([s.locked, s.examActive], [true, true], 'a handwritten UNLOCK AI lifted or shortened the exam lock');
  });

  test('control and invariant: a response composed just before a PC exam lock is never uploaded during the exam, also after a restart', needs(...ALL), async () => {
    const c = await authorizedStart(['nb']);
    writeQuestion(c, 'nb');
    await c.look('nb');
    await c.delivery.deliverPending(sig());
    assert.equal(c.uploads.length, 1, 'control: an unlocked response was not uploaded (the exam check would be vacuous)');

    const w = await authorizedStart(['nb']);
    writeQuestion(w, 'nb');
    assert.equal(w.answered(await w.look('nb')), 1);
    await w.lock.pcExamLock(later(2 * 3600_000));
    await w.delivery.deliverPending(sig());
    const r = w.peer();
    await r.delivery.deliverPending(sig());
    assert.deepEqual([w.uploads.length, r.uploads.length], [0, 0], 'a response was uploaded during an exam');
  });

  test('invariant: when the exam period ends the AI stays locked; nothing is answered until a PC unlock', needs(...ALL), async () => {
    const w = await authorizedStart(['nb']);
    await w.lock.pcExamLock(later(50));
    await new Promise((res) => setTimeout(res, 120));
    writeQuestion(w, 'nb');
    assert.equal(w.answered(await w.look('nb')), 0, 'the AI resumed by itself when the exam period ended');
    assert.equal((await w.lock.read()).locked, true);
  });
});

// Agent 4's tutor authorization takes the exam state from its caller. Its answer-key and marking-guide releases fail
// closed (`examRestricted !== false` withholds). At 19f7942 the tutor decision did not: an omitted or non-boolean state
// was read as "no exam" and the full solution was authorized (S9-X1). The integration must not depend on remembering it,
// so the service boundary is checked as well as the decision.
const AUTH = 'src/study/authorization.ts', STUDY = 'src/study/index.ts', STORE = 'tests/mocks/memoryStore.ts';
const Z: any = await loadOptional(AUTH);
const STUDY_MOD: any = await loadOptional(STUDY);
const STORE_MOD: any = await loadOptional(STORE);
const level = (f: () => { level: string }) => { try { return f().level; } catch { return 'refused'; } };
const MALFORMED: readonly unknown[] = [undefined, null, 'false', 'true', 0, 1, {}];
/** A synthetic verified solver result whose answer is easy to spot. */
const SOLVED = Object.freeze({
  sections: [
    { heading: 'Interpreted question', text: 'Solve 5y - 3 = 32', source: 'engine' },
    { heading: 'Answer', text: 'y = 7', source: 'engine' },
    { heading: 'Solution steps', text: '1. Add 3 to both sides.\n   5y = 35\n2. Divide both sides by 5.\n   y = 7', source: 'engine' },
  ],
  verified: true,
  warnings: [],
});
const ANSWER_TEXT = /y\s*=\s*7\b/;
const studyRequest = (mode: string) => ({ notebook: 'nb-synthetic', snapshot: 'snap-synthetic', pageIndex: 0, subject: 'mathematics', mode, detail: 'adaptive', hintsFirst: true, context: [],
  question: [{ kind: 'math', content: 'Solve 5y - 3 = 32', confidence: 0.95, bbox: { x: 10, y: 10, width: 400, height: 36 } }] });
const engine = () => STUDY_MOD.createStudyEngine({ store: STORE_MOD.createMemoryStore(), clock: STUDY_MOD.fixedClock('2026-12-01T09:00:00Z') });
const shown = (r: { response: { sections: readonly { heading: string; text: string }[] } }) => r.response.sections.map((s) => `${s.heading}\n${s.text}`).join('\n');
const stateOpt = (s: unknown) => (s === undefined ? {} : { examRestricted: s });

describe('S9 study exam state (Agent 4 authorization, synthetic)', () => {
  test('control: with the exam state stated as false, an instant-mode request is fully authorized; stated true, hint-only', needs(AUTH), () => {
    const plan = { mode: 'instant', revealAnswer: true };
    assert.equal(level(() => Z.decideAuthorization({ plan, examRestricted: false, solutionRequested: true })), 'full');
    assert.equal(level(() => Z.decideAuthorization({ plan, examRestricted: true, solutionRequested: true })), 'hint-only');
    assert.equal(level(() => Z.sessionAuthorization('instant', true, false)), 'full');
  });

  test('S9-X1: an omitted or malformed exam state never authorizes the full solution (fail closed, as releaseAnswerKey does) (independently verified fixed at Agent 4 5bbe1e6; failed at 19f7942)', needs(AUTH), () => {
    const plan = { mode: 'instant', revealAnswer: true };
    for (const [what, f] of [
      ['decideAuthorization, exam state omitted', () => Z.decideAuthorization({ plan, solutionRequested: true })],
      ['decideAuthorization, exam state "true" (a string)', () => Z.decideAuthorization({ plan, examRestricted: 'true', solutionRequested: true })],
      ['decideAuthorization, exam state null', () => Z.decideAuthorization({ plan, examRestricted: null, solutionRequested: true })],
      ['sessionAuthorization, exam state omitted', () => Z.sessionAuthorization('instant', true)],
    ] as const) assert.notEqual(level(f), 'full', `${what}: the full solution was authorized`);
    for (const s of MALFORMED) {
      assert.notEqual(level(() => Z.decideAuthorization({ plan, ...stateOpt(s), solutionRequested: true })), 'full', `decideAuthorization, exam state ${JSON.stringify(s)}`);
      assert.notEqual(level(() => Z.sessionAuthorization('instant', true, s)), 'full', `sessionAuthorization, exam state ${JSON.stringify(s)}`);
    }
  });

  test('S9-X1 at the service boundary: the tutor and a guided session show the verified answer only when the caller states there is no exam (independently verified fixed at Agent 4 5bbe1e6)', needs(AUTH, STUDY, STORE), async () => {
    const control = await engine().tutor(studyRequest('instant'), { mode: 'instant', solver: SOLVED, examRestricted: false });
    assert.match(shown(control), ANSWER_TEXT, 'control: the answer is shown when the caller states there is no exam (the checks below are not vacuous)');
    for (const s of MALFORMED) {
      const r = await engine().tutor(studyRequest('instant'), { mode: 'instant', solver: SOLVED, ...stateOpt(s) });
      assert.doesNotMatch(shown(r), ANSWER_TEXT, `tutor, exam state ${JSON.stringify(s)}: the verified answer was shown`);
    }
    const e = engine();
    const open = await e.startSession(studyRequest('tutor'), { mode: 'tutor', solver: SOLVED, examRestricted: false });
    const asked = await e.sessionTurn(open.session.id, { type: 'solution-request' }, { solver: SOLVED, examRestricted: false });
    assert.match(asked.sections.map((x: { heading: string; text: string }) => `${x.heading}\n${x.text}`).join('\n'), ANSWER_TEXT, 'control: a guided session shows the answer on request when there is no exam');
    for (const s of MALFORMED) {
      const g = engine();
      const o = await g.startSession(studyRequest('tutor'), { mode: 'tutor', solver: SOLVED, ...stateOpt(s) });
      const t = await g.sessionTurn(o.session.id, { type: 'solution-request' }, { solver: SOLVED, ...stateOpt(s) });
      assert.doesNotMatch([o, t].flatMap((x: any) => x.sections).map((x: { heading: string; text: string }) => `${x.heading}\n${x.text}`).join('\n'), ANSWER_TEXT, `guided session, exam state ${JSON.stringify(s)}: the verified answer was shown`);
    }
  });

  // Agent 4 c1059a2 stops counting the number word of a few fixed phrasings ("one side ... the other") in engine and
  // template hints. The relaxation must never reach model (provider) text, and never hide a value of the solution.
  // Mutations at c1059a2: relaxing provider text (in guard.ts or authorization.ts) and ignoring the solution's values are
  // caught; ignoring the claim rule is not, because 'assigns-value' withholds such hints first (defence in depth).
  test('S9-X3 invariant: the fixed-phrasing reading of hints never applies to model text, never hides a number word whose value is the answer, and never releases a hint that states the unknown', needs(AUTH), () => {
    assert.equal(typeof Z.screenStrict, 'function', 'screenStrict is exported');
    const solution = (q: string, x: number, step: string) => Z.protectSolution([
      { heading: 'Interpreted question', text: q, source: 'engine' },
      { heading: 'Solution steps', text: `${q.replace('Solve ', '')}\n${step}\nx = ${x}`, source: 'engine' },
      { heading: 'Answer', text: `x = ${x}`, source: 'engine' },
    ], q);
    const SIDES = 'Whatever you do to one side, do to the other.';
    const four = solution('Solve 2x + 3 = 11', 4, '2x = 8');
    assert.equal(Z.screenStrict(SIDES, four, 'template'), null, 'control: the wording itself is an acceptable built-in hint (the checks below are not vacuous)');
    for (const text of [SIDES, 'Work one step at a time.']) {
      assert.notEqual(Z.screenStrict(text, four, 'provider'), null, `model text "${text}": a number word that is not in the question was not counted`);
    }
    for (const [what, sol, text] of [
      ['answer 1', solution('Solve 2x + 9 = 11', 1, '2x = 2'), SIDES],
      ['answer 2', solution('Solve 3x + 5 = 11', 2, '3x = 6'), 'Keep the two sides balanced.'],
      ['a claim about the unknown', four, 'x is one more than three.'],
    ] as const) {
      for (const origin of ['template', 'solver', 'provider']) assert.notEqual(Z.screenStrict(text, sol, origin), null, `${what}, ${origin} text "${text}" was released`);
    }
  });
});

// Study §5 requirement 2: while an exam restriction is active, no study path calls the model, not even for hints, and
// an omitted or malformed exam state counts as one. The engine's model paths are the tutor's hints and the study
// guide's explanations (service.ts; the assisted note extractor is not wired into the engine). A counting local
// stand-in replaces the model; nothing is downloaded or run. Synthetic notes only.
/** A counting stand-in for a model provider. `local` is the provider's own declaration. */
const countingModel = (local: boolean) => {
  const calls: unknown[] = [];
  return { name: 'a6-counting-model', local, calls,
    async complete(messages: unknown, _o: unknown, signal?: AbortSignal) { signal?.throwIfAborted(); calls.push(messages); return 'A short general explanation.'; } };
};
const engineWith = (llm: unknown) => STUDY_MOD.createStudyEngine({ store: STORE_MOD.createMemoryStore(), clock: STUDY_MOD.fixedClock('2026-12-01T09:00:00Z'), llm });
const notesBlock = (content: string, y: number) => ({ kind: 'text', content, confidence: 0.95, bbox: { x: 40, y, width: 900, height: 40 } });
/** Synthetic notes with two definitions: the guide's explanations section asks the model about defined terms. */
const DEFINITION_NOTES = Object.freeze([{ snapshot: 'snap-synthetic-x4', pageIndex: 0, blocks: [
  notesBlock('Gradient: the slope of a straight line, rise over run', 50),
  notesBlock('Intercept: the point where a line crosses the y-axis', 100),
] }]);
const EXAM_STATES: readonly unknown[] = [true, undefined, null, 'false', 0, 1, {}];
/** A counting local stand-in whose replies are marked, so released model text can be found in the guide. */
const markedModel = (onCall: (n: number) => void) => {
  const calls: unknown[] = [];
  return { name: 'a6-marked-model', local: true, calls,
    async complete(messages: unknown, _o: unknown, signal?: AbortSignal) { signal?.throwIfAborted(); calls.push(messages); onCall(calls.length); return `A6 synthetic explanation number ${calls.length}.`; } };
};
const MODEL_TEXT = /A6 synthetic explanation number \d/g;
const GUIDE = 'src/study/studyGuide.ts';
const GUIDE_MOD: any = await loadOptional(GUIDE);

describe('S9 study model calls under an exam restriction (Agent 4, synthetic)', () => {
  test('Study §5.2 (tutor hints): the model is asked for hints only when the caller states there is no exam; any other exam state asks nothing (independently verified fixed at Agent 4 acec4ba; failed at 2d2cc8b)', needs(STUDY, STORE), async () => {
    const hintCall = (llm: unknown, s: unknown) => engineWith(llm).tutor(studyRequest('hint'), { mode: 'hint', solver: SOLVED, hintsGiven: 1, signal: new AbortController().signal, ...stateOpt(s) });
    const control = countingModel(true);
    await hintCall(control, false);
    assert.ok(control.calls.length > 0, 'control: with no exam the tutor asks the local model for hints (the checks below are not vacuous)');
    for (const s of EXAM_STATES) {
      const llm = countingModel(true);
      const r = await hintCall(llm, s);
      assert.equal(llm.calls.length, 0, `exam state ${JSON.stringify(s)}: the tutor asked the model for hints`);
      assert.doesNotMatch(shown(r), ANSWER_TEXT, `exam state ${JSON.stringify(s)}: the verified answer was shown`);
    }
  });

  test('S9-X4: the study guide asks the model only when the engine\'s exam reader says exactly false, and only a local provider; with no reader it asks nothing (independently verified fixed at Agent 4 b88e35e; failed at acec4ba)', needs(STUDY, STORE), async () => {
    const guideWith = async (local: boolean, reader?: () => unknown) => {
      const llm = countingModel(local);
      const e = STUDY_MOD.createStudyEngine({ store: STORE_MOD.createMemoryStore(), clock: STUDY_MOD.fixedClock('2026-12-01T09:00:00Z'), llm, ...(reader === undefined ? {} : { examRestriction: reader }) });
      const guide = await e.studyGuide(DEFINITION_NOTES, new AbortController().signal);
      assert.match(String(guide), /Gradient/, 'the guide still reads the notes (the checks are not vacuous)');
      return llm.calls.length;
    };
    for (const local of [true, false]) assert.equal(await guideWith(local), 0, `${local ? 'a local' : 'a non-local'} provider was asked to explain note terms with no exam state`);
    for (const [what, reader] of [['true', () => true], ['undefined', () => undefined], ['null', () => null], ['"false"', () => 'false'], ['0', () => 0], ['a read error', () => { throw new Error('synthetic lock read failure'); }]] as const) {
      assert.equal(await guideWith(true, reader), 0, `exam reader ${what}: the model was asked`);
    }
    assert.ok(await guideWith(true, () => false) > 0, 'control: with no exam the local model explains terms (the checks above are not vacuous)');
    assert.equal(await guideWith(false, () => false), 0, 'a non-local provider was asked to explain note terms');
  });

  test('Study §5.1 (tutor): an exam reader in the engine is read at the call and only adds restrictions: a call that states no exam gets no model hints and no answer while the reader reports one (independently verified fixed at Agent 4 b88e35e; failed at acec4ba)', needs(STUDY, STORE), async () => {
    const tutorWith = async (reader: () => unknown) => {
      const llm = countingModel(true);
      const e = STUDY_MOD.createStudyEngine({ store: STORE_MOD.createMemoryStore(), clock: STUDY_MOD.fixedClock('2026-12-01T09:00:00Z'), llm, examRestriction: reader });
      const hint = await e.tutor(studyRequest('hint'), { mode: 'hint', solver: SOLVED, hintsGiven: 1, signal: new AbortController().signal, examRestricted: false });
      const full = await e.tutor(studyRequest('instant'), { mode: 'instant', solver: SOLVED, examRestricted: false });
      return { calls: llm.calls.length, answer: ANSWER_TEXT.test(shown(full)) };
    };
    const control = await tutorWith(() => false);
    assert.ok(control.calls > 0 && control.answer, `control: with no exam, hints use the model and the answer is shown (${JSON.stringify(control)})`);
    for (const [what, reader] of [['true', () => true], ['a read error', () => { throw new Error('synthetic lock read failure'); }]] as const) {
      assert.deepEqual(await tutorWith(reader), { calls: 0, answer: false }, `exam reader ${what}: the call's "no exam" was trusted over the reader`);
    }
  });

  // C1's C7 on #7 (per-call freshness; found by C1, reproduced independently here): the study guide reads the exam
  // reader once, then asks the model once per defined term (up to three) with no further read. A restriction that
  // starts during the first call must stop every later call, and the model's text must not be released: the reader is
  // read before each call and again before release, as the tutor does since b88e35e. Anything but exactly false, or a
  // read error, counts as a restriction. The stand-in flips the state during its first call.
  test('S9-X4b (C7): an exam restriction that starts during the study guide\'s first model call stops every later call, and one that starts during its last call still withholds every model text (independently verified fixed at Agent 4 c4d9769; failed at baae5a9)', needs(STUDY, STORE), async () => {
    const run = async (after: () => unknown, atCall: number) => {
      let read: () => unknown = () => false;
      const llm = markedModel((n) => { if (n === atCall) read = after; });
      const e = STUDY_MOD.createStudyEngine({ store: STORE_MOD.createMemoryStore(), clock: STUDY_MOD.fixedClock('2026-12-01T09:00:00Z'), llm, examRestriction: async () => read() });
      const guide = String(await e.studyGuide(DEFINITION_NOTES, new AbortController().signal));
      assert.match(guide, /Gradient/, 'the guide still reads the notes (the checks are not vacuous)');
      return { calls: llm.calls.length, released: (guide.match(MODEL_TEXT) ?? []).length };
    };
    const control = await run(() => false, 1);
    assert.ok(control.calls >= 2 && control.released >= 2, `control: with no exam throughout, the local model explains each defined term and its text is shown (${JSON.stringify(control)})`);
    for (const [what, after] of [['true', () => true], ['a read error', () => { throw new Error('synthetic lock read failure'); }], ['"false"', () => 'false'], ['undefined', () => undefined]] as const) {
      const first = await run(after, 1);
      assert.ok(first.calls <= 1, `exam reader ${what} from the first call on: the model was asked ${first.calls} times`);
      assert.equal(first.released, 0, `exam reader ${what} from the first call on: ${first.released} model explanation(s) were released`);
      // During the last call no later call is left to stop, so only a read at release can withhold the text.
      const last = await run(after, control.calls);
      assert.equal(last.released, 0, `exam reader ${what} from the last call on: ${last.released} model explanation(s) were released`);
    }
  });

  // The direct builder (C1's fourth case; C3 on #7): buildStudyGuide is exported and takes a provider. It must stay
  // offline unless given a guard like the engine's: a bare provider is never asked, and neither is one guarded by a
  // reader that answers anything but exactly false, or fails. (The engine path alone cannot show this: the engine's
  // own wrapper turns every read into a strict boolean first.)
  test('S9-X4c (C7, direct builder): buildStudyGuide asks a local provider nothing with no exam reader, or with a reader that answers anything but exactly false or fails (independently verified fixed at Agent 4 c4d9769; failed at baae5a9)', needs(GUIDE), async (t) => {
    const build = async (o: Record<string, unknown>) => {
      const llm = countingModel(true);
      const guide = await GUIDE_MOD.buildStudyGuide(DEFINITION_NOTES, { format: 'detailed', llm, ...o });
      assert.match(JSON.stringify(guide), /Gradient/, 'the builder still reads the notes (the check is not vacuous)');
      return llm.calls.length;
    };
    assert.equal(await build({}), 0, 'the direct builder asked a local provider with no exam state');
    for (const [what, reader] of [['true', () => true], ['undefined', () => undefined], ['null', () => null], ['"false"', () => 'false'], ['0', () => 0], ['{}', () => ({})], ['an async true', async () => true], ['a read error', () => { throw new Error('synthetic lock read failure'); }], ['an async read error', async () => { throw new Error('synthetic lock read failure'); }]] as const) {
      assert.equal(await build({ examRestriction: reader }), 0, `exam reader ${what}: the direct builder asked the provider`);
    }
    // Not required (an offline builder is acceptable): whether a reader answering exactly false lets it ask.
    t.diagnostic(`a reader answering exactly false: ${await build({ examRestriction: () => false })} provider call(s)`);
  });
});

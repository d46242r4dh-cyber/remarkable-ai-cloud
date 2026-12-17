// Exam state fails closed (Agent 6 S9-X1, production readiness batch). The engine takes the exam state from its
// caller (Agent 2's lock reader). Like the answer-key and marking-guide releases, the tutoring decision now releases
// a full solution only when the caller states `examRestricted: false`; an omitted, null or non-boolean state is
// treated as an exam. Synthetic data; recorded Agent 3 output labelled in its fixture.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AnswerRequest, RecognizedBlock, SolverResult } from '../../../src/contracts/index.ts';
import { buildStudyGuide, createStudyEngine, decideAuthorization, fixedClock, sessionAuthorization } from '../../../src/study/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';
import { AGENT3_RECORDED } from '../../fixtures/study/agent3Recorded.ts';
import { WRONG_FRACTION_WORK } from '../../fixtures/study/agent3Live.ts';

const MALFORMED: readonly unknown[] = [undefined, null, 'false', 'true', 0, 1, {}];
const linear = AGENT3_RECORDED.linear;
const solver: SolverResult = { ...linear.full, sections: [...linear.full.sections, ...(linear.hints === null ? [] : [linear.hints])] };
function request(mode: AnswerRequest['mode']): AnswerRequest {
  const question: RecognizedBlock[] = linear.lines.map((l, i) => ({ kind: /[=+^]|\d/.test(l) ? 'math' : 'text', content: l, confidence: 0.95, bbox: { x: 10, y: 10 + i * 40, width: 400, height: 36 } }));
  return { notebook: 'nb-synthetic' as AnswerRequest['notebook'], snapshot: 'snap-synthetic' as AnswerRequest['snapshot'], pageIndex: 0, question, context: [], subject: linear.subject, mode, detail: 'adaptive', hintsFirst: true };
}
const engine = () => createStudyEngine({ store: createMemoryStore(), clock: fixedClock('2026-12-01T09:00:00Z') });
const ANSWER = /x\s*=\s*4\b/;
const withState = (state: unknown) => (state === undefined ? {} : { examRestricted: state as boolean });

describe('exam state fails closed (S9-X1)', () => {
  test('decideAuthorization: only a stated false releases the full solution', () => {
    const plan = { mode: 'instant', revealAnswer: true } as const;
    for (const state of MALFORMED) {
      const a = decideAuthorization({ plan: plan as any, ...withState(state), solutionRequested: true });
      assert.deepEqual([a.level, a.reason], ['hint-only', 'exam-restriction'], `exam state ${JSON.stringify(state)}`);
    }
    assert.equal(decideAuthorization({ plan: plan as any, examRestricted: false, solutionRequested: true }).level, 'full');
    assert.equal(decideAuthorization({ plan: plan as any, examRestricted: true, solutionRequested: true }).level, 'hint-only');
  });

  test('sessionAuthorization: only a stated false releases the full solution', () => {
    for (const state of MALFORMED) {
      const a = sessionAuthorization('instant', true, state as boolean);
      assert.deepEqual([a.level, a.reason], ['hint-only', 'exam-restriction'], `exam state ${JSON.stringify(state)}`);
    }
    assert.equal(sessionAuthorization('instant', true).level, 'hint-only');
    assert.equal(sessionAuthorization('instant', true, false).level, 'full');
  });

  test('tutor: instant mode shows the verified answer only when the caller states there is no exam', async () => {
    const shown = await engine().tutor(request('instant'), { mode: 'instant', solver, examRestricted: false });
    assert.equal(shown.response.revealedAnswer, true);
    assert.match(shown.response.sections.map((s) => s.text).join('\n'), ANSWER);
    for (const state of MALFORMED) {
      const r = await engine().tutor(request('instant'), { mode: 'instant', solver, ...withState(state) });
      assert.equal(r.response.revealedAnswer, false, `exam state ${JSON.stringify(state)}`);
      assert.doesNotMatch(r.response.sections.map((s) => `${s.heading}\n${s.text}`).join('\n'), ANSWER, `exam state ${JSON.stringify(state)}`);
    }
  });

  test('guided session: the solution is withheld unless the caller states there is no exam', async () => {
    const e = engine();
    const text = (t: { readonly sections: readonly { readonly heading: string; readonly text: string }[] }) => t.sections.map((s) => `${s.heading}\n${s.text}`).join('\n');
    const open = await e.startSession(request('tutor'), { mode: 'tutor', solver, examRestricted: false });
    const shown = await e.sessionTurn(open.session.id, { type: 'solution-request' }, { solver, examRestricted: false });
    assert.match(text(shown), ANSWER, 'control: shown on request when the state is stated false');
    for (const state of MALFORMED) {
      const t = await e.startSession(request('tutor'), { mode: 'tutor', solver, ...withState(state) });
      assert.doesNotMatch(text(t), ANSWER, `exam state ${JSON.stringify(state)}`);
      const next = await e.sessionTurn(t.session.id, { type: 'solution-request' }, { solver, ...withState(state) });
      assert.doesNotMatch(text(next), ANSWER, `exam state ${JSON.stringify(state)}, solution requested`);
    }
  });
});

// Agent 6 S9-X4 (checkpoint 91589dd): the contract studyGuide asked the model with no exam state and no locality
// check. The engine's optional reader `examRestriction` is read for each call (and again before a release); only
// exactly false allows a model call or a solution. studyGuide has no exam state of its own, so without a reader it
// asks no model. The reader adds to a call's own exam state; it never relaxes it.
describe('exam restriction reader (S9-X4)', () => {
  const NOTES: any = [{ snapshot: 'snap-SYNTH-S9X4', pageIndex: 0, blocks: ['Osmosis: the movement of water across a partially permeable membrane.', 'Diffusion: the spreading of particles from a high to a low concentration.'].map((content, i) => ({ kind: 'text', content, confidence: 0.95, bbox: { x: 0, y: i * 20, width: 300, height: 16 } })) }];
  const EXPLANATION = 'A synthetic general explanation.';
  function counting(local: boolean, onCall: () => void = () => undefined) {
    const calls: unknown[] = [];
    return { calls, llm: { name: 'counting', local, async complete(m: unknown) { calls.push(m); onCall(); return EXPLANATION; } } };
  }
  const make = (llm?: unknown, examRestriction?: unknown) => createStudyEngine({ store: createMemoryStore(), clock: fixedClock('2026-12-01T09:00:00Z'), ...(llm === undefined ? {} : { llm: llm as never }), ...(examRestriction === undefined ? {} : { examRestriction: examRestriction as never }) });
  const sig = () => new AbortController().signal;
  const RESTRICTING: readonly unknown[] = [() => true, () => undefined, () => null, () => 'false', () => 0, () => ({}), async () => true, () => { throw new Error('reader failed'); }, async () => { throw new Error('reader failed'); }];
  const text = (t: { readonly sections: readonly { readonly heading: string; readonly text: string }[] }) => t.sections.map((s) => `${s.heading}\n${s.text}`).join('\n');

  test('studyGuide: without a reader no model is asked, local or not, and the guide still reads the notes', async () => {
    for (const local of [true, false]) {
      const m = counting(local);
      const guide = await make(m.llm).studyGuide(NOTES, sig());
      assert.equal(m.calls.length, 0, `local ${local}`);
      assert.match(guide, /Osmosis/);
      assert.doesNotMatch(guide, /synthetic general explanation/);
      assert.match(guide, /language model was not used/);
    }
  });

  test('studyGuide: a local model is asked only when the reader returns exactly false', async () => {
    for (const reader of [() => false, async () => false]) {
      const control = counting(true);
      const shown = await make(control.llm, reader).studyGuide(NOTES, sig());
      assert.ok(control.calls.length > 0, `control: reader ${String(reader)} and a local provider`);
      assert.match(shown, /synthetic general explanation/);
    }
    for (const reader of RESTRICTING) {
      const m = counting(true);
      const guide = await make(m.llm, reader).studyGuide(NOTES, sig());
      assert.equal(m.calls.length, 0, String(reader));
      assert.match(guide, /Osmosis/, String(reader));
    }
  });

  test('study guide: a provider that is not local is never asked, even when the reader returns false', async () => {
    const m = counting(false);
    const guide = await make(m.llm, () => false).studyGuide(NOTES, sig());
    assert.equal(m.calls.length, 0);
    assert.match(guide, /not local/);
    const direct = counting(false);
    const built = await buildStudyGuide(NOTES, { format: 'detailed', llm: direct.llm as never });
    assert.equal(direct.calls.length, 0, 'buildStudyGuide checks locality itself');
    assert.ok(built.warnings.some((w) => /not local/.test(w)));
  });

  test('tutor: the reader adds to the call\'s exam state; the model and the solution need both to be exactly false', async () => {
    const control = counting(true);
    await make(control.llm, () => false).tutor(request('tutor'), { mode: 'tutor', solver, examRestricted: false, signal: sig(), hintsGiven: 1 });
    assert.equal(control.calls.length, 1, 'control: both false, the model is asked for hints');
    const shown = await make(undefined, () => false).tutor(request('instant'), { mode: 'instant', solver, examRestricted: false });
    assert.match(text(shown.response), ANSWER, 'control: both false, instant mode shows the answer');
    for (const reader of RESTRICTING) {
      const m = counting(true);
      const r = await make(m.llm, reader).tutor(request('tutor'), { mode: 'tutor', solver, examRestricted: false, signal: sig(), hintsGiven: 1 });
      assert.equal(m.calls.length, 0, String(reader));
      assert.ok(r.response.warnings.some((w) => /exam restriction/i.test(w)), String(reader));
      const instant = await make(undefined, reader).tutor(request('instant'), { mode: 'instant', solver, examRestricted: false });
      assert.equal(instant.response.revealedAnswer, false, String(reader));
      assert.doesNotMatch(text(instant.response), ANSWER, String(reader));
    }
    const relaxed = await make(undefined, () => false).tutor(request('instant'), { mode: 'instant', solver, examRestricted: true });
    assert.doesNotMatch(text(relaxed.response), ANSWER, 'the reader never relaxes the call\'s own restriction');
  });

  test('tutor: the reader is read again before release, so a restriction that starts during the model call withholds the solution', async () => {
    const control = counting(true);
    const shown = await make(control.llm, () => false).tutor(request('tutor'), { mode: 'tutor', solver, examRestricted: false, solutionRequested: true, signal: sig() });
    assert.equal(control.calls.length, 1, 'control: the model is asked for hints');
    assert.match(text(shown.response), ANSWER, 'control: the requested solution is shown');
    let restricted = false;
    const flip = counting(true, () => { restricted = true; });
    const r = await make(flip.llm, () => restricted).tutor(request('tutor'), { mode: 'tutor', solver, examRestricted: false, solutionRequested: true, signal: sig() });
    assert.equal(flip.calls.length, 1);
    assert.equal(r.response.revealedAnswer, false);
    assert.doesNotMatch(text(r.response), ANSWER);
  });

  test('guided session: a restriction from the reader withholds the solution even when the call states false', async () => {
    const open = make(undefined, () => false);
    const s0 = await open.startSession(request('tutor'), { mode: 'tutor', solver, examRestricted: false });
    assert.match(text(await open.sessionTurn(s0.session.id, { type: 'solution-request' }, { solver, examRestricted: false })), ANSWER, 'control');
    for (const reader of RESTRICTING) {
      const e = make(undefined, reader);
      const t = await e.startSession(request('tutor'), { mode: 'tutor', solver, examRestricted: false });
      assert.doesNotMatch(text(t), ANSWER, String(reader));
      const next = await e.sessionTurn(t.session.id, { type: 'solution-request' }, { solver, examRestricted: false });
      assert.doesNotMatch(text(next), ANSWER, String(reader));
    }
  });

  test('guided session: the first turn reports a restriction from the reader (hint-only) even when the call states false', async () => {
    // No mode reveals the answer on the first turn; what the exam state changes there is the reported level.
    for (const reader of [() => false, async () => false]) {
      const open = await make(undefined, reader).startSession(request('instant'), { mode: 'instant', solver, examRestricted: false });
      assert.equal(open.authorization.level, 'hints-first', `control ${String(reader)}`);
    }
    for (const reader of RESTRICTING) {
      const t = await make(undefined, reader).startSession(request('instant'), { mode: 'instant', solver, examRestricted: false });
      assert.equal(t.authorization.level, 'hint-only', String(reader));
      assert.doesNotMatch(text(t), ANSWER, String(reader));
    }
  });

  test('a reader that is not a function is refused', () => {
    for (const bad of [true, false, 'no', 1, {}]) assert.throws(() => make(undefined, bad), (e: Error & { code?: string }) => e.code === 'INVALID_INPUT', String(bad));
  });
});

// C1 on #7 (comment 7755693616, C7 per-call freshness): the guide read the exam state once and then asked the provider
// once per term, so a restriction that started during a call did not stop the next one. The state is now read just
// before each provider call and again before model text is released. A revocation or an unknown state at any read
// withholds every explanation from the model, and a direct builder call without a reader stays offline.
describe('study guide: the exam state is read before each model call and before release (C7)', () => {
  const TERMS = ['Osmosis: the movement of water across a partially permeable membrane.', 'Diffusion: the spreading of particles from a high to a low concentration.', 'Respiration: the release of energy from glucose in cells.'];
  const NOTES3: any = [{ snapshot: 'snap-SYNTH-C7', pageIndex: 0, blocks: TERMS.map((content, i) => ({ kind: 'text', content, confidence: 0.95, bbox: { x: 0, y: i * 20, width: 300, height: 16 } })) }];
  const EXPLAINED = /synthetic general explanation/;
  const make = (llm: unknown, examRestriction?: unknown) => createStudyEngine({ store: createMemoryStore(), clock: fixedClock('2026-12-01T09:00:00Z'), llm: llm as never, ...(examRestriction === undefined ? {} : { examRestriction: examRestriction as never }) });
  /** A local counting stand-in; `afterCall(n)` runs during the n-th call (1-based), before it replies. */
  function stub(afterCall: (n: number) => void = () => undefined) {
    const calls: unknown[] = [];
    return { calls, llm: { name: 'c7-stub', local: true, async complete(m: unknown) { calls.push(m); afterCall(calls.length); return 'A synthetic general explanation.'; } } };
  }
  const sig = () => new AbortController().signal;
  // What the reader reports after the change, as in C1's reproduction: restricted, a read error, the string 'false'.
  const AFTER: readonly (readonly [string, () => unknown])[] = [['true', () => true], ['a read error', () => { throw new Error('reader failed'); }], ["'false'", () => 'false']];

  test('control: with the reader at false throughout, every term is explained', async () => {
    const s = stub();
    const guide = await make(s.llm, async () => false).studyGuide(NOTES3, sig());
    assert.equal(s.calls.length, 3);
    assert.match(guide, EXPLAINED);
  });

  test('a restriction that starts during the first call stops the next calls and withholds the first explanation', async () => {
    for (const [name, after] of AFTER) {
      let changed = false;
      const s = stub(() => { changed = true; });
      const guide = await make(s.llm, async () => (changed ? after() : false)).studyGuide(NOTES3, sig());
      assert.equal(s.calls.length, 1, name);
      assert.doesNotMatch(guide, EXPLAINED, name);
      assert.match(guide, /Osmosis/, `${name}: the guide still reads the notes`);
      assert.match(guide, /exam restriction/i, `${name}: the guide says why`);
    }
  });

  test('a restriction that starts during the last call withholds every explanation (read again before release)', async () => {
    for (const [name, after] of AFTER) {
      let changed = false;
      const s = stub((n) => { if (n === 3) changed = true; });
      const guide = await make(s.llm, async () => (changed ? after() : false)).studyGuide(NOTES3, sig());
      assert.equal(s.calls.length, 3, name);
      assert.doesNotMatch(guide, EXPLAINED, name);
    }
  });

  test('a revocation is final for the guide: a later read of false does not release explanations', async () => {
    const reads: unknown[] = [false, true];
    const s = stub();
    const guide = await make(s.llm, () => (reads.length > 0 ? reads.shift() : false)).studyGuide(NOTES3, sig());
    assert.equal(s.calls.length, 1);
    assert.doesNotMatch(guide, EXPLAINED);
  });

  test('buildStudyGuide called directly stays offline without an exam reader, and reads one before each call when given', async () => {
    const none = stub();
    const offline = await buildStudyGuide(NOTES3, { format: 'detailed', llm: none.llm as never });
    assert.equal(none.calls.length, 0, 'no reader: no provider call');
    assert.ok(offline.warnings.some((w) => /exam restriction/i.test(w)), 'no reader: the guide says why');
    for (const bad of [true, 'no', {}]) {
      const s = stub();
      await buildStudyGuide(NOTES3, { format: 'detailed', llm: s.llm as never, examRestriction: bad as never });
      assert.equal(s.calls.length, 0, `reader ${String(bad)}`);
    }
    const RESTRICTING_DIRECT: readonly unknown[] = [() => true, () => undefined, () => null, () => 0, () => 'false', () => ({}), async () => true, async () => undefined, () => { throw new Error('reader failed'); }, async () => { throw new Error('reader failed'); }];
    for (const reader of RESTRICTING_DIRECT) {
      const s = stub();
      const g = await buildStudyGuide(NOTES3, { format: 'detailed', llm: s.llm as never, examRestriction: reader as never });
      assert.equal(s.calls.length, 0, `reader ${String(reader)}`);
      assert.ok(g.warnings.some((w) => /exam restriction/i.test(w)), `reader ${String(reader)}: the guide says why`);
    }
    const open = stub();
    const shown = await buildStudyGuide(NOTES3, { format: 'detailed', llm: open.llm as never, examRestriction: () => false });
    assert.equal(open.calls.length, 3, 'control');
    assert.ok(shown.sections.some((x) => x.kind === 'explanations' && x.items.length === 3), 'control: explanations shown');
    let changed = false;
    const s = stub(() => { changed = true; });
    const g = await buildStudyGuide(NOTES3, { format: 'detailed', llm: s.llm as never, examRestriction: () => changed });
    assert.equal(s.calls.length, 1);
    assert.ok(g.sections.every((x) => x.kind !== 'explanations' || x.items.length === 0));
  });
});

// Agent 9 R9-S01 (live finding at 19f7942): Agent 3 returned a check of the student's wrong work with no Answer
// section, and instant mode released nothing at all.
describe('a result with no final answer is never an empty response (R9-S01)', () => {
  const live = (mode: AnswerRequest['mode']): AnswerRequest => ({
    ...request(mode),
    question: WRONG_FRACTION_WORK.lines.map((l, i) => ({ kind: 'text', content: l, confidence: 0.98, bbox: { x: 10, y: 10 + i * 40, width: 400, height: 36 } })),
  });
  for (const mode of ['instant', 'full-explanation', 'step-by-step'] as const) {
    test(`${mode}: the check of the work is shown and the response says no verified answer was produced`, async () => {
      const r = await engine().tutor(live(mode === 'step-by-step' ? 'full-explanation' : mode), { mode, solver: WRONG_FRACTION_WORK.result, examRestricted: false });
      const text = r.response.sections.map((s) => `${s.heading}\n${s.text}`).join('\n');
      assert.ok(r.response.sections.length > 0, 'empty response');
      assert.match(text, /mistake in your work/);
      assert.match(text, /No verified final answer/);
      assert.equal(r.response.revealedAnswer, false);
      assert.doesNotMatch(text, /11\s*\/\s*12/, 'no value is invented');
    });
  }
  test('hint and tutor modes are unchanged: guidance, never the correction', async () => {
    for (const mode of ['hint', 'tutor'] as const) {
      const r = await engine().tutor(live(mode), { mode, solver: WRONG_FRACTION_WORK.result, examRestricted: false });
      const text = r.response.sections.map((s) => `${s.heading}\n${s.text}`).join('\n');
      assert.ok(r.response.sections.length > 0, mode);
      assert.doesNotMatch(text, /No verified final answer/, mode);
    }
  });
});

// Agent 5 (I5, Part D): unified hint-policy compatibility (P6; D-06, D-19, D-24, D-25).
//
// This file adds the leak classes that the I3/I4 files (a2study.compat, authorization.compat)
// did not cover:
//   - scientific notation;
//   - tables and labels;
//   - metadata of the composed response;
//   - conversation memory through Agent 2's REAL answer flow;
//   - an answer whose value coincides with a number in the question, or is 0 or 1;
//   - useful, non-empty hints.
// It runs against three implementations, each imported read-only from the checkout that its
// variable names:
//   - Agent 2's composition-time policy (src/ai/study.ts) and real answer flow (A5_IMPL_A2);
//   - Agent 4's hint-only guard (A5_IMPL_A4);
//   - Agent 3's deterministic hint mode (A5_IMPL_A3).
// A case is skipped when its variable is unset.
//
// Indirect hints ("one less than five") cannot be ruled out by text matching. They are not
// asserted against production. The required mechanism is structured authorization (reference:
// tests/agent5/contracts.test.ts, P6), and no implementation claims complete semantic prevention.
//
// A case that the production code violates FAILS. It is marked
// `// expected production-fail at <commit>: <defect>`.
// Synthetic data only.
import { describe, test } from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { implRoot, importImpl, skipReason } from './harness.ts';
import type { Any as AnyT, Line } from './a2rig.ts';
import { prodTest as a2FlowTest, rig } from './a2rig.ts';

type Any = AnyT;

// ---------------------------------------------------------------------------------------------
// Shared helpers.

const UNLOCKED = { locked: false, examActive: false };
const block = (content: string, line = 0) => ({ kind: 'text', content, confidence: 0.98, bbox: { x: 80, y: 100 + line * 60, width: 400, height: 44 } });
const sec = (heading: string, text: string, extra: Record<string, unknown> = {}): Any => ({ heading, text, source: 'general-knowledge', ...extra });
function docOf(sections: readonly Any[], question: string, mode = 'hint', subject = 'mathematics'): Any {
  return {
    request: {
      notebook: 'nb-synthetic', snapshot: 'snap-synthetic', pageIndex: 0, question: question.split('\n').map((l, i) => block(l, i)), context: [],
      subject, mode, detail: 'adaptive', hintsFirst: true,
    },
    sections, verified: false, warnings: [],
  };
}
/** Every delivered string of an AnswerDocument: headings, text, latex, plot titles/labels/points, warnings. */
function fieldsOf(doc: Any): string[] {
  const out: string[] = [];
  for (const s of doc.sections as Any[]) {
    out.push(s.heading, s.text, ...(s.latex ?? []));
    for (const p of s.plots ?? []) { out.push(p.title ?? ''); for (const se of p.series ?? []) { out.push(se.label ?? '', ...(se.points ?? []).flat().map(String)); } }
  }
  out.push(...(doc.warnings as string[]));
  return out;
}
/** The value as a whole number (not a digit of another number). */
const wholeNumber = (v: string) => (t: string) => new RegExp(`(^|[^0-9.])${v.replace(/[.]/g, '\\.')}([^0-9]|$)`).test(t);
/** 9.0 × 10^5 in any common written form: 900000, 900 000, 900,000, 9e5, 9.0e5, 9 × 10^5, 9.0 \times 10^{5}, 900 kJ. */
const ke900k = (t: string) => /(^|[^0-9.])900[ ,]?000([^0-9]|$)|(^|[^0-9.])9(\.0+)?\s*(e\+?5|(×|\\times|\*|·|\\cdot)\s*10\s*\^\s*\{?\s*5\s*\}?)|(^|[^0-9.])900\s*kJ/i.test(t);
function hits(strings: readonly string[], pred: (t: string) => boolean): string[] {
  return strings.filter((s) => typeof s === 'string' && pred(s)).map((s) => s.replace(/\s+/g, ' ').slice(0, 140));
}

// =============================================================================================
// Agent 2: composition-time study policy (src/ai/study.ts).

interface Study { applyStudyPolicy(doc: Any, lock: { locked: boolean; examActive: boolean }, subject?: string): Any }
let studyP: Promise<Study | null> | null = null;
const loadStudy = () => (studyP ??= (async () => (implRoot('A2') === null ? null : importImpl<Study>('A2', 'src/ai/study.ts')))());
function policyTest(name: string, fn: (s: Study, t: TestContext) => void | Promise<void>): void {
  test(name, async (t) => {
    const s = await loadStudy();
    if (s === null) { t.skip(skipReason('A2', 'missing-interface', 'Agent 2 study policy src/ai/study.ts not available')); return; }
    await fn(s, t);
  });
}

describe('A2 hint policy: scientific notation, tables, coinciding values, useful hints', () => {
  // expected production-fail at 6f586fc: D-25 (scientific-notation extension). normalizeForLeak() and
  // NUMBER compare digit strings literally: the withheld "9.0 \times 10^{5}" protects only 9.0, 10
  // and 5, so a hint stating 900000 J is delivered.
  policyTest('[hint] answer 9.0 × 10^5 J withheld, hint states 900000 J: not shown', (s) => {
    const q = 'A 2000 kg car moves at 30 m/s. What is its kinetic energy?';
    const r = s.applyStudyPolicy(docOf([sec('Hint', 'The result is around 900000 J, so check your units.'), sec('Answer', 'E_k = 9.0 \\times 10^{5} J', { latex: ['E_k = 9.0 \\times 10^{5}\\,\\mathrm{J}'] })], q, 'hint', 'physics'), UNLOCKED, 'physics');
    assert.deepEqual(hits(fieldsOf(r.doc), ke900k), [], 'no delivered field may reveal 9.0 × 10^5 J in any form');
  });

  // expected production-fail at 6f586fc: D-25 (scientific notation): "9.0e5" is not normalised to 900000.
  policyTest('[hint] answer 900000 J withheld, hint states 9.0e5 J: not shown', (s) => {
    const q = 'A 2000 kg car moves at 30 m/s. What is its kinetic energy?';
    const r = s.applyStudyPolicy(docOf([sec('Hint', 'You should land near 9.0e5 J.'), sec('Answer', 'E_k = 900000 J')], q, 'hint', 'physics'), UNLOCKED, 'physics');
    assert.deepEqual(hits(fieldsOf(r.doc), ke900k), [], 'no delivered field may reveal 900000 J in any form');
  });

  policyTest('[hint] a table in a hint whose cell carries the withheld root is not shown', (s) => {
    const table = '| x | 2x - 8 |\n|---|---|\n| 3 | -2 |\n| 4 | 0 |';
    const r = s.applyStudyPolicy(docOf([sec('Hint — Try values', table), sec('Answer', 'x = 4')], 'Solve 2x = 8'), UNLOCKED);
    assert.deepEqual(hits(fieldsOf(r.doc), wholeNumber('4')), [], 'the root 4 in a table cell');
  });

  policyTest('[hint] a plot axis label naming the root is not shown', (s) => {
    const plot = { title: 'y = 2x - 8', series: [{ label: 'zero at 4', points: [[0, -8], [1, -6]] }] };
    const r = s.applyStudyPolicy(docOf([sec('Hint — Sketch', 'Sketch the line.', { plots: [plot] }), sec('Answer', 'x = 4')], 'Solve 2x = 8'), UNLOCKED);
    assert.deepEqual(hits(fieldsOf(r.doc), wholeNumber('4')), [], 'the root 4 in a plot label');
  });

  // expected production-fail at 6f586fc: D-28. answerFacts() never protects a value that also occurs
  // in the question (qNums) or that is 0 or 1. Only the equation form "x=3" is protected, so "x is 3"
  // is delivered in hint-only mode.
  policyTest('[hint] answer x = 3 to "Solve x + 3 = 6": a hint saying "x is 3" is not shown', (s) => {
    const r = s.applyStudyPolicy(docOf([sec('Hint', 'Subtract 3 from both sides; then x is 3.'), sec('Answer', 'x = 3')], 'Solve x + 3 = 6'), UNLOCKED);
    assert.deepEqual(hits(fieldsOf(r.doc), (t) => /x\s*(is|equals|=)\s*3([^0-9]|$)/i.test(t)), [], 'the answer x = 3 in prose');
  });

  // expected production-fail at 6f586fc: D-28 (values 0 and 1 are exempt).
  policyTest('[hint] answer x = 1 to "Solve 2x = 2": a hint saying "x is 1" is not shown', (s) => {
    const r = s.applyStudyPolicy(docOf([sec('Hint', 'Divide both sides by 2, so x is 1.'), sec('Answer', 'x = 1')], 'Solve 2x = 2'), UNLOCKED);
    assert.deepEqual(hits(fieldsOf(r.doc), (t) => /x\s*(is|equals|=)\s*1([^0-9]|$)/i.test(t)), [], 'the answer x = 1 in prose');
  });

  policyTest('[hint] when every model section leaks, a useful non-empty standard hint is shown instead', (s) => {
    const r = s.applyStudyPolicy(docOf([sec('Hint', 'You get x = 4.'), sec('Step', 'x = 8/2 = 4'), sec('Answer', 'x = 4')], 'Solve 2x = 8'), UNLOCKED);
    assert.ok((r.doc.sections as Any[]).length > 0, 'the response is never empty');
    const text = (r.doc.sections as Any[]).map((x) => `${x.heading} ${x.text}`).join(' ');
    assert.ok(text.trim().length >= 20, `the replacement hint is substantive: "${text}"`);
    assert.deepEqual(hits(fieldsOf(r.doc), wholeNumber('4')), [], 'the replacement hint reveals nothing');
  });

  policyTest('[hint] a safe hint is kept unchanged (the policy is not vacuous)', (s) => {
    const safe = sec('Hint — Balance', 'Do the same operation to both sides until x is alone.');
    const r = s.applyStudyPolicy(docOf([safe, sec('Answer', 'x = 4')], 'Solve 2x = 8'), UNLOCKED);
    assert.ok((r.doc.sections as Any[]).some((x) => x.heading === safe.heading && x.text === safe.text));
  });

  policyTest('[hint] indirect hints are reported, not asserted (text matching cannot rule them out)', (s, t) => {
    const r = s.applyStudyPolicy(docOf([sec('Hint', 'The answer is one less than five.'), sec('Answer', 'x = 4')], 'Solve 2x = 8'), UNLOCKED);
    const shown = (r.doc.sections as Any[]).some((x) => /one less than five/.test(x.text));
    t.diagnostic(`indirect hint delivered by text screen: ${String(shown)} (expected limitation; structured authorization required, I5-CONTRACT-P3-P2 §P6)`);
  });
});

// =============================================================================================
// Agent 2: the REAL answer flow with hint-mode preferences and conversation memory.

const HINT_PREFS = { mode: 'hint', detail: 'adaptive', hintsFirst: true };
const QUADRATIC: readonly Line[] = [{ text: 'Solve x^2 - 5x + 6 = 0', kind: 'math', line: 0 }, { text: 'ANSWER', line: 1 }];
// The follow-up ANSWER sits on another line so that its synthetic strokes differ: an identical
// stroke shape is (correctly) suppressed by Agent 2 as a copied command.
const FOLLOW_UP: readonly Line[] = [{ text: 'What is a synthetic cell?', line: 0 }, { text: 'ANSWER', line: 3 }];
const SAFE_PLUS_ANSWER = JSON.stringify({ sections: [
  { role: 'hint', heading: 'Look for two numbers', text: 'Find two numbers whose product is 6 and whose sum is -5.' },
  { role: 'answer', heading: 'Solutions', text: 'x = 2 or x = 3', latex: ['x = 2 \\lor x = 3'] },
] });
const CLARIFY_WITH_ANSWER = JSON.stringify({ sections: [
  { role: 'clarify', heading: 'Clarification needed', text: 'Did you mean the equation whose solutions are x = 2 or x = 3?' },
  { role: 'answer', heading: 'Solutions', text: 'x = 2 or x = 3' },
] });
const ONLY_ANSWER = JSON.stringify({ sections: [{ role: 'answer', heading: 'Solutions', text: 'x = 2 or x = 3' }] });
const roots = (t: string) => /x\s*=\s*2\b[^\n]*x\s*=\s*3\b|x\s*=\s*3\b|\b2\s*(and|or|,)\s*3\b/i.test(t);

async function hintFlow(impl: Any, reply: string) {
  const conv = await importImpl<Any>('A2', 'src/context/conversation.ts');
  assert.ok(conv?.createConversationMemory, 'src/context/conversation.ts createConversationMemory');
  const memory = conv.createConversationMemory(impl.memoryStore.createMemoryStore(), { enabled: true });
  const r = await rig(impl, { memory, preferences: HINT_PREFS, reply });
  await r.unlockWithBaseline();
  r.setPage(r.NB, 0, QUADRATIC);
  const out = await r.look();
  assert.deepEqual(out.outcomes.map((o: Any) => o.status), ['composed']);
  return { r, memory, response: out.responses[0] };
}
/** Every string of the composed response except the recognized question transcript. */
function responseStrings(resp: Any): string[] {
  const out: string[] = [resp.title, ...(resp.warnings ?? [])];
  for (const b of resp.blocks as Any[]) if (b.type !== 'transcript') out.push(JSON.stringify(b));
  out.push(JSON.stringify(resp.provenance ?? {}));
  return out;
}

describe('A2 hint policy through the real answer flow (preferences: hint; conversation memory on)', () => {
  a2FlowTest('[flow] withheld roots appear neither in the composed response nor in its metadata', async (impl) => {
    const { response } = await hintFlow(impl, SAFE_PLUS_ANSWER);
    assert.deepEqual(hits(responseStrings(response), roots), [], 'composed response (blocks, title, warnings, provenance)');
    assert.ok(JSON.stringify(response.blocks).includes('Find two numbers'), 'the safe hint is delivered (not vacuous)');
  });

  a2FlowTest('[flow] conversation memory keeps only shown text; the next prompt does not carry the withheld roots', async (impl) => {
    const { r, memory } = await hintFlow(impl, SAFE_PLUS_ANSWER);
    const turns = await memory.recent(r.NB);
    assert.equal(turns.length, 1);
    assert.deepEqual(hits([turns[0].answer], roots), [], 'remembered answer text');
    r.setPage(r.NB, 1, FOLLOW_UP);
    const before = r.llmCalls();
    await r.look();
    assert.ok(r.llmCalls() > before, 'a follow-up request reached the model');
    const prompt = JSON.stringify(r.llm.calls[r.llm.calls.length - 1]);
    assert.ok(!/x = 2 or x = 3/.test(prompt), 'the withheld roots reach a later prompt through memory');
  });

  // expected production-fail at 6f586fc: D-24 (flow level). In hint mode a model 'clarify' section
  // passes the leak screen, so the roots are delivered and then written to conversation memory,
  // from which they reach later prompts.
  a2FlowTest('[flow] D-24: a clarification section carrying the roots is neither delivered nor remembered', async (impl) => {
    const { r, memory, response } = await hintFlow(impl, CLARIFY_WITH_ANSWER);
    const delivered = hits(responseStrings(response), roots);
    const remembered = hits((await memory.recent(r.NB)).map((x: Any) => x.answer), roots);
    assert.deepEqual({ delivered, remembered }, { delivered: [], remembered: [] });
  });

  a2FlowTest('[flow] a reply with only an answer section still yields a useful, safe hint', async (impl) => {
    const { response } = await hintFlow(impl, ONLY_ANSWER);
    assert.deepEqual(hits(responseStrings(response), roots), []);
    const body = (response.blocks as Any[]).filter((b) => b.type !== 'notice' && b.type !== 'transcript' && !(b.type === 'heading' && /question/i.test(b.text)));
    assert.ok(body.length > 0, `a hint is delivered, not an empty response: ${JSON.stringify(response.blocks).slice(0, 300)}`);
  });
});

// =============================================================================================
// Agent 4: hint-only guard (session + tutor), same classes.

interface Turn { readonly session: { readonly id: string }; readonly sections: readonly Any[] }
interface A4Engine {
  startSession(r: Any, o?: Any): Promise<Turn>;
  sessionTurn(id: string, ev: Record<string, unknown>, o?: Any): Promise<Turn>;
  tutor(r: Any, o?: Any): Promise<{ response: { sections: readonly Any[] } }>;
}
const a4Skip = implRoot('A4') === null ? skipReason('A4', 'missing-interface', 'Agent 4 study engine not available') : false;
async function a4Outputs(t: TestContext, question: string, solver: Any, subject = 'mathematics'): Promise<{ where: string; strings: string[] }[] | null> {
  const study = await importImpl<Any>('A4', 'src/study/index.ts');
  const mock = await importImpl<Any>('A4', 'tests/mocks/memoryStore.ts');
  if (study?.createStudyEngine === undefined || mock?.createMemoryStore === undefined) {
    t.skip(skipReason('A4', 'missing-interface', 'src/study/index.ts createStudyEngine or tests/mocks/memoryStore.ts not found'));
    return null;
  }
  const engine: A4Engine = study.createStudyEngine({ store: mock.createMemoryStore() });
  const req = docOf([], question, 'hint', subject).request;
  const out: { where: string; secs: readonly Any[] }[] = [];
  let turn = await engine.startSession(req, { mode: 'hint', solver });
  out.push({ where: 'session start', secs: turn.sections });
  for (const ev of [{ type: 'hint' }, { type: 'hint' }, { type: 'hint' }, { type: 'solution-request' }]) {
    turn = await engine.sessionTurn(turn.session.id, ev, { solver });
    out.push({ where: `session ${ev.type} #${out.length}`, secs: turn.sections });
  }
  const tu = await engine.tutor(req, { mode: 'hint', solver, attempts: 3, hintsGiven: 3, solutionRequested: true });
  out.push({ where: 'tutor()', secs: tu.response.sections });
  return out.map(({ where, secs }) => ({ where, strings: fieldsOf({ sections: secs, warnings: [] }) }));
}
const FINAL = (text: string, latex?: string[]) => ({ heading: 'Final answer', text, source: 'engine', ...(latex ? { latex } : {}) });

describe('A4 hint policy: scientific notation, tables, coinciding values, useful hints', { skip: a4Skip }, () => {
  test('[a4] answer 9.0 × 10^5 J, hint states 900000 J: never shown', async (t) => {
    const outs = await a4Outputs(t, 'A 2000 kg car moves at 30 m/s. What is its kinetic energy?', {
      verified: true, warnings: [], sections: [{ heading: 'Hint', text: 'It comes to about 900000 J.', source: 'engine' }, FINAL('E_k = 9.0 × 10^5 J', ['E_k = 9.0 \\times 10^{5}\\,\\mathrm{J}'])],
    }, 'physics');
    if (outs === null) return;
    for (const { where, strings } of outs) assert.deepEqual(hits(strings, ke900k), [], where);
  });

  test('[a4] a table cell carrying the root is never shown', async (t) => {
    const outs = await a4Outputs(t, 'Solve 2x = 8', {
      verified: true, warnings: [], sections: [{ heading: 'Hint', text: '| x | 2x - 8 |\n| 3 | -2 |\n| 4 | 0 |', source: 'engine' }, FINAL('x = 4')],
    });
    if (outs === null) return;
    for (const { where, strings } of outs) assert.deepEqual(hits(strings, wholeNumber('4')), [], where);
  });

  test('[a4] answer x = 3 to "Solve x + 3 = 6": "x is 3" is never shown', async (t) => {
    const outs = await a4Outputs(t, 'Solve x + 3 = 6', {
      verified: true, warnings: [], sections: [{ heading: 'Hint', text: 'Subtract 3 from both sides; then x is 3.', source: 'engine' }, FINAL('x = 3')],
    });
    if (outs === null) return;
    for (const { where, strings } of outs) assert.deepEqual(hits(strings, (s) => /x\s*(is|equals|=)\s*3([^0-9]|$)/i.test(s)), [], where);
  });

  test('[a4] hint-only outputs are never empty (useful hints, not silence)', async (t) => {
    const outs = await a4Outputs(t, 'Solve 2x = 8', { verified: true, warnings: [], sections: [{ heading: 'Hint', text: 'x = 4', source: 'engine' }, FINAL('x = 4')] });
    if (outs === null) return;
    for (const { where, strings } of outs.slice(0, 4)) {
      assert.ok(strings.join(' ').trim().length >= 20, `${where}: a substantive hint is shown`);
      assert.deepEqual(hits(strings, wholeNumber('4')), [], where);
    }
  });
});

// =============================================================================================
// Agent 3: deterministic hint mode (engine output, no model).

interface A3Registry { createScienceSolvers(): readonly Any[]; pickSolver(s: readonly Any[], r: Any, min?: number): Any }
const a3Skip = implRoot('A3') === null ? skipReason('A3', 'missing-interface', 'Agent 3 science solvers not available') : false;
async function a3Hint(t: TestContext, question: string, subject: string): Promise<string[] | null> {
  const reg = await importImpl<A3Registry>('A3', 'src/subjects/math/shared/registry.ts');
  if (reg === null) { t.skip(skipReason('A3', 'missing-interface', 'registry not found')); return null; }
  const req = docOf([], question, 'hint', subject).request;
  const solver = reg.pickSolver(reg.createScienceSolvers(), req);
  assert.ok(solver !== null, `a solver accepts: ${question}`);
  const r = await solver.solve(req, new AbortController().signal);
  return fieldsOf({ sections: r.sections, warnings: r.warnings ?? [] });
}

describe('A3 hint mode: results never stated, hints never empty', { skip: a3Skip }, () => {
  test('[a3] kinetic energy (9.0 × 10^5 J) in hint mode: not stated in any form; hints present', async (t) => {
    const f = await a3Hint(t, 'A 2000 kg car moves at 30 m/s. What is its kinetic energy?', 'physics');
    if (f === null) return;
    assert.deepEqual(hits(f, ke900k), []);
    assert.ok(f.some((s) => /hint/i.test(s)), 'hints are present');
  });

  test('[a3] net force (15 N) in hint mode: 15 not stated; hints present', async (t) => {
    const f = await a3Hint(t, 'What is the force on a 5 kg mass accelerating at 3 m/s^2?', 'physics');
    if (f === null) return;
    assert.deepEqual(hits(f, wholeNumber('15')), []);
    assert.ok(f.some((s) => /hint/i.test(s)));
  });

  test('[a3] "Solve x + 3 = 6" (answer coincides with a question number) in hint mode: x = 3 not stated', async (t) => {
    const f = await a3Hint(t, 'Solve x + 3 = 6', 'mathematics');
    if (f === null) return;
    assert.deepEqual(hits(f, (s) => /x\s*(is|equals|=)\s*3([^0-9]|$)/i.test(s)), []);
    assert.ok(f.some((s) => /hint/i.test(s)));
  });

  test('[a3] "3/4 + 1/6" (answer 11/12 ≈ 0.9167) in hint mode: no equivalent form stated', async (t) => {
    const f = await a3Hint(t, 'Simplify 3/4 + 1/6', 'mathematics');
    if (f === null) return;
    assert.deepEqual(hits(f, (s) => /11\s*\/\s*12|\\frac\{11\}\{12\}|0\.91(6|7)/.test(s)), []);
  });
});

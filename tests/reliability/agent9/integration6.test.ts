// R9.6 E: integration against Agent 3's latest reasoning engine (R2–R5, c6ecef8) and Agent 4's latest
// study engine (integration batch, 19f7942).
//
// REAL: A2 activation, context extraction, answer flow and composition; A3 maths and physics solvers (live,
//       not the results Agent 4 recorded at bdbf998); A4 createStudyEngine.tutor.
// MOCK: synthetic recognizer (scripted lines; it reads no ink), device, model (one scripted explanation),
//       upload port, in-memory store. Agent 4 receives the AnswerRequest Agent 2's flow actually built and
//       the SolverResult Agent 3 actually returned, captured by a recording pass-through solver.
// Synthetic data only. Note: Agent 2's flow calls only practiceExam from Agent 4, so section B is a
// contract check between live components, not a path the first version runs (Agent 5 I8).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { defect, load, needs } from './support.ts';
import { scriptedLlm, scriptedUploadPort } from './faults.ts';
import { A2_MODULES, a2, harness } from './harness.ts';

const SOLVERS = ['src/subjects/math/solver.ts', 'src/subjects/physics/solver.ts'];
const STUDY = 'src/study/index.ts';
const MOCKS = ['tests/mocks/memoryStore.ts', 'tests/mocks/mockDevice.ts'];
const NEEDS = [...A2_MODULES, ...SOLVERS, ...MOCKS];
const ok = needs(...NEEDS).skip === undefined;
const [M, P] = ok ? await Promise.all(SOLVERS.map((m) => load<any>(m))) : [];
const REPLY = JSON.stringify({ sections: [{ role: 'explanation', heading: 'Explanation', text: 'An explanation.' }] });
type L = { text: string; kind?: 'math' | 'text'; line?: number };

function recording(inner: any, seen: any[]) {
  return { subject: inner.subject, canHandle: (r: any) => inner.canHandle(r), async solve(r: any, s: AbortSignal) { const out = await inner.solve(r, s); seen.push({ request: r, result: out }); return out; } };
}
/** Question lines + ANSWER through A2's flow with live A3 solvers. */
async function ask(lines: L[]) {
  const seen: any[] = [];
  const llm = scriptedLlm([REPLY]);
  const h = await harness({ solvers: [recording(M.createMathSolver(), seen), recording(P.createPhysicsSolver(), seen)], llm, port: scriptedUploadPort(['ok']) });
  h.setPage(h.nbA, 0, [...lines.map((l, i) => ({ line: i, ...l })), { text: 'ANSWER', line: lines.length + 1 }] as any, JSON.stringify(lines));
  const r = await h.handle(h.nbA);
  const text = r.responses[0] === undefined ? '' : a2.COMPOSE.renderPlainText(r.responses[0]) as string;
  return { r, text, seen };
}
const section = (text: string, heading: string) => (text.split(`## ${heading}`)[1] ?? '').split('\n## ')[0]!.replace(/\s+/g, ' ').trim();

describe('R9.6 E-A: Agent 3 R2–R5 fixes hold through the integrated flow', { skip: ok ? undefined : needs(...NEEDS).skip }, () => {
  test('a student\'s wrong working is checked as their claim, never re-solved (D-R3-1, D-R3-2)', async () => {
    for (const [q, work] of [['Evaluate 3/4 + 1/6', '3/4 + 1/6 = 4/10'], ['Expand (x + 3)^2', '(x + 3)^2 = x^2 + 9']]) {
      const { text } = await ask([{ text: q }, { text: work }]);
      assert.match(section(text, 'Check of your work'), /mistake in your work.*verified error/, `${q}: the error is not reported`);
      assert.doesNotMatch(text, /no solution|x = 0\b/, `${q}: the work line was solved as a new question`);
      assert.doesNotMatch(section(text, 'Check of your work'), /^\(Verified by the calculation engine\)/, `${q}: a work check labelled as a verified answer`);
    }
  });

  test('values given on their own line are substituted (D-R3-3): "Evaluate 2x + 3" with "x = 4" → 11, verified', async () => {
    const { text } = await ask([{ text: 'Evaluate 2x + 3' }, { text: 'x = 4' }]);
    assert.equal(section(text, 'Final answer'), '(Verified by the calculation engine) 11');
  });

  test('recognized LaTeX exponents: braced 2^{23} → 8388608 verified; unbraced 2^23 asks, quoting both readings (R2)', async () => {
    assert.equal(section((await ask([{ text: '2^{23}', kind: 'math' }])).text, 'Final answer'), '(Verified by the calculation engine) 8388608');
    const unbraced = (await ask([{ text: '2^23', kind: 'math' }])).text;
    assert.match(section(unbraced, 'Needs clarification'), /2\^\{23\}.*2\^\{2\}/);
    assert.doesNotMatch(unbraced, /## Final answer/);
  });

  test('exact answers are not labelled approximate (R5): x = 4 and x = 1/4', async () => {
    for (const q of ['2x + 3 = 11', 'Solve 4x = 1']) {
      const { text } = await ask([{ text: q, kind: 'math' }]);
      assert.match(section(text, 'Final answer'), /^\(Verified by the calculation engine\) x = (4|1\/4)$/);
      assert.doesNotMatch(section(text, 'About this answer'), /approximate/, `${q}: exact answer called approximate`);
    }
  });

  test('a physics question written as text, or split from its givens, is answered F = 6.0 N, verified', async () => {
    for (const lines of [[{ text: 'A 2 kg mass accelerates at 3 m/s^{2}. Find the force.' }], [{ text: 'Find the force F' }, { text: 'm = 2 kg, a = 3 m/s^{2}', kind: 'math' as const }]]) {
      assert.equal(section((await ask(lines)).text, 'Final answer'), '(Verified by the calculation engine) F = 6.0 N', JSON.stringify(lines));
    }
  });

  test('R9-P01: a one-line physics question in a maths block ("m = 2 kg, a = 3 m/s^{2}. Find F") is answered, not refused as unreadable maths', defect('R9-P01', ...NEEDS), async () => {
    // At A2 a7070af + A3 c6ecef8: routed to maths, "Not supported … a symbol that is not supported". Safe (nothing
    // invented) but the message is wrong for the student, and the question is answerable (see the test above).
    const { text } = await ask([{ text: 'm = 2 kg, a = 3 m/s^{2}. Find F', kind: 'math' }]);
    assert.equal(section(text, 'Final answer'), '(Verified by the calculation engine) F = 6.0 N');
  });
});

describe('R9.6 E-B: live Agent 3 results through Agent 4\'s study modes (request built by Agent 2\'s flow)', { skip: ok && needs(STUDY).skip === undefined ? undefined : 'needs A2, A3 and A4' }, () => {
  const CASES: Array<[string, L[], RegExp]> = [
    ['linear', [{ text: '2x + 3 = 11', kind: 'math' }], /x\s*=\s*4\b/],
    ['quadratic', [{ text: 'Solve x^2 - 5x + 6 = 0' }], /x\s*=\s*2\s*or\s*x\s*=\s*3/],
    ['force', [{ text: 'A 2 kg mass accelerates at 3 m/s^2. Find the force.' }], /6(\.0)?\s*N\b/],
  ];
  const tutor = async (request: any, result: any, mode: string, examRestricted: boolean | 'omit' = false) => {
    const S = (await load<any>(STUDY))!;
    const store = (await load<any>('tests/mocks/memoryStore.ts'))!.createMemoryStore();
    const e = S.createStudyEngine({ store, clock: S.fixedClock('2026-12-15T10:00:00Z') });
    // A4 5bbe1e6 (Agent 6 S9-X1): a full solution needs examRestricted === false; an omitted state counts as an
    // exam. These cases are outside an exam, so the helper says so explicitly ('omit' leaves it out).
    const exam = examRestricted === 'omit' ? {} : { examRestricted };
    const r = await e.tutor({ ...request, mode }, { mode, solver: result, signal: new AbortController().signal, ...exam });
    return { r, text: r.response.sections.map((s: any) => `${s.heading}\n${s.text}`).join('\n'), store, S };
  };

  test('instant shows Agent 3\'s verified answer; hint and tutor never contain it', async () => {
    for (const [name, lines, answer] of CASES) {
      const { seen } = await ask(lines);
      const { request, result } = seen[0];
      const instant = await tutor(request, result, 'instant');
      assert.deepEqual([instant.r.response.revealedAnswer, instant.r.response.verified], [true, true], name);
      assert.match(instant.text, answer, `${name}: instant does not show the answer`);
      for (const mode of ['hint', 'tutor']) {
        const t = await tutor(request, result, mode);
        assert.equal(t.r.response.revealedAnswer, false, `${name} ${mode}`);
        assert.doesNotMatch(t.text, answer, `${name} ${mode}: the answer leaked`);
      }
    }
  });

  test('exam state fails closed (A4 5bbe1e6, S9-X1): omitted or true, instant mode never reveals the verified answer', async () => {
    for (const [name, lines, answer] of CASES) {
      const { seen } = await ask(lines);
      for (const exam of ['omit', true] as const) {
        const t = await tutor(seen[0].request, seen[0].result, 'instant', exam);
        assert.equal(t.r.response.revealedAnswer, false, `${name} exam=${exam}`);
        assert.doesNotMatch(t.text, answer, `${name} exam=${exam}: the answer was revealed`);
      }
    }
  });

  test('check-my-work on wrong working releases the verified error and withholds the correct value (11/12)', async () => {
    const { seen } = await ask([{ text: 'Evaluate 3/4 + 1/6' }, { text: '3/4 + 1/6 = 4/10' }]);
    const t = await tutor(seen[0].request, seen[0].result, 'check-my-work');
    assert.match(t.text, /mistake/i);
    assert.doesNotMatch(t.text, /11\s*\/\s*12|\\frac\{11\}\{12\}|eleven twelfths/i);
  });

  test('a reading below 0.6 is refused NEEDS_CLARIFICATION before anything reaches learning memory', async () => {
    const { seen } = await ask(CASES[0]![1]);
    const uncertain = { ...seen[0].request, question: seen[0].request.question.map((b: any) => ({ ...b, confidence: 0.5 })) };
    const S = (await load<any>(STUDY))!;
    const store = (await load<any>('tests/mocks/memoryStore.ts'))!.createMemoryStore();
    const e = S.createStudyEngine({ store, clock: S.fixedClock('2026-12-15T10:00:00Z') });
    await e.memory.enable();
    const before = JSON.stringify(await e.memory.events('default'));
    for (const mode of ['hint', 'tutor', 'instant']) {
      await assert.rejects(e.tutor({ ...uncertain, mode }, { mode, solver: seen[0].result, signal: new AbortController().signal }), (err: any) => err?.code === 'NEEDS_CLARIFICATION', mode);
    }
    assert.equal(JSON.stringify(await e.memory.events('default')), before, 'an uncertain reading reached learning memory');
  });

  // R9.6b: verified FIXED at A4 5bbe1e6 (fails at A4 19f7942 with A3 c6ecef8). The mistake and "not presented as
  // an answer" assertions were added on promotion (A4's stated behaviour: the check of the work plus a "No
  // verified answer" section).
  test('R9-S01: instant mode on a checked-work result is never an empty response', needs(...NEEDS, STUDY), async () => {
    // At A4 19f7942: Agent 3 returns a check of the work (no final answer); instant releases no section at all.
    const { seen } = await ask([{ text: 'Evaluate 3/4 + 1/6' }, { text: '3/4 + 1/6 = 4/10' }]);
    const t = await tutor(seen[0].request, seen[0].result, 'instant');
    console.log(`# R9-S01 instant on checked work: ${JSON.stringify(t.r.response.sections.map((x: any) => x.heading))} revealedAnswer=${t.r.response.revealedAnswer} verified=${t.r.response.verified}`);
    assert.ok(t.r.response.sections.length > 0, 'empty response');
    assert.match(t.text, /mistake|not correct|incorrect|error/i, 'the check of the work is not shown');
    assert.notEqual(t.r.response.revealedAnswer && t.r.response.verified, true, 'a checked-work result was presented as a verified answer');
  });
});

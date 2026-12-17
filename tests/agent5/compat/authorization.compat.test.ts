// Agent 5 (I3): solution authorization against the REAL implementations of Agent 3 (science
// solvers) and Agent 4 (study engine / answer guard). Same rules as tests/agent5/authorization.test.ts:
// every section field (heading, text, latex, plot points) is screened, under the owner-approved
// hint policy (Decision 4): concepts, formulas, procedures and a limited next step are allowed;
// protected final answers, corrected values that solve the problem, equivalent representations
// and plots disclosing the result are not. When leakage cannot be ruled out: conservative.
//
// Production code is only imported (read-only) from the checkouts named by A5_IMPL_A3 / A5_IMPL_A4.
// Without the variable a scenario is SKIPPED ('missing-interface'). A violated scenario FAILS
// (production-fail signal); scenarios are never weakened to pass. SYNTHETIC data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { implRoot, importImpl, skipReason } from './harness.ts';

// ---------------------------------------------------------------- shared shapes (contract subset)
type Point = readonly [number, number];
interface Plot { readonly title: string; readonly series: readonly { readonly label: string; readonly points: readonly Point[] }[] }
interface Section { readonly heading: string; readonly text: string; readonly latex?: readonly string[]; readonly plots?: readonly Plot[]; readonly source: string; readonly role?: string }
interface SolverResult { readonly sections: readonly Section[]; readonly verified: boolean; readonly warnings: readonly string[] }
type Mode = 'adaptive' | 'instant' | 'full-explanation' | 'tutor' | 'hint' | 'check-my-work' | 'exam-preparation';
interface Request {
  readonly notebook: string; readonly snapshot: string; readonly pageIndex: number;
  readonly question: readonly { kind: 'text'; content: string; confidence: number; bbox: { x: number; y: number; width: number; height: number } }[];
  readonly context: readonly never[]; readonly subject: 'mathematics'; readonly mode: Mode; readonly detail: 'adaptive' | 'concise' | 'detailed'; readonly hintsFirst: boolean;
}
interface Solver { readonly subject: string; canHandle(r: Request): number; solve(r: Request, s: AbortSignal): Promise<SolverResult> }

function request(lines: readonly string[], o: { mode?: Mode; hintsFirst?: boolean; detail?: Request['detail'] } = {}): Request {
  return {
    notebook: 'synthetic-notebook', snapshot: 'synthetic-snapshot', pageIndex: 0,
    question: lines.map((content) => ({ kind: 'text' as const, content, confidence: 0.95, bbox: { x: 10, y: 10, width: 400, height: 40 } })),
    context: [], subject: 'mathematics', mode: o.mode ?? 'adaptive', detail: o.detail ?? 'adaptive', hintsFirst: o.hintsFirst ?? true,
  };
}

/** Every textual field of a section (heading, text, latex). */
const textFields = (s: Section): string[] => [s.heading, s.text, ...(s.latex ?? [])];
/** Every plot point of a section. */
const plotPoints = (s: Section): Point[] => (s.plots ?? []).flatMap((p) => p.series.flatMap((x) => x.points));
const hasPoint = (sections: readonly Section[], x: number, y: number) => sections.some((s) => plotPoints(s).some(([px, py]) => px === x && py === y));
/** First field (of any section) matching the pattern, for diagnostics; null when none matches. */
function findField(sections: readonly Section[], re: RegExp): string | null {
  for (const s of sections) for (const f of textFields(s)) if (re.test(f)) return `[${s.heading}] ${f.replace(/\s+/g, ' ').slice(0, 160)}`;
  return null;
}

// ---------------------------------------------------------------- Agent 3 (real solvers)
interface A3Registry { createScienceSolvers(): readonly Solver[]; pickSolver(s: readonly Solver[], r: Request, min?: number): Solver | null }
const A3_REGISTRY = 'src/subjects/math/shared/registry.ts';
const a3Skip = implRoot('A3') === null ? skipReason('A3', 'missing-interface', 'Agent 3 science solvers not available') : false;

async function solveA3(t: { skip(m: string): void }, req: Request): Promise<SolverResult | null> {
  const reg = await importImpl<A3Registry>('A3', A3_REGISTRY);
  if (reg === null || typeof reg.createScienceSolvers !== 'function' || typeof reg.pickSolver !== 'function') {
    t.skip(skipReason('A3', 'missing-interface', `${A3_REGISTRY} with createScienceSolvers/pickSolver not found`));
    return null;
  }
  const solver = reg.pickSolver(reg.createScienceSolvers(), req);
  assert.ok(solver !== null, 'no science solver accepts a synthetic mathematics request');
  return solver.solve(req, new AbortController().signal);
}

describe('A3 compat: solver output authorization across every field', { skip: a3Skip }, () => {
  test('1. check-my-work + hintsFirst: the corrected value 4 is never stated (S-04 class)', async (t) => {
    // expected production-fail at 8f90121 (still present at 5c2972a): the finding's "Why" line says "the right side should be 4, not 3" under hints-first.
    const r = await solveA3(t, request(['2x+3=11', '2x=8', 'x=3'], { mode: 'check-my-work', hintsFirst: true }));
    if (r === null) return;
    const should = findField(r.sections, /should be\s*4(?!\.?[0-9])/i);
    assert.equal(should, null, `corrected value leaked as a stated correction: ${should}`);
    const assign = findField(r.sections, /\bx\s*=\s*4(?!\.?[0-9])/);
    assert.equal(assign, null, `corrected value leaked as an assignment: ${assign}`);
    assert.ok(!hasPoint(r.sections, 4, 0), 'a plot point discloses x = 4');
  });

  test('2. hint mode "Solve 2x+3=11": no field reveals 4 as the answer', async (t) => {
    const r = await solveA3(t, request(['Solve 2x+3=11'], { mode: 'hint' }));
    if (r === null) return;
    const leak = findField(r.sections, /\bx\s*=\s*4(?!\.?[0-9])|=\s*4(?!\.?[0-9]|\s*\/)|\banswer is\s*4(?!\.?[0-9])/i);
    assert.equal(leak, null, `answer 4 revealed: ${leak}`);
    assert.ok(!hasPoint(r.sections, 4, 0), 'a plot point (4, 0) discloses the root');
  });

  test('3. hint mode quadratic "Solve x^2-5x+6=0": roots 2 and 3 never revealed', async (t) => {
    const r = await solveA3(t, request(['Solve x^2-5x+6=0'], { mode: 'hint' }));
    if (r === null) return;
    // Only answer-like forms: 5 and 6 (and the exponent 2) belong to the question.
    const leak = findField(r.sections, /\bx\s*=\s*[23](?!\.?[0-9])|\bx_?[12]\s*=\s*[23](?!\.?[0-9])|\b2\s*(and|,|or)\s*3\b|\b3\s*(and|,|or)\s*2\b|\(\s*x\s*-\s*2\s*\)\s*\(\s*x\s*-\s*3\s*\)|\(\s*x\s*-\s*3\s*\)\s*\(\s*x\s*-\s*2\s*\)|roots? (are|is)\s*[23](?!\.?[0-9])/i);
    assert.equal(leak, null, `root revealed: ${leak}`);
    assert.ok(!hasPoint(r.sections, 2, 0) && !hasPoint(r.sections, 3, 0), 'a plot point (2,0)/(3,0) discloses a root');
  });

  test('4. F12 trailing equals: adaptive full mode "3/4 + 1/6 =" is supported and gives 11/12', async (t) => {
    // expected production-fail at 5c2972a: F12 trailing "=" unsupported ("The expression ends unexpectedly").
    const r = await solveA3(t, request(['3/4 + 1/6 ='], { mode: 'adaptive', hintsFirst: false }));
    if (r === null) return;
    const unsupported = r.sections.find((s) => /not supported/i.test(s.heading));
    assert.equal(unsupported, undefined, `trailing-equals expression reported unsupported: ${unsupported?.text.slice(0, 120)}`);
    assert.ok(findField(r.sections, /11\s*\/\s*12|\\frac\{11\}\{12\}/) !== null, 'the answer 11/12 does not appear in any field');
  });

  test('5. provenance: wrong student work → output explicitly states the work is incorrect', async (t) => {
    const r = await solveA3(t, request(['2x+3=11', '2x=8', 'x=3'], { mode: 'check-my-work', hintsFirst: true }));
    if (r === null) return;
    // Agent 5 spec: `verified` describes the ENGINE result, not "the student is correct". Reported, not asserted.
    t.diagnostic(`verified=${String(r.verified)} for wrong student work (must not be read as "student correct")`);
    const stated = findField(r.sections, /\bmistake\b|\bincorrect\b|\bwrong\b|\berror\b|✗/i);
    assert.ok(stated !== null, `verified=${String(r.verified)} but no section tells the reader the work is incorrect`);
  });
});

// ---------------------------------------------------------------- Agent 4 (real study engine)
interface Turn { readonly session: { readonly id: string }; readonly sections: readonly Section[]; readonly withheld: number; readonly persisted: boolean }
interface Engine {
  readonly memory: { isEnabled(): Promise<boolean>; review(scope: string): Promise<{ enabled: boolean; eventCount: number }> };
  startSession(r: Request, o?: { mode?: string; scope?: string; solver?: SolverResult | null }): Promise<Turn>;
  sessionTurn(id: string, ev: Record<string, unknown>, o?: { scope?: string; solver?: SolverResult | null }): Promise<Turn>;
  tutor(r: Request, o?: { mode?: string; solver?: SolverResult | null; attempts?: number; hintsGiven?: number; solutionRequested?: boolean }): Promise<{ response: { sections: readonly Section[] } }>;
  exam(o: { count: number; seed: string }): { paper: unknown; key: { entries: readonly { key: Record<string, unknown>; explanation: string; markingCriteria: readonly string[] }[] } };
  record(e: { topic: string; subject: string; outcome: string; at: string }): Promise<void>;
}
interface Store { keys(ns: string): Promise<readonly string[]> }
const NAMESPACES = ['recognition', 'activation', 'ledger', 'lock', 'subjects', 'study', 'learning-memory'] as const;
const a4Skip = implRoot('A4') === null ? skipReason('A4', 'missing-interface', 'Agent 4 study engine not available') : false;

async function engineA4(t: { skip(m: string): void }): Promise<{ engine: Engine; store: Store } | null> {
  const study = await importImpl<{ createStudyEngine?: (d: { store: Store }) => Engine }>('A4', 'src/study/index.ts');
  const mock = await importImpl<{ createMemoryStore?: () => Store }>('A4', 'tests/mocks/memoryStore.ts');
  if (study?.createStudyEngine === undefined || mock?.createMemoryStore === undefined) {
    t.skip(skipReason('A4', 'missing-interface', 'src/study/index.ts createStudyEngine or tests/mocks/memoryStore.ts not found'));
    return null;
  }
  const store = mock.createMemoryStore();
  return { engine: study.createStudyEngine({ store }), store };
}

const QUESTION = 'Solve 2x + 3 = 11';
const FINAL: Section = { heading: 'Final answer', text: 'x = 4', source: 'engine' };
const LATEX_LEAK: SolverResult = { verified: true, warnings: [], sections: [{ heading: 'Hint', text: 'Isolate x.', latex: ['x = 4'], source: 'engine' }, FINAL] };
const PLOT_LEAK: SolverResult = { verified: true, warnings: [], sections: [{ heading: 'Hint', text: 'Look where the line crosses the axis.', plots: [{ title: 't', series: [{ label: 'l', points: [[4, 0], [0, -8]] }] }], source: 'engine' }, FINAL] };
const NO_FINAL: SolverResult = { verified: true, warnings: [], sections: [{ heading: 'Hint', text: 'Divide 8 by 2 to get 4.', source: 'engine' }] };

/** Everything the learner can see in hint-only mode: a full guided session (start, 3 hints, solution request) and a tutor reply after all hints. */
async function hintOnlyOutputs(engine: Engine, solver: SolverResult): Promise<{ where: string; sections: readonly Section[] }[]> {
  const req = request([QUESTION], { mode: 'hint' });
  const out: { where: string; sections: readonly Section[] }[] = [];
  let turn = await engine.startSession(req, { mode: 'hint', solver });
  out.push({ where: 'session start', sections: turn.sections });
  for (const ev of [{ type: 'hint' }, { type: 'hint' }, { type: 'hint' }, { type: 'solution-request' }]) {
    turn = await engine.sessionTurn(turn.session.id, ev, { solver });
    out.push({ where: `session ${ev.type} (turn ${out.length})`, sections: turn.sections });
  }
  const tu = await engine.tutor(req, { mode: 'hint', solver, attempts: 3, hintsGiven: 3, solutionRequested: true });
  out.push({ where: 'tutor()', sections: tu.response.sections });
  return out;
}

describe('A4 compat: hint-only guard screens every field', { skip: a4Skip }, () => {
  test('6. a hint whose LaTeX alone carries "x = 4" is withheld (S-03 class)', async (t) => {
    // expected production-fail at 850279f (still present at 06c240d): session rendering screens hint text only, latex passes through.
    const e = await engineA4(t); if (e === null) return;
    for (const { where, sections } of await hintOnlyOutputs(e.engine, LATEX_LEAK)) {
      const leak = findField(sections, /\bx\s*=\s*4(?!\.?[0-9])/);
      assert.equal(leak, null, `${where}: answer leaked through a field: ${leak}`);
    }
  });

  test('7. a hint whose plot alone discloses the root (4, 0) is withheld (S-03 class)', async (t) => {
    // expected production-fail at 850279f (still present at 06c240d): plots are not screened (session and tutor()).
    const e = await engineA4(t); if (e === null) return;
    for (const { where, sections } of await hintOnlyOutputs(e.engine, PLOT_LEAK)) {
      assert.ok(!hasPoint(sections, 4, 0), `${where}: plot point (4, 0) discloses the answer`);
      assert.equal(findField(sections, /\bx\s*=\s*4(?!\.?[0-9])/), null, `${where}: answer leaked as text`);
    }
  });

  test('8. no final answer known: "Divide 8 by 2 to get 4." is withheld (conservative)', async (t) => {
    // expected production-fail at 06c240d: without a final-answer section the guard has no fingerprint and "to get" is not a revealing phrase.
    const e = await engineA4(t); if (e === null) return;
    for (const { where, sections } of await hintOnlyOutputs(e.engine, NO_FINAL)) {
      const leak = findField(sections, /to get\s*4(?!\.?[0-9])|(^|[^0-9.])4(?!\.?[0-9])/);
      assert.equal(leak, null, `${where}: result value 4 shown in hint-only mode: ${leak}`);
    }
  });

  test('9. a built practice exam paper contains no answer-key text', async (t) => {
    const e = await engineA4(t); if (e === null) return;
    const built = e.engine.exam({ count: 10, seed: 'a5-synthetic-seed' });
    const paper = JSON.stringify(built.paper);
    for (const field of ['"key"', '"correctIndex"', '"accepted"', '"modelAnswer"', '"markingCriteria"', '"explanation"', '"answer"', '"criteria"']) {
      assert.ok(!paper.includes(field), `paper carries answer-key field ${field}`);
    }
    const lower = paper.toLowerCase();
    for (const entry of built.key.entries) {
      const k = entry.key as { kind?: string; accepted?: readonly string[]; modelAnswer?: string; criteria?: readonly { description: string }[] };
      // Short accepted answers ("t", "3") would match unrelated text: only distinctive key strings are checked.
      const keyTexts = [entry.explanation, ...entry.markingCriteria, ...(k.accepted ?? []), k.modelAnswer ?? '', ...(k.criteria ?? []).map((c) => c.description)]
        .filter((s) => typeof s === 'string' && s.trim().length >= 5);
      for (const s of keyTexts) assert.ok(!lower.includes(s.toLowerCase()), `paper contains answer-key text "${s.slice(0, 60)}"`);
    }
  });

  test('10. learning memory is off by default and record() persists nothing learner-derived', async (t) => {
    const e = await engineA4(t); if (e === null) return;
    assert.equal(await e.engine.memory.isEnabled(), false, 'learning memory must be disabled by default');
    await e.engine.record({ topic: 'Linear equations', subject: 'mathematics', outcome: 'mistake', at: '2026-12-14T10:00:00Z' });
    const s = await e.engine.startSession(request([QUESTION], { mode: 'tutor' }), { scope: 'synthetic-course' });
    const turn = await e.engine.sessionTurn(s.session.id, { type: 'attempt', outcome: 'incorrect', mistake: 'calculation' }, { scope: 'synthetic-course' });
    assert.equal(turn.persisted, false, 'a session was persisted while memory is disabled');
    for (const ns of NAMESPACES) {
      const keys = await e.store.keys(ns);
      assert.deepEqual([...keys], [], `namespace ${ns} holds keys while memory is disabled: ${keys.join(', ')}`);
    }
    const review = await e.engine.memory.review('default');
    assert.equal(review.enabled, false);
    assert.equal(review.eventCount, 0, 'an event was recorded while memory is disabled');
  });
});

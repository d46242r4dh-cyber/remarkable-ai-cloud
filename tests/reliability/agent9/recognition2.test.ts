// Agent 9 R9.2 I: recognition and context failures, injected with MOCK recognizers only, checked at the
// student-visible end of the integrated flow. The rule under test: uncertain or incomplete recognition
// never silently becomes a confident answer. Agent 2's ensemble unit tests (merge, conflict capping,
// per-region timeouts, bounds) are not repeated; here the same conditions are followed through
// context → chatbot → solvers → composer. Requires A2 @ 6f586fc and A3 @ 8cf7f09. Synthetic only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { defect, load, needs } from './support.ts';
import { scriptedLlm } from './faults.ts';
import { A2_MODULES, a2, harness } from './harness.ts';

const SOLVERS = ['src/subjects/math/solver.ts', 'src/subjects/physics/solver.ts'];
const [M, P] = await Promise.all(SOLVERS.map((s) => load<any>(s)));
const NEEDS = [...A2_MODULES, ...SOLVERS, 'tests/mocks/memoryStore.ts', 'tests/mocks/mockDevice.ts'];
const reply = JSON.stringify({ sections: [{ role: 'explanation', heading: 'Explanation', text: 'MODEL TEXT.' }] });
type L = { text: string; line?: number; x?: number; confidence?: number; kind?: string };
const VERIFIED = 'Verified by the calculation engine';
const CLARIFY = /## (Please clarify your question|Could not read the question)/;

async function page(lines: L[], o: { mode?: string; hintsFirst?: boolean; recognizer?: any; signal?: AbortSignal } = {}) {
  const llm = scriptedLlm([reply, reply, reply]);
  const h = await harness({
    solvers: [M.createMathSolver(), P.createPhysicsSolver()], llm,
    ...(o.mode === undefined ? {} : { preferences: { mode: o.mode, detail: 'adaptive', hintsFirst: o.hintsFirst ?? false } }),
    ...(o.recognizer === undefined ? {} : { recognizer: o.recognizer }),
  });
  h.setPage(h.nbA, 0, lines as any);
  const r = await h.handle(h.nbA, o.signal);
  const resp = r.responses[0];
  const out = resp === undefined ? '' : (a2.COMPOSE.renderPlainText(resp) as string);
  return { h, r, resp, out, llmCalls: (llm as any).calls.length as number };
}
const ans = (n: number) => ({ text: 'ANSWER', line: n });
/** Nothing confident: no engine-verified answer section, and the document is not verified. */
function noConfidentAnswer(x: { resp: any; out: string }, label: string) {
  assert.ok(x.resp !== undefined, `${label}: a response explains the outcome`);
  assert.equal(x.resp.provenance.verified, false, `${label}: verified`);
  // R9.4 follow-up (test oracle, not product): A2 e4d0044 (S6-E07b/c) renames a plain "Answer" heading to
  // "Final answer". Both are matched here and below, or this negative check would pass without checking anything.
  assert.doesNotMatch(x.out, /## (?:Final answer|Answer)\n\s+\(Verified by the calculation engine\)/, `${label}: an engine answer was presented`);
}

describe('R9.2 I: uncertain recognition never becomes a confident answer (synthetic blocks)', needs(...NEEDS), () => {
  test('an unreadable region in the question: clarification, no model call', async () => {
    const x = await page([{ text: 'Solve for x:', line: 0 }, { text: '[unreadable]', kind: 'math', confidence: 0, line: 1 }, ans(2)]);
    noConfidentAnswer(x, 'unreadable');
    assert.match(x.out, CLARIFY);
    assert.equal(x.llmCalls, 0);
  });

  test('a conflicting reading (capped at 0.5) or a low-confidence given value: clarification, no number', async () => {
    for (const lines of [
      [{ text: 'Solve 2x + 3 = 11', line: 0, confidence: 0.5 }, ans(1)],
      [{ text: 'A 5.0 kg cart accelerates at 2.0 m/s^2.', line: 0, confidence: 0.4 }, { text: 'What is the net force?', line: 1 }, ans(2)],
    ]) {
      const x = await page(lines);
      noConfidentAnswer(x, lines[0]!.text);
      assert.match(x.out, CLARIFY);
      assert.doesNotMatch(x.out, /x = 4|10 N/);
    }
  });

  test('missing symbols ("2x + = 11", "x^ = 9"): nothing is invented', async () => {
    for (const q of ['Solve 2x + = 11', 'Solve x^ = 9']) noConfidentAnswer(await page([{ text: q, line: 0 }, ans(1)]), q);
  });

  test('a crossed-out question is ignored; the remaining question is answered', async () => {
    const x = await page([{ text: '~~Solve 2x = 10~~', line: 0 }, { text: 'Solve 3x = 12', line: 1 }, ans(2)]);
    assert.match(x.out, /## (?:Final answer|Answer)\n.*\nx = 4\b/);
    assert.doesNotMatch(x.out, /x = 5\b/);
  });

  test('two different values for one variable: clarification, neither value is used', async () => {
    const x = await page([{ text: 'm = 5 kg', line: 0 }, { text: 'm = 2 kg', line: 1 }, { text: 'a = 3 m/s^2. Find the net force.', line: 2 }, ans(3)]);
    noConfidentAnswer(x, 'conflicting m');
    assert.match(x.out, /"m" has more than one value/);
    assert.doesNotMatch(x.out, /15 N|6 N/);
  });

  test('references that cannot be resolved (previous page, diagram) ask instead of guessing', async () => {
    for (const q of ['Using the answer on the previous page, find y.', 'Using the diagram, find the angle x.']) {
      const x = await page([{ text: q, line: 0 }, ans(1)]);
      noConfidentAnswer(x, q);
      assert.match(x.out, CLARIFY, q);
    }
  });

  test('an ambiguous request with nothing to work on ("Solve it.") produces no answer', async () => {
    noConfidentAnswer(await page([{ text: 'Solve it.', line: 0 }, ans(1)]), 'Solve it.');
  });

  test('R9-C05: in hint and check-my-work modes the clarification is still shown (not an empty page)', defect('R9-C05', ...NEEDS), async () => {
    const cases: [string, L[]][] = [
      ['unreadable', [{ text: 'Solve 2x + 3 = 11', line: 0 }, { text: '[unreadable]', kind: 'math', confidence: 0, line: 1 }, ans(2)]],
      ['conflicting m', [{ text: 'm = 5 kg', line: 0 }, { text: 'm = 2 kg', line: 1 }, { text: 'a = 3 m/s^2. Find the net force.', line: 2 }, ans(3)]],
    ];
    const missing: string[] = [];
    for (const mode of ['hint', 'check-my-work']) for (const [name, lines] of cases) if (!CLARIFY.test((await page(lines, { mode })).out)) missing.push(`${name} in ${mode}`);
    assert.deepEqual(missing, [], 'clarification dropped; the student receives only their question back');
  });

  test('R9-X03: two questions side by side are not merged; the other column is never graded as the student\'s work', defect('R9-X03', ...NEEDS), async () => {
    for (const ansX of [80, 760]) {
      const x = await page([{ text: 'Solve 2x + 3 = 11', line: 0, x: 80 }, { text: 'Solve 5x = 30', line: 0, x: 760 }, { text: 'ANSWER', line: 1, x: ansX }]);
      assert.doesNotMatch(x.out, /Your work:/, `ANSWER at x=${ansX}: a question was treated as working`);
      assert.doesNotMatch(x.out, /There is a mistake in your work/, `ANSWER at x=${ansX}: a proven mistake attributed to the student`);
    }
  });

  test('R9-X04: an unreadable table or diagram (placeholder) is not treated as read content', defect('R9-X04', ...NEEDS), async () => {
    const d = await page([{ text: '[diagram]', kind: 'diagram', confidence: 0.9, line: 0 }, { text: 'Find the angle x in the diagram.', line: 1 }, ans(2)]);
    assert.ok(!d.out.includes(VERIFIED), '"Find the angle x" answered by the engine as "Simplify x", verified');
    const t = await page([{ text: 'Using the table, find the mean height.', line: 0 }, { text: '[table]', kind: 'diagram', confidence: 0.9, line: 1 }, ans(2)]);
    assert.match(t.out, CLARIFY, 'the unreadable table is sent to the model as if it had been read');
  });

  test('R9-X01: "Graph …", "Sketch …" and "Draw the graph of …" are requests to draw, not references to a missing diagram', defect('R9-X01', ...NEEDS), async () => {
    for (const q of ['Graph y = x^2 - 4', 'Sketch y = x^2 - 4', 'Draw the graph of y = x^2']) {
      const x = await page([{ text: q, line: 0 }, ans(1)]);
      assert.doesNotMatch(x.out, /refers to a diagram that could not be found/, q);
      assert.equal(x.resp.provenance.verified, true, `${q}: the engine graph is not reached`);
    }
  });

  test('R9-X02: simultaneous equations are not mistaken for two conflicting definitions of a variable', defect('R9-X02', ...NEEDS), async () => {
    for (const [lines, want] of [[['Solve', 'x + y = 5', 'x - y = 1'], /x = 3, y = 2/], [['Solve', 'x + y = 10', '2x + y = 13'], /x = 3, y = 7/], [['Solve', 'a + b = 7', 'a - b = 3'], /a = 5, b = 2/]] as const) {
      const x = await page([...lines.map((text, line) => ({ text, line })), ans(lines.length)]);
      assert.doesNotMatch(x.out, /has more than one value/, lines.join(' / '));
      assert.match(x.out, want, lines.join(' / '));
    }
  });

  test('R9-X02 control: a system whose equations do not end in "␣y = n" is solved end to end', async () => {
    const x = await page([{ text: 'Solve the simultaneous equations', line: 0 }, { text: '2x + 3y = 12', line: 1 }, { text: 'x - y = 1', line: 2 }, ans(3)]);
    assert.match(x.out, /x = 3, y = 2/);
    assert.equal(x.resp.provenance.verified, true);
  });
});

describe('R9.2 I: Agent 2\'s ensemble over mock region recognizers (integrated)', needs(...NEEDS), () => {
  const ALL = ['writing', 'math', 'table', 'graph', 'diagram'];
  const REC = a2.REC;
  const lineOf = (input: any) => Math.floor((Math.min(...input.strokes.flatMap((s: any) => s.points.map((p: any) => p.y))) - REC.TOP_MARGIN) / REC.LINE_HEIGHT);
  /** A mock region recognizer: `read(line)` gives text, or 'hang' (until aborted), or 'throw'. */
  const rr = (name: string, read: (line: number) => string) => ({
    info: { name, mock: true, input: 'strokes', local: true, regionKinds: ALL },
    async recognizeRegion(input: any, signal: AbortSignal) {
      const t = read(lineOf(input));
      if (t === 'hang') return new Promise((_, rej) => signal.addEventListener('abort', () => rej(new Error('aborted')), { once: true }));
      if (t === 'throw') throw new Error('synthetic region failure');
      return [{ content: t, kind: 'text', confidence: 0.95 }];
    },
  });
  const ensemble = (...recs: any[]) => REC.createEnsembleRecognizer({ recognizers: recs, limits: { regionTimeoutMs: 40, totalTimeoutMs: 5_000 } });
  const lines = (qs: string[]) => [...qs.map((text, line) => ({ text, line })), ans(qs.length)];
  const reading = (qs: string[], over: Record<number, string> = {}) => (l: number) => over[l] ?? (l < qs.length ? qs[l]! : 'ANSWER');

  test('partial timeout: one recognizer hangs on the question; the other reading is used and answered once', async () => {
    const Q = ['Solve 2x + 3 = 11'];
    const x = await page(lines(Q), { recognizer: ensemble(rr('A', reading(Q)), rr('B', reading(Q, { 0: 'hang' }))) });
    assert.equal(x.r.responses.length, 1);
    assert.match(x.out, /## (?:Final answer|Answer)\n.*\nx = 4\b/);
  });

  test('every recognizer fails on the question (timeout and error): clarification, no model call', async () => {
    const Q = ['Solve 2x + 3 = 11'];
    const x = await page(lines(Q), { recognizer: ensemble(rr('A', reading(Q, { 0: 'hang' })), rr('B', reading(Q, { 0: 'throw' }))) });
    noConfidentAnswer(x, 'all failed');
    assert.match(x.out, CLARIFY);
    assert.equal(x.llmCalls, 0);
  });

  test('two recognizers disagree on a number in a MATHS region: conflict, clarification, neither value used', async () => {
    const math = (name: string, t: string) => ({ ...rr(name, () => ''), async recognizeRegion(input: any) { return lineOf(input) === 0 ? [{ content: t, kind: 'math', confidence: 0.95 }] : [{ content: 'ANSWER', kind: 'text', confidence: 0.95 }]; } });
    const x = await page([{ text: '2x + 3 = 11', line: 0 }, ans(1)], { recognizer: ensemble(math('A', '2x + 3 = 11'), math('B', '2x + 8 = 11')) });
    noConfidentAnswer(x, 'conflicting maths');
    assert.doesNotMatch(x.out, /x = 4\b|x = 3\/2/);
  });

  // R9-X05: text regions are merged when ≥ 0.9 similar, even if they differ in a number; agreement then
  // RAISES confidence. Unit-level evidence: mergeCandidates("m = 5.0 kg", "m = 8.0 kg", text) → no
  // conflict, confidence 0.95 → 0.962. Latent until two real region recognizers exist.
  // R9.2 CP6: verified FIXED at A2 43cd500 / A3 d4ac3ea / A4 eedd9f5 (identical test, formerly a todo; fails on older heads).
  test('R9-X05: two recognizers disagree on a number in a TEXT region: neither value is used', needs(...NEEDS), async () => {
    const Q = ['m = 5.0 kg', 'A force of 20 N acts on the mass. Find the acceleration.'];
    const x = await page(lines(Q), { recognizer: ensemble(rr('A', reading(Q)), rr('B', reading(Q, { 0: 'm = 8.0 kg' }))) });
    noConfidentAnswer(x, 'conflicting m');
    assert.doesNotMatch(x.out, /4\.0 m\/s|2\.5 m\/s/);
  });

  // R9.2 CP6: verified FIXED at A2 43cd500 / A3 d4ac3ea / A4 eedd9f5 (identical test, formerly a todo; fails on older heads).
  test('R9-X05 (unit level): readings that differ only in a number are never merged as agreement', needs(...NEEDS), () => {
    for (const [a, b] of [['m = 5.0 kg', 'm = 8.0 kg'], ['The mass is 5 kg.', 'The mass is 8 kg.'], ['Solve 2x + 3 = 11', 'Solve 2x + 8 = 11'], ['speed 12 m/s', 'speed 17 m/s']]) {
      const m = REC.mergeCandidates([{ recognizer: 'A', candidate: { content: a, kind: 'text', confidence: 0.95 } }, { recognizer: 'B', candidate: { content: b, kind: 'text', confidence: 0.95 } }]);
      assert.ok(m.conflict || m.alternatives.length > 0, `"${a}" vs "${b}": merged as agreement (confidence ${m.chosen?.confidence})`);
      assert.ok(m.chosen!.confidence < 0.6, `"${a}" vs "${b}": confidence ${m.chosen!.confidence}`);
    }
  });

  test('cancellation during recognition: nothing reserved, no model call; a later pass answers exactly once', async () => {
    const Q = ['Solve 2x + 3 = 11'];
    let hang = true;
    const rec = ensemble(rr('A', (l) => (hang && l === 0 ? 'hang' : reading(Q)(l))));
    const llm = scriptedLlm([reply, reply]);
    const h = await harness({ solvers: [M.createMathSolver()], llm, recognizer: rec });
    h.setPage(h.nbA, 0, lines(Q) as any);
    const ac = new AbortController();
    setTimeout(() => ac.abort(), 10);
    const first = await h.handle(h.nbA, ac.signal).catch((e: unknown) => ({ thrown: e }));
    assert.ok('thrown' in first || first.responses.length === 0, 'no response from a cancelled pass');
    assert.deepEqual(await h.ledger(['reserved', 'composed', 'delivered', 'failed']), [], 'nothing reserved');
    assert.equal((llm as any).calls.length, 0);
    hang = false;
    const second = await h.handle(h.nbA);
    assert.equal(second.responses.length, 1);
    const third = await h.handle(h.nbA);
    assert.equal(third.responses.length, 0, 'answered exactly once');
  });
});

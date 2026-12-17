// R9.5: independent integration and recognition-reliability verification (Agent 9).
//
// What is REAL here and what is NOT (read before trusting a result):
//   REAL   Agent 1 extraction (src/extraction/pageExtraction.ts), recognition planning and
//          composition (src/recognition/inkRecognition.ts, "route D"); Agent 2 region classification,
//          helper protocol and ensemble ("route H"), activation, context, answer flow, composition and
//          delivery; Agent 3 maths/physics solvers.
//   MOCK   the handwriting ENGINE. Route D: tests/helpers/truthEngine.ts answers with the characters the
//          fixture drew. Route H: a scripted helper transport answers each region with its text. Both are
//          perfect by construction, so NOTHING here measures recognition accuracy (real E2 page: 3.7% as
//          run, 44.4% best experimental, target 90%).
//   MOCK   the device (tests/mocks/mockDevice.ts), the upload port and the language model.
//   GLUE   (test-only, Agent 9) page-unit conversion of A1's reconstructed ink (k = 1404 / 445, as owner
//          decision D1 specifies for A1's future DeviceClient) and, for route D only, `glue()`: commands →
//          an 'ANSWER' block, PDF points → page units, optionally a stand-in confidence.
// Owner decisions (Agent 5 DECISION-REGISTER.md @ 4a39405): D3 route H is the first-version path and route
// D is NOT used; D4 a possible ANSWER below threshold is HELD for PC confirmation, confidence is never
// fabricated and thresholds stay. Route D findings below CONFIRM Agent 2's read-only review (E3b-1/E3b-2,
// OD-P1f-11); they are not new defects.
// Synthetic data only. Run: R9_GLOB=tests/reliability/agent9/integration5.test.ts tools/agent9/overlay.sh <main> <A1> <A2> <A3>
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { defect, live, load, needs } from './support.ts';
import { scriptedLlm, scriptedUploadPort } from './faults.ts';
import { A2_MODULES, Q, a2, harness } from './harness.ts';

const EXTRACT = 'src/extraction/pageExtraction.ts';
const INK = 'src/recognition/inkRecognition.ts';
const FIXTURE = 'tests/fixtures/syntheticHandwriting.ts';
const CORPUS = 'tests/fixtures/syntheticCorpus.ts';
const TRUTH = 'tests/helpers/truthEngine.ts';
const SOLVERS = ['src/subjects/math/solver.ts', 'src/subjects/physics/solver.ts'];
const A1 = [EXTRACT, INK, FIXTURE, CORPUS, TRUTH];
const MOCKS = ['tests/mocks/memoryStore.ts', 'tests/mocks/mockDevice.ts'];
const ALL = [...A1, ...A2_MODULES, ...SOLVERS, ...MOCKS];
const ok = needs(...ALL).skip === undefined;
const [X, I, F, C, T, M, P] = ok ? await Promise.all([...A1, ...SOLVERS].map((m) => load<any>(m))) : [];
const SIZE = 24;
const REPLY = JSON.stringify({ sections: [{ role: 'explanation', heading: 'Explanation', text: 'Undo the operations in reverse order.' }] });
type Words = Array<{ candidates: string[]; strokes: number[] }>;

/** A synthetic page through REAL A1 extraction, planning and composition, with the MOCK truth engine. */
function read(build: (b: any) => void, o: { mutate?: (strokes: any[]) => void; override?: (job: any, truth: Words) => Words | undefined } = {}) {
  const b = new F.PageBuilder();
  build(b);
  o.mutate?.(b.truth.strokes);
  const { pdf, truth } = F.buildHandwritingPdf([{ builder: b }]);
  const pages: any[] = [];
  X.extractNotebook(pdf, (p: any) => pages.push(p));
  const page = pages[0];
  const plan = I.planRecognition(page);
  const t = T.truthEngineOutput(page, truth[0], plan.jobs);
  const out = new Map(plan.jobs.map((j: any) => [j.id, o.override?.(j, t.get(j.id) ?? []) ?? t.get(j.id) ?? []]));
  const composed = I.composeRecognition(page, plan, out, { snapshot: 'r9-synthetic' });
  return { page, plan, composed };
}
const textLine = (s: string, baseline: number) => (b: any) => b.text(s, 40, baseline, SIZE, b.region('text'), { line: b.newLine() });
const mathSegs = (segs: any[], baseline: number) => (b: any) => C.drawLine(b, { segs, math: true }, 30, baseline, 22, b.region('math'), C.WRITERS[0], 1);
const page = (...parts: Array<(b: any) => void>) => (b: any) => parts.forEach((f) => f(b));
const QUESTION = (q = '2x + 3 = 11') => page(textLine(q, 80), textLine('ANSWER', 120));

/** Test-only glue (G1–G3 above). `confidence: 'a1'` keeps A1's own values. */
function glue(r: ReturnType<typeof read>, o: { confidence: number | 'a1'; scale?: boolean; commands?: boolean }) {
  const k = o.scale === false ? 1 : 1404 / r.page.size.width;
  const sc = (b: any) => ({ x: b.x * k, y: b.y * k, width: b.width * k, height: b.height * k });
  const conf = (c: number) => (o.confidence === 'a1' ? c : o.confidence);
  const blocks: any[] = r.composed.result.blocks.map((b: any) => ({ ...b, bbox: sc(b.bbox), confidence: conf(b.confidence) }));
  if (o.commands !== false) for (const c of r.composed.commands) {
    const [x0, y0, x1, y1] = c.bbox;
    const line = r.composed.lines.find((l: any) => l.line === c.line);
    blocks.push({ kind: 'text', content: 'ANSWER', confidence: conf(line.confidence), bbox: sc({ x: x0, y: y0, width: x1 - x0, height: y1 - y0 }) });
  }
  return blocks;
}
/** The page's reconstructed ink in device units, so A2's command identity (strokes in the box) holds. */
function deviceStrokes(r: ReturnType<typeof read>) {
  const k = 1404 / r.page.size.width;
  return r.page.units.filter((u: any) => u.centreline !== null).map((u: any) => {
    const points = [];
    for (let i = 0; i + 1 < u.centreline.length; i += 2) points.push({ x: u.centreline[i] * k, y: u.centreline[i + 1] * k });
    return { points };
  });
}
/** Full pipeline: A2 flow (activation → context → solver/model → composition) → delivery → mock device. */
async function pipeline(blocks: readonly any[] | { provider: any }, r: ReturnType<typeof read>) {
  const recognizer = 'provider' in blocks ? blocks.provider : {
    info: { name: 'r9-a1-adapter-with-truth-engine', mock: true, input: 'strokes', local: true },
    async recognize(p: any) { return p.pageIndex === 0 && (p.strokes?.length ?? 0) > 0 ? blocks : []; },
  };
  const llm = scriptedLlm([REPLY]);
  const port = scriptedUploadPort(['ok']);
  const h = await harness({ solvers: [M.createMathSolver(), P.createPhysicsSolver()], llm, port, recognizer });
  h.setPage(h.nbA, 0, [{ text: '-', line: 0 }]); // creates the page; its ink is replaced below
  h.device.write('Synthetic A', 0, deviceStrokes(r));
  const first = await h.handle(h.nbA);
  const reports = await h.delivery.deliverPending(live());
  const again = await h.handle(h.nbA);
  await h.delivery.deliverPending(live());
  const text = first.responses[0] === undefined ? '' : a2.COMPOSE.renderPlainText(first.responses[0]) as string;
  return { first, reports, again, llm, port, text, h };
}
const section = (text: string, heading: string) => (text.split(`## ${heading}`)[1] ?? '').split('\n## ')[0]!.replace(/\s+/g, ' ').trim();

describe('R9.5 A: route D (A1 inkRecognition.ts) → A2 → A3 → delivery (MOCK engine; route D unused per D3)', { skip: ok ? undefined : needs(...ALL).skip }, () => {
  test('confirms E3b-2: route D output wired directly loses every ANSWER silently (no command, no note, no response)', async () => {
    // Why D3 excludes route D. A1 reports ANSWER in ComposedPage.commands, outside result.blocks; A2 detects
    // commands only from blocks. If this ever changes, re-examine route D before relying on it.
    const r = read(QUESTION());
    assert.equal(r.composed.commands.length, 1, 'precondition: A1 recognized the command');
    const found = a2.ACT.detectCommands(r.composed.result);
    assert.equal(found.commands.length + found.rejections.length, 0);
    const run = await pipeline(glue(r, { confidence: 'a1', commands: false }), r);
    assert.deepEqual([run.first.responses.length, run.first.notes.length, run.port.onDevice.length, run.llm.calls.length], [0, 0, 0, 0]);
  });

  test('confirms E3b-1: at the recognizer\'s own confidence (0.5) A2 rejects a perfectly read ANSWER as low-confidence', () => {
    const r = read(QUESTION());
    const found = a2.ACT.detectCommands({ ...r.composed.result, blocks: glue(r, { confidence: 'a1' }) });
    assert.deepEqual([found.commands.length, found.rejections.map((x: any) => x.reason)], [0, ['low-confidence']]);
  });

  test('a question read at 0.5 is never answered, even after a confident ANSWER: "could not read", no answer (fail-safe)', async () => {
    const r = read(QUESTION());
    const blocks = glue(r, { confidence: 'a1' }).map((b) => (b.content === 'ANSWER' ? { ...b, confidence: 0.97 } : b));
    const run = await pipeline(blocks, r);
    assert.equal(run.first.responses.length, 1);
    assert.match(run.text, /Could not read the question/);
    assert.doesNotMatch(run.text, /x\s*=\s*4\b/);
    assert.doesNotMatch(run.text, /Verified by the calculation engine/);
  });

  test('R9-I03: the "could not read" response names no AI model when none was called', defect('R9-I03', ...ALL), async () => {
    // Seen on every question until confidence is calibrated: route H readings carry 0.5 too (D4), below 0.6.
    // At A2 109d12a the response says "no answer was generated" AND "This answer was generated by a local AI
    // model", under the label "General knowledge (AI-generated, not verified)", with provenance.llm = null.
    const r = read(QUESTION());
    const blocks = glue(r, { confidence: 'a1' }).map((b) => (b.content === 'ANSWER' ? { ...b, confidence: 0.97 } : b));
    const run = await pipeline(blocks, r);
    assert.equal(run.llm.calls.length, 0, 'precondition: no model call');
    assert.equal(run.first.responses[0].provenance.llm, null, 'precondition: provenance records no model');
    assert.doesNotMatch(run.text, /generated by a local AI model|AI-generated/);
  });

  test('A1\'s LaTeX reaches A3 intact: with a stand-in confidence five handwritten maths forms are solved and verified end to end, once each', async () => {
    const cases: Array<[any[], RegExp, RegExp]> = [
      [[{ frac: ['x', '2'] }, ' = 5'], /x\/2 = 5/, /^x = 10$/],
      [['x', { sup: '2' }, ' = 9'], /x\^2 = 9/, /^x = -3 or x = 3$/],
      [['x', { sup: '2' }, ' - 5x + 6 = 0'], /x\^2 - 5x \+ 6 = 0/, /^x = 2 or x = 3$/],
      [['3x - 7 = 8'], /3x - 7 = 8/, /^x = 5$/],
      [[{ frac: ['3', '4'] }, ' + ', { frac: ['1', '4'] }], /3\/4 \+ 1\/4/, /^1$/],
    ];
    for (const [segs, q, a] of cases) {
      const r = read(page(mathSegs(segs, 100), (b: any) => C.drawLine(b, { segs: ['ANSWER'], math: false, command: true }, 30, 140, 22, b.region('text'), C.WRITERS[0], 2)));
      const run = await pipeline(glue(r, { confidence: 0.97 }), r);
      const label = JSON.stringify(segs);
      assert.equal(run.first.responses.length, 1, `${label}: not answered`);
      assert.match(section(run.text, 'Interpreted question'), q, `${label}: A3 did not parse A1's LaTeX`);
      assert.match(section(run.text, 'Final answer').replace(/^\(Verified by the calculation engine\) /, ''), a, `${label}: wrong answer`);
      assert.match(section(run.text, 'Final answer'), /^\(Verified by the calculation engine\)/);
      assert.deepEqual(run.reports.map((x: any) => x.status), ['delivered'], label);
      assert.equal(run.port.onDevice.length, 1, `${label}: expected exactly one document`);
      assert.equal(run.again.responses.length, 0, `${label}: answered twice`);
    }
  });

  test('a misread digit is answered for the MISREAD question, and the response shows what was read (the only safeguard)', async () => {
    // The engine reads 11 as 17. Confidence is constant (0.5, D4), so nothing can tell; the student (and the
    // D4 PC confirmation) can, only because the recognized question is shown. Keep that echo.
    const r = read(QUESTION(), { override: (_j, t) => t.map((w) => ({ ...w, candidates: w.candidates.map((c) => (c === '11' ? '17' : c)) })) });
    const run = await pipeline(glue(r, { confidence: 0.97 }), r);
    assert.equal(run.first.responses.length, 1);
    assert.match(section(run.text, 'Your question (as recognized)'), /2x \+ 3 = 17/);
    assert.match(section(run.text, 'Final answer'), /x = 7\b/);
  });

  test('false ANSWER activation: in a sentence, only among alternatives, lowercase, or beside the question → no command, nothing answered', async () => {
    const variants: Array<[string, ReturnType<typeof read>]> = [
      ['sentence', read(page(textLine('2x + 3 = 11', 80), textLine('the ANSWER is', 120)))],
      ['alternatives', read(QUESTION(), { override: (j, t) => (t.length === 1 && t[0]!.candidates[0] === 'ANSWER' ? [{ ...t[0]!, candidates: ['ANSWERS', 'ANSWER'] }] : undefined) })],
      ['lowercase', read(page(textLine('2x + 3 = 11', 80), textLine('answer', 120)))],
      ['same line', read(textLine('2x + 3 = 11 ANSWER', 80))],
    ];
    for (const [name, r] of variants) {
      assert.equal(r.composed.commands.length, 0, `${name}: A1 reported a command`);
      const run = await pipeline(glue(r, { confidence: 0.97 }), r);
      assert.equal(run.first.responses.length, 0, `${name}: answered without a valid command`);
      assert.equal(run.port.onDevice.length, 0, name);
      assert.equal(run.llm.calls.length, 0, name);
    }
  });

  test('an incomplete question ("2x + 3 =") + ANSWER: no invented answer', async () => {
    const r = read(QUESTION('2x + 3 ='));
    const run = await pipeline(glue(r, { confidence: 0.97 }), r);
    assert.doesNotMatch(section(run.text, 'Final answer'), /Verified by the calculation engine/);
    assert.doesNotMatch(run.text, /x\s*=\s*-?\d/);
  });
});

describe('R9.5 B: export order, stroke direction and excluded ink (real A1 code, MOCK engine)', { skip: ok ? undefined : needs(...ALL).skip }, () => {
  const summary = (r: ReturnType<typeof read>) => ({ blocks: r.composed.result.blocks.map((b: any) => [b.kind, b.content, b.confidence]), commands: r.composed.commands.length });
  const reverse = (s: any[]) => { s.reverse(); };
  const flip = (s: any[]) => { for (let i = 0; i < s.length; i++) s[i] = { ...s[i], centreline: [...s[i].centreline].reverse() }; };

  test('newest-first export (the tablet\'s real order) gives the same text and command as writing order', () => {
    const fwd = read(QUESTION('What is 12 + 30'));
    const rev = read(QUESTION('What is 12 + 30'), { mutate: reverse });
    assert.equal(rev.plan.strokeOrder.used, 'reverse-drawing');
    assert.deepEqual(summary(rev), summary(fwd));
  });

  test('reversed stroke direction (and both reversals together) changes nothing', () => {
    const fwd = summary(read(QUESTION('What is 12 + 30')));
    assert.deepEqual(summary(read(QUESTION('What is 12 + 30'), { mutate: flip })), fwd);
    assert.deepEqual(summary(read(QUESTION('What is 12 + 30'), { mutate: (s) => { reverse(s); flip(s); } })), fwd);
  });

  const corrected = (b: any) => {
    const r = b.region('math');
    b.text('x = 7 + 12', 40, 60, SIZE, r, { line: b.newLine() });
    const l = b.newLine();
    b.text('2', 40, 100, SIZE, r, { line: l });
    b.text('+ 1', 70, 100, SIZE, r, { line: l });
    b.text('y + 4 = 9', 40, 140, SIZE, r, { line: b.newLine() });
    b.text('3', 40, 100, SIZE, r, { line: l }); // written over the 2, last
  };

  test('written-over correction in writing order: the later ink (3) is read, the earlier (2) excluded and flagged', () => {
    const r = read(corrected);
    assert.equal(r.composed.result.blocks[1].content, '3 + 1');
    assert.deepEqual(r.composed.lines[1].notes, ['earlier ink of a written-over correction not recognized']);
  });

  test('R9-I02: written-over correction in a NEWEST-FIRST export still reads the later ink (A1 E3C-REAL-RECOGNITION §10.5)', defect('R9-I02', ...ALL), () => {
    // Segmentation decides "earlier" by raw drawing order although the planner has detected the reversed
    // export (strokeOrder.used = 'reverse-drawing'): the correction is excluded and the overwritten digit kept.
    const r = read(corrected, { mutate: reverse });
    assert.equal(r.plan.strokeOrder.used, 'reverse-drawing', 'precondition: reversed export detected');
    assert.equal(r.composed.result.blocks[1].content, '3 + 1');
  });

  test('excluded ink is never silent: the line is flagged and its confidence (0.3) is below A2\'s question threshold (0.6)', () => {
    for (const mutate of [undefined, reverse]) {
      const r = read(corrected, mutate === undefined ? {} : { mutate });
      const l = r.composed.lines[1];
      assert.ok(l.notes.length > 0);
      assert.ok(r.composed.result.blocks[1].confidence < 0.6);
    }
  });
});

describe('R9.5 D: route H (decided, D3): A1 ink → A2 regions → helper protocol (MOCK engine) → A2 ensemble → flow', { skip: ok ? undefined : needs(...ALL).skip }, () => {
  /** A scripted helper: answers each region with its text at a fixed confidence; records every request. */
  function helper(confidence: number, texts: Record<string, [string, string]>) {
    const seen: any[] = [];
    const transport = {
      async exchange(line: string) {
        const req = JSON.parse(line);
        seen.push(req);
        const [content, kind] = texts[req.regionKind] ?? ['', 'text'];
        return JSON.stringify({ v: 1, id: req.id, status: 'ok', candidates: content === '' ? [] : [{ content, kind, confidence }] });
      },
    };
    const native = a2.REC.createHelperRegionRecognizer({ transport, model: a2.REC.MODEL_DESCRIPTORS['stroke-native'], mock: true });
    return { seen, provider: a2.REC.createEnsembleRecognizer({ recognizers: [native] }) };
  }
  const TEXTS: Record<string, [string, string]> = { math: ['2x + 3 = 11', 'math'], writing: ['ANSWER', 'text'] };
  const asPage = (r: ReturnType<typeof read>) => ({ snapshot: 's', notebook: 'n', pageIndex: 0, width: 1404, height: 1872, strokes: deviceStrokes(r) });

  // R9.8 (#6, I9-R1): restated. Until A2 6aacb39 this test also required the newest-first export to reach the
  // helper in the SAME order as the writing-order export (A2 sorted each line by left edge). C3 decided I9-R1
  // (#6, 7755457504): "preserve writing order within each line through the helper". A2 has only the page's
  // order, so a newest-first PDF page now reaches the helper newest first: that residual is for A1/A8 (#6,
  // 7757871152 options b/c), reported, not required here. Kept as requirements: one request per line, the same
  // strokes for both exports, left to right for a line written left to right; and (I9-R1, below) page order.
  const sent = async (mutate?: (s: any[]) => void) => {
    const hp = helper(0.5, TEXTS);
    const pg = asPage(read(QUESTION(), mutate === undefined ? {} : { mutate }));
    await hp.provider.recognize(pg, live());
    return { pg, reqs: hp.seen.map((q: any) => [q.regionKind, q.input.strokes] as [string, number[][][]]) };
  };
  /** Page indices of a request's strokes: the helper gets points relative to the region box (rounded to 0.1),
   *  so one offset per request must map every stroke's first point onto a distinct page stroke. */
  function pageIndices(pg: { strokes: { points: { x: number; y: number }[] }[] }, strokes: number[][][]): number[] {
    const p0 = pg.strokes.map((s) => s.points[0]!);
    for (const cand of p0) {
      const dx = cand.x - strokes[0]![0]![0]!, dy = cand.y - strokes[0]![0]![1]!;
      const idx = strokes.map((st) => p0.findIndex((p) => Math.abs(p.x - (st[0]![0]! + dx)) <= 0.15 && Math.abs(p.y - (st[0]![1]! + dy)) <= 0.15));
      if (idx.every((i) => i >= 0) && new Set(idx).size === idx.length) return idx;
    }
    throw new Error('a helper stroke matches no page stroke');
  }

  test('the helper gets one request per line with the same strokes for writing-order and newest-first exports; a line written left to right arrives left to right', async () => {
    const fwd = await sent();
    const rev = await sent((s) => { s.reverse(); });
    assert.deepEqual(fwd.reqs.map((x) => x[0]), ['math', 'writing']);
    assert.deepEqual(rev.reqs.map((x) => x[0]), ['math', 'writing']);
    const key = (st: number[][]) => JSON.stringify(st);
    for (let i = 0; i < fwd.reqs.length; i++) {
      assert.deepEqual(rev.reqs[i]![1].map(key).sort(), fwd.reqs[i]![1].map(key).sort(), `line ${i}: different strokes for the newest-first export`);
    }
    for (const [, strokes] of fwd.reqs) {
      const firstX = strokes.map((st) => st[0]![0]!);
      assert.ok(firstX.filter((x, i) => i > 0 && x < firstX[i - 1]! - 15).length <= 1, `not left to right: ${firstX}`);
    }
    const same = JSON.stringify(rev.reqs) === JSON.stringify(fwd.reqs);
    // Reported, not judged (#6 residual, A1/A8): which order a newest-first PDF page reaches the helper in.
    console.log(`# R9.8 I9-R1 newest-first export reaches the helper ${same ? 'in writing order (re-sorted)' : 'in page order (newest first)'}`);
  });

  test('I9-R1 (#6): within each line the helper gets the strokes in the page\'s order (writing order for native strokes), for both exports', needs(...ALL), async () => {
    // Verified FIXED at A2 6aacb39 (fails at 0ca3e16); promoted after A8's PASS on #6 (7757926434).
    for (const [name, mutate] of [['writing-order', undefined], ['newest-first', (s: any[]) => { s.reverse(); }]] as const) {
      const { pg, reqs } = await sent(mutate as any);
      for (const [kind, strokes] of reqs) {
        const idx = pageIndices(pg, strokes);
        assert.deepEqual(idx, [...idx].sort((a, b) => a - b), `${name}, ${kind}: not in the page's order: ${idx}`);
      }
    }
  });

  test('at the helper\'s fixed confidence (0.5, D4) nothing is answered, uploaded or sent to the model', async () => {
    const r = read(QUESTION());
    const run = await pipeline({ provider: helper(0.5, TEXTS).provider }, r);
    assert.deepEqual([run.first.responses.length, run.port.onDevice.length, run.llm.calls.length], [0, 0, 0]);
    // R9.6c: before D4 the only note was the rejection; with D4 (A2 cbba702) the reading is also held for the
    // owner ('answer-held'). The exact-list oracle encoded pre-D4 behaviour; the safety assertion above is unchanged.
    const notes = run.first.notes.map((n: any) => n.rejection?.reason ?? n.type);
    assert.ok(notes.includes('low-confidence'), `notes: ${JSON.stringify(notes)}`);
    assert.deepEqual(notes.filter((n: string) => n !== 'low-confidence' && n !== 'answer-held'), [], `unexpected notes: ${JSON.stringify(notes)}`);
  });

  // R9.6c: verified FIXED at A2 cbba702 (fails at f6cd879). The 'held'-state assertion was added on promotion.
  test('R9-I01: D4 — a possible ANSWER below threshold is HELD for PC confirmation, not discarded', needs(...ALL), async () => {
    // Owner decision D4 (Agent 2: held possible command, bound confirmation; Agent 1: PC command; gate W3).
    // At A2 109d12a the reading is rejected with a note and nothing is kept: no ledger entry, so no PC
    // confirmation can ever follow. Until D4 lands, the first application can never answer a real page.
    const r = read(QUESTION());
    const run = await pipeline({ provider: helper(0.5, TEXTS).provider }, r);
    const kept = await run.h.ledger(['held', 'pending', 'awaiting-confirmation', 'needs-owner', 'reserved']);
    const held = run.first.notes.some((n: any) => /held|hold|confirm/i.test(JSON.stringify(n)));
    assert.ok(held || kept.length > 0, `discarded: ${JSON.stringify(run.first.notes)}`);
    assert.deepEqual(kept.map((e: any) => e.entry.state), ['held'], 'not exactly one entry in the held state');
    assert.equal(run.llm.calls.length, 0, 'D4: nothing runs before the owner confirms');
  });

  test('with a calibrated engine (hypothetical, OD-I8-2 option B: 0.97) the decided route answers x = 4 once, verified, delivered once', async () => {
    const r = read(QUESTION());
    const run = await pipeline({ provider: helper(0.97, TEXTS).provider }, r);
    assert.equal(run.first.responses.length, 1);
    assert.match(section(run.text, 'Final answer'), /^\(Verified by the calculation engine\) x = 4$/);
    assert.deepEqual(run.reports.map((x: any) => x.status), ['delivered']);
    assert.equal(run.port.onDevice.length, 1);
    assert.equal(run.again.responses.length, 0);
  });
});

describe('R9.5 C: low-memory interruptions (RangeError from an allocation) fail safe and recover', needs(...A2_MODULES, ...MOCKS), () => {
  const oom = () => new RangeError('Array buffer allocation failed');

  test('recognition runs out of memory: no answer from a partial page; after recovery answered exactly once', async () => {
    let fail = false;
    let nb: unknown;
    const synthetic = a2.REC.createSyntheticRecognizer((p: any) => (p.pageIndex === 0 && p.notebook === nb ? Q('What is 6 times 7?') : []));
    const recognizer = { info: synthetic.info, async recognize(p: any, s: AbortSignal) { if (fail && p.pageIndex === 0) throw oom(); return synthetic.recognize(p, s); } };
    const port = scriptedUploadPort(['ok']);
    const h = await harness({ recognizer, port });
    nb = h.nbA;
    fail = true;
    h.setPage(h.nbA, 0, Q('What is 6 times 7?'));
    const first = await h.handle(h.nbA);
    assert.equal(first.responses.length, 0);
    assert.ok(first.recognitionFailures.length > 0 || first.status !== 'done', 'the failure was not reported');
    assert.equal((await h.delivery.deliverPending(live())).length, 0);
    fail = false;
    const second = await h.handle(h.nbA);
    assert.equal(second.responses.length, 1);
    await h.delivery.deliverPending(live());
    assert.equal((await h.handle(h.nbA)).responses.length, 0);
    assert.equal(port.onDevice.length, 1);
  });

  test('the model runs out of memory: no garbled or partial response is delivered; the outcome is reported', async () => {
    const llm = { name: 'r9-oom', local: true, calls: 0, async complete() { this.calls++; throw oom(); } };
    const port = scriptedUploadPort(['ok']);
    const h = await harness({ llm, port });
    h.setPage(h.nbA, 0, Q());
    const r = await h.handle(h.nbA);
    assert.deepEqual(r.outcomes.map((x: any) => [x.status, x.code]), [['failed', 'provider-failed']]);
    assert.equal(r.responses.length, 0);
    await h.delivery.deliverPending(live());
    for (const d of port.onDevice) assert.doesNotMatch(JSON.stringify(d.title), /allocation|RangeError/);
    assert.ok(port.onDevice.length <= 1);
    assert.equal((await h.handle(h.nbA)).responses.length, 0, 'regenerated after the failure');
  });

  test('PDF composition runs out of memory: reported failed, nothing uploaded, no retry loop; writing ANSWER again is answered once', async () => {
    // A2 treats every render exception as final (same as faultInjection "PDF generation fails"), so a transient
    // allocation failure is not retried automatically. Safe and reported; recovery is a new ANSWER (checked here).
    let fail = true;
    const port = scriptedUploadPort(['ok']);
    const h = await harness({ port, render: (...a: any[]) => { if (fail) throw oom(); return (a2.COMPOSE.renderResponsePdf as any)(...a); } });
    h.setPage(h.nbA, 0, Q());
    await h.handle(h.nbA);
    assert.deepEqual((await h.delivery.deliverPending(live())).map((x: any) => x.status), ['failed']);
    fail = false;
    assert.deepEqual(await h.delivery.deliverPending(live()), []);
    assert.equal(port.onDevice.length, 0);
    h.setPage(h.nbA, 0, Q(), 'rewritten');
    assert.equal((await h.handle(h.nbA)).responses.length, 1);
    for (let i = 0; i < 3; i++) await h.delivery.deliverPending(live());
    assert.equal(port.onDevice.length, 1);
  });
});

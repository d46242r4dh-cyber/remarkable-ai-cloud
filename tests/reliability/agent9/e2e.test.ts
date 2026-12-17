// Agent 9 R9.4: focused end-to-end synthetic acceptance test, handwritten question → generated response,
// built only from EXISTING components:
//   A1 extraction (src/extraction, E3a)  synthetic tablet-format PDF (vector outlines) → reconstructed strokes
//   A2 activation + answer flow          command detection, epoch/lock, ledger, composition, study policy
//   A3 solvers                            the mathematics
//   A2 renderer + delivery coordinator    response PDF, one upload to the mock device
// Two pieces do NOT exist yet and are stood in for here, each labelled:
//   (1) ADAPTER (test-only): A1 PageExtraction (PDF points, 445 × 594) → contract NotebookPage.strokes
//       (reMarkable 2 page units, 1404 × 1872). A1 E3A-HANDOFF §3 leaves the unit question open; Agent 2 owns
//       the decision. Scale used here: 1404 / page width.
//   (2) ORACLE RECOGNIZER: block boxes come from A1's extracted lines (converted as above); the TEXT comes
//       from the fixture's ground truth. No component turns ink into text yet (A1 E3b, not authorized).
// Everything else is the real code. Mock device and scripted model; no physical device; synthetic only.
//
// MANDATORY INTEGRATION ACCEPTANCE TESTS (accepted with R9.4 at cda66b4). E2E-1 to E2E-5 are the five tests
// below, in order:
// - They must pass at every pinned review cutoff and on any integration head. A failure, or a skip where the
//   components exist, blocks integration.
// - Their assertions are never weakened, skipped or turned into todos. Their names are kept, so results stay
//   comparable across checkpoints.
// Stand-ins are replaced one at a time, by the real component, as each becomes available. All five tests must
// still pass after each replacement, with assertions unchanged.
//
// | Stand-in       | Where in this file                        | Real component (R9.4 blocker)                |
// |----------------|-------------------------------------------|----------------------------------------------|
// | recognizer     | oracleLines() + h.setPage                 | A1 E3b recognition (1)                       |
// | adapter        | adapt()                                   | agreed bbox unit and mapping, A2/A1 (2)      |
// | device         | harness device (tests/mocks/mockDevice.ts) + scriptedUploadPort | A1 DeviceClient and reconcile() (4) |
// | model          | scriptedLlm                               | an LlmProvider passing A2's conformance kit (6) |
// | composition    | harness() in harness.ts                   | the application composition root (5)         |
// Run alone: R9_GLOB=tests/reliability/agent9/e2e.test.ts tools/agent9/overlay.sh <main> <A1> <A2> <A3>
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { load, needs } from './support.ts';
import { scriptedLlm, scriptedUploadPort } from './faults.ts';
import { A2_MODULES, a2, harness } from './harness.ts';
import { extractText } from './pdfread.ts';

const EXTRACT = 'src/extraction/pageExtraction.ts';
const FIXTURE = 'tests/fixtures/syntheticHandwriting.ts';
const SOLVERS = ['src/subjects/math/solver.ts', 'src/subjects/physics/solver.ts'];
const NEEDS = [...A2_MODULES, EXTRACT, FIXTURE, ...SOLVERS, 'tests/mocks/memoryStore.ts', 'tests/mocks/mockDevice.ts'];
const skip = needs(...NEEDS).skip;
const [X, F, M, P] = skip === undefined ? await Promise.all([EXTRACT, FIXTURE, ...SOLVERS].map((m) => load<any>(m))) : [];
const live = () => new AbortController().signal;
const MODEL_REPLY = JSON.stringify({ sections: [{ role: 'explanation', heading: 'Explanation', text: 'Undo the addition, then the multiplication.' }] });

/** A one-page synthetic notebook in the tablet's export format: line 0 the question, line 1 the command ink. */
function notebookPdf(question: string, withCommand = true) {
  const b = new F.PageBuilder();
  b.text(question, 40, 80, 24, b.region('math'), { line: b.newLine() });
  // Next ruled line (40 pt ≈ 126 page units). A2 separates a question from earlier work at a 180-unit gap
  // (src/context/extract.ts); at 80 pt spacing (≈ 252 units) the question is NOT found (R9.4 integration note).
  if (withCommand) b.text('answer', 40, 120, 24, b.region('text'), { line: b.newLine() });
  return F.buildHandwritingPdf([{ builder: b }]).pdf as Uint8Array;
}

/** (1) ADAPTER, test-only: extraction → contract strokes and line boxes in 1404-wide page units. */
function adapt(pdf: Uint8Array) {
  const pages: any[] = [];
  X.extractNotebook(pdf, (p: any) => pages.push(p));
  const p = pages[0];
  assert.equal(p.status, 'ok', 'A1 extraction did not accept the synthetic page');
  const k = 1404 / p.size.width;
  const strokes = p.units.filter((u: any) => u.centreline !== null).map((u: any) => {
    const pts = [];
    for (let i = 0; i + 1 < u.centreline.length; i += 2) pts.push({ x: u.centreline[i] * k, y: u.centreline[i + 1] * k });
    return { points: pts };
  });
  const lines = p.regions.flatMap((r: any) => (r.lines ?? []).map((l: any) => (Array.isArray(l) ? l : l.bbox)))
    .sort((a: number[], b: number[]) => a[1] - b[1])
    .map((b: number[]) => ({ x: b[0] * k, y: b[1] * k, width: (b[2] - b[0]) * k, height: (b[3] - b[1]) * k }));
  return { strokes, lines, units: p.units.length };
}

/** (2) ORACLE RECOGNIZER input: ground-truth text placed on A1's extracted line boxes. */
function oracleLines(texts: readonly { text: string; kind?: string; confidence?: number }[], boxes: readonly any[]) {
  assert.equal(boxes.length, texts.length, `A1 found ${boxes.length} lines, the fixture wrote ${texts.length}`);
  return texts.map((t, i) => ({ ...t, line: i, bbox: boxes[i] }));
}

async function run(o: { question: string; answer: string; withCommand?: boolean; commandConfidence?: number; mode?: string; lockFirst?: boolean }) {
  const port = scriptedUploadPort(['ok']);
  const llm = scriptedLlm([MODEL_REPLY, MODEL_REPLY]);
  const h = await harness({ solvers: [M.createMathSolver(), P.createPhysicsSolver()], llm, port, ...(o.mode === undefined ? {} : { preferences: { mode: o.mode, detail: 'adaptive', hintsFirst: true } }) });
  const pdf = notebookPdf(o.question, o.withCommand !== false);
  const { strokes, lines } = adapt(pdf);
  const texts = [{ text: o.question, kind: 'math' }, ...(o.withCommand === false ? [] : [{ text: 'ANSWER', confidence: o.commandConfidence ?? 0.97 }])];
  h.setPage(h.nbA, 0, oracleLines(texts, lines) as any);
  h.device.write('Synthetic A', 0, strokes); // the page's ink is A1's reconstruction, not the harness's
  const before = JSON.stringify(await h.device.exportPages(h.nbA));
  if (o.lockFirst) await h.lock.pcLock();
  const first = await h.handle(h.nbA);
  const reports = await h.delivery.deliverPending(live());
  const again = await h.handle(h.nbA);
  await h.delivery.deliverPending(live());
  const after = JSON.stringify(await h.device.exportPages(h.nbA));
  const uploaded = port.onDevice.map((d: any) => ({ title: d.title, text: extractText(d.pdf).join(' ') }));
  return { first, reports, again, uploaded, llm, strokes, originalUnchanged: before === after, text: first.responses[0] === undefined ? '' : a2.COMPOSE.renderPlainText(first.responses[0]) as string };
}

describe('R9.4 end to end: handwritten question (synthetic tablet PDF) → generated response on the device', { skip }, () => {
  test('"2x + 3 = 11" + ANSWER: one verified answer x = 4, one response PDF uploaded, original page unchanged, no duplicate', async () => {
    const r = await run({ question: '2x + 3 = 11', answer: '4' });
    assert.ok(r.strokes.length > 0, 'A1 reconstructed no strokes');
    assert.equal(r.first.responses.length, 1, 'the command was not answered');
    assert.match(r.text, /x\s*=\s*4\b/, 'the engine answer is not in the response');
    assert.match(r.text, /Verified by the calculation engine/);
    assert.deepEqual(r.reports.map((x: any) => x.status), ['delivered']);
    assert.equal(r.uploaded.length, 1, 'expected exactly one document on the device');
    assert.match(r.uploaded[0]!.text, /x\s*=\s*4/, 'the uploaded PDF does not contain the answer');
    assert.equal(r.again.responses.length, 0, 'the same command was answered twice');
    assert.ok(r.originalUnchanged, 'the student\'s page changed');
  });

  test('without the ANSWER command nothing is generated or uploaded (no autonomous activation)', async () => {
    const r = await run({ question: '2x + 3 = 11', answer: '4', withCommand: false });
    assert.equal(r.first.responses.length, 0);
    assert.equal(r.uploaded.length, 0);
    assert.equal(r.llm.calls.length, 0);
  });

  test('a command read with low confidence is not acted on (fail closed)', async () => {
    const r = await run({ question: '2x + 3 = 11', answer: '4', commandConfidence: 0.6 });
    assert.equal(r.first.responses.length, 0);
    assert.equal(r.uploaded.length, 0);
  });

  test('locked from the PC: the command is not answered and nothing is uploaded', async () => {
    const r = await run({ question: '2x + 3 = 11', answer: '4', lockFirst: true });
    assert.equal(r.first.responses.length, 0);
    assert.equal(r.uploaded.length, 0);
    assert.equal(r.llm.calls.length, 0);
  });

  test('hint mode: the delivered document does not contain the solution x = 4', async () => {
    const r = await run({ question: '2x + 3 = 11', answer: '4', mode: 'hint' });
    assert.equal(r.uploaded.length, 1);
    assert.doesNotMatch(r.uploaded[0]!.text, /x\s*=\s*4\b/);
  });
});

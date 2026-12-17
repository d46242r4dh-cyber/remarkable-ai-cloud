// Agent 5, I9 post-cutoff check: Agent 1's ink-recognition adapter feeding Agent 2's reading path,
// end to end, on the COMBINED tree. It skips on any tree that lacks the modules.
//
// After cutoff Q, Agent 2 added createReadingProvider (src/recognition/reading.ts, A2 4fa4b2a): a
// recognizer adapter returns a PageReading (lines with ranked candidates, in any frame), and Agent 2
// converts it to blocks in page units. Agent 2 documents how Agent 1's ComposedPage maps to it
// (docs/agent2/RECOGNITION-INTEGRATION.md §1). This test applies that mapping, field for field, to
// the REAL output of Agent 1's planRecognition and composeRecognition (inkRecognition.ts, A1
// 8cc92cc) and runs the result through Agent 2's activation, answer flow and delivery.
//
//   A1 synthetic tablet PDF -> A1 extractNotebook -> A1 planRecognition -> [T engine] -> A1 composeRecognition
//   -> [documented mapping] -> A2 readingToBlocks / createReadingProvider -> A2 activation, answer flow,
//   composition and delivery (with A3 solvers) -> mock device.
//
// Stand-ins, as in firstWorkflow.test.ts (S2 converter, S4 LLM, S5 store, S6 device, S7 identity), plus:
//   T engine   Agent 1's own truth engine (tests/helpers/truthEngine.ts): returns the characters that
//              were written. It reads no ink. Real: the Windows ink engine behind the helper.
//   score      Agent 1's adapter has no confidence (E3b). The "scored" case supplies a calibrated
//              0.97, standing in for owner confirmation (D4) or calibration. It is not evidence of
//              recognition quality.
// Synthetic data only. No network, filesystem writes, model or device.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

const ROOT = new URL('../../../', import.meta.url);
const PATHS = {
  extract: 'src/extraction/pageExtraction.ts', pdf: 'src/extraction/pdfDocument.ts', fixture: 'tests/fixtures/syntheticHandwriting.ts', // A1
  ink: 'src/recognition/inkRecognition.ts', truth: 'tests/helpers/truthEngine.ts', // A1
  act: 'src/activation/index.ts', ai: 'src/ai/index.ts', rec: 'src/recognition/index.ts', reading: 'src/recognition/reading.ts', compose: 'src/output/compose/index.ts', // A2
  solvers: 'src/subjects/math/shared/registry.ts', // A3
  store: 'tests/mocks/memoryStore.ts', device: 'tests/mocks/mockDevice.ts', llm: 'tests/mocks/stubLlm.ts', // main
} as const;
const missing = Object.values(PATHS).filter((p) => !existsSync(new URL(p, ROOT)));
const skip = missing.length === 0 ? undefined : `combined tree after A2 4fa4b2a only (missing ${missing.length} module(s), e.g. ${missing[0]})`;
const M: Record<keyof typeof PATHS, any> = skip !== undefined ? ({} as any) : Object.fromEntries(
  await Promise.all(Object.entries(PATHS).map(async ([k, p]) => [k, await import(new URL(p, ROOT).href)])),
);

const live = () => new AbortController().signal;
const PAGE = { width: 1404, height: 1872 };
const QUESTION = '3x - 5 = 7';
const MODEL_REPLY = JSON.stringify({ sections: [{ role: 'explanation', heading: 'Explanation', text: 'Add 5 to both sides, then divide by 3.' }] });
type Pt = { x: number; y: number };

/** A1: one synthetic page (question in a maths region, ANSWER in capitals), extraction, plan, truth engine, composition. */
function a1Composed() {
  const b = new M.fixture.PageBuilder();
  b.text(QUESTION, 40, 80, 24, b.region('math'), { line: b.newLine() });
  b.text('ANSWER', 40, 120, 24, b.region('text'), { line: b.newLine() });
  const { pdf } = M.fixture.buildHandwritingPdf([{ builder: b }]);
  const pages: any[] = [];
  M.extract.extractNotebook(pdf, (p: any) => pages.push(p));
  const page = pages[0];
  assert.equal(page.status, 'ok', 'A1 extraction did not accept the synthetic page');
  const plan = M.ink.planRecognition(page);
  const composed = M.ink.composeRecognition(page, plan, M.truth.truthEngineOutput(page, b.truth, plan.jobs), { snapshot: 'a5-synthetic' });
  return { page, plan, composed };
}

/** Agent 2's documented mapping of Agent 1's ComposedPage (RECOGNITION-INTEGRATION.md §1), field for field. */
function toPageReading(a1: ReturnType<typeof a1Composed>, score?: number) {
  const box = (b: readonly number[]) => ({ x: b[0]!, y: b[1]!, width: b[2]! - b[0]!, height: b[3]! - b[1]! });
  return {
    frame: { width: a1.page.size.width, height: a1.page.size.height }, // the PDF page size in points
    lines: [
      ...a1.composed.lines.map((c: any) => {
        const p = a1.plan.lines.find((l: any) => l.line === c.line);
        return {
          kind: c.mode,
          bbox: box(c.bbox),
          candidates: [{ content: c.content, ...(score === undefined ? {} : { score }) }],
          words: c.candidates.flat(),
          excluded: { crossedOut: p.excluded.crossedOutWords.length, writtenOver: p.excluded.writtenOverUnits.length, unrecognized: p.excluded.unreconstructedUnits.length },
        };
      }),
      ...a1.plan.diagrams.map((d: any) => ({ kind: 'diagram', bbox: box(d.bbox), candidates: [] })),
    ],
  };
}

/**
 * Pilot #4, native handoff map (Codex 2 0561978 §3): the adapter to AVOID. composeRecognition moves a detected
 * ANSWER out of `result.blocks` into `commands`, so a reading built from `result.blocks` alone has no command line.
 * Agent 2's documented mapping (above) takes every ComposedLine, "including command lines", with its words.
 */
function blocksOnlyReading(a1: ReturnType<typeof a1Composed>, score?: number) {
  return {
    frame: { width: a1.page.size.width, height: a1.page.size.height },
    lines: a1.composed.result.blocks.map((b: any) => ({
      kind: b.kind, bbox: { ...b.bbox }, candidates: b.kind === 'diagram' ? [] : [{ content: b.content, ...(score === undefined ? {} : { score }) }],
    })),
  };
}

/** S2 (as in firstWorkflow.test.ts): A1 centre-lines -> contract strokes in page units, one factor k (CC-1). */
function toContractStrokes(p: any): { points: Pt[] }[] {
  const k = PAGE.width / p.size.width;
  const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v));
  return p.units.filter((u: any) => u.centreline !== null).map((u: any) => {
    const points: Pt[] = [];
    for (let i = 0; i + 1 < u.centreline.length; i += 2) points.push({ x: clamp(u.centreline[i] * k, PAGE.width), y: clamp(u.centreline[i + 1] * k, PAGE.height) });
    return { points };
  });
}

/** The composition as in firstWorkflow.test.ts, with Agent 2's reading provider over Agent 1's adapter as the recognizer. */
async function workflow(score?: number, adapt: (a1: ReturnType<typeof a1Composed>, score?: number) => any = toPageReading, llmReply: () => string = () => MODEL_REPLY) {
  const device = M.device.createMockDevice([{ name: 'Synthetic notebook', folder: null, pages: [[]] }, { name: 'AI Control', folder: null, pages: [[]] }]);
  const entries = await device.listFolder(null, live());
  const nb = entries.find((e: any) => e.displayName === 'Synthetic notebook').handle;
  const control = entries.find((e: any) => e.displayName === 'AI Control').handle;
  const store = M.store.createMemoryStore();
  const llm = M.llm.createStubLlm(llmReply);

  const a1 = a1Composed();
  const reading = adapt(a1, score);
  const reads: string[] = [];
  const source = {
    info: Object.freeze({ name: 'a5-a1-ink-adapter-truth-engine', mock: true, input: 'strokes' as const, local: true, calibrated: score !== undefined }),
    async read(page: any, signal: AbortSignal) {
      signal.throwIfAborted();
      const inked = page.notebook === nb && (page.strokes ?? []).length > 0;
      reads.push(inked ? 'ink' : 'blank');
      return inked ? reading : { frame: { ...PAGE }, lines: [] };
    },
  };
  const recognizer = M.rec.createReadingProvider(source);

  const lock = M.act.createLockController(store);
  const engine = M.act.createActivationEngine(store, lock, { aiControlNotebook: control, identity: { notebookKey: async (n: string) => `a5-reading-${n}`, pageKey: async () => null } });
  const responses = M.ai.createResponseStore(store);
  const chatbot = M.ai.createChatbot({ llm, profile: M.ai.QWEN25_1_5B_PROFILE, solvers: M.solvers.createScienceSolvers() });
  const flow = M.ai.createAnswerFlow({ engine, recognizer, chatbot, llmName: llm.name, mutex: M.act.createRequestMutex(), responses, now: () => new Date('2026-12-15T10:00:00Z') });
  const delivery = M.ai.createDeliveryCoordinator({ engine, responses, port: device, render: M.compose.renderResponsePdf });

  await engine.recover();
  await lock.pcUnlock();
  const l = await lock.read();
  for (const n of [nb, control]) assert.equal(await flow.baseline(n, await device.exportPages(n, live()), live()), 'established');
  assert.equal(await engine.completeBaselineSweepChecked(l.epoch, [nb, control]), 'complete');

  device.write('Synthetic notebook', 0, toContractStrokes(a1.page));
  const look = async () => flow.handle(nb, await device.exportPages(nb, live()), live());
  return { a1, reading, reads, device, nb, llm, engine, flow, delivery, look };
}

describe('I9 post-cutoff: Agent 1 adapter -> Agent 2 reading path (combined tree)', { skip }, () => {
  test('the documented mapping of real A1 output is accepted; contents survive; boxes arrive in page units', (t) => {
    const a1 = a1Composed();
    const { blocks, notes } = M.reading.readingToBlocks(toPageReading(a1), PAGE, false);
    assert.deepEqual(blocks.map((b: any) => [b.kind, b.content.replace(/\s+/g, ' ')]), [[a1.composed.lines[0].mode, QUESTION], ['text', 'ANSWER']]);
    // Unscored (E3b): every block at 0.5, below the question threshold (0.6) and every command threshold.
    assert.deepEqual(blocks.map((b: any) => b.confidence), [0.5, 0.5]);
    assert.ok(notes.some((n: any) => n.note === 'unscored'));
    // Page units: CC-1 (D1) prescribes one factor k = 1404 / page width for both axes. A2 scaled per axis (largest
    // difference 0.43 units here) until 6aacb39 (I9-P1, #6), which uses that one factor.
    const k = PAGE.width / a1.page.size.width;
    let worst = 0;
    a1.composed.lines.forEach((c: any, i: number) => {
      const b = blocks[i];
      for (const [got, want] of [[b.bbox.x, c.bbox[0] * k], [b.bbox.y, c.bbox[1] * k], [b.bbox.y + b.bbox.height, c.bbox[3] * k]] as const) worst = Math.max(worst, Math.abs(got - want));
      assert.ok(b.bbox.x >= 0 && b.bbox.y >= 0 && b.bbox.x + b.bbox.width <= PAGE.width && b.bbox.y + b.bbox.height <= PAGE.height, 'block outside the page');
    });
    t.diagnostic(`A1 page ${a1.page.size.width} x ${a1.page.size.height} pt; largest box difference from the CC-1 conversion: ${worst.toFixed(2)} units`);
    // I9-P1 (#6): fixed at A2 6aacb39, so the tolerance is now rounding only (it was 2.5 units while A2 scaled per axis).
    assert.ok(worst <= 0.01, `boxes differ from the CC-1 conversion by ${worst} units (D1: one factor for both axes)`);
  });

  test('unscored, as E3b reads: the handwritten ANSWER never activates on its own (D4 needed)', async () => {
    const w = await workflow();
    const first = await w.look();
    assert.equal(first.status, 'done');
    assert.equal(first.responses.length, 0, 'an unscored reading activated the AI');
    assert.equal(w.llm.calls.length, 0);
    assert.deepEqual(await w.delivery.deliverPending(live()), []);
    assert.equal(w.device.uploads.length, 0);
    assert.ok(w.reads.includes('ink'), 'the reading source was never asked for the inked page');
  });

  test('with a calibrated score (stand-in for D4): answered, verified and delivered exactly once', async () => {
    const w = await workflow(0.97);
    const first = await w.look();
    assert.equal(first.status, 'done');
    assert.deepEqual(first.outcomes.map((x: any) => x.status), ['composed']);
    assert.equal(first.responses.length, 1, 'the ANSWER command was not answered');
    const response = first.responses[0];
    assert.equal(response.provenance.verified, true);
    assert.equal(response.provenance.recognition, 'mock');
    assert.match(M.compose.renderPlainText(response), /x\s*=\s*4\b/);
    const reports = await w.delivery.deliverPending(live());
    assert.deepEqual(reports.map((r: any) => r.status), ['delivered']);
    assert.equal(w.device.uploads.length, 1);
    assert.ok(M.pdf.openPdf(w.device.uploads[0].pdf).pages.length >= 1, 'A1 PDF reader cannot open the A2 response PDF');
    // The ledger identity (stroke hashes inside the command box: A2 boxes over S2 strokes) holds: no second answer.
    const again = await w.look();
    assert.equal(again.responses.length, 0, 'the same command was answered twice');
    assert.deepEqual(await w.delivery.deliverPending(live()), []);
    assert.equal(w.device.uploads.length, 1);
  });

  // The owner-approved first demonstration (#3 7787098710): Agent 3's engine answers without a generative model, and
  // the model provider refuses every call. The same configuration as firstWorkflow's [demo] test, on this route
  // (Agent 1's ink adapter into Agent 2's reading path), because I9-7 leaves both recognition routes open.
  test('[demo] with no model available: the engine alone answers, verified with steps, and it is delivered exactly once', async () => {
    const w = await workflow(0.97, toPageReading, () => { throw new Error('model execution is not authorized'); });
    const first = await w.look();
    assert.equal(first.status, 'done');
    assert.deepEqual(first.outcomes.map((x: any) => x.status), ['composed']);
    assert.equal(first.responses.length, 1, 'the ANSWER command was not answered');
    const response = first.responses[0];
    const text = M.compose.renderPlainText(response);
    assert.equal(w.llm.calls.length, 1, 'the model was asked more than once');
    assert.ok(response.warnings.some((x: string) => /only the engine result is shown/.test(x)), 'not marked as an engine-only answer');
    assert.equal(response.provenance.verified, true, 'the engine-only answer is not verified');
    assert.match(text, /x\s*=\s*4\b/, 'the A3 engine answer is not in the response');
    assert.match(text, /## Solution steps[\s\S]*Add 5 to both sides[\s\S]*Divide both sides by 3/, 'the engine\'s steps are not in the response');
    assert.match(text, /Verified by the calculation engine/);
    assert.doesNotMatch(text, /AI-generated, not verified|generated by a local AI model/, 'an engine-only answer is labelled as AI-generated');
    const reports = await w.delivery.deliverPending(live());
    assert.deepEqual(reports.map((r: any) => r.status), ['delivered']);
    assert.equal(w.device.uploads.length, 1, 'expected exactly one document on the device');
    assert.deepEqual(w.device.uploads[0].pdf, M.compose.renderResponsePdf(response), 'uploaded bytes differ from the rendered response');
    const again = await w.look();
    assert.equal(again.responses.length, 0, 'the same command was answered twice');
    assert.deepEqual(await w.delivery.deliverPending(live()), []);
    assert.equal(w.device.uploads.length, 1);
  });

  test('[#4 native handoff] the ANSWER survives the documented mapping of composed.lines; a reading of result.blocks alone loses it and never activates', async (t) => {
    const a1 = a1Composed();
    // Agent 1's own output: the written ANSWER is a command, and composeRecognition leaves it out of result.blocks.
    const answerLine = a1.composed.lines.find((c: any) => c.command === 'ANSWER');
    assert.ok(answerLine !== undefined, 'Agent 1 did not detect the written ANSWER as a command');
    assert.deepEqual(a1.composed.commands.map((c: any) => [c.kind, c.line]), [['ANSWER', answerLine.line]]);
    assert.ok(!a1.composed.result.blocks.some((b: any) => /\bANSWER\b/.test(b.content)), 'Agent 1 now keeps the ANSWER in result.blocks: update the handoff map');
    // The word mapping: the command line's words are the engine's ranked candidates per word, top-1 "ANSWER".
    const mapped = toPageReading(a1).lines.find((l: any) => l.candidates[0]?.content === 'ANSWER');
    assert.deepEqual(mapped?.words, answerLine.candidates.flat());
    assert.equal(mapped?.words[0]?.[0], 'ANSWER');
    // A reading of result.blocks alone has no command line, so even a calibrated score never activates.
    const lossy = M.reading.readingToBlocks(blocksOnlyReading(a1), PAGE, false).blocks;
    assert.ok(!lossy.some((b: any) => /\bANSWER\b/.test(b.content)));
    const w = await workflow(0.97, blocksOnlyReading);
    const first = await w.look();
    t.diagnostic(`blocks-only reading: status ${first.status}; responses ${first.responses.length}; model calls ${w.llm.calls.length}`);
    assert.equal(first.responses.length, 0, 'a reading without the command line activated the AI');
    assert.equal(w.llm.calls.length, 0);
    assert.deepEqual(await w.delivery.deliverPending(live()), []);
    assert.equal(w.device.uploads.length, 0);
    assert.ok(w.reads.includes('ink'), 'the reading source was never asked for the inked page');
  });
});

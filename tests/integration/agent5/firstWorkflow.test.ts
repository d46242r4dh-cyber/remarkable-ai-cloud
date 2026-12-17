// Agent 5, I8: the first complete handwritten-question-to-response workflow, end to end, on the
// COMBINED tree (a scratch merge of all agent branches). It skips on any tree that lacks the modules.
//
//   A1 synthetic tablet PDF -> A1 extractNotebook -> [S2 converter] -> mock device export
//   -> A2 region classification, helper wire protocol and ensemble ([S3] behind the transport)
//   -> A2 recognition validation, activation (ANSWER), context -> A2 chatbot with A3 solvers ([S4] LLM)
//   -> A2 composition, PDF rendering, ledger and delivery -> mock device upload.
//
// Every component is the real code of its owner except the stand-ins below. Each one marks a
// missing piece of the first working version and names its owner (docs/agent5/I8-CORE-INTEGRATION.md).
//   S1 retrieval  The notebook PDF is built in memory by A1's fixture builder. Real: A1 snapshot store
//                 read-back (Windows only; no read-back API yet). Owner A1.
//   S2 converter  toContractStrokes(): A1 points -> contract page units (1404 x 1872), uniform scale,
//                 clamped to the page. Real: A1 DeviceClient.exportPages. Owner A1 (units: proposal CC-1).
//   S3 helper     fakeHelper(): answers A2's real helper requests with the fixture's ground truth for
//                 the region whose ink it matches. Real: A1 helper process + a local recognition model.
//                 The ink of the command line is lowercase "answer" because the A1 fixture font has no
//                 capitals; the stand-in reports the intended "ANSWER".
//   S4 LLM        createStubLlm (tests/mocks). Real: A1 local LlmProvider (needs owner approval).
//   S5 store      createMemoryStore (tests/mocks). Real: A1 Windows PrivateStore.
//   S6 device     createMockDevice (tests/mocks). Real: A1 DeviceClient (export and upload).
//   S7 identity   notebookKey derived from the handle. Real: A1 trusted identity from tablet metadata.
// Synthetic data only. No network, filesystem writes, model or device.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

const ROOT = new URL('../../../', import.meta.url);
const PATHS = {
  extract: 'src/extraction/pageExtraction.ts', pdf: 'src/extraction/pdfDocument.ts', fixture: 'tests/fixtures/syntheticHandwriting.ts', // A1
  act: 'src/activation/index.ts', ai: 'src/ai/index.ts', rec: 'src/recognition/index.ts', compose: 'src/output/compose/index.ts', // A2
  solvers: 'src/subjects/math/shared/registry.ts', // A3
  contracts: 'src/contracts/index.ts', store: 'tests/mocks/memoryStore.ts', device: 'tests/mocks/mockDevice.ts', llm: 'tests/mocks/stubLlm.ts', // main
} as const;
const missing = Object.values(PATHS).filter((p) => !existsSync(new URL(p, ROOT)));
const skip = missing.length === 0 ? undefined : `combined tree only (missing ${missing.length} module(s), e.g. ${missing[0]})`;
const M: Record<keyof typeof PATHS, any> = skip !== undefined ? ({} as any) : Object.fromEntries(
  await Promise.all(Object.entries(PATHS).map(async ([k, p]) => [k, await import(new URL(p, ROOT).href)])),
);

const live = () => new AbortController().signal;
const PAGE = { width: 1404, height: 1872 };
const QUESTION = '3x - 5 = 7';
const MODEL_REPLY = JSON.stringify({ sections: [{ role: 'explanation', heading: 'Explanation', text: 'Add 5 to both sides, then divide by 3.' }] });

interface Line { readonly text: string; readonly content: string; readonly kind: 'text' | 'math'; readonly confidence: number; readonly region: 'math' | 'text' }
type Pt = { x: number; y: number };

/** S1 + A1: one synthetic page in the tablet's export format, then A1's real extraction. */
function extractFixture(lines: readonly Line[]) {
  const b = new M.fixture.PageBuilder();
  // 40 pt between baselines (~126 page units): A2 context separates a question from earlier work at 180.
  lines.forEach((l, i) => b.text(l.text, 40, 80 + 40 * i, 24, b.region(l.region), { line: b.newLine() }));
  const { pdf } = M.fixture.buildHandwritingPdf([{ builder: b }]);
  const pages: any[] = [];
  const doc = M.extract.extractNotebook(pdf, (p: any) => pages.push(p));
  assert.equal(doc.pageCount, 1);
  assert.equal(pages[0].status, 'ok', 'A1 extraction did not accept the synthetic page');
  return pages[0];
}

/** S2: A1 page (points, top-left, y down) -> contract strokes in page units, grouped by A1 line. */
function toContractStrokes(p: any): { all: { points: Pt[] }[]; byLine: { points: Pt[] }[][] } {
  const k = PAGE.width / p.size.width;
  const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v));
  const stroke = (u: any) => {
    const points: Pt[] = [];
    for (let i = 0; i + 1 < u.centreline.length; i += 2) points.push({ x: clamp(u.centreline[i] * k, PAGE.width), y: clamp(u.centreline[i + 1] * k, PAGE.height) });
    return { points };
  };
  const units = new Map<number, any>(p.units.filter((u: any) => u.centreline !== null).map((u: any) => [u.id, u]));
  const byLine = p.regions.flatMap((r: any) => r.lines).sort((a: any, b: any) => a.bbox[1] - b.bbox[1]).map((l: any) => {
    const ids = new Set<number>(l.words.flatMap((w: number) => p.words[w].groups.flatMap((g: number) => p.groups[g].units)));
    return [...ids].sort((a, b) => a - b).filter((id) => units.has(id)).map((id) => stroke(units.get(id)));
  });
  return { all: [...units.values()].map(stroke), byLine };
}

/** Translation-invariant ink signature: stroke count, sorted point counts, ink extent. */
function signature(strokes: readonly (readonly (readonly [number, number])[])[]) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of strokes) for (const [x, y] of s) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return { n: strokes.length, counts: strokes.map((s) => s.length).sort((a, b) => a - b).join(','), w: x1 - x0, h: y1 - y0 };
}

/** S3: the offline helper behind A2's HelperTransport. Validates each wire request with A2's own protocol check. */
function fakeHelper(table: readonly { strokes: readonly { points: Pt[] }[]; line: Line }[]) {
  const known = table.map((t) => ({ line: t.line, sig: signature(t.strokes.map((s) => s.points.map((q) => [q.x, q.y] as const))) }));
  const requests: any[] = [];
  const transport = {
    async exchange(requestLine: string, signal: AbortSignal): Promise<string> {
      signal.throwIfAborted();
      const req = JSON.parse(requestLine);
      requests.push(req);
      assert.equal(M.rec.requestProblem(req), null, 'A2 sent a request that fails its own helper protocol check');
      assert.equal(req.input.kind, 'strokes');
      const s = signature(req.input.strokes);
      const hit = known.find((k) => k.sig.n === s.n && k.sig.counts === s.counts && Math.abs(k.sig.w - s.w) <= 0.5 && Math.abs(k.sig.h - s.h) <= 0.5);
      return JSON.stringify(hit === undefined
        ? { v: 1, id: req.id, status: 'error', error: { code: 'internal', retryable: false } }
        : { v: 1, id: req.id, status: 'ok', candidates: [{ content: hit.line.content, kind: hit.line.kind, confidence: hit.line.confidence }] });
    },
  };
  return { transport, requests };
}

/**
 * The composition (Agent 2's documented wiring, docs/agent2/INTEGRATION.md) with the stand-ins. This is the
 * shape the A2/A1 composition root must take; it is not one (test only).
 */
async function workflow(o: { lines: readonly Line[]; helperKnows?: (l: Line) => boolean; llmReply?: () => string }) {
  const { createMemoryStore } = M.store, { createMockDevice } = M.device, { createStubLlm } = M.llm;
  const device = createMockDevice([{ name: 'Synthetic notebook', folder: null, pages: [[]] }, { name: 'AI Control', folder: null, pages: [[]] }]);
  const entries = await device.listFolder(null, live());
  const nb = entries.find((e: any) => e.displayName === 'Synthetic notebook').handle;
  const control = entries.find((e: any) => e.displayName === 'AI Control').handle;
  const store = createMemoryStore();
  const llm = createStubLlm(o.llmReply ?? (() => MODEL_REPLY));

  const page = extractFixture(o.lines);
  const ink = toContractStrokes(page);
  const helper = fakeHelper(o.lines.flatMap((line, i) => (o.helperKnows ?? (() => true))(line) ? [{ strokes: ink.byLine[i]!, line }] : []));
  const recognizer = M.rec.createEnsembleRecognizer({
    recognizers: [M.rec.createHelperRegionRecognizer({ transport: helper.transport, model: M.rec.MODEL_DESCRIPTORS['stroke-native'], mock: true })],
  });

  const lock = M.act.createLockController(store);
  const engine = M.act.createActivationEngine(store, lock, { aiControlNotebook: control, identity: { notebookKey: async (n: string) => `a5-first-${n}`, pageKey: async () => null } });
  const responses = M.ai.createResponseStore(store);
  const chatbot = M.ai.createChatbot({ llm, profile: M.ai.QWEN25_1_5B_PROFILE, solvers: M.solvers.createScienceSolvers() });
  const flow = M.ai.createAnswerFlow({ engine, recognizer, chatbot, llmName: llm.name, mutex: M.act.createRequestMutex(), responses, now: () => new Date('2026-12-15T10:00:00Z') });
  const delivery = M.ai.createDeliveryCoordinator({ engine, responses, port: device, render: M.compose.renderResponsePdf });

  // Startup, then the owner's PC unlock and the baseline sweep over the watched notebooks (blank pages).
  await engine.recover();
  await lock.pcUnlock();
  const l = await lock.read();
  for (const n of [nb, control]) assert.equal(await flow.baseline(n, await device.exportPages(n, live()), live()), 'established');
  assert.equal(await engine.completeBaselineSweepChecked(l.epoch, [nb, control]), 'complete');

  // The student writes the question and ANSWER on the page (here: A1's reconstruction of the fixture ink).
  device.write('Synthetic notebook', 0, ink.all);
  const look = async () => {
    assert.notEqual(await engine.scope(nb), 'none', 'the AI is unexpectedly locked');
    return flow.handle(nb, await device.exportPages(nb, live()), live());
  };
  return { device, nb, store, llm, ink, helper, recognizer, engine, flow, delivery, look };
}

const lines = (question = QUESTION): Line[] => [
  { text: question, content: question, kind: 'math', confidence: 0.95, region: 'math' },
  { text: 'answer', content: 'ANSWER', kind: 'text', confidence: 0.97, region: 'text' },
];

describe('I8 first workflow: handwritten question to response PDF on the device (combined tree)', { skip }, () => {
  test('one verified answer is composed, rendered, delivered once, and the student page is untouched', async () => {
    const w = await workflow({ lines: lines() });

    // Seam A1 -> contract: every reconstructed point is in page coordinates.
    assert.ok(w.ink.all.length > 0 && w.ink.byLine.length === 2 && w.ink.byLine.every((s) => s.length > 0));
    for (const s of w.ink.all) for (const q of s.points) assert.ok(q.x >= 0 && q.x <= PAGE.width && q.y >= 0 && q.y <= PAGE.height);

    // Seam recognizer -> activation: A2's own validation of the real ensemble output passes the shared validator.
    const [exported] = await w.device.exportPages(w.nb, live());
    const recognized = await M.rec.recognizePage(w.recognizer, exported, live());
    assert.equal(recognized.status, 'ok');
    assert.ok(M.contracts.isRecognitionResult(recognized.result), 'recognition result fails the shared contract validator');
    assert.deepEqual(recognized.result.blocks.map((b: any) => [b.kind, b.content]), [['math', QUESTION], ['text', 'ANSWER']]);
    // Helper input is region-relative (the fixture ink starts ~130 units from the page origin).
    assert.equal(w.helper.requests.length, 2);
    for (const r of w.helper.requests) {
      const pts = r.input.strokes.flat();
      assert.ok(Math.min(...pts.map((q: number[]) => q[0])) < 20 && Math.min(...pts.map((q: number[]) => q[1])) < 20, 'helper input is not region-relative');
    }

    const before = JSON.stringify(await w.device.exportPages(w.nb, live()));
    const first = await w.look();
    assert.equal(first.status, 'done');
    assert.equal(first.mockRecognition, true, 'a test-double recognizer must be labelled as mock');
    assert.deepEqual(first.outcomes.map((x: any) => x.status), ['composed']);
    assert.equal(first.responses.length, 1, 'the ANSWER command was not answered');
    const response = first.responses[0];
    assert.equal(response.provenance.verified, true);
    assert.equal(response.provenance.recognition, 'mock');
    const text = M.compose.renderPlainText(response);
    assert.match(text, /x\s*=\s*4\b/, 'the A3 engine answer is not in the response');
    assert.match(text, /Verified by the calculation engine/);
    assert.match(text, /MOCK/);
    assert.equal(w.llm.calls.length, 1);

    const reports = await w.delivery.deliverPending(live());
    assert.deepEqual(reports.map((r: any) => [r.requestKey, r.status]), [[response.requestKey, 'delivered']]);
    assert.equal(w.device.uploads.length, 1, 'expected exactly one document on the device');
    const upload = w.device.uploads[0];
    assert.equal(upload.requestKey, response.requestKey);
    assert.deepEqual(upload.pdf, M.compose.renderResponsePdf(response), 'uploaded bytes differ from the rendered response');
    assert.ok(M.pdf.openPdf(upload.pdf).pages.length >= 1, 'A1 PDF reader cannot open the A2 response PDF');
    assert.deepEqual((await w.engine.ledger.list(['delivered'])).map((e: any) => e.key), [response.requestKey]);

    // Looking again and delivering again changes nothing: no second answer, model call or upload.
    const again = await w.look();
    assert.equal(again.responses.length, 0, 'the same command was answered twice');
    assert.deepEqual(await w.delivery.deliverPending(live()), []);
    assert.equal(w.device.uploads.length, 1);
    assert.equal(w.llm.calls.length, 1);
    assert.equal(JSON.stringify(await w.device.exportPages(w.nb, live())), before, 'the student page changed');
  });

  // First demonstration (project director, #3 7782250000): the shortest safe route needs no model execution. With
  // the model unavailable (a provider that refuses every call, as when model execution is not authorized), Agent 3's
  // engine alone solves the question, Agent 2 composes an engine-only answer, and it is delivered exactly once.
  test('[demo] with no model available, the engine alone answers the math question, and it is delivered once', async (t) => {
    const w = await workflow({ lines: lines(), llmReply: () => { throw new Error('model execution is not authorized'); } });
    const first = await w.look();
    assert.equal(first.status, 'done');
    assert.deepEqual(first.outcomes.map((x: any) => x.status), ['composed']);
    assert.equal(first.responses.length, 1, 'the ANSWER command was not answered');
    const response = first.responses[0];
    const text = M.compose.renderPlainText(response);
    t.diagnostic(`provenance ${JSON.stringify(response.provenance)}; warnings ${JSON.stringify(response.warnings)}`);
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
  });

  // I8-F1 (owner A3, with A2): a line mixing an instruction word and an equation, read as ONE math block, was
  // answered "Not supported" (fail-safe, unverified). A2 classifies this fixture line as math; a real helper
  // may too. Fixed at A3 bdbf998 (verified in I8 CP8); promoted from todo to a plain test in I9.
  test('a mixed line "solve 3x - 5 = 7" read as one math block is solved and verified', async () => {
    const w = await workflow({ lines: lines('solve 3x - 5 = 7') });
    const first = await w.look();
    assert.equal(first.responses.length, 1);
    assert.equal(first.responses[0].provenance.verified, true);
    assert.match(M.compose.renderPlainText(first.responses[0]), /x\s*=\s*4\b/);
  });

  test('a response cancelled before delivery is never uploaded', async () => {
    const w = await workflow({ lines: lines() });
    const first = await w.look();
    assert.equal(first.responses.length, 1);
    const key = first.responses[0].requestKey;
    assert.equal(await w.delivery.cancel(key), true);
    // A composed entry is abandoned at once (OD-1, durable marker); no later pass offers it for delivery.
    assert.deepEqual(await w.delivery.deliverPending(live()), [], 'a cancelled response was offered for delivery');
    assert.equal(w.device.uploads.length, 0);
    assert.deepEqual((await w.engine.ledger.list(['abandoned'])).map((e: any) => e.key), [key]);
  });

  test('when the helper cannot read the question, nothing is solved or guessed', async () => {
    const w = await workflow({ lines: lines(), helperKnows: (l) => l.kind === 'text' });
    const first = await w.look();
    assert.equal(first.status, 'done');
    assert.equal(w.llm.calls.length, 0, 'the model was asked about an unreadable question');
    assert.ok(first.outcomes.length === 1 && ['unreadable', 'clarification'].includes(first.outcomes[0].status), JSON.stringify(first.outcomes));
    const text = M.compose.renderPlainText(first.responses[0]);
    assert.match(text, /Could not read the question/);
    assert.doesNotMatch(text, /x\s*=\s*4\b/);
    assert.equal(first.responses[0].provenance.verified, false);
    assert.deepEqual((await w.delivery.deliverPending(live())).map((r: any) => r.status), ['delivered']);
  });

  // I9 (owner decisions D3 and D4): the Windows ink engine reports no confidence, so its helper returns
  // exactly 0.5 for every candidate (Agent 8 H1). At 0.5 a handwritten ANSWER (threshold 0.9) must
  // never activate on its own: nothing is answered, sent to the model or uploaded. D4's owner
  // confirmation on the PC (Agent 2, W3) is the only way such an ANSWER gets answered, and this test
  // must keep passing when it lands (no confidence is fabricated and no threshold is lowered).
  test('[I9] at the engine\'s fixed confidence 0.5, a handwritten ANSWER never activates on its own', async () => {
    const at05 = lines().map((l) => ({ ...l, confidence: 0.5 }));
    const w = await workflow({ lines: at05 });
    const first = await w.look();
    assert.equal(first.status, 'done');
    assert.equal(first.responses.length, 0, 'an ANSWER read at 0.5 was answered');
    assert.equal(w.llm.calls.length, 0, 'the model was called');
    assert.deepEqual(await w.delivery.deliverPending(live()), []);
    assert.equal(w.device.uploads.length, 0);
    const again = await w.look();
    assert.equal(again.responses.length, 0, 'answered on a later look');
  });

  // I8-F2 (owner A2): the fixed "could not read" sentence is labelled as AI-generated although no model was
  // called (composeClarification uses source 'general-knowledge'). Same class as R9-I01's open label aspect.
  test('the "could not read" reply is not labelled as AI-generated', { todo: 'I8-F2: owner A2 (composer source label)' }, async () => {
    const w = await workflow({ lines: lines(), helperKnows: (l) => l.kind === 'text' });
    const first = await w.look();
    assert.equal(w.llm.calls.length, 0);
    assert.doesNotMatch(M.compose.renderPlainText(first.responses[0]), /AI-generated|generated by a local AI model/);
  });
});

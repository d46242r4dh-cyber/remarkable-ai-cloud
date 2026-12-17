// Agent 5 (I3) mock end-to-end READINESS test. Test-only; NOT a production pipeline.
// Smallest workflow: discover → detect → recognize → validate activation → deterministic
// arithmetic → structured answer → PDF → persist → deliver (non-idempotent) → reconcile →
// no duplicate execution. No Ollama, no network, no filesystem, synthetic data only.
//
// Stage provenance (reported in every run):
//   discovery/detection/export: Agent 1 mock tablet (tests/mocks/mockDevice.ts, main)   [production mock]
//   persistence: Agent 1 memory store (tests/mocks/memoryStore.ts, main)                  [production mock]
//   PDF validation: Agent 1 validatePdfFormat (src/export/pdfFormat.ts, main)             [production code]
//   recognition: Agent 5 fixture recognizer                                               [stand-in for Agent 2]
//   activation + lifecycle: Agent 5 reference models                                      [stand-in for Agent 2]
//   solver: Agent 3 createScienceSolvers if A5_IMPL_A3 is set, else reference stand-in
//   PDF rendering: Agent 2 composeResponse/renderResponsePdf if A5_IMPL_A2 is set, else reference writer
//   transport: Agent 5 non-idempotent tablet model                                        [stand-in for Agent 1 uploader]
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AnswerDocument, AnswerRequest, NotebookHandle, NotebookPage, SubjectSolver } from '../../../src/contracts/index.ts';
import { createMockDevice } from '../../mocks/mockDevice.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';
import { ActivationModel } from '../../agent5/models/activation.ts';
import type { Command, Page } from '../../agent5/models/activation.ts';
import {
  NonIdempotentTablet, complete, deliver, move, ownerDecision, reconcile, reserve, storeComposed, titleFor,
} from '../../agent5/models/lifecycle.ts';
import type { Entry } from '../../agent5/models/lifecycle.ts';
import { importImpl } from '../../agent5/compat/harness.ts';
import { line, pdfIsValid, recognizeStrokes, referenceArithmetic, referencePdf, strokeIdentity, syntheticRequest } from '../../fixtures/agent5/syntheticPipeline.ts';

const CONTROL = 'nb-2';
const COMMANDS: Record<string, Command['kind']> = { 'ANSWER': 'ANSWER', 'LOCK AI': 'LOCK_AI', 'UNLOCK AI': 'UNLOCK_AI' };

// Optional production stages (imported read-only from another checkout).
const a3 = await importImpl<{ createScienceSolvers(): readonly SubjectSolver[]; pickSolver(s: readonly SubjectSolver[], r: AnswerRequest): SubjectSolver | null }>('A3', 'src/subjects/math/shared/registry.ts');
const a2 = await importImpl<{ composeResponse(d: AnswerDocument, o: unknown): unknown; renderResponsePdf(r: unknown): Uint8Array }>('A2', 'src/output/compose/index.ts');
export const STAGES = { solver: a3 === null ? 'reference stand-in' : 'Agent 3 production', renderer: a2 === null ? 'reference writer' : 'Agent 2 production' };

interface Options { failPages?: Set<number>; beforeDeliver?: (h: Harness) => void; signal?: AbortSignal }

class Harness {
  readonly device = createMockDevice([
    { name: 'Synthetic maths', folder: null, pages: [[], []] },
    { name: 'Synthetic AI Control', folder: null, pages: [[]] },
  ]);
  readonly activation = new ActivationModel(CONTROL);
  readonly tablet = new NonIdempotentTablet();
  readonly entries: Entry[] = [];
  readonly log: string[] = [];
  readonly docs: AnswerDocument[] = [];
  readonly store: ReturnType<typeof createMemoryStore>;
  constructor(store = createMemoryStore()) { this.store = store; }

  async unlockAndBaseline(o: Options = {}): Promise<void> {
    this.activation.pcUnlock();
    for (const e of await this.device.listFolder(null)) if (e.kind === 'notebook') await this.process(e.handle, await this.device.exportPages(e.handle), o);
  }

  async poll(o: Options = {}): Promise<void> {
    for (const ev of await this.device.pollChanges()) await this.process(ev.notebook, await this.device.exportPages(ev.notebook), o);
  }

  async process(nb: NotebookHandle, pages: readonly NotebookPage[], o: Options): Promise<void> {
    const recognized = new Map<number, ReturnType<typeof recognizeStrokes>>();
    const batchPages: Page[] = pages.map((p) => {
      if (o.failPages?.has(p.pageIndex)) return { index: p.pageIndex, recognized: false, commands: [] };
      const blocks = recognizeStrokes(p.strokes ?? []);
      recognized.set(p.pageIndex, blocks);
      const commands = blocks.flatMap((b, i) => COMMANDS[b.content] === undefined ? [] : [{ kind: COMMANDS[b.content]!, confidence: b.confidence, identity: strokeIdentity(p.strokes![i]!) }]);
      return { index: p.pageIndex, recognized: true, commands };
    });
    const { answers, notes } = this.activation.process({ notebook: nb, expectedPages: pages.length, pages: batchPages });
    this.log.push(...notes);
    for (const a of answers) await this.answer(a.identity, a.epoch, pages, recognized, o);
  }

  private async answer(identity: string, epoch: string, pages: readonly NotebookPage[], rec: Map<number, ReturnType<typeof recognizeStrokes>>, o: Options): Promise<void> {
    const ledgerKey = `act-${identity}`;
    // Exactly-once reservation through the real store mock (survives a simulated restart).
    if (!(await this.store.putIfAbsent('ledger', ledgerKey, new TextEncoder().encode(epoch)))) { this.log.push('ledger-duplicate'); return; }
    const page = pages.find((p) => (p.strokes ?? []).some((s) => strokeIdentity(s) === identity))!;
    const blocks = rec.get(page.pageIndex)!;
    const cmdY = blocks.find((b, i) => strokeIdentity(page.strokes![i]!) === identity)!.bbox.y;
    const question = blocks.filter((b) => b.kind === 'math' && b.bbox.y < cmdY);
    const e = reserve(ledgerKey, epoch);
    this.entries.push(e);
    move(e, 'processing');
    const request = syntheticRequest(question, page.pageIndex);
    const doc = await solve(request);
    if (doc === null) { move(e, 'no-op'); return; }
    this.docs.push(doc);
    const pdf = a2 === null ? referencePdf(doc)
      : a2.renderResponsePdf(a2.composeResponse(doc, { requestKey: e.responseId, recognizer: { name: 'agent5-fixture', mock: true }, llmName: null, now: new Date(Date.UTC(2026, 0, 1)) }));
    if (!pdfIsValid(pdf)) { move(e, 'failed', 'invalid-pdf'); return; }
    storeComposed(e, pdf);
    assert.equal(await this.store.putIfAbsent('activation', `pdf-${e.responseId}`, pdf), true);
    o.beforeDeliver?.(this);
    deliver(e, this.tablet, { locked: this.activation.lock.locked, epoch: this.activation.lock.epoch }, undefined, o.signal);
    if (e.state === 'delivered') complete(e);
  }

  reconcileUnknown(): void {
    const listed = this.tablet.list();
    for (const e of this.entries.filter((x) => x.state === 'delivery-unknown')) {
      reconcile(e, listed.includes(titleFor(e)) ? 'present' : 'absent-immediate-listing');
      if (e.state === 'delivered') complete(e);
    }
  }
}

async function solve(request: AnswerRequest): Promise<AnswerDocument | null> {
  if (a3 !== null) {
    const solver = a3.pickSolver(a3.createScienceSolvers(), request);
    if (solver === null) return null;
    const r = await solver.solve(request, new AbortController().signal);
    return { request, sections: r.sections, verified: r.verified, warnings: r.warnings };
  }
  const v = referenceArithmetic(request);
  if (v === null) return null;
  return { request, sections: [{ heading: 'Final answer', text: v.text, source: 'engine' }], verified: true, warnings: [] };
}

const pdfText = (b: Uint8Array) => new TextDecoder('latin1').decode(b);
const write = (h: Harness, page: number, lines: Parameters<typeof line>[]) => h.device.write('Synthetic maths', page, lines.map((l) => line(...l)));

describe(`mock end-to-end readiness (solver: ${STAGES.solver}; renderer: ${STAGES.renderer})`, () => {
  test('happy path: one new ANSWER → exactly one valid response PDF; re-polls and a restart never duplicate', async () => {
    const h = new Harness();
    await h.unlockAndBaseline();                                   // 1. discover + complete baseline
    write(h, 0, [['2 + 3', 100], ['ANSWER', 200]]);                // 2. a new authorized question
    await h.poll();                                                // 3–9
    assert.equal(h.tablet.documents.length, 1);
    const e = h.entries[0]!;
    assert.equal(e.state, 'completed');
    assert.ok(pdfIsValid(h.tablet.documents[0]!.bytes));
    if (a2 === null) assert.match(pdfText(h.tablet.documents[0]!.bytes), /2 \+ 3 = 5/);
    assert.ok(h.docs[0]!.sections.some((s) => /(^|[^0-9])5([^0-9]|$)/.test(s.text)), 'the structured answer states 5');
    assert.equal(h.docs[0]!.verified, true);
    // 11. no duplicate execution: a second poll, a re-export and a restart with the same store.
    await h.poll();
    await h.process('nb-1' as NotebookHandle, await h.device.exportPages('nb-1' as NotebookHandle), {});
    const restarted = new Harness(h.store);
    await restarted.unlockAndBaseline();                           // fresh process, empty notebook state
    restarted.device.write('Synthetic maths', 0, [line('2 + 3', 100), line('ANSWER', 200)]);
    await restarted.poll();                                        // same command identity seen as "new"
    assert.ok(restarted.log.includes('ledger-duplicate'), 'the persisted ledger reservation stops it');
    assert.equal(h.tablet.documents.length + restarted.tablet.documents.length, 1);
  });

  test('incomplete recognition on the first look after unlock: the ANSWER written while locked never activates', async () => {
    const h = new Harness();
    h.activation.pcLock();
    write(h, 0, [['7 + 5', 100], ['ANSWER', 200]]);                // written while locked
    await h.poll();                                                // locked: nothing read
    await h.unlockAndBaseline({ failPages: new Set([0]) });        // page 0 fails recognition
    assert.ok(h.log.includes('baseline-incomplete'));
    await h.process('nb-1' as NotebookHandle, await h.device.exportPages('nb-1' as NotebookHandle), {}); // complete now
    await h.process('nb-1' as NotebookHandle, await h.device.exportPages('nb-1' as NotebookHandle), {});
    assert.equal(h.tablet.sent.length, 0);
  });

  test('lock applied, or lock then unlock, between composition and delivery: nothing is uploaded', async () => {
    for (const change of [(x: Harness) => x.activation.pcLock(), (x: Harness) => { x.activation.pcLock(); x.activation.pcUnlock(); }]) {
      const h = new Harness();
      await h.unlockAndBaseline();
      write(h, 0, [['2 + 3', 100], ['ANSWER', 200]]);
      await h.poll({ beforeDeliver: change });
      assert.equal(h.entries[0]!.state, 'abandoned');
      assert.equal(h.tablet.sent.length, 0);
    }
  });

  test('a handwritten LOCK AI wins over an ANSWER in the same batch', async () => {
    const h = new Harness();
    await h.unlockAndBaseline();
    write(h, 0, [['2 + 3', 100], ['ANSWER', 200], ['LOCK AI', 300]]);
    await h.poll();
    assert.equal(h.activation.lock.locked, true);
    assert.equal(h.tablet.sent.length, 0);
  });

  test('cancellation before delivery abandons without uploading', async () => {
    const h = new Harness();
    await h.unlockAndBaseline();
    write(h, 0, [['2 + 3', 100], ['ANSWER', 200]]);
    const ac = new AbortController(); ac.abort();
    await h.poll({ signal: ac.signal });
    assert.equal(h.entries[0]!.state, 'abandoned');
    assert.equal(h.tablet.sent.length, 0);
  });

  test('unknown outcome (lost confirmation, delayed listing): no second upload; later reconciliation confirms', async () => {
    const h = new Harness();
    h.tablet.next = ['lost-confirmation'];
    h.tablet.listingDelay = 1;
    await h.unlockAndBaseline();
    write(h, 0, [['12 + 30', 100], ['ANSWER', 200]]);
    await h.poll();
    assert.equal(h.entries[0]!.state, 'delivery-unknown');
    h.reconcileUnknown();                                          // immediate listing: not visible yet
    assert.equal(h.entries[0]!.state, 'delivery-unknown');
    await h.poll();                                                // nothing changed: no new attempt
    h.reconcileUnknown();                                          // now visible
    assert.equal(h.entries[0]!.state, 'completed');
    assert.equal(h.tablet.documents.length, 1);
    assert.equal(h.tablet.sent.length, 1);
  });

  test('corrupt stored bytes after an ambiguous outcome: no re-render, no re-upload; owner decides', async () => {
    const h = new Harness();
    h.tablet.next = ['ambiguous-not-stored'];
    await h.unlockAndBaseline();
    write(h, 0, [['2 + 3', 100], ['ANSWER', 200]]);
    await h.poll();
    const e = h.entries[0]!;
    e.pdf![30] ^= 0xff;
    assert.throws(() => ownerDecision(e, 'retry-original-bytes'));
    assert.equal(e.state, 'needs-owner');
    assert.equal(h.tablet.sent.length, 1);
    assert.equal(h.tablet.documents.length, 0);
  });
});

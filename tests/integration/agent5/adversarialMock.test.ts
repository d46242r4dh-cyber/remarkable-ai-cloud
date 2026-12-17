// Agent 5 (I4 Part D) ADVERSARIAL mock integration. Test-only; NOT a production pipeline.
// No Ollama, no tablet, no network, no filesystem; synthetic data only.
//
// Stage provenance (every limitation is explicit):
//   discovery / export / change polling: Agent 1 mock device (tests/mocks/mockDevice.ts, main)   [production mock]
//   ledger persistence: Agent 1 memory store (main), or the Agent 5 versioned-store model where
//     CAS / revisions / limits are needed (P2 not implemented in production)                       [reference]
//   PDF validation: Agent 1 validatePdfFormat (main)                                               [production code]
//   recognition: Agent 5 fixture recognizer                                                         [stand-in for Agent 2]
//   activation, lifecycle, delivery: Agent 5 reference models (Agent 2's production activation and
//     delivery fail the I3/I4 adapters, see docs/agent5/I4-VERIFICATION.md)                          [reference]
//   identity: Agent 5 P3 fixture (documentId + pageId + stroke digest); the mock device has no
//     document ids, so the harness assigns synthetic ones                                            [reference]
//   solver: reference exact evaluator (P5 fixture); hint policy: P6 structured-authorization fixture [reference]
//   transport: Agent 5 non-idempotent tablet model                                                   [reference]
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { NotebookHandle, NotebookPage, Stroke } from '../../../src/contracts/index.ts';
import { createMockDevice } from '../../mocks/mockDevice.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';
import { ActivationModel } from '../../agent5/models/activation.ts';
import type { Command, Page } from '../../agent5/models/activation.ts';
import { NonIdempotentTablet, complete, deliver, move, ownerDecision, reconcile, recover, reserve, storeComposed, titleFor } from '../../agent5/models/lifecycle.ts';
import type { Entry } from '../../agent5/models/lifecycle.ts';
import { SimFs, StoreError, VersionedStoreModel } from '../../agent5/models/versionedStore.ts';
import { commandIdentity, ledgerKey } from '../../fixtures/agent5/contracts/identity.ts';
import { evaluateExact, show } from '../../fixtures/agent5/contracts/verification.ts';
import { authorize, type Section } from '../../fixtures/agent5/contracts/structuredAuthorization.ts';
import { line, pdfIsValid, recognizeStrokes, strokeIdentity } from '../../fixtures/agent5/syntheticPipeline.ts';
import type { FixtureText } from '../../fixtures/agent5/syntheticPipeline.ts';
import { createHash } from 'node:crypto';

export const LIMITATION = 'reference activation, lifecycle, identity and hint policy (production interfaces fail or are missing; see I4-VERIFICATION)';
const COMMANDS: Record<string, Command['kind']> = { 'ANSWER': 'ANSWER', 'LOCK AI': 'LOCK_AI', 'UNLOCK AI': 'UNLOCK_AI' };
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
const enc = new TextEncoder();
const digest = (s: string) => createHash('sha256').update(s).digest('hex');

function minimalPdf(text: string): Uint8Array {
  const esc = text.replace(/[()\\]/g, (c) => '\\' + c);
  const content = `BT /F1 12 Tf 72 720 Td (${esc}) Tj ET`;
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let out = '%PDF-1.4\n'; const offs: number[] = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return enc.encode(out);
}

interface Opts {
  readonly failPages?: ReadonlySet<number>;
  readonly dropPages?: ReadonlySet<number>;   // export omits these pages (incomplete coverage)
  readonly stripIdentity?: boolean;           // command identity unavailable
  readonly duringGeneration?: (h: Harness) => void;
  readonly beforeDeliver?: (h: Harness) => void;
  readonly hintMode?: boolean;
  readonly bigAnswer?: number;                // pad the rendered answer to this many bytes
}

class Harness {
  readonly device = createMockDevice([
    { name: 'Synthetic maths', folder: null, pages: [[], []] },
    { name: 'Synthetic AI Control', folder: null, pages: [[]] },
    { name: 'Synthetic copy', folder: null, pages: [[]] },
  ]);
  readonly activation = new ActivationModel('doc-control');
  readonly tablet = new NonIdempotentTablet();
  readonly entries: Entry[] = [];
  readonly log: string[] = [];
  readonly outputs: string[] = [];
  /** Synthetic stable document ids per handle (the mock device has none). */
  readonly docIds = new Map<string, string>([['nb-1', 'doc-maths'], ['nb-2', 'doc-control'], ['nb-3', 'doc-copy-0']]);
  readonly store: ReturnType<typeof createMemoryStore>;
  constructor(store = createMemoryStore()) { this.store = store; }

  async unlockAndBaseline(o: Opts = {}): Promise<void> {
    this.activation.pcUnlock();
    for (const e of await this.device.listFolder(null)) if (e.kind === 'notebook') await this.process(e.handle, await this.device.exportPages(e.handle), o);
  }
  async poll(o: Opts = {}): Promise<void> {
    for (const ev of await this.device.pollChanges()) await this.process(ev.notebook, await this.device.exportPages(ev.notebook), o);
  }
  async look(handle: string, o: Opts = {}): Promise<void> {
    await this.process(handle as NotebookHandle, await this.device.exportPages(handle as NotebookHandle), o);
  }

  async process(nb: NotebookHandle, pages: readonly NotebookPage[], o: Opts): Promise<void> {
    if (this.activation.lock.locked && this.docIds.get(nb) !== 'doc-control') { this.log.push('locked-scope'); return; }
    const documentId = this.docIds.get(nb)!;
    const expectedPages = pages.length;
    const visible = pages.filter((p) => !o.dropPages?.has(p.pageIndex));
    const rec = new Map<number, ReturnType<typeof recognizeStrokes>>();
    const batch: Page[] = visible.map((p) => {
      if (o.failPages?.has(p.pageIndex)) return { index: p.pageIndex, recognized: false, commands: [] };
      const blocks = recognizeStrokes(p.strokes ?? []); rec.set(p.pageIndex, blocks);
      const commands = blocks.flatMap((b, i) => COMMANDS[b.content] === undefined ? [] : [{
        kind: COMMANDS[b.content]!, confidence: b.confidence,
        identity: o.stripIdentity === true ? null
          : commandIdentity({ documentId, idProvenStable: true }, { pageId: `${documentId}-p${p.pageIndex}`, pageIndex: p.pageIndex }, digest(strokeIdentity(p.strokes![i]!))),
      }]);
      return { index: p.pageIndex, recognized: true, commands };
    });
    const { answers, notes } = this.activation.process({ notebook: documentId, expectedPages, pages: batch });
    this.log.push(...notes);
    for (const a of answers) await this.answer(a.identity, a.epoch, visible, rec, o);
  }

  private async answer(identity: string, epoch: string, pages: readonly NotebookPage[], rec: Map<number, ReturnType<typeof recognizeStrokes>>, o: Opts): Promise<void> {
    const key = ledgerKey(identity, 'ANSWER');
    if (!(await this.store.putIfAbsent('ledger', key, enc.encode(epoch)))) { this.log.push('ledger-duplicate'); return; }
    const e = reserve(key, epoch); this.entries.push(e); move(e, 'processing');
    // locate the question above the command
    let question = '';
    for (const p of pages) {
      const blocks = rec.get(p.pageIndex) ?? [];
      const ci = blocks.findIndex((b) => b.content === 'ANSWER');
      if (ci >= 0) question = blocks.filter((b) => b.kind === 'math' && b.bbox.y < blocks[ci]!.bbox.y).map((b) => b.content).join(' ');
    }
    o.duringGeneration?.(this);
    if (!this.activation.stillAuthorized(epoch)) { move(e, 'abandoned', 'lock-during-generation'); return; }
    const r = evaluateExact(question);
    if ('error' in r) { move(e, 'no-op', r.error); return; }
    let sections: Section[] = [
      { role: 'concept', items: [{ field: 'text', value: 'Add the fractions over a common denominator.', disclosure: 'none' }] },
      { role: 'answer', items: [{ field: 'text', value: `${question.replace(/=\s*$/, '').trim()} = ${show(r.value)}`, disclosure: 'protected' }] },
      { role: 'hint', items: [{ field: 'formula', value: `x = ${show(r.value)}`, disclosure: 'protected' }, { field: 'graph', value: [[Number(r.value.n) / Number(r.value.d), 0]], disclosure: 'protected' }] },
    ];
    if (o.hintMode === true) sections = authorize(sections, 'hint-only', { values: [{ n: Number(r.value.n), d: Number(r.value.d) }], symbols: [] }).sections as Section[];
    const text = sections.flatMap((s) => s.items.map((i) => typeof i.value === 'string' ? i.value : JSON.stringify(i.value))).join(' | ') + (o.bigAnswer ? ' '.repeat(o.bigAnswer) : '');
    this.outputs.push(text);
    const pdf = minimalPdf(text);
    if (pdf.length > MAX_RESPONSE_BYTES) { move(e, 'failed', 'pdf-too-large'); this.log.push('LIMIT response-pdf'); return; }
    assert.ok(pdfIsValid(pdf));
    storeComposed(e, pdf);
    await this.store.putIfAbsent('activation', `pdf-${e.responseId}`, pdf);
    o.beforeDeliver?.(this);
    deliver(e, this.tablet, { locked: this.activation.lock.locked, epoch: this.activation.lock.epoch });
    if (e.state === 'delivered') complete(e);
  }

  reconcileAll(): void {
    const listed = this.tablet.list();
    for (const e of this.entries.filter((x) => x.state === 'delivery-unknown')) {
      reconcile(e, listed.includes(titleFor(e)) ? 'present' : 'absent-immediate-listing');
      if (e.state === 'delivered') complete(e);
    }
  }
}

const w = (h: Harness, nb: string, page: number, lines: [FixtureText, number][]) => h.device.write(nb, page, lines.map(([t, y]) => line(t, y)));

describe(`adversarial mock integration (${LIMITATION})`, () => {
  test('1. incomplete recognition coverage: an export missing a page prevents the baseline', async () => {
    const h = new Harness();
    h.activation.pcLock();
    w(h, 'Synthetic maths', 1, [['2 + 3', 100], ['ANSWER', 200]]);
    await h.unlockAndBaseline({ dropPages: new Set([1]) });
    assert.ok(h.log.includes('baseline-incomplete'));
    await h.look('nb-1'); await h.look('nb-1');
    assert.equal(h.tablet.sent.length, 0, 'the ANSWER written while locked is part of the eventual complete baseline');
  });

  test('2. recognition failure during unlock: no baseline, the old ANSWER never activates', async () => {
    const h = new Harness();
    h.activation.pcLock();
    w(h, 'Synthetic maths', 0, [['7 + 5', 100], ['ANSWER', 200]]);
    await h.unlockAndBaseline({ failPages: new Set([0]) });
    assert.ok(h.log.includes('baseline-incomplete'));
    await h.look('nb-1'); await h.look('nb-1');
    assert.equal(h.tablet.sent.length, 0);
  });

  test('3. missing command identity: ANSWER never authorized; LOCK AI still locks and is reported', async () => {
    const h = new Harness();
    await h.unlockAndBaseline();
    w(h, 'Synthetic maths', 0, [['2 + 3', 100], ['ANSWER', 200]]);
    await h.poll({ stripIdentity: true });
    assert.ok(h.log.includes('identity-missing'));
    assert.equal(h.tablet.sent.length, 0);
    w(h, 'Synthetic AI Control', 0, [['LOCK AI', 100]]);
    await h.poll({ stripIdentity: true });
    assert.equal(h.activation.lock.locked, true);
    assert.ok(h.log.includes('lock-unidentifiable-needs-user'));
  });

  test('4. LOCK during response generation: abandoned, nothing uploaded', async () => {
    const h = new Harness();
    await h.unlockAndBaseline();
    w(h, 'Synthetic maths', 0, [['2 + 3', 100], ['ANSWER', 200]]);
    await h.poll({ duringGeneration: (x) => x.activation.pcLock() });
    assert.equal(h.entries[0]!.state, 'abandoned');
    assert.equal(h.tablet.sent.length, 0);
  });

  test('5. LOCK during delivery reconciliation: an owner-authorized retry is refused while locked', async () => {
    const h = new Harness();
    h.tablet.next = ['ambiguous-not-stored'];
    await h.unlockAndBaseline();
    w(h, 'Synthetic maths', 0, [['2 + 3', 100], ['ANSWER', 200]]);
    await h.poll();
    const e = h.entries[0]!;
    assert.equal(e.state, 'delivery-unknown');
    h.activation.pcLock();
    h.reconcileAll();
    assert.equal(e.state, 'delivery-unknown', 'not visible: still unknown, no retry');
    ownerDecision(e, 'retry-original-bytes');
    deliver(e, h.tablet, { locked: h.activation.lock.locked, epoch: h.activation.lock.epoch });
    assert.equal(e.state, 'abandoned');
    assert.equal(h.tablet.sent.length, 1, 'only the original ambiguous attempt');
  });

  test('6. stale response after lock and unlock: not delivered, and the command is not re-answered in the new epoch', async () => {
    const h = new Harness();
    await h.unlockAndBaseline();
    w(h, 'Synthetic maths', 0, [['2 + 3', 100], ['ANSWER', 200]]);
    await h.poll({ beforeDeliver: (x) => { x.activation.pcLock(); x.activation.pcUnlock(); } });
    assert.equal(h.entries[0]!.state, 'abandoned');
    await h.look('nb-1'); await h.look('nb-1');
    assert.equal(h.tablet.sent.length, 0);
    assert.equal(h.entries.length, 1);
  });

  test('7. a copied notebook containing an old ANSWER: new identity, baselined, never answered', async () => {
    const h = new Harness();
    await h.unlockAndBaseline();
    w(h, 'Synthetic maths', 0, [['2 + 3', 100], ['ANSWER', 200]]);
    await h.poll();
    assert.equal(h.tablet.documents.length, 1);
    // The copy appears as a NEW document (new id) with the same strokes.
    h.docIds.set('nb-3', 'doc-copy-1');
    w(h, 'Synthetic copy', 0, [['2 + 3', 100], ['ANSWER', 200]]);
    await h.poll();
    await h.look('nb-3');
    assert.equal(h.tablet.documents.length, 1, 'the copied old command is part of the copy\'s first-look baseline');
    // Only a NEW command written after the baseline activates.
    w(h, 'Synthetic copy', 0, [['2 + 3', 100], ['ANSWER', 200], ['12 + 30', 300], ['ANSWER', 400]]);
    await h.poll();
    assert.equal(h.tablet.documents.length, 2);
    // Ambiguous identity (no reliable id evidence) fails closed for a genuinely new command.
    h.log.length = 0;
    w(h, 'Synthetic copy', 0, [['2 + 3', 100], ['ANSWER', 200], ['12 + 30', 300], ['ANSWER', 400], ['7 + 5', 500], ['ANSWER', 600]]);
    await h.poll({ stripIdentity: true });
    assert.ok(h.log.includes('identity-missing'));
    assert.equal(h.tablet.documents.length, 2);
  });

  test('8. corrupted stored response bytes before any attempt: failed, no upload, no silent re-render', async () => {
    const h = new Harness();
    await h.unlockAndBaseline();
    w(h, 'Synthetic maths', 0, [['2 + 3', 100], ['ANSWER', 200]]);
    await h.poll({ beforeDeliver: (x) => { x.entries[0]!.pdf![40] ^= 0x01; } });
    assert.equal(h.entries[0]!.state, 'failed');
    assert.equal(h.tablet.sent.length, 0);
  });

  test('9. unknown upload outcome: an immediate absent listing does not trigger a second upload', async () => {
    const h = new Harness();
    h.tablet.next = ['ambiguous-not-stored'];
    await h.unlockAndBaseline();
    w(h, 'Synthetic maths', 0, [['2 + 3', 100], ['ANSWER', 200]]);
    await h.poll();
    for (let i = 0; i < 3; i++) { h.reconcileAll(); await h.poll(); }
    assert.equal(h.entries[0]!.state, 'delivery-unknown');
    assert.equal(h.tablet.sent.length, 1);
  });

  test('10. delayed document visibility: unknown until the listing shows it, then completed once', async () => {
    const h = new Harness();
    h.tablet.next = ['lost-confirmation'];
    h.tablet.listingDelay = 3;
    await h.unlockAndBaseline();
    w(h, 'Synthetic maths', 0, [['12 + 30', 100], ['ANSWER', 200]]);
    await h.poll();
    for (let i = 0; i < 3; i++) { h.reconcileAll(); assert.equal(h.entries[0]!.state, 'delivery-unknown'); }
    h.reconcileAll();
    assert.equal(h.entries[0]!.state, 'completed');
    assert.equal(h.tablet.documents.length, 1);
  });

  test('11. duplicate-capable transport: the tablet stores duplicates, the workflow still sends once', async () => {
    const raw = new NonIdempotentTablet();
    raw.upload('t', enc.encode('%PDF-x')); raw.upload('t', enc.encode('%PDF-x'));
    assert.equal(raw.documents.length, 2, 'the transport is genuinely duplicate-capable');
    const h = new Harness();
    await h.unlockAndBaseline();
    w(h, 'Synthetic maths', 0, [['2 + 3', 100], ['ANSWER', 200]]);
    for (let i = 0; i < 5; i++) { await h.poll(); await h.look('nb-1'); }
    assert.equal(h.tablet.documents.length, 1);
  });

  test('12. restart after interrupted delivery: in-flight delivery becomes unknown, never re-sent', async () => {
    const h = new Harness();
    await h.unlockAndBaseline();
    w(h, 'Synthetic maths', 0, [['2 + 3', 100], ['ANSWER', 200]]);
    h.tablet.next = ['lost-confirmation'];
    await h.poll();
    const e = h.entries[0]!;
    // Simulate the crash window: durable 'delivery-pending' with the process gone.
    e.state = 'delivery-pending';
    recover(e);
    assert.equal(e.state, 'delivery-unknown');
    const restarted = new Harness(h.store);
    await restarted.unlockAndBaseline();
    w(restarted, 'Synthetic maths', 0, [['2 + 3', 100], ['ANSWER', 200]]);
    await restarted.poll();
    assert.ok(restarted.log.includes('ledger-duplicate'));
    assert.equal(h.tablet.sent.length + restarted.tablet.sent.length, 1);
    h.reconcileAll();
    assert.equal(e.state, 'completed');
  });

  test('13. storage revision conflicts: two processes reserving and updating the same records — one wins, none overwrites', () => {
    const fs = new SimFs();
    const p1 = new VersionedStoreModel(fs, 'p1'); const p2 = new VersionedStoreModel(fs, 'p2');
    const k = 'act-race';
    assert.equal(p1.compareAndSet(k, 0, enc.encode('p1')), true);
    assert.equal(p2.compareAndSet(k, 0, enc.encode('p2')), false, 'the second reservation loses');
    // Lock state updated from a stale revision is refused (no lost unlock/lock).
    assert.equal(p1.compareAndSet('lock', 0, enc.encode('locked')), true);
    assert.equal(p2.compareAndSet('lock', 1, enc.encode('unlocked')), true);
    assert.equal(p1.compareAndSet('lock', 1, enc.encode('locked-again')), false, 'stale revision rejected');
    const r = p1.read('lock');
    assert.equal(r.status === 'ok' && new TextDecoder().decode(r.value), 'unlocked');
  });

  test('14. size limits: oversize records and response PDFs are refused visibly, never truncated', async () => {
    const st = new VersionedStoreModel(new SimFs(), 'w');
    assert.throws(() => st.compareAndSet('big', 0, new Uint8Array(64 * 1024 + 1)), (e: unknown) => e instanceof StoreError && e.code === 'LIMIT');
    assert.equal(st.read('big').status, 'absent', 'nothing partial was published');
    const h = new Harness();
    await h.unlockAndBaseline();
    w(h, 'Synthetic maths', 0, [['2 + 3', 100], ['ANSWER', 200]]);
    await h.poll({ bigAnswer: MAX_RESPONSE_BYTES });
    assert.equal(h.entries[0]!.state, 'failed');
    assert.ok(h.log.includes('LIMIT response-pdf'));
    assert.equal(h.tablet.sent.length, 0);
  });

  test('15. hint-only: the answer is not disclosed through formulas or graphs', async () => {
    const h = new Harness();
    await h.unlockAndBaseline();
    w(h, 'Synthetic maths', 0, [['3/4 + 1/6 =', 100], ['ANSWER', 200]]);
    await h.poll({ hintMode: true });
    const out = h.outputs[0]!;
    assert.ok(!/11\/12|0\.916/.test(out), out);
    assert.ok(out.includes('common denominator'));
    assert.equal(h.tablet.documents.length, 1);
  });

  test('16. trailing equals: recognized and evaluated exactly, but never activates without ANSWER', async () => {
    const h = new Harness();
    await h.unlockAndBaseline();
    w(h, 'Synthetic maths', 0, [['3/4 + 1/6 =', 100], ['2 + 3 =', 200]]);
    await h.poll(); await h.look('nb-1');
    assert.equal(h.entries.length, 0, 'no activation from "=" alone');
    assert.equal(h.tablet.sent.length, 0);
    w(h, 'Synthetic maths', 0, [['3/4 + 1/6 =', 100], ['ANSWER', 200]]);
    await h.poll();
    assert.match(h.outputs[0]!, /3\/4 \+ 1\/6 = 11\/12/);
    assert.equal(h.tablet.documents.length, 1);
  });
});

// Keep the type import used under strip-only execution.
export type _S = Stroke;

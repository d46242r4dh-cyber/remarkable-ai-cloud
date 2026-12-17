// Agent 5 (I3) compatibility run: the K-7 activation and K-3..K-6 delivery reference scenarios
// executed against Agent 2's REAL implementation (read-only, A5_IMPL_A2). The shared rig lives in
// ./a2rig.ts since I5. Cases the production code violates FAIL and are marked
// `// expected production-fail at <commit>: <defect>`.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Any as AnyT, Line } from './a2rig.ts';
import { skipReason } from './harness.ts';
import { LOCK, NOTES, OTHER_QUESTION, QUESTION, SyntheticTablet, coordinator, go, prodTest, rig, sha, statuses } from './a2rig.ts';
type Any = AnyT;

// =============================================================================================
// K-7 activation safety

describe('A2 compat: K-7 activation safety', () => {
  prodTest('[K-7] (1) a missing or corrupt lock state means locked; nothing outside AI Control is read', async (impl) => {
    const r = await rig(impl);
    r.setPage(r.NB, 0, QUESTION);
    assert.equal((await r.lock.read()).locked, true, 'fresh installation: locked');
    assert.equal(await r.engine.scope(r.NB), 'none');
    const fresh = await r.look();
    assert.equal(fresh.status, 'locked');
    assert.equal(r.recognized(), 0, 'nothing recognized while locked');

    await r.lock.pcUnlock();
    assert.equal((await r.lock.read()).locked, false);
    for (const garbage of ['{not json', JSON.stringify({ v: 2, locked: false, source: 'pc', examUntil: null, epoch: '', updatedAt: 'x' }), '']) {
      await r.store.put('lock', 'state', new TextEncoder().encode(garbage));
      assert.equal((await r.lock.read()).locked, true, `corrupt lock record ${JSON.stringify(garbage)} reads as locked`);
      assert.equal((await r.look()).status, 'locked');
    }
    await r.store.delete('lock', 'state');
    assert.equal((await r.lock.read()).locked, true, 'missing lock record reads as locked');
    assert.equal(await r.engine.stillUnlocked(), false);
    assert.equal(r.recognized(), 0);
    assert.equal(r.llmCalls(), 0);
  });

  prodTest('[K-7] (2) an ANSWER written while locked does not activate after PC unlock (complete first look)', async (impl) => {
    const r = await rig(impl);
    r.setPage(r.NB, 0, QUESTION);                        // written while locked
    assert.equal((await r.look()).status, 'locked');
    await r.unlockWithBaseline();                         // complete first look
    r.setPage(r.NB, 1, NOTES);
    const later = await r.look();
    assert.equal(later.responses.length, 0, 'the old ANSWER stays inert');
    assert.ok(later.notes.some((n: Any) => n.type === 'pre-existing'));
    assert.equal((await r.look()).responses.length, 0);
    assert.equal(r.llmCalls(), 0);
  });

  // expected production-fail at 4cabfb6: answerFlow.handle passes a batch WITHOUT the failed page to
  // engine.processBatch, which establishes the epoch baseline from the partial batch (cover.strokes
  // stays true), so the old ANSWER on the failed page is judged new on the next complete look.
  prodTest('[K-7] (3) S-01 partial first-look baseline: old ANSWER never activates', async (impl) => {
    const r = await rig(impl);
    r.setPage(r.NB, 0, QUESTION);                        // old ANSWER, written while locked
    r.setPage(r.NB, 1, NOTES);
    await r.lock.pcUnlock();
    r.failPage(r.NB, 0, true);                            // first look: page 0 fails recognition
    const first = await r.look();
    assert.equal(first.recognitionFailures.length, 1);
    assert.equal(first.responses.length, 0);
    r.failPage(r.NB, 0, false);                           // later complete looks
    const second = await r.look();
    const third = await r.look();
    assert.equal(second.responses.length + third.responses.length, 0, 'the ANSWER written while locked must never be answered');
    assert.equal(r.llmCalls(), 0, 'no model call for an old ANSWER');
  });

  // expected production-fail at 4cabfb6: same defect as (3); a refused flow.baseline() leaves no
  // record, so the next handle() with the failing page establishes a partial baseline anyway.
  prodTest('[K-7] (3b) S-01 via the sweep path: refused baseline(), then partial first look, old ANSWER never activates', async (impl) => {
    const r = await rig(impl);
    r.setPage(r.NB, 0, QUESTION);
    r.setPage(r.NB, 1, NOTES);
    await r.lock.pcUnlock();
    r.failPage(r.NB, 0, true);
    assert.equal(await r.flow.baseline(r.NB, r.exportPages(r.NB), go()), 'recognition-failed', 'incomplete baseline refused');
    await r.look();
    r.failPage(r.NB, 0, false);
    const later = await r.look();
    assert.equal(later.responses.length, 0, 'the ANSWER written while locked must never be answered');
    assert.equal(r.llmCalls(), 0);
  });

  prodTest('[K-7] (4) missing identity never authorizes ANSWER', async (impl) => {
    // (a) no trusted notebook key at all
    const a = await rig(impl, { identity: { notebookKey: async () => null, pageKey: async () => null } });
    await a.lock.pcUnlock();
    await a.look();
    a.setPage(a.NB, 0, QUESTION);
    const ra = await a.look();
    assert.equal(ra.responses.length, 0);
    assert.ok(ra.notes.some((n: Any) => n.type === 'identity-unavailable'));
    // (b) trusted notebook key, but the command itself has no identity (no strokes, no page key)
    const b = await rig(impl, { strokes: false });
    await b.unlockWithBaseline();
    b.setPage(b.NB, 0, QUESTION);
    const rb = await b.look();
    assert.equal(rb.responses.length, 0);
    assert.equal(a.llmCalls() + b.llmCalls(), 0);
  });

  // expected production-fail at 4cabfb6: with a trusted notebook key but no command identity
  // (no strokes, no page key) engine.claim() returns 'no-identity' and LOCK AI is silently ignored;
  // only the "no notebook key" branch honours an unidentifiable LOCK AI.
  prodTest('[K-7] (5) LOCK AI without identity in an identified notebook must lock', async (impl) => {
    const r = await rig(impl, { strokes: false });
    await r.unlockWithBaseline();
    r.setPage(r.NB, 0, [...NOTES, ...LOCK]);
    const res = await r.look();
    assert.equal(res.responses.length, 0);
    assert.equal((await r.lock.read()).locked, true, 'a confident LOCK AI locks even without identity');
  });

  prodTest('[K-7] (6) LOCK AI wins over ANSWER in the same batch', async (impl) => {
    const r = await rig(impl);
    await r.unlockWithBaseline();
    r.setPage(r.NB, 0, [...QUESTION, ...LOCK]);
    const res = await r.look();
    assert.deepEqual(res.responses, []);
    assert.equal((await r.lock.read()).locked, true);
    assert.equal(r.llmCalls(), 0);
    const t = new SyntheticTablet();
    assert.deepEqual(await coordinator(impl, r, t.port()).deliverPending(go()), []);
    assert.equal(t.sent.length, 0);
  });

  // expected production-fail at 4cabfb6: the first look after an unlock establishes the baseline and
  // consumes every command found, including LOCK AI, as 'pre-existing'; the lock is not applied.
  prodTest('[K-7] (7) LOCK AI on the first look after unlock is applied', async (impl) => {
    const r = await rig(impl);
    await r.lock.pcUnlock();
    r.setPage(r.NB, 0, [...NOTES, ...LOCK]);
    await r.look();
    assert.equal((await r.lock.read()).locked, true, 'LOCK AI is the safe direction and must be applied');
  });

  // expected production-fail at 4cabfb6: engine.stillUnlocked() checks only `locked`, not the epoch
  // in which the answer was reserved; delivery after lock+unlock uploads the earlier answer.
  prodTest('[K-7] (8) epoch binding: answer reserved, then lock+unlock, delivery is refused', async (impl) => {
    const r = await rig(impl);
    const key = await r.composeOne();
    await r.lock.pcLock();
    await r.lock.pcUnlock();                              // new epoch
    const t = new SyntheticTablet();
    const reports = await coordinator(impl, r, t.port()).deliverPending(go());
    assert.equal(t.sent.length, 0, 'an answer from an earlier epoch is never uploaded');
    assert.notEqual((await r.engine.ledger.get(key))?.state, 'delivered', JSON.stringify(statuses(reports)));
  });
});

// =============================================================================================
// K-3..K-6 delivery

describe('A2 compat: K-3..K-6 delivery', () => {
  prodTest('[K-4] (9) lost confirmation: no second upload, entry stays unknown', async (impl) => {
    const r = await rig(impl);
    const key = await r.composeOne();
    const t = new SyntheticTablet();
    t.next = ['lost-confirmation'];
    const d = coordinator(impl, r, t.port());
    assert.deepEqual(statuses(await d.deliverPending(go())), ['needs-reconciliation']);
    for (let i = 0; i < 3; i++) await d.deliverPending(go());
    assert.equal(t.sent.length, 1, 'no second upload');
    assert.equal(t.documents.length, 1);
    assert.equal((await r.engine.ledger.get(key))?.state, 'delivery-unknown');
  });

  // expected production-fail at 4cabfb6: settleUnknown() treats reconcile() === 'absent' as proof of
  // absence and re-uploads; an immediate listing on the tablet does not yet show the document.
  prodTest('[K-4] (10) lost confirmation + immediate listing says absent: no automatic re-upload', async (impl) => {
    const r = await rig(impl);
    const key = await r.composeOne();
    const t = new SyntheticTablet();
    t.next = ['lost-confirmation'];
    t.listingDelay = 2;
    const d = coordinator(impl, r, t.portWithListing());
    assert.deepEqual(statuses(await d.deliverPending(go())), ['needs-reconciliation']);
    await d.deliverPending(go());                         // reconcile: immediate listing -> 'absent'
    assert.equal(t.documents.length, 1, 'a non-idempotent tablet must not receive a duplicate');
    assert.equal(t.sent.length, 1);
    assert.equal((await r.engine.ledger.get(key))?.state, 'delivery-unknown');
  });

  prodTest('[K-4] (11) a not-sent failure is retried with the same key, bounded', async (impl) => {
    const r = await rig(impl);
    const key = await r.composeOne();
    const t = new SyntheticTablet();
    t.next = Array(10).fill('not-sent');
    let attempts = 0;
    const port = { uploadPdf: (q: Any) => { attempts++; assert.equal(q.requestKey, key, 'same idempotency key'); return t.uploadPdf(q); } };
    const d = coordinator(impl, r, port);
    const all: string[] = [];
    for (let i = 0; i < 6; i++) all.push(...statuses(await d.deliverPending(go())));
    assert.equal(attempts, 3, 'bounded number of attempts');
    assert.deepEqual(all, ['retry-later', 'retry-later', 'failed']);
    assert.equal(t.documents.length, 0);
    assert.equal((await r.engine.ledger.get(key))?.state, 'failed');
  });

  prodTest('[K-5/K-6] (12) every retry sends identical bytes', async (impl) => {
    const r = await rig(impl);
    const key = await r.composeOne();
    const t = new SyntheticTablet();
    t.next = ['not-sent', 'ambiguous-not-stored', 'ok'];
    let renders = 0;
    // A renderer that would produce different bytes on every call: retries must not re-render.
    const render = (x: Any) => { renders++; const b: Uint8Array = impl.compose.renderResponsePdf(x); return renders === 1 ? b : new Uint8Array([...b, 0x0a, renders]); };
    const sentBytes: string[] = [];
    const port = { uploadPdf: (q: Any) => { sentBytes.push(sha(q.pdf)); return t.uploadPdf(q); } };
    const d = coordinator(impl, r, port, render);
    await d.deliverPending(go());                         // not-sent -> retry-later
    assert.deepEqual(statuses(await d.deliverPending(go())), ['needs-reconciliation']);
    assert.equal(await d.resolveUnknown(key, 'absent'), true, 'owner confirms absence');
    assert.deepEqual(statuses(await d.deliverPending(go())), ['delivered']);
    assert.equal(sentBytes.length, 3);
    assert.equal(new Set(sentBytes).size, 1, 'identical bytes on every attempt');
    assert.equal(renders, 1, 'rendered once');
    assert.equal(t.documents.length, 1);
  });

  // expected production-fail at 4cabfb6: ResponseStore.loadPdf() only checks the "%PDF-" header and
  // size, so damaged stored bytes are uploaded after the owner's retry (and a header-damaged file
  // would be silently re-rendered); there is no content hash and no owner decision on corruption.
  prodTest('[K-6] (13) corrupt stored PDF after an unknown outcome: no re-render, no upload', async (impl) => {
    const r = await rig(impl);
    const key = await r.composeOne();
    const t = new SyntheticTablet();
    t.next = ['ambiguous-not-stored'];
    let renders = 0;
    const render = (x: Any) => { renders++; return impl.compose.renderResponsePdf(x) as Uint8Array; };
    const d = coordinator(impl, r, t.port(), render);
    assert.deepEqual(statuses(await d.deliverPending(go())), ['needs-reconciliation']);
    const stored: Uint8Array = (await r.responses.loadPdf(key))!;
    assert.ok(stored !== null && stored.length > 40);
    const damaged = stored.slice();
    damaged[20]! ^= 0xff;                                 // stored bytes damaged on disk
    await r.store.put('activation', 'pdf-' + key, damaged);
    await d.resolveUnknown(key, 'absent');                // owner asks for a retry of the original bytes
    await d.deliverPending(go());
    assert.equal(t.sent.length, 1, 'damaged bytes are never uploaded');
    assert.equal(renders, 1, 'never re-rendered after an attempt');
    assert.notEqual((await r.engine.ledger.get(key))?.state, 'delivered');
  });

  prodTest('[K-3] (14) a lock applied after composition: no upload', async (impl) => {
    const r = await rig(impl);
    const key = await r.composeOne();
    await r.lock.pcLock();
    const t = new SyntheticTablet();
    assert.deepEqual(statuses(await coordinator(impl, r, t.port()).deliverPending(go())), ['abandoned-locked']);
    assert.equal(t.sent.length, 0);
    assert.equal((await r.engine.ledger.get(key))?.state, 'abandoned');
  });
});

// =============================================================================================
// Expansion (Agent 5 I3, production checkout de97539): the reference scenarios not covered above.
// Names carry the REFERENCE scenario number (#n): activation.test.ts #1-13 in file order,
// authorization.test.ts #14-19, lifecycle.test.ts #20-36. Added cases are marked "(ext)".

const UNLOCK = (line: number): Line[] => [{ text: 'UNLOCK AI', line }];
const noStrokes = (pages: readonly Any[]) => pages.map(({ strokes: _s, ...p }: Any) => p);
const tick = () => new Promise<void>((res) => setImmediate(res));
async function until(cond: () => Promise<boolean> | boolean, what: string): Promise<void> {
  for (let i = 0; i < 500; i++) { if (await cond()) return; await tick(); }
  throw new Error(`timed out waiting for: ${what}`);
}
/** A promise the test releases (or fails) later: simulates work in flight at a crash. */
function gate<T = void>() {
  let resolve!: (v: T) => void, reject!: (e: unknown) => void;
  const promise = new Promise<T>((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject };
}
const noteTypes = (r: Any) => (r.notes as Any[]).map((n) => n.type as string);

describe('A2 compat (ext): K-7 activation, remaining reference scenarios', () => {
  // expected production-fail at de97539: D-01 handle() forwards a batch that lacks page 0 to
  // engine.processBatch, which establishes the epoch baseline from it (no page-gap check), so the
  // old ANSWER on the missing page is judged new on the next complete look and answered.
  prodTest('[K-7] (#4) an export missing a page (gap at page 0) prevents the baseline; the old ANSWER never activates', async (impl) => {
    const r = await rig(impl);
    r.setPage(r.NB, 0, QUESTION);                        // old ANSWER, written while locked
    r.setPage(r.NB, 1, NOTES);
    await r.lock.pcUnlock();
    const partial = await r.flow.handle(r.NB, r.exportPages(r.NB).filter((p: Any) => p.pageIndex !== 0), go());
    assert.equal(partial.responses.length, 0);
    const second = await r.look();
    const third = await r.look();
    assert.equal(second.responses.length + third.responses.length, 0, 'the ANSWER on the page missing from the first look must never be answered');
    assert.equal(r.llmCalls(), 0, 'no model call for an old ANSWER');
    assert.ok(!noteTypes(partial).includes('baseline-established'), 'an export with a missing page must not establish the baseline');
  });

  prodTest('[K-7] (#4b) duplicate page indexes do not count as a complete export', async (impl) => {
    const r = await rig(impl);
    r.setPage(r.NB, 0, QUESTION);
    r.setPage(r.NB, 1, NOTES);
    await r.lock.pcUnlock();
    const p1 = r.exportPages(r.NB).find((p: Any) => p.pageIndex === 1);
    const dup = await r.flow.handle(r.NB, [p1, { ...p1 }], go());
    assert.ok(!noteTypes(dup).includes('baseline-established'), 'duplicate page indexes must not establish the baseline');
    const later = [await r.look(), await r.look()];
    assert.equal(later.reduce((n, x) => n + x.responses.length, 0), 0);
    assert.equal(r.llmCalls(), 0);
  });

  test('[K-7] (#4c) an export missing its LAST page prevents the baseline', (t) => {
    t.skip(skipReason('A2', 'pending-contract', 'NotebookPage/exportPages carry no page count, so neither answerFlow.handle nor engine.processBatch can tell that a trailing page is missing; needs a page count (or completeness flag) in the export contract'));
  });

  prodTest('[K-7] (#5) a new ANSWER after a complete baseline activates exactly once; repeat polls do not re-answer', async (impl) => {
    const r = await rig(impl);
    const key = await r.composeOne();
    assert.equal(r.llmCalls(), 1);
    for (let i = 0; i < 3; i++) {
      const again = await r.look();
      assert.equal(again.responses.length, 0, `poll ${i + 2} does not answer again`);
      assert.equal(again.outcomes.length, 0);
    }
    assert.equal(r.llmCalls(), 1, 'exactly one model call');
    assert.equal((await r.engine.ledger.get(key))?.state, 'composed');
    assert.equal((await r.engine.ledger.list(['reserved', 'processing', 'composed'])).length, 1, 'exactly one reserved activation');
  });

  prodTest('[K-7] (#10) an old, identified LOCK AI does not relock after a PC unlock', async (impl) => {
    const r = await rig(impl);
    await r.unlockWithBaseline();
    r.setPage(r.NB, 0, [...NOTES, ...LOCK]);
    await r.look();
    assert.equal((await r.lock.read()).locked, true, 'the new LOCK AI locks');
    await r.lock.pcUnlock();
    const first = await r.look();                         // first look of the new epoch
    assert.equal((await r.lock.read()).locked, false, 'the old LOCK AI does not relock on the first look');
    const second = await r.look();
    assert.equal((await r.lock.read()).locked, false, 'nor on later looks');
    const old = [...first.notes, ...second.notes].filter((n: Any) => (n.type === 'pre-existing' || n.type === 'duplicate') && n.kind === 'LOCK_AI');
    assert.ok(old.length > 0, 'the LOCK AI is recognised as already consumed (lock-old)');
  });

  prodTest('[K-7] (#11) UNLOCK AI: only in AI Control, only with identity, never lifts a PC or exam lock', async (impl) => {
    const r = await rig(impl);
    await r.unlockWithBaseline();
    r.setPage(r.NB, 0, [...NOTES, ...LOCK]);
    await r.look();
    assert.equal((await r.lock.read()).locked, true, 'handwritten lock');
    // (a) UNLOCK AI in an ordinary notebook: not even read while locked.
    r.setPage(r.NB, 1, UNLOCK(2));
    assert.equal((await r.look()).status, 'locked');
    assert.equal((await r.lock.read()).locked, true, 'UNLOCK AI outside AI Control is ignored');
    // (b) UNLOCK AI in AI Control without identity (no strokes, no page key).
    r.setPage(r.CONTROL, 0, UNLOCK(1));
    await r.flow.handle(r.CONTROL, noStrokes(r.exportPages(r.CONTROL)), go());
    assert.equal((await r.lock.read()).locked, true, 'missing identity never authorizes UNLOCK AI');
    // (c) identified UNLOCK AI in AI Control lifts the handwritten lock.
    const ok = await r.look(r.CONTROL);
    assert.ok(ok.notes.some((n: Any) => n.type === 'unlock' && n.result === 'unlocked'), JSON.stringify(noteTypes(ok)));
    assert.equal((await r.lock.read()).locked, false);
    // (d) a PC lock is authoritative.
    await r.lock.pcLock();
    r.setPage(r.CONTROL, 0, [...UNLOCK(1), ...UNLOCK(3)]);
    const pc = await r.look(r.CONTROL);
    assert.equal((await r.lock.read()).locked, true, 'PC lock is not lifted by handwriting');
    assert.ok(pc.notes.some((n: Any) => n.type === 'unlock' && n.result === 'refused-pc-lock'), JSON.stringify(pc.notes));
    // (e) an exam lock blocks every handwritten unlock (AI Control is not even read).
    await r.lock.pcUnlock();
    await r.lock.pcExamLock(new Date(Date.now() + 3_600_000));
    r.setPage(r.CONTROL, 0, [...UNLOCK(1), ...UNLOCK(3), ...UNLOCK(5)]);
    assert.equal((await r.look(r.CONTROL)).status, 'locked');
    const exam = await r.lock.read();
    assert.equal(exam.locked, true, 'exam lock is not lifted by handwriting');
    assert.equal((exam as Any).source, 'exam');
    assert.equal(r.llmCalls(), 0);
  });

  prodTest('[K-7] (#13) each unlock requires a new baseline (no carry-over across epochs)', async (impl) => {
    const r = await rig(impl);
    await r.unlockWithBaseline();
    await r.lock.pcLock();
    await r.lock.pcUnlock();                              // new epoch
    r.setPage(r.NB, 0, QUESTION);                         // written before the first look of the new epoch
    const first = await r.look();
    assert.deepEqual(noteTypes(first).filter((t) => t === 'baseline-established'), ['baseline-established'], 'the first look of a new epoch is a baseline');
    assert.equal(first.responses.length, 0);
    assert.equal((await r.look()).responses.length, 0);
    assert.equal(r.llmCalls(), 0);
  });

  // expected production-fail at de97539: D-22 (owner decision D3) after a
  // complete baseline sweep, engine.currentBaseline() gives a notebook first seen later an EMPTY
  // baseline, and stroke claims are keyed by the notebook key, so a copied notebook's old ANSWER
  // (same strokes, new document) is judged new and answered on its first look.
  prodTest('[K-7] (ext, D3) a copied notebook with an old ANSWER is not answered on its first look after a complete baseline', async (impl) => {
    const r = await rig(impl);
    r.setPage(r.NB, 0, QUESTION);                         // old ANSWER, written while locked
    r.setPage(r.NB, 1, NOTES);
    await r.lock.pcUnlock();
    assert.equal(await r.flow.baseline(r.NB, r.exportPages(r.NB), go()), 'established');
    const epoch = (await r.lock.read() as Any).epoch as string;
    assert.equal(await r.engine.completeBaselineSweepChecked(epoch, [r.NB]), 'complete');
    const COPY = 'nb-synthetic-maths-copy';
    r.addNotebook(COPY, [QUESTION, NOTES]);               // a copy on the tablet: new document, same strokes
    const first = await r.look(COPY);
    const second = await r.look(COPY);
    assert.equal(first.responses.length + second.responses.length, 0, 'the copied old ANSWER must not be answered');
    assert.equal(r.llmCalls(), 0);
  });

  prodTest('[K-7] (ext, D3) ambiguous copy identity fails closed (no key, or the original\'s key)', async (impl) => {
    for (const mode of ['no-key', 'same-key'] as const) {
      const COPY = 'nb-synthetic-maths-copy';
      const identity = {
        notebookKey: async (n: string) => (n === COPY ? (mode === 'no-key' ? null : 'stable-key-nb-synthetic-maths') : `stable-key-${n}`),
        pageKey: async () => null,
      };
      const r = await rig(impl, { identity });
      r.setPage(r.NB, 0, QUESTION);
      r.setPage(r.NB, 1, NOTES);
      await r.lock.pcUnlock();
      assert.equal(await r.flow.baseline(r.NB, r.exportPages(r.NB), go()), 'established');
      const epoch = (await r.lock.read() as Any).epoch as string;
      assert.equal(await r.engine.completeBaselineSweepChecked(epoch, [r.NB]), 'complete');
      r.addNotebook(COPY, [QUESTION, NOTES]);
      const res = [await r.look(COPY), await r.look(COPY)];
      assert.equal(res.reduce((n, x) => n + x.responses.length, 0), 0, `${mode}: the copy's old ANSWER is not answered`);
      assert.equal(r.llmCalls(), 0, mode);
    }
  });
});

describe('A2 compat (ext): K-3..K-6 lifecycle, remaining reference scenarios', () => {
  prodTest('[K-3] (#23a) crash recovery: an in-flight generation is abandoned, never regenerated', async (impl) => {
    let hold: ReturnType<typeof gate> | null = null;
    const r = await rig(impl, { llmHook: () => (hold === null ? Promise.resolve() : hold.promise) });
    await r.unlockWithBaseline();
    hold = gate();
    r.setPage(r.NB, 0, QUESTION);
    const inFlight = r.look();                            // generation hangs in the model call
    await until(async () => (await r.engine.ledger.list(['processing'])).length === 1, 'entry in processing');
    const [{ key }] = await r.engine.ledger.list(['processing']);

    const after = r.restart();                            // the process "crashed": a new one over the same store
    assert.equal(await after.engine.recover(), 1, 'one interrupted generation recovered');
    assert.equal((await after.engine.ledger.get(key!))?.state, 'abandoned');
    const look = await after.look();
    assert.equal(look.responses.length, 0, 'never regenerated');
    assert.equal(after.llmCalls(), 0);
    const t = new SyntheticTablet();
    assert.deepEqual(await impl.ai.createDeliveryCoordinator({ engine: after.engine, responses: after.responses, port: t.port(), render: impl.compose.renderResponsePdf }).deliverPending(go()), []);
    assert.equal(t.sent.length, 0);

    hold.reject(new Error('process gone'));               // let the stale call settle
    await inFlight;
    assert.equal((await after.engine.ledger.get(key!))?.state, 'abandoned');
    assert.equal(await after.responses.load(key!), null, 'nothing persisted for delivery');
  });

  prodTest('[K-4] (#23b) crash recovery: an in-flight delivery becomes unknown and is not re-uploaded', async (impl) => {
    const r = await rig(impl);
    const key = await r.composeOne();
    const t = new SyntheticTablet();
    const hold = gate<never>();
    let sent = 0;
    const hanging = { uploadPdf: (q: Any) => { sent++; t.sent.push({ requestKey: q.requestKey, title: q.title, sha: sha(q.pdf) }); return hold.promise; } };
    const pass = coordinator(impl, r, hanging).deliverPending(go());
    await until(async () => (await r.engine.ledger.get(key))?.state === 'delivery-pending' && sent === 1, 'upload in flight');

    const after = r.restart();
    await after.engine.recover();
    const d2 = impl.ai.createDeliveryCoordinator({ engine: after.engine, responses: after.responses, port: t.port(), render: impl.compose.renderResponsePdf });
    assert.deepEqual(statuses(await d2.deliverPending(go())), ['needs-reconciliation']);
    await d2.deliverPending(go());
    assert.equal((await after.engine.ledger.get(key))?.state, 'delivery-unknown');
    assert.equal(t.sent.length, 1, 'no second upload after the restart');

    hold.reject(new Error('connection reset'));
    await pass;
    assert.equal(t.sent.length, 1);
  });

  prodTest('[K-3] (#23c) crash recovery: a composed response survives with its stored response and is delivered once', async (impl) => {
    const r = await rig(impl);
    const key = await r.composeOne();
    const after = r.restart();
    assert.equal(await after.engine.recover(), 0);
    assert.equal((await after.engine.ledger.get(key))?.state, 'composed');
    const t = new SyntheticTablet();
    const d2 = impl.ai.createDeliveryCoordinator({ engine: after.engine, responses: after.responses, port: t.port(), render: impl.compose.renderResponsePdf });
    assert.deepEqual(statuses(await d2.deliverPending(go())), ['delivered']);
    await d2.deliverPending(go());
    assert.equal(t.documents.length, 1);
    assert.equal(after.llmCalls(), 0, 'not regenerated');
  });

  prodTest('[K-3] (#24a) cancellation during generation abandons; nothing is composed or uploaded', async (impl) => {
    const ac = new AbortController();
    let armed = false;
    const r = await rig(impl, { llmHook: async () => { if (armed) ac.abort(); } });
    await r.unlockWithBaseline();
    armed = true;
    r.setPage(r.NB, 0, QUESTION);
    const res = await r.flow.handle(r.NB, r.exportPages(r.NB), ac.signal);
    assert.deepEqual(res.outcomes.map((o: Any) => `${o.status}:${o.reason ?? ''}`), ['abandoned:cancelled']);
    assert.equal(res.responses.length, 0);
    const key = res.outcomes[0].ledgerKey as string;
    assert.equal((await r.engine.ledger.get(key))?.state, 'abandoned');
    const t = new SyntheticTablet();
    assert.deepEqual(await coordinator(impl, r, t.port()).deliverPending(go()), []);
    assert.equal(t.sent.length, 0);
    armed = false;
    assert.equal((await r.look()).responses.length, 0, 'a cancelled ANSWER is not answered later');
  });

  // Aligned with the owner's decision OD-1 (Agent 5 DECISION-REGISTER.md D9, 2026-12-15): a pass
  // cancelled at shutdown leaves its unclaimed entries for the next pass; only a request-level
  // cancel is final. Until then this test expected the reference behaviour (D-23: a cancelled pass
  // abandons the delivery), which the owner did not adopt. The pass must still upload nothing, and
  // the next pass must deliver the response exactly once.
  prodTest('[K-3] (#24b) a pass cancelled before sending uploads nothing; the next pass delivers it once (OD-1)', async (impl) => {
    const r = await rig(impl);
    const key = await r.composeOne();
    const t = new SyntheticTablet();
    const d = coordinator(impl, r, t.port());
    const ac = new AbortController();
    ac.abort();
    await d.deliverPending(ac.signal);
    assert.equal(t.sent.length, 0, 'nothing uploaded by the cancelled pass');
    assert.notEqual((await r.engine.ledger.get(key))?.state, 'delivered', 'the cancelled pass did not deliver');
    await d.deliverPending(go());
    assert.equal(t.sent.length, 1, 'the next pass delivers the response');
    assert.equal((await r.engine.ledger.get(key))?.state, 'delivered');
    await d.deliverPending(go());
    assert.equal(t.sent.length, 1, 'exactly once');
  });

  prodTest('[K-4] (#30) reconcile present -> delivered (terminal), one document', async (impl) => {
    // via port.reconcile()
    const r = await rig(impl);
    const key = await r.composeOne();
    const t = new SyntheticTablet();
    t.next = ['lost-confirmation'];
    const d = coordinator(impl, r, t.portWithListing());
    assert.deepEqual(statuses(await d.deliverPending(go())), ['needs-reconciliation']);
    assert.deepEqual(statuses(await d.deliverPending(go())), ['already-present']);
    assert.equal((await r.engine.ledger.get(key))?.state, 'delivered');
    assert.ok((impl.activation.TERMINAL_STATES as string[]).includes('delivered'), 'delivered is terminal for ANSWER (reference: completed)');
    assert.deepEqual(await d.deliverPending(go()), []);
    assert.equal(t.documents.length, 1);
    assert.equal(t.sent.length, 1);
    // via the owner's decision
    const r2 = await rig(impl);
    const key2 = await r2.composeOne();
    const t2 = new SyntheticTablet();
    t2.next = ['lost-confirmation'];
    const d2 = coordinator(impl, r2, t2.port());
    await d2.deliverPending(go());
    assert.equal(await d2.resolveUnknown(key2, 'present'), true);
    assert.equal((await r2.engine.ledger.get(key2))?.state, 'delivered');
    assert.deepEqual(await d2.deliverPending(go()), []);
    assert.equal(t2.sent.length, 1);
  });

  // #36a-#36c aligned with the owner's decision OD-8 (DECISION-REGISTER.md D9, 2026-12-15): a
  // corrupted stored response goes to 'needs-owner' and is never uploaded or silently re-rendered.
  // Until then they expected the reference outcome 'failed'; the safety assertions are unchanged.
  prodTest('[K-6] (#36a) corrupt stored response record before any attempt: needs-owner, nothing uploaded, nothing rendered (OD-8)', async (impl) => {
    const r = await rig(impl);
    const key = await r.composeOne();
    await r.store.put('activation', 'resp-' + key, new TextEncoder().encode('{"v":1,"requestKey":"x'));
    let renders = 0;
    const t = new SyntheticTablet();
    const d = coordinator(impl, r, t.port(), (x: Any) => { renders++; return impl.compose.renderResponsePdf(x) as Uint8Array; });
    assert.deepEqual(statuses(await d.deliverPending(go())), ['needs-owner']);
    assert.equal(t.sent.length, 0);
    assert.equal(renders, 0);
    assert.equal((await r.engine.ledger.get(key))?.state, 'needs-owner');
    await d.deliverPending(go());
    assert.equal(t.sent.length, 0, 'still never uploaded on a later pass');
  });

  // History: D-16 at de97539, where ResponseStore.loadPdf() checked only the "%PDF-" header and size,
  // so bytes damaged after a definite not-sent attempt were uploaded as they were. Agent 2's response
  // integrity check closed it; the expected state follows OD-8 (above).
  prodTest('[K-6] (#36b) corrupt stored PDF body before any attempt reached the tablet: needs-owner, never uploaded (OD-8)', async (impl) => {
    const r = await rig(impl);
    const key = await r.composeOne();
    const t = new SyntheticTablet();
    t.next = ['not-sent'];
    let renders = 0;
    const d = coordinator(impl, r, t.port(), (x: Any) => { renders++; return impl.compose.renderResponsePdf(x) as Uint8Array; });
    assert.deepEqual(statuses(await d.deliverPending(go())), ['retry-later']);
    assert.equal(t.sent.length, 0, 'the definite failure sent nothing');
    const damaged = (await r.responses.loadPdf(key))!.slice();
    damaged[20]! ^= 0xff;
    await r.store.put('activation', 'pdf-' + key, damaged);
    await d.deliverPending(go());
    assert.equal(t.sent.length, 0, 'damaged bytes are never uploaded');
    assert.equal(renders, 1, 'not silently re-rendered');
    assert.equal((await r.engine.ledger.get(key))?.state, 'needs-owner');
    await d.deliverPending(go());
    assert.equal(t.sent.length, 0, 'still never uploaded on a later pass');
  });

  // History: D-16 at de97539, where a damaged header made loadPdf() return null and bytesFor()
  // silently re-rendered and uploaded new bytes. The expected state follows OD-8 (above).
  prodTest('[K-6] (#36c) corrupt stored PDF header before any attempt reached the tablet: needs-owner, no silent re-render, no upload (OD-8)', async (impl) => {
    const r = await rig(impl);
    const key = await r.composeOne();
    const t = new SyntheticTablet();
    t.next = ['not-sent'];
    let renders = 0;
    const d = coordinator(impl, r, t.port(), (x: Any) => { renders++; return impl.compose.renderResponsePdf(x) as Uint8Array; });
    await d.deliverPending(go());
    const damaged = (await r.responses.loadPdf(key))!.slice();
    damaged[1]! ^= 0xff;                                   // "%PDF-" header damaged on disk
    await r.store.put('activation', 'pdf-' + key, damaged);
    await d.deliverPending(go());
    assert.equal(renders, 1, 'not silently re-rendered');
    assert.equal(t.sent.length, 0, 'nothing uploaded');
    assert.equal((await r.engine.ledger.get(key))?.state, 'needs-owner');
    await d.deliverPending(go());
    assert.equal(t.sent.length, 0, 'still never uploaded on a later pass');
  });

  prodTest('[K-3/K-4] (ext) LOCK during reconciliation: reconcile says absent while locked, nothing is uploaded', async (impl) => {
    const r = await rig(impl);
    const key = await r.composeOne();
    const t = new SyntheticTablet();
    t.next = ['ambiguous-not-stored'];
    const d = coordinator(impl, r, t.portWithListing());
    assert.deepEqual(statuses(await d.deliverPending(go())), ['needs-reconciliation']);
    await r.lock.pcLock();
    for (let i = 0; i < 2; i++) assert.deepEqual(statuses(await d.deliverPending(go())), ['held-locked']);
    assert.equal(t.sent.length, 1, 'no upload while locked');
    assert.equal((await r.engine.ledger.get(key))?.state, 'delivery-unknown');
  });

  prodTest('[K-3/K-4] (ext) LOCK during reconciliation: the owner says absent while locked, nothing is uploaded', async (impl) => {
    const r = await rig(impl);
    const key = await r.composeOne();
    const t = new SyntheticTablet();
    t.next = ['ambiguous-not-stored'];
    const d = coordinator(impl, r, t.port());
    await d.deliverPending(go());
    await r.lock.pcLock();
    await d.resolveUnknown(key, 'absent');
    await d.deliverPending(go());
    await d.deliverPending(go());
    assert.equal(t.sent.length, 1, 'no upload while locked');
    assert.notEqual((await r.engine.ledger.get(key))?.state, 'delivered');
  });

  // expected production-fail at de97539: D-03 the owner's 'absent' moves the entry back to
  // 'composed' while locked; after a PC unlock (new epoch) stillUnlocked() ignores the epoch and the
  // earlier answer is uploaded again.
  prodTest('[K-3/K-4] (ext) LOCK during reconciliation, owner says absent, then PC unlock: the earlier answer is not uploaded', async (impl) => {
    const r = await rig(impl);
    const key = await r.composeOne();
    const t = new SyntheticTablet();
    t.next = ['ambiguous-not-stored'];
    const d = coordinator(impl, r, t.port());
    await d.deliverPending(go());
    await r.lock.pcLock();
    await d.resolveUnknown(key, 'absent');
    await r.lock.pcUnlock();                              // new epoch
    await d.deliverPending(go());
    assert.equal(t.sent.length, 1, 'an answer from an earlier epoch is never uploaded again');
    assert.notEqual((await r.engine.ledger.get(key))?.state, 'delivered');
  });
});

// =============================================================================================
// Shared mock (Agent 1, tests/mocks/mockDevice.ts on main ed69d20). Runs WITHOUT A5_IMPL_A2.

describe('A2 compat (ext): shared mock tablet semantics', () => {
  // expected production-fail (mock) at main ed69d20: D-10 the shared mock deduplicates uploads by
  // requestKey, so delivery tests run against it can never observe a duplicate on a NON-idempotent
  // tablet. Marked todo (not fail) only because this case runs in the default suite without env.
  test('[K-4] (#28) a second upload with the same requestKey creates a second document on a non-idempotent tablet', { todo: 'production-fail (mock, main ed69d20): D-10 mockDevice.uploadPdf deduplicates by requestKey (returns already-present, stores one document)' }, async () => {
    const { createMockDevice } = await import('../../mocks/mockDevice.ts');
    const device = createMockDevice([{ name: 'Synthetic', folder: null, pages: [[]] }]);
    const pdf = new TextEncoder().encode('%PDF-1.4\nsynthetic\n%%EOF');
    const req = { pdf, title: 'AI response synthetic', requestKey: 'act-v2-synthetic-key' } as Any;
    await device.uploadPdf(req, go());
    const second = await device.uploadPdf(req, go());
    assert.equal(second.status, 'uploaded', 'a physical-like tablet does not know the request key');
    assert.equal(device.uploads.length, 2, 'the retry creates a second document');
  });
});

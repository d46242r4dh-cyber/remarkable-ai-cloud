// Agent 5 (I6) activation compatibility cases on the NORMAL POLLING PATH (Part D), run against Agent 2's
// real implementation (A5_IMPL_A2), read-only. Skipped without the checkout. Synthetic data only.
// The explicit-baseline API is tested separately and is NOT evidence for the polling path.
//
// Cases that the production code violates FAIL when A5_IMPL_A2 is set; they are marked
// `// expected production-fail at <commit>: <defect>`. Cases for owner decisions that are approved
// but not implemented yet are node:test TODOs: they run and report, but are never counted as
// acceptance. D5 is implemented at A2 f6cd879 (cutoff S), so its case below is a plain test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prodTest, rig, QUESTION, NOTES, LOCK, go, type Any, type Impl } from './a2rig.ts';

/** A store wrapper that can save and restore the lock namespace (a backup restore or copied state). */
function withLockSnapshots(impl: Impl) {
  const inner = impl.memoryStore.createMemoryStore();
  const store = {
    ...inner,
    async saveLock() { return inner.get('lock', 'state'); },
    async restoreLock(v: Uint8Array) { await inner.put('lock', 'state', v); },
  };
  const wrapped: Impl = { ...impl, memoryStore: { createMemoryStore: () => store } };
  return { wrapped, store };
}

const ANSWER_P1: Any[] = [{ text: 'What is a synthetic tissue?', line: 0 }, { text: 'ANSWER', line: 1 }];

prodTest('[I6 D-04b polling] a never-claimed LOCK AI seen on the first look after unlock locks the AI (polling path)', async (impl) => {
  const r = await rig(impl);
  r.setPage(r.NB, 1, LOCK);
  await r.lock.pcUnlock();
  await r.look();
  const st = await r.lock.read();
  assert.equal(st.locked, true, 'LOCK is never consumed as baseline (R-ACT-4)');
  r.setPage(r.NB, 0, QUESTION);
  await r.look();
  assert.equal(r.llmCalls(), 0);
});

prodTest('[I6 D-04b polling control] without a LOCK the same first look leaves the AI unlocked and a later ANSWER is answered', async (impl) => {
  const r = await rig(impl);
  r.setPage(r.NB, 1, NOTES);
  await r.unlockWithBaseline();
  r.setPage(r.NB, 0, QUESTION);
  const res = await r.look();
  assert.equal((await r.lock.read()).locked, false);
  assert.equal(res.responses.length, 1);
  assert.equal(r.llmCalls(), 1);
});

prodTest('[I6 D-04b explicit baseline] baseline() with a never-claimed LOCK AI on a page locks the AI', async (impl) => {
  // expected production-fail at 1793905: S6-D04b (explicit baseline records the LOCK as pre-existing)
  const r = await rig(impl);
  r.setPage(r.NB, 1, LOCK);
  await r.lock.pcUnlock();
  await r.flow.baseline(r.NB, r.exportPages(r.NB), go());
  assert.equal((await r.lock.read()).locked, true);
});

prodTest('[I6 lock during polling] a LOCK AI written while unlocked locks at once; an ANSWER on the same look is not answered', async (impl) => {
  const r = await rig(impl);
  await r.unlockWithBaseline();
  r.setPage(r.NB, 0, QUESTION);
  r.setPage(r.NB, 1, LOCK);
  const res = await r.look();
  assert.equal((await r.lock.read()).locked, true);
  assert.equal(res.responses.length, 0);
  assert.equal(r.llmCalls(), 0);
});

prodTest('[I6 recognition cancellation] a cancelled poll makes no LLM call and answers nothing; the next poll answers exactly once', async (impl) => {
  const r = await rig(impl);
  await r.unlockWithBaseline();
  r.setPage(r.NB, 0, QUESTION);
  const ac = new AbortController(); ac.abort();
  const cancelled = await r.flow.handle(r.NB, r.exportPages(r.NB), ac.signal);
  assert.equal(cancelled.responses.length, 0);
  assert.equal(r.llmCalls(), 0);
  const next = await r.look();
  const again = await r.look();
  assert.equal(next.responses.length + again.responses.length, 1, 'answered once, never twice');
});

prodTest('[I6 D-08 rollback] restoring an older unlocked lock record does not activate commands written while locked', async (impl) => {
  // expected production-fail at 1793905: S6-D08 (random epochs; no high-water mark, C-S3-1 pending)
  const { wrapped, store } = withLockSnapshots(impl);
  const r = await rig(wrapped);
  await r.unlockWithBaseline();
  const old = await store.saveLock();
  await r.lock.pcLock();
  r.setPage(r.NB, 0, QUESTION);            // written while locked; the tablet is not polled meanwhile
  await store.restoreLock(old!);           // rollback of the lock namespace
  await r.look();
  assert.equal(r.llmCalls(), 0, 'a record below the high-water mark must read as locked');
});

prodTest('[I6 D-08 control] after a genuine unlock, commands written while locked are baselined and a new ANSWER is answered', async (impl) => {
  const r = await rig(impl);
  await r.unlockWithBaseline();
  await r.lock.pcLock();
  r.setPage(r.NB, 0, QUESTION);
  await r.lock.pcUnlock();
  const first = await r.look();
  assert.equal(first.responses.length, 0, 'locked-period command is baselined');
  r.setPage(r.NB, 1, ANSWER_P1);
  const second = await r.look();
  assert.equal(second.responses.length, 1);
});

prodTest('[I6 copied command] a claimed ANSWER copied to another page (identical strokes, same line) is not answered again', async (impl) => {
  const r = await rig(impl);
  await r.unlockWithBaseline();
  r.setPage(r.NB, 0, QUESTION);
  assert.equal((await r.look()).responses.length, 1);
  r.setPage(r.NB, 1, QUESTION);
  const res = await r.look();
  assert.equal(res.responses.length, 0);
  assert.equal(r.llmCalls(), 1);
});

// ---- owner decision D5 (OD-4 option C; implemented at A2 f6cd879, cutoff S) -----------------------
// Agent 2's own tests (suspension, suspensionFlow) and Agent 6's S8-D5 tests own the acceptance of
// the suspension itself (LOCK AI at 0.5, at 0.89 or crossed out; it survives a restart; a handwritten
// UNLOCK AI and a plain PC unlock do not lift it). This case checks the seam the composition root
// uses on the polling path: the owner's lift at the PC (pcLiftSuspension with an owner action, the
// PC command's only way to mint one) ends the suspension, commands written meanwhile are baselined,
// not answered, and a new ANSWER is answered once.

/** The owner action issuer, claimed once per test process, as the PC command claims it at start-up. */
let issuer: Any = null;
/** The authorized PC action: a plain unlock for an ordinary lock; the owner's lift for a D5 suspension. */
async function pcAction(impl: Impl, r: Awaited<ReturnType<typeof rig>>): Promise<string> {
  const l = await r.lock.read();
  if (l.locked && l.source === 'unresolved') {
    issuer ??= impl.activation.claimOwnerActionIssuer();
    return r.lock.pcLiftSuspension(issuer.issue('lift-suspension'));
  }
  return (await r.lock.pcUnlock()) ?? 'unlocked'; // pcUnlock returned nothing before f6cd879
}

/** Writes `lockLine`, then a question; the PC action; then a new ANSWER on a page that existed at the baseline. */
async function suspendThenLift(impl: Impl, lockLine: Any, t?: { diagnostic(m: string): void }) {
  const r = await rig(impl);
  r.setPage(r.NB, 2, []);                          // page 2 exists at the baseline, so a later ANSWER on it is new
  await r.unlockWithBaseline();
  r.setPage(r.NB, 1, [lockLine]);
  await r.look();
  r.setPage(r.NB, 0, QUESTION);
  const suspended = (await r.look()).responses.length;
  const source = (await r.lock.read()).source;
  t?.diagnostic(`answered while locked: ${suspended}; lock source: ${source}`);
  assert.equal(suspended, 0, 'D5: the LOCK AI suspends answering');
  const action = await pcAction(impl, r);
  t?.diagnostic(`PC action: ${action}`);
  assert.ok(action === 'unlocked' || action === 'lifted', `the PC action was refused: ${action}`);
  assert.equal((await r.look()).responses.length, 0, 'commands written while locked are baselined, not answered');
  r.setPage(r.NB, 2, ANSWER_P1);
  assert.equal((await r.look()).responses.length, 1, 'D5: the authorized PC action lifts the suspension');
  return source;
}

prodTest('[D5 control] the same sequence with a confident LOCK AI: an ordinary lock, lifted by the plain PC unlock', async (impl) => {
  const source = await suspendThenLift(impl, { text: 'LOCK AI', line: 4 });
  assert.equal(source, 'handwriting', 'a confident LOCK AI is an ordinary lock, not a suspension');
});

prodTest('[D5] a LOCK AI read at 0.6 suspends answering on the polling path until the owner\'s lift at the PC; then a new ANSWER is answered', async (impl, t) => {
  // production-fail at A2 a7070af (D5 not implemented); passes at f6cd879.
  const source = await suspendThenLift(impl, { text: 'LOCK AI', line: 4, confidence: 0.6 }, t);
  assert.equal(source, 'unresolved', 'an uncertain LOCK AI is a D5 suspension');
});

test('[I6 generated-response exclusion] response documents produced by the bridge are never scanned for commands', { todo: 'missing interface: no contract field marks a document as bridge-generated (P3/P4 proposal in I6-ACTIVATION.md)' }, () => {
  // Intentionally empty: recorded so that the gap is visible in every run. Not acceptance.
});

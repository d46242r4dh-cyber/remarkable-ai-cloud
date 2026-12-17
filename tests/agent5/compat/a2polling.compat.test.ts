// Agent 5 (I5 Part C): Agent 2's NORMAL POLLING PATH, run read-only against the checkout named by
// A5_IMPL_A2 (skipped without it). The normal path is: change detected → full export →
// answerFlow.handle() → delivery pass. The explicit `flow.baseline()` call is NOT used here,
// except in the contrast test that reproduces Agent 9's observation.
// A passing explicit-baseline case is not accepted as evidence that the polling path is safe.
// Expected failures are marked `// expected production-fail at 6f586fc: <defect>`.
import { describe } from 'node:test';
import assert from 'node:assert/strict';
import type { Any } from './a2rig.ts';
import { NOTES, QUESTION, SyntheticTablet, coordinator, go, prodTest, rig, statuses } from './a2rig.ts';

/** A minimal polling driver: each tick looks at every notebook whose content changed (or all, on the first tick after unlock). */
function poller(r: Awaited<ReturnType<typeof rig>>, notebooks: readonly string[]) {
  return {
    async tick(): Promise<{ responses: number; notes: string[] }> {
      let responses = 0; const notes: string[] = [];
      for (const nb of notebooks) {
        const res = await r.look(nb);
        responses += res.responses.length;
        for (const n of res.notes ?? []) notes.push(n.type as string);
      }
      return { responses, notes };
    },
  };
}

describe('A2 compat (I5): normal polling path, activation', () => {
  prodTest('[D-01 contrast] explicit baseline() refuses an incomplete batch (Agent 9\'s observation; not evidence for the polling path)', async (impl) => {
    const r = await rig(impl);
    r.setPage(r.NB, 0, QUESTION);
    r.setPage(r.NB, 1, NOTES);
    await r.lock.pcUnlock();
    r.failPage(r.NB, 0, true);
    assert.notEqual(await r.flow.baseline(r.NB, r.exportPages(r.NB), go()), 'established', 'explicit baseline refuses a partial batch');
  });

  // History: D-01 at 6f586fc (first reproduced at 1046a27/4cabfb6), where the first handle() after
  // unlock accepted the batch without the failed page as the baseline, so the locked-period ANSWER
  // was answered on a later tick. Closed by Agent 2. I9 split the I5 positive control in two: on a
  // page the first poll saw (this test, plain), and on a page first seen later (the next tests),
  // which depends on trusted page-count evidence (Agent 1 W2; owner decision D8).
  async function lockedPeriodWithFailedFirstPoll(r: Any) {
    r.setPage(r.NB, 0, QUESTION);                      // written while locked
    r.setPage(r.NB, 1, NOTES);
    await r.lock.pcUnlock();
    const p = poller(r, [r.NB, r.CONTROL]);
    r.failPage(r.NB, 0, true);
    await p.tick();                                    // first poll: page 0 unreadable
    r.failPage(r.NB, 0, false);
    let answered = 0;
    for (let i = 0; i < 3; i++) answered += (await p.tick()).responses;
    assert.equal(answered, 0, 'the locked-period ANSWER must never be answered');
    assert.equal(r.llmCalls(), 0);
    return p;
  }
  const FRESH: readonly { text: string; line: number }[] = [{ text: 'What is a synthetic cell?', line: 0 }, { text: 'ANSWER', line: 3 }];

  prodTest('[D-01 polling] a recognition failure on the first poll after unlock never lets a locked-period ANSWER activate', async (impl) => {
    const r = await rig(impl);
    const p = await lockedPeriodWithFailedFirstPoll(r);
    // Positive control (non-vacuity): a NEW command written after the unlock, on a page the first
    // poll saw, is answered.
    r.setPage(r.NB, 1, [...NOTES, ...FRESH.map((l) => ({ ...l, line: l.line + 4 }))]);
    let fresh = 0;
    for (let i = 0; i < 2; i++) fresh += (await p.tick()).responses;
    assert.equal(fresh, 1, 'an ANSWER written after the unlock is still answered (the suppression is not blanket)');
  });

  // Fail-safe today: without trusted page-count evidence a page first seen after the baseline is
  // baselined on first sight (Agent 2 engine.ts, S6-D01d), so its ANSWER is consumed, not answered.
  prodTest('[D-01 polling, page count] without trusted page-count evidence, an ANSWER on a page first seen after the unlock is not answered (fail-safe)', async (impl) => {
    const r = await rig(impl);
    const p = await lockedPeriodWithFailedFirstPoll(r);
    r.setPage(r.NB, 2, FRESH);
    let fresh = 0;
    for (let i = 0; i < 2; i++) fresh += (await p.tick()).responses;
    assert.equal(fresh, 0, 'consumed on first sight: the baseline cannot prove it saw the last page');
  });

  // The W2 acceptance shape: with Agent 1's trusted page count (device metadata, D8) the same page
  // is known to be new after the unlock, and its ANSWER is answered once.
  prodTest('[D-01 polling, page count] with trusted page-count evidence, an ANSWER on a page first seen after the unlock is answered once', async (impl) => {
    const pages = new Map<string, number>();
    const r = await rig(impl, { pageCount: { expectedPageCount: async (nb: string) => ({ count: pages.get(nb) ?? 1, source: 'device-metadata' }) } });
    pages.set(r.NB, 2); pages.set(r.CONTROL, 1);
    const p = await lockedPeriodWithFailedFirstPoll(r);
    pages.set(r.NB, 3);                                // the device reports the new page
    r.setPage(r.NB, 2, FRESH);
    let fresh = 0;
    for (let i = 0; i < 3; i++) fresh += (await p.tick()).responses;
    assert.equal(fresh, 1, 'answered exactly once');
  });

  prodTest('[polling] commands written during a lock between two unlocked periods are suppressed', async (impl) => {
    const r = await rig(impl);
    await r.unlockWithBaseline();
    await r.lock.pcLock();
    r.setPage(r.NB, 0, QUESTION);                      // written while locked
    await r.lock.pcUnlock();
    const p = poller(r, [r.NB, r.CONTROL]);
    let answered = 0;
    for (let i = 0; i < 3; i++) answered += (await p.tick()).responses;
    assert.equal(answered, 0);
  });

  prodTest('[polling] after lock and unlock, a command already answered in the earlier epoch is not answered again', async (impl) => {
    const r = await rig(impl);
    const key = await r.composeOne();
    assert.ok(key.length > 0);
    await r.lock.pcLock();
    await r.lock.pcUnlock();
    const p = poller(r, [r.NB, r.CONTROL]);
    let answered = 0;
    for (let i = 0; i < 3; i++) answered += (await p.tick()).responses;
    assert.equal(answered, 0);
  });
});

describe('A2 compat (I5): normal polling path, delivery', () => {
  // expected production-fail at 6f586fc: D-03 a response composed in epoch E is uploaded after a
  // lock and unlock (epoch E+1) on the next delivery pass of the polling loop.
  prodTest('[D-03 polling] a response from an earlier epoch is never uploaded by a later delivery pass', async (impl) => {
    const r = await rig(impl);
    await r.composeOne();
    await r.lock.pcLock();
    await r.lock.pcUnlock();
    const t = new SyntheticTablet();
    const d = coordinator(impl, r, t.portWithListing());
    for (let i = 0; i < 3; i++) await d.deliverPending(go());
    assert.equal(t.sent.length, 0);
  });

  prodTest('[D-23 policy] cancellation during an upload that may have reached the tablet keeps the outcome unknown and is never retried blindly', async (impl) => {
    const r = await rig(impl);
    const key = await r.composeOne();
    const t = new SyntheticTablet();
    const ac = new AbortController();
    const port: Any = {
      uploadPdf: async (q: Any) => { t.next = ['lost-confirmation']; ac.abort(); return t.uploadPdf(q); },
    };
    const d = coordinator(impl, r, port);
    await d.deliverPending(ac.signal);
    assert.equal((await r.engine.ledger.get(key))?.state, 'delivery-unknown');
    const d2 = coordinator(impl, r, t.port());
    for (let i = 0; i < 3; i++) await d2.deliverPending(go());
    assert.equal(t.sent.length, 1, 'no blind retry of an ambiguous upload');
  });

  // expected production-fail at 6f586fc: D-27 the coordinator treats ANY resolved uploadPdf() result
  // as delivered (status and requestKey are not validated).
  prodTest('[D-27] an upload result that does not confirm this request (wrong key or unknown status) is not treated as delivered', async (impl) => {
    for (const result of [{ status: 'uploaded', requestKey: 'rsp_someone_else' }, { status: 'queued', requestKey: '' }, {}]) {
      const r = await rig(impl);
      const key = await r.composeOne();
      const port: Any = { uploadPdf: async (q: Any) => (result.requestKey === '' ? { ...result, requestKey: q.requestKey } : result) };
      const reports = await coordinator(impl, r, port).deliverPending(go());
      assert.ok(!statuses(reports).includes('delivered'), `${JSON.stringify(result)} must not count as delivered`);
      assert.notEqual((await r.engine.ledger.get(key))?.state, 'delivered', JSON.stringify(result));
    }
    // I5 positive control (non-vacuity): a result that confirms this request IS delivered.
    const r = await rig(impl);
    const key = await r.composeOne();
    const ok: Any = { uploadPdf: async (q: Any) => ({ status: 'uploaded', requestKey: q.requestKey }) };
    const reports = await coordinator(impl, r, ok).deliverPending(go());
    assert.ok(statuses(reports).includes('delivered'), `a confirming result is delivered: ${JSON.stringify(statuses(reports))}`);
    assert.equal((await r.engine.ledger.get(key))?.state, 'delivered');
  });

  // expected production-fail at 6f586fc: D-26 (= S6-D06, Agent 6 owns the security finding) the
  // "one pass at a time" guard is per coordinator instance; two coordinators over the same journal
  // (two processes, or a restart overlapping an old pass) both upload the same response.
  prodTest('[D-26] a delivery reservation has a single owner: two coordinators never upload the same response twice', async (impl) => {
    const r = await rig(impl);
    await r.composeOne();
    const t = new SyntheticTablet();
    let release!: () => void;
    const gate = new Promise<void>((res) => { release = res; });
    const slowPort: Any = { uploadPdf: async (q: Any) => { await gate; return t.uploadPdf(q); } };
    const a = coordinator(impl, r, slowPort).deliverPending(go());
    const b = coordinator(impl, r, slowPort).deliverPending(go());
    await new Promise((res) => setTimeout(res, 20));
    release();
    await Promise.all([a, b]);
    assert.equal(t.sent.length, 1, 'exactly one upload');
  });

  prodTest('[immutability] the bytes sent are the bytes stored at composition, on every attempt', async (impl) => {
    const r = await rig(impl);
    const key = await r.composeOne();
    const t = new SyntheticTablet();
    t.next = ['not-sent', 'not-sent'];
    const d = coordinator(impl, r, t.port());
    for (let i = 0; i < 3; i++) await d.deliverPending(go());
    assert.equal(t.sent.length, 1);
    assert.equal(t.documents.length, 1);
    assert.ok(key.length > 0);
  });
});

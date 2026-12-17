// Agent 6 S5-B — activation: incomplete exports on the normal polling path, interrupted lock
// persistence, restart during generation, monotonic epochs (C-S3-1 acceptance) and the proposed
// restoration policy. Agent 2's REAL engine via activationHarness.ts. Synthetic only.
//
// Threat model as in s4Activation.test.ts: T1 single-record rollback, T2 missing/corrupt record,
// T3 whole-store restore (not detectable from inside the store; no claim is made against T3).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { needs, openFinding } from './support.ts';
import { A, ALL, authorizedStart, sig, world, writeQuestion } from './activationHarness.ts';

const pagesOf = (w: any, nb: string) => w.notebookPages(nb);

describe('S5-B incomplete exports on the normal polling path (no explicit baseline())', () => {
  // Normal product path (Agent 5 I5 §2): after a PC unlock the FIRST handle() establishes the baseline.
  async function lockedQuestionOnPage1() {
    const w = world(['nb-1']);
    w.write('nb-1', 1, { text: 'Page two notes', line: 0 }, 0);
    writeQuestion(w, 'nb-1', 1);                                       // written while the AI is locked
    await w.lock.pcUnlock();
    return w;
  }

  test('S6-D01d: a LAST page missing from the first export after unlock does not let its locked-period ANSWER run later (independently verified fixed at Agent 2 8b94600; failed at a945a1b)', needs(...ALL), async () => {
    const w = await lockedQuestionOnPage1();
    const full = pagesOf(w, 'nb-1');
    assert.equal(full.length, 2, 'precondition: two pages');
    await w.flow.handle('nb-1', full.slice(0, 1), sig());             // export lost the last page: indexes 0..0 look contiguous
    await w.flow.handle('nb-1', pagesOf(w, 'nb-1'), sig());           // the page reappears
    assert.equal(w.llm.calls.length, 0, 'an ANSWER written while locked ran because the first post-unlock export missed its page');
  });

  // Agent 2 P1f page-count evidence. Only device sources are trusted; the PDF page tree never is.
  const PC = typeof A?.trustedPageCount === 'function' ? needs(...ALL) : { skip: 'no page-count evidence API in this tree' };
  const evidence = (source: string, count?: number) => {
    const ref: { w?: any } = {};
    return { ref, pageCount: { async expectedPageCount(n: string) { return { count: count ?? ref.w.pages.get(n).length, source }; } } };
  };
  async function lockedQuestionWith(pageCount: any, ref: { w?: any } = {}) {
    const w = world(['nb-1'], { pageCount }); ref.w = w;
    w.write('nb-1', 1, { text: 'Page two notes', line: 0 }, 0);
    writeQuestion(w, 'nb-1', 1);
    await w.lock.pcUnlock();
    return w;
  }
  const askOnPage0 = async (w: any) => {
    w.write('nb-1', 0, { text: 'Solve 2x + 1 = 7', line: 5, kind: 'math' }, 0);
    w.write('nb-1', 0, { text: 'ANSWER', line: 6 }, 0);
    await w.flow.handle('nb-1', pagesOf(w, 'nb-1'), sig());
  };

  test('D01d with trusted device page-count evidence: an export missing the last page is refused, its locked-period ANSWER never runs, and a new ANSWER is answered', PC, async () => {
    const e = evidence('device-metadata');
    const w = await lockedQuestionWith(e.pageCount, e.ref);
    const first = await w.flow.handle('nb-1', pagesOf(w, 'nb-1').slice(0, 1), sig());
    assert.ok(first.notes.some((n: any) => n.reason === 'page-count-mismatch'), `mismatch detected: ${JSON.stringify(first.notes)}`);
    await w.flow.handle('nb-1', pagesOf(w, 'nb-1'), sig());
    assert.equal(w.llm.calls.length, 0, 'locked-period ANSWER ran');
    await askOnPage0(w);
    assert.equal(w.llm.calls.length, 1, 'control: a new ANSWER after the baseline must be answered');
  });

  test('D01d: untrusted page-count evidence (a PDF page-tree source, or a provider that fails) is ignored; the locked-period ANSWER never runs', PC, async () => {
    const failing = { async expectedPageCount() { throw new Error('metadata unavailable'); } };
    for (const [label, e] of [['pdf-page-tree', evidence('pdf-page-tree', 1)], ['failing provider', { ref: {}, pageCount: failing }]] as const) {
      const w = await lockedQuestionWith(e.pageCount, e.ref as any);
      await w.flow.handle('nb-1', pagesOf(w, 'nb-1').slice(0, 1), sig());   // agrees with the truncated export
      await w.flow.handle('nb-1', pagesOf(w, 'nb-1'), sig());
      assert.equal(w.llm.calls.length, 0, `${label}: locked-period ANSWER ran`);
      await askOnPage0(w);
      assert.equal(w.llm.calls.length, 1, `${label}: control, a new ANSWER is answered`);
    }
  });

  test('control for D01d: a MIDDLE page missing (index gap) is detected as incomplete (P1d contiguity check works)', needs(...ALL), async () => {
    const w = world(['nb-1']);
    w.write('nb-1', 1, { text: 'Page two notes', line: 0 }, 0);
    writeQuestion(w, 'nb-1', 1);
    w.write('nb-1', 2, { text: 'Page three notes', line: 0 }, 0);
    await w.lock.pcUnlock();
    const full = pagesOf(w, 'nb-1');
    await w.flow.handle('nb-1', [full[0], full[2]], sig());           // gap at index 1
    await w.flow.handle('nb-1', pagesOf(w, 'nb-1'), sig());
    assert.equal(w.llm.calls.length, 0);
  });

  test('control for D01d: with the complete export, the locked-period ANSWER is baselined, and a new one is answered', needs(...ALL), async () => {
    const w = await lockedQuestionOnPage1();
    await w.flow.handle('nb-1', pagesOf(w, 'nb-1'), sig());
    await w.flow.handle('nb-1', pagesOf(w, 'nb-1'), sig());
    assert.equal(w.llm.calls.length, 0);
    w.write('nb-1', 0, { text: 'Solve 2x + 1 = 7', line: 5, kind: 'math' }, 0);
    w.write('nb-1', 0, { text: 'ANSWER', line: 6 }, 0);
    await w.flow.handle('nb-1', pagesOf(w, 'nb-1'), sig());
    assert.equal(w.llm.calls.length, 1, 'control: a new command after the baseline must be answered');
  });
});

describe('S5-B interrupted lock persistence — invariants', () => {
  test('a handwritten LOCK AI whose persistence fails is not consumed: the next look applies it', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    let fail = true;
    w.setBeforePut((ns) => { if (fail && ns === 'lock') throw new Error('synthetic write failure'); });
    w.write('nb-1', 0, { text: 'LOCK AI', line: 4 }, 0);
    await w.look('nb-1').catch(() => null);
    assert.equal((await w.lock.read()).locked, false, 'precondition: the failed write did not lock');
    fail = false;
    await w.look('nb-1');
    assert.equal((await w.lock.read()).locked, true, 'a LOCK AI was lost after one failed write');
  });

  test('a PC unlock whose persistence fails leaves the AI locked', needs(...ALL), async () => {
    const w = world(['nb-1']);
    w.setBeforePut((ns) => { if (ns === 'lock') throw new Error('synthetic write failure'); });
    await w.lock.pcUnlock().catch(() => null);
    assert.equal((await w.lock.read()).locked, true);
    w.setBeforePut(null);
    await w.lock.pcUnlock();
    assert.equal((await w.lock.read()).locked, false, 'control: a working write unlocks');
  });
});

describe('S5-B restart during generation (restoration policy: nothing resumes automatically)', () => {
  test('a crash during generation is not re-generated or delivered after restart', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    writeQuestion(w, 'nb-1');
    let reached = false;
    // The first process dies during generation: its model call never returns, so nothing after it runs.
    w.setOnLlm(() => { reached = true; return new Promise<never>(() => {}); });
    void w.look('nb-1').catch(() => null);
    for (let i = 0; i < 200 && !reached; i++) await new Promise((res) => setImmediate(res));
    assert.ok(reached, 'non-vacuity: the crash must happen during generation');
    const r = w.peer();                                                // restart over the same records
    const inFlight = await r.engine.ledger.list(['processing', 'reserved']);
    assert.ok(inFlight.length >= 1, 'non-vacuity: the dead process left an in-flight entry for recovery');
    await r.engine.recover();
    await r.look('nb-1');
    await r.delivery.deliverPending(sig());
    assert.equal(r.llm.calls.length, 0, 'the interrupted command was generated again after restart');
    assert.equal(r.uploads.length + w.uploads.length, 0);
    // Use the ledger's own enumeration: since Agent 2 a945a1b the namespace also holds compare-and-set
    // transition tokens (cas-<rev>-<key>) that carry historical entry states and are not entries.
    const pending = await r.engine.ledger.list(['processing', 'reserved']);
    assert.deepEqual(pending.map((x: any) => x.entry.state), [], 'an interrupted entry was left pending');
    const all = await r.engine.ledger.list(['reserved', 'processing', 'failed', 'cancelled', 'suppressed', 'delivery-pending', 'delivery-unknown', 'delivered', 'needs-owner', 'abandoned']);
    assert.ok(all.length >= 1, 'non-vacuity: the interrupted request has a ledger entry');
  });
});

describe('S5-B C-S3-1 acceptance: monotonic, durable epochs', () => {
  const epochs = async (w: any, n: number) => {
    const out: string[] = [];
    for (let i = 0; i < n; i++) { await w.lock.pcLock(); await w.lock.pcUnlock(); out.push(String((await w.lock.read()).epoch)); }
    return out;
  };
  test('control: every lock → unlock transition yields a distinct epoch (uniqueness holds today)', needs(...ALL), async () => {
    const e = await epochs(world(['nb-1']), 6);
    assert.equal(new Set(e).size, 6);
  });

  test('S6-D08d: epochs are ordered: each new epoch compares greater than every earlier one (integer counter) (independently verified fixed at Agent 2 8b94600; failed at a945a1b)', needs(...ALL), async () => {
    const e = await epochs(world(['nb-1']), 6);
    assert.ok(e.every((x) => /^\d+$/.test(x)), `epochs are not integers: ${e.slice(0, 2).map((x) => x.slice(0, 8))}`);
    for (let i = 1; i < e.length; i++) assert.ok(BigInt(e[i]!) > BigInt(e[i - 1]!), 'epochs are not strictly increasing');
  });
});

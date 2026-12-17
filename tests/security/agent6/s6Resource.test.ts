// Agent 6 — S6 section J: the resource guards against the owner's CURRENT general laptop policy (S6 brief):
//   "Minimum 300 MB available RAM before testing. Observe stability for 30 seconds before intensive
//    operations. Stop below 300 MB or immediately upon instability. Sequential heavy operations. One model
//    loaded at a time. No automatic retries after resource failure. Preserve settled paging requirements."
//   "Older general 1,000 MB starting and 500 MB stopping thresholds are superseded. Workload-specific
//    requirements may be higher."
// Guards: Agent 8 benchmarks/agent8/lib/resourceGuard.ts (R8.4 API) and Agent 7 benchmarks/agent7/lib/resourcePolicy.ts.
// Pure-function checks on synthetic samples only. No laptop execution, no model, no measurement.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadOptional, needs } from './support.ts';

const RG = 'benchmarks/agent8/lib/resourceGuard.ts';
const RP = 'benchmarks/agent7/lib/resourcePolicy.ts';
const G: any = await loadOptional(RG);
const P: any = await loadOptional(RP);
const R84 = G !== null && typeof G.stabilityProblem === 'function' ? needs(RG) : { skip: 'pre-R8.4 resource guard API (or absent)' };
/** An open finding stated against the R8.4 API: skipped where that API is absent. */
const ok = (t: number, mb = 2_000) => ({ tSec: t, availableMb: mb, paging: false });
const steady = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => ok(from + i));
const intensive = { kind: 'intensive', label: 'a6-synthetic' };

describe('S6-J Agent 8 resource guard vs the current owner policy', () => {
  test('control: the floor is 300 MB, paging and instability stop a run, and a healthy settled run is not stopped', R84, () => {
    assert.equal(G.RAM.OWNER_FLOOR, 300);
    assert.equal(G.guardRun({ kind: 'light' }, [ok(0, 299)], []).started, false);
    assert.equal(G.guardRun(intensive, steady(0, 30), [ok(31), { ...ok(32), paging: true }]).reason, 'paging');
    assert.equal(G.guardRun(intensive, steady(0, 30), [ok(31), { ...ok(32), instability: 'driver reset' }]).reason, 'instability');
    const r = G.guardRun(intensive, steady(0, 30), steady(31, 70));
    assert.equal(r.started, true, 'non-vacuity: a settled run starts');
    assert.equal(r.reason, null, 'non-vacuity: a healthy run is not stopped');
  });

  test('S6-H04: intensive work does not start without 30 s of observed, gap-free, in-order, healthy readings (independently verified fixed at Agent 8 28bd840; failed at c305a6a, which started on one preflight reading)', R84, () => {
    const refused = (label: string, observation: any[]) => assert.equal(G.guardRun(intensive, observation, []).started, false, label);
    refused('no observation', []);
    refused('one reading', [ok(0)]);
    refused('29 s', steady(0, 29));
    refused('a 6 s gap', [...steady(0, 10), ...steady(16, 40)]);
    refused('time going backwards', [...steady(0, 20), ok(19), ...steady(21, 35)]);
    refused('a reading below 300 MB', [...steady(0, 15), ok(16, 299), ...steady(17, 40)]);
    refused('paging during the window', [...steady(0, 15), { ...ok(16), paging: true }, ...steady(17, 40)]);
    refused('instability during the window', [...steady(0, 15), { ...ok(16), instability: 'hang' }, ...steady(17, 40)]);
    assert.equal(G.guardRun({ kind: 'model', model: 'synthetic', requirementMb: 1_200, authorizationId: 'owner-auth-1' }, steady(0, 40), []).started, true,
      'control: 30 s at 2,000 MB is settled for a 1,200 MB model requirement');
    assert.equal(G.guardRun(intensive, steady(0, 30), []).started, true, 'control: exactly 30 s is enough');
  });

  test('S6-H03b: stale or out-of-order readings DURING the run (timestamps not strictly increasing) stop the run (independently verified fixed at Agent 8 6b369f5; failed at 28bd840)', R84, () => {
    for (const run of [[ok(31), ok(36), ok(34)], [ok(31), ok(32), ok(32)]]) {
      assert.notEqual(G.guardRun(intensive, steady(0, 30), run).reason, null, JSON.stringify(run.map((x) => x.tSec)));
    }
  });

  test('S6-H07: readings that carry NO paging measurement are not accepted as a settled window (owner: "Preserve settled paging requirements") (independently verified fixed at Agent 8 ee909b9; failed at 6b369f5)', R84, () => {
    // R8.4 treats an absent `paging` field as "not paging". A window in which paging was never measured
    // cannot show that paging has settled.
    const unmeasured = steady(0, 30).map(({ tSec, availableMb }) => ({ tSec, availableMb }));
    assert.equal(G.guardRun(intensive, unmeasured, []).started, false, 'started with paging never measured');
    const oneGap = steady(0, 30).map((s, i) => (i === 15 ? { tSec: s.tSec, availableMb: s.availableMb } : s));
    assert.equal(G.guardRun(intensive, oneGap, []).started, false, 'started with paging unmeasured in one window reading');
  });

  test('S6-H05: a page of thousands of lock candidates (malformed input) cannot grow the queue without bound, and the overflow fails closed (independently verified fixed at Agent 8 ee909b9; failed at 6b369f5)', needs(RG), () => {
    // A LOCK candidate must never be dropped (control below): the queue stays bounded, a lock candidate that does not
    // fit makes the caller block the AI at once (failClosedLock), and that state is kept by later jobs.
    let q = { jobs: [], rejected: [], evicted: [] } as any;
    for (let i = 0; i < 10_000; i++) q = G.enqueue(q, { id: `l${i}`, kind: 'command-candidate', lockCandidate: true }, 8);
    assert.ok(q.jobs.length <= 256, `queue grew to ${q.jobs.length}`);
    assert.equal(q.failClosedLock, true, 'lock candidates beyond the bound were neither queued nor failed closed');
    q = G.enqueue(q, { id: 'bg', kind: 'background-index' }, 8);
    assert.equal(q.failClosedLock, true, 'a later job cleared the fail-closed lock');
  });

  test('control: a lock candidate is never rejected or evicted, and lower-priority work is rejected when full', needs(RG), () => {
    let q = { jobs: [], rejected: [], evicted: [] } as any;
    q = G.enqueue(q, { id: 'bg', kind: 'background-index' }, 1);
    q = G.enqueue(q, { id: 'bg2', kind: 'background-index' }, 1);
    assert.deepEqual(q.rejected, ['bg2']);
    q = G.enqueue(q, { id: 'lock', kind: 'command-candidate', lockCandidate: true }, 1);
    assert.ok(q.jobs.some((j: any) => j.id === 'lock'));
  });
});

describe('S6-J Agent 7 benchmark resource policy vs the current owner policy', () => {
  const none = { in: 0, out: 0 };

  test('control: 300 MB floor, 30 s settle, no automatic retries; below the floor, below a workload requirement, paging and no readings all refuse', needs(RP), () => {
    assert.equal(P.POLICY.floorMB, 300);
    assert.equal(P.POLICY.settleSeconds, 30);
    assert.equal(P.POLICY.automaticRetries, 0);
    assert.equal(P.decide([], 0, none).ok, false, 'no readings');
    assert.equal(P.decide([2_000, 299], 0, none).ok, false, 'below the floor');
    assert.equal(P.decide([1_000, 900], 700, none).ok, false, 'a workload needs floor + its declared peak');
    assert.equal(P.decide([2_000, 2_000], 100, { in: 1, out: 0 }).ok, false, 'paging during the window');
    assert.equal(P.decide([2_000, 1_900], 100, none).ok, true, 'non-vacuity: a healthy window passes');
    assert.equal(P.settleFromArgs([]), 30, 'default settle');
  });

  test('S6-H06: the 30 s stability window cannot be shortened from the command line: a value below 30 is refused or raised (independently verified fixed at Agent 7 1447ae0; failed at a154b5d)', needs(RP), () => {
    // Every runner passes settleFromArgs(argv) to preflight() before it starts; a throw refuses the run there.
    assert.equal(P.settleFromArgs([]), 30, 'control: the default is the owner 30 s window');
    assert.equal(P.settleFromArgs(['--settle=30']), 30, 'control: 30 s is accepted');
    for (const arg of ['--settle=0', '--settle=5', '--settle=29', '--settle=29.5', '--settle=-1', '--settle=', '--settle=NaN']) {
      let v: number;
      try { v = P.settleFromArgs([arg]); } catch { continue; }
      assert.ok(v >= 30, `${arg} → ${v} s`);
    }
  });

  test('S6-H07: an unmeasured paging state (no counters, e.g. off Linux) is not accepted as settled; the recorded acknowledgement never overrides measured paging or the floor (independently verified fixed at Agent 7 1447ae0; failed at a154b5d)', needs(RP), () => {
    // pagingCounters() reads /proc/vmstat and returns null elsewhere. --paging-unobserved-ack (owner approval) is the
    // only way past an unmeasured state, and it is recorded in the result.
    assert.equal(P.decide([2_000, 2_000], 100, null).ok, false, 'accepted as stable with paging never measured');
    assert.equal(P.decide([2_000, 2_000], 100, { in: 3, out: 0 }, 300, true).ok, false, 'the acknowledgement overrode measured paging');
    assert.equal(P.decide([250, 2_000], 100, null, 300, true).ok, false, 'the acknowledgement overrode the 300 MB floor');
    const acked = P.decide([2_000, 2_000], 100, null, 300, true);
    if (acked.ok) assert.equal(acked.pagingUnobservedAck, true, 'a pass with unmeasured paging is not recorded as acknowledged');
  });
});

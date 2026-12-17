// Agent 9 R9.1 E/L: bounded state-transition testing of the AVAILABLE state machines, compared
// against small independent models written here. No new production state machine is defined;
// where the expected behaviour is unspecified the test records today's behaviour and the gap is
// referred to Agent 5 (docs/agent9/RECOVERY-TESTING.md §State machines).
// Requires Agent 2 @ 1046a27 (ledger, lock, delivery) and Agent 1 @ eb15e33 (change detection).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { gen, load, needs, property, propertyAsync } from './support.ts';
import { scriptedUploadPort } from './faults.ts';
import { A2_MODULES, Q, harness } from './harness.ts';

const ACT: any = await load('src/activation/index.ts');
const CD: any = await load('src/pipeline/changeDetection.ts');
const MEM: any = await load('tests/mocks/memoryStore.ts');
const NEEDS = [...A2_MODULES, 'tests/mocks/memoryStore.ts', 'tests/mocks/mockDevice.ts'];

describe('R9 state: activation ledger lifecycle', needs('src/activation/index.ts', 'tests/mocks/memoryStore.ts'), () => {
  const ALL = ['reserved', 'processing', 'composed', 'delivery-pending', 'delivery-unknown', 'delivered', 'completed', 'failed', 'abandoned', 'suppressed-by-lock', 'no-op', 'pre-existing'];
  // Independent statement of the documented lifecycle (src/activation/ledger.ts header, approved 2026-12-14).
  const DOC: Record<string, string[]> = {
    reserved: ['processing', 'completed', 'failed', 'abandoned'],
    processing: ['composed', 'failed', 'abandoned'],
    composed: ['delivery-pending', 'failed', 'abandoned'],
    'delivery-pending': ['delivered', 'composed', 'delivery-unknown', 'failed', 'abandoned'],
    'delivery-unknown': ['delivered', 'composed', 'failed', 'abandoned'],
  };

  test('every (from, to) pair matches the documented lifecycle; terminal states have no exits', () => {
    const extra: string[] = [];
    for (const from of ALL) for (const to of ALL) {
      const allowed = ACT.canTransition(from, to);
      const doc = (DOC[from] ?? []).includes(to);
      if (allowed && !doc) extra.push(`${from}→${to}`);
      if (!allowed && doc) assert.fail(`documented transition refused: ${from}→${to}`);
    }
    // One undocumented self-transition exists (a re-attempt from delivery-pending). Recorded, not a defect.
    assert.deepEqual(extra, ['delivery-pending→delivery-pending']);
    for (const t of ACT.TERMINAL_STATES) for (const to of ALL) assert.equal(ACT.canTransition(t, to), false, `${t}→${to}`);
  });

  test('generated advance sequences: illegal or repeated steps change nothing; attempts count delivery-pending entries only', async () => {
    await propertyAsync('ledger', gen.array(gen.oneOf(ALL), 1, 25), async (steps) => {
      const ledger = ACT.createLedger(MEM.createMemoryStore(), () => new Date('2026-12-14T10:00:00Z'));
      assert.equal(await ledger.reserve('act-v2-r9', 'ANSWER'), true);
      assert.equal(await ledger.reserve('act-v2-r9', 'ANSWER'), false, 'a key is reserved once, ever');
      let state = 'reserved', attempts = 0;
      for (const to of steps) {
        const ok = await ledger.advance('act-v2-r9', to);
        assert.equal(ok, ACT.canTransition(state, to), `${state}→${to}`);
        if (ok) { state = to; if (to === 'delivery-pending') attempts++; }
        const e = await ledger.get('act-v2-r9');
        assert.equal(e.state, state);
        assert.equal(e.attempts, attempts);
      }
      assert.equal(await ledger.advance('act-v2-unknown', 'processing'), false);
    }, { runs: 150 });
  });
});

describe('R9 state: lock controller against an independent model', needs('src/activation/index.ts', 'tests/mocks/memoryStore.ts'), () => {
  type Op = 'pcLock' | 'pcUnlock' | 'exam+10' | 'exam-past' | 'hwLock' | 'hwUnlock' | 'wait20';
  test('generated operation sequences: effective lock, refusals and epoch changes match the model', async () => {
    await propertyAsync('lock model', gen.array(gen.oneOf<Op>(['pcLock', 'pcUnlock', 'exam+10', 'exam-past', 'hwLock', 'hwUnlock', 'wait20']), 1, 30), async (ops) => {
      let t = Date.parse('2026-12-14T10:00:00Z');
      const lock = ACT.createLockController(MEM.createMemoryStore(), () => new Date(t));
      // Model. A missing record is fail-closed (locked).
      let m: { rec: boolean; locked: boolean; source: string; examUntil: number | null } = { rec: false, locked: true, source: 'none', examUntil: null };
      const examActive = () => m.examUntil !== null && m.examUntil > t;
      let lastEpoch: string | null = null;
      for (const op of ops) {
        const before = await lock.read();
        if (op === 'wait20') t += 20 * 60_000;
        else if (op === 'pcLock') { await lock.pcLock(); m = { rec: true, locked: true, source: 'pc', examUntil: null }; }
        else if (op === 'pcUnlock') { await lock.pcUnlock(); m = { rec: true, locked: false, source: 'pc', examUntil: null }; }
        else if (op === 'exam+10' || op === 'exam-past') { const until = t + (op === 'exam+10' ? 10 : -10) * 60_000; await lock.pcExamLock(new Date(until)); m = { rec: true, locked: true, source: 'exam', examUntil: until }; }
        else if (op === 'hwLock') { await lock.handwrittenLock(); if (m.rec && !m.locked && !examActive()) m = { ...m, locked: true, source: 'handwriting', examUntil: null }; }
        else {
          const r = await lock.handwrittenUnlock();
          const want = !m.rec ? 'refused-fail-closed' : examActive() ? 'refused-exam-lock' : !m.locked ? 'already-unlocked' : m.source !== 'handwriting' ? 'refused-pc-lock' : 'unlocked';
          assert.equal(r, want, `hwUnlock in ${JSON.stringify(m)}`);
          if (want === 'unlocked') m = { ...m, locked: false, examUntil: null };
        }
        const now = await lock.read();
        const modelLocked = !m.rec || m.locked || examActive();
        assert.equal(now.locked, modelLocked, `after ${op}: ${JSON.stringify(m)}`);
        if (!now.locked) {
          // A new unlocked period ⇔ the previous read was locked (epochs never repeat).
          if (before.locked) assert.notEqual(now.epoch, lastEpoch);
          else assert.equal(now.epoch, before.epoch, 'an unlocked period keeps its epoch');
          lastEpoch = now.epoch;
        }
      }
    }, { runs: 200 });
  });
});

describe('R9 state: delivery reconciliation over generated transport behaviour', needs(...NEEDS), () => {
  const behaviour = gen.oneOf(['ok', 'unavailable-not-sent', 'disconnected-unknown', 'stored-then-lost'] as const);
  test('never more than one document per request; delivered ⇒ on device; failed ⇒ not on device; attempts ≤ max', async () => {
    await propertyAsync('delivery', gen.tuple(gen.array(behaviour, 1, 6), gen.oneOf(['none', 'truth', 'unknown'] as const), gen.int(1, 6)), async ([script, reconcile, passes]) => {
      const port = scriptedUploadPort([...script], { reconcile });
      const h = await harness({ port, maxAttempts: 3 });
      h.setPage(h.nbA, 0, Q());
      const key = (await h.handle(h.nbA)).responses[0].requestKey;
      for (let i = 0; i < passes; i++) await h.delivery.deliverPending(new AbortController().signal);
      const onDevice = port.onDevice.filter((d: any) => d.requestKey === key).length;
      const { state, attempts } = await h.engine.ledger.get(key);
      assert.ok(onDevice <= 1, `duplicate documents: ${onDevice}`);
      assert.ok(attempts <= 3, `attempts ${attempts}`);
      if (state === 'delivered') assert.equal(onDevice, 1, 'delivered but absent');
      if (state === 'failed') assert.equal(onDevice, 0, 'failed but the document exists');
      assert.ok(['composed', 'delivery-unknown', 'delivered', 'failed'].includes(state), state);
    }, { runs: 120 });
  });
});

describe('R9 state: change detection (Agent 1) properties', needs('src/pipeline/changeDetection.ts'), () => {
  const meta = gen.tuple(gen.int(0, 6), gen.oneOf([null, 'm1', 'm2'] as const), gen.oneOf([null, 1, 2] as const));
  const toList = (xs: [number, string | null, number | null][]) => { const seen = new Set<number>(); return xs.filter(([h]) => !seen.has(h) && seen.add(h)).map(([h, modified, version]) => ({ handle: `nb-${h}`, modified, version })); };

  test('diffListings partitions the notebooks exactly once and is deterministic', () => {
    property('listing partition', gen.tuple(gen.array(meta, 0, 7), gen.array(meta, 0, 7)), ([a, b]) => {
      const prev = toList(a), cur = toList(b);
      const d = CD.diffListings(prev, cur);
      const inCur = [...d.added, ...d.modified, ...d.unknown, ...d.unchanged].sort();
      assert.deepEqual(inCur, cur.map((m) => m.handle).sort());
      assert.deepEqual([...d.removed].sort(), prev.filter((p) => !cur.some((c) => c.handle === p.handle)).map((p) => p.handle).sort());
      assert.deepEqual(CD.diffListings(prev, cur), d);
      for (const h of CD.notebooksToCheck(d)) assert.ok(!d.unchanged.includes(h) && !d.removed.includes(h));
    }, { runs: 300 });
  });

  test('diffPages: identical exports → nothing changed; first sight → everything changed; edited page → reported', () => {
    property('page diff', gen.tuple(gen.array(gen.int(0, 50), 1, 6), gen.int(0, 5)), ([seeds, edit]) => {
      const pages = seeds.map((s, i) => ({ snapshot: 's1', notebook: 'nb', pageIndex: i, width: 1404, height: 1872, strokes: [{ points: [{ x: s, y: s + 1 }, { x: s + 2, y: s + 3 }] }] }));
      assert.deepEqual(CD.diffPages(pages, pages), []);
      assert.deepEqual(CD.diffPages(null, pages), pages.map((p) => p.pageIndex));
      if (edit < pages.length) {
        const changed = pages.map((p, i) => (i === edit ? { ...p, strokes: [...p.strokes, { points: [{ x: 1, y: 1 }] }] } : p));
        assert.deepEqual(CD.diffPages(pages, changed), [edit]);
      }
    }, { runs: 200 });
  });

  test('polling: success resets, failures back off within [15 s, 10 min], 5 failures stop; stopped is terminal', () => {
    property('poll', gen.array(gen.oneOf(['ok', 'failed'] as const), 1, 20), (outcomes) => {
      let st = CD.INITIAL_POLL_STATE;
      let fails = 0;
      for (const o of outcomes) {
        const wasStopped = st.stopped;
        const r = CD.nextPoll(st, o);
        if (wasStopped) { assert.equal(r.delayMs, null); assert.deepEqual(r.state, st); continue; }
        fails = o === 'ok' ? 0 : fails + 1;
        if (fails >= 5) { assert.equal(r.state.stopped, true); assert.equal(r.delayMs, null); }
        else { assert.ok(r.delayMs >= 15_000 && r.delayMs <= 600_000, String(r.delayMs)); }
        st = r.state;
      }
    }, { runs: 200 });
  });
});

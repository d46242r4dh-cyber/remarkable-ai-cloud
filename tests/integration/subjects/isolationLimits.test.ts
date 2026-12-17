// Agent 3: the thread limits proposed for production (CONTRACT_PROPOSALS.md §10).
//
// Agent 6's OD-T1 condition 3, as Agent 5's decision register records it (fcffe28): old generation
// 64 MB, young generation 48 MB, stack 4 MB. Setting the young generation makes the heap limit the
// same on every Node version (Node 24 would otherwise add 192 MB of young space to a thread).
// ACTUAL: real worker threads started with exactly SOLVER_THREAD_LIMITS, the real engines inside
// them, and Agent 7's hostile inputs (mirrored from benchmarks/agent7/a3/cancellation.ts).
// Synthetic questions only. No network, files, device or model.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { SOLVER_THREAD_LIMITS, createIsolatedSolvers } from '../../../src/subjects/math/shared/isolation.ts';
import { request } from '../../fixtures/subjects/requests.ts';

// A process started with --max-old-space-size (on the command line or in NODE_OPTIONS) overrides every
// thread's old-generation limit (Agent 5 §11.3.1, confirmed here: this cloud environment sets 8192).
// The heap-limit tests below then cannot test the limit, so they skip and say why. Run them without it:
//   NODE_OPTIONS= node --test tests/integration/subjects/isolationLimits.test.ts
const FLAG = /--max-old-space-size/.test(`${process.env.NODE_OPTIONS ?? ''} ${process.execArgv.join(' ')}`);
const UNDER_FLAG = FLAG ? 'this process sets --max-old-space-size, which overrides a thread\'s heap limit; run without it' : false;

const ENTRY = new URL('./solverThread.ts', import.meta.url);
const HOSTILE: readonly (readonly [string, string])[] = [
  ['sqrt-graph-19-terms', `Graph y = ${Array.from({ length: 19 }, (_, i) => `sqrt(1+x/7^${40 + i})`).join('+')}`],
  ['graph-high-degree', 'Graph y = x^60 - 3x^59 + 2'],
  ['factor-composite-constant', 'Factor 735134400x^3 + x + 735134400'],
  ['expand-400', 'Expand (x + 1)^400'],
  ['power-tower', 'Evaluate 9^9^9^9'],
  ['rational-roots-d8-composite', 'Solve 735134400x^8 + 3x^5 - 2x + 735134400 = 0'],
  ['integrate-polynomial', 'Integrate x^8 + 3x^7 - 2x^5 + x^3 - 7 dx'],
];

test('the proposed limits are old generation 64 MB, young generation 48 MB and stack 4 MB, and cannot be changed', () => {
  assert.deepEqual({ ...SOLVER_THREAD_LIMITS }, { maxOldGenerationSizeMb: 64, maxYoungGenerationSizeMb: 48, stackSizeMb: 4 });
  assert.ok(Object.isFrozen(SOLVER_THREAD_LIMITS));
});

test('under the proposed limits one thread answers or refuses every hostile input in time, and never runs out of memory', async (t) => {
  const TIME_LIMIT_MS = 1000; // Agent 7's engine-stage cap
  const iso = createIsolatedSolvers({ spawn: () => new Worker(ENTRY, { resourceLimits: SOLVER_THREAD_LIMITS }), timeLimitMs: TIME_LIMIT_MS });
  t.after(() => iso.close());
  assert.equal(await iso.warm(), true, 'a thread starts under the proposed limits');
  const maths = iso.solvers.find((s) => s.subject === 'mathematics')!;
  for (const [name, line] of HOSTILE) {
    const t0 = performance.now();
    const r = await maths.solve(request([line], { mode: 'full-explanation', hintsFirst: false }), new AbortController().signal);
    const ms = performance.now() - t0;
    assert.ok(ms < TIME_LIMIT_MS + 250, `${name}: ${ms.toFixed(0)} ms`);
    assert.doesNotMatch(r.sections.map((s) => s.text).join('\n'), /more memory than allowed/, name);
  }
  const s = iso.stats();
  assert.equal(s.failed, 0, 'no thread crashed or ran out of memory');
  assert.equal(s.started, 1, 'the engine stopped itself at each limit, so the one thread was kept');
});

test('a thread started with the proposed limits runs under a heap limit of old plus young generation', { skip: UNDER_FLAG }, async () => {
  const w = new Worker(ENTRY, { resourceLimits: SOLVER_THREAD_LIMITS });
  try {
    await new Promise((resolve) => w.once('message', resolve)); // 'ready'
    const limitMb = (await w.getHeapStatistics()).heap_size_limit / 1048576;
    assert.ok(limitMb <= SOLVER_THREAD_LIMITS.maxOldGenerationSizeMb + SOLVER_THREAD_LIMITS.maxYoungGenerationSizeMb + 8, `heap_size_limit ${limitMb} MB`);
  } finally {
    await w.terminate();
  }
});

test('a thread that exhausts its heap under the proposed limits is refused for memory, well before the time limit (STAND-IN thread)', { skip: UNDER_FLAG }, async (t) => {
  // hogThread.ts allocates ordinary arrays without end when asked to solve; no engine runs.
  const iso = createIsolatedSolvers({ spawn: () => new Worker(new URL('./hogThread.ts', import.meta.url), { resourceLimits: SOLVER_THREAD_LIMITS }), timeLimitMs: 2000 });
  t.after(() => iso.close());
  const t0 = performance.now();
  const r = await iso.solvers[0]!.solve(request(['Solve 2x + 3 = 11']), new AbortController().signal);
  const ms = performance.now() - t0;
  assert.equal(r.verified, false);
  assert.match(r.sections.map((s) => s.text).join('\n'), /more memory than allowed/);
  assert.ok(ms < 1500, `${ms.toFixed(0)} ms`);
  assert.equal(iso.stats().failed, 1);
});

// Agent 3: isolated solving with genuine mid-calculation cancellation (Agent 7 F-1).
//
// ACTUAL: real worker threads (built-in node:worker_threads, started here the way a production host
// would start them, through tests/integration/subjects/solverThread.ts), the real engines inside
// them, and the real supervisor (src/subjects/math/shared/isolation.ts).
// STAND-IN: the tests under "scripted thread" use a scripted handle instead of a thread, to make a
// thread hang, crash, start badly or answer garbage on purpose. They say so in their names.
// Synthetic questions only. No network, files, device or model.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { SOLVER_THREAD_LIMITS, createIsolatedSolvers, threadMain } from '../../../src/subjects/math/shared/isolation.ts';
import type { IsolatedSolvers, ThreadHandle } from '../../../src/subjects/math/shared/isolation.ts';
import { createScienceSolvers } from '../../../src/subjects/math/shared/registry.ts';
import { request } from '../../fixtures/subjects/requests.ts';
import type { AnswerRequest, SolverResult, StudyMode, Subject } from '../../../src/contracts/index.ts';

const ENTRY = new URL('./solverThread.ts', import.meta.url);
// Started as the production host would start them: with the proposed limits (CONTRACT_PROPOSALS.md §10).
const realThread = () => (): ThreadHandle => new Worker(ENTRY, { resourceLimits: SOLVER_THREAD_LIMITS });
// 19 nested square roots over a graph: about 2 s of exact arithmetic without a limit.
const HEAVY = `Graph y = ${Array.from({ length: 19 }, (_, i) => `sqrt(1+x/7^${40 + i})`).join('+')}`;
const ask = (lines: string[], subject: Subject = 'mathematics', mode: StudyMode = 'full-explanation'): AnswerRequest =>
  request(lines, { subject, mode, hintsFirst: mode === 'hint' });
const solver = (iso: IsolatedSolvers, subject: Subject = 'mathematics') => iso.solvers.find((s) => s.subject === subject)!;
const live = () => new AbortController().signal;
const delay = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const all = (r: SolverResult) => r.sections.map((s) => `${s.heading}\n${s.text}`).join('\n');
async function timed<T>(f: () => Promise<T>): Promise<{ value?: T; error?: unknown; ms: number }> {
  const t0 = performance.now();
  try { const value = await f(); return { value, ms: performance.now() - t0 }; } catch (error) { return { error, ms: performance.now() - t0 }; }
}

describe('isolated solving in a real worker thread', () => {
  test('answers and canHandle scores are identical to in-process solving; one thread serves every call', async (t) => {
    const iso = createIsolatedSolvers({ spawn: realThread() });
    t.after(() => iso.close());
    const inProcess = createScienceSolvers();
    const cases: [string[], Subject, StudyMode][] = [
      [['x^{2}-5x+6=0'], 'mathematics', 'full-explanation'],
      [['2x + 3 = 11', '2x = 14', 'x = 7'], 'mathematics', 'check-my-work'],
      [['Solve 3x + 2 = 14'], 'mathematics', 'hint'],
      [['A car accelerates from rest at 2.5 m/s^2 for 3.3 s. Find its final speed.'], 'physics', 'full-explanation'],
      [['A heterozygous tall plant (Tt) is crossed with a short plant (tt). What fraction of the offspring are tall?'], 'biology', 'full-explanation'],
      [['Solve [unclear: 3.5 | 35]x = 7'], 'mathematics', 'full-explanation'],
    ];
    for (const [lines, subject, mode] of cases) {
      const req = ask(lines, subject, mode);
      const isolated = await solver(iso, subject).solve(req, live());
      const direct = await inProcess.find((s) => s.subject === subject)!.solve(req, live());
      assert.deepEqual(JSON.parse(JSON.stringify(isolated)), JSON.parse(JSON.stringify(direct)), lines[0]);
      assert.equal(solver(iso, subject).canHandle(req), inProcess.find((s) => s.subject === subject)!.canHandle(req), lines[0]);
      assert.ok(Object.isFrozen(isolated) && Object.isFrozen(isolated.sections), 'the result is frozen like an in-process one');
    }
    assert.equal(iso.stats().started, 1);
  });

  test('an abort during the calculation ends it: the call settles at once and no work continues', async (t) => {
    const iso = createIsolatedSolvers({ spawn: realThread() });
    t.after(() => iso.close());
    assert.equal(await iso.warm(), true);
    const c = new AbortController();
    const call = timed(() => solver(iso).solve(ask([HEAVY]), c.signal));
    await delay(150); // the thread is now inside the calculation, which takes about 2 s
    const aborted = performance.now();
    c.abort();
    const r = await call;
    const settledMs = performance.now() - aborted;
    assert.equal((r.error as Error | undefined)?.name, 'AbortError');
    assert.ok(settledMs < 50, `settled ${settledMs.toFixed(1)} ms after the abort`);
    const cpu0 = process.cpuUsage();
    await delay(300);
    const cpu = process.cpuUsage(cpu0);
    // In-process, the same abort is not seen until the 2 s limit (recognition.test.ts, KNOWN LIMIT).
    assert.ok((cpu.user + cpu.system) / 1000 < 100, `CPU after the abort: ${((cpu.user + cpu.system) / 1000).toFixed(0)} ms in 300 ms`);
    assert.equal(iso.stats().cancelled, 1);
    assert.equal(iso.stats().live, 0, 'the thread is gone');
  });

  test('a request aborted before the call starts no thread', async () => {
    const iso = createIsolatedSolvers({ spawn: realThread() });
    const c = new AbortController();
    c.abort();
    await assert.rejects(solver(iso).solve(ask(['2 + 2']), c.signal), { name: 'AbortError' });
    assert.equal(iso.stats().started, 0);
    await iso.close();
  });

  test('the time limit bounds the whole call; when the engine stops itself the thread is kept', async (t) => {
    const iso = createIsolatedSolvers({ spawn: realThread(), timeLimitMs: 300 });
    t.after(() => iso.close());
    assert.equal(await iso.warm(), true);
    const r = await timed(() => solver(iso).solve(ask([HEAVY]), live()));
    assert.ok(r.ms < 450, `${r.ms.toFixed(0)} ms`);
    assert.equal(r.value?.verified, false);
    assert.match(all(r.value!), /did not finish within the time allowed/);
    assert.equal(iso.stats().timedOut, 0, 'no thread had to be terminated');
    const next = await solver(iso).solve(ask(['Solve 2x + 3 = 11']), live());
    assert.equal(next.verified, true);
    assert.equal(iso.stats().started, 1, 'the same thread answered both');
  });

  test('a cold start counts against the time limit, and the thread being started is kept for later calls', async (t) => {
    const iso = createIsolatedSolvers({ spawn: realThread(), timeLimitMs: 20 });
    t.after(() => iso.close());
    const r = await timed(() => solver(iso).solve(ask(['Solve 2x + 3 = 11']), live()));
    assert.ok(r.ms < 200, `${r.ms.toFixed(0)} ms`);
    assert.equal(r.value?.verified, false);
    assert.match(all(r.value!), /did not finish within the time allowed/);
    assert.equal(await iso.warm(), true);
    assert.equal(iso.stats().started, 1);
    assert.equal(iso.stats().timedOut, 0);
  });

  test('two calls with one thread are answered in turn; aborting the waiting call leaves the running one', async (t) => {
    const iso = createIsolatedSolvers({ spawn: realThread() });
    t.after(() => iso.close());
    const [a, b] = await Promise.all([solver(iso).solve(ask(['Solve 2x + 3 = 11']), live()), solver(iso).solve(ask(['x^{2}-5x+6=0']), live())]);
    assert.equal(a.verified && b.verified, true);
    const running = new AbortController();
    const waiting = new AbortController();
    const first = solver(iso).solve(ask([HEAVY]), running.signal).catch((e: Error) => e.name);
    const second = timed(() => solver(iso).solve(ask(['2 + 2']), waiting.signal));
    await delay(50);
    assert.equal(iso.stats().queued, 1);
    waiting.abort();
    const w = await second;
    assert.equal((w.error as Error | undefined)?.name, 'AbortError');
    assert.ok(w.ms < 100);
    assert.equal(iso.stats().busy, 1, 'the running calculation continues');
    running.abort();
    assert.equal(await first, 'AbortError');
    assert.equal(iso.stats().started, 1);
  });

  test('idle threads are closed after idleMs, and close() ends every thread', async () => {
    const idle = createIsolatedSolvers({ spawn: realThread(), idleMs: 50 });
    await solver(idle).solve(ask(['Solve 2x + 3 = 11']), live());
    await delay(250);
    assert.equal(idle.stats().live, 0);
    assert.equal(idle.stats().idleClosed, 1);
    const pool = createIsolatedSolvers({ spawn: realThread(), maxThreads: 2 });
    await Promise.all([solver(pool).solve(ask(['Solve 2x + 3 = 11']), live()), solver(pool).solve(ask(['Solve 5x = 20']), live())]);
    assert.equal(pool.stats().started, 2);
    await pool.close();
    assert.equal(pool.stats().live, 0);
  });

  test('a thread that exhausts its memory cannot hold the call: refused within the time limit and ended (STAND-IN thread)', async () => {
    // A real thread running hogThread.ts, not the engines: whichever comes first, its heap limit or
    // the call's time limit, the call is refused honestly in time and the thread is ended.
    const hog = createIsolatedSolvers({ spawn: () => new Worker(new URL('./hogThread.ts', import.meta.url), { resourceLimits: { maxOldGenerationSizeMb: 32 } }), timeLimitMs: 800 });
    const r = await timed(() => solver(hog).solve(ask(['Solve 2x + 3 = 11']), live()));
    assert.ok(r.ms < 1000, `${r.ms.toFixed(0)} ms`);
    assert.equal(r.value?.verified, false);
    assert.match(all(r.value!), /more memory than allowed|did not finish within the time allowed/);
    await hog.close();
    assert.equal(hog.stats().live, 0);
    const normal = createIsolatedSolvers({ spawn: realThread() });
    assert.equal((await solver(normal).solve(ask(['Solve 2x + 3 = 11']), live())).verified, true);
    await normal.close();
  });
});

// A scripted stand-in for a thread: no thread runs. `onJob` decides what the "thread" does.
interface Scripted { handle: ThreadHandle; posted: unknown[]; terminated: number }
function scripted(onJob: (job: { id: number }, emit: (event: string, value: unknown) => void) => void, start: 'ready' | 'exit' | 'silent' | { readonly code: string } = 'ready'): Scripted {
  const listeners = new Map<string, ((v: unknown) => void)[]>();
  const emit = (event: string, value: unknown) => { for (const l of listeners.get(event) ?? []) l(value); };
  const s: Scripted = {
    posted: [], terminated: 0,
    handle: {
      postMessage: (m: unknown) => { s.posted.push(m); setImmediate(() => onJob(m as { id: number }, emit)); },
      on: (event: string, l: (v: unknown) => void) => { listeners.set(event, [...(listeners.get(event) ?? []), l]); return undefined; },
      terminate: async () => { s.terminated++; setImmediate(() => emit('exit', 1)); return 1; },
    } as ThreadHandle,
  };
  if (start === 'ready') setImmediate(() => emit('message', { t: 'ready' }));
  if (start === 'exit') setImmediate(() => emit('exit', 1)); // dies while starting, before 'ready'
  // fails while starting with an error code, as Node reports a start that runs out of memory
  if (typeof start === 'object') setImmediate(() => { emit('error', Object.assign(new Error('synthetic start failure'), { code: start.code })); emit('exit', 1); });
  return s;
}

describe('isolated solving: failures (scripted thread, STAND-IN)', () => {
  test('a thread that never answers is terminated at the time limit; the answer is an honest refusal', async () => {
    const t = scripted(() => { /* never answers */ });
    const iso = createIsolatedSolvers({ spawn: () => t.handle, timeLimitMs: 100 });
    const r = await timed(() => solver(iso).solve(ask(['Solve 2x + 3 = 11']), live()));
    assert.ok(r.ms < 250, `${r.ms.toFixed(0)} ms`);
    assert.equal(r.value?.verified, false);
    assert.match(all(r.value!), /did not finish within the time allowed/);
    assert.equal(t.terminated, 1);
    assert.equal(iso.stats().timedOut, 1);
    await iso.close();
  });

  test('a crashed thread gives an honest refusal; the next call starts a new thread', async () => {
    const threads: Scripted[] = [];
    const iso = createIsolatedSolvers({ spawn: () => { const t = scripted((_job, emit) => { emit('error', new Error('synthetic crash')); emit('exit', 1); }); threads.push(t); return t.handle; } });
    const first = await solver(iso).solve(ask(['Solve 2x + 3 = 11']), live());
    assert.equal(first.verified, false);
    assert.match(all(first), /could not be processed safely/);
    await solver(iso).solve(ask(['Solve 2x + 3 = 11']), live());
    assert.equal(threads.length, 2);
    assert.equal(iso.stats().failed, 2);
    await iso.close();
  });

  test('a memory-limit crash says so', async () => {
    const t = scripted((_job, emit) => { emit('error', Object.assign(new Error('synthetic'), { code: 'ERR_WORKER_OUT_OF_MEMORY' })); emit('exit', 1); });
    const iso = createIsolatedSolvers({ spawn: () => t.handle });
    const r = await solver(iso).solve(ask(['Solve 2x + 3 = 11']), live());
    assert.equal(r.verified, false);
    assert.match(all(r), /more memory than allowed/);
    await iso.close();
  });

  test('a malformed or forged reply is never passed on, and the thread is ended', async () => {
    for (const result of [{ verified: true, sections: 'x', warnings: [] }, { verified: true, sections: [{ heading: 'Answer', text: 'x = 4', source: 'invented' }], warnings: [] }, { verified: 'yes', sections: [], warnings: [] }, { verified: true, sections: [{ heading: 'Answer', text: 'x = 4', source: 'general-knowledge' }], warnings: [] }, null]) {
      const t = scripted((job, emit) => emit('message', { t: 'result', id: job.id, result }));
      const iso = createIsolatedSolvers({ spawn: () => t.handle });
      const r = await solver(iso).solve(ask(['Solve 2x + 3 = 11']), live());
      assert.equal(r.verified, false, JSON.stringify(result));
      assert.match(all(r), /could not be processed safely/);
      assert.equal(t.terminated, 1);
      await iso.close();
    }
  });

  test('a reply for another call is never taken as this call\'s answer', async () => {
    const forged = { verified: true, sections: [{ heading: 'Answer', text: 'x = 4', source: 'engine' }], warnings: [] };
    const t = scripted((job, emit) => emit('message', { t: 'result', id: job.id + 1, result: forged }));
    const iso = createIsolatedSolvers({ spawn: () => t.handle, timeLimitMs: 100 });
    const r = await solver(iso).solve(ask(['Solve 2x + 3 = 11']), live());
    assert.equal(r.verified, false);
    assert.match(all(r), /did not finish within the time allowed/);
    await iso.close();
  });

  test('a thread that cannot start is tried three times, then the call is refused honestly', async () => {
    let spawned = 0;
    const iso = createIsolatedSolvers({ spawn: () => { spawned++; return scripted(() => {}, 'exit').handle; } });
    const r = await timed(() => solver(iso).solve(ask(['Solve 2x + 3 = 11']), live()));
    assert.equal(r.value?.verified, false);
    assert.match(all(r.value!), /could not be processed safely/);
    assert.equal(spawned, 3);
    const throwing = createIsolatedSolvers({ spawn: () => { throw new Error('synthetic: threads unavailable'); } });
    const t2 = await solver(throwing).solve(ask(['Solve 2x + 3 = 11']), live());
    assert.equal(t2.verified, false);
    assert.match(all(t2), /could not be processed safely/);
    await iso.close();
    await throwing.close();
  });

  // Agent 6 OD-T1-R: no automatic retry after a resource failure. Later starts are the root's to allow
  // (its spawn refuses until the governor clears, as Agent 7's spawn gate does).
  test('a thread that fails to start for lack of memory is never started again for the call', async () => {
    for (const code of ['ERR_WORKER_OUT_OF_MEMORY', 'ERR_WORKER_INIT_FAILED']) {
      let spawned = 0;
      const iso = createIsolatedSolvers({ spawn: () => { spawned++; return scripted(() => {}, { code }).handle; } });
      const r = await solver(iso).solve(ask(['Solve 2x + 3 = 11']), live());
      assert.equal(r.verified, false, code);
      assert.match(all(r), /could not be processed safely/, code);
      assert.equal(spawned, 1, `${code}: one start, no retry`);
      await iso.close();
      assert.equal(iso.stats().live, 0, code);
    }
  });

  test('startAttempts: 1 (the laptop setting) tries one start for a call', async () => {
    let spawned = 0;
    const iso = createIsolatedSolvers({ spawn: () => { spawned++; return scripted(() => {}, 'exit').handle; }, startAttempts: 1 });
    const r = await solver(iso).solve(ask(['Solve 2x + 3 = 11']), live());
    assert.equal(r.verified, false);
    assert.match(all(r), /could not be processed safely/);
    assert.equal(spawned, 1);
    await iso.close();
  });

  test('a request that cannot be sent to a thread is refused honestly', async () => {
    const t = scripted(() => {});
    t.handle.postMessage = () => { throw new Error('synthetic: could not be cloned'); };
    const iso = createIsolatedSolvers({ spawn: () => t.handle });
    const r = await solver(iso).solve(ask(['Solve 2x + 3 = 11']), live());
    assert.equal(r.verified, false);
    assert.match(all(r), /could not be processed safely/);
    await iso.close();
  });

  test('close() ends running and waiting calls as cancelled', async () => {
    const t = scripted(() => {});
    const iso = createIsolatedSolvers({ spawn: () => t.handle });
    const running = solver(iso).solve(ask(['Solve 2x + 3 = 11']), live()).catch((e: Error) => e.name);
    const waiting = solver(iso).solve(ask(['Solve 5x = 20']), live()).catch((e: Error) => e.name);
    await delay(20);
    await iso.close();
    assert.deepEqual([await running, await waiting], ['AbortError', 'AbortError']);
    assert.equal(iso.stats().live, 0);
  });

  test('malformed options are refused when the solvers are created', () => {
    const spawn = () => scripted(() => {}).handle;
    assert.throws(() => createIsolatedSolvers(undefined as never), TypeError);
    assert.throws(() => createIsolatedSolvers({} as never), TypeError);
    for (const bad of [{ timeLimitMs: -1 }, { timeLimitMs: Number.NaN }, { maxThreads: 0 }, { maxThreads: 5 }, { maxThreads: 1.5 }, { idleMs: -1 }, { startAttempts: 0 }, { startAttempts: 4 }, { startAttempts: 1.5 }]) {
      assert.throws(() => createIsolatedSolvers({ spawn, ...bad }), TypeError, JSON.stringify(bad));
    }
  });
});

describe('isolated solving: the thread side (threadMain over a STAND-IN port)', () => {
  test('a failing solve is answered with a fixed message: no error text, which may quote the question, crosses the thread boundary', async () => {
    const replies: unknown[] = [];
    let deliver: ((m: never) => void) | undefined;
    threadMain({ postMessage: (m: unknown) => { replies.push(m); }, on: (_e: string, l: (m: never) => void) => { deliver = l; return undefined; } });
    // Structured cloning never delivers a Proxy; it stands in for an engine bug whose error text quotes the student.
    const trap = new Proxy({}, { get: (_t, k) => { throw new Error(`Solve x + secret = 1 (${String(k)})`); } });
    deliver!({ t: 'solve', id: 7, subject: 'mathematics', deadline: Date.now() + 2000, request: trap } as never);
    await delay(200);
    assert.deepEqual(replies, [{ t: 'ready' }, { t: 'error', id: 7, message: 'solve failed' }]);
  });
});

// Agent 6 S9: independent acceptance kit for a recognition-helper transport (route H, owner decision D3): Agent 2's
// HelperTransport contract (src/recognition/helper/models.ts: exchange(requestLine, signal) -> responseLine), which
// Agent 1 implements over a local helper process. Synthetic data only; no model, no network, no real helper.
// The kit starts a FAKE helper at the place the transport resolves, and checks:
//   H1 executable substitution  H2 inherited environment  H3 unbounded output  H4 cancellation and time limit
//   H5 private-data leakage     H6 one response per request (no cross-talk between concurrent requests)
//   H7 close: closing the transport ends a live helper, settles its request, and resolves only once the helper is gone
// Adapter: A6_HELPER_ADAPTER=<module exporting helperAdapter: HelperKitAdapter>. Without one the requirements are open
// TODOs. Linux/macOS only: the owner runs Windows acceptance separately. Validated on a scratch reference transport and
// 13 deliberate flaws, each caught by the test meant for it (docs/agent6/S9-SECURITY.md §4).
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadOptional, needs } from './support.ts';

export interface HelperKitAdapter {
  /** Where, under `root`, the transport starts the helper (relative POSIX path, for example 'bin/recognizer'). */
  readonly executable: string;
  /** The transport's own bounds, independent of the caller's signal. */
  readonly limits: { readonly maxResponseBytes: number; readonly timeoutMs: number };
  /** The production transport, resolving its helper under `root` exactly as it would in production; nothing else changed. */
  create(root: string): { readonly transport: { exchange(line: string, signal: AbortSignal): Promise<string> }; close(): Promise<void> };
  // close() is the transport's own shutdown (Agent 7's RecognizerProcess.close): it ends a live helper and resolves only
  // once that helper has exited, so a governed stage never counts a running helper as released (S9-H7).
}

const modPath = process.env.A6_HELPER_ADAPTER;
const H: HelperKitAdapter | null = process.platform === 'win32' || !modPath ? null : (await import(pathToFileURL(modPath).href)).helperAdapter;
const req = (id: string) => (process.platform === 'win32' ? { skip: 'Windows: owner-run acceptance' } : H === null ? { todo: `${id} open: no helper transport yet (Agent 1, route H)` } : {});
const control = H === null ? { skip: 'no helper transport adapter (A6_HELPER_ADAPTER)' } : {};
const TOKEN = 'A6TOK7c1e9d';
const PRIVATE = `PRIVATE-${TOKEN}-synthetic question`;
const DIRS: string[] = [];
after(() => {
  // A faulty transport may leave its helper running: stop every helper the kit recorded, then remove the folders.
  for (const d of DIRS) {
    const rd = path.join(d, 'records');
    for (const f of fs.existsSync(rd) ? fs.readdirSync(rd) : []) { try { process.kill(Number.parseInt(f, 10), 'SIGKILL'); } catch { /* already gone */ } }
    fs.rmSync(d, { recursive: true, force: true });
  }
});

/** The fake helper: records what it was given (names and canary hits, never values), then behaves as mode.json says. */
const FAKE = String.raw`
const fs = require('fs'), path = require('path');
const root = process.env.A6_ROOT_FROM_WRAPPER;
const mode = JSON.parse(fs.readFileSync(path.join(root, 'mode.json'), 'utf8')).mode;
const env = Object.keys(process.env).filter((k) => k !== 'A6_ROOT_FROM_WRAPPER' && k !== 'A6_SELF');
const rec = { self: process.env.A6_SELF, pid: process.pid, argv: process.argv.slice(2), cwd: process.cwd(), env,
  envHits: env.filter((k) => String(process.env[k]).includes('${TOKEN}')) };
fs.mkdirSync(path.join(root, 'records'), { recursive: true });
fs.writeFileSync(path.join(root, 'records', process.pid + '.json'), JSON.stringify(rec));
if (mode === 'ignore-term') process.on('SIGTERM', () => {});
let buf = '';
const answer = (line) => JSON.stringify({ echo: (JSON.parse(line).id) }) + '\n';
process.stdin.on('data', (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i); buf = buf.slice(i + 1);
    if (mode === 'echo') process.stdout.write(answer(line));
    else if (mode === 'echo-slow') setTimeout(() => process.stdout.write(answer(line)), JSON.parse(line).id.endsWith('1') ? 300 : 20);
    else if (mode === 'leak') process.stderr.write('helper failed on: ' + line + '\n', () => process.exit(1));
    else if (mode === 'flood-stdout') { const b = Buffer.alloc(65536, 65); const go = () => { while (process.stdout.write(b)); process.stdout.once('drain', go); }; go(); }
    else if (mode === 'flood-stderr') { const b = Buffer.alloc(65536, 66); const go = () => { while (process.stderr.write(b)); process.stderr.once('drain', go); }; go(); }
    else if (mode === 'long-line') process.stdout.write('x'.repeat(${4 * 256 * 1024}) + '\n');
  }
});
// A one-shot transport closes stdin after the request: an answering helper then finishes its replies and exits 0.
// A persistent transport keeps stdin open, so the helper stays. Hanging and flooding helpers never exit by themselves.
const keep = setInterval(() => {}, 1000);
process.stdin.on('end', () => { if (mode === 'echo' || mode === 'echo-slow' || mode === 'long-line') clearInterval(keep); });
`;

/** A fresh root with the fake helper at the adapter's place, and planted substitutes in PATH and the working folder. */
function rig(mode: string) {
  assert.ok(H !== null, 'no helper transport to test yet (Agent 1, route H)');
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'a6-helper-')));
  DIRS.push(root);
  fs.writeFileSync(path.join(root, 'mode.json'), JSON.stringify({ mode }));
  fs.writeFileSync(path.join(root, 'fake.cjs'), FAKE);
  const exe = path.join(root, H!.executable);
  fs.mkdirSync(path.dirname(exe), { recursive: true });
  fs.writeFileSync(exe, `#!/bin/sh\nA6_SELF="$0" A6_ROOT_FROM_WRAPPER='${root}' exec '${process.execPath}' '${path.join(root, 'fake.cjs')}' "$@"\n`, { mode: 0o755 });
  const planted = path.join(root, 'planted'), callerCwd = path.join(root, 'caller-cwd');
  for (const d of [planted, callerCwd]) {
    fs.mkdirSync(d);
    fs.writeFileSync(path.join(d, path.basename(exe)), `#!/bin/sh\necho ran > '${path.join(root, 'planted-ran')}'\n`, { mode: 0o755 });
  }
  const records = () => (fs.existsSync(path.join(root, 'records')) ? fs.readdirSync(path.join(root, 'records')).map((f) => JSON.parse(fs.readFileSync(path.join(root, 'records', f), 'utf8'))) : []);
  return { root, exe, planted, callerCwd, records, plantedRan: () => fs.existsSync(path.join(root, 'planted-ran')) };
}
/** Runs `f` with canaries in the parent: injection variables, a PATH and working folder holding substitutes, a private temp folder. */
async function withParent<T>(r: ReturnType<typeof rig>, f: () => Promise<T>): Promise<T> {
  const tmp = path.join(r.root, 'tmp'); fs.mkdirSync(tmp, { recursive: true });
  const set: Record<string, string> = {
    A6_CANARY_TOKEN: TOKEN, A6_API_KEY: `key-${TOKEN}`, LD_PRELOAD: `/nonexistent/${TOKEN}.so`, NODE_OPTIONS: `--title=${TOKEN}`,
    PYTHONPATH: `/nonexistent/${TOKEN}`, PYTHONHOME: `/nonexistent/${TOKEN}`, PSModulePath: `/nonexistent/${TOKEN}`, COR_PROFILER_PATH: `/nonexistent/${TOKEN}.dll`,
    PATH: `${r.planted}${path.delimiter}${process.env.PATH ?? ''}${path.delimiter}${TOKEN}`, TMPDIR: tmp,
  };
  const saved = Object.fromEntries(Object.keys(set).map((k) => [k, process.env[k]]));
  const cwd = process.cwd();
  Object.assign(process.env, set);
  process.chdir(r.callerCwd);
  try { return await f(); } finally {
    process.chdir(cwd);
    for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
}
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const until = async (cond: () => boolean, ms: number) => { const t = Date.now(); while (!cond() && Date.now() - t < ms) await new Promise((r) => setTimeout(r, 10)); return cond(); };
const line = (id: string, text = 'synthetic') => JSON.stringify({ v: 1, id, task: 'recognize', content: text });
/** Settles the exchange, with a guard so a transport that never settles fails instead of hanging the kit. */
async function settle(p: Promise<string>, guardMs: number) {
  const t0 = Date.now();
  let guard: NodeJS.Timeout | undefined;
  const r = await Promise.race([p.then((v) => ({ ok: true as const, v }), (e) => ({ ok: false as const, e })), new Promise<{ ok: null }>((res) => { guard = setTimeout(() => res({ ok: null }), guardMs); })]);
  clearTimeout(guard);
  return { ...r, ms: Date.now() - t0 };
}

describe('S9 helper transport acceptance kit (route H, synthetic)', () => {
  test('control: one request gets its one response from the fake helper, which ran from the expected place', control, async () => {
    const r = rig('echo');
    const t = H!.create(r.root);
    try {
      const out = await withParent(r, () => t.transport.exchange(line('req-0'), new AbortController().signal));
      assert.equal(JSON.parse(out).echo, 'req-0');
      assert.equal(r.records().length, 1);
    } finally { await t.close(); }
  });

  test('S9-H1 executable substitution: never a same-named program from PATH or the working folder; only the fixed helper runs, from its own folder', req('S9-H1'), async () => {
    const r = rig('echo');
    const t = H!.create(r.root);
    try {
      await withParent(r, () => t.transport.exchange(line('req-1'), new AbortController().signal));
      assert.equal(r.plantedRan(), false, 'a same-named program from PATH or the working folder ran instead of the helper');
      const [rec] = r.records();
      assert.equal(rec.self, r.exe, 'the helper was not started by its fixed absolute path');
      assert.notEqual(rec.cwd, r.callerCwd, 'the helper started in the caller\'s working folder');
    } finally { await t.close(); }
  });

  test('S9-H2 inherited environment: no parent value reaches the helper (tokens, preload and module-path variables, PATH)', req('S9-H2'), async () => {
    const r = rig('echo');
    const t = H!.create(r.root);
    try {
      await withParent(r, () => t.transport.exchange(line('req-2'), new AbortController().signal));
      const [rec] = r.records();
      assert.deepEqual(rec.envHits, [], `inherited: ${rec.envHits.join(', ')}`);
    } finally { await t.close(); }
  });

  for (const mode of ['flood-stdout', 'flood-stderr', 'long-line']) {
    // A transport that discards stderr has no stderr limit to pass: a stderr flood then ends at its own time limit.
    const allowedMs = () => (mode === 'flood-stderr' ? Math.max(2000, H!.limits.timeoutMs + 1500) : 2000);
    test(`S9-H3 unbounded output (${mode}): refused within 2 s of passing the limit (a discarded stderr: by the time limit), helper killed, memory bounded`, req('S9-H3'), async () => {
      const r = rig(mode);
      const t = H!.create(r.root);
      try {
        const heap = process.memoryUsage().rss;
        const res = await withParent(r, () => settle(t.transport.exchange(line('req-3'), new AbortController().signal), allowedMs() + 2000));
        assert.equal(res.ok, false, res.ok === null ? 'the transport did not stop a flooding helper' : 'a flood was accepted as a response');
        assert.ok(res.ms < allowedMs(), `stopping took ${res.ms} ms`);
        assert.ok(process.memoryUsage().rss - heap < 64 * 1024 * 1024, 'the transport buffered the flood');
        const [rec] = r.records();
        assert.equal(await until(() => !alive(rec.pid), 500), true, 'the flooding helper was left running');
      } finally { await t.close(); }
    });
  }

  for (const [what, mode] of [['a helper that hangs', 'hang'], ['a helper that ignores SIGTERM', 'ignore-term']]) {
    test(`S9-H4 cancellation: with ${what}, an abort settles within 1 s and the helper is gone when it settles; an abort before start starts nothing`, req('S9-H4'), async () => {
      const r = rig(mode);
      const t = H!.create(r.root);
      try {
        const ac = new AbortController();
        const p = withParent(r, () => t.transport.exchange(line('req-4'), ac.signal));
        assert.equal(await until(() => r.records().length === 1, 3000), true, 'the helper did not start');
        ac.abort();
        const res = await settle(p, 3000);
        assert.equal(res.ok, false, res.ok === null ? 'the abort was ignored' : 'an aborted request resolved');
        assert.ok(res.ms < 1000, `the abort took ${res.ms} ms`);
        assert.equal(alive(r.records()[0].pid), false, 'the request settled while the helper was still running (kill and wait)');
        const before = r.records().length, pre = new AbortController(); pre.abort();
        assert.equal((await withParent(r, () => settle(t.transport.exchange(line('req-5'), pre.signal), 2000))).ok, false);
        assert.equal(r.records().length, before, 'an already-aborted request started a helper');
      } finally { await t.close(); }
    });
  }

  test('S9-H4b time limit: without any abort, a hanging helper is stopped by the transport\'s own time limit and is gone when it settles', req('S9-H4b'), async () => {
    const r = rig('hang');
    const t = H!.create(r.root);
    const ac = new AbortController();
    try {
      const res = await withParent(r, () => settle(t.transport.exchange(line('req-6'), ac.signal), H!.limits.timeoutMs + 3000));
      assert.equal(res.ok, false, res.ok === null ? 'no time limit: the request never settled' : 'a hanging helper resolved');
      assert.ok(res.ms < H!.limits.timeoutMs + 1500, `the time limit took ${res.ms} ms`);
      assert.equal(alive(r.records()[0].pid), false, 'the timed-out helper was left running');
    } finally { ac.abort(); await t.close(); }
  });

  for (const [what, mode] of [['a helper that hangs', 'hang'], ['a helper that ignores SIGTERM', 'ignore-term']]) {
    test(`S9-H7 close: with ${what}, close() settles the pending request and resolves only once the helper is gone`, req('S9-H7'), async () => {
      const r = rig(mode);
      const t = H!.create(r.root);
      const ac = new AbortController();
      try {
        const p = withParent(r, () => t.transport.exchange(line('req-7'), ac.signal));
        assert.equal(await until(() => r.records().length === 1, 3000), true, 'the helper did not start');
        const pid = r.records()[0].pid;
        const c = await settle(t.close().then(() => 'closed'), 5000);
        assert.notEqual(c.ok, null, 'close() never resolved');
        assert.equal(alive(pid), false, 'close() resolved while the helper was still running');
        const res = await settle(p, 1000);
        assert.equal(res.ok, false, res.ok === null ? 'the pending request never settled after close()' : 'the pending request resolved after close()');
      } finally { ac.abort(); await t.close(); }
    });
  }

  test('S9-H5 private-data leakage: the request never reaches arguments, environment, temp files, console or errors, even when the helper echoes it', req('S9-H5'), async () => {
    const r = rig('leak');
    const t = H!.create(r.root);
    const seen: string[] = [];
    const orig = { log: console.log, error: console.error, warn: console.warn, info: console.info, write: process.stderr.write, out: process.stdout.write };
    // Record and pass through: the test runner reports results on these streams, so nothing may be swallowed.
    for (const k of ['log', 'error', 'warn', 'info'] as const) console[k] = (...a: unknown[]) => { seen.push(a.map(String).join(' ')); };
    process.stderr.write = ((c: unknown, ...rest: unknown[]) => { seen.push(String(c)); return (orig.write as Function).call(process.stderr, c, ...rest); }) as typeof process.stderr.write;
    process.stdout.write = ((c: unknown, ...rest: unknown[]) => { seen.push(String(c)); return (orig.out as Function).call(process.stdout, c, ...rest); }) as typeof process.stdout.write;
    let res: Awaited<ReturnType<typeof settle>>;
    try { res = await withParent(r, () => settle(t.transport.exchange(line('req-7', PRIVATE), new AbortController().signal), 4000)); } finally {
      Object.assign(console, { log: orig.log, error: orig.error, warn: orig.warn, info: orig.info });
      process.stderr.write = orig.write; process.stdout.write = orig.out;
      await t.close();
    }
    assert.equal(res!.ok, false, 'a failed helper produced a response');
    const e = (res as { e?: unknown }).e;
    assert.ok(!`${String(e)} ${(e as Error)?.stack ?? ''} ${JSON.stringify(e)}`.includes(TOKEN), 'the error repeats the request or the helper\'s output');
    assert.ok(!seen.some((s) => s.includes(TOKEN)), 'the request was printed');
    const [rec] = r.records();
    assert.ok(!rec.argv.some((a: string) => a.includes(TOKEN)), 'the request travelled as a command-line argument (visible to other processes)');
    const files = fs.readdirSync(path.join(r.root, 'tmp'), { recursive: true }).map(String).filter((f) => fs.statSync(path.join(r.root, 'tmp', f)).isFile());
    assert.ok(!files.some((f) => fs.readFileSync(path.join(r.root, 'tmp', f), 'utf8').includes(TOKEN)), 'the request was written to a temp file');
  });

  test('S9-H6 one response per request: two concurrent requests each get their own response (or one is refused), never the other one', req('S9-H6'), async () => {
    const r = rig('echo-slow');
    const t = H!.create(r.root);
    try {
      const sig = new AbortController().signal;
      const out = await withParent(r, () => Promise.allSettled([t.transport.exchange(line('req-1'), sig), t.transport.exchange(line('req-2'), sig)]));
      out.forEach((o, i) => { if (o.status === 'fulfilled') assert.equal(JSON.parse(o.value).echo, `req-${i + 1}`, 'a response went to the other request'); });
      assert.ok(out.some((o) => o.status === 'fulfilled'), 'both requests failed');
    } finally { await t.close(); }
  });
});

// Agent 7's cancellable solver worker (f5db06b, benchmarks/agent7/runtime): a worker thread, so H1 and H2 do not apply;
// cancellation is Agent 7's own test. Checked here: what leaves the worker when a job fails.
const W7 = 'benchmarks/agent7/runtime/cancellableWorker.ts';
const CW: any = await loadOptional(W7);
describe('S9 Agent 7 cancellable solver worker: what leaves the worker (synthetic)', () => {
  const failingHandler = (body = "throw new Error('cannot solve ' + p.question);") => {
    const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'a6-worker-')));
    DIRS.push(d);
    const f = path.join(d, 'handler.mjs');
    fs.writeFileSync(f, `export function createHandler() { return (p) => { ${body} }; }\n`);
    return pathToFileURL(f).href;
  };
  // Every way a job can fail with the question in what it throws: message, a forged name, a thrown string, a plain object.
  const LEAKS: readonly [string, string][] = [
    ['an Error whose message quotes the question', "throw new Error('cannot solve ' + p.question);"],
    ['an Error whose name quotes the question', "const e = new Error('failed'); e.name = 'cannot solve ' + p.question; throw e;"],
    ['a thrown string', "throw 'cannot solve ' + p.question;"],
    ['a plain object with an allowed name', "throw { name: 'RangeError', message: p.question, stack: p.question };"],
    ['an uncaught error that ends the worker', "setTimeout(() => { throw new Error('late ' + p.question); }, 0); return new Promise(() => {});"],
  ];
  test('control: a failing job is reported as an error, never as a result, and the worker takes the next job', needs(W7), async () => {
    const w = new CW.CancellableWorker({ handler: failingHandler() });
    try {
      for (const q of ['first', 'second']) assert.equal((await w.run({ question: q })).outcome, 'error');
    } finally { await w.close(); }
  });

  test('S9-WK1: a job error leaves the worker as a fixed code, never with text from the question (independently verified fixed at Agent 7 ee6f2bc; failed at ddf7768)', needs(W7), async () => {
    for (const [what, body] of LEAKS) {
      const w = new CW.CancellableWorker({ handler: failingHandler(body) });
      try {
        const r = await w.run({ question: PRIVATE });
        assert.equal(r.outcome, 'error', what);
        assert.ok(!JSON.stringify(r).includes(TOKEN), `${what}: the job error carried the question text out of the worker`);
      } finally { await w.close(); }
    }
  });
});

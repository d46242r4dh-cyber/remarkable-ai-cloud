// Agent 6 S8: acceptance tests for a production process-execution exception for the Windows ink
// recognizer (E3b; owner decision D3: approved as the candidate on P1–P6 and Agent 6's final review).
// Target today: Agent 1's candidate bridge, scripts/e3b/winrtBridge.ts (and windowsInkEngine.ts).
//
// How it runs on Linux, synthetically, without PowerShell:
// - The bridge builds the PowerShell path from the SystemRoot environment variable. Pointing
//   SystemRoot at a temporary folder runs a fake "powershell.exe" (a Node script) in its place.
//   That this works at all is finding P1.
// - Lifecycle tests also pass `spawnProcess`, the test seam that windowsRouteQuery.ts already has.
//   The bridge ignores it today; once it honours it, the same tests run through the seam.
// - Each fake records what it received in its own temporary folder, which is removed at the end.
// - Synthetic strokes only. No notebook content, no real recognizer, no Windows setting.
// - Not run on Windows: there the fake path would not be used.
//
// Each requirement is a TODO until its fix is verified; the controls must pass today.
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadOptional, openFinding, repoPath } from './support.ts';

const BRIDGE = 'scripts/e3b/winrtBridge.ts';
const ENGINE = 'scripts/e3b/windowsInkEngine.ts';
const B: any = process.platform === 'win32' ? null : await loadOptional(BRIDGE);
const E: any = process.platform === 'win32' ? null : await loadOptional(ENGINE);
const ready = () => (B === null ? { skip: 'bridge absent here (or Windows)' } : {});
const todo = (id: string) => (B === null ? { skip: 'bridge absent here (or Windows)' } : openFinding(id, BRIDGE));

const DIR = mkdtempSync(join(tmpdir(), 'a6-winrt-'));
const ROOT = join(DIR, 'r');
const OUT = join(DIR, 'out');
mkdirSync(OUT);
const FAKE = `${ROOT}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`; // one file name on Linux
const OK = { ok: true, stage: 'done', ink: { recognizer: 'fake', ms: 1, jobs: [{ id: 'j0', ms: 1, words: [{ candidates: ['x'], rect: [0, 0, 1, 1], strokes: [0] }] }] }, totalMs: 1, peakWorkingSetMB: 1 };
if (B !== null) writeFileSync(join(DIR, 'fake.cjs'), `
const fs = require('fs'), path = require('path');
const dir = ${JSON.stringify(DIR)};
const mode = JSON.parse(fs.readFileSync(path.join(dir, 'mode.json'), 'utf8'));
const tag = Date.now() + '-' + process.pid;
const rec = (n, v) => fs.writeFileSync(path.join(dir, 'out', tag + '-' + n + '.json'), JSON.stringify(v));
// Only the variables S8-W2 looks for are recorded: no other environment value is written to disk.
const KEYS = ['A6_CANARY_TOKEN', 'COR_ENABLE_PROFILING', 'COR_PROFILER', 'COR_PROFILER_PATH', 'COMPlus_ETWEnabled', 'PSModulePath'];
rec('start', { pid: process.pid, t: Date.now(), env: Object.fromEntries(KEYS.filter((k) => k in process.env).map((k) => [k, process.env[k]])) });
const frame = (o) => process.stdout.write('@@E3B@@' + JSON.stringify(o) + '@@END@@');
const done = (code) => { rec('end', { t: Date.now() }); process.exit(code); };
const chunks = [];
process.stdin.on('data', (c) => chunks.push(c));
process.stdin.on('end', () => {
  const b = Buffer.concat(chunks);
  rec('stdin', { bytes: b.length, text: b.toString('utf8').slice(0, 100000) });
  if (mode.mode === 'result') { frame(mode.result); setTimeout(() => done(0), 20); }
  else if (mode.mode === 'raw') { process.stdout.write(mode.raw); setTimeout(() => done(0), 20); }
  else if (mode.mode === 'sleep') { setTimeout(() => { frame(mode.result); setTimeout(() => done(0), 20); }, mode.ms); }
  else if (mode.mode === 'slow-exit') { process.on('SIGTERM', () => setTimeout(() => done(0), 1500)); setTimeout(() => {}, 30000); }
  else if (mode.mode === 'stderr') { process.stderr.write('@boot\\n' + mode.text + '\\n'); done(1); }
  else if (mode.mode === 'flood') {
    const buf = Buffer.alloc(65536, 120); let n = 0;
    const go = () => { while (n < mode.bytes) { n += buf.length; if (!process.stdout.write(buf)) return process.stdout.once('drain', go); } setTimeout(() => done(0), 20000); };
    go();
  }
});
`);
if (B !== null) {
  writeFileSync(FAKE, `#!/bin/sh\nexec '${process.execPath}' '${join(DIR, 'fake.cjs')}' "$@"\n`);
  chmodSync(FAKE, 0o755);
}

/** Records of every fake process since `since`, by kind. */
function records(since: number) {
  const all = readdirSync(OUT).map((f) => ({ f, at: Number(f.split('-')[0]) })).filter((r) => r.at >= since);
  const read = (kind: string) => all.filter((r) => r.f.endsWith(`-${kind}.json`)).map((r) => JSON.parse(readFileSync(join(OUT, r.f), 'utf8')));
  return { starts: read('start'), stdins: read('stdin'), ends: read('end') };
}
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const seen = new Set<number>();
after(() => {
  for (const f of readdirSync(OUT)) if (f.endsWith('-start.json')) seen.add(JSON.parse(readFileSync(join(OUT, f), 'utf8')).pid);
  for (const pid of seen) if (alive(pid)) { try { process.kill(pid, 'SIGKILL'); } catch { /* gone */ } }
  rmSync(DIR, { recursive: true, force: true });
});

/** Runs the bridge with SystemRoot pointing at the fake, restoring the environment afterwards. */
async function withEnv<T>(vars: Record<string, string>, fn: () => Promise<T>): Promise<T> {
  const saved = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]));
  Object.assign(process.env, vars);
  try { return await fn(); } finally { for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } }
}
const seam = () => spawn(FAKE, [], { stdio: ['pipe', 'pipe', 'pipe'] });
const REQUEST = { ink: { jobs: [{ id: 'j0', strokes: [[10, 10, 20, 20, 30, 15]] }] } };
async function runFake(mode: object, opts: Record<string, unknown> = {}, request: unknown = REQUEST) {
  writeFileSync(join(DIR, 'mode.json'), JSON.stringify(mode));
  const since = Date.now() - 1;
  const t0 = performance.now();
  const outcome = await withEnv({ SystemRoot: ROOT, windir: ROOT }, () =>
    B.runWinRt(request, { timeoutMs: 5000, spawnProcess: seam, ...opts }).then((v: any) => ({ ok: true as const, v }), (e: any) => ({ ok: false as const, e })));
  return { ...outcome, ms: performance.now() - t0, rec: records(since) };
}

describe('S8 Windows recognition process exception: acceptance (synthetic, fake PowerShell)', () => {
  test('control: the fake recognizer runs, receives the request on stdin and its result is parsed (the tests below are not vacuous)', ready(), async (t) => {
    const r = await runFake({ mode: 'result', result: OK });
    if (r.rec.starts.length === 0) { t.skip('the bridge no longer follows SystemRoot and has no spawn seam'); return; }
    assert.equal(r.ok, true, r.ok ? '' : String(r.e));
    assert.equal(r.v.result.ink.jobs[0].words[0].candidates[0], 'x');
    assert.ok(r.rec.stdins[0].text.includes('"strokes":[[10,10,20,20,30,15]]'));
  });

  test('S8-W1 (TODO, P1): the PowerShell executable is a fixed system path; an environment variable cannot choose the program that receives the strokes', todo('S8-W1'), async () => {
    writeFileSync(join(DIR, 'mode.json'), JSON.stringify({ mode: 'result', result: OK }));
    const since = Date.now() - 1;
    await withEnv({ SystemRoot: ROOT, windir: ROOT }, () => B.runWinRt(REQUEST, { timeoutMs: 5000 }).catch(() => null));
    const got = records(since).stdins;
    assert.equal(got.length, 0, `SystemRoot redirected the bridge: another program received the script and the strokes (${got[0]?.bytes} bytes)`);
  });

  test('S8-W2 (TODO, P2): the child gets an explicit minimal environment: no inherited secrets, no .NET profiler or runtime variables, PSModulePath fixed to the system module folder', todo('S8-W2'), async () => {
    const canaries = { A6_CANARY_TOKEN: 'a6-canary-token', COR_ENABLE_PROFILING: '1', COR_PROFILER: '{00000000-0000-0000-0000-0000000000a6}', COR_PROFILER_PATH: join(DIR, 'a6.dll'), COMPlus_ETWEnabled: '0', PSModulePath: join(DIR, 'a6-modules') };
    let env: Record<string, string> | null = null;
    if (typeof B.spawnPlan === 'function') env = (await withEnv(canaries, async () => B.spawnPlan())).options?.env ?? null;
    else {
      const r = await withEnv(canaries, () => runFake({ mode: 'result', result: OK }, { spawnProcess: undefined }));
      env = r.rec.starts[0]?.env ?? null;
    }
    assert.ok(env !== null, 'cannot observe the child environment: export spawnPlan() as windowsRouteQuery.ts does');
    const leaked = Object.keys(canaries).filter((k) => k !== 'PSModulePath' && env![k] !== undefined);
    assert.deepEqual(leaked, [], 'variables inherited by the recognizer process');
    assert.notEqual(env.PSModulePath, canaries.PSModulePath, 'PSModulePath inherited: modules load from a folder the environment chose');
  });

  test('S8-W3 (TODO, P4): stdout is bounded: a child that floods stdout is stopped within 1.5 s with a fixed error, not buffered until the deadline', todo('S8-W3'), async () => {
    const r = await runFake({ mode: 'flood', bytes: 6 * 1048576 }, { timeoutMs: 4000 });
    assert.equal(r.ok, false);
    assert.ok(r.ms < 1500 && /output|size|limit/i.test(String(r.e?.message)), `buffered 6 MiB and settled after ${r.ms.toFixed(0)} ms: ${String(r.e?.message).slice(0, 60)}`);
  });

  test('S8-W4 (TODO, P4): the result frame is unambiguous: a recognized candidate containing the end marker round-trips unchanged', todo('S8-W4'), async () => {
    const result = structuredClone(OK);
    result.ink.jobs[0]!.words[0]!.candidates = ['a @@END@@ b'];
    const r = await runFake({ mode: 'result', result });
    assert.equal(r.ok, true, `handwriting that reads as the end marker broke the frame: ${r.ok ? '' : String(r.e?.message).slice(0, 40)}`);
    assert.equal(r.v.result.ink.jobs[0].words[0].candidates[0], 'a @@END@@ b');
  });

  test('S8-W5 (TODO): on the deadline the child is stopped and the bridge settles only after it has exited', todo('S8-W5'), async () => {
    const r = await runFake({ mode: 'slow-exit' }, { timeoutMs: 300 });
    assert.equal(r.ok, false);
    const pid = r.rec.starts[0]?.pid;
    assert.ok(pid !== undefined, 'the fake did not start');
    assert.equal(alive(pid), false, 'the bridge settled while the stopped recognizer process was still running');
  });

  test('S8-W6 (TODO): a cancel signal stops the recognizer within 1 s, settles as cancelled, and starts nothing again', todo('S8-W6'), async () => {
    const ac = new AbortController();
    setTimeout(() => ac.abort(), 100);
    const r = await runFake({ mode: 'sleep', ms: 2500, result: OK }, { signal: ac.signal, timeoutMs: 4000 });
    assert.equal(r.ok, false, 'a cancelled recognition still returned a result');
    assert.ok(r.ms < 1000 && /cancel|abort/i.test(String(r.e?.message)), `cancel ignored: settled after ${r.ms.toFixed(0)} ms`);
    assert.equal(r.rec.starts.length, 1);
    assert.equal(alive(r.rec.starts[0].pid), false, 'the recognizer kept running after cancellation');
  });

  test('S8-W7 (TODO, P5): errors are fixed codes: no child stderr text and no recognizer message reaches an error', todo('S8-W7'), async () => {
    const canary = 'a6-private-canary x = 3';
    const r = await runFake({ mode: 'stderr', text: canary });
    assert.equal(r.ok, false);
    assert.ok(!String(r.e?.message).includes(canary), 'child stderr text was copied into the bridge error');
    assert.ok(E !== null, 'engine module absent');
    writeFileSync(join(DIR, 'mode.json'), JSON.stringify({ mode: 'result', result: { ok: false, stage: 'ink', error: `ArgumentException: ${canary}`, totalMs: 1, peakWorkingSetMB: 1 } }));
    const e2 = await withEnv({ SystemRoot: ROOT, windir: ROOT }, () => E.windowsInkEngine({ timeoutMs: 5000 }).recognize([{ id: 'j0', strokes: [[1, 1, 2, 2]] }]).then(() => null, (e: Error) => e));
    assert.ok(e2 !== null && !String(e2.message).includes(canary), 'the recognizer error text was copied into the engine error');
  });

  test('S8-W8 (TODO): the request is validated before any process starts: non-finite coordinates and oversized requests are refused', todo('S8-W8'), async () => {
    assert.ok(E !== null, 'engine module absent');
    writeFileSync(join(DIR, 'mode.json'), JSON.stringify({ mode: 'result', result: OK }));
    const huge = [{ id: 'j0', strokes: [Array.from({ length: 400_000 }, (_, i) => i % 1000)] }];
    for (const [name, jobs] of [['non-finite', [{ id: 'j0', strokes: [[Number.NaN, 1, 2, Number.POSITIVE_INFINITY]] }]], ['200000 points', huge]] as const) {
      const since = Date.now() - 1;
      await withEnv({ SystemRoot: ROOT, windir: ROOT }, () => E.windowsInkEngine({ timeoutMs: 5000 }).recognize(jobs).catch(() => null));
      assert.equal(records(since).starts.length, 0, `${name}: a recognizer process was started for an invalid request`);
    }
  });

  test('S8-W9 (TODO, P6): one recognizer process at a time: a second call never runs alongside the first', todo('S8-W9'), async () => {
    writeFileSync(join(DIR, 'mode.json'), JSON.stringify({ mode: 'sleep', ms: 400, result: OK }));
    const since = Date.now() - 1;
    await withEnv({ SystemRoot: ROOT, windir: ROOT }, () => Promise.allSettled([B.runWinRt(REQUEST, { timeoutMs: 5000, spawnProcess: seam }), B.runWinRt(REQUEST, { timeoutMs: 5000, spawnProcess: seam })]));
    const { starts, ends } = records(since);
    const overlap = starts.length === 2 && ends.length === 2 && Math.max(starts[0].t, starts[1].t) < Math.min(ends[0].t, ends[1].t);
    assert.equal(overlap, false, 'two recognizer processes ran at the same time');
  });

  test('S8-W10 (TODO, P6): no recognizer process starts without a fresh 30 s stability window', todo('S8-W10'), async () => {
    const r = await runFake({ mode: 'result', result: OK });
    assert.equal(r.rec.starts.length, 0, 'a recognizer process started with no stability evidence at all');
  });

  test('S8-W11 (TODO, review aid): the production script holds only the ink stage: no PDF, OCR or COM, no script text built at run time, no network, process or file cmdlets', todo('S8-W11'), () => {
    const src = readFileSync(repoPath(BRIDGE), 'utf8');
    const forbidden: [string, RegExp][] = [
      ['PDF renderer', /Windows\.Data\.Pdf/], ['OCR engine', /Windows\.Media\.Ocr/], ['COM object', /-ComObject/i],
      ['script text run from data', /ScriptBlock\]::Create|Invoke-Expression|\biex\b/i], ['process start', /Start-Process|Diagnostics\.Process\]::Start/i],
      ['network', /Invoke-WebRequest|Invoke-RestMethod|Net\.WebClient|System\.Net\.|Net\.Sockets/i], ['file output', /Out-File|Set-Content|Add-Content|Start-Transcript|Export-/i],
      ['compiled code', /Add-Type\s+-(TypeDefinition|MemberDefinition)/i],
    ];
    const hits = forbidden.filter(([, re]) => re.test(src)).map(([name]) => name);
    assert.deepEqual(hits, [], 'surfaces beyond ink recognition in the reviewed script');
  });

  test('S8-W12 (TODO, P5): before reading any request, the script refuses to run while PowerShell module logging, script block logging or transcription is on', todo('S8-W12'), () => {
    const src = readFileSync(repoPath(BRIDGE), 'utf8');
    const missing = ['ModuleLogging', 'ScriptBlockLogging', 'Transcription'].filter((k) => !src.includes(k));
    assert.deepEqual(missing, [], 'logging policies not checked');
  });

  test('S8-W13 (TODO): the result is validated before use: non-string or oversized candidates and out-of-range stroke indexes are refused', todo('S8-W13'), async () => {
    assert.ok(E !== null, 'engine module absent');
    const bad = structuredClone(OK) as any;
    bad.ink.jobs[0].words = [{ candidates: [123, 'y'.repeat(100_000)], rect: [0, 0, 1, 1], strokes: [99] }];
    writeFileSync(join(DIR, 'mode.json'), JSON.stringify({ mode: 'result', result: bad }));
    const got = await withEnv({ SystemRoot: ROOT, windir: ROOT }, () => E.windowsInkEngine({ timeoutMs: 5000 }).recognize([{ id: 'j0', strokes: [[1, 1, 2, 2]] }]).then((m: Map<string, any>) => m, () => null));
    assert.equal(got, null, 'a malformed recognizer result was accepted');
  });

});

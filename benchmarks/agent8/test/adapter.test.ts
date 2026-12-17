// Agent 8 (R8.7): adapters, routing, the bounded process runner and the reading source, with SYNTHETIC engines only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { jiixWords, mathLine, textLine } from '../adapter/engines.ts';
import { readingProblems, type ReadingLine } from '../adapter/pageReading.ts';
import { planPage, plausibleCommands, reviewLine, textChange, type RegionIn } from '../adapter/router.ts';
import { createRunner, helperPathProblem, memoryAdmission, type HelperSpec } from '../adapter/processRunner.ts';
import { exchangeV1, parseResponseV1, strokesRequest } from '../adapter/helperV1.ts';
import { createAdapterSource, type EngineBinding, type PageIn } from '../adapter/source.ts';

const ENGINE = join(dirname(fileURLToPath(import.meta.url)), '..', 'adapter', 'syntheticEngine.ts');
const BOX = { x: 100, y: 200, width: 300, height: 60 };
const MARKER = 'synthetic-stderr-marker-7f3a';

function withDir(fn: (dir: string) => Promise<void>): () => Promise<void> {
  return async () => {
    const dir = mkdtempSync(join(tmpdir(), 'a8-adapter-'));
    try { await fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
  };
}
let scenarios = 0;
function engine(dir: string, scenario: object): HelperSpec {
  const file = join(dir, `scenario-${scenarios++}.json`);
  writeFileSync(file, JSON.stringify({ stderrText: MARKER, ...scenario }));
  return { command: process.execPath, args: [ENGINE, file] };
}
const request = (id: string) => strokesRequest(id, 'stroke-native', 'writing', [[[0, 0], [10, 5]]], 5_000)!;
const OK = (content: string, kind = 'text', confidence = 0.5) => ({ content, kind, confidence });

// ---------------------------------------------------------------------------------------------------------------

test('textLine: separators skipped, label first, unread words kept as gaps, one-word swaps as alternatives', () => {
  const { line, refused } = textLine([
    { label: 'Solve', candidates: ['Solve', 'Salve'] }, { label: ' ' }, { label: 'for' }, { label: '\n' },
    { label: 'x', candidates: ['x', '×', 'X'] }, { label: '\uFFFD', candidates: ['a'] },
  ], BOX, { maxCandidates: 3 });
  assert.deepEqual(line.words, [['Solve', 'Salve'], ['for'], ['x', '×', 'X'], []]);
  assert.deepEqual(line.candidates.map((c) => c.content), ['Solve for x', 'Salve for x', 'Solve for ×']);
  assert.ok(line.candidates.every((c) => c.score === undefined), 'no invented scores');
  assert.equal(line.excluded, undefined);
  assert.deepEqual(refused.map((r) => r.reason), ['unread symbol']);
  assert.deepEqual(readingProblems({ frame: { width: 1404, height: 1872 }, lines: [line] }), []);
  const struck = textLine([{ label: 'LOCK' }, { label: 'AI' }], BOX, { struck: true }).line;
  assert.equal(struck.struck, true);
  const nothing = textLine([{ label: '\uFFFD' }], BOX).line;
  assert.deepEqual(nothing.candidates, []);
  assert.deepEqual(nothing.excluded, { unrecognized: 1 });
});

test('jiixWords: the JIIX text subset only; any other shape is refused, never guessed', () => {
  assert.deepEqual(jiixWords({ type: 'Text', label: 'a b', words: [{ label: 'a', candidates: ['a', 'o'], 'bounding-box': {} }, { label: ' ' }, { label: 'b' }], version: '3' }),
    [{ label: 'a', candidates: ['a', 'o'] }, { label: ' ' }, { label: 'b' }]);
  for (const bad of [null, [], { type: 'Math', words: [] }, { type: 'Text' }, { type: 'Text', words: [{ candidates: [] }] }, { type: 'Text', words: [{ label: 'a', candidates: 'a' }] }, { type: 'Text', words: [{ label: 'a', candidates: [1] }] }]) {
    assert.equal(jiixWords(bad), null, JSON.stringify(bad));
  }
});

test('mathLine: scripts written out, unsafe or broken readings refused, duplicates merged, scores only from scored engines', () => {
  const m = mathLine([
    { latex: 'x²+1=5', score: 0.7 }, { latex: 'x^{2}+1=5', score: 0.6 }, { latex: 'x2+1=5', score: 0.2 }, { latex: '\\frac{1}{', score: 0.1 },
    { latex: '\\href{http://example.invalid}{x}' }, { latex: '' }, { latex: 'x\uFFFD' }, { latex: 'y'.repeat(2_001) },
  ], BOX, { scored: true });
  assert.deepEqual(m.line.candidates, [{ content: 'x^{2}+1=5', score: 0.7 }, { content: 'x2+1=5', score: 0.2 }]);
  assert.deepEqual(m.refused.map((r) => r.reason), ['not parseable', 'unsafe command', 'empty', 'unread symbol', 'too long']);
  const unscored = mathLine([{ latex: '2ˣ', score: 0.9 }], BOX, { scored: false });
  assert.deepEqual(unscored.line.candidates, [{ content: '2^{x}' }], 'Windows-style placeholders never become scores');
  const none = mathLine([{ latex: '\\sqrt{' }], BOX, { scored: false });
  assert.deepEqual(none.line, { kind: 'math', bbox: BOX, candidates: [], excluded: { unrecognized: 1 } });
  assert.deepEqual(mathLine([{ latex: 'x', score: 2 }], BOX, { scored: true }).refused.map((r) => r.reason), ['invalid score']);
});

test('readingProblems mirrors the checks of Agent 2 readingToBlocks', () => {
  const line: ReadingLine = { kind: 'text', bbox: BOX, candidates: [{ content: 'a' }] };
  assert.deepEqual(readingProblems({ frame: { width: 1404, height: 1872 }, lines: [line] }), []);
  assert.deepEqual(readingProblems({ frame: { width: 0, height: 1 }, lines: [] }), ['frame']);
  assert.deepEqual(readingProblems({ frame: { width: 1, height: 1 }, lines: [{ ...line, extra: 1 }] }), ['unknown field in line 0']);
  assert.deepEqual(readingProblems({ frame: { width: 1, height: 1 }, lines: [{ ...line, candidates: [{ content: 'a', score: 1.5 }] }] }), ['score of line 0']);
  assert.deepEqual(readingProblems({ frame: { width: 1, height: 1 }, lines: [{ ...line, excluded: { unrecognized: -1 } }] }), ['excluded of line 0']);
  assert.deepEqual(readingProblems({ frame: { width: 1, height: 1 }, lines: [{ ...line, words: [['a'.repeat(201)]] }] }), ['words of line 0']);
});

// ---------------------------------------------------------------------------------------------------------------

test('planPage: maths never goes to a text engine; struck writing is read and marked; strokes in drawing order', () => {
  const regions: RegionIn[] = [
    { kind: 'writing', bbox: BOX, strokes: [5, 2, 9] }, { kind: 'math', bbox: BOX, strokes: [3] }, { kind: 'struck', bbox: BOX, strokes: [7, 6] },
    { kind: 'table', bbox: BOX, strokes: [1] }, { kind: 'graph', bbox: BOX, strokes: [0] }, { kind: 'diagram', bbox: BOX, strokes: [4] },
  ];
  const inkOnly = planPage(regions, { text: ['windows-ink'], math: [] });
  assert.deepEqual(inkOnly.map((p) => [p.route, p.engine, p.kind, p.struck]), [
    ['text', 'windows-ink', 'text', false], ['math', null, 'math', false], ['text', 'windows-ink', 'text', true],
    ['structure', null, 'diagram', false], ['structure', null, 'diagram', false], ['structure', null, 'diagram', false],
  ]);
  assert.deepEqual(inkOnly[0]!.strokes, [2, 5, 9]);
  assert.deepEqual(inkOnly[2]!.strokes, [6, 7]);
  assert.equal(planPage(regions, { text: ['windows-ink'], math: ['windows-ink'] })[1]!.engine, null, 'Windows ink cannot read maths');
  const full = planPage(regions, { text: ['myscript', 'windows-ink'], math: ['myscript', 'math-model'] });
  assert.deepEqual([full[0]!.engine, full[1]!.engine], ['myscript', 'myscript']);
  assert.equal(planPage(regions, { text: ['windows-ink'], math: ['math-model'] })[1]!.engine, 'math-model');
});

test('review: what an alternative changes, ambiguities, plausible commands and maths read as text become questions', () => {
  const plan = planPage([{ kind: 'math', bbox: BOX, strokes: [0] }, { kind: 'writing', bbox: BOX, strokes: [1] }], { text: ['windows-ink'], math: ['math-model'] });
  const math: ReadingLine = { kind: 'math', bbox: BOX, candidates: [{ content: '9.8\\text{ ms}^{-2}' }, { content: '9.8\\text{ m s}^{-2}' }] };
  const r = reviewLine(0, plan[0]!, math, []);
  assert.equal(r.alternatives[0]!.verdict, 'meaning-changed');
  assert.deepEqual(r.ambiguities.map((a) => a.kind), ['unit-ms']);
  assert.ok(r.questions[0]!.startsWith('Unit: '));
  assert.equal(r.questions.length, 2);
  const text: ReadingLine = { kind: 'text', bbox: BOX, candidates: [{ content: 'P = 2 MW' }, { content: 'P = 2 mW' }], words: [['P'], ['='], ['2'], ['MW', 'mW']] };
  const t = reviewLine(1, plan[1]!, text, []);
  assert.deepEqual(t.alternatives[0]!.categories, ['unit']);
  assert.equal(t.mathInText, true);
  assert.deepEqual(textChange('It is not 5', 'It is 5'), ['words', 'digit']);
  assert.deepEqual(textChange('It is not ok', 'It is now ok'), ['negation']);
  const lock: ReadingLine = { kind: 'text', bbox: BOX, candidates: [{ content: 'LOOK Al' }], words: [['LOOK', 'LOCK'], ['Al', 'AI']] };
  assert.deepEqual(plausibleCommands(lock), ['LOCK AI']);
  assert.ok(reviewLine(1, plan[1]!, lock, []).questions.includes('Did you write the command LOCK AI?'));
  assert.deepEqual(plausibleCommands({ kind: 'text', bbox: BOX, candidates: [{ content: 'Answer the question' }], words: [['Answer'], ['the'], ['question']] }), []);
  const unreadMath = reviewLine(0, plan[0]!, { kind: 'math', bbox: BOX, candidates: [], excluded: { unrecognized: 1 } }, [], 'no maths engine installed');
  assert.equal(unreadMath.unread, 'no maths engine installed');
  assert.deepEqual(unreadMath.questions, ['This maths could not be read. Please type it or rewrite it.']);
});

// ---------------------------------------------------------------------------------------------------------------

test('runner: an answered exchange, with only the environment it is given', withDir(async (dir) => {
  const runner = createRunner();
  const ok = await exchangeV1(runner, engine(dir, { mode: 'reverse-order', replies: { a: { candidates: [OK('one')] }, b: { candidates: [OK('two')] } } }), [request('a'), request('b')], 10_000);
  assert.equal(ok.status, 'ok');
  if (ok.status === 'ok') assert.deepEqual([...ok.responses.keys()].sort(), ['a', 'b']);
  const env = await runner.run(engine(dir, { mode: 'env' }), [`${JSON.stringify(request('e'))}\n`], { timeoutMs: 10_000, maxStdoutBytes: 65_536, maxLines: 1 });
  assert.equal(env.status, 'ok');
  const names = (parseResponseV1(env.lines[0]!) as { candidates: { content: string }[] }).candidates[0]!.content.split(',').filter((x) => x !== '');
  assert.ok(names.every((n) => ['SystemRoot', 'WINDIR', 'TEMP', 'TMP'].includes(n)), `inherited: ${names.join(',')}`);
}));

test('runner: deadline, cancellation, floods, partial output, crashes and late answers fail closed without helper text', withDir(async (dir) => {
  const runner = createRunner();
  const line = [`${JSON.stringify(request('a'))}\n`];
  const limits = { timeoutMs: 10_000, maxStdoutBytes: 1_048_576, maxLines: 1 };
  const t = await runner.run(engine(dir, { mode: 'sleep', sleepMs: 20_000, replies: { a: { candidates: [OK('late')] } } }), line, { ...limits, timeoutMs: 500 });
  assert.equal(t.status, 'timeout');
  assert.ok(t.ms < 5_000, `killed promptly (${t.ms} ms)`);
  assert.deepEqual(t.lines, []);
  const ac = new AbortController();
  const pending = runner.run(engine(dir, { mode: 'sleep', sleepMs: 20_000 }), line, limits, ac.signal);
  assert.equal((await runner.run(engine(dir, { mode: 'ok' }), line, limits)).status, 'busy', 'one helper at a time');
  setTimeout(() => ac.abort(), 150);
  assert.equal((await pending).status, 'cancelled');
  assert.equal((await runner.run(engine(dir, { mode: 'ok' }), line, limits, AbortSignal.abort())).status, 'cancelled');
  assert.equal((await runner.run(engine(dir, { mode: 'flood' }), line, limits)).status, 'too-large');
  assert.equal((await runner.run(engine(dir, { mode: 'partial', replies: { a: { candidates: [] } } }), line, limits)).status, 'incomplete');
  const crash = await runner.run(engine(dir, { mode: 'crash', replies: { a: { candidates: [OK('x')] } } }), line, limits);
  assert.deepEqual([crash.status, crash.detail, crash.lines], ['failed', 'exit 3', []]);
  assert.equal((await runner.run(engine(dir, { mode: 'nonzero-after-ok', replies: { a: { candidates: [OK('x')] } } }), line, limits)).status, 'failed', 'no partial use');
  const noisy = await runner.run(engine(dir, { mode: 'stderr', replies: { a: { candidates: [OK('fine')] } } }), line, limits);
  assert.equal(noisy.status, 'ok', 'a full stderr never blocks the helper');
  for (const o of [t, crash, noisy]) assert.ok(!JSON.stringify(o).includes(MARKER), 'stderr never reaches an outcome');
  assert.equal((await runner.run({ command: join(dir, 'missing-helper') }, line, limits)).status, 'spawn-error');
  assert.equal((await runner.run(engine(dir, { mode: 'ok' }), ['no newline'], limits)).status, 'refused');
  assert.equal((await runner.run(engine(dir, { mode: 'ok' }), line, { ...limits, timeoutMs: 0 })).status, 'refused');
  assert.equal(runner.busy, false);
}));

test('runner (Agent 6 S9-H1, H3, H4): fixed helper path, own folder, a stderr flood stopped, a killed helper gone before the outcome', withDir(async (dir) => {
  const runner = createRunner();
  const line = [`${JSON.stringify(request('a'))}\n`];
  const limits = { timeoutMs: 10_000, maxStdoutBytes: 1_048_576, maxLines: 1 };
  // H1: never a program found through PATH or the working folder, never a guessed extension or a shell script.
  for (const command of ['node', 'bin/helper', `${dir}/../helper`, '']) assert.equal((await runner.run({ command }, line, limits)).status, 'refused', command);
  assert.equal(helperPathProblem('C:\\Program Files\\Bridge\\helpers\\ink.exe', 'win32'), null);
  for (const command of ['C:\\b\\ink', 'C:\\b\\ink.cmd', 'C:\\b\\ink.bat', '\\\\server\\share\\ink.exe', '\\\\?\\C:\\b\\ink.exe', 'C:\\b\\..\\ink.exe', 'ink.exe', 'C:\\b\\ink.exe:x.exe']) {
    assert.notEqual(helperPathProblem(command, 'win32'), null, command);
  }
  const cwd = await runner.run(engine(dir, { mode: 'cwd' }), line, limits);
  const where = (parseResponseV1(cwd.lines[0]!) as { candidates: { content: string }[] }).candidates[0]!.content;
  assert.equal(realpathSync(where), realpathSync(dirname(process.execPath)), 'the helper starts in its own folder, not the caller\'s');
  // H3: a stderr flood is stopped by its length within 2 s; its text is never kept.
  const flood = await runner.run(engine(dir, { mode: 'stderr-flood' }), line, limits);
  assert.deepEqual([flood.status, flood.detail], ['too-large', 'helper diagnostics over the limit']);
  assert.ok(flood.ms < 2_000, `stopped in ${flood.ms} ms`);
  // H4: kill and wait. A helper that ignores SIGTERM is gone when the outcome arrives, after a time limit or an abort.
  const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
  const started = async (f: string) => { for (let i = 0; i < 500 && !existsSync(f); i++) await new Promise((r) => setTimeout(r, 10)); return Number(readFileSync(f, 'utf8')); };
  const hang = (pidFile: string) => engine(dir, { mode: 'sleep', sleepMs: 60_000, ignoreTerm: true, pidFile });
  const timedOut = await runner.run(hang(join(dir, 'pid-timeout')), line, { ...limits, timeoutMs: 1_500 });
  assert.equal(timedOut.status, 'timeout');
  assert.equal(alive(await started(join(dir, 'pid-timeout'))), false, 'the timed-out helper was still running when the outcome arrived');
  const ac = new AbortController();
  const pending = runner.run(hang(join(dir, 'pid-abort')), line, limits, ac.signal);
  const pid = await started(join(dir, 'pid-abort'));
  const t0 = performance.now();
  ac.abort();
  assert.equal((await pending).status, 'cancelled');
  assert.ok(performance.now() - t0 < 1_000, 'an abort settles within 1 s');
  assert.equal(alive(pid), false, 'the cancelled helper was still running when the outcome arrived');
  assert.equal(runner.busy, false);
}));

test('runner close() and closed() (Agent 7 RecognizerProcess): released only once the helper has exited, never two at once', withDir(async (dir) => {
  const line = [`${JSON.stringify(request('a'))}\n`];
  const limits = { timeoutMs: 20_000, maxStdoutBytes: 1_048_576, maxLines: 1 };
  const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
  const started = async (f: string) => { for (let i = 0; i < 500 && !existsSync(f); i++) await new Promise((r) => setTimeout(r, 10)); return Number(readFileSync(f, 'utf8')); };
  // Agent 7's release of a governed recognition stage (ports.ts governRecognition), unchanged.
  const release = async (p: { close(): Promise<void>; closed(): boolean }) => { await p.close(); return p.closed(); };
  assert.throws(() => createRunner({ killWaitMs: 0 }), RangeError);
  assert.throws(() => createRunner({ killSignal: 'SIGHUP' as never }), RangeError);

  // Normal shutdown: the helper exits by itself; nothing is left to close.
  const runner = createRunner();
  assert.equal(runner.closed(), true);
  await runner.close();
  const okPid = join(dir, 'pid-ok');
  const ok = await runner.run(engine(dir, { mode: 'ok', pidFile: okPid, replies: { a: { candidates: [OK('fine')] } } }), line, limits);
  assert.equal(ok.status, 'ok');
  assert.deepEqual([runner.closed(), alive(await started(okPid)), await release(runner)], [true, false, true]);

  // Cancellation by close(), called twice at once: one wait, kept only by the exit; no second helper meanwhile.
  const hangPid = join(dir, 'pid-hang');
  const pending = runner.run(engine(dir, { mode: 'sleep', sleepMs: 60_000, ignoreTerm: true, pidFile: hangPid }), line, limits);
  const pid = await started(hangPid);
  assert.equal(runner.closed(), false);
  const seen: boolean[] = [];
  const c1 = runner.close().then(() => { seen.push(alive(pid)); }), c2 = runner.close().then(() => { seen.push(alive(pid)); });
  assert.equal((await runner.run(engine(dir, { mode: 'ok' }), line, limits)).status, 'busy', 'no overlapping helpers');
  const cancelled = await pending;
  assert.deepEqual([cancelled.status, cancelled.detail, alive(pid)], ['cancelled', 'closed', false]);
  await Promise.all([c1, c2]);
  assert.deepEqual(seen, [false, false], 'close() resolved only after the helper had exited');
  assert.equal(runner.closed(), true);
  await runner.close(); // a repeated close after the exit resolves at once

  // Slow termination within the wait: the outcome and the release both wait for the real exit.
  const slow = createRunner({ killSignal: 'SIGTERM', killWaitMs: 5_000 });
  const slowPid = join(dir, 'pid-slow');
  const ac = new AbortController();
  const slowRun = slow.run(engine(dir, { mode: 'sleep', sleepMs: 60_000, termDelayMs: 600, pidFile: slowPid }), line, limits, ac.signal);
  const sp = await started(slowPid);
  const t0 = performance.now();
  ac.abort();
  const so = await slowRun;
  assert.equal(so.status, 'cancelled');
  assert.equal(so.detail, undefined);
  assert.ok(performance.now() - t0 >= 500, 'the outcome waited for the slow exit');
  assert.deepEqual([alive(sp), slow.closed(), await release(slow)], [false, true, true]);

  // Termination past the wait: SIGKILL follows, the outcome says the helper had not exited, and the runner stays
  // busy and close() pending until the exit.
  const stuck = createRunner({ killSignal: 'SIGTERM', killWaitMs: 300 });
  const stuckPid = join(dir, 'pid-stuck');
  const stuckRun = stuck.run(engine(dir, { mode: 'sleep', sleepMs: 60_000, ignoreTerm: true, pidFile: stuckPid }), line, { ...limits, timeoutMs: 1_000 });
  const kp = await started(stuckPid);
  const late = await stuckRun;
  assert.equal(late.status, 'timeout');
  assert.match(late.detail ?? '', /had not exited/);
  assert.equal(stuck.closed(), false, 'not reported as released before the exit');
  assert.equal((await stuck.run(engine(dir, { mode: 'ok' }), line, limits)).status, 'busy');
  const r0 = performance.now();
  assert.equal(await release(stuck), true);
  assert.ok(performance.now() - r0 < 3_000, 'the escalation to SIGKILL ended the helper within Agent 7\'s 10 s release bound');
  assert.equal(alive(kp), false);
}));

test('exchange: wrong ids, extra lines and garbage fail the whole exchange', withDir(async (dir) => {
  const runner = createRunner();
  const replies = { a: { candidates: [OK('one')] }, b: { candidates: [OK('two')] } };
  for (const [mode, status] of [['wrong-id', 'invalid'], ['extra-line', 'too-large'], ['garbage', 'invalid']] as const) {
    assert.equal((await exchangeV1(runner, engine(dir, { mode, replies }), [request('a'), request('b')], 10_000)).status, status, mode);
  }
  assert.equal((await exchangeV1(runner, engine(dir, { mode: 'ok', replies }), [request('a'), request('a')], 10_000)).status, 'refused');
  assert.equal(parseResponseV1('{"v":1,"id":"a","status":"ok","candidates":[{"content":"x","kind":"text","confidence":0.5,"extra":1}]}'), null);
  assert.equal(parseResponseV1('{"v":1,"id":"a","status":"error","error":{"code":"made-up","retryable":false}}'), null);
  assert.equal(strokesRequest('bad id!', 'stroke-native', 'writing', [], 1_000), null);
}));

test('admission: the owner floor, the bridge reserve and the engine need must fit in available memory', async () => {
  assert.equal(memoryAdmission(500, { availableMb: () => 850 })(), null);
  assert.equal(memoryAdmission(500, { availableMb: () => 849 })(), 'available 849 MB < 300 + 50 + 500 MB');
  assert.equal(memoryAdmission(0)(), 'no declared memory need');
  const runner = createRunner({ admit: memoryAdmission(500, { availableMb: () => 400 }) });
  const r = await runner.run({ command: process.execPath }, [], { timeoutMs: 1_000, maxStdoutBytes: 1, maxLines: 1 });
  assert.deepEqual([r.status, r.detail], ['refused', 'available 400 MB < 300 + 50 + 500 MB']);
});

// ---------------------------------------------------------------------------------------------------------------

const square = (x: number, y: number) => ({ points: [{ x, y }, { x: x + 10, y }, { x: x + 10, y: y + 10 }] });
const PAGE: PageIn = { width: 1404, height: 1872, strokes: [square(110, 210), square(500, 400), square(130, 215), square(600, 900), square(50, 1500)] };
const REGIONS: RegionIn[] = [
  { kind: 'writing', bbox: BOX, strokes: [2, 0] }, { kind: 'math', bbox: { x: 480, y: 380, width: 200, height: 80 }, strokes: [1] },
  { kind: 'struck', bbox: { x: 590, y: 890, width: 100, height: 40 }, strokes: [3] }, { kind: 'diagram', bbox: { x: 40, y: 1490, width: 300, height: 300 }, strokes: [4] },
];
const binding = (id: EngineBinding['id'], spec: HelperSpec, scored: boolean): EngineBinding => ({ id, spec, model: id === 'math-model' ? 'texteller' : 'stroke-native', scored, timeoutMs: 10_000 });

test('source: a page read by Windows ink and a maths model, one after the other, into a valid PageReading', withDir(async (dir) => {
  const ink = engine(dir, { mode: 'ok', replies: { r0: { candidates: [OK('Solve for x')] }, r2: { candidates: [OK('LOOK AI'), OK('LOCK AI')] } } });
  const math = engine(dir, { mode: 'ok', replies: { r1: { candidates: [OK('x²+1=5', 'math', 0.62), OK('x2+1=5', 'math', 0.31), OK('x', 'text', 0.9)] } } });
  const source = createAdapterSource({ name: 'agent8-synthetic', classify: () => REGIONS, engines: [binding('windows-ink', ink, false), binding('math-model', math, true)], runner: createRunner() });
  assert.deepEqual(source.info.capabilities, { text: true, math: true, diagrams: false });
  const { reading, review } = await source.readWithReview(PAGE, AbortSignal.timeout(30_000));
  assert.deepEqual(readingProblems(reading), []);
  assert.deepEqual(reading.lines.map((l) => [l.kind, l.candidates.map((c) => c.content), l.struck === true]), [
    ['text', ['Solve for x'], false], ['math', ['x^{2}+1=5', 'x2+1=5'], false], ['text', ['LOOK AI', 'LOCK AI'], true], ['diagram', [], false],
  ]);
  assert.equal(reading.lines[0]!.candidates[0]!.score, undefined, 'the ink placeholder 0.5 is not passed as a score');
  assert.equal(reading.lines[1]!.candidates[0]!.score, 0.62);
  assert.deepEqual(review[1]!.alternatives.map((a) => [a.verdict, a.categories[0]]), [['meaning-changed', 'exponent']]);
  assert.deepEqual(review[1]!.refused.map((r) => r.reason), ['a text reading for a math region']);
  assert.ok(review[1]!.questions[0]!.startsWith('Exponent: '));
  assert.deepEqual(review[2]!.plausibleCommands, ['LOCK AI']);
}));

test('source: drawing order and region-local points reach the engine; failures and missing engines are unread, never guessed', withDir(async (dir) => {
  const echo = createAdapterSource({ name: 'echo', classify: () => REGIONS.slice(0, 1), engines: [binding('windows-ink', engine(dir, { mode: 'echo-strokes' }), false)], runner: createRunner() });
  const firsts = JSON.parse((await echo.read(PAGE, AbortSignal.timeout(30_000))).lines[0]!.candidates[0]!.content);
  assert.deepEqual(firsts, [[10, 10], [30, 15]], 'stroke 0 before stroke 2, minus the region origin');
  const crash = createAdapterSource({ name: 'crash', classify: () => REGIONS, engines: [binding('windows-ink', engine(dir, { mode: 'crash', replies: {} }), false)], runner: createRunner() });
  const r = await crash.readWithReview(PAGE, AbortSignal.timeout(30_000));
  assert.deepEqual(readingProblems(r.reading), []);
  assert.deepEqual(r.reading.lines.map((l) => l.candidates.length), [0, 0, 0, 0]);
  assert.deepEqual(r.review.map((x) => x.unread ?? null), ['helper failed', 'no maths engine installed', 'helper failed', null]);
  assert.ok(!JSON.stringify(r).includes(MARKER));
  const aborted = createAdapterSource({ name: 'a', classify: () => REGIONS, engines: [], runner: createRunner() });
  await assert.rejects(aborted.read(PAGE, AbortSignal.abort()), { name: 'AbortError' });
}));

test('source: one MyScript helper run reads text and maths; a maths reading for a writing region is refused', withDir(async (dir) => {
  const spec = engine(dir, { mode: 'ok', replies: { r0: { candidates: [OK('\\frac{1}{2}', 'math', 0.5)] }, r1: { candidates: [OK('\\sqrt{x+1}', 'math', 0.5)] }, r2: { candidates: [OK('UNLOCK AI')] } } });
  const source = createAdapterSource({ name: 'myscript-synthetic', classify: () => REGIONS, engines: [binding('myscript', spec, false)], runner: createRunner() });
  const { reading, review } = await source.readWithReview(PAGE, AbortSignal.timeout(30_000));
  assert.deepEqual(reading.lines.map((l) => l.candidates.map((c) => c.content)), [[], ['\\sqrt{x+1}'], ['UNLOCK AI'], []]);
  assert.equal(review[0]!.unread, 'no usable text reading');
  assert.deepEqual(review[0]!.refused.map((r) => r.reason), ['a math reading for a text region']);
}));

test('cross-check inputs stay valid: every adapter output shape and the stand-in runner', async () => {
  const { adapterReading, standInRunner, syntheticPage } = await import('../pipeline/crossCheckAdapter.ts');
  assert.deepEqual(readingProblems(adapterReading()), []);
  const page = syntheticPage();
  assert.ok((page.strokes ?? []).length > 20);
  const source = createAdapterSource({ name: 'stand-in', classify: () => REGIONS.slice(0, 1), engines: [binding('windows-ink', { command: 'unused' }, false)], runner: standInRunner('Solve for x') });
  assert.deepEqual((await source.read(PAGE, AbortSignal.timeout(5_000))).lines[0]!.candidates, [{ content: 'Solve for x' }]);
});

// Agent 6 S9: independent review of Agent 8's P-2 remediation (155cff1): acceptance files (the owner's real study
// questions, transcriptions, outputs and the run log) only in the private recognition folder, never in a synced one.
//
// Synthetic files only, in a temporary folder that stands in for the private folder through Agent 8's test variable
// (AGENT8_TEST_PRIVATE_ROOT, which Windows ignores). Not run on Windows: there the folder is the owner's real one, and the
// Windows-only behaviour (junctions, 8.3 names, OneDrive placeholders) is covered by the owner procedure in
// docs/agent6/S9-WINDOWS-PROCEDURES.md. Agent 8's own tests already cover the lexical rules, a file link out, a folder
// link into a synced folder, a missing file, a folder, the size cap and a missing private folder; these add the rest.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadOptional, repoPath } from './support.ts';

const PF = 'benchmarks/agent8/lib/privateFiles.ts';
const ACC = 'benchmarks/agent8/lib/acceptance.ts';
const CLI = 'benchmarks/agent8/acceptance.ts';
const P: any = process.platform === 'win32' ? null : await loadOptional(PF);
const A: any = process.platform === 'win32' ? null : await loadOptional(ACC);
const ABSENT = { skip: 'Agent 8 private-file check absent here (or Windows)' };
const ready = () => (P === null || A === null ? ABSENT : {});

/** <base>/recognition/run is private; <base>/elsewhere is outside; <base>/OneDrive is synced. */
function layout() {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'a6-p2-')));
  const root = path.join(base, 'recognition'), run = path.join(root, 'run'), outside = path.join(base, 'elsewhere'), synced = path.join(base, 'OneDrive');
  for (const d of [run, outside, synced]) fs.mkdirSync(d, { recursive: true });
  return { base, root, run, outside, synced, done: () => fs.rmSync(base, { recursive: true, force: true }) };
}
type Layout = ReturnType<typeof layout>;
function withRoot<T>(root: string, fn: () => T): T {
  const k = P.TEST_ROOT_VARIABLE as string; const saved = process.env[k];
  process.env[k] = root;
  try { return fn(); } finally { if (saved === undefined) delete process.env[k]; else process.env[k] = saved; }
}

/** Runs the acceptance CLI with the temporary folder standing in for the private one. */
function cli(L: Layout, ...args: string[]) {
  return spawnSync(process.execPath, [repoPath(CLI), ...args], { encoding: 'utf8', env: { ...process.env, [P.TEST_ROOT_VARIABLE]: L.root }, timeout: 60000 });
}

/** Seals one synthetic held-out item and scores it with --log, as the owner would. */
function heldOutScore(L: Layout, logPath: string) {
  const item = { id: 'i0', split: 'heldout', session: 's2', sessionOrder: 2, page: 'p2', style: 'normal', tags: ['general'], encoding: 'text', reference: 'synthetic line',
    transcriptions: [{ pass: 'pass-1', text: 'synthetic line', blind: true }, { pass: 'pass-2', text: 'synthetic line', blind: true }] };
  const items = path.join(L.run, 'items.json'), out = path.join(L.run, 'out.json');
  fs.writeFileSync(items, JSON.stringify({ schema: A.ACCEPTANCE_SCHEMA, synthetic: true, items: [item] }));
  fs.writeFileSync(out, JSON.stringify({ schema: A.OUTPUTS_SCHEMA, configHash: 'a'.repeat(64), outputs: [{ id: 'i0', text: 'synthetic line', activated: A.expectedActivation(item) }] }));
  const sealed = cli(L, 'seal', items);
  assert.equal(sealed.status, 0, sealed.stdout);
  return cli(L, 'score', items, out, '--split', 'heldout', '--seal', JSON.parse(sealed.stdout).seal, '--log', logPath);
}
const noPath = (L: Layout, r: { stdout: string; stderr: string }, what: string) =>
  assert.ok(!`${r.stdout}${r.stderr}`.includes(L.base), `${what} printed the path (it can name the user)`);

describe('S9 Agent 8 P-2 remediation: private acceptance files (synthetic)', () => {
  test('control: a held-out score writes its run log inside the private folder (the tests below are not vacuous)', ready(), () => {
    const L = layout();
    try {
      const r = heldOutScore(L, path.join(L.run, 'runs.json'));
      assert.equal(r.status, 0, r.stdout);
      assert.equal(JSON.parse(fs.readFileSync(path.join(L.run, 'runs.json'), 'utf8')).length, 1);
    } finally { L.done(); }
  });

  test('redirected private folder: a link to an unsynced folder is followed, a link into a synced folder is refused', ready(), () => {
    const L = layout();
    try {
      for (const [target, ok] of [[path.join(L.base, 'private-real'), true], [path.join(L.synced, 'rec'), false]] as const) {
        fs.mkdirSync(path.join(target, 'run'), { recursive: true });
        fs.writeFileSync(path.join(target, 'run', 'items.json'), '{}');
        const link = path.join(L.base, ok ? 'redirected' : 'redirected-synced');
        fs.symlinkSync(target, link);
        const problem = withRoot(link, () => P.checkPrivateFile(path.join(link, 'run', 'items.json'), false));
        if (ok) assert.equal(problem, null, 'a private folder moved to an unsynced place should still work');
        else assert.match(String(problem), /sync client.*once links are resolved/, 'a private folder redirected into a synced folder was accepted');
      }
    } finally { L.done(); }
  });

  test('no refusal repeats a path: outside, synced, file and folder links, a link loop, a folder, a FIFO, the size cap, no private folder, and the CLI', ready(), () => {
    const L = layout();
    try {
      const f = (dir: string, name: string, body = '{}') => { const p = path.join(dir, name); fs.writeFileSync(p, body); return p; };
      const outsideFile = f(L.outside, 'items.json'), syncedFile = f(L.synced, 'items.json');
      fs.symlinkSync(outsideFile, path.join(L.run, 'link.json'));
      fs.symlinkSync(L.synced, path.join(L.run, 'cloud'));
      fs.symlinkSync(path.join(L.run, 'loop-b'), path.join(L.run, 'loop-a'));
      fs.symlinkSync(path.join(L.run, 'loop-a'), path.join(L.run, 'loop-b'));
      const big = f(L.run, 'big.json'); fs.truncateSync(big, 16 * 1024 * 1024 + 1);
      const fifo = path.join(L.run, 'fifo.json');
      const hasFifo = spawnSync('mkfifo', [fifo]).status === 0;
      const cases: [string, boolean][] = [
        [outsideFile, false], [syncedFile, false], [path.join(L.run, 'link.json'), false], [path.join(L.run, 'cloud', 'items.json'), false],
        [path.join(L.run, 'cloud', 'runs.json'), true], [path.join(L.run, 'loop-a'), false], [path.join(L.run, 'loop-a', 'runs.json'), true],
        [path.join(L.run, 'nofolder', 'runs.json'), true], [L.run, false], [big, false], [path.join(L.run, 'missing.json'), false],
        ...(hasFifo ? [[fifo, false] as [string, boolean]] : []),
      ];
      const problems = withRoot(L.root, () => cases.map(([p, w]) => P.checkPrivateFile(p, w)));
      problems.push(withRoot(path.join(L.base, 'absent'), () => P.checkPrivateFile(path.join(L.base, 'absent', 'items.json'), false)));
      problems.forEach((p: unknown, i: number) => {
        assert.equal(typeof p, 'string', `case ${i} was accepted`);
        assert.ok(!(p as string).includes(L.base) && !/[\\/]/.test(p as string), `case ${i} repeats a path: ${p}`);
      });
      for (const target of [outsideFile, syncedFile, path.join(L.run, 'link.json'), path.join(L.run, 'cloud', 'items.json')]) {
        const r = cli(L, 'seal', target);
        assert.equal(r.status, 1);
        assert.match(r.stdout, /^refused: the items file /m);
        noPath(L, r, 'a CLI refusal');
      }
    } finally { L.done(); }
  });

  test('owner procedure (s9WinAcceptance.ts), run here: no FAIL, no path printed, its folders removed; it stops before creating anything if the private folder is a link or synced', ready(), () => {
    const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'a6-p2-')));
    const run = (root: string) => spawnSync(process.execPath, [repoPath('tests/security/agent6/s9WinAcceptance.ts')], { encoding: 'utf8', env: { ...process.env, [P.TEST_ROOT_VARIABLE]: root }, timeout: 300000 });
    try {
      const root = path.join(base, 'Local', 'reMarkableAIBridge', 'recognition');
      fs.mkdirSync(root, { recursive: true });
      const r = run(root);
      assert.equal(r.status, 0, r.stdout);
      assert.doesNotMatch(r.stdout, /^FAIL/m);
      assert.match(r.stdout, /^PASS C1 /m);
      assert.ok(!`${r.stdout}${r.stderr}`.includes(base), 'the procedure printed a path');
      assert.deepEqual([fs.readdirSync(root), fs.readdirSync(path.join(base, 'Local'))], [[], ['reMarkableAIBridge']], 'the test folders were not removed');
      const synced = path.join(base, 'OneDrive', 'Local', 'reMarkableAIBridge', 'recognition');
      const linked = path.join(base, 'Linked', 'reMarkableAIBridge', 'recognition');
      fs.mkdirSync(synced, { recursive: true });
      fs.mkdirSync(path.dirname(linked), { recursive: true });
      fs.symlinkSync(root, linked);
      for (const s of [synced, linked]) {
        const x = run(s);
        assert.equal(x.status, 2, x.stdout);
        assert.match(x.stdout, /^STOP: /m);
      }
      assert.deepEqual([fs.readdirSync(synced), fs.readdirSync(root), fs.readdirSync(path.join(base, 'OneDrive', 'Local'))], [[], [], ['reMarkableAIBridge']], 'a stopped procedure created something');
    } finally { fs.rmSync(base, { recursive: true, force: true }); }
  });

  test('S9-P2a: the run log is never written through a dangling link in the private folder into a synced folder (independently verified fixed at Agent 8 ca49888; failed at 9dd9ba4)', ready(), () => {
    const L = layout();
    try {
      const link = path.join(L.run, 'runs.json'), escaped = path.join(L.synced, 'runs.json');
      fs.symlinkSync(escaped, link);
      const r = heldOutScore(L, link);
      assert.equal(fs.existsSync(escaped), false, 'the held-out run log was written through the link into the synced folder (a dangling link passes the check)');
      noPath(L, r, 'the score');
    } finally { L.done(); }
  });

  test('S9-P2b: a run log that also has a name in a synced folder (a hard link) never changes the synced copy (independently verified fixed at Agent 8 ca49888; failed at 9dd9ba4)', ready(), () => {
    const L = layout();
    try {
      const shared = path.join(L.synced, 'runs.json'), log = path.join(L.run, 'runs.json');
      fs.writeFileSync(shared, '[]');
      fs.linkSync(shared, log);
      const r = heldOutScore(L, log);
      assert.equal(fs.readFileSync(shared, 'utf8'), '[]', 'writing the run log changed the copy in the synced folder (a second name passes the check)');
      noPath(L, r, 'the score');
    } finally { L.done(); }
  });

  test('S9-P2c: a run log that cannot be written gives a fixed refusal, never an error that prints the path (independently verified fixed at Agent 8 ca49888; failed at 9dd9ba4)', ready(), () => {
    const L = layout();
    try {
      // 300 characters: refused by the check at ca49888 (at 9dd9ba4 it passed the check and the write failed with the path).
      // 245 characters: passes the check; the write fails (its temporary name is too long), so the write path is covered.
      for (const n of [300, 245]) {
        const r = heldOutScore(L, path.join(L.run, `${'n'.repeat(n)}.json`));
        assert.notEqual(r.status, 0, `${n}-character name: the score succeeded`);
        noPath(L, r, `the failed write (${n}-character name)`);
        assert.match(r.stdout, /^refused: /m, `${n}-character name: no fixed refusal`);
      }
    } finally { L.done(); }
  });

  // Agent 8's fix has two layers. The check refuses links and second names. The writer creates a new file and renames it
  // over the name, so neither a link nor another name of the old file is written through. The end-to-end tests above
  // pass with either layer alone (mutations at ca49888); these pin each layer, so losing one is caught.
  test('S9-P2a/b check layer: a dangling link and a file with a second name are refused by the check itself (independently verified fixed at Agent 8 ca49888; failed at 9dd9ba4)', ready(), () => {
    const L = layout();
    try {
      const dangling = path.join(L.run, 'dangling.json');
      fs.symlinkSync(path.join(L.synced, 'runs.json'), dangling);
      const shared = path.join(L.synced, 'shared.json'), hard = path.join(L.run, 'hard.json');
      fs.writeFileSync(shared, '[]');
      fs.linkSync(shared, hard);
      const problems = withRoot(L.root, () => [P.checkPrivateFile(dangling, true), P.checkPrivateFile(hard, true), P.checkPrivateFile(hard, false)]);
      problems.forEach((p: unknown, i: number) => {
        assert.equal(typeof p, 'string', ['a dangling link, for writing', 'a second name, for writing', 'a second name, for reading'][i] + ' was accepted');
        assert.ok(!(p as string).includes(L.base), `case ${i} repeats a path`);
      });
    } finally { L.done(); }
  });

  test('S9-P2c writer layer: a failed private write returns a fixed refusal (no path), leaves no temporary file, and a good write lands (independently verified fixed at Agent 8 ca49888)', ready(), () => {
    assert.equal(typeof P.writePrivateFile, 'function', 'no private writer: files are written directly');
    const L = layout();
    try {
      const long = path.join(L.run, `${'w'.repeat(245)}.json`); // passes the check; its temporary name is too long to create
      const problem = withRoot(L.root, () => P.writePrivateFile(long, '[1]'));
      assert.equal(typeof problem, 'string', 'the write was reported as done');
      assert.ok(!String(problem).includes(L.base) && !/[\\/]/.test(String(problem)), `the refusal repeats a path: ${problem}`);
      assert.deepEqual(fs.readdirSync(L.run).filter((n) => n.endsWith('.tmp')), [], 'a temporary file was left behind');
      const good = path.join(L.run, 'runs.json');
      assert.equal(withRoot(L.root, () => P.writePrivateFile(good, '[2]')), null);
      assert.equal(fs.readFileSync(good, 'utf8'), '[2]');
    } finally { L.done(); }
  });
});

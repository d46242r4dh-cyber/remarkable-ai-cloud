// Agent 8 R8.6 (Agent 6 S8 P-2): acceptance files only in the private recognition folder. Synthetic paths only.
// R8.7 (Agent 6 S9-P2a, P2b, P2c): never written through a link or into a second name; a failed write names no path.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { TEST_ROOT_VARIABLE, checkPrivateFile, privatePathProblem, writePrivateFile } from '../lib/privateFiles.ts';

const ROOT = 'C:\\Users\\synthetic\\AppData\\Local\\reMarkableAIBridge\\recognition';

test('lexical rule (Windows): only inside the private recognition folder, never synced, never odd paths', () => {
  assert.equal(privatePathProblem(`${ROOT}\\run-1\\items.json`, ROOT), null);
  assert.equal(privatePathProblem('c:\\users\\SYNTHETIC\\appdata\\local\\REMARKABLEAIBRIDGE\\Recognition\\r\\o.json', ROOT), null, 'case-insensitive');
  assert.match(privatePathProblem('C:\\Users\\synthetic\\Documents\\items.json', ROOT)!, /outside the private recognition folder/);
  assert.match(privatePathProblem('C:\\Users\\synthetic\\Downloads\\items.json', ROOT)!, /outside/);
  assert.match(privatePathProblem(`${ROOT}-copy\\items.json`, ROOT)!, /outside/, 'a sibling with the same prefix');
  assert.match(privatePathProblem(ROOT, ROOT)!, /outside/, 'the folder itself is not a file in it');
  assert.match(privatePathProblem(`${ROOT}\\OneDrive\\items.json`, ROOT)!, /sync client/);
  const syncedRoot = 'C:\\Users\\synthetic\\OneDrive - Org\\reMarkableAIBridge\\recognition';
  assert.match(privatePathProblem(`${syncedRoot}\\items.json`, syncedRoot)!, /sync client/, 'a relocated, synced folder');
  assert.match(privatePathProblem('items.json', ROOT)!, /drive path/);
  assert.match(privatePathProblem('\\\\server\\share\\items.json', ROOT)!, /drive path/);
  assert.match(privatePathProblem('\\\\?\\C:\\x\\items.json', ROOT)!, /drive path/);
  assert.match(privatePathProblem(`${ROOT}\\items.json:hidden`, ROOT)!, /drive path/, 'alternate data stream');
  assert.match(privatePathProblem(`${ROOT}\\..\\data\\items.json`, ROOT)!, /normalized/);
  assert.match(privatePathProblem(`${ROOT}/run/items.json`, ROOT)!, /normalized/);
  assert.match(privatePathProblem('', ROOT)!, /not a valid path/);
});

test('lexical rule (POSIX flavour, used only by the cloud tests)', () => {
  const p = path.posix;
  assert.equal(privatePathProblem('/t/root/run/items.json', '/t/root', p), null);
  assert.match(privatePathProblem('/t/other/items.json', '/t/root', p)!, /outside/);
  assert.match(privatePathProblem('/t/root/Dropbox/items.json', '/t/root', p)!, /sync client/);
  assert.match(privatePathProblem('/t/root/../x.json', '/t/root', p)!, /normalized/);
});

test('file check: resolves links, needs a plain file, and refuses without a private folder', () => {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'a8-priv-')));
  const saved = process.env[TEST_ROOT_VARIABLE];
  try {
    const root = path.join(base, 'recognition'), outside = path.join(base, 'elsewhere'), synced = path.join(base, 'OneDrive');
    for (const d of [root, outside, synced, path.join(root, 'run')]) fs.mkdirSync(d);
    fs.writeFileSync(path.join(root, 'run', 'items.json'), '{}');
    fs.writeFileSync(path.join(outside, 'items.json'), '{}');
    fs.writeFileSync(path.join(synced, 'items.json'), '{}');
    fs.symlinkSync(path.join(outside, 'items.json'), path.join(root, 'run', 'link.json'));
    fs.symlinkSync(synced, path.join(root, 'run', 'cloud'));
    process.env[TEST_ROOT_VARIABLE] = root;
    assert.equal(checkPrivateFile(path.join(root, 'run', 'items.json'), false), null);
    assert.match(checkPrivateFile(path.join(outside, 'items.json'), false)!, /outside/);
    assert.ok(!checkPrivateFile(path.join(outside, 'items.json'), false)!.includes(base), 'the path is never repeated');
    assert.match(checkPrivateFile(path.join(root, 'run', 'link.json'), false)!, /outside the private recognition folder once links are resolved/);
    assert.match(checkPrivateFile(path.join(root, 'run', 'cloud', 'items.json'), false)!, /once links are resolved/);
    assert.match(checkPrivateFile(path.join(root, 'run', 'cloud', 'runs.json'), true)!, /once links are resolved/, 'a log written through a link');
    assert.match(checkPrivateFile(path.join(root, 'run', 'missing.json'), false)!, /does not exist/);
    assert.equal(checkPrivateFile(path.join(root, 'run', 'runs.json'), true), null, 'a new log in an existing private folder');
    assert.match(checkPrivateFile(path.join(root, 'nofolder', 'runs.json'), true)!, /cannot be resolved/);
    assert.match(checkPrivateFile(path.join(root, 'run'), false)!, /not a plain file/);
    fs.truncateSync(path.join(root, 'run', 'items.json'), 16 * 1024 * 1024 + 1);
    assert.match(checkPrivateFile(path.join(root, 'run', 'items.json'), false)!, /larger than 16 MiB/);
    process.env[TEST_ROOT_VARIABLE] = path.join(base, 'absent');
    assert.match(checkPrivateFile(path.join(base, 'absent', 'items.json'), false)!, /folder does not exist/);
    delete process.env[TEST_ROOT_VARIABLE];
    assert.match(checkPrivateFile(path.join(root, 'run', 'runs.json'), true)!, /owner's Windows PC/);
  } finally {
    if (saved === undefined) delete process.env[TEST_ROOT_VARIABLE]; else process.env[TEST_ROOT_VARIABLE] = saved;
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('S9-P2a/b/c: a write never follows a link, a second name is refused, a write replaces the name, a failure names no path', () => {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'a8-s9-')));
  const saved = process.env[TEST_ROOT_VARIABLE];
  try {
    const root = path.join(base, 'recognition'), run = path.join(root, 'run'), synced = path.join(base, 'OneDrive');
    for (const d of [run, synced]) fs.mkdirSync(d, { recursive: true });
    process.env[TEST_ROOT_VARIABLE] = root;
    // P2a: a dangling link inside the private folder, pointing into a synced folder.
    const dangling = path.join(run, 'runs.json');
    fs.symlinkSync(path.join(synced, 'runs.json'), dangling);
    assert.match(checkPrivateFile(dangling, true)!, /is a link, and a file is never written through a link/);
    assert.match(writePrivateFile(dangling, '[1]')!, /is a link/);
    assert.equal(fs.existsSync(path.join(synced, 'runs.json')), false, 'nothing was written through the link');
    // A link to a file that is itself inside the folder is still not a write target.
    fs.writeFileSync(path.join(run, 'target.json'), '[]');
    fs.symlinkSync(path.join(run, 'target.json'), path.join(run, 'alias.json'));
    assert.match(checkPrivateFile(path.join(run, 'alias.json'), true)!, /is a link/);
    // P2b: a second name of a file in a synced folder, for reading and for writing.
    fs.writeFileSync(path.join(synced, 'log.json'), '[]');
    const hard = path.join(run, 'log.json');
    fs.linkSync(path.join(synced, 'log.json'), hard);
    assert.match(checkPrivateFile(hard, false)!, /has a second name \(a hard link\)/);
    assert.match(writePrivateFile(hard, '[1]')!, /second name/);
    assert.equal(fs.readFileSync(path.join(synced, 'log.json'), 'utf8'), '[]', 'the synced name is unchanged');
    // A write creates the file, then replaces the name with a new file (rename): never an in-place write.
    const plain = path.join(run, 'plain.json');
    assert.equal(writePrivateFile(plain, '[1]'), null);
    const first = fs.statSync(plain).ino;
    assert.equal(writePrivateFile(plain, '[1,2]'), null);
    assert.equal(fs.readFileSync(plain, 'utf8'), '[1,2]');
    assert.notEqual(fs.statSync(plain).ino, first, 'the name now points at a new file');
    assert.equal(fs.statSync(plain).nlink, 1);
    // P2c: the check passes but the write fails (the temporary name is too long): a fixed answer, no path, nothing left.
    const long = path.join(run, `${'r'.repeat(245)}.json`);
    assert.equal(checkPrivateFile(long, true), null);
    const problem = writePrivateFile(long, '[]');
    assert.equal(problem, 'could not be written');
    assert.deepEqual(fs.readdirSync(run).filter((n) => n.endsWith('.tmp') || n.startsWith('rrrr')), [], 'no temporary or partial file is left');
    for (const p of [checkPrivateFile(dangling, true), checkPrivateFile(hard, false), problem]) {
      assert.ok(!p!.includes(base) && !p!.includes('/') && !p!.includes('\\'), 'no path in any answer');
    }
  } finally {
    if (saved === undefined) delete process.env[TEST_ROOT_VARIABLE]; else process.env[TEST_ROOT_VARIABLE] = saved;
    fs.rmSync(base, { recursive: true, force: true });
  }
});

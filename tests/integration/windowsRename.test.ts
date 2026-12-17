// Stage 1C-5: Windows/NTFS behaviour that the publication design relies on,
// re-verified on every test run (temporary directories only). Not a general
// claim about other file systems, network drives or other operating systems.

import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { allTempRootsRemoved, makeTempRoot, removeTempRoot } from '../helpers/tempDir.ts';

after(() => assert.ok(allTempRootsRemoved(), 'a temporary directory was left behind'));

const WINDOWS = { skip: process.platform !== 'win32' ? 'Windows-only behaviour' : false };

function codeOf(fn: () => void): string {
  try {
    fn();
    return 'OK';
  } catch (err) {
    return String((err as { code?: unknown }).code);
  }
}

function inTemp(fn: (dir: (name: string) => string) => void): void {
  const root = makeTempRoot();
  try {
    fn((name) => path.join(root, name));
  } finally {
    removeTempRoot(root);
  }
}

function dirWithFile(p: string): void {
  fs.mkdirSync(p);
  fs.writeFileSync(path.join(p, 'f'), 'x');
}

describe('directory rename semantics on this system (publication relies on these)', () => {
  test('a directory renamed onto a missing name succeeds', WINDOWS, () => {
    inTemp((d) => {
      dirWithFile(d('a'));
      assert.equal(codeOf(() => fs.renameSync(d('a'), d('b'))), 'OK');
      assert.equal(fs.readFileSync(path.join(d('b'), 'f'), 'utf8'), 'x');
    });
  });

  test('a directory renamed onto an existing EMPTY directory fails (EPERM); both stay unchanged', WINDOWS, () => {
    inTemp((d) => {
      dirWithFile(d('a'));
      fs.mkdirSync(d('b'));
      assert.equal(codeOf(() => fs.renameSync(d('a'), d('b'))), 'EPERM');
      assert.deepEqual(fs.readdirSync(d('a')), ['f']);
      assert.deepEqual(fs.readdirSync(d('b')), []);
    });
  });

  test('a directory renamed onto an existing NON-EMPTY directory fails (EPERM); the existing one is untouched', WINDOWS, () => {
    inTemp((d) => {
      dirWithFile(d('a'));
      fs.mkdirSync(d('b'));
      fs.writeFileSync(path.join(d('b'), 'keep'), 'old');
      assert.equal(codeOf(() => fs.renameSync(d('a'), d('b'))), 'EPERM');
      assert.equal(fs.readFileSync(path.join(d('b'), 'keep'), 'utf8'), 'old');
    });
  });

  test('HAZARD: a directory renamed onto an existing FILE replaces that file', WINDOWS, () => {
    inTemp((d) => {
      dirWithFile(d('a'));
      fs.writeFileSync(d('b'), 'old file');
      assert.equal(codeOf(() => fs.renameSync(d('a'), d('b'))), 'OK');
      assert.equal(fs.statSync(d('b')).isDirectory(), true, 'the file was replaced by the directory');
    });
  });

  test('HAZARD: a file renamed onto an existing file replaces it', WINDOWS, () => {
    inTemp((d) => {
      fs.writeFileSync(d('a'), 'new');
      fs.writeFileSync(d('b'), 'old');
      assert.equal(codeOf(() => fs.renameSync(d('a'), d('b'))), 'OK');
      assert.equal(fs.readFileSync(d('b'), 'utf8'), 'new');
    });
  });

  test('a directory renamed onto a junction fails (EPERM) and the junction target is untouched', WINDOWS, () => {
    inTemp((d) => {
      dirWithFile(d('a'));
      fs.mkdirSync(d('target'));
      fs.symlinkSync(d('target'), d('b'), 'junction');
      assert.equal(codeOf(() => fs.renameSync(d('a'), d('b'))), 'EPERM');
      assert.deepEqual(fs.readdirSync(d('target')), []);
      assert.equal(fs.lstatSync(d('b')).isSymbolicLink(), true, 'junctions are reported as links by lstat');
      assert.notEqual(fs.realpathSync.native(d('b')).toLowerCase(), d('b').toLowerCase(), 'realpath reveals the redirection');
    });
  });

  test('a directory containing an open file cannot be renamed (EPERM): handles must be closed first', WINDOWS, () => {
    inTemp((d) => {
      dirWithFile(d('a'));
      const fd = fs.openSync(path.join(d('a'), 'f'), 'r');
      try {
        assert.equal(codeOf(() => fs.renameSync(d('a'), d('b'))), 'EPERM');
      } finally {
        fs.closeSync(fd);
      }
      assert.equal(codeOf(() => fs.renameSync(d('a'), d('b'))), 'OK');
    });
  });

  test('the promise API behaves the same (EPERM onto an existing directory)', WINDOWS, async () => {
    const root = makeTempRoot();
    try {
      const d = (n: string) => path.join(root, n);
      dirWithFile(d('a'));
      fs.mkdirSync(d('b'));
      await assert.rejects(fs.promises.rename(d('a'), d('b')), (err: unknown) => (err as { code?: unknown }).code === 'EPERM');
    } finally {
      removeTempRoot(root);
    }
  });
});

describe('exclusive creation and flushing on this system', () => {
  test('mkdir, open wx and link refuse existing names (EEXIST)', WINDOWS, () => {
    inTemp((d) => {
      fs.mkdirSync(d('dir'));
      fs.writeFileSync(d('file'), 'x');
      assert.equal(codeOf(() => fs.mkdirSync(d('dir'))), 'EEXIST');
      assert.equal(codeOf(() => fs.closeSync(fs.openSync(d('file'), 'wx'))), 'EEXIST');
      assert.equal(codeOf(() => fs.linkSync(d('file'), d('file'))), 'EEXIST');
      assert.equal(fs.readFileSync(d('file'), 'utf8'), 'x');
    });
  });

  test('a directory cannot be flushed through Node on Windows (fsync on a directory handle fails)', WINDOWS, () => {
    inTemp((d) => {
      fs.mkdirSync(d('dir'));
      const fd = fs.openSync(d('dir'), 'r');
      try {
        assert.equal(codeOf(() => fs.fsyncSync(fd)), 'EPERM');
      } finally {
        fs.closeSync(fd);
      }
    });
  });

  test('hard links are visible through the link count', WINDOWS, () => {
    inTemp((d) => {
      fs.writeFileSync(d('a'), 'x');
      assert.equal(fs.lstatSync(d('a')).nlink, 1);
      fs.linkSync(d('a'), d('b'));
      assert.equal(fs.lstatSync(d('a')).nlink, 2);
    });
  });

  test('the read-only attribute does not prevent deletion through Node (accident protection only)', WINDOWS, () => {
    inTemp((d) => {
      fs.writeFileSync(d('a'), 'x');
      fs.chmodSync(d('a'), 0o444);
      assert.equal((fs.statSync(d('a')).mode & 0o222) === 0, true, 'read-only applied');
      assert.equal(codeOf(() => fs.unlinkSync(d('a'))), 'OK');
    });
  });
});

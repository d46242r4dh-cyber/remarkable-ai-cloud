// Stage 1C-6 (Part H, Part I): read-only verification of the production
// storage location, the fixed storage query (Node.js stand-ins only), and the
// allowlist file loader. Every directory used here is a fresh temporary
// directory; the project's own data/ and config/ directories are never created.
// The real PowerShell storage query is never run by the suite.

import { after, afterEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import {
  ALLOWLIST_MAX_BYTES,
  openSnapshotStore,
  productionDataRoot,
  productionLocalAppData,
  productionProjectRoot,
  readExportAllowlistFile,
  verifyTestStorageRoot,
} from '../../src/storage/snapshotStore.ts';
import type { StorageLocationQuery } from '../../src/storage/snapshotStore.ts';
import { hasKnownSyncComponent } from '../../src/storage/storagePaths.ts';
import {
  STORAGE_QUERY_SCRIPT,
  STORAGE_TARGET_VARIABLE,
  parseStorageReport,
  queryWindowsStorage,
  storageQueryArguments,
  storageQuerySpawnOptions,
} from '../../src/device/windowsRouteQuery.ts';
import type { StorageLocationReport } from '../../src/device/windowsRouteQuery.ts';
import { ALLOWLIST_FILE_SCHEMA, allowlistedFolderPath, parseExportAllowlistFile } from '../../src/device/exportAuthorization.ts';
import { parseDocumentId } from '../../src/device/identifiers.ts';
import { BridgeError } from '../../src/errors.ts';
import { sid } from '../fixtures/syntheticTree.ts';
import { SENTINEL_ERROR_TEXT } from '../fixtures/synthetic.ts';
import { realAppFolderState } from '../helpers/realDataState.ts';
import { allTempRootsRemoved, listFiles, makeTempRoot, removeTempRoot } from '../helpers/tempDir.ts';

after(() => assert.ok(allTempRootsRemoved(), 'a temporary directory was left behind'));

const GOOD: StorageLocationReport = Object.freeze({
  driveType: 'Fixed', ready: true, fileSystem: 'NTFS', components: 4, reparsePoints: 0,
  ownerIsCurrentUser: true, rules: 4, broadWriteRules: 0, otherWriteRules: 0, belowLocalAppData: 0,
});

function fakeQuery(report: Partial<StorageLocationReport> = {}, seen: string[] = []): StorageLocationQuery {
  return async (target) => {
    seen.push(target);
    return Object.freeze({ ...GOOD, ...report });
  };
}

async function withProject<T>(fn: (project: string, temp: string) => Promise<T>, name = 'project'): Promise<T> {
  const temp = makeTempRoot();
  try {
    const project = path.join(temp, name);
    fs.mkdirSync(project);
    return await fn(project, temp);
  } finally {
    removeTempRoot(temp);
  }
}

describe('production storage root derivation (option S)', () => {
  test('the data root is <LocalAppData>\\reMarkableAIBridge\\data of the signed-in account, outside the project, and is not created by tests', () => {
    const lad = productionLocalAppData();
    assert.equal(lad, path.win32.join(os.userInfo().homedir, 'AppData', 'Local'));
    assert.equal(productionDataRoot(), path.win32.join(lad, 'reMarkableAIBridge', 'data'));
    const project = productionProjectRoot();
    assert.ok(fs.existsSync(path.join(project, 'package.json')), 'derived project root is the project');
    assert.ok(!productionDataRoot().toLowerCase().startsWith(project.toLowerCase() + '\\'), 'data root must be outside the code folder');
    assert.equal(fs.existsSync(path.join(project, 'data')), false, 'no data/ in the project');
    assert.equal(fs.existsSync(path.join(project, 'config')), false, 'config/ must not exist');
  });

  test('the derivation ignores the current directory and the environment', () => {
    const before = productionDataRoot();
    const cwd = process.cwd();
    const saved = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, LOCALAPPDATA: process.env.LOCALAPPDATA, APPDATA: process.env.APPDATA, BRIDGE_DATA: process.env.BRIDGE_DATA };
    try {
      process.chdir(path.join(cwd, 'tests'));
      for (const k of Object.keys(saved)) process.env[k] = 'C:\\Elsewhere';
      assert.equal(productionDataRoot(), before);
      assert.ok(!before.startsWith('C:\\Elsewhere'));
    } finally {
      process.chdir(cwd);
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });

  test('test roots may not overlap the production application folder, even with TEMP redirected', async () => {
    const realBefore = realAppFolderState();
    const appDir = path.win32.dirname(productionDataRoot());
    await assert.rejects(verifyTestStorageRoot(appDir, { query: fakeQuery() }), /inside the temporary directory|must not overlap/);
    // Redirect the temporary directory to LocalAppData so only the overlap guard can refuse.
    const saved = { TEMP: process.env.TEMP, TMP: process.env.TMP };
    try {
      process.env.TEMP = productionLocalAppData();
      process.env.TMP = productionLocalAppData();
      for (const target of [appDir, productionDataRoot()]) {
        await assert.rejects(verifyTestStorageRoot(target, { query: fakeQuery() }), /must not overlap/);
        await assert.rejects(openSnapshotStore({ testRoot: target }), /must not overlap/);
      }
    } finally {
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
    assert.deepEqual(realAppFolderState(), realBefore, 'nothing created or changed');
  });
});

describe('storage-location verification (read-only; temporary project roots)', () => {
  test('a plain local directory with a clean report is accepted; nothing is created', async () => {
    await withProject(async (project, temp) => {
      const seen: string[] = [];
      const before = listFiles(temp);
      const result = await verifyTestStorageRoot(project, { query: fakeQuery({}, seen) });
      assert.deepEqual(result, { verdict: 'ok', reasons: [], dataRoot: 'missing', location: GOOD });
      assert.deepEqual(seen, [project], 'the project root is queried while data\\ is missing');
      assert.deepEqual(listFiles(temp), before, 'nothing created');
    });
  });

  test('an existing data root is checked and queried itself', async () => {
    await withProject(async (project) => {
      fs.mkdirSync(path.join(project, 'reMarkableAIBridge', 'data'), { recursive: true });
      const seen: string[] = [];
      const result = await verifyTestStorageRoot(project, { query: fakeQuery({ belowLocalAppData: 2 }, seen) });
      assert.deepEqual(result.reasons, []);
      assert.equal(result.verdict, 'ok');
      assert.equal(result.dataRoot, 'present');
      assert.deepEqual(seen, [path.join(project, 'reMarkableAIBridge', 'data')]);
    });
  });

  test('with only the application folder present, that folder is queried', async () => {
    await withProject(async (project) => {
      fs.mkdirSync(path.join(project, 'reMarkableAIBridge'));
      const seen: string[] = [];
      const result = await verifyTestStorageRoot(project, { query: fakeQuery({ belowLocalAppData: 1 }, seen) });
      assert.equal(result.verdict, 'ok');
      assert.equal(result.dataRoot, 'missing');
      assert.deepEqual(seen, [path.join(project, 'reMarkableAIBridge')]);
    });
  });

  for (const [name, below] of [['outside the known folder', -1], ['above the expected depth', 1], ['the known folder is an ancestor of the base', 3]] as const) {
    test(`refuses when the Windows LocalAppData known folder does not match the derivation: ${name}`, async () => {
      await withProject(async (project) => {
        const result = await verifyTestStorageRoot(project, { query: fakeQuery({ belowLocalAppData: below }) });
        assert.equal(result.verdict, 'refused');
        assert.deepEqual(result.reasons, ['local-app-data-mismatch']);
      });
    });
  }

  const facts: [string, Partial<StorageLocationReport>, string][] = [
    ['a removable drive', { driveType: 'Removable' }, 'not-fixed-drive'],
    ['a network drive', { driveType: 'Network' }, 'not-fixed-drive'],
    ['a drive that is not ready', { ready: false }, 'drive-not-ready'],
    ['FAT32 or exFAT', { fileSystem: 'exFAT' }, 'not-ntfs'],
    ['a reparse point anywhere in the path', { reparsePoints: 1 }, 'reparse-point-in-path'],
    ['another owner', { ownerIsCurrentUser: false }, 'owner-not-current-user'],
    ['write access for a broad group', { broadWriteRules: 1 }, 'writable-by-broad-groups'],
    ['write access for another account', { otherWriteRules: 2 }, 'writable-by-other-accounts'],
  ];
  for (const [name, report, reason] of facts) {
    test(`refuses ${name} (${reason})`, async () => {
      await withProject(async (project) => {
        const result = await verifyTestStorageRoot(project, { query: fakeQuery(report) });
        assert.equal(result.verdict, 'refused');
        assert.deepEqual(result.reasons, [reason]);
      });
    });
  }

  test('several problems are all reported, sorted, as fixed tokens without paths', async () => {
    await withProject(async (project) => {
      const result = await verifyTestStorageRoot(project, { query: fakeQuery({ fileSystem: 'FAT32', broadWriteRules: 1, ownerIsCurrentUser: false }) });
      assert.deepEqual(result.reasons, ['not-ntfs', 'owner-not-current-user', 'writable-by-broad-groups']);
      assert.ok(!JSON.stringify(result).includes(project.slice(3)), 'a path leaked');
    });
  });

  test('a failed or malformed query refuses with location-unverified (fail closed)', async () => {
    await withProject(async (project) => {
      const failing: StorageLocationQuery = async () => { throw new Error(SENTINEL_ERROR_TEXT); };
      const result = await verifyTestStorageRoot(project, { query: failing });
      assert.deepEqual(result.reasons, ['location-unverified']);
      assert.equal(result.location, null);
      assert.ok(!JSON.stringify(result).includes(SENTINEL_ERROR_TEXT));
    });
  });

  test('cancellation during the query is not hidden as a verdict', async () => {
    await withProject(async (project) => {
      const controller = new AbortController();
      const cancelling: StorageLocationQuery = async () => {
        controller.abort();
        throw new BridgeError('CANCELLED', 'Command cancelled');
      };
      await assert.rejects(verifyTestStorageRoot(project, { query: cancelling, signal: controller.signal }), (err: unknown) => err instanceof BridgeError && err.code === 'CANCELLED');
      await assert.rejects(verifyTestStorageRoot(project, { query: fakeQuery(), signal: controller.signal }), (err: unknown) => err instanceof BridgeError && err.code === 'CANCELLED');
    });
  });

  test('a junction in the project path is refused (link-in-path) without following it', async () => {
    await withProject(async (_project, temp) => {
      const real = path.join(temp, 'real');
      fs.mkdirSync(real);
      const linked = path.join(temp, 'linked');
      fs.symlinkSync(real, linked, 'junction');
      const result = await verifyTestStorageRoot(path.join(linked), { query: fakeQuery() });
      assert.equal(result.verdict, 'refused');
      assert.ok(result.reasons.includes('link-in-path'), result.reasons.join());
    });
  });

  test('a junction as the data root is refused', async () => {
    await withProject(async (project, temp) => {
      const elsewhere = path.join(temp, 'elsewhere');
      fs.mkdirSync(elsewhere);
      fs.mkdirSync(path.join(project, 'reMarkableAIBridge'));
      fs.symlinkSync(elsewhere, path.join(project, 'reMarkableAIBridge', 'data'), 'junction');
      const result = await verifyTestStorageRoot(project, { query: fakeQuery() });
      assert.equal(result.dataRoot, 'present');
      assert.ok(result.reasons.includes('link-in-path'), result.reasons.join());
    });
  });

  test('a file where the data directory should be is refused', async () => {
    await withProject(async (project) => {
      fs.mkdirSync(path.join(project, 'reMarkableAIBridge'));
      fs.writeFileSync(path.join(project, 'reMarkableAIBridge', 'data'), 'x');
      const result = await verifyTestStorageRoot(project, { query: fakeQuery() });
      assert.ok(result.reasons.includes('unexpected-entry'));
    });
  });

  test('a missing base folder is refused before any query', async () => {
    await withProject(async (project) => {
      let queried = 0;
      const result = await verifyTestStorageRoot(path.join(project, 'absent'), { query: async () => { queried++; return GOOD; } });
      assert.deepEqual(result.reasons, ['base-folder-missing']);
      assert.equal(queried, 0);
    });
  });

  for (const name of ['OneDrive', 'OneDrive - Synthetic Co', 'Dropbox', 'Google Drive', 'iCloudDrive', 'Nextcloud']) {
    test(`a known sync-folder name in the path is refused: ${name}`, async () => {
      await withProject(async (_project, temp) => {
        const project = path.join(temp, name, 'project');
        fs.mkdirSync(project, { recursive: true });
        const result = await verifyTestStorageRoot(project, { query: fakeQuery() });
        assert.ok(result.reasons.includes('known-sync-folder-name'), result.reasons.join());
      });
    });
  }

  test('a configured OneDrive folder containing the project is refused', async () => {
    await withProject(async (project, temp) => {
      const saved = process.env.OneDrive;
      try {
        process.env.OneDrive = temp;
        const result = await verifyTestStorageRoot(project, { query: fakeQuery() });
        assert.ok(result.reasons.includes('onedrive-folder'));
      } finally {
        if (saved === undefined) delete process.env.OneDrive;
        else process.env.OneDrive = saved;
      }
    });
  });

  test('sync-name detection is component-based, not substring-based', () => {
    assert.equal(hasKnownSyncComponent('C:\\Users\\a\\Dropbox\\p'), true);
    assert.equal(hasKnownSyncComponent('C:\\Users\\a\\NotDropboxReally\\p'), false);
    assert.equal(hasKnownSyncComponent('C:\\Users\\a\\Synced Notes\\p'), false);
    assert.equal(hasKnownSyncComponent('C:\\Users\\a\\onedrive - work\\p'), true);
  });

  test('test storage roots exist only inside the system temporary directory and the test runner', async () => {
    await assert.rejects(verifyTestStorageRoot('C:\\Windows', { query: fakeQuery() }), /inside the temporary directory/);
    const saved = process.env.NODE_TEST_CONTEXT;
    try {
      delete process.env.NODE_TEST_CONTEXT;
      await assert.rejects(verifyTestStorageRoot('C:\\x', { query: fakeQuery() }), /only available to the test runner/);
    } finally {
      process.env.NODE_TEST_CONTEXT = saved;
    }
  });
});

describe('fixed storage query (Node.js stand-ins only)', () => {
  const started: ChildProcess[] = [];
  afterEach(async () => {
    const running = started.splice(0).filter((c) => c.exitCode === null && c.signalCode === null);
    for (const c of running) c.kill();
    await Promise.all(running.map((c) => new Promise((r) => c.once('exit', r))));
  });
  const standIn = (code: string) => () => {
    const child = spawn(process.execPath, ['-e', code], { shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    started.push(child);
    return child;
  };
  const JSON_OK = JSON.stringify({ v: 2, ...GOOD });

  test('the script is read-only: no write, ACL change, network or dynamic code', () => {
    assert.doesNotMatch(STORAGE_QUERY_SCRIPT, /SetAccessControl|Set-Acl|Set-|New-|Remove-|Invoke-|Start-|Add-|Out-File|WriteAll|Create\(|Delete\(|MoveTo|iex\b|\$args|Read-Host|Net\.|WebClient|DownloadString/i);
    assert.match(STORAGE_QUERY_SCRIPT, /GetAccessControl/);
    assert.match(STORAGE_QUERY_SCRIPT, /\[Environment\]::GetFolderPath\('LocalApplicationData'\)/, 'LocalAppData comes from the known-folder API');
    assert.doesNotMatch(STORAGE_QUERY_SCRIPT, /\bLOCALAPPDATA\b|\bUSERPROFILE\b|\$env:/, 'never from environment variables');
    assert.doesNotMatch(STORAGE_QUERY_SCRIPT.slice(STORAGE_QUERY_SCRIPT.indexOf('[pscustomobject]')), /\$lad|\$full|\$target/, 'no path in the output');
    assert.match(STORAGE_QUERY_SCRIPT, /\[Environment\]::GetEnvironmentVariable\('RMB_STORAGE_TARGET'\)/);
    assert.equal(STORAGE_TARGET_VARIABLE, 'RMB_STORAGE_TARGET');
    const args = storageQueryArguments();
    assert.deepEqual(args.slice(0, 4), ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand']);
    assert.equal(Buffer.from(args[4]!, 'base64').toString('utf16le'), STORAGE_QUERY_SCRIPT);
    assert.ok(Object.isFrozen(args));
  });

  test('the target travels only in its own variable; invalid targets are refused before any process', () => {
    const options = storageQuerySpawnOptions('C:\\Synthetic\\project', { SystemRoot: 'C:\\Windows', PATH: 'C:\\evil', PSModulePath: 'C:\\evil' });
    assert.equal(options.shell, false);
    assert.equal(options.env[STORAGE_TARGET_VARIABLE], 'C:\\Synthetic\\project');
    assert.equal(options.env.PSModulePath, 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\Modules');
    assert.ok(!Object.values(options.env).includes('C:\\evil'));
    for (const bad of ['', 'relative\\p', '\\\\server\\share\\p', 'C:\\a\\..\\b', 'C:\\a"b', 'C:\\a|b', 'C:\\a\nb', `C:\\${'x'.repeat(198)}`, 'C:/a/b', '\\\\?\\C:\\a']) {
      assert.throws(() => storageQuerySpawnOptions(bad, { SystemRoot: 'C:\\Windows' }), (err: unknown) =>
        err instanceof BridgeError && err.code === 'STORAGE_REFUSED' && err.details.check === 'invalid-target', JSON.stringify(bad));
    }
  });

  test('a valid stand-in report is parsed; the query honours the injected process only', async () => {
    const report = await queryWindowsStorage('C:\\Synthetic\\project', { spawnProcess: standIn(`process.stdout.write(${JSON.stringify(JSON_OK)})`) });
    assert.deepEqual(report, GOOD);
  });

  test('non-zero exit, malformed output, oversized output and timeout all refuse without raw output', async () => {
    const cases: [string, Parameters<typeof queryWindowsStorage>[1]][] = [
      ['exit', { spawnProcess: standIn(`process.stderr.write(${JSON.stringify(SENTINEL_ERROR_TEXT)}); process.exit(4)`) }],
      ['malformed', { spawnProcess: standIn(`process.stdout.write(${JSON.stringify(SENTINEL_ERROR_TEXT)})`) }],
      ['oversized', { spawnProcess: standIn(`process.stdout.write('x'.repeat(4096))`), maxOutputBytes: 1024 }],
      ['timeout', { spawnProcess: standIn('setInterval(() => {}, 1000)'), timeoutMs: 300 }],
    ];
    for (const [name, options] of cases) {
      await assert.rejects(queryWindowsStorage('C:\\Synthetic\\project', options), (err: unknown) => {
        assert.ok(err instanceof BridgeError, name);
        assert.equal(err.code, 'STORAGE_REFUSED', name);
        assert.ok(!`${err.message}${JSON.stringify(err.details)}`.includes(SENTINEL_ERROR_TEXT), `${name}: raw output leaked`);
        return true;
      });
    }
  });

  test('cancellation kills the stand-in and reports CANCELLED', async () => {
    const controller = new AbortController();
    const spawned: ChildProcess[] = [];
    const pending = queryWindowsStorage('C:\\Synthetic\\project', {
      spawnProcess: () => { const c = standIn('setInterval(() => {}, 1000)')(); spawned.push(c); return c; },
      signal: controller.signal,
    });
    setTimeout(() => controller.abort(), 100);
    await assert.rejects(pending, (err: unknown) => err instanceof BridgeError && err.code === 'CANCELLED');
    assert.ok(spawned[0]!.exitCode !== null || spawned[0]!.signalCode !== null, 'the process has exited');
  });

  test('report parsing is strict', () => {
    assert.deepEqual(parseStorageReport(`\uFEFF${JSON_OK}\r\n`), GOOD);
    assert.equal(parseStorageReport(JSON.stringify({ v: 2, ...GOOD, belowLocalAppData: -1 })).belowLocalAppData, -1);
    assert.equal(parseStorageReport(JSON.stringify({ v: 2, ...GOOD, belowLocalAppData: 3 })).belowLocalAppData, 3);
    const bad: unknown[] = [
      '', 'null', '[]', '{"v":2}', JSON.stringify({ ...GOOD }),
      JSON.stringify({ v: 2, ...GOOD, components: 0 }),
      JSON.stringify({ v: 2, ...GOOD, reparsePoints: 5, components: 4 }),
      JSON.stringify({ v: 2, ...GOOD, broadWriteRules: -1 }),
      JSON.stringify({ v: 2, ...GOOD, rules: 1.5 }),
      JSON.stringify({ v: 2, ...GOOD, ready: 'true' }),
      JSON.stringify({ v: 2, ...GOOD, fileSystem: 'NTFS <script>' }),
      JSON.stringify({ v: 2, ...GOOD, driveType: 'x'.repeat(33) }),
      JSON.stringify({ v: 2, ...GOOD, otherWriteRules: 5000 }),
      JSON.stringify({ v: 1, ...GOOD }),
      JSON.stringify({ v: 2, ...GOOD, belowLocalAppData: -2 }),
      JSON.stringify({ v: 2, ...GOOD, belowLocalAppData: 4 }),
      JSON.stringify({ v: 2, ...GOOD, belowLocalAppData: 0.5 }),
      JSON.stringify({ v: 2, ...GOOD, belowLocalAppData: '0' }),
      JSON.stringify({ v: 2, ...GOOD, belowLocalAppData: undefined }),
    ];
    for (const output of bad) {
      assert.throws(() => parseStorageReport(output as string), (err: unknown) => err instanceof BridgeError && err.code === 'STORAGE_REFUSED', String(output));
    }
  });
});

describe('export allowlist file (fixed location, strict schema)', () => {
  async function withStoreRoot<T>(fn: (root: string, store: Awaited<ReturnType<typeof openSnapshotStore>>) => Promise<T>): Promise<T> {
    const root = makeTempRoot();
    try {
      return await fn(root, await openSnapshotStore({ testRoot: root }));
    } finally {
      removeTempRoot(root);
    }
  }
  const write = (root: string, content: string | Buffer) => {
    fs.mkdirSync(path.join(root, 'config'), { recursive: true });
    fs.writeFileSync(path.join(root, 'config', 'export-allowlist.json'), content);
  };
  const VALID = { schema: 1, entries: [{ docId: sid(1000), folderPath: [sid(1), sid(2)] }, { docId: sid(1001), folderPath: [] }] };
  const configInvalid = (reason: RegExp) => (err: unknown) => {
    assert.ok(err instanceof BridgeError, String(err));
    assert.equal(err.code, 'CONFIG_INVALID');
    assert.match(err.message, reason);
    return true;
  };

  test('a valid file is read and parsed into an allowlist; nothing else is created', async () => {
    await withStoreRoot(async (root, store) => {
      write(root, JSON.stringify(VALID));
      const before = listFiles(root);
      const allowlist = parseExportAllowlistFile(await readExportAllowlistFile(store));
      assert.equal(allowlistedFolderPath(allowlist, parseDocumentId(sid(1000)))?.length, 2);
      assert.equal(allowlistedFolderPath(allowlist, parseDocumentId(sid(1002))), null);
      assert.deepEqual(listFiles(root), before);
      assert.equal(ALLOWLIST_FILE_SCHEMA, 1);
    });
  });

  test('a missing file is refused and NOT created (no auto-creation, no fallback)', async () => {
    await withStoreRoot(async (root, store) => {
      await assert.rejects(readExportAllowlistFile(store), configInvalid(/allowlist file not found/));
      assert.deepEqual(listFiles(root), []);
    });
  });

  test('empty, oversized, BOM-prefixed, non-UTF-8 and non-JSON files are refused', async () => {
    const cases: [string | Buffer, RegExp][] = [
      ['', /empty/],
      [' '.repeat(ALLOWLIST_MAX_BYTES + 1), /too large/],
      [Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(JSON.stringify(VALID))]), /byte order mark/],
      [Buffer.from([0x7b, 0xff, 0xfe, 0x7d]), /not valid UTF-8/],
      ['{"schema":1,', /not valid JSON/],
    ];
    for (const [content, reason] of cases) {
      await withStoreRoot(async (root, store) => {
        write(root, content);
        await assert.rejects(readExportAllowlistFile(store), configInvalid(reason));
      });
    }
  });

  test('a junctioned config directory and a hard-linked file are refused', async () => {
    await withStoreRoot(async (root, store) => {
      const outside = makeTempRoot();
      try {
        fs.writeFileSync(path.join(outside, 'export-allowlist.json'), JSON.stringify(VALID));
        fs.symlinkSync(outside, path.join(root, 'config'), 'junction');
        await assert.rejects(readExportAllowlistFile(store), (err: unknown) => err instanceof BridgeError && (err.code === 'STORAGE_REFUSED' || err.code === 'CONFIG_INVALID'));
      } finally {
        fs.rmSync(path.join(root, 'config'), { force: true, recursive: false });
        removeTempRoot(outside);
      }
    });
    await withStoreRoot(async (root, store) => {
      write(root, JSON.stringify(VALID));
      fs.linkSync(path.join(root, 'config', 'export-allowlist.json'), path.join(root, 'second-link.json'));
      await assert.rejects(readExportAllowlistFile(store), configInvalid(/more than one link/));
    });
  });

  test('a directory in place of the file is refused', async () => {
    await withStoreRoot(async (root, store) => {
      fs.mkdirSync(path.join(root, 'config', 'export-allowlist.json'), { recursive: true });
      await assert.rejects(readExportAllowlistFile(store), (err: unknown) => err instanceof BridgeError && (err.code === 'STORAGE_REFUSED' || err.code === 'CONFIG_INVALID'));
    });
  });

  test('the schema is strict: exact fields, exact identifiers, no duplicates, at most 100 entries', () => {
    const entry = (n: number, folderPath: string[] = []) => ({ docId: sid(n), folderPath });
    const bad: [unknown, RegExp][] = [
      [null, /.+/], [[], /.+/], ['x', /.+/],
      [{ entries: [entry(1)] }, /.+/],
      [{ schema: 2, entries: [entry(1)] }, /.+/],
      [{ schema: '1', entries: [entry(1)] }, /.+/],
      [{ schema: 1, entries: [entry(1)], url: 'http://10.11.99.1/' }, /.+/],
      [{ schema: 1, entries: [entry(1)], storageRoot: 'C:\\elsewhere' }, /.+/],
      [{ schema: 1, entries: [{ ...entry(1), name: 'Synthetic' }] }, /.+/],
      [{ schema: 1, entries: [{ docId: sid(1) }] }, /.+/],
      [{ schema: 1, entries: [{ docId: sid(0xabcdef).toUpperCase(), folderPath: [] }] }, /.+/],
      [{ schema: 1, entries: [{ docId: `{${sid(1)}}`, folderPath: [] }] }, /.+/],
      [{ schema: 1, entries: [{ docId: sid(1), folderPath: ['Synthetic Folder'] }] }, /.+/],
      [{ schema: 1, entries: [{ docId: sid(1), folderPath: 'C:\\x' }] }, /.+/],
      [{ schema: 1, entries: [{ docId: sid(1), folderPath: [sid(1)] }] }, /.+/],
      [{ schema: 1, entries: [{ docId: sid(1), folderPath: Array.from({ length: 8 }, (_, i) => sid(i + 10)) }] }, /.+/],
      [{ schema: 1, entries: [entry(1), entry(1)] }, /.+/],
      [{ schema: 1, entries: Array.from({ length: 101 }, (_, i) => entry(i + 1)) }, /.+/],
      [{ schema: 1, entries: [] }, /.+/],
      [JSON.parse('{"schema":1,"entries":[],"__proto__":{"x":1}}'), /.+/],
    ];
    for (const [data, reason] of bad) {
      assert.throws(() => parseExportAllowlistFile(data), configInvalid(reason), JSON.stringify(data)?.slice(0, 80));
    }
    assert.doesNotThrow(() => parseExportAllowlistFile({ schema: 1, entries: Array.from({ length: 100 }, (_, i) => entry(i + 1)) }));
  });

  test('refusals never echo identifiers or file content', () => {
    try {
      parseExportAllowlistFile({ schema: 1, entries: [{ docId: SENTINEL_ERROR_TEXT, folderPath: [] }] });
      assert.fail('accepted');
    } catch (err) {
      assert.ok(err instanceof BridgeError);
      assert.ok(!`${err.message}${JSON.stringify(err.details)}`.includes(SENTINEL_ERROR_TEXT));
    }
  });
});

describe('the configuration directory in the storage inventory (1C-6 integration fix)', () => {
  async function anomaliesWith(setup: (root: string) => void): Promise<number> {
    const { inspectStorage } = await import('../../src/storage/snapshotStore.ts');
    const root = makeTempRoot();
    try {
      setup(root);
      return (await inspectStorage(await openSnapshotStore({ testRoot: root }))).anomalies;
    } catch (err) {
      if (err instanceof BridgeError && err.code === 'STORAGE_REFUSED') return -1; // refused outright
      throw err;
    } finally {
      removeTempRoot(root);
    }
  }
  const cfg = (root: string) => { fs.mkdirSync(path.join(root, 'config')); return path.join(root, 'config'); };

  test('config\\ holding only the allowlist file is expected (no anomaly)', async () => {
    assert.equal(await anomaliesWith((r) => fs.writeFileSync(path.join(cfg(r), 'export-allowlist.json'), '{}')), 0);
    assert.equal(await anomaliesWith((r) => { cfg(r); }), 0);
  });

  test('anything else in config\\ is an anomaly; a linked config\\ is refused', async () => {
    assert.equal(await anomaliesWith((r) => fs.writeFileSync(path.join(cfg(r), 'other.json'), '{}')), 1);
    assert.equal(await anomaliesWith((r) => fs.mkdirSync(path.join(cfg(r), 'export-allowlist.json'))), 1);
    assert.equal(await anomaliesWith((r) => fs.writeFileSync(path.join(r, 'config'), 'x')), -1);
    const outside = makeTempRoot();
    try {
      assert.equal(await anomaliesWith((r) => fs.symlinkSync(outside, path.join(r, 'config'), 'junction')), -1);
    } finally {
      removeTempRoot(outside);
    }
  });
});

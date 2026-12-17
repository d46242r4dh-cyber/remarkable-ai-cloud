// Code-location self-check (Agent 1). Synthetic reports and stand-in processes only:
// the real Windows query is never run by the suite.
import { describe, test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import {
  CODE_LOCATION_QUERY_SCRIPT, codeLocationQueryArguments, parseCodeLocationReport, queryWindowsCodeLocation, STORAGE_QUERY_SCRIPT,
} from '../../src/device/windowsRouteQuery.ts';
import type { CodeLocationReport } from '../../src/device/windowsRouteQuery.ts';
import { assertCodeLocationProtected, evaluateCodeLocation, verifyCodeLocation } from '../../src/safety/codeLocation.ts';
import { BridgeError } from '../../src/errors.ts';

const GOOD: CodeLocationReport = Object.freeze({
  driveType: 'Fixed', ready: true, fileSystem: 'NTFS', components: 5, reparsePoints: 0, ownerIsCurrentUser: true,
  targetWriteRules: 0, ancestorReplaceRules: 0, ancestorUntrustedOwners: 0, treeItems: 250, treeReparsePoints: 0,
  treeWritableItems: 0, treeTruncated: false,
});
const ROOT = 'C:\\Users\\synthetic\\source\\bridge';
const SENTINEL = 'SENTINEL-RAW-OUTPUT-7f3a';

const started: ChildProcess[] = [];
const standIn = (code: string) => () => {
  const child = spawn(process.execPath, ['-e', code], { shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  started.push(child);
  return child;
};
after(() => { for (const c of started) if (c.exitCode === null) c.kill(); });

describe('code-location query script', () => {
  test('reuses the trusted-host preamble and passes the target only through the environment', () => {
    const preamble = STORAGE_QUERY_SCRIPT.slice(0, STORAGE_QUERY_SCRIPT.indexOf('$dir = '));
    assert.ok(CODE_LOCATION_QUERY_SCRIPT.startsWith(preamble));
    assert.match(CODE_LOCATION_QUERY_SCRIPT, /\$PSModuleAutoloadingPreference = 'None'/);
    assert.match(CODE_LOCATION_QUERY_SCRIPT, /GetEnvironmentVariable\('RMB_STORAGE_TARGET'\)/);
    assert.ok(!CODE_LOCATION_QUERY_SCRIPT.includes('C:\\Users'));
  });

  test('is read-only: no API or cmdlet that changes files, permissions or settings', () => {
    assert.doesNotMatch(CODE_LOCATION_QUERY_SCRIPT,
      /SetAccessControl|Set-Acl|SetOwner|Set-Item|New-Item|Remove-|Move-|Copy-|Rename-|\.Delete\(|\.MoveTo\(|\.Create\(|WriteAll|Out-File|Invoke-|Start-Process|icacls|takeown|Add-Type|iex\b/i);
  });

  test('ignores inherit-only rules and counts only untrusted principals', () => {
    assert.match(CODE_LOCATION_QUERY_SCRIPT, /PropagationFlags -band 2\) -ne 0\) \{ continue \}/);
    assert.match(CODE_LOCATION_QUERY_SCRIPT, /\$trusted = @\(\$me, 'S-1-5-18', 'S-1-5-32-544', 'S-1-3-0'\)/);
  });

  test('fixed arguments carry the script as Base64 only', () => {
    const args = codeLocationQueryArguments();
    assert.deepEqual(args.slice(0, 4), ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand']);
    assert.equal(Buffer.from(args[4]!, 'base64').toString('utf16le'), CODE_LOCATION_QUERY_SCRIPT);
    assert.ok(Object.isFrozen(args));
  });
});

describe('code-location report parsing', () => {
  const json = (r: object) => JSON.stringify({ v: 1, ...r });

  test('accepts a complete report and freezes it', () => {
    const r = parseCodeLocationReport(json(GOOD));
    assert.deepEqual(r, GOOD);
    assert.ok(Object.isFrozen(r));
  });

  test('refuses malformed, extra, missing, inconsistent or oversized values without echoing them', () => {
    const bad = [
      SENTINEL, json({ ...GOOD, extra: 1 }), JSON.stringify({ v: 2, ...GOOD }),
      json({ ...GOOD, treeWritableItems: 251 }), json({ ...GOOD, reparsePoints: 6 }), json({ ...GOOD, components: 0 }),
      json({ ...GOOD, ancestorUntrustedOwners: 5 }), json({ ...GOOD, treeItems: 20_002 }), json({ ...GOOD, driveType: 'C:\\x' }),
      json({ ...GOOD, ready: 'true' }), json({ ...GOOD, targetWriteRules: -1 }),
    ];
    const { treeTruncated: _omit, ...missing } = GOOD;
    bad.push(json(missing));
    for (const output of bad) {
      assert.throws(() => parseCodeLocationReport(output), (e: unknown) =>
        e instanceof BridgeError && e.code === 'STORAGE_REFUSED' && e.details.check === 'query-output-malformed' && !JSON.stringify(e).includes(SENTINEL));
    }
  });
});

describe('code-location query process', () => {
  test('runs only the injected stand-in and parses its output', async () => {
    const r = await queryWindowsCodeLocation(ROOT, { spawnProcess: standIn(`process.stdout.write(${JSON.stringify(JSON.stringify({ v: 1, ...GOOD }))})`) });
    assert.deepEqual(r, GOOD);
  });

  test('refuses invalid targets before starting anything', async () => {
    let spawned = 0;
    for (const target of ['relative\\path', 'C:\\a\\..\\b', '\\\\server\\share', 'C:\\x"y']) {
      await assert.rejects(queryWindowsCodeLocation(target, { spawnProcess: () => { spawned++; return standIn('')(); } }),
        (e: unknown) => e instanceof BridgeError && e.code === 'STORAGE_REFUSED');
    }
    assert.equal(spawned, 0);
  });

  test('non-zero exit, timeout and cancellation fail closed', async () => {
    await assert.rejects(queryWindowsCodeLocation(ROOT, { spawnProcess: standIn(`process.stdout.write(${JSON.stringify(SENTINEL)}); process.exit(4)`) }),
      (e: unknown) => e instanceof BridgeError && e.details.check === 'query-failed' && !JSON.stringify(e).includes(SENTINEL));
    await assert.rejects(queryWindowsCodeLocation(ROOT, { spawnProcess: standIn('setInterval(() => {}, 1000)'), timeoutMs: 300 }),
      (e: unknown) => e instanceof BridgeError && e.details.check === 'query-timeout');
    const controller = new AbortController();
    const pending = queryWindowsCodeLocation(ROOT, { spawnProcess: standIn('setInterval(() => {}, 1000)'), signal: controller.signal });
    setTimeout(() => controller.abort(), 100);
    await assert.rejects(pending, (e: unknown) => e instanceof BridgeError && e.code === 'CANCELLED');
  });
});

describe('code-location evaluation', () => {
  test('a private, plain, owned location is protected', () => {
    const v = evaluateCodeLocation(GOOD, ROOT);
    assert.equal(v.verdict, 'protected');
    assert.deepEqual(v.reasons, []);
  });

  test('every exposure maps to its own reason', () => {
    const cases: [Partial<CodeLocationReport>, string][] = [
      [{ driveType: 'Removable' }, 'not-fixed-drive'], [{ ready: false }, 'drive-not-ready'], [{ fileSystem: 'FAT32' }, 'not-ntfs'],
      [{ reparsePoints: 1 }, 'reparse-point-in-path'], [{ ownerIsCurrentUser: false }, 'owner-not-current-user'],
      [{ targetWriteRules: 1 }, 'code-folder-writable-by-others'], [{ ancestorReplaceRules: 2 }, 'ancestor-replaceable-by-others'],
      [{ ancestorUntrustedOwners: 1 }, 'ancestor-owned-by-others'], [{ treeTruncated: true }, 'code-tree-too-large'],
      [{ treeReparsePoints: 1 }, 'reparse-point-in-code-tree'], [{ treeWritableItems: 3 }, 'code-files-writable-by-others'],
    ];
    for (const [change, reason] of cases) {
      const v = evaluateCodeLocation({ ...GOOD, ...change }, ROOT);
      assert.equal(v.verdict, 'exposed', reason);
      assert.deepEqual(v.reasons, [reason]);
    }
  });

  test('the typical shared-project exposure reports folder, ancestors and files', () => {
    const v = evaluateCodeLocation({ ...GOOD, targetWriteRules: 1, ancestorReplaceRules: 2, treeWritableItems: 250 }, ROOT);
    assert.deepEqual(v.reasons, ['ancestor-replaceable-by-others', 'code-files-writable-by-others', 'code-folder-writable-by-others']);
  });

  test('a missing report or a sync-folder path is exposed', () => {
    assert.deepEqual(evaluateCodeLocation(null, ROOT).reasons, ['location-unverified']);
    assert.deepEqual(evaluateCodeLocation(GOOD, 'C:\\Users\\synthetic\\OneDrive\\bridge').reasons, ['known-sync-folder-name']);
  });
});

describe('code-location verification and gate', () => {
  test('queries the derived code root by default and only reports tokens', async () => {
    const seen: string[] = [];
    const v = await verifyCodeLocation({ query: async (t) => { seen.push(t); return GOOD; } });
    assert.equal(v.verdict, 'protected');
    assert.equal(seen.length, 1);
    assert.match(seen[0]!, /^[A-Za-z]:\\/);
    assert.ok(!seen[0]!.endsWith('\\src'));
  });

  test('a failing query is exposed (location-unverified); cancellation propagates', async () => {
    const v = await verifyCodeLocation({ codeRoot: ROOT, query: async () => { throw new Error(SENTINEL); } });
    assert.deepEqual(v.reasons, ['location-unverified']);
    assert.ok(!JSON.stringify(v).includes(SENTINEL));
    await assert.rejects(verifyCodeLocation({ codeRoot: ROOT, query: async () => { throw new BridgeError('CANCELLED', 'x'); } }),
      (e: unknown) => e instanceof BridgeError && e.code === ('CANCELLED'));
  });

  test('the gate throws STORAGE_REFUSED with reason tokens unless protected', async () => {
    await assertCodeLocationProtected({ codeRoot: ROOT, query: async () => GOOD });
    await assert.rejects(assertCodeLocationProtected({ codeRoot: ROOT, query: async () => ({ ...GOOD, targetWriteRules: 1 }) }),
      (e: unknown) => e instanceof BridgeError && e.code === 'STORAGE_REFUSED' && JSON.stringify(e.details.reasons) === '["code-folder-writable-by-others"]');
  });
});

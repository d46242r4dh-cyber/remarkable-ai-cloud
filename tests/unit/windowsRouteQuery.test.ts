// Layer 1 Windows query: fixed script, trusted module loading, minimal
// environment, bounded child process, strict parsing.
// Child processes here are small Node.js stand-ins for PowerShell; the real
// query is never run by the test suite (it is measured separately, read-only).
//
// Every test that starts a process has a time limit, and afterEach() kills any
// stand-in still running, so a regression fails within a bounded time instead
// of hanging the suite. Only processes started by this file are ever killed.

import { afterEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import type { ChildProcess } from 'node:child_process';
import {
  ROUTE_QUERY_SCRIPT,
  TRUSTED_MODULES_UNAVAILABLE_EXIT,
  parseRouteReport,
  routeQueryArguments,
  routeQueryEnvironment,
  routeQuerySpawnOptions,
  runRouteQuery,
} from '../../src/device/windowsRouteQuery.ts';
import { USB_LINK } from '../../src/safety/networkGuard.ts';
import { BridgeError } from '../../src/errors.ts';
import { SENTINEL_ERROR_TEXT } from '../fixtures/synthetic.ts';

const PROCESS_TEST = { timeout: 15_000 };

const VALID = {
  v: 1,
  adapters: [{ name: 'SYNTH-USB', ifIndex: 17, description: 'Synthetic Remote NDIS', status: 'Up' }],
  addresses: [{ ifIndex: 17, address: '10.11.99.2', prefixLength: 29, state: 'Preferred' }],
  interfaces: [{ ifIndex: 17, connected: true, weakHostSend: false, weakHostReceive: false, forwarding: false }],
  route: { ifIndex: 17, destinationPrefix: '10.11.99.0/29', nextHop: '0.0.0.0', sourceAddress: '10.11.99.2', sourceIfIndex: 17 },
};

const STDOUT_MARKER = `${SENTINEL_ERROR_TEXT}-STDOUT`;
const STDERR_MARKER = `${SENTINEL_ERROR_TEXT}-STDERR`;

function isUnverified(check: string) {
  return (err: unknown) => {
    assert.ok(err instanceof BridgeError, 'expected BridgeError');
    assert.equal(err.code, 'ROUTE_UNVERIFIED');
    assert.equal(err.details.check, check);
    const text = `${err.message} ${JSON.stringify(err.details)} ${String(err.stack)}`;
    for (const marker of [SENTINEL_ERROR_TEXT, STDOUT_MARKER, STDERR_MARKER]) {
      assert.ok(!text.includes(marker), 'raw child output leaked');
    }
    assert.doesNotMatch(`${err.message} ${JSON.stringify(err.details)}`, /\d+\.\d+\.\d+\.\d+/, 'an address leaked');
    return true;
  };
}

// Every stand-in started by this file, so afterEach can clean up after a regression.
const started: ChildProcess[] = [];

function exited(child: ChildProcess): boolean {
  return child.exitCode !== null || child.signalCode !== null;
}

afterEach(async () => {
  const running = started.splice(0).filter((c) => !exited(c));
  for (const child of running) child.kill();
  await Promise.all(running.map((c) => (exited(c) ? undefined : new Promise((r) => c.once('exit', r)))));
});

/** Starts a Node.js stand-in for PowerShell and remembers it for exit checks and cleanup. */
function fakeQuery(code: string, spawned: ChildProcess[] = []) {
  return () => {
    const child = spawn(process.execPath, ['-e', code], { shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    spawned.push(child);
    started.push(child);
    return child;
  };
}

/** Commands in the script: everything that looks like Verb-Noun, with an optional Module\ prefix. */
function commands(): string[] {
  return [...ROUTE_QUERY_SCRIPT.matchAll(/(?:[A-Za-z.]+\\)?\b[A-Z][a-z]+-[A-Z][A-Za-z]+\b/g)].map((m) => m[0]);
}

describe('fixed query content and arguments', () => {
  test('every command is module-qualified and read-only', () => {
    const cmds = commands();
    assert.ok(cmds.length >= 10);
    const allowed = new Set([
      'Microsoft.PowerShell.Core\\Import-Module', 'Microsoft.PowerShell.Core\\Get-Module',
      'Microsoft.PowerShell.Core\\ForEach-Object', 'Microsoft.PowerShell.Core\\Where-Object',
      'Microsoft.PowerShell.Utility\\Select-Object', 'Microsoft.PowerShell.Utility\\ConvertTo-Json',
      'NetAdapter\\Get-NetAdapter', 'NetTCPIP\\Get-NetIPAddress', 'NetTCPIP\\Get-NetIPInterface', 'NetTCPIP\\Find-NetRoute',
    ]);
    for (const cmd of cmds) assert.ok(allowed.has(cmd), `unexpected or unqualified command: ${cmd}`);
    assert.doesNotMatch(ROUTE_QUERY_SCRIPT, /Invoke-|Start-|Set-|New-|Remove-|Add-|Enable-|Disable-|Out-File|iex\b|\$env:|\$args|Read-Host/i);
  });

  test('module autoloading is switched off before any module or cmdlet is used', () => {
    const lines = ROUTE_QUERY_SCRIPT.split('\n');
    const autoload = lines.findIndex((l) => /^\$PSModuleAutoloadingPreference = 'None'$/.test(l));
    const firstCommand = lines.findIndex((l) => /[A-Z][a-z]+-[A-Z]/.test(l) && !l.includes('Preference'));
    assert.ok(autoload >= 0, 'autoloading is not disabled');
    assert.ok(autoload < firstCommand, 'autoloading is disabled too late');
  });

  test('modules come only from the system PowerShell folder, found via the Windows API', () => {
    // System directory from [Environment]::SystemDirectory (Windows API), not an environment variable.
    assert.match(ROUTE_QUERY_SCRIPT, /\[IO\.Path\]::Combine\(\[Environment\]::SystemDirectory, 'WindowsPowerShell', 'v1\.0'\)/);
    // The running host must be that system copy.
    assert.match(ROUTE_QUERY_SCRIPT, /\[string\]::Equals\(\$PSHOME\.TrimEnd\('\\'\), \$psHomeExpected, \[StringComparison\]::OrdinalIgnoreCase\)/);
    // Exactly these three modules, by absolute manifest path, existence-checked, then base folder checked.
    assert.match(ROUTE_QUERY_SCRIPT, /foreach \(\$name in @\('Microsoft\.PowerShell\.Utility', 'NetAdapter', 'NetTCPIP'\)\)/);
    assert.match(ROUTE_QUERY_SCRIPT, /\[IO\.Path\]::Combine\(\$psHomeExpected, 'Modules', \$name, \$name \+ '\.psd1'\)/);
    assert.match(ROUTE_QUERY_SCRIPT, /\[IO\.File\]::Exists\(\$manifest\)/);
    assert.match(ROUTE_QUERY_SCRIPT, /\$base\.StartsWith\(\$psHomeExpected \+ '\\', \[StringComparison\]::OrdinalIgnoreCase\)/);
    // Any failure in that block exits with the dedicated code.
    assert.match(ROUTE_QUERY_SCRIPT, new RegExp(`\\} catch \\{ exit ${TRUSTED_MODULES_UNAVAILABLE_EXIT} \\}`));
    // Import-Module is used exactly once, and only with the absolute manifest path.
    const imports = [...ROUTE_QUERY_SCRIPT.matchAll(/Import-Module[^\n]*/g)].map((m) => m[0]);
    assert.deepEqual(imports, ['Import-Module -Name $manifest -ErrorAction Stop']);
  });

  test('the script reads WeakHostReceive as well as WeakHostSend and Forwarding', () => {
    assert.match(ROUTE_QUERY_SCRIPT, /weakHostReceive = \(\[string\]\$_\.WeakHostReceive -eq 'Enabled'\)/);
  });

  test('the only address in the script is the tablet address from the network policy', () => {
    const addresses = [...ROUTE_QUERY_SCRIPT.matchAll(/\d+\.\d+\.\d+\.\d+/g)].map((m) => m[0]);
    assert.deepEqual(addresses, [USB_LINK.tabletAddress]);
  });

  test('executable arguments are fixed; the script travels encoded, never interpolated into a command line', () => {
    const args = routeQueryArguments();
    assert.deepEqual(args.slice(0, 4), ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand']);
    assert.equal(args.length, 5);
    assert.equal(Buffer.from(args[4]!, 'base64').toString('utf16le'), ROUTE_QUERY_SCRIPT);
    assert.deepEqual(routeQueryArguments(), args, 'arguments must not vary between calls');
    assert.ok(Object.isFrozen(args));
  });
});

describe('minimal query environment', () => {
  const HOSTILE = {
    SystemRoot: 'C:\\Windows',
    PSModulePath: 'C:\\Users\\synthetic\\OneDrive\\Documents\\WindowsPowerShell\\Modules;C:\\evil',
    USERPROFILE: 'C:\\Users\\synthetic', APPDATA: 'C:\\Users\\synthetic\\AppData\\Roaming',
    LOCALAPPDATA: 'C:\\Users\\synthetic\\AppData\\Local', TEMP: 'C:\\Users\\synthetic\\Temp', TMP: 'C:\\evil',
    PATH: 'C:\\evil;C:\\Windows\\System32', PSExecutionPolicyPreference: 'Bypass', NODE_OPTIONS: '--require=evil',
    __PSLockdownPolicy: '0', [SENTINEL_ERROR_TEXT]: SENTINEL_ERROR_TEXT,
  };

  test('only allowlisted variables are passed, none copied from the parent except the Windows folder', () => {
    const env = routeQueryEnvironment(HOSTILE);
    assert.deepEqual(Object.keys(env).sort(), ['PATH', 'PSModulePath', 'SystemDrive', 'SystemRoot', 'windir']);
    assert.deepEqual({ ...env }, {
      SystemRoot: 'C:\\Windows',
      windir: 'C:\\Windows',
      SystemDrive: 'C:',
      PSModulePath: 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\Modules',
      PATH: 'C:\\Windows\\System32;C:\\Windows',
    });
    assert.ok(Object.isFrozen(env));
    assert.ok(!JSON.stringify(env).includes('synthetic') && !JSON.stringify(env).includes('evil'));
  });

  test('the query process gets that environment, no shell, and starts in the system directory', () => {
    const options = routeQuerySpawnOptions(HOSTILE);
    assert.deepEqual(Object.keys(options).sort(), ['cwd', 'env', 'shell', 'stdio', 'windowsHide']);
    assert.equal(options.shell, false);
    assert.equal(options.windowsHide, true);
    assert.deepEqual(options.env, routeQueryEnvironment(HOSTILE));
    assert.equal(options.cwd, 'C:\\Windows\\System32');
    assert.deepEqual([...options.stdio], ['ignore', 'pipe', 'pipe']);
    assert.ok(Object.isFrozen(options));
  });

  test('production spawns PowerShell only with these options', () => {
    const source = readFileSync(new URL('../../src/device/windowsRouteQuery.ts', import.meta.url), 'utf8');
    const spawns = [...source.matchAll(/\bspawn\(([^\n]*)\);/g)].map((m) => m[1]);
    // Stage 1C-6 (controlled change, Part H): fixed spawn sites, the route query and the storage-location query.
    // Agent 1 B1/B2 preparation (owner-approved 2026-12-14): a third, the code-location query.
    assert.deepEqual(spawns, [
      'powershellPath(), [...routeQueryArguments()], { ...options, stdio: [...options.stdio] }',
      'powershellPath(), [...storageQueryArguments()], { ...options, stdio: [...options.stdio] }',
      'powershellPath(), [...codeLocationQueryArguments()], { ...spawnOptions, stdio: [...spawnOptions.stdio] }',
    ]);
    // The code-location query validates its target through the storage spawn options before anything starts.
    assert.match(source, /\n  const spawnOptions = storageQuerySpawnOptions\(target\);[^\n]*\n  const spawnDefault = \(\) => spawn\(powershellPath\(\), \[\.\.\.codeLocationQueryArguments\(\)\]/);
    assert.match(source, /function spawnStorageQuery\(target: string\): ChildProcess \{\n  const options = storageQuerySpawnOptions\(target\);\n/);
    assert.match(source, /function spawnPowerShell\(\): ChildProcess \{\n  const options = routeQuerySpawnOptions\(\);\n/);
  });

  test('a Windows folder on another drive is honoured; a trailing backslash is normalized', () => {
    assert.equal(routeQueryEnvironment({ SystemRoot: 'D:\\Win\\' }).PSModulePath, 'D:\\Win\\System32\\WindowsPowerShell\\v1.0\\Modules');
    assert.equal(routeQueryEnvironment({}).SystemRoot, 'C:\\Windows');
  });

  test('an implausible Windows folder fails closed', () => {
    for (const SystemRoot of ['relative\\path', '\\\\server\\share', 'C:\\Win;C:\\evil', 'C:\\Win\\..\\Users', 'C:\\Win"', 'C:\\%TEMP%', '']) {
      assert.throws(() => routeQueryEnvironment({ SystemRoot }), isUnverified('query-unavailable'), SystemRoot);
    }
  });
});

describe('output validation', () => {
  test('accepts a valid report (with or without BOM) and normalizes single objects to lists', () => {
    const report = parseRouteReport(JSON.stringify(VALID));
    assert.equal(report.adapters.length, 1);
    assert.equal(report.route?.nextHop, '0.0.0.0');
    assert.equal(report.interfaces[0]?.weakHostReceive, false);
    assert.equal(parseRouteReport(`\uFEFF${JSON.stringify(VALID)}\r\n`).addresses.length, 1);
    const single = parseRouteReport(JSON.stringify({ ...VALID, adapters: VALID.adapters[0] }));
    assert.equal(single.adapters.length, 1);
    assert.equal(parseRouteReport(JSON.stringify({ ...VALID, route: null })).route, null);
  });

  test('malformed output fails closed without echoing it', () => {
    const iface = VALID.interfaces[0]!;
    const { weakHostReceive: _omit, ...ifaceWithoutReceive } = iface;
    const bad: unknown[] = [
      '', 'not json', SENTINEL_ERROR_TEXT, '[]', 'null',
      JSON.stringify({ ...VALID, v: 2 }),
      JSON.stringify({ ...VALID, adapters: 'x' }),
      JSON.stringify({ ...VALID, adapters: [{ ...VALID.adapters[0], ifIndex: '17' }] }),
      JSON.stringify({ ...VALID, adapters: [{ ...VALID.adapters[0], name: SENTINEL_ERROR_TEXT.repeat(50) }] }),
      JSON.stringify({ ...VALID, addresses: [{ ...VALID.addresses[0], prefixLength: -1 }] }),
      JSON.stringify({ ...VALID, interfaces: [{ ...iface, weakHostSend: 'false' }] }),
      JSON.stringify({ ...VALID, interfaces: [ifaceWithoutReceive] }),
      JSON.stringify({ ...VALID, interfaces: [{ ...iface, weakHostReceive: 'Enabled' }] }),
      JSON.stringify({ ...VALID, interfaces: [{ ...iface, weakHostReceive: null }] }),
      JSON.stringify({ ...VALID, interfaces: [{ ...iface, weakHostReceive: 0 }] }),
      JSON.stringify({ ...VALID, interfaces: undefined }),
      JSON.stringify({ ...VALID, route: 'direct' }),
      JSON.stringify({ ...VALID, route: { ...VALID.route, nextHop: 0 } }),
      JSON.stringify({ ...VALID, addresses: Array.from({ length: 300 }, () => VALID.addresses[0]) }),
    ];
    for (const text of bad) assert.throws(() => parseRouteReport(text as string), isUnverified('query-output-malformed'), String(text).slice(0, 60));
  });
});

describe('bounded child process', () => {
  test('returns stdout of a successful query', PROCESS_TEST, async () => {
    const out = await runRouteQuery({ spawnProcess: fakeQuery(`process.stdout.write(${JSON.stringify(JSON.stringify(VALID))})`) });
    assert.deepEqual(JSON.parse(out), VALID);
  });

  test('a non-zero exit fails closed; neither stdout nor stderr is surfaced', PROCESS_TEST, async () => {
    await assert.rejects(
      runRouteQuery({ spawnProcess: fakeQuery(`process.stdout.write(${JSON.stringify(STDOUT_MARKER)}); process.stderr.write(${JSON.stringify(STDERR_MARKER)}); process.exitCode = 4`) }),
      isUnverified('query-failed'),
    );
  });

  test('exit code 3 (trusted modules unavailable) fails closed with its own check name', PROCESS_TEST, async () => {
    await assert.rejects(
      runRouteQuery({ spawnProcess: fakeQuery(`process.stdout.write(${JSON.stringify(STDOUT_MARKER)}); process.stderr.write(${JSON.stringify(STDERR_MARKER)}); process.exitCode = ${TRUSTED_MODULES_UNAVAILABLE_EXIT}`) }),
      isUnverified('trusted-modules-unavailable'),
    );
  });

  test('a hanging query is killed at the time limit and awaited before failing', PROCESS_TEST, async () => {
    const spawned: ChildProcess[] = [];
    const t0 = performance.now();
    await assert.rejects(
      runRouteQuery({ spawnProcess: fakeQuery('setInterval(() => {}, 1000)', spawned), timeoutMs: 300 }),
      isUnverified('query-timeout'),
    );
    const elapsed = performance.now() - t0;
    assert.ok(elapsed < 3000, `took ${Math.round(elapsed)} ms`);
    assert.equal(spawned.length, 1);
    assert.ok(exited(spawned[0]!), 'the query process was still running');
  });

  test('oversized output is cut off and the process killed', PROCESS_TEST, async () => {
    const spawned: ChildProcess[] = [];
    await assert.rejects(
      runRouteQuery({ spawnProcess: fakeQuery("const b = 'x'.repeat(65536); setInterval(() => process.stdout.write(b), 1)", spawned), maxOutputBytes: 64 * 1024, timeoutMs: 5000 }),
      isUnverified('query-output-too-large'),
    );
    assert.ok(exited(spawned[0]!), 'the query process was still running');
  });

  test('oversized stderr is also bounded', PROCESS_TEST, async () => {
    const spawned: ChildProcess[] = [];
    await assert.rejects(
      runRouteQuery({ spawnProcess: fakeQuery("const b = 'x'.repeat(65536); setInterval(() => process.stderr.write(b), 1)", spawned), maxOutputBytes: 64 * 1024, timeoutMs: 5000 }),
      isUnverified('query-output-too-large'),
    );
    assert.ok(exited(spawned[0]!));
  });

  test('an executable that cannot start fails closed', PROCESS_TEST, async () => {
    await assert.rejects(
      runRouteQuery({ spawnProcess: () => spawn('C:\\nonexistent-synthetic\\powershell.exe', [], { shell: false, stdio: ['ignore', 'pipe', 'pipe'] }) }),
      isUnverified('query-unavailable'),
    );
    await assert.rejects(
      runRouteQuery({ spawnProcess: () => { throw new Error(SENTINEL_ERROR_TEXT); } }),
      isUnverified('query-unavailable'),
    );
  });

  test('no child process or timer is left behind after any outcome', PROCESS_TEST, async () => {
    const deadline = performance.now() + 2000;
    const leftovers = () => process.getActiveResourcesInfo().filter((r) => r === 'ProcessWrap');
    while (leftovers().length > 0 && performance.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 20));
    assert.deepEqual(leftovers(), []);
  });
});

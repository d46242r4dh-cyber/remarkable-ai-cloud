// Layer 1 of the USB route verification: one read-only Windows query. Stage
// 1C-6 adds a second fixed read-only query (storage location, at the end of
// this file) with the same safeguards, and batch B2 preparation a third (code
// location, at the very end). There is no other query and no way to run an
// arbitrary script.
//
// SECURITY:
//   - The PowerShell script below is a fixed constant. Nothing is interpolated
//     into it and no user input reaches it. It runs with fixed executable
//     arguments (-NoProfile -NonInteractive -EncodedCommand), without a shell,
//     with a minimal allowlisted environment, from the system directory, and
//     loads its modules only from the system PowerShell folder (see below).
//   - It only reads network configuration (Get-NetAdapter, Get-NetIPAddress,
//     Get-NetIPInterface, Find-NetRoute). It needs no administrator rights and
//     changes nothing.
//   - The child process has a hard time limit and an output-size limit, and is
//     killed and awaited on every exit path.
//   - Raw output, stderr and system errors are never surfaced: every failure
//     becomes ROUTE_UNVERIFIED with a fixed check name.
//   - The output is parsed as JSON and validated field by field; anything
//     missing, mistyped or oversized fails closed.
// This is the only module allowed to start a child process (static test).

import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { BridgeError, abortError } from '../errors.ts';

// Fixed, read-only query. Enum values (Status, ConnectionState, WeakHostSend,
// WeakHostReceive, Forwarding, AddressState) are compared as their invariant
// names, so Windows display language does not matter. Output is UTF-8 JSON.
//
// TRUSTED MODULE LOADING (Step 7A, finding Medium-1). PowerShell normally finds
// cmdlets by searching its module path, whose first entry is the user's
// (writable, possibly cloud-synced) Documents folder, so a planted module could
// shadow Get-NetAdapter and run its own code. The script therefore:
//   1. switches module autoloading off;
//   2. checks that it runs in the system copy of Windows PowerShell ($PSHOME
//      must equal <system directory>\WindowsPowerShell\v1.0, where the system
//      directory comes from the Windows API, not from an environment variable);
//   3. imports exactly three modules by absolute manifest path from there and
//      checks each loaded module's base folder lies inside that system folder;
//   4. calls every cmdlet by its module-qualified name.
// If any of this fails it exits with code 3 (ROUTE_UNVERIFIED, fails closed).
// The process also gets a minimal environment with a system-only module path
// (routeQueryEnvironment) and starts in the system directory.
const SCRIPT_LINES: readonly string[] = Object.freeze([
  "$ErrorActionPreference = 'Stop'",
  "$ProgressPreference = 'SilentlyContinue'",
  "$PSModuleAutoloadingPreference = 'None'",
  '[Console]::OutputEncoding = [Text.Encoding]::UTF8',
  'try {',
  "  $psHomeExpected = [IO.Path]::Combine([Environment]::SystemDirectory, 'WindowsPowerShell', 'v1.0').TrimEnd('\\')",
  "  if (-not [string]::Equals($PSHOME.TrimEnd('\\'), $psHomeExpected, [StringComparison]::OrdinalIgnoreCase)) { throw 'untrusted host' }",
  "  foreach ($name in @('Microsoft.PowerShell.Utility', 'NetAdapter', 'NetTCPIP')) {",
  "    $manifest = [IO.Path]::Combine($psHomeExpected, 'Modules', $name, $name + '.psd1')",
  "    if (-not [IO.File]::Exists($manifest)) { throw 'module missing' }",
  '    Microsoft.PowerShell.Core\\Import-Module -Name $manifest -ErrorAction Stop',
  '    $loaded = @(Microsoft.PowerShell.Core\\Get-Module -Name $name)',
  "    if ($loaded.Count -ne 1) { throw 'module ambiguous' }",
  "    $base = [IO.Path]::GetFullPath($loaded[0].ModuleBase).TrimEnd('\\') + '\\'",
  "    if (-not $base.StartsWith($psHomeExpected + '\\', [StringComparison]::OrdinalIgnoreCase)) { throw 'module untrusted' }",
  '  }',
  '} catch { exit 3 }',
  '$adapters = @(NetAdapter\\Get-NetAdapter | Microsoft.PowerShell.Core\\ForEach-Object { [pscustomobject]@{ name = [string]$_.Name; ifIndex = [int]$_.ifIndex; description = [string]$_.InterfaceDescription; status = [string]$_.Status } })',
  '$addresses = @(NetTCPIP\\Get-NetIPAddress -AddressFamily IPv4 | Microsoft.PowerShell.Core\\ForEach-Object { [pscustomobject]@{ ifIndex = [int]$_.InterfaceIndex; address = [string]$_.IPAddress; prefixLength = [int]$_.PrefixLength; state = [string]$_.AddressState } })',
  '$interfaces = @(NetTCPIP\\Get-NetIPInterface -AddressFamily IPv4 | Microsoft.PowerShell.Core\\ForEach-Object { [pscustomobject]@{ ifIndex = [int]$_.InterfaceIndex; connected = ([string]$_.ConnectionState -eq \'Connected\'); weakHostSend = ([string]$_.WeakHostSend -eq \'Enabled\'); weakHostReceive = ([string]$_.WeakHostReceive -eq \'Enabled\'); forwarding = ([string]$_.Forwarding -eq \'Enabled\') } })',
  '$route = $null',
  "try { $found = @(NetTCPIP\\Find-NetRoute -RemoteIPAddress '10.11.99.1'); $r = $found | Microsoft.PowerShell.Core\\Where-Object { $_.CimClass.CimClassName -eq 'MSFT_NetRoute' } | Microsoft.PowerShell.Utility\\Select-Object -First 1; $s = $found | Microsoft.PowerShell.Core\\Where-Object { $_.CimClass.CimClassName -eq 'MSFT_NetIPAddress' } | Microsoft.PowerShell.Utility\\Select-Object -First 1; if ($r -and $s) { $route = [pscustomobject]@{ ifIndex = [int]$r.InterfaceIndex; destinationPrefix = [string]$r.DestinationPrefix; nextHop = [string]$r.NextHop; sourceAddress = [string]$s.IPAddress; sourceIfIndex = [int]$s.InterfaceIndex } } } catch { $route = $null }",
  '[pscustomobject]@{ v = 1; adapters = $adapters; addresses = $addresses; interfaces = $interfaces; route = $route } | Microsoft.PowerShell.Utility\\ConvertTo-Json -Depth 4 -Compress',
]);

/** Exit code the script uses when trusted modules cannot be loaded. */
export const TRUSTED_MODULES_UNAVAILABLE_EXIT = 3;

export const ROUTE_QUERY_SCRIPT: string = SCRIPT_LINES.join('\n');

export const QUERY_TIMEOUT_MS = 8000;
export const QUERY_MAX_OUTPUT_BYTES = 256 * 1024;
const KILL_GRACE_MS = 3000;
const MAX_ITEMS = 256;
const MAX_TEXT = 256;

export interface OsAdapter { readonly name: string; readonly ifIndex: number; readonly description: string; readonly status: string }
export interface OsAddress { readonly ifIndex: number; readonly address: string; readonly prefixLength: number; readonly state: string }
export interface OsInterface { readonly ifIndex: number; readonly connected: boolean; readonly weakHostSend: boolean; readonly weakHostReceive: boolean; readonly forwarding: boolean }
export interface OsRoute { readonly ifIndex: number; readonly destinationPrefix: string; readonly nextHop: string; readonly sourceAddress: string; readonly sourceIfIndex: number }

export interface OsRouteReport {
  readonly adapters: readonly OsAdapter[];
  readonly addresses: readonly OsAddress[];
  readonly interfaces: readonly OsInterface[];
  readonly route: OsRoute | null;
}

export interface QueryOptions {
  /** Starts the query process. Production: Windows PowerShell with the fixed script. */
  readonly spawnProcess?: () => ChildProcess;
  readonly timeoutMs?: number;
  readonly maxOutputBytes?: number;
  /** Command cancellation / deadline (Stage 1C-5): kills the query and waits for it to exit. */
  readonly signal?: AbortSignal;
}

function unverified(check: string): BridgeError {
  return new BridgeError('ROUTE_UNVERIFIED', 'The USB route could not be verified, so nothing was sent', { check });
}

/** The Windows directory, validated as a plain absolute drive path. Throws ROUTE_UNVERIFIED otherwise. */
function windowsRoot(env: Readonly<Record<string, string | undefined>>): string {
  const root = (env.SystemRoot ?? 'C:\\Windows').replace(/\\+$/, '');
  if (!/^[A-Za-z]:\\[^"<>|?*;%\r\n]*$/.test(root) || root.includes('..')) throw unverified('query-unavailable');
  return root;
}

function powershellPath(): string {
  return `${windowsRoot(process.env)}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`;
}

/**
 * Minimal, allowlisted environment for the query process. Nothing is copied
 * from the parent except the validated Windows directory: in particular no
 * inherited PSModulePath, user profile, app-data or temp folders. The module
 * path is the system module folder only (the script additionally loads its
 * modules by absolute path with autoloading off).
 */
export function routeQueryEnvironment(parentEnv: Readonly<Record<string, string | undefined>> = process.env): Readonly<Record<string, string>> {
  const root = windowsRoot(parentEnv);
  return Object.freeze({
    SystemRoot: root,
    windir: root,
    SystemDrive: root.slice(0, 2),
    PSModulePath: `${root}\\System32\\WindowsPowerShell\\v1.0\\Modules`,
    PATH: `${root}\\System32;${root}`,
  });
}

/** Fixed executable arguments; the script travels Base64-encoded, so no quoting or interpolation is involved. */
export function routeQueryArguments(): readonly string[] {
  return Object.freeze([
    '-NoLogo', '-NoProfile', '-NonInteractive',
    '-EncodedCommand', Buffer.from(ROUTE_QUERY_SCRIPT, 'utf16le').toString('base64'),
  ]);
}

/** Process options for the query: no shell, minimal environment, started in the system directory. */
export function routeQuerySpawnOptions(parentEnv: Readonly<Record<string, string | undefined>> = process.env) {
  const env = routeQueryEnvironment(parentEnv);
  return Object.freeze({
    shell: false as const,
    windowsHide: true,
    env,
    cwd: `${env.SystemRoot}\\System32`, // never the project or user folder
    stdio: Object.freeze(['ignore', 'pipe', 'pipe'] as const),
  });
}

function spawnPowerShell(): ChildProcess {
  const options = routeQuerySpawnOptions();
  return spawn(powershellPath(), [...routeQueryArguments()], { ...options, stdio: [...options.stdio] });
}

/**
 * Runs the query and returns raw stdout text. Settles only after the child
 * process has exited (it is killed first on timeout or oversize output).
 */
export function runRouteQuery(options: QueryOptions = {}): Promise<string> {
  return runFixedQuery(options, spawnPowerShell, unverified);
}

/**
 * Shared lifecycle of the fixed queries (private): time limit, output bounds,
 * cancellation, kill and wait. `fail` builds the query's own fixed error.
 */
function runFixedQuery(options: QueryOptions, spawnDefault: () => ChildProcess, fail: (check: string) => BridgeError): Promise<string> {
  const unverified = fail;
  const timeoutMs = options.timeoutMs ?? QUERY_TIMEOUT_MS;
  const maxBytes = options.maxOutputBytes ?? QUERY_MAX_OUTPUT_BYTES;

  const signal = options.signal;

  return new Promise<string>((resolve, reject) => {
    if (signal?.aborted === true) {
      reject(abortError(signal)); // nothing started
      return;
    }
    let child: ChildProcess;
    try {
      child = (options.spawnProcess ?? spawnDefault)();
    } catch (err) {
      reject(err instanceof BridgeError ? err : unverified('query-unavailable'));
      return;
    }

    const chunks: Buffer[] = [];
    let size = 0;
    let failure: BridgeError | null = null;
    let exited = false;
    let graceTimer: NodeJS.Timeout | undefined;

    const stop = (reason: BridgeError) => {
      if (failure === null) failure = reason;
      if (!exited) {
        child.kill();
        // If the process does not report its exit, give up waiting (but never resolve with data).
        graceTimer ??= setTimeout(() => settle(), KILL_GRACE_MS);
      }
    };

    const timer = setTimeout(() => stop(unverified('query-timeout')), timeoutMs);
    const onAbort = () => stop(abortError(signal!));
    signal?.addEventListener('abort', onAbort, { once: true });

    let settled = false;
    const settle = (code?: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (graceTimer) clearTimeout(graceTimer);
      signal?.removeEventListener('abort', onAbort);
      child.stdout?.removeAllListeners('data');
      child.stderr?.removeAllListeners('data');
      if (failure) return reject(failure);
      if (code === TRUSTED_MODULES_UNAVAILABLE_EXIT) return reject(unverified('trusted-modules-unavailable'));
      if (code !== 0) return reject(unverified('query-failed'));
      resolve(Buffer.concat(chunks).toString('utf8'));
    };

    child.stdout?.on('data', (chunk: Buffer) => {
      size += chunk.byteLength;
      if (size > maxBytes) stop(unverified('query-output-too-large'));
      else if (failure === null) chunks.push(chunk);
    });
    // stderr is drained and discarded (never shown); bounded like stdout.
    let errSize = 0;
    child.stderr?.on('data', (chunk: Buffer) => {
      errSize += chunk.byteLength;
      if (errSize > maxBytes) stop(unverified('query-output-too-large'));
    });
    child.on('error', () => {
      if (failure === null) failure = unverified('query-unavailable');
      if (exited || child.pid === undefined) settle();
    });
    child.on('close', (code) => {
      exited = true;
      settle(code);
    });
  });
}

// ---- validation -----------------------------------------------------------

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function text(v: unknown): string {
  if (typeof v !== 'string' || v.length > MAX_TEXT) throw unverified('query-output-malformed');
  return v;
}
function int(v: unknown): number {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 2 ** 31) throw unverified('query-output-malformed');
  return v;
}
function bool(v: unknown): boolean {
  if (typeof v !== 'boolean') throw unverified('query-output-malformed');
  return v;
}
function list(v: unknown): unknown[] {
  // ConvertTo-Json can emit a single object where a one-element array was meant.
  const arr = Array.isArray(v) ? v : isObj(v) ? [v] : null;
  if (arr === null || arr.length > MAX_ITEMS) throw unverified('query-output-malformed');
  return arr;
}

/** Parses and strictly validates the query output. Throws ROUTE_UNVERIFIED on anything unexpected. */
export function parseRouteReport(output: string): OsRouteReport {
  let data: unknown;
  try {
    data = JSON.parse(output.replace(/^\uFEFF/, '').trim());
  } catch {
    throw unverified('query-output-malformed');
  }
  if (!isObj(data) || data.v !== 1) throw unverified('query-output-malformed');

  const adapters = list(data.adapters).map((a) => {
    if (!isObj(a)) throw unverified('query-output-malformed');
    return Object.freeze({ name: text(a.name), ifIndex: int(a.ifIndex), description: text(a.description), status: text(a.status) });
  });
  const addresses = list(data.addresses).map((a) => {
    if (!isObj(a)) throw unverified('query-output-malformed');
    return Object.freeze({ ifIndex: int(a.ifIndex), address: text(a.address), prefixLength: int(a.prefixLength), state: text(a.state) });
  });
  const interfaces = list(data.interfaces).map((i) => {
    if (!isObj(i)) throw unverified('query-output-malformed');
    return Object.freeze({ ifIndex: int(i.ifIndex), connected: bool(i.connected), weakHostSend: bool(i.weakHostSend), weakHostReceive: bool(i.weakHostReceive), forwarding: bool(i.forwarding) });
  });
  let route: OsRoute | null = null;
  if (data.route !== null && data.route !== undefined) {
    const r = data.route;
    if (!isObj(r)) throw unverified('query-output-malformed');
    route = Object.freeze({
      ifIndex: int(r.ifIndex),
      destinationPrefix: text(r.destinationPrefix),
      nextHop: text(r.nextHop),
      sourceAddress: text(r.sourceAddress),
      sourceIfIndex: int(r.sourceIfIndex),
    });
  }
  return Object.freeze({ adapters: Object.freeze(adapters), addresses: Object.freeze(addresses), interfaces: Object.freeze(interfaces), route });
}

/** Runs the fixed query and returns the validated report. */
export async function queryWindowsRoute(options: QueryOptions = {}): Promise<OsRouteReport> {
  if (options.signal?.aborted === true) throw abortError(options.signal);
  if (process.platform !== 'win32' && options.spawnProcess === undefined) throw unverified('unsupported-platform');
  return parseRouteReport(await runRouteQuery(options));
}

// ---- storage-location query (Stage 1C-6, plan §9.2) --------------------------
//
// The second fixed query: read-only facts about ONE existing
// directory (the project folder, or the data folder if it exists), for the
// production storage-root verification. Same safeguards as the route query:
// fixed script (Base64, no interpolation), fixed arguments, no shell, minimal
// environment, system directory, trusted-host check with autoloading off, time
// and output limits, kill and wait on every exit. The directory path is passed
// to the child ONLY as the value of one environment variable (never in the
// script or the command line) and is used only as a .NET path argument; it was
// validated as a plain drive path by the caller. Only .NET metadata APIs are
// called (DirectoryInfo, DriveInfo, Directory.GetAccessControl): nothing is
// opened for writing, no setting or permission is changed, no administrator
// rights are needed. Output: counts and fixed tokens only (no paths, no
// account names: well-known SIDs are compared inside the script).
const STORAGE_SCRIPT_LINES: readonly string[] = Object.freeze([
  "$ErrorActionPreference = 'Stop'",
  "$ProgressPreference = 'SilentlyContinue'",
  "$PSModuleAutoloadingPreference = 'None'",
  '[Console]::OutputEncoding = [Text.Encoding]::UTF8',
  'try {',
  "  $psHomeExpected = [IO.Path]::Combine([Environment]::SystemDirectory, 'WindowsPowerShell', 'v1.0').TrimEnd('\\')",
  "  if (-not [string]::Equals($PSHOME.TrimEnd('\\'), $psHomeExpected, [StringComparison]::OrdinalIgnoreCase)) { throw 'untrusted host' }",
  "  $name = 'Microsoft.PowerShell.Utility'",
  "  $manifest = [IO.Path]::Combine($psHomeExpected, 'Modules', $name, $name + '.psd1')",
  "  if (-not [IO.File]::Exists($manifest)) { throw 'module missing' }",
  '  Microsoft.PowerShell.Core\\Import-Module -Name $manifest -ErrorAction Stop',
  '  $loaded = @(Microsoft.PowerShell.Core\\Get-Module -Name $name)',
  "  if ($loaded.Count -ne 1) { throw 'module ambiguous' }",
  "  $base = [IO.Path]::GetFullPath($loaded[0].ModuleBase).TrimEnd('\\') + '\\'",
  "  if (-not $base.StartsWith($psHomeExpected + '\\', [StringComparison]::OrdinalIgnoreCase)) { throw 'module untrusted' }",
  '} catch { exit 3 }',
  '$target = [string][Environment]::GetEnvironmentVariable(\'RMB_STORAGE_TARGET\')',
  "if ([string]::IsNullOrEmpty($target) -or -not [IO.Path]::IsPathRooted($target)) { exit 4 }",
  '$dir = [IO.DirectoryInfo]::new($target)',
  'if (-not $dir.Exists) { exit 4 }',
  "$full = $dir.FullName.TrimEnd('\\')",
  "$lad = [string][Environment]::GetFolderPath('LocalApplicationData')",
  '$below = -1',
  'if ($lad.Length -gt 3) {',
  "  $lad = [IO.Path]::GetFullPath($lad).TrimEnd('\\')",
  '  if ([string]::Equals($full, $lad, [StringComparison]::OrdinalIgnoreCase)) { $below = 0 }',
  "  elseif ($full.StartsWith($lad + '\\', [StringComparison]::OrdinalIgnoreCase)) { $below = @($full.Substring($lad.Length + 1).Split('\\')).Count }",
  '}',
  '$drive = [IO.DriveInfo]::new($dir.Root.FullName)',
  '$ready = [bool]$drive.IsReady',
  "$format = ''; if ($ready) { $format = [string]$drive.DriveFormat }",
  '$components = 0; $reparse = 0; $d = $dir',
  'while ($d -ne $null) { $components++; if (($d.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { $reparse++ }; $d = $d.Parent }',
  '$acl = [IO.Directory]::GetAccessControl($dir.FullName)',
  '$me = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value',
  '$owner = $acl.GetOwner([Security.Principal.SecurityIdentifier]).Value',
  "$broad = @('S-1-1-0', 'S-1-5-11', 'S-1-5-32-545', 'S-1-5-32-546', 'S-1-5-7', 'S-1-5-4', 'S-1-5-2', 'S-1-5-32-547')",
  "$trusted = @($me, 'S-1-5-18', 'S-1-5-32-544', 'S-1-3-0')",
  '$writeMask = 0x500D0156',
  '$broadWrite = 0; $otherWrite = 0; $rules = 0',
  'foreach ($r in $acl.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier])) {',
  '  $rules++',
  "  if ([string]$r.AccessControlType -ne 'Allow') { continue }",
  '  if (([int]$r.FileSystemRights -band $writeMask) -eq 0) { continue }',
  '  $sid = [string]$r.IdentityReference.Value',
  '  if ($broad -contains $sid) { $broadWrite++ } elseif (-not ($trusted -contains $sid)) { $otherWrite++ }',
  '}',
  '[pscustomobject]@{ v = 2; belowLocalAppData = $below; driveType = [string]$drive.DriveType; ready = $ready; fileSystem = $format; components = $components; reparsePoints = $reparse; ownerIsCurrentUser = ($owner -eq $me); rules = $rules; broadWriteRules = $broadWrite; otherWriteRules = $otherWrite } | Microsoft.PowerShell.Utility\\ConvertTo-Json -Compress',
]);

export const STORAGE_QUERY_SCRIPT: string = STORAGE_SCRIPT_LINES.join('\n');
/** Exit code the storage script uses when the target directory is missing or invalid. */
export const STORAGE_TARGET_MISSING_EXIT = 4;
/** The only environment variable that carries the target directory to the child. */
export const STORAGE_TARGET_VARIABLE = 'RMB_STORAGE_TARGET';
const STORAGE_TARGET = /^[A-Za-z]:\\[^"<>|?*\x00-\x1f]{0,197}$/;

/** Result of the storage-location query: counts and fixed tokens only. */
export interface StorageLocationReport {
  readonly driveType: string;
  readonly ready: boolean;
  readonly fileSystem: string;
  /** Directories from the drive root to the target (inclusive). */
  readonly components: number;
  /** Of those, how many carry the reparse-point attribute (any kind: links, junctions, cloud placeholders ...). */
  readonly reparsePoints: number;
  readonly ownerIsCurrentUser: boolean;
  readonly rules: number;
  /** Allow rules with write-type rights for broad groups (Everyone, Authenticated Users, Users, Guests ...). */
  readonly broadWriteRules: number;
  /** Allow rules with write-type rights for any other principal except the current user, SYSTEM, Administrators and CREATOR OWNER. */
  readonly otherWriteRules: number;
  /**
   * How many components the target lies below the Windows known folder
   * LocalApplicationData (0 = the folder itself); -1 when it is not inside it
   * or the folder is unavailable. A count, never a path. Lets the caller
   * cross-check its own LocalAppData derivation without any path leaving the query.
   */
  readonly belowLocalAppData: number;
}

function storageUnverified(check: string): BridgeError {
  return new BridgeError('STORAGE_REFUSED', 'Storage refused: the storage location could not be verified', {
    reason: 'storage location unverified',
    check,
  });
}

/** Fixed executable arguments of the storage query (Base64 script; nothing interpolated). */
export function storageQueryArguments(): readonly string[] {
  return Object.freeze([
    '-NoLogo', '-NoProfile', '-NonInteractive',
    '-EncodedCommand', Buffer.from(STORAGE_QUERY_SCRIPT, 'utf16le').toString('base64'),
  ]);
}

/** Process options of the storage query: the route query's minimal environment plus the target variable. */
export function storageQuerySpawnOptions(target: string, parentEnv: Readonly<Record<string, string | undefined>> = process.env) {
  if (typeof target !== 'string' || !STORAGE_TARGET.test(target) || target.split('\\').includes('..')) {
    throw storageUnverified('invalid-target');
  }
  let base: Readonly<Record<string, string>>;
  try {
    base = routeQueryEnvironment(parentEnv);
  } catch {
    throw storageUnverified('query-unavailable');
  }
  const env = Object.freeze({ ...base, [STORAGE_TARGET_VARIABLE]: target });
  return Object.freeze({
    shell: false as const,
    windowsHide: true,
    env,
    cwd: `${base.SystemRoot}\\System32`,
    stdio: Object.freeze(['ignore', 'pipe', 'pipe'] as const),
  });
}

function spawnStorageQuery(target: string): ChildProcess {
  const options = storageQuerySpawnOptions(target);
  return spawn(powershellPath(), [...storageQueryArguments()], { ...options, stdio: [...options.stdio] });
}

/** Parses and strictly validates the storage query output. Throws STORAGE_REFUSED on anything unexpected. */
export function parseStorageReport(output: string): StorageLocationReport {
  let data: unknown;
  try {
    data = JSON.parse(output.replace(/^﻿/, '').trim());
  } catch {
    throw storageUnverified('query-output-malformed');
  }
  if (!isObj(data) || data.v !== 2) throw storageUnverified('query-output-malformed');
  const token = (v: unknown) => {
    if (typeof v !== 'string' || !/^[A-Za-z0-9]{0,32}$/.test(v)) throw storageUnverified('query-output-malformed');
    return v;
  };
  const count = (v: unknown, min = 0) => {
    if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > 4096) throw storageUnverified('query-output-malformed');
    return v;
  };
  const flag = (v: unknown) => {
    if (typeof v !== 'boolean') throw storageUnverified('query-output-malformed');
    return v;
  };
  const report: StorageLocationReport = Object.freeze({
    driveType: token(data.driveType),
    ready: flag(data.ready),
    fileSystem: token(data.fileSystem),
    components: count(data.components),
    reparsePoints: count(data.reparsePoints),
    ownerIsCurrentUser: flag(data.ownerIsCurrentUser),
    rules: count(data.rules),
    broadWriteRules: count(data.broadWriteRules),
    otherWriteRules: count(data.otherWriteRules),
    belowLocalAppData: count(data.belowLocalAppData, -1),
  });
  if (report.components < 1 || report.reparsePoints > report.components || report.belowLocalAppData >= report.components) {
    throw storageUnverified('query-output-malformed');
  }
  return report;
}

/**
 * Runs the fixed storage query for one existing directory and returns the
 * validated report. Every failure is STORAGE_REFUSED with a fixed check name
 * (raw output and system errors are never surfaced).
 */
export async function queryWindowsStorage(target: string, options: QueryOptions = {}): Promise<StorageLocationReport> {
  if (options.signal?.aborted === true) throw abortError(options.signal);
  if (process.platform !== 'win32' && options.spawnProcess === undefined) throw storageUnverified('unsupported-platform');
  const spawnDefault = () => spawnStorageQuery(target);
  storageQuerySpawnOptions(target); // validates the target before anything starts
  return parseStorageReport(await runFixedQuery(options, spawnDefault, storageUnverified));
}

// ---- code-location query (Agent 1, batch B2 preparation) ---------------------
//
// The third fixed query: read-only facts about the folder the bridge's own code
// runs from, every ancestor up to the drive root, and every item below it. It
// answers "could another local account change this code, or replace or
// redirect the folder it lives in?" Same safeguards as the storage query: fixed
// script (Base64, no interpolation), fixed arguments, no shell, minimal
// environment, system directory, trusted host with autoloading off, time and
// output limits, kill and wait on every exit. The directory reaches the child
// only through RMB_STORAGE_TARGET (validated by storageQuerySpawnOptions).
// Only .NET metadata APIs are called. Output: counts and fixed tokens only.
//
// Rights counted, for principals other than the current user, SYSTEM,
// Administrators and CREATOR OWNER (inherit-only rules are ignored: they do
// not apply to the object itself):
//   target and tree items: any write-type right (0x500D0156: write data,
//     append, extended attributes, attributes, delete child, delete, change
//     permissions, take ownership, generic write, generic all);
//   ancestors: rights that allow replacing or redirecting the path
//     (0x100D0040: delete child, delete, change permissions, take ownership,
//     generic all). Creating new folders in an ancestor (for example at the
//     drive root) is not counted.
// Ancestor owners other than the current user, SYSTEM, Administrators and
// TrustedInstaller are counted, because an owner can always change permissions.
const CODE_SCRIPT_LINES: readonly string[] = Object.freeze([
  ...STORAGE_SCRIPT_LINES.slice(0, STORAGE_SCRIPT_LINES.indexOf('$dir = [IO.DirectoryInfo]::new($target)')),
  '$dir = [IO.DirectoryInfo]::new($target)',
  'if (-not $dir.Exists) { exit 4 }',
  '$drive = [IO.DriveInfo]::new($dir.Root.FullName)',
  '$ready = [bool]$drive.IsReady',
  "$format = ''; if ($ready) { $format = [string]$drive.DriveFormat }",
  '$me = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value',
  "$trusted = @($me, 'S-1-5-18', 'S-1-5-32-544', 'S-1-3-0')",
  "$trustedOwners = @($me, 'S-1-5-18', 'S-1-5-32-544', 'S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464')",
  'function Measure-UntrustedRight($acl, [int]$mask) {',
  '  $n = 0',
  '  foreach ($r in $acl.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier])) {',
  "    if ([string]$r.AccessControlType -ne 'Allow') { continue }",
  '    if (([int]$r.PropagationFlags -band 2) -ne 0) { continue }',
  '    if (([int]$r.FileSystemRights -band $mask) -eq 0) { continue }',
  '    if ($trusted -contains [string]$r.IdentityReference.Value) { continue }',
  '    $n++',
  '  }',
  '  return $n',
  '}',
  '$chain = @(); $d = $dir',
  'while ($d -ne $null) { $chain += $d; $d = $d.Parent }',
  '$reparse = 0',
  'foreach ($c in $chain) { if (($c.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { $reparse++ } }',
  '$targetAcl = [IO.Directory]::GetAccessControl($dir.FullName)',
  '$ownerIsMe = ($targetAcl.GetOwner([Security.Principal.SecurityIdentifier]).Value -eq $me)',
  '$targetWrite = Measure-UntrustedRight $targetAcl 0x500D0156',
  '$ancestorRisk = 0; $ancestorOwners = 0',
  'for ($i = 1; $i -lt $chain.Count; $i++) {',
  '  $a = [IO.Directory]::GetAccessControl($chain[$i].FullName)',
  '  $ancestorRisk += Measure-UntrustedRight $a 0x100D0040',
  '  if (-not ($trustedOwners -contains $a.GetOwner([Security.Principal.SecurityIdentifier]).Value)) { $ancestorOwners++ }',
  '}',
  '$items = 0; $treeReparse = 0; $treeWrite = 0; $truncated = $false',
  '$stack = [Collections.Generic.Stack[IO.DirectoryInfo]]::new(); $stack.Push($dir)',
  'while ($stack.Count -gt 0 -and -not $truncated) {',
  '  $cur = $stack.Pop()',
  '  foreach ($e in $cur.EnumerateFileSystemInfos()) {',
  '    $items++',
  '    if ($items -gt 20000) { $truncated = $true; break }',
  '    if (($e.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { $treeReparse++; continue }',
  '    if ($e -is [IO.DirectoryInfo]) { $acl = [IO.Directory]::GetAccessControl($e.FullName); $stack.Push($e) } else { $acl = [IO.File]::GetAccessControl($e.FullName) }',
  '    if ((Measure-UntrustedRight $acl 0x500D0156) -gt 0) { $treeWrite++ }',
  '  }',
  '}',
  '[pscustomobject]@{ v = 1; driveType = [string]$drive.DriveType; ready = $ready; fileSystem = $format; components = $chain.Count; reparsePoints = $reparse; ownerIsCurrentUser = $ownerIsMe; targetWriteRules = $targetWrite; ancestorReplaceRules = $ancestorRisk; ancestorUntrustedOwners = $ancestorOwners; treeItems = $items; treeReparsePoints = $treeReparse; treeWritableItems = $treeWrite; treeTruncated = $truncated } | Microsoft.PowerShell.Utility\\ConvertTo-Json -Compress',
]);

export const CODE_LOCATION_QUERY_SCRIPT: string = CODE_SCRIPT_LINES.join('\n');
/** Tree scans take longer than the other queries. */
export const CODE_QUERY_TIMEOUT_MS = 30_000;
export const CODE_TREE_MAX_ITEMS = 20_000;

/** Result of the code-location query: counts and fixed tokens only. */
export interface CodeLocationReport {
  readonly driveType: string;
  readonly ready: boolean;
  readonly fileSystem: string;
  /** Directories from the target up to the drive root (inclusive). */
  readonly components: number;
  readonly reparsePoints: number;
  readonly ownerIsCurrentUser: boolean;
  /** Write-type rules on the code folder itself for untrusted principals. */
  readonly targetWriteRules: number;
  /** Rules on ancestors that would let an untrusted principal replace or redirect the path. */
  readonly ancestorReplaceRules: number;
  readonly ancestorUntrustedOwners: number;
  readonly treeItems: number;
  readonly treeReparsePoints: number;
  /** Items below the code folder that an untrusted principal may write. */
  readonly treeWritableItems: number;
  readonly treeTruncated: boolean;
}

/** Fixed executable arguments of the code-location query (Base64 script; nothing interpolated). */
export function codeLocationQueryArguments(): readonly string[] {
  return Object.freeze([
    '-NoLogo', '-NoProfile', '-NonInteractive',
    '-EncodedCommand', Buffer.from(CODE_LOCATION_QUERY_SCRIPT, 'utf16le').toString('base64'),
  ]);
}

/** Parses and strictly validates the code-location query output. Throws STORAGE_REFUSED on anything unexpected. */
export function parseCodeLocationReport(output: string): CodeLocationReport {
  let data: unknown;
  try {
    data = JSON.parse(output.replace(/^﻿/, '').trim());
  } catch {
    throw storageUnverified('query-output-malformed');
  }
  const keys = ['v', 'driveType', 'ready', 'fileSystem', 'components', 'reparsePoints', 'ownerIsCurrentUser', 'targetWriteRules',
    'ancestorReplaceRules', 'ancestorUntrustedOwners', 'treeItems', 'treeReparsePoints', 'treeWritableItems', 'treeTruncated'];
  if (!isObj(data) || data.v !== 1 || Object.keys(data).length !== keys.length || !keys.every((k) => k in data)) {
    throw storageUnverified('query-output-malformed');
  }
  const token = (v: unknown) => {
    if (typeof v !== 'string' || !/^[A-Za-z0-9]{0,32}$/.test(v)) throw storageUnverified('query-output-malformed');
    return v;
  };
  const count = (v: unknown, max: number) => {
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > max) throw storageUnverified('query-output-malformed');
    return v;
  };
  const flag = (v: unknown) => {
    if (typeof v !== 'boolean') throw storageUnverified('query-output-malformed');
    return v;
  };
  const report: CodeLocationReport = Object.freeze({
    driveType: token(data.driveType),
    ready: flag(data.ready),
    fileSystem: token(data.fileSystem),
    components: count(data.components, 4096),
    reparsePoints: count(data.reparsePoints, 4096),
    ownerIsCurrentUser: flag(data.ownerIsCurrentUser),
    targetWriteRules: count(data.targetWriteRules, 4096),
    ancestorReplaceRules: count(data.ancestorReplaceRules, 4096),
    ancestorUntrustedOwners: count(data.ancestorUntrustedOwners, 4096),
    treeItems: count(data.treeItems, CODE_TREE_MAX_ITEMS + 1),
    treeReparsePoints: count(data.treeReparsePoints, CODE_TREE_MAX_ITEMS + 1),
    treeWritableItems: count(data.treeWritableItems, CODE_TREE_MAX_ITEMS + 1),
    treeTruncated: flag(data.treeTruncated),
  });
  if (report.components < 1 || report.reparsePoints > report.components || report.ancestorUntrustedOwners >= report.components ||
    report.treeReparsePoints > report.treeItems || report.treeWritableItems > report.treeItems) {
    throw storageUnverified('query-output-malformed');
  }
  return report;
}

/** Runs the fixed code-location query for one existing directory. Every failure is STORAGE_REFUSED with a fixed check. */
export async function queryWindowsCodeLocation(target: string, options: QueryOptions = {}): Promise<CodeLocationReport> {
  if (options.signal?.aborted === true) throw abortError(options.signal);
  if (process.platform !== 'win32' && options.spawnProcess === undefined) throw storageUnverified('unsupported-platform');
  const spawnOptions = storageQuerySpawnOptions(target); // validates the target before anything starts
  const spawnDefault = () => spawn(powershellPath(), [...codeLocationQueryArguments()], { ...spawnOptions, stdio: [...spawnOptions.stdio] });
  return parseCodeLocationReport(await runFixedQuery({ timeoutMs: CODE_QUERY_TIMEOUT_MS, ...options }, spawnDefault, storageUnverified));
}

// Snapshot store (Stage 1C-5, plan §8/§9): the storage boundary. The ONLY
// production module that imports node:fs (and node:crypto, for SHA-256 and
// random identifiers); enforced by the production-safety test.
//
// Guarantees and their limits (DECISIONS D-037..D-040, LIMITATIONS L32..L37):
//   - Every path is generated (storagePaths.ts) and contained in the data root.
//     Every existing component from the root down is lstat-ed: symbolic links,
//     junctions (reported by Node as links) and directories whose
//     realpath.native differs from their lexical path are refused. Other
//     reparse-point types Node cannot distinguish remain a limitation.
//   - Files are created only with exclusive flags ('wx'); nothing is opened for
//     writing, truncated or replaced. Renames happen only to names verified
//     absent, inside this run's fresh private directory, and once for
//     publication.
//   - Publication: the run's private staging directory (PDF + manifest, both
//     flushed and closed) is renamed in ONE operation to
//     snapshots/<docKey>/<snapshotId>/. Verified on this system (TESTING §16):
//     renaming a directory onto an existing directory fails (EPERM) on
//     Windows, so cooperating commands and accidental collisions cannot
//     replace a snapshot; renaming a directory onto an existing FILE replaces
//     that file, so the destination is checked immediately before the rename
//     and its random name exists only in memory until then (residual race
//     only against a same-user local process, the L19e trust boundary).
//   - Directory entries cannot be flushed on Windows through Node: after a
//     power loss a completed publication may be lost or incomplete. No
//     power-loss guarantee is claimed; such states are reported as leftovers.
//   - Nothing is ever deleted, moved, repaired, rotated or quarantined except
//     this run's own staging directory (its known files, then the empty
//     directory; never recursively) and this run's own lock file.
//   - Retention: at most 20 snapshot directories per document (any state) and
//     1 GiB total usage (snapshots + staging, including incomplete and corrupt
//     data), measured by a bounded walk; free disk space must be at least the
//     size cap + 1 GiB.
//   - Production storage (the real data directory) is NOT enabled: only test
//     roots inside the system temporary directory, and only inside the Node.js
//     test runner. Stage 1C-6 adds the production root DERIVATION (from this
//     module's own location) and a READ-ONLY verification of it; nothing here
//     creates the data directory, and permissions are never changed.
//   - Stage 1C-6 also reads the export allowlist from its fixed location below
//     the data root (bounded, strict, never created or modified here).

import fs from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BridgeError, abortError } from '../errors.ts';
import { isTestRunnerContext } from '../safety/networkGuard.ts';
import { queryWindowsStorage } from '../device/windowsRouteQuery.ts';
import type { QueryOptions, StorageLocationReport } from '../device/windowsRouteQuery.ts';
import {
  ALLOWLIST_FILE,
  CONFIG_DIR,
  DOC_KEY,
  MANIFEST_FILE,
  MANIFEST_PART_FILE,
  PDF_FILE,
  PDF_PART_FILE,
  RUN_ID,
  SNAPSHOT_ID,
  STAGING_FILE_NAMES,
  allowlistPath,
  checkRootPath,
  componentChain,
  dataRootFor,
  docDir,
  docKeyFromDigest,
  fileIn,
  hasKnownSyncComponent,
  isStrictlyInside,
  isUnderAnyRoot,
  localAppDataFor,
  lockPath,
  NATIVE_ARCHIVE_FILE,
  NATIVE_MANIFEST_FILE,
  nativeCaptureDir,
  nativeFileIn,
  nativeRootFor,
  samePath,
  snapshotDir,
  snapshotIdFor,
  snapshotsRoot,
  stagingDir,
  stagingRoot,
} from './storagePaths.ts';
import { MANIFEST_MAX_BYTES, parseManifest, serializeManifest } from './manifest.ts';
import type { ManifestV1 } from './manifest.ts';
import { HEAD_WINDOW, TAIL_WINDOW, XREF_WINDOW, parseStartxref, validatePdfFormat } from '../export/pdfFormat.ts';
import type { PdfFormatResult } from '../export/pdfFormat.ts';

const fsp = fs.promises;

export const MAX_SNAPSHOTS_PER_DOCUMENT = 20;
export const MAX_TOTAL_USAGE_BYTES = 1024 * 1024 * 1024;
export const FREE_SPACE_MARGIN_BYTES = 1024 * 1024 * 1024;
export const MAX_WALK_ENTRIES = 10_000;
const LOCK_MAX_BYTES = 1024;

// ---- errors ----------------------------------------------------------------

function refused(reason: string, extra: Record<string, number | string> = {}): BridgeError {
  return new BridgeError('STORAGE_REFUSED', `Storage refused: ${reason}`, { reason, ...extra });
}

const SAFE_FS_CODE = /^E[A-Z]{2,15}$/;

function storageError(phase: string, err?: unknown): BridgeError {
  if (err instanceof BridgeError) return err;
  const reason = (err as { storageReason?: unknown } | null)?.storageReason;
  if (typeof reason === 'string') return refused(reason); // from storagePaths
  const code = (err as { code?: unknown } | null)?.code;
  const details: Record<string, string> = { phase };
  if (typeof code === 'string' && SAFE_FS_CODE.test(code)) details.fsCode = code; // never a path or message
  return new BridgeError('STORAGE_ERROR', `Storage operation failed (${phase})`, details);
}

function codeOf(err: unknown): string | undefined {
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : undefined;
}

// ---- store -----------------------------------------------------------------

/** Test-only fault injection (accepted only inside the Node.js test runner). */
export interface StorageTestHooks {
  /** Runs after the final destination check, immediately before the publication rename. */
  readonly beforePublishRename?: (destination: string) => void | Promise<void>;
  /** Runs after the manifest was written in staging (e.g. to cancel just before publication). */
  readonly afterManifest?: () => void;
  /** The sink fails with a simulated disk error once this many bytes were written. */
  readonly failWriteAtBytes?: number;
  /** Replaces the measured free disk space. */
  readonly freeBytes?: number;
  /** Lowers the walk-entry bound (tests only; never raises it). */
  readonly maxWalkEntries?: number;
  /** Simulates a failure while the new lock file is written (recovery tests). */
  readonly failLockWrite?: boolean;
  /** Runs right after this run's staging directory was created (recovery tests; may throw). */
  readonly afterStagingMkdir?: () => void | Promise<void>;
}

export interface StoreOptions {
  /** Test runner only: a data root strictly inside the system temporary directory. */
  readonly testRoot?: string;
  readonly testHooks?: StorageTestHooks;
}

/** Opaque store handle. */
export interface SnapshotStore {
  readonly __snapshotStoreBrand?: never;
}

interface StoreState {
  readonly root: string;
  readonly hooks: StorageTestHooks;
}

const stores = new WeakMap<object, StoreState>();

function stateOf(store: SnapshotStore): StoreState {
  const state = typeof store === 'object' && store !== null ? stores.get(store) : undefined;
  if (state === undefined) throw refused('invalid store');
  return state;
}

/** Sync-client roots known from the environment (OneDrive only; others cannot be detected). Exported for the native capture (E3e). */
export function syncRoots(): string[] {
  const roots: string[] = [];
  for (const name of ['OneDrive', 'OneDriveConsumer', 'OneDriveCommercial']) {
    const value = process.env[name];
    if (typeof value === 'string' && path.win32.isAbsolute(value)) roots.push(value);
  }
  return roots;
}

/**
 * Checks every EXISTING component from the root down to `target`: no symbolic
 * link or junction, directories only above the target, and realpath.native of
 * each directory equal to its lexical path. Stops at the first missing component.
 * The root's own realpath check also covers links above the root.
 */
async function checkChain(root: string, target: string, finalKind: 'file' | 'directory' | 'any'): Promise<'exists' | 'missing'> {
  let chain: readonly string[];
  try {
    chain = componentChain(root, target);
  } catch (err) {
    throw storageError('path-check', err);
  }
  for (let i = 0; i < chain.length; i++) {
    const current = chain[i]!;
    let stat: fs.Stats;
    try {
      stat = await fsp.lstat(current);
    } catch (err) {
      if (codeOf(err) === 'ENOENT' && i > 0) return 'missing';
      throw storageError('path-check', err);
    }
    if (stat.isSymbolicLink()) throw refused('reparse point in storage path');
    const last = i === chain.length - 1;
    if (!last || finalKind === 'directory') {
      if (!stat.isDirectory()) throw refused('unexpected entry in storage path');
    } else if (finalKind === 'file' && !stat.isFile()) {
      throw refused('unexpected entry in storage path');
    }
    if (stat.isDirectory()) {
      let real: string;
      try {
        real = await fsp.realpath(current); // libuv realpath: the native (final path) resolution
      } catch (err) {
        throw storageError('path-check', err);
      }
      if (!samePath(real, current)) throw refused('storage path is redirected');
    }
  }
  return 'exists';
}

/**
 * Opens the store. Stage 1C-5: production storage is not enabled; only a
 * test root (inside the system temporary directory, inside the test runner).
 */
export async function openSnapshotStore(options: StoreOptions = {}): Promise<SnapshotStore> {
  if (options.testRoot === undefined) throw refused('production storage is not enabled in this stage');
  if (!isTestRunnerContext()) throw refused('test storage roots are only available to the test runner');
  if (process.platform !== 'win32') throw refused('unsupported platform');
  let root: string;
  try {
    root = checkRootPath(options.testRoot);
  } catch (err) {
    throw storageError('open', err);
  }
  const temp = fs.realpathSync.native(os.tmpdir());
  if (!isStrictlyInside(temp, root)) throw refused('test root must be inside the temporary directory');
  if (overlapsProductionProject(root)) throw refused('test root must not overlap the project directory');
  return openStoreAt(root, Object.freeze({ ...(options.testHooks ?? {}) }));
}

/** Shared by test and production roots: sync-folder refusal, chain check, handle. Creates nothing. */
async function openStoreAt(root: string, hooks: StorageTestHooks): Promise<SnapshotStore> {
  if (isUnderAnyRoot(root, syncRoots())) throw refused('data root is inside a synchronized folder');
  if ((await checkChain(root, root, 'directory')) !== 'exists') throw refused('data root missing');
  const store: SnapshotStore = Object.freeze(Object.create(null) as SnapshotStore);
  stores.set(store, { root, hooks });
  return store;
}

// ---- production storage (B2; ACTIVATED 2026-12-14, owner-authorized) -------

/**
 * STAGE GATE for production storage. Activation is a reviewed one-line change
 * after the owner approves the activation plan (docs/B1-B2-DEVICE-BATCH.md).
 * Even when true, production storage opens only through
 * safety/productionGate.ts with a fresh verification issued by the REAL
 * storage query (see openProductionSnapshotStore).
 */
export const PRODUCTION_STORAGE_ENABLED: boolean = true;

/** Verifications issued by the real query with verdict ok and an existing data root, with their time. */
const productionVerifications = new WeakMap<object, number>();
/** A verification older than this is stale and must be repeated. */
export const PRODUCTION_VERIFICATION_MAX_AGE_MS = 60_000;

/**
 * Opens the production store. Refused while PRODUCTION_STORAGE_ENABLED is
 * false. Otherwise requires `verification` to be a genuine result of
 * verifyProductionStorageRoot() made with the real Windows query (never an
 * injected one), with verdict ok, an existing data root and age at most
 * PRODUCTION_VERIFICATION_MAX_AGE_MS; each verification opens one store at
 * most. The path chain is checked again here. No test hooks; creates nothing.
 */
export async function openProductionSnapshotStore(verification: StorageRootVerification): Promise<SnapshotStore> {
  if (!PRODUCTION_STORAGE_ENABLED) throw refused('production storage is not enabled in this stage');
  if (process.platform !== 'win32') throw refused('unsupported platform');
  const issued = typeof verification === 'object' && verification !== null ? productionVerifications.get(verification) : undefined;
  if (issued === undefined) throw refused('production storage needs a verification by the real storage query');
  productionVerifications.delete(verification); // single use
  const age = Date.now() - issued;
  if (!(age >= 0 && age <= PRODUCTION_VERIFICATION_MAX_AGE_MS)) throw refused('storage verification is stale');
  let root: string;
  try {
    root = checkRootPath(productionDataRoot());
  } catch (err) {
    throw storageError('open', err);
  }
  return openStoreAt(root, Object.freeze({}));
}

// ---- inspection (report only; never deletes, moves or repairs) --------------

export interface DocumentUsage {
  readonly snapshotDirs: number;
  readonly validSnapshots: number;
  readonly corrupt: number;
  /** Document identifiers named by valid manifests in this directory. */
  readonly docIds: ReadonlySet<string>;
  /** sha256 -> earliest snapshotId (valid manifests only). */
  readonly hashes: ReadonlyMap<string, string>;
}

export interface StorageReport {
  readonly usageBytes: number;
  readonly entries: number;
  readonly snapshots: number;
  readonly corrupt: number;
  readonly stagingLeftovers: number;
  readonly partFiles: number;
  readonly lockPresent: boolean;
  /** Links, junctions, hard-linked files and unexpected entries. */
  readonly anomalies: number;
  readonly byDocKey: ReadonlyMap<string, DocumentUsage>;
}

interface WalkState {
  entries: number;
  usage: number;
  anomalies: number;
  partFiles: number;
  readonly limit: number;
}

function countEntry(state: WalkState): void {
  state.entries += 1;
  if (state.entries > state.limit) throw refused('too many entries in the data directory', { maxEntries: state.limit });
}

/** Sums file sizes below `dir` (bounded depth and entries); counts anomalies. */
async function walk(dir: string, depth: number, state: WalkState): Promise<void> {
  let names: string[];
  try {
    names = await fsp.readdir(dir);
  } catch (err) {
    throw storageError('inspect', err);
  }
  for (const name of names) {
    countEntry(state);
    const full = path.win32.join(dir, name);
    let stat: fs.Stats;
    try {
      stat = await fsp.lstat(full);
    } catch (err) {
      throw storageError('inspect', err);
    }
    if (stat.isSymbolicLink()) {
      state.anomalies += 1;
    } else if (stat.isDirectory()) {
      if (depth <= 0) state.anomalies += 1;
      else await walk(full, depth - 1, state);
    } else if (stat.isFile()) {
      state.usage += stat.size;
      if (stat.nlink > 1) state.anomalies += 1;
      if (name.endsWith('.part')) state.partFiles += 1;
    } else {
      state.anomalies += 1;
    }
  }
}

async function readSmallFile(file: string, maxBytes: number): Promise<Uint8Array | null> {
  let stat: fs.Stats;
  try {
    stat = await fsp.lstat(file);
  } catch {
    return null;
  }
  if (!stat.isFile() || stat.size > maxBytes || stat.nlink > 1) return null;
  const handle = await fsp.open(file, 'r');
  try {
    const buffer = Buffer.alloc(stat.size);
    let read = 0;
    while (read < stat.size) {
      const { bytesRead } = await handle.read(buffer, read, stat.size - read, read);
      if (bytesRead === 0) break;
      read += bytesRead;
    }
    return read === stat.size ? new Uint8Array(buffer.buffer, buffer.byteOffset, read) : null;
  } finally {
    await handle.close();
  }
}

/** A snapshot directory is valid when it holds exactly a schema-1 manifest and a PDF of the recorded size. */
async function inspectSnapshot(dir: string, docKey: string, snapshotId: string): Promise<ManifestV1 | null> {
  let names: string[];
  try {
    names = (await fsp.readdir(dir)).sort();
  } catch {
    return null;
  }
  if (names.length !== 2 || names[0] !== PDF_FILE || names[1] !== MANIFEST_FILE) return null;
  const bytes = await readSmallFile(path.win32.join(dir, MANIFEST_FILE), MANIFEST_MAX_BYTES).catch(() => null);
  const manifest = bytes === null ? null : parseManifest(bytes);
  if (manifest === null || manifest.snapshotId !== snapshotId || docKeyFor(manifest.docId) !== docKey) return null;
  try {
    const pdf = await fsp.lstat(path.win32.join(dir, PDF_FILE));
    if (!pdf.isFile() || pdf.size !== manifest.bytes) return null;
  } catch {
    return null;
  }
  return manifest;
}

export function docKeyFor(docIdValue: string): string {
  return docKeyFromDigest(createHash('sha256').update(docIdValue, 'utf8').digest('hex'));
}

async function exists(p: string): Promise<boolean> {
  try {
    await fsp.lstat(p);
    return true;
  } catch (err) {
    if (codeOf(err) === 'ENOENT') return false;
    throw storageError('inspect', err);
  }
}

/** Reports the state of the data root. Never deletes, moves, repairs or quarantines anything. */
export async function inspectStorage(store: SnapshotStore): Promise<StorageReport> {
  const { root, hooks } = stateOf(store);
  await checkChain(root, root, 'directory');
  const limit = Math.min(MAX_WALK_ENTRIES, hooks.maxWalkEntries ?? MAX_WALK_ENTRIES);
  const state: WalkState = { entries: 0, usage: 0, anomalies: 0, partFiles: 0, limit };
  let names: string[];
  try {
    names = await fsp.readdir(root);
  } catch (err) {
    throw storageError('inspect', err);
  }
  // Stage 1C-6: the configuration directory (the export allowlist's fixed location) is
  // expected, but strictly: a real directory holding nothing except the allowlist file.
  const known = new Set(['staging', 'snapshots', 'export.lock', CONFIG_DIR]);
  for (const name of names) if (!known.has(name)) state.anomalies += 1;
  const allowlistFile = allowlistPath(root);
  const configDir = path.win32.dirname(allowlistFile);
  if (names.includes(CONFIG_DIR)) {
    if ((await checkChain(root, configDir, 'directory')) === 'exists') {
      for (const name of await fsp.readdir(configDir)) {
        countEntry(state);
        const stat = await fsp.lstat(path.win32.join(configDir, name));
        if (name !== ALLOWLIST_FILE || !stat.isFile()) state.anomalies += 1;
        if (stat.isFile()) state.usage += stat.size;
      }
    } else {
      state.anomalies += 1;
    }
  }

  let stagingLeftovers = 0;
  const staging = stagingRoot(root);
  if ((await exists(staging)) && (await checkChain(root, staging, 'directory')) === 'exists') {
    for (const name of await fsp.readdir(staging)) {
      countEntry(state);
      const full = path.win32.join(staging, name);
      const stat = await fsp.lstat(full);
      if (!stat.isDirectory() || stat.isSymbolicLink() || !RUN_ID.test(name)) state.anomalies += 1;
      else stagingLeftovers += 1;
      if (stat.isDirectory() && !stat.isSymbolicLink()) await walk(full, 0, state);
      else if (stat.isFile()) state.usage += stat.size;
    }
  }

  const byDocKey = new Map<string, DocumentUsage>();
  let snapshots = 0;
  let corrupt = 0;
  const snapRoot = snapshotsRoot(root);
  if ((await exists(snapRoot)) && (await checkChain(root, snapRoot, 'directory')) === 'exists') {
    for (const key of await fsp.readdir(snapRoot)) {
      countEntry(state);
      const keyDir = path.win32.join(snapRoot, key);
      const keyStat = await fsp.lstat(keyDir);
      if (!keyStat.isDirectory() || keyStat.isSymbolicLink() || !DOC_KEY.test(key)) {
        state.anomalies += 1;
        if (keyStat.isFile()) state.usage += keyStat.size;
        continue;
      }
      let snapshotDirs = 0;
      let valid = 0;
      let bad = 0;
      const docIds = new Set<string>();
      const hashes = new Map<string, string>();
      for (const id of (await fsp.readdir(keyDir)).sort()) {
        countEntry(state);
        const dir = path.win32.join(keyDir, id);
        const stat = await fsp.lstat(dir);
        if (!stat.isDirectory() || stat.isSymbolicLink()) {
          state.anomalies += 1;
          if (stat.isFile()) state.usage += stat.size;
          continue;
        }
        snapshotDirs += 1;
        await walk(dir, 0, state);
        const manifest = SNAPSHOT_ID.test(id) ? await inspectSnapshot(dir, key, id) : null;
        if (manifest === null) {
          bad += 1;
        } else {
          valid += 1;
          docIds.add(manifest.docId);
          if (!hashes.has(manifest.sha256)) hashes.set(manifest.sha256, manifest.snapshotId);
        }
      }
      snapshots += valid;
      corrupt += bad;
      byDocKey.set(key, Object.freeze({ snapshotDirs, validSnapshots: valid, corrupt: bad, docIds, hashes }));
    }
  }

  const lock = lockPath(root);
  const lockPresent = await exists(lock);
  if (lockPresent) {
    const stat = await fsp.lstat(lock);
    if (stat.isFile()) state.usage += stat.size;
  }
  return Object.freeze({
    usageBytes: state.usage,
    entries: state.entries,
    snapshots,
    corrupt,
    stagingLeftovers,
    partFiles: state.partFiles,
    lockPresent,
    anomalies: state.anomalies,
    byDocKey,
  });
}

// ---- preflight ---------------------------------------------------------------

export interface ExportPreflight {
  readonly docKey: string;
  readonly maxBytes: number;
  /** sha256 -> earliest snapshotId of this document. */
  readonly earlierHashes: ReadonlyMap<string, string>;
  readonly report: StorageReport;
}

/**
 * Storage checks for one export, without any tablet request: no export lock
 * present, no anomalies, document-directory mapping consistent, retention and
 * usage limits, free disk space. Stale locks and leftovers are reported, never
 * broken, removed or moved.
 */
export async function preflightExport(store: SnapshotStore, docIdValue: string, maxBytes: number): Promise<ExportPreflight> {
  const state = stateOf(store);
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw new RangeError('maxBytes must be a positive integer');
  const report = await inspectStorage(store);
  if (report.lockPresent) throw refused('export lock present (another export, or a stale lock: reported, never broken)');
  if (report.anomalies > 0) throw refused('unexpected entries in the data directory', { anomalies: report.anomalies });
  const docKey = docKeyFor(docIdValue);
  const usage = report.byDocKey.get(docKey);
  if (usage !== undefined) {
    if ([...usage.docIds].some((id) => id !== docIdValue)) throw refused('document directory belongs to another document');
    if (usage.corrupt > 0) throw refused('unverifiable snapshot in this document directory', { corrupt: usage.corrupt });
    if (usage.snapshotDirs >= MAX_SNAPSHOTS_PER_DOCUMENT) {
      throw refused('snapshot limit reached for this document', { maxSnapshots: MAX_SNAPSHOTS_PER_DOCUMENT });
    }
  }
  if (report.usageBytes + maxBytes + MANIFEST_MAX_BYTES > MAX_TOTAL_USAGE_BYTES) {
    throw refused('storage usage limit would be exceeded', { maxBytes: MAX_TOTAL_USAGE_BYTES });
  }
  let free: number;
  if (state.hooks.freeBytes !== undefined) {
    free = state.hooks.freeBytes;
  } else {
    try {
      const stats = await fsp.statfs(state.root);
      free = Number(stats.bavail) * Number(stats.bsize);
    } catch (err) {
      throw storageError('free-space', err);
    }
  }
  if (!(free >= maxBytes + FREE_SPACE_MARGIN_BYTES)) throw refused('not enough free disk space');
  return Object.freeze({ docKey, maxBytes, earlierHashes: usage?.hashes ?? new Map(), report });
}

// ---- lock ---------------------------------------------------------------------

export interface ExportLock {
  readonly __exportLockBrand?: never;
}

interface LockState {
  readonly store: SnapshotStore;
  readonly runId: string;
  released: boolean;
}

const locks = new WeakMap<object, LockState>();

function lockState(lock: ExportLock): LockState {
  const state = typeof lock === 'object' && lock !== null ? locks.get(lock) : undefined;
  if (state === undefined) throw refused('invalid lock');
  return state;
}

/** One export at a time: creates export.lock exclusively. An existing lock is reported, never broken. */
export async function acquireExportLock(store: SnapshotStore): Promise<ExportLock> {
  const { root, hooks } = stateOf(store);
  const file = lockPath(root);
  await checkChain(root, path.win32.dirname(file), 'directory');
  const runId = randomBytes(16).toString('hex');
  let handle: fs.promises.FileHandle;
  try {
    handle = await fsp.open(file, 'wx');
  } catch (err) {
    if (codeOf(err) === 'EEXIST') throw refused('export lock present (another export, or a stale lock: reported, never broken)');
    throw storageError('lock', err);
  }
  // Agent 1 recovery fix: a lock file this run created exclusively but could
  // not complete is removed again, so a failed write (e.g. a full disk) never
  // leaves a lock that blocks every later export. Only this run's own file is
  // touched (created with 'wx' a moment ago); any other lock is never broken.
  try {
    if (hooks.failLockWrite === true) throw Object.assign(new Error('simulated'), { code: 'ENOSPC' });
    await handle.writeFile(`${JSON.stringify({ schema: 1, runId, createdAt: new Date().toISOString() })}\n`);
    await handle.sync();
  } catch (err) {
    await handle.close().catch(() => undefined);
    await fsp.unlink(file).catch(() => undefined); // if this fails too, inspection reports the lock
    throw storageError('lock', err);
  }
  await handle.close();
  const lock: ExportLock = Object.freeze(Object.create(null) as ExportLock);
  locks.set(lock, { store, runId, released: false });
  return lock;
}

/** Removes this run's lock file, only if it still names this run. Returns false if it was left in place. */
export async function releaseExportLock(lock: ExportLock): Promise<boolean> {
  const state = lockState(lock);
  if (state.released) return true;
  const { root } = stateOf(state.store);
  const file = lockPath(root);
  const bytes = await readSmallFile(file, LOCK_MAX_BYTES).catch(() => null);
  let owner: unknown = null;
  try {
    owner = bytes === null ? null : (JSON.parse(new TextDecoder().decode(bytes)) as { runId?: unknown }).runId;
  } catch {
    owner = null;
  }
  if (owner !== state.runId) return false; // not ours (or unreadable): reported by inspection, never removed
  await fsp.unlink(file);
  state.released = true;
  return true;
}

// ---- staging -------------------------------------------------------------------

export interface StagedPdf {
  readonly bytes: number;
  readonly sha256: string;
}

export interface Staging {
  /** The sink for the download (backpressure: one chunk at a time). */
  readonly sink: { write(chunk: Uint8Array): Promise<void> };
  readonly snapshotId: string;
}

interface StagingState {
  readonly store: SnapshotStore;
  readonly lock: ExportLock;
  readonly preflight: ExportPreflight;
  readonly dir: string;
  readonly signal: AbortSignal;
  readonly limit: number;
  readonly hash: ReturnType<typeof createHash>;
  handle: fs.promises.FileHandle | null;
  pending: Promise<void> | null;
  bytes: number;
  phase: 'receiving' | 'pdf-complete' | 'manifest-complete' | 'published' | 'discarded' | 'failed';
  digest: string | null;
}

const stagings = new WeakMap<object, StagingState>();

function stagingState(staging: Staging): StagingState {
  const state = typeof staging === 'object' && staging !== null ? stagings.get(staging) : undefined;
  if (state === undefined) throw refused('invalid staging');
  return state;
}

async function ensureDir(root: string, dir: string): Promise<void> {
  if ((await checkChain(root, dir, 'directory')) === 'exists') return;
  try {
    await fsp.mkdir(dir); // non-recursive: the parent was checked above
  } catch (err) {
    if (codeOf(err) !== 'EEXIST') throw storageError('mkdir', err);
  }
  if ((await checkChain(root, dir, 'directory')) !== 'exists') throw refused('directory vanished');
}

/**
 * Creates this run's private staging directory (exclusively) and the PDF part
 * file ('wx'). Re-checks the limits under the lock first (cooperating
 * commands cannot interleave between preflight and staging).
 */
export async function beginStaging(
  store: SnapshotStore,
  lock: ExportLock,
  preflight: ExportPreflight,
  signal: AbortSignal,
): Promise<Staging> {
  const { root, hooks } = stateOf(store);
  const lockInfo = lockState(lock);
  if (lockInfo.store !== store || lockInfo.released) throw refused('lock does not belong to this store');
  if (signal.aborted) throw abortError(signal);
  const usage = await inspectStorage(store);
  if (usage.usageBytes + preflight.maxBytes + MANIFEST_MAX_BYTES > MAX_TOTAL_USAGE_BYTES) {
    throw refused('storage usage limit would be exceeded', { maxBytes: MAX_TOTAL_USAGE_BYTES });
  }
  if ((usage.byDocKey.get(preflight.docKey)?.snapshotDirs ?? 0) >= MAX_SNAPSHOTS_PER_DOCUMENT) {
    throw refused('snapshot limit reached for this document', { maxSnapshots: MAX_SNAPSHOTS_PER_DOCUMENT });
  }
  await ensureDir(root, stagingRoot(root));
  const dir = stagingDir(root, lockInfo.runId);
  try {
    await fsp.mkdir(dir); // exclusive: fails if it exists
  } catch (err) {
    if (codeOf(err) === 'EEXIST') throw refused('staging directory exists');
    throw storageError('staging', err);
  }
  // Agent 1 recovery fix: if the new directory fails its check, remove it again
  // (rmdir is non-recursive: only while still empty) instead of leaving it behind.
  try {
    if (hooks.afterStagingMkdir !== undefined) await hooks.afterStagingMkdir();
    await checkChain(root, dir, 'directory');
  } catch (err) {
    await fsp.rmdir(dir).catch(() => undefined);
    throw storageError('staging', err); // passes a BridgeError through unchanged
  }
  const snapshotId = snapshotIdFor(new Date(), randomBytes(8).toString('hex'));
  const state: StagingState = {
    store,
    lock,
    preflight,
    dir,
    signal,
    limit: preflight.maxBytes,
    hash: createHash('sha256'),
    handle: null,
    pending: null,
    bytes: 0,
    phase: 'receiving',
    digest: null,
  };
  try {
    state.handle = await fsp.open(fileIn(dir, PDF_PART_FILE), 'wx');
  } catch (err) {
    state.phase = 'failed';
    const staging = Object.freeze({ sink: { write: async () => undefined }, snapshotId });
    stagings.set(staging, state);
    await discardStaging(staging);
    throw storageError('staging', err);
  }

  const writeChunk = async (chunk: Uint8Array): Promise<void> => {
    if (state.phase !== 'receiving' || state.handle === null) throw storageError('write');
    if (signal.aborted) throw abortError(signal);
    if (!(chunk instanceof Uint8Array)) throw new TypeError('chunk must be a Uint8Array');
    if (state.bytes + chunk.byteLength > state.limit) {
      throw new BridgeError('TOO_LARGE', `Response exceeded the ${state.limit}-byte limit`, { maxBytes: state.limit });
    }
    if (hooks.failWriteAtBytes !== undefined && state.bytes + chunk.byteLength >= hooks.failWriteAtBytes) {
      throw storageError('write', Object.assign(new Error('simulated'), { code: 'ENOSPC' }));
    }
    let offset = 0;
    while (offset < chunk.byteLength) {
      const { bytesWritten } = await state.handle.write(chunk, offset, chunk.byteLength - offset, state.bytes + offset);
      if (bytesWritten <= 0) throw storageError('write');
      offset += bytesWritten;
    }
    state.hash.update(chunk);
    state.bytes += chunk.byteLength;
  };
  const sink = Object.freeze({
    write(chunk: Uint8Array): Promise<void> {
      if (state.pending !== null) return Promise.reject(storageError('write')); // one chunk at a time
      const run = writeChunk(chunk).then(
        () => { state.pending = null; },
        (err: unknown) => {
          state.pending = null;
          state.phase = 'failed';
          throw err instanceof BridgeError || err instanceof TypeError ? err : storageError('write', err);
        },
      );
      state.pending = run.catch(() => undefined);
      return run;
    },
  });
  const staging: Staging = Object.freeze({ sink, snapshotId });
  stagings.set(staging, state);
  return staging;
}

async function closeHandle(state: StagingState): Promise<void> {
  if (state.pending !== null) await state.pending;
  const handle = state.handle;
  state.handle = null;
  if (handle !== null) await handle.close().catch(() => undefined);
}

async function renameToAbsent(root: string, from: string, to: string): Promise<void> {
  if ((await checkChain(root, to, 'any')) !== 'missing') throw refused('destination exists');
  try {
    await fsp.rename(from, to);
  } catch (err) {
    throw storageError('rename', err);
  }
}

/** Flushes and closes the PDF, renames it inside the private directory. */
export async function finishStagedPdf(staging: Staging): Promise<StagedPdf> {
  const state = stagingState(staging);
  const { root } = stateOf(state.store);
  if (state.phase !== 'receiving' || state.handle === null) throw storageError('finish');
  if (state.pending !== null) await state.pending;
  try {
    await state.handle.sync(); // FlushFileBuffers: file data only
  } catch (err) {
    state.phase = 'failed';
    throw storageError('flush', err);
  }
  await closeHandle(state);
  const part = fileIn(state.dir, PDF_PART_FILE);
  const stat = await fsp.lstat(part).catch((err: unknown) => { throw storageError('finish', err); });
  if (!stat.isFile() || stat.nlink !== 1 || stat.size !== state.bytes) {
    state.phase = 'failed';
    throw refused('staged file changed');
  }
  await renameToAbsent(root, part, fileIn(state.dir, PDF_FILE));
  state.digest = state.hash.digest('hex');
  state.phase = 'pdf-complete';
  return Object.freeze({ bytes: state.bytes, sha256: state.digest });
}

/** Reads the bounded windows of the staged PDF and runs basic PDF format validation. */
export async function validateStagedPdf(staging: Staging): Promise<PdfFormatResult> {
  const state = stagingState(staging);
  if (state.phase !== 'pdf-complete') throw storageError('validate');
  const file = fileIn(state.dir, PDF_FILE);
  const handle = await fsp.open(file, 'r').catch((err: unknown) => { throw storageError('validate', err); });
  try {
    const stat = await handle.stat();
    const size = stat.size;
    if (size !== state.bytes) throw refused('staged file changed');
    const readAt = async (position: number, length: number): Promise<Uint8Array> => {
      const buffer = Buffer.alloc(length);
      let read = 0;
      while (read < length) {
        const { bytesRead } = await handle.read(buffer, read, length - read, position + read);
        if (bytesRead === 0) break;
        read += bytesRead;
      }
      return new Uint8Array(buffer.buffer, buffer.byteOffset, read);
    };
    const head = await readAt(0, Math.min(size, HEAD_WINDOW));
    const tailLength = Math.min(size, TAIL_WINDOW);
    const tail = await readAt(size - tailLength, tailLength);
    const offset = parseStartxref(tail, size);
    const xref = offset === null ? null : await readAt(offset, Math.min(XREF_WINDOW, size - offset));
    return validatePdfFormat({ size, head, tail, xref, maxBytes: state.limit });
  } finally {
    await handle.close();
  }
}

/** Writes the manifest exclusively, flushes, closes and renames it inside the private directory. */
export async function writeStagedManifest(staging: Staging, manifest: ManifestV1): Promise<void> {
  const state = stagingState(staging);
  const { root } = stateOf(state.store);
  if (state.phase !== 'pdf-complete') throw storageError('manifest');
  if (manifest.snapshotId !== staging.snapshotId || manifest.bytes !== state.bytes || manifest.sha256 !== state.digest) {
    throw refused('manifest does not match the staged file');
  }
  if (docKeyFor(manifest.docId) !== state.preflight.docKey) throw refused('manifest does not match the document directory');
  const bytes = serializeManifest(manifest);
  const part = fileIn(state.dir, MANIFEST_PART_FILE);
  let handle: fs.promises.FileHandle;
  try {
    handle = await fsp.open(part, 'wx');
  } catch (err) {
    throw storageError('manifest', err);
  }
  try {
    await handle.writeFile(bytes);
    await handle.sync();
  } catch (err) {
    throw storageError('manifest', err);
  } finally {
    await handle.close();
  }
  await renameToAbsent(root, part, fileIn(state.dir, MANIFEST_FILE));
  state.phase = 'manifest-complete';
  stateOf(state.store).hooks.afterManifest?.();
}

export interface PublishResult {
  readonly snapshotId: string;
  /** Read-only attribute applied to both files (accident protection only; not access control). */
  readonly readOnlyApplied: boolean;
}

/**
 * Publishes the staging directory as snapshots/<docKey>/<snapshotId>/ with ONE
 * rename. Not cancellable once called: the result is either a complete
 * snapshot (resolved) or nothing published (rejected; the staging directory
 * is then discarded by the caller).
 */
export async function publishStaging(staging: Staging): Promise<PublishResult> {
  const state = stagingState(staging);
  const { root, hooks } = stateOf(state.store);
  if (state.phase !== 'manifest-complete' || state.handle !== null) throw storageError('publish');
  const names = (await fsp.readdir(state.dir)).sort();
  if (names.length !== 2 || names[0] !== PDF_FILE || names[1] !== MANIFEST_FILE) throw refused('staging directory changed');
  for (const name of names) {
    const stat = await fsp.lstat(path.win32.join(state.dir, name));
    if (!stat.isFile() || stat.nlink !== 1) throw refused('staging directory changed');
  }
  await checkChain(root, state.dir, 'directory');
  await ensureDir(root, snapshotsRoot(root));
  await ensureDir(root, docDir(root, state.preflight.docKey));
  const destination = snapshotDir(root, state.preflight.docKey, staging.snapshotId);
  if ((await checkChain(root, destination, 'any')) !== 'missing') throw refused('publication destination exists');
  if (hooks.beforePublishRename !== undefined) await hooks.beforePublishRename(destination);
  try {
    await fsp.rename(state.dir, destination);
  } catch (err) {
    const code = codeOf(err);
    const taken = await exists(destination).catch(() => true);
    if (taken) throw refused('publication destination exists');
    throw storageError('publish', code === undefined ? undefined : { code });
  }
  state.phase = 'published';
  let readOnlyApplied = true;
  for (const name of [PDF_FILE, MANIFEST_FILE]) {
    try {
      await fsp.chmod(path.win32.join(destination, name), 0o444);
    } catch {
      readOnlyApplied = false;
    }
  }
  return Object.freeze({ snapshotId: staging.snapshotId, readOnlyApplied });
}

/**
 * Removes THIS run's staging directory: its known files, then the empty
 * directory. Never recursive; never touches anything else. Returns false when
 * something unexpected was left in place (reported by later inspection).
 */
export async function discardStaging(staging: Staging): Promise<boolean> {
  const state = stagingState(staging);
  if (state.phase === 'published' || state.phase === 'discarded') return true;
  const { root } = stateOf(state.store);
  await closeHandle(state);
  state.phase = 'failed';
  try {
    if ((await checkChain(root, state.dir, 'directory')) === 'missing') {
      state.phase = 'discarded';
      return true;
    }
    for (const name of STAGING_FILE_NAMES) {
      const file = fileIn(state.dir, name);
      let stat: fs.Stats;
      try {
        stat = await fsp.lstat(file);
      } catch {
        continue;
      }
      if (!stat.isFile()) return false;
      await fsp.unlink(file);
    }
    if ((await fsp.readdir(state.dir)).length !== 0) return false;
    await fsp.rmdir(state.dir);
    state.phase = 'discarded';
    return true;
  } catch {
    return false;
  }
}

/** For tests and reports: whether a staging was published. */
export function stagingPublished(staging: Staging): boolean {
  return stagingState(staging).phase === 'published';
}

// ---- Stage 1C-6: production storage root (derivation and read-only verification) ----

/**
 * The project root, derived from this module's own location
 * (<project>\src\storage\snapshotStore.ts): never from the current directory,
 * environment variables or command input.
 */
export function productionProjectRoot(): string {
  const dir = path.win32.normalize(fileURLToPath(new URL('../../', import.meta.url)));
  return dir.endsWith('\\') && dir.length > 3 ? dir.slice(0, -1) : dir;
}

/**
 * Stage 1C-7A: true when `dir` is the project directory, inside it or contains it.
 * Test roots must never overlap the real project (and so its future data
 * root), even if the temporary-directory environment variables were redirected.
 */
function overlapsProductionProject(dir: string): boolean {
  const overlaps = (other: string) => samePath(dir, other) || isStrictlyInside(other, dir) || isStrictlyInside(dir, other);
  if (overlaps(productionProjectRoot())) return true;
  let appDir: string;
  try {
    appDir = path.win32.dirname(productionDataRoot());
  } catch {
    return true; // fail closed: without a derivable production root, no test root is safe
  }
  return overlaps(appDir);
}

/**
 * The signed-in account's LocalAppData folder, `<profile>\AppData\Local`.
 * The profile directory comes from os.userInfo(), which Windows resolves from
 * the process token (GetUserProfileDirectory), NOT from USERPROFILE, HOME,
 * LOCALAPPDATA or any other environment variable, the current directory or
 * command input. A relocated LocalAppData folder is not followed: the storage
 * query cross-checks this path against the Windows known folder and the
 * verification refuses on any mismatch (reason local-app-data-mismatch).
 */
export function productionLocalAppData(): string {
  return localAppDataFor(os.userInfo().homedir);
}

/** The production data root, `<LocalAppData>\reMarkableAIBridge\data` (option S). Derived only; never created here. */
export function productionDataRoot(): string {
  return dataRootFor(productionLocalAppData());
}

export type StorageLocationQuery = (target: string, options: QueryOptions) => Promise<StorageLocationReport>;

export interface StorageRootDeps {
  /** Replaces the fixed Windows storage query (tests). */
  readonly query?: StorageLocationQuery;
  readonly signal?: AbortSignal;
}

/** Result of the read-only verification: fixed reason tokens and counts only (no paths). */
export interface StorageRootVerification {
  readonly verdict: 'ok' | 'refused';
  /** Fixed tokens, sorted; empty when the verdict is ok. */
  readonly reasons: readonly string[];
  readonly dataRoot: 'missing' | 'present';
  readonly location: StorageLocationReport | null;
}

/** lstat + realpath check of one existing directory; returns a reason token or null. */
async function directoryProblem(dir: string): Promise<string | null | 'missing'> {
  let stat: fs.Stats;
  try {
    stat = await fsp.lstat(dir);
  } catch (err) {
    return codeOf(err) === 'ENOENT' ? 'missing' : 'path-unreadable';
  }
  if (stat.isSymbolicLink()) return 'link-in-path';
  if (!stat.isDirectory()) return 'unexpected-entry';
  try {
    if (!samePath(await fsp.realpath(dir), dir)) return 'redirected-path';
  } catch {
    return 'path-unreadable';
  }
  return null;
}

/**
 * `base` is the LocalAppData folder (production) or a temporary stand-in
 * (tests). Every component from the drive root to `base` must exist; below it,
 * `reMarkableAIBridge` and `data` may be missing (the owner creates them, the
 * tool never does). The deepest existing component is queried.
 */
async function verifyStorageLocation(base: string, deps: StorageRootDeps): Promise<StorageRootVerification> {
  const reasons = new Set<string>();
  const refusedResult = (dataRoot: 'missing' | 'present', location: StorageLocationReport | null) =>
    Object.freeze({ verdict: 'refused' as const, reasons: Object.freeze([...reasons].sort()), dataRoot, location });
  let root: string;
  try {
    root = dataRootFor(base);
  } catch {
    reasons.add('path-form');
    return refusedResult('missing', null);
  }
  if (isUnderAnyRoot(root, syncRoots())) reasons.add('onedrive-folder');
  if (hasKnownSyncComponent(root)) reasons.add('known-sync-folder-name');

  // Every component from the drive root to the base folder must exist.
  const drive = root.slice(0, 3);
  for (const dir of [drive, ...componentChain(drive, base).slice(1)]) {
    if (deps.signal?.aborted === true) throw abortError(deps.signal);
    const problem = await directoryProblem(dir);
    if (problem === 'missing') {
      reasons.add('base-folder-missing');
      return refusedResult('missing', null);
    }
    if (problem !== null) reasons.add(problem);
  }
  // Below the base: the application folder, then the data root; stop at the first missing one.
  let deepest = base;
  let dataRoot: 'missing' | 'present' = 'missing';
  for (const dir of componentChain(base, root).slice(1)) {
    if (deps.signal?.aborted === true) throw abortError(deps.signal);
    const problem = await directoryProblem(dir);
    if (problem === 'missing') break;
    if (problem !== null) reasons.add(problem);
    deepest = dir;
    if (samePath(dir, root)) dataRoot = 'present';
  }

  // Facts Node.js cannot provide: drive type, file system, any reparse point,
  // ACL, and where Windows itself places LocalApplicationData.
  let location: StorageLocationReport | null = null;
  try {
    location = await (deps.query ?? queryWindowsStorage)(deepest, deps.signal === undefined ? {} : { signal: deps.signal });
  } catch (err) {
    if (err instanceof BridgeError && (err.code === 'CANCELLED' || err.code === 'TIMEOUT')) throw err;
    reasons.add('location-unverified');
  }
  if (location !== null) {
    // The known folder must be exactly `base`: the queried directory lies
    // inside it, at exactly the depth this derivation expects.
    const expectedBelow = componentChain(base, deepest).length - 1;
    if (location.belowLocalAppData !== expectedBelow) reasons.add('local-app-data-mismatch');
    if (location.driveType !== 'Fixed') reasons.add('not-fixed-drive');
    if (!location.ready) reasons.add('drive-not-ready');
    if (location.fileSystem !== 'NTFS') reasons.add('not-ntfs');
    if (location.reparsePoints > 0) reasons.add('reparse-point-in-path');
    if (!location.ownerIsCurrentUser) reasons.add('owner-not-current-user');
    if (location.broadWriteRules > 0) reasons.add('writable-by-broad-groups');
    if (location.otherWriteRules > 0) reasons.add('writable-by-other-accounts');
  }
  if (reasons.size > 0) return refusedResult(dataRoot, location);
  return Object.freeze({ verdict: 'ok' as const, reasons: Object.freeze([]), dataRoot, location });
}

/**
 * Read-only verification of the production storage location (plan §9.2):
 * path form, no links, junctions or redirected directories from the drive root
 * down, no known sync folder, local fixed NTFS drive, no reparse point of any
 * kind, owned by the current user, not writable by broad groups or other
 * accounts. Creates nothing, changes nothing. A verdict of "ok" does not
 * enable production storage (still disabled) and does not protect against
 * unknown sync tools, undetectable redirections or a malicious same-user
 * process (L19e, L34).
 */
export async function verifyProductionStorageRoot(deps: StorageRootDeps = {}): Promise<StorageRootVerification> {
  let base: string;
  try {
    base = productionLocalAppData();
  } catch {
    return Object.freeze({ verdict: 'refused' as const, reasons: Object.freeze(['path-form']), dataRoot: 'missing' as const, location: null });
  }
  const result = await verifyStorageLocation(base, deps);
  // Only a verification made with the real Windows query can open production storage.
  if (deps.query === undefined && result.verdict === 'ok' && result.dataRoot === 'present') productionVerifications.set(result, Date.now());
  return result;
}

/** Test-only: the same verification for a stand-in LocalAppData folder inside the system temporary directory. */
export async function verifyTestStorageRoot(base: string, deps: StorageRootDeps = {}): Promise<StorageRootVerification> {
  if (!isTestRunnerContext()) throw refused('test storage roots are only available to the test runner');
  const temp = fs.realpathSync.native(os.tmpdir());
  if (typeof base !== 'string' || !isStrictlyInside(temp, base)) throw refused('test root must be inside the temporary directory');
  if (overlapsProductionProject(base)) throw refused('test root must not overlap the project directory');
  return verifyStorageLocation(base, deps);
}

// ---- Stage 1C-6: export allowlist file (fixed location, bounded, read-only) ----

export const ALLOWLIST_MAX_BYTES = 64 * 1024;

function configInvalid(reason: string): BridgeError {
  return new BridgeError('CONFIG_INVALID', `Export allowlist file refused: ${reason}`, { reason });
}

/**
 * Reads the export allowlist from its fixed location below the store's root
 * (storagePaths.allowlistPath) and returns the parsed JSON for strict schema
 * validation (exportAuthorization.parseExportAllowlistFile). Refuses a missing,
 * linked, redirected, hard-linked, empty, oversized, non-UTF-8, BOM-prefixed or
 * non-JSON file. Never creates, modifies or repairs anything.
 */
export async function readExportAllowlistFile(store: SnapshotStore): Promise<unknown> {
  const { root } = stateOf(store);
  let file: string;
  try {
    file = allowlistPath(root);
  } catch (err) {
    throw storageError('config', err);
  }
  if ((await checkChain(root, file, 'file')) === 'missing') throw configInvalid('allowlist file not found');
  let stat: fs.Stats;
  try {
    stat = await fsp.lstat(file);
  } catch (err) {
    throw storageError('config', err);
  }
  if (stat.nlink > 1) throw configInvalid('allowlist file has more than one link');
  if (stat.size === 0) throw configInvalid('allowlist file is empty');
  if (stat.size > ALLOWLIST_MAX_BYTES) throw configInvalid('allowlist file too large');
  let bytes: Uint8Array | null;
  try {
    bytes = await readSmallFile(file, ALLOWLIST_MAX_BYTES);
  } catch (err) {
    throw storageError('config', err);
  }
  if (bytes === null) throw configInvalid('allowlist file changed while being read');
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw configInvalid('allowlist file is not valid UTF-8');
  }
  if (text.startsWith('﻿')) throw configInvalid('byte order mark not permitted');
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw configInvalid('allowlist file is not valid JSON');
  }
}

// ---- E3e: native notebook archives (beside the data folder, never in the snapshot store) ----

/** Largest native archive accepted (held in memory). A one-page notebook is a few kilobytes. */
export const NATIVE_CAPTURE_MAX_BYTES = 32 * 1024 * 1024;
export { NATIVE_ARCHIVE_FILE, NATIVE_MANIFEST_FILE };

/** Opaque handle of an opened native folder. */
export interface NativeCaptureRoot {
  readonly __nativeCaptureRootBrand?: never;
}

const nativeRoots = new WeakMap<object, string>();

/** The production native folder, `<LocalAppData>\reMarkableAIBridge\native`. Derived only; created by the owner, like the data root. */
export function productionNativeRoot(): string {
  return nativeRootFor(productionLocalAppData());
}

/** Result of verifying a private folder's own location: fixed reason tokens only (no paths). */
export interface PrivateFolderVerification {
  readonly verdict: 'ok' | 'refused';
  readonly reasons: readonly string[];
  readonly location: StorageLocationReport | null;
}

/**
 * S9-ST2: verifies one existing private folder below `base` (the LocalAppData folder, or a
 * temporary stand-in in tests) with the same rules as the data root: every component from
 * `base` down is a plain directory (no link, junction or redirection), and the Windows storage
 * query on the folder itself finds it at the expected depth below the LocalAppData known folder,
 * on a ready local fixed NTFS drive, with no reparse point, owned by the current user and not
 * writable by broad groups or other accounts. Read-only: it opens no file and writes nothing.
 */
export async function verifyPrivateFolder(dir: string, base: string, deps: StorageRootDeps = {}): Promise<PrivateFolderVerification> {
  const reasons = new Set<string>();
  const result = (location: StorageLocationReport | null) =>
    Object.freeze({ verdict: reasons.size === 0 ? 'ok' as const : 'refused' as const, reasons: Object.freeze([...reasons].sort()), location });
  let chain: readonly string[];
  try {
    chain = componentChain(checkRootPath(base), checkRootPath(dir));
  } catch {
    reasons.add('path-form');
    return result(null);
  }
  if (chain.length < 2) {
    reasons.add('path-form');
    return result(null);
  }
  if (hasKnownSyncComponent(dir) || isUnderAnyRoot(dir, syncRoots())) reasons.add('synchronized-folder');
  for (const component of chain) {
    if (deps.signal?.aborted === true) throw abortError(deps.signal);
    const problem = await directoryProblem(component);
    if (problem === 'missing') {
      reasons.add('folder-missing');
      return result(null);
    }
    if (problem !== null) reasons.add(problem);
  }
  let location: StorageLocationReport | null = null;
  try {
    location = await (deps.query ?? queryWindowsStorage)(dir, deps.signal === undefined ? {} : { signal: deps.signal });
  } catch (err) {
    if (err instanceof BridgeError && (err.code === 'CANCELLED' || err.code === 'TIMEOUT')) throw err;
    reasons.add('location-unverified');
  }
  if (location !== null) {
    if (location.belowLocalAppData !== chain.length - 1) reasons.add('local-app-data-mismatch');
    if (location.driveType !== 'Fixed') reasons.add('not-fixed-drive');
    if (!location.ready) reasons.add('drive-not-ready');
    if (location.fileSystem !== 'NTFS') reasons.add('not-ntfs');
    if (location.reparsePoints > 0) reasons.add('reparse-point-in-path');
    if (!location.ownerIsCurrentUser) reasons.add('owner-not-current-user');
    if (location.broadWriteRules > 0) reasons.add('writable-by-broad-groups');
    if (location.otherWriteRules > 0) reasons.add('writable-by-other-accounts');
  }
  return result(location);
}

/**
 * Production form for the private folders beside the data root (native captures, recognition
 * runs): `dir` must lie inside `<LocalAppData>\reMarkableAIBridge`; the real Windows query is
 * always used. Refused in the test runner. Throws STORAGE_REFUSED unless the verdict is ok.
 */
export async function assertProductionPrivateFolder(dir: string, signal?: AbortSignal): Promise<void> {
  if (isTestRunnerContext()) throw refused('production folders are not available to the test runner');
  const base = productionLocalAppData();
  const appDir = path.win32.dirname(productionDataRoot());
  if (!isStrictlyInside(appDir, dir)) throw refused('folder is not inside the application folder');
  const v = await verifyPrivateFolder(dir, base, signal === undefined ? {} : { signal });
  if (v.verdict !== 'ok') {
    throw new BridgeError('STORAGE_REFUSED', 'Storage refused: a private folder failed verification', { reason: 'private folder not verified', reasons: v.reasons });
  }
}

/**
 * Opens the folder for native archives. It must already exist as a plain folder (no link,
 * junction or redirection on its path) outside synchronized folders, and (S9-ST2) its own
 * location is verified like the data root's (verifyPrivateFolder) before it is opened: the real
 * Windows query in production, a query stand-in in tests (`query`, with `testBase` as the
 * stand-in LocalAppData folder). Test roots: test runner only, inside the temporary directory;
 * inside the test runner the production folder is refused. Creates nothing, reads no file.
 * Production callers go through safety/productionGate.ts.
 */
export async function openNativeCaptureRoot(options: { readonly testRoot?: string; readonly testBase?: string; readonly query?: StorageLocationQuery; readonly signal?: AbortSignal } = {}): Promise<NativeCaptureRoot> {
  let root: string;
  let verifyBase: string | null = null;
  if (options.testRoot !== undefined) {
    if (!isTestRunnerContext()) throw refused('test storage roots are only available to the test runner');
    try {
      root = checkRootPath(options.testRoot);
    } catch (err) {
      throw storageError('open', err);
    }
    if (!isStrictlyInside(fs.realpathSync.native(os.tmpdir()), root)) throw refused('test root must be inside the temporary directory');
    if (options.query !== undefined) {
      if (options.testBase === undefined || !isStrictlyInside(fs.realpathSync.native(os.tmpdir()), options.testBase)) throw refused('test root must be inside the temporary directory');
      verifyBase = options.testBase;
    }
  } else {
    if (isTestRunnerContext()) throw refused('the production native folder is not available to the test runner');
    if (options.query !== undefined || options.testBase !== undefined) throw refused('the production native folder is verified with the Windows query only');
    root = checkRootPath(productionNativeRoot());
    verifyBase = productionLocalAppData();
  }
  if (hasKnownSyncComponent(root) || isUnderAnyRoot(root, syncRoots())) throw refused('native folder is inside a synchronized folder');
  try {
    await fsp.lstat(root);
  } catch (err) {
    if (codeOf(err) === 'ENOENT') throw refused('native folder missing');
    throw storageError('open', err);
  }
  if ((await checkChain(root, root, 'directory')) !== 'exists') throw refused('native folder missing');
  if (verifyBase !== null) {
    const deps: StorageRootDeps = { ...(options.query === undefined ? {} : { query: options.query }), ...(options.signal === undefined ? {} : { signal: options.signal }) };
    const v = await verifyPrivateFolder(root, verifyBase, deps);
    if (v.verdict !== 'ok') {
      throw new BridgeError('STORAGE_REFUSED', 'Storage refused: the native folder failed verification', { reason: 'native folder not verified', reasons: v.reasons });
    }
  }
  const handle: NativeCaptureRoot = Object.freeze({});
  nativeRoots.set(handle, root);
  return handle;
}

/** The capture's files could not both be made read-only: the run is refused (S9-ST1). */
function nativeNotProtected(err?: unknown): BridgeError {
  const code = codeOf(err);
  return new BridgeError('STORAGE_ERROR', 'Storage operation failed (native-read-only): the capture could not be made read-only; nothing is kept', {
    phase: 'native-read-only',
    ...(code !== undefined && SAFE_FS_CODE.test(code) ? { fsCode: code } : {}),
  });
}

export interface NativeCaptureWrite {
  readonly captureId: string;
  readonly sha256: string;
  /** Always true: success requires both files read-only (S9-ST1). */
  readonly readOnlyApplied: true;
}

/**
 * Writes one native capture: a new folder of this run, the archive and its manifest (each
 * created exclusively), then both read-only, verified by reading the modes back. Success
 * requires both files protected (S9-ST1): otherwise the run is refused and only what it
 * created is removed. When that removal fails too the refusal says so
 * (`details.cleanup = 'incomplete'`): leftover files are never reported as a capture.
 * `manifestFor` receives the capture identifier and the archive's SHA-256.
 */
export async function writeNativeCapture(
  handle: NativeCaptureRoot,
  archive: Uint8Array,
  manifestFor: (captureId: string, sha256: string) => Record<string, unknown>,
): Promise<NativeCaptureWrite> {
  const root = typeof handle === 'object' && handle !== null ? nativeRoots.get(handle) : undefined;
  if (root === undefined) throw refused('invalid native folder');
  if (!(archive instanceof Uint8Array) || archive.length === 0 || archive.length > NATIVE_CAPTURE_MAX_BYTES) throw refused('archive size out of range');
  if ((await checkChain(root, root, 'directory')) !== 'exists') throw refused('native folder missing');
  const captureId = snapshotIdFor(new Date(), randomBytes(8).toString('hex'));
  const sha256 = createHash('sha256').update(archive).digest('hex');
  const manifest = Buffer.from(`${JSON.stringify(manifestFor(captureId, sha256), null, 2)}\n`, 'utf8');
  const dir = nativeCaptureDir(root, captureId);
  const written: string[] = [];
  let created = false;
  try {
    await fsp.mkdir(dir); // fails if it exists
    created = true;
    for (const [name, data] of [[NATIVE_ARCHIVE_FILE, archive], [NATIVE_MANIFEST_FILE, manifest]] as const) {
      const file = nativeFileIn(dir, name);
      const out = await fsp.open(file, 'wx');
      written.push(file);
      try {
        await out.writeFile(data);
        await out.sync();
      } finally {
        await out.close();
      }
    }
    for (const file of written) {
      try {
        await fsp.chmod(file, 0o444);
      } catch (err) {
        throw nativeNotProtected(err);
      }
    }
    // Read back: neither file may keep any write permission.
    for (const file of written) {
      const st = await fsp.lstat(file);
      if (!st.isFile() || (st.mode & 0o222) !== 0) throw nativeNotProtected();
    }
    return Object.freeze({ captureId, sha256, readOnlyApplied: true as const });
  } catch (err) {
    let cleanupComplete = true;
    for (const file of written) {
      try {
        await fsp.chmod(file, 0o644);
      } catch {
        // the removal below decides
      }
      try {
        await fsp.unlink(file);
      } catch (e) {
        if (codeOf(e) !== 'ENOENT') cleanupComplete = false;
      }
    }
    if (created) {
      try {
        await fsp.rmdir(dir);
      } catch (e) {
        if (codeOf(e) !== 'ENOENT') cleanupComplete = false;
      }
    }
    const out = storageError('native-write', err);
    if (cleanupComplete) throw out;
    // Never hidden: files of this refused run may remain (fixed tokens only, no path).
    throw new BridgeError(out.code, `${out.message}; removing this run's files failed, so some may remain (not a capture)`, { ...out.details, cleanup: 'incomplete' });
  }
}

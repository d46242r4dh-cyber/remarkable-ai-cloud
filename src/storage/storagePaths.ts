// Storage paths (Stage 1C-5, plan §9.2/§9.3). Pure: builds and checks paths,
// performs no I/O. Uses Windows path semantics explicitly (path.win32), since
// the storage boundary supports Windows only.
//
// Every name below the data root is generated here or by the storage module:
//   docKey      first 16 hex characters of SHA-256 of the document identifier
//   snapshotId  UTC timestamp + 64 random bits ("20261213T101500123Z-<16 hex>")
//   runId       128 random bits (32 hex)
// Notebook names and tablet strings never become path components.
//
// Layout under the data root:
//   staging/<runId>/                    private staging of one export run
//   snapshots/<docKey>/<snapshotId>/    export.pdf + manifest.json
//   export.lock                         one export at a time
//
// .gitignore, hashed names and the read-only attribute are not encryption and
// not access control.

import path from 'node:path';

const win = path.win32;

export const STAGING_DIR = 'staging';
export const SNAPSHOTS_DIR = 'snapshots';
export const LOCK_FILE = 'export.lock';
export const PDF_FILE = 'export.pdf';
export const PDF_PART_FILE = 'export.pdf.part';
export const MANIFEST_FILE = 'manifest.json';
export const MANIFEST_PART_FILE = 'manifest.json.part';
/** The only names a staging directory may contain. */
export const STAGING_FILE_NAMES: readonly string[] = Object.freeze([PDF_PART_FILE, PDF_FILE, MANIFEST_PART_FILE, MANIFEST_FILE]);

export const RUN_ID = /^[0-9a-f]{32}$/;
export const DOC_KEY = /^[0-9a-f]{16}$/;
export const SNAPSHOT_ID = /^[0-9]{8}T[0-9]{9}Z-[0-9a-f]{16}$/;
const SHA256_HEX = /^[0-9a-f]{64}$/;
const HEX16 = /^[0-9a-f]{16}$/;

function refused(reason: string): Error {
  // Plain errors here; the storage module maps them to STORAGE_REFUSED.
  return Object.assign(new Error(`storage path refused: ${reason}`), { storageReason: reason });
}

/** docKey from the SHA-256 hex digest of the document identifier. */
export function docKeyFromDigest(sha256Hex: string): string {
  if (!SHA256_HEX.test(sha256Hex)) throw refused('invalid digest');
  return sha256Hex.slice(0, 16);
}

/** snapshotId from a time and 16 random hex characters. */
export function snapshotIdFor(date: Date, randomHex: string): string {
  if (!HEX16.test(randomHex) || !(date instanceof Date) || Number.isNaN(date.getTime())) throw refused('invalid snapshot id input');
  const iso = date.toISOString(); // YYYY-MM-DDTHH:MM:SS.mmmZ
  const id = `${iso.slice(0, 4)}${iso.slice(5, 7)}${iso.slice(8, 10)}T${iso.slice(11, 13)}${iso.slice(14, 16)}${iso.slice(17, 19)}${iso.slice(20, 23)}Z-${randomHex}`;
  if (!SNAPSHOT_ID.test(id)) throw refused('invalid snapshot id');
  return id;
}

/**
 * A data root must be an absolute, normalized drive path (X:\...). UNC paths,
 * device paths (\\?\, \\.\), relative paths and paths with "." or ".."
 * components are refused.
 */
export function checkRootPath(root: string): string {
  if (typeof root !== 'string' || root.length === 0 || root.length > 200) throw refused('invalid root');
  if (!/^[A-Za-z]:\\/.test(root)) throw refused('root is not a drive path');
  if (/[\x00-\x1f"*<>?|]/.test(root.slice(2)) || root.slice(2).includes(':')) throw refused('invalid root');
  if (win.normalize(root) !== root || root.endsWith('\\')) throw refused('root is not normalized');
  if (root.split('\\').some((part) => part === '.' || part === '..')) throw refused('root is not normalized');
  return root;
}

/** True when `child` is strictly inside `parent` (both absolute; compared case-insensitively). */
export function isStrictlyInside(parent: string, child: string): boolean {
  const rel = win.relative(parent, child);
  return rel !== '' && !rel.startsWith('..') && !win.isAbsolute(rel);
}

/** True when `target` equals or is inside one of the roots (case-insensitive, component-wise). */
export function isUnderAnyRoot(target: string, roots: readonly string[]): boolean {
  return roots.some((root) => {
    if (typeof root !== 'string' || !win.isAbsolute(root)) return false;
    const normalized = win.resolve(root);
    return win.relative(normalized, target) === '' || isStrictlyInside(normalized, target);
  });
}

/** Lexical equality of two absolute Windows paths (case-insensitive). */
export function samePath(a: string, b: string): boolean {
  return win.relative(a, b) === '' && win.resolve(a).toLowerCase() === win.resolve(b).toLowerCase();
}

function contained(root: string, target: string): string {
  if (!isStrictlyInside(root, target)) throw refused('path escapes the data root');
  return target;
}

export function stagingRoot(root: string): string {
  return contained(root, win.join(root, STAGING_DIR));
}

export function snapshotsRoot(root: string): string {
  return contained(root, win.join(root, SNAPSHOTS_DIR));
}

export function lockPath(root: string): string {
  return contained(root, win.join(root, LOCK_FILE));
}

export function stagingDir(root: string, runId: string): string {
  if (!RUN_ID.test(runId)) throw refused('invalid run id');
  return contained(root, win.join(root, STAGING_DIR, runId));
}

export function docDir(root: string, docKey: string): string {
  if (!DOC_KEY.test(docKey)) throw refused('invalid doc key');
  return contained(root, win.join(root, SNAPSHOTS_DIR, docKey));
}

export function snapshotDir(root: string, docKey: string, snapshotId: string): string {
  if (!SNAPSHOT_ID.test(snapshotId)) throw refused('invalid snapshot id');
  return contained(root, win.join(docDir(root, docKey), snapshotId));
}

/** A file inside a directory produced above; only the fixed file names are accepted. */
export function fileIn(dir: string, name: string): string {
  if (!STAGING_FILE_NAMES.includes(name)) throw refused('unexpected file name');
  return win.join(dir, name);
}

/** E3e: the fixed file names of a native capture. */
export const NATIVE_ARCHIVE_FILE = 'notebook.rmdoc';
export const NATIVE_MANIFEST_FILE = 'capture.json';
export const NATIVE_FILE_NAMES: readonly string[] = Object.freeze([NATIVE_ARCHIVE_FILE, NATIVE_MANIFEST_FILE]);

/** E3e: a capture folder directly below the native root; the identifier has the snapshot form. */
export function nativeCaptureDir(root: string, captureId: string): string {
  if (!SNAPSHOT_ID.test(captureId)) throw refused('invalid capture id');
  return contained(root, win.join(root, captureId));
}

/** E3e: a file of a native capture; only the fixed names are accepted. */
export function nativeFileIn(dir: string, name: string): string {
  if (!NATIVE_FILE_NAMES.includes(name)) throw refused('unexpected file name');
  return win.join(dir, name);
}

/** Every path from `root` down to `target` inclusive (root first). `target` must be inside `root`. */
export function componentChain(root: string, target: string): readonly string[] {
  if (samePath(root, target)) return Object.freeze([root]);
  if (!isStrictlyInside(root, target)) throw refused('path escapes the data root');
  const parts = win.relative(root, target).split('\\');
  const chain = [root];
  let current = root;
  for (const part of parts) {
    current = win.join(current, part);
    chain.push(current);
  }
  return Object.freeze(chain);
}

// ---- production root and configuration location (1C-6; option S in B2) -----

/**
 * Agent 1, B2 preparation (owner decision: storage option S). The production
 * data root is `<LocalAppData>\reMarkableAIBridge\data`, outside the code
 * folder. LOCAL_APP_DIR and DATA_DIR are fixed names. The LocalAppData folder
 * is derived by the storage module from the signed-in account (never from
 * environment variables, the current directory or command input) and
 * cross-checked against the Windows known folder by the storage query.
 */
export const LOCAL_APP_DIR = 'reMarkableAIBridge';
export const DATA_DIR = 'data';
export const CONFIG_DIR = 'config';
/** E3e: native notebook archives, beside the data folder (never inside the snapshot store). */
export const NATIVE_DIR = 'native';
/** The export allowlist's fixed location below the data root (plan §9.3). */
export const ALLOWLIST_FILE = 'export-allowlist.json';

/** `<profile>\AppData\Local`: the default LocalAppData folder of a user profile directory. */
export function localAppDataFor(profileDir: string): string {
  const profile = checkRootPath(profileDir);
  return contained(profile, win.join(profile, 'AppData', 'Local'));
}

/** The data root below a LocalAppData folder: `<LocalAppData>\reMarkableAIBridge\data`. */
export function dataRootFor(localAppData: string): string {
  const base = checkRootPath(localAppData);
  return contained(base, win.join(base, LOCAL_APP_DIR, DATA_DIR));
}

/** E3e: the native archive root below a LocalAppData folder: `<LocalAppData>\reMarkableAIBridge\native`. */
export function nativeRootFor(localAppData: string): string {
  const base = checkRootPath(localAppData);
  return contained(base, win.join(base, LOCAL_APP_DIR, NATIVE_DIR));
}

/** The fixed allowlist file below a data root. */
export function allowlistPath(root: string): string {
  return contained(root, win.join(root, CONFIG_DIR, ALLOWLIST_FILE));
}

/**
 * Folder names used by common synchronization clients. A heuristic only:
 * other or renamed sync folders cannot be detected (limitation L34).
 */
export const KNOWN_SYNC_FOLDER_NAMES: readonly string[] = Object.freeze([
  'onedrive', 'dropbox', 'google drive', 'googledrive', 'my drive', 'icloud drive', 'iclouddrive', 'box', 'box sync', 'pcloud drive', 'mega', 'megasync', 'sync', 'nextcloud', 'owncloud', 'seafile',
]);

/** True when any component of `target` is a known sync-folder name, or starts with "OneDrive" (e.g. "OneDrive - Company"). */
export function hasKnownSyncComponent(target: string): boolean {
  return target.split('\\').slice(1).some((part) => {
    const lower = part.toLowerCase();
    return KNOWN_SYNC_FOLDER_NAMES.includes(lower) || lower.startsWith('onedrive');
  });
}

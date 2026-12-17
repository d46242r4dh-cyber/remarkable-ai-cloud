// E3e (#21): checks on the private inputs of scripts/e3e/nativeRecognition.ts, before anything is read.
//
// - readPlainFileIn: a file directly inside a folder, read only when it is a plain file (no link or
//   junction), its resolved path is the path itself, and the object opened is the one checked.
// - selectNativeCapture (S9-ST1b): the single native capture. A folder counts only when it holds
//   exactly the archive and the manifest, both plain, read-only files that match each other (size,
//   SHA-256, its own capture id, source known unchanged). Any
//   other capture-named folder is the remnant of a refused run (its cleanup failed) and is
//   excluded, counted and never read as input. Exactly one valid capture, or nothing is processed.
//
// Synthetic tests: tests/integration/nativeCapture.test.ts. Messages carry counts only, no paths
// and no identifiers.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { NATIVE_ARCHIVE_FILE, NATIVE_MANIFEST_FILE, SNAPSHOT_ID, samePath } from '../../src/storage/storagePaths.ts';
import { NATIVE_CAPTURE_MAX_BYTES } from '../../src/storage/snapshotStore.ts';
import { Stop } from '../e3c/privateInput.ts';

const win = path.win32;
export const MANIFEST_MAX_BYTES = 64 * 1024;
export const REVIEW_DATA_MAX_BYTES = 16 * 1024 * 1024;

/** Why a file inside a folder cannot be read as input (fixed tokens). */
export type PlainFileProblem = 'missing' | 'not-plain' | 'redirected' | 'too-large' | 'writable' | 'changed';

/** Fixed facts about one file, from lstat; null when the name does not exist. */
function plainFacts(dir: string, name: string): { file: string; st: fs.Stats } | PlainFileProblem {
  if (name !== win.basename(name) || name === '.' || name === '..') return 'not-plain';
  const file = win.join(dir, name);
  let st: fs.Stats;
  try { st = fs.lstatSync(file); } catch { return 'missing'; }
  if (!st.isFile() || st.isSymbolicLink()) return 'not-plain';
  let real: string;
  try { real = fs.realpathSync.native(file); } catch { return 'redirected'; }
  if (!samePath(real, file)) return 'redirected';
  return { file, st };
}

/**
 * Reads `name` directly inside `dir`. Before the read: a plain file (not a link, junction or
 * folder), resolved path equal to the path, size within `maxBytes`, and (with `readOnly`) no
 * write permission. The object opened must be the one checked (same file id and size).
 */
export function readPlainFileIn(dir: string, name: string, maxBytes: number, opts: { readOnly?: boolean } = {}): Buffer | PlainFileProblem {
  const facts = plainFacts(dir, name);
  if (typeof facts === 'string') return facts;
  const { file, st } = facts;
  if (st.size > maxBytes) return 'too-large';
  if (opts.readOnly === true && (st.mode & 0o222) !== 0) return 'writable';
  let fd: number;
  try { fd = fs.openSync(file, 'r'); } catch { return 'missing'; }
  try {
    const now = fs.fstatSync(fd);
    if (!now.isFile() || now.ino !== st.ino || now.dev !== st.dev || now.size !== st.size) return 'changed';
    if (opts.readOnly === true && (now.mode & 0o222) !== 0) return 'writable';
    const buf = Buffer.alloc(now.size);
    let off = 0;
    while (off < buf.length) {
      const n = fs.readSync(fd, buf, off, buf.length - off, off);
      if (n === 0) return 'changed';
      off += n;
    }
    if (fs.readSync(fd, Buffer.alloc(1), 0, 1, off) !== 0) return 'changed';
    return buf;
  } finally {
    fs.closeSync(fd);
  }
}

/** Reads and parses a JSON input file with the plain-file checks, or stops with a fixed message. */
export function readPlainJsonIn(dir: string, name: string, maxBytes: number, what: string): unknown {
  const r = readPlainFileIn(dir, name, maxBytes);
  if (typeof r === 'string') throw new Stop(`${what}: not readable as a plain file inside its folder (${r})`);
  try { return JSON.parse(r.toString('utf8')); } catch { throw new Stop(`${what}: not valid JSON`); }
}

export interface CaptureSelection {
  readonly bytes: Uint8Array;
  readonly captureId: string;
  /** Capture-named folders that are not a valid capture (refused runs whose cleanup failed). */
  readonly excluded: number;
  /** Other entries in the native folder, never read. */
  readonly other: number;
}

const sha256 = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

/** A valid capture folder's archive and manifest document identifier, or null (excluded). */
function validCapture(dir: string, captureId: string): { bytes: Uint8Array; docId: unknown } | null {
  let names: string[];
  try { names = fs.readdirSync(dir); } catch { return null; }
  if (names.length !== 2 || !names.includes(NATIVE_ARCHIVE_FILE) || !names.includes(NATIVE_MANIFEST_FILE)) return null;
  const manifestBytes = readPlainFileIn(dir, NATIVE_MANIFEST_FILE, MANIFEST_MAX_BYTES, { readOnly: true });
  if (typeof manifestBytes === 'string') return null;
  // Both files must be read-only before either is used (S9-ST1b).
  const archiveFacts = plainFacts(dir, NATIVE_ARCHIVE_FILE);
  if (typeof archiveFacts === 'string' || (archiveFacts.st.mode & 0o222) !== 0) return null;
  let manifest: { schema?: unknown; kind?: unknown; captureId?: unknown; docId?: unknown; sourceMetadataEqual?: unknown; bytes?: unknown; sha256?: unknown };
  try { manifest = JSON.parse(manifestBytes.toString('utf8')); } catch { return null; }
  // The manifest of a completed capture: its own folder, and the source known unchanged (C8).
  if (manifest === null || typeof manifest !== 'object' || manifest.schema !== 1 || manifest.kind !== 'rmdoc-capture') return null;
  if (manifest.captureId !== captureId || manifest.sourceMetadataEqual !== true) return null;
  const archive = readPlainFileIn(dir, NATIVE_ARCHIVE_FILE, NATIVE_CAPTURE_MAX_BYTES, { readOnly: true });
  if (typeof archive === 'string') return null;
  if (manifest.bytes !== archive.length || manifest.sha256 !== sha256(archive)) return null;
  return { bytes: new Uint8Array(archive), docId: manifest.docId };
}

/**
 * The single valid native capture in `root`, or a Stop. The manifest's document identifier must
 * equal `docId`; the caller binds the archive's own identifier as well.
 */
export function selectNativeCapture(root: string, docId: string): CaptureSelection {
  if (!fs.existsSync(root)) throw new Stop('input: no native capture yet (the approved rmdoc-download experiment comes first)');
  let excluded = 0, other = 0;
  const valid: { id: string; bytes: Uint8Array; docId: unknown }[] = [];
  for (const n of fs.readdirSync(root)) {
    const p = win.join(root, n);
    let st: fs.Stats;
    try { st = fs.lstatSync(p); } catch { other++; continue; }
    if (!SNAPSHOT_ID.test(n) || !st.isDirectory() || st.isSymbolicLink()) { other++; continue; }
    let real: string;
    try { real = fs.realpathSync.native(p); } catch { excluded++; continue; }
    if (!samePath(real, p)) { excluded++; continue; }
    const c = validCapture(p, n);
    if (c === null) { excluded++; continue; }
    valid.push({ id: n, ...c });
  }
  if (valid.length !== 1) throw new Stop(`input: expected exactly one valid native capture, found ${valid.length} (${excluded} excluded as refused-run remnants, ${other} other entries); nothing processed`);
  const c = valid[0]!;
  if (c.docId !== docId) throw new Stop('input: the native capture is not the E2 notebook (document identifiers differ; not shown)');
  return Object.freeze({ bytes: c.bytes, captureId: c.id, excluded, other });
}

// Agent 8 (R8.6; closes Agent 6 S8 P-2). Acceptance files hold the owner's real study questions, their transcriptions
// and the run log, so the acceptance CLI reads and writes them ONLY inside the private recognition folder,
// <LocalAppData>\reMarkableAIBridge\recognition (where Agent 1's E3c runs write: scripts/e3c/privateInput.ts), and never
// in a folder a sync client may upload. The sync rule is Agent 1's own (`hasKnownSyncComponent`, storagePaths.ts): a
// heuristic, so a renamed sync folder is not detected (Agent 1 limitation L34).
//
// R8.7 closes Agent 6 S9-P2a, P2b and P2c. A write target may not be a link (P2a), and no file may have a second name,
// which could be in a synced folder (P2b). A file is written through writePrivateFile: a new temporary file beside it,
// then a rename that replaces the name itself. A failed write gives a fixed refusal and never Node's message, which holds
// the path (P2c). Accepted residual (Agent 6): a check-then-use race by a process of the same user.
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { hasKnownSyncComponent, isStrictlyInside } from '../../../src/storage/storagePaths.ts';

export type PathFlavour = typeof path.win32 | typeof path.posix;
export const MAX_PRIVATE_FILE_BYTES = 16 * 1024 * 1024;
/** Off Windows only (cloud tests with synthetic files): the folder that stands in for the private recognition folder. */
export const TEST_ROOT_VARIABLE = 'AGENT8_TEST_PRIVATE_ROOT';

/**
 * The private recognition folder of the signed-in account. As in Agent 1's productionLocalAppData() (snapshotStore.ts),
 * the profile comes from os.userInfo(), which Windows resolves from the process token: never from USERPROFILE,
 * LOCALAPPDATA, the current directory or command input. A relocated LocalAppData folder is not followed, so files there
 * are refused (fail closed). On Windows the test variable is ignored.
 */
export function privateRecognitionRoot(): { readonly root: string; readonly p: PathFlavour } | null {
  if (process.platform === 'win32') {
    try {
      return { root: path.win32.join(os.userInfo().homedir, 'AppData', 'Local', 'reMarkableAIBridge', 'recognition'), p: path.win32 };
    } catch { return null; }
  }
  const t = process.env[TEST_ROOT_VARIABLE];
  return t !== undefined && path.posix.isAbsolute(t) ? { root: path.posix.normalize(t), p: path.posix } : null;
}

const inside = (root: string, target: string, p: PathFlavour): boolean => {
  if (p === path.win32) return isStrictlyInside(root, target);
  const rel = p.relative(root, target); // the same rule as Agent 1's isStrictlyInside, with POSIX semantics
  return rel !== '' && !rel.startsWith('..') && !p.isAbsolute(rel);
};
const synced = (target: string, p: PathFlavour): boolean => hasKnownSyncComponent(p === path.win32 ? target : target.split('/').join('\\'));

/** The lexical rule: why `target` may not hold acceptance data (null = it may). checkPrivateFile adds the link check. */
export function privatePathProblem(target: string, root: string, p: PathFlavour = path.win32): string | null {
  if (typeof target !== 'string' || target.length === 0 || target.length > 400) return 'is not a valid path';
  if (p === path.win32) {
    // A drive path only: UNC, device (\\?\, \\.\) and relative paths are refused, as are alternate data streams.
    if (!/^[A-Za-z]:\\/.test(target) || /[\x00-\x1f"*<>?|]/.test(target.slice(2)) || target.slice(2).includes(':')) return 'is not a plain absolute drive path';
  }
  if (!p.isAbsolute(target) || p.normalize(target) !== target || target.split(p.sep).some((c) => c === '.' || c === '..')) return 'is not an absolute, normalized path';
  if (!inside(root, target, p)) return 'is outside the private recognition folder';
  if (synced(target, p)) return 'is in a folder that a sync client may upload';
  return null;
}

/**
 * Checks one file argument of the acceptance CLI. It applies the lexical rule to the path as given and to its real path
 * (junctions and symbolic links resolved), so a link inside the folder cannot lead out of it. With `forWrite` the file may
 * not exist yet, but its folder must. The answer describes the problem; it never repeats the path, which can name the user.
 */
export function checkPrivateFile(target: string, forWrite: boolean): string | null {
  const r = privateRecognitionRoot();
  if (r === null) return 'cannot be used here: acceptance data stays on the owner\'s Windows PC, in its private recognition folder';
  const lexical = privatePathProblem(target, r.root, r.p);
  if (lexical !== null) return lexical;
  let realRoot: string;
  try { realRoot = fs.realpathSync.native(r.root); } catch { return 'cannot be used: the private recognition folder does not exist'; }
  let real: string;
  try {
    // lstat, not existsSync: a dangling link exists as an entry, and a write would follow it (S9-P2a).
    const entry = fs.lstatSync(target, { throwIfNoEntry: false });
    if (forWrite && entry?.isSymbolicLink() === true) return 'is a link, and a file is never written through a link';
    if (entry !== undefined) {
      real = fs.realpathSync.native(target);
      const st = fs.lstatSync(real);
      if (!st.isFile()) return 'is not a plain file';
      if (st.size > MAX_PRIVATE_FILE_BYTES) return 'is larger than 16 MiB';
      if (st.nlink !== 1) return 'has a second name (a hard link), which may be in a synced folder';
    } else if (forWrite) {
      real = r.p.join(fs.realpathSync.native(r.p.dirname(target)), r.p.basename(target));
    } else {
      return 'does not exist';
    }
  } catch { return 'cannot be resolved (missing folder or no access)'; }
  const resolved = privatePathProblem(real, realRoot, r.p);
  return resolved === null ? null : `${resolved} once links are resolved`;
}

/**
 * Writes a private file after checkPrivateFile(target, true): a new temporary file beside it (exclusive create, so it never
 * follows an existing name), then a rename over the target, which replaces the name and never follows a link or changes
 * another name of the old file. Returns null, or a problem that never repeats the path.
 */
export function writePrivateFile(target: string, data: string): string | null {
  const problem = checkPrivateFile(target, true);
  if (problem !== null) return problem;
  const tmp = `${target}.${randomBytes(6).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(tmp, data, { flag: 'wx', mode: 0o600 });
    fs.renameSync(tmp, target);
    return null;
  } catch {
    try { fs.rmSync(tmp, { force: true }); } catch { /* nothing to remove */ }
    return 'could not be written';
  }
}

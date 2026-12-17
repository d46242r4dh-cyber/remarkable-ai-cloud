// Temporary test directories (Stage 1C-5). Every storage test works only in a
// fresh directory under the system temporary directory, removed afterwards.
// Never the project directory and never a real data directory.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const created = new Set<string>();

/** Creates a fresh, empty directory inside the system temporary directory (long, real path). */
export function makeTempRoot(): string {
  const base = fs.realpathSync.native(os.tmpdir());
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(base, 'rm-bridge-test-')));
  created.add(dir);
  return dir;
}

/** Removes a directory created by makeTempRoot (clearing read-only attributes first). */
export function removeTempRoot(dir: string): void {
  if (!created.has(dir)) throw new Error('not a temporary test directory');
  const clear = (p: string) => {
    let stat: fs.Stats;
    try {
      stat = fs.lstatSync(p);
    } catch {
      return;
    }
    if (stat.isSymbolicLink()) return; // never follow links during cleanup
    if (stat.isDirectory()) for (const name of fs.readdirSync(p)) clear(path.join(p, name));
    else fs.chmodSync(p, 0o666);
  };
  clear(dir);
  fs.rmSync(dir, { recursive: true, force: true });
  created.delete(dir);
}

/** True when every directory created here was removed. */
export function allTempRootsRemoved(): boolean {
  return created.size === 0;
}

/** Lists every file below a directory (relative paths, sorted), without following links. */
export function listFiles(dir: string): string[] {
  const out: string[] = [];
  const walk = (p: string, rel: string) => {
    for (const name of fs.readdirSync(p).sort()) {
      const full = path.join(p, name);
      const r = rel === '' ? name : `${rel}/${name}`;
      const stat = fs.lstatSync(full);
      if (stat.isDirectory() && !stat.isSymbolicLink()) {
        out.push(`${r}/`);
        walk(full, r);
      } else {
        out.push(r);
      }
    }
  };
  walk(dir, '');
  return out;
}

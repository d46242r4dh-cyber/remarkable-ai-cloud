// The real private data folder (<LocalAppData>\reMarkableAIBridge) may exist once the
// owner has prepared it (B2). Tests must never create, change or read its contents.
// This records only its shape (relative names, kinds, sizes, modification times) so a
// test can assert that nothing changed. File contents are never opened.

import fs from 'node:fs';
import path from 'node:path';
import { productionDataRoot } from '../../src/storage/snapshotStore.ts';

/** A comparable description of the real application folder, or null when it does not exist. */
export function realAppFolderState(): string[] | null {
  const appDir = path.win32.dirname(productionDataRoot());
  if (!fs.existsSync(appDir)) return null;
  const out: string[] = [];
  const walk = (dir: string, rel: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(dir, e.name);
      const st = fs.lstatSync(full);
      out.push(`${rel}/${e.name}|${e.isDirectory() ? 'd' : e.isFile() ? 'f' : 'x'}|${e.isDirectory() ? '' : st.size}|${st.mtimeMs}`);
      if (e.isDirectory() && !e.isSymbolicLink()) walk(full, `${rel}/${e.name}`);
    }
  };
  walk(appDir, '');
  return out;
}

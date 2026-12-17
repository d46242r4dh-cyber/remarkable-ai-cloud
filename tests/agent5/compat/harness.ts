// Agent 5 (I3) compatibility harness, test-only. Runs reference scenarios against REAL
// implementations from another checkout WITHOUT modifying them, through isolated adapters.
//
// Usage: point an environment variable at a checkout that contains the implementation, e.g.
//   A5_IMPL_A2=/path/to/agent2-checkout A5_IMPL_A3=… A5_IMPL_A4=… \
//   node --test tests/agent5/compat/*.test.ts
// Without the variable every production case is SKIPPED with an explicit status, so the
// default `npm test` stays unaffected. Production code is only imported, never changed.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Outcome classes reported for every scenario (I3 §B). */
export type CompatStatus =
  | 'reference-pass'            // the reference model meets the scenario
  | 'production-pass'           // the real implementation meets it through an adapter
  | 'production-fail'           // the real implementation violates it (a defect or a spec mismatch)
  | 'missing-interface'         // no implementation exposes what the scenario needs
  | 'pending-contract'          // needs a shared-contract change before it can be expressed
  | 'pending-windows'           // only meaningful on the owner's Windows PC
  | 'pending-physical';         // needs an approved physical run

export type Area = 'A1' | 'A2' | 'A3' | 'A4';

export function implRoot(area: Area): string | null {
  const root = process.env[`A5_IMPL_${area}`];
  return root !== undefined && root.length > 0 && existsSync(join(root, 'src')) ? root : null;
}

/** Imports a module from the implementation checkout; null if the file does not exist (missing interface). */
export async function importImpl<T = Record<string, unknown>>(area: Area, relative: string): Promise<T | null> {
  const root = implRoot(area);
  if (root === null) return null;
  const file = join(root, relative);
  if (!existsSync(file)) return null;
  return (await import(pathToFileURL(file).href)) as T;
}

/** Skip message for a production case that cannot run here. */
export function skipReason(area: Area, status: CompatStatus, detail: string): string {
  return `${status}: ${detail}${implRoot(area) === null ? ` (set A5_IMPL_${area} to a checkout to run)` : ''}`;
}

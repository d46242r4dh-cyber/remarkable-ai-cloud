// Agent 6 security regression support (owner: Agent 6). Synthetic data only; no network, no device.
//
// Most Agent 6 tests target modules that live on other agents' branches and are not yet on main.
// `loadOptional` imports such a module only if it exists in the checked-out tree, so the same test
// file runs (and skips cleanly) on main, on an agent branch and on the integration branch.
//
// Convention used across tests/security/agent6:
//   - plain `test(...)`            : a security INVARIANT that holds today; a failure is a regression.
//   - `test(..., { todo: 'S6-…' })`: asserts the CORRECT behaviour for an OPEN finding. It fails until
//                                    the owning agent fixes the defect; node:test reports it as TODO
//                                    and it does not fail the suite. Remove the todo when fixed.
//   - `{ skip: '…' }`              : the module under test is not present in this tree.
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));

export function repoPath(rel: string): string {
  return fileURLToPath(new URL(rel, pathToFileURL(REPO_ROOT)));
}

export function present(rel: string): boolean {
  return existsSync(repoPath(rel));
}

/** Imports `rel` (repository-relative) if it exists, otherwise returns null. */
export async function loadOptional<T = Record<string, any>>(rel: string): Promise<T | null> {
  if (!present(rel)) return null;
  return (await import(pathToFileURL(repoPath(rel)).href)) as T;
}

/** Skip option for node:test when any of the given modules is absent. */
export function needs(...rels: string[]): { skip?: string } {
  const missing = rels.filter((r) => !present(r));
  return missing.length === 0 ? {} : { skip: `not in this tree: ${missing.join(', ')}` };
}

/** Combines `needs(...)` with a TODO marker for an open finding. */
export function openFinding(id: string, ...rels: string[]): { skip?: string; todo?: string } {
  const n = needs(...rels);
  return n.skip !== undefined ? n : { todo: `${id} open (expected to fail until fixed)` };
}

/** Runs `fn` and resolves with its elapsed milliseconds. */
export async function elapsed(fn: () => unknown): Promise<number> {
  const t = performance.now();
  await fn();
  return performance.now() - t;
}

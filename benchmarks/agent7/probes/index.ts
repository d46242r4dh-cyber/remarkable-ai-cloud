// Agent 7: optional probes that benchmark OTHER agents' real code, imported READ-ONLY from a separate checkout
// (for example `git worktree add --detach <dir> origin/<branch>`). Nothing is written to that checkout.
// A probe whose module or export is missing reports "unavailable" instead of failing: branches move.

import type { Scenario } from '../scenarios/model.ts';
import { a1Probes } from './a1.ts';
import { a2Probes } from './a2.ts';
import { a3Probes } from './a3.ts';
import { a4Probes } from './a4.ts';

export interface ProbeRoots { a1?: string; a2?: string; a3?: string; a4?: string }

export async function loadProbeScenarios(roots: ProbeRoots): Promise<{ scenarios: Scenario[]; unavailable: string[] }> {
  const scenarios: Scenario[] = [];
  const unavailable: string[] = [];
  const loaders: [keyof ProbeRoots, (root: string) => Promise<Scenario[]>][] = [['a1', a1Probes], ['a2', a2Probes], ['a3', a3Probes], ['a4', a4Probes]];
  for (const [k, load] of loaders) {
    const root = roots[k];
    if (root === undefined) continue;
    try { scenarios.push(...(await load(root))); } catch (e) { unavailable.push(`${k}: ${e instanceof Error ? e.message.slice(0, 200) : 'load failed'}`); }
  }
  return { scenarios, unavailable };
}

/** Import a module from a checkout root (absolute path), relative to that root. */
export async function importFrom<T>(root: string, rel: string): Promise<T> {
  const { pathToFileURL } = await import('node:url');
  const { join } = await import('node:path');
  return (await import(pathToFileURL(join(root, rel)).href)) as T;
}

// Agent 3: deterministic Punnett-square crosses (monohybrid and dihybrid, complete dominance).
import { UnsupportedError } from '../math/shared/limits.ts';
import type { Step } from '../math/shared/result.ts';

export interface Cross {
  readonly parents: readonly [string, string];
  readonly gametes: readonly [readonly string[], readonly string[]];
  readonly grid: readonly (readonly string[])[];
  readonly genotypes: readonly { readonly genotype: string; readonly count: number }[];
  readonly phenotypes: readonly { readonly phenotype: string; readonly count: number }[];
  readonly total: number;
  readonly steps: readonly Step[];
}

const CROSS = /\b([A-Za-z]{2}|[A-Za-z]{4})\s*(?:x|×|\*|crossed with)\s*([A-Za-z]{2}|[A-Za-z]{4})\b/;

/** Find a cross such as "Bb x bb" or "AaBb × aabb" in text; null when there is none. */
export function findCross(text: string): [string, string] | null {
  const m = CROSS.exec(text);
  if (m === null) return null;
  const [a, b] = [m[1]!, m[2]!];
  // Each gene is written as two letters of the same letter (case ignored), e.g. Bb, AaBb.
  const genes = (g: string) => g.length === 2 ? [g] : [g.slice(0, 2), g.slice(2)];
  const valid = (g: string) => genes(g).every((p) => p[0]!.toLowerCase() === p[1]!.toLowerCase());
  if (!valid(a) || !valid(b) || a.length !== b.length) return null;
  const letters = (g: string) => genes(g).map((p) => p[0]!.toLowerCase()).join('');
  if (letters(a) !== letters(b)) return null;
  if (a.length === 4 && letters(a)[0] === letters(a)[1]) return null;
  return [a, b];
}

const norm = (pair: string) => [...pair].sort((x, y) => (x.toLowerCase() === y.toLowerCase() ? (x < y ? -1 : 1) : x.toLowerCase() < y.toLowerCase() ? -1 : 1)).join('');

export function punnett(p1: string, p2: string): Cross {
  if (p1.length !== p2.length || (p1.length !== 2 && p1.length !== 4)) throw new UnsupportedError('unsupported', 'Only monohybrid (Bb) and dihybrid (AaBb) crosses are supported.');
  const gametesOf = (g: string): string[] => g.length === 2 ? [...new Set([g[0]!, g[1]!])] : [...new Set([g[0]! + g[2]!, g[0]! + g[3]!, g[1]! + g[2]!, g[1]! + g[3]!])];
  const g1 = gametesOf(p1); const g2 = gametesOf(p2);
  const combine = (a: string, b: string) => a.length === 1 ? norm(a + b) : norm(a[0]! + b[0]!) + norm(a[1]! + b[1]!);
  // Each gamete type is equally likely; with duplicates removed, weight by multiplicity.
  const all1 = p1.length === 2 ? [p1[0]!, p1[1]!] : [p1[0]! + p1[2]!, p1[0]! + p1[3]!, p1[1]! + p1[2]!, p1[1]! + p1[3]!];
  const all2 = p2.length === 2 ? [p2[0]!, p2[1]!] : [p2[0]! + p2[2]!, p2[0]! + p2[3]!, p2[1]! + p2[2]!, p2[1]! + p2[3]!];
  const counts = new Map<string, number>();
  for (const a of all1) for (const b of all2) { const k = combine(a, b); counts.set(k, (counts.get(k) ?? 0) + 1); }
  const total = all1.length * all2.length;
  const grid = g1.map((a) => g2.map((b) => combine(a, b)));
  const phen = (geno: string) => {
    const parts = geno.length === 2 ? [geno] : [geno.slice(0, 2), geno.slice(2)];
    return parts.map((p) => (p !== p.toLowerCase() ? `dominant ${p[0]!.toUpperCase()}` : `recessive ${p[0]!.toLowerCase()}`)).join(', ');
  };
  const pc = new Map<string, number>();
  for (const [k, c] of counts) pc.set(phen(k), (pc.get(phen(k)) ?? 0) + c);
  const order = (s: string) => (s.match(/dominant/g) ?? []).length;
  const genotypes = [...counts].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([genotype, count]) => ({ genotype, count }));
  const phenotypes = [...pc].sort((a, b) => order(b[0]) - order(a[0]) || a[0].localeCompare(b[0])).map(([phenotype, count]) => ({ phenotype, count }));
  const g = (xs: readonly { count: number }[]) => { let d = total; for (const x of xs) d = gcd(d, x.count); return d; };
  const gd = g(genotypes); const pd = g(phenotypes);
  const steps: Step[] = [
    { text: `Write the parents’ genotypes: ${p1} × ${p2}.` },
    { text: 'List the gametes each parent can make (each gamete gets one allele of each gene).', math: `${p1}: ${g1.join(', ')}   ${p2}: ${g2.join(', ')}` },
    { text: 'Combine the gametes in a Punnett square.', math: grid.map((r, i) => `${g1[i]} | ${r.join('  ')}`).join('\n') },
    { text: 'Count the genotypes.', math: genotypes.map((x) => `${x.count / gd} ${x.genotype}`).join(' : '), checked: true },
    { text: 'Count the phenotypes (assuming complete dominance).', math: phenotypes.map((x) => `${x.count / pd} ${x.phenotype}`).join(' : '), checked: true },
  ];
  return { parents: [p1, p2], gametes: [g1, g2], grid, genotypes, phenotypes, total, steps };
}

function gcd(a: number, b: number): number { return b === 0 ? a : gcd(b, a % b); }

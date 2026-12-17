// Agent 9 reliability support (owner: Agent 9). Synthetic data only; no network, no device, no
// filesystem writes, no child processes. Dependency-free.
//
// Most modules under test live on other agents' branches. `load()` imports a module only when it
// exists in the checked-out tree, so every Agent 9 file runs (and skips cleanly, naming the missing
// path) on main, on any agent branch, on a disposable combined review tree and later on the
// integration branch. Run against another branch with tools/agent9/overlay.sh.
//
// Markers used across tests/reliability/agent9 (compatible with Agent 6's convention):
//   plain `test(...)`               : a reliability INVARIANT that holds at the reviewed commit.
//   `test(..., defect('R9-…', …))`  : asserts the EXPECTED behaviour for a CONFIRMED defect. It is
//                                     reported as TODO (does not fail the suite) until the owner
//                                     fixes it; then the marker is removed and it becomes an invariant.
//   `{ skip: 'not in this tree…' }` : the module under test is absent from this checkout.
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const abs = (rel: string) => fileURLToPath(new URL(rel, pathToFileURL(REPO_ROOT)));

export function present(rel: string): boolean { return existsSync(abs(rel)); }

/** Imports a repository-relative module if it exists, otherwise null. */
export async function load<T = Record<string, any>>(rel: string): Promise<T | null> {
  return present(rel) ? ((await import(pathToFileURL(abs(rel)).href)) as T) : null;
}

/** node:test option: skip when any module is absent. */
export function needs(...rels: string[]): { skip?: string } {
  const missing = rels.filter((r) => !present(r));
  return missing.length === 0 ? {} : { skip: `not in this tree: ${missing.join(', ')}` };
}

/** node:test option for a confirmed, open defect: TODO when the modules exist, else skip. */
export function defect(id: string, ...rels: string[]): { skip?: string; todo?: string } {
  const n = needs(...rels);
  return n.skip !== undefined ? n : { todo: `${id} open: expected behaviour, fails until fixed` };
}

export const live = (): AbortSignal => new AbortController().signal;

// ───────────────────────── deterministic generated-input testing ─────────────────────────
//
// A tiny, bounded property runner. Every run is reproducible from (seed, case index). A failure
// throws an error that names the seed, the case index, the ORIGINAL input and a SHRUNK (minimal)
// input, so it can be replayed with `R9_SEED=<seed>`. There is no unbounded fuzzing: `runs` and
// `maxShrinks` are hard caps, and generators only produce bounded values.

/** Mulberry32: small, fast, seedable PRNG. Same seed → same sequence on every platform. */
export function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Gen<T> {
  readonly sample: (rnd: () => number) => T;
  /** Candidate smaller values, simplest first. Must terminate (finite list). */
  readonly shrink: (value: T) => readonly T[];
}

export const gen = {
  int(lo: number, hi: number): Gen<number> {
    return {
      sample: (r) => lo + Math.floor(r() * (hi - lo + 1)),
      shrink: (v) => {
        const target = lo <= 0 && hi >= 0 ? 0 : lo;
        const out: number[] = [];
        if (v !== target) out.push(target);
        const half = Math.trunc((v + target) / 2);
        if (half !== v && half !== target) out.push(half);
        if (v - Math.sign(v - target) !== target && v !== target) out.push(v - Math.sign(v - target));
        return out.filter((x) => x >= lo && x <= hi);
      },
    };
  },
  nonZeroInt(lo: number, hi: number): Gen<number> {
    const g = gen.int(lo, hi);
    return { sample: (r) => { let v = 0; for (let i = 0; i < 64 && v === 0; i++) v = g.sample(r); return v === 0 ? (hi > 0 ? 1 : -1) : v; }, shrink: (v) => g.shrink(v).filter((x) => x !== 0).concat(v > 1 ? [1] : v < -1 ? [-1] : []) };
  },
  oneOf<T>(values: readonly T[]): Gen<T> {
    return { sample: (r) => values[Math.floor(r() * values.length)]!, shrink: (v) => { const i = values.indexOf(v); return i > 0 ? [values[0]!] : []; } };
  },
  tuple<T extends unknown[]>(...gs: { [K in keyof T]: Gen<T[K]> }): Gen<T> {
    return {
      sample: (r) => gs.map((g) => g.sample(r)) as T,
      shrink: (v) => {
        const out: T[] = [];
        gs.forEach((g, i) => { for (const s of g.shrink(v[i])) { const c = [...v] as T; c[i] = s; out.push(c); } });
        return out;
      },
    };
  },
  array<T>(g: Gen<T>, minLen: number, maxLen: number): Gen<T[]> {
    return {
      sample: (r) => Array.from({ length: minLen + Math.floor(r() * (maxLen - minLen + 1)) }, () => g.sample(r)),
      shrink: (v) => {
        const out: T[][] = [];
        if (v.length > minLen) { out.push(v.slice(0, minLen)); out.push(v.slice(0, -1)); out.push(v.slice(1)); }
        v.forEach((x, i) => { for (const s of g.shrink(x).slice(0, 2)) { const c = [...v]; c[i] = s; out.push(c); } });
        return out;
      },
    };
  },
};

export interface PropertyOptions { readonly seed?: number; readonly runs?: number; readonly maxShrinks?: number }

/** Default seed; override for replay with R9_SEED. Recorded in every failure message. */
export const DEFAULT_SEED = Number.parseInt(process.env.R9_SEED ?? '', 10) || 0x9e3779b9;

function holds<T>(prop: (v: T) => unknown, v: T): { ok: true } | { ok: false; error: unknown } {
  try { const r = prop(v); return r === false ? { ok: false, error: new Error('property returned false') } : { ok: true }; } catch (error) { return { ok: false, error }; }
}

/**
 * Checks a synchronous property over `runs` generated inputs. On failure, greedily shrinks to a
 * minimal counter-example (bounded by maxShrinks) and throws with seed, case and both inputs.
 */
export function property<T>(name: string, g: Gen<T>, prop: (v: T) => unknown, o: PropertyOptions = {}): { readonly runs: number; readonly seed: number } {
  const seed = o.seed ?? DEFAULT_SEED;
  const runs = Math.min(o.runs ?? 200, 5_000);
  const rnd = prng(seed);
  for (let i = 0; i < runs; i++) {
    const v = g.sample(rnd);
    const first = holds(prop, v);
    if (first.ok) continue;
    let smallest = v; let error = first.error; let steps = 0;
    outer: while (steps < (o.maxShrinks ?? 200)) {
      for (const c of g.shrink(smallest)) {
        steps++;
        const r = holds(prop, c);
        if (!r.ok) { smallest = c; error = r.error; continue outer; }
        if (steps >= (o.maxShrinks ?? 200)) break;
      }
      break;
    }
    const msg = error instanceof Error ? error.message : String(error);
    throw new Error(`property "${name}" failed: seed=${seed} case=${i}\n  original: ${JSON.stringify(v)}\n  minimal:  ${JSON.stringify(smallest)}\n  error: ${msg.split('\n').slice(0, 6).join('\n  ')}`);
  }
  return { runs, seed };
}

/** Async variant (no shrinking of async state; still seeded and bounded). */
export async function propertyAsync<T>(name: string, g: Gen<T>, prop: (v: T) => Promise<unknown>, o: PropertyOptions = {}): Promise<void> {
  const seed = o.seed ?? DEFAULT_SEED;
  const runs = Math.min(o.runs ?? 50, 1_000);
  const rnd = prng(seed);
  for (let i = 0; i < runs; i++) {
    const v = g.sample(rnd);
    try { if ((await prop(v)) === false) throw new Error('property returned false'); } catch (e) {
      throw new Error(`property "${name}" failed: seed=${seed} case=${i} input=${JSON.stringify(v)}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}

// ───────────────────────── independent exact arithmetic oracle ─────────────────────────
// Deliberately written separately from Agent 3's rational.ts so the two can disagree.

export interface Frac { readonly n: bigint; readonly d: bigint }
const babs = (x: bigint) => (x < 0n ? -x : x);
export function bgcd(a: bigint, b: bigint): bigint { a = babs(a); b = babs(b); while (b !== 0n) [a, b] = [b, a % b]; return a; }
export function frac(n: bigint | number, d: bigint | number = 1n): Frac {
  let N = BigInt(n), D = BigInt(d);
  if (D === 0n) throw new RangeError('zero denominator');
  if (D < 0n) { N = -N; D = -D; }
  const g = bgcd(N, D) || 1n;
  return { n: N / g, d: D / g };
}
export const fadd = (a: Frac, b: Frac) => frac(a.n * b.d + b.n * a.d, a.d * b.d);
export const fsub = (a: Frac, b: Frac) => frac(a.n * b.d - b.n * a.d, a.d * b.d);
export const fmul = (a: Frac, b: Frac) => frac(a.n * b.n, a.d * b.d);
export const fdiv = (a: Frac, b: Frac) => frac(a.n * b.d, a.d * b.n);
export const fstr = (a: Frac) => (a.d === 1n ? `${a.n}` : `${a.n}/${a.d}`);
export const fnum = (a: Frac) => Number(a.n) / Number(a.d);

/** Relative/absolute closeness for floating comparisons in physics checks. */
export function close(a: number, b: number, rel = 1e-6, absTol = 1e-12): boolean {
  return Math.abs(a - b) <= Math.max(absTol, rel * Math.max(Math.abs(a), Math.abs(b)));
}

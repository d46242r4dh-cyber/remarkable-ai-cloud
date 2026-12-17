// Agent 7 P7.3 Part C: an EXACT, cheaper variant of Agent 1's `analyzeInk` pairwise phase, produced as a
// runtime patch of Agent 1's own `src/extraction/strokes.ts` (read from a checkout; nothing of Agent 1's is
// copied into this repository or modified). The patched module is written to the OS temp directory and
// imported from there; its relative imports are pointed back at the checkout.
//
// Three replacements, all "skip only what cannot change the result" (P-3 is described below):
//   P-1 (unit pairs): a point of unit A farther than the touch tolerance from unit B's geometry box cannot be
//       "near" B; a segment of A whose box does not meet B's geometry box (or a given segment of B) cannot
//       cross it. The loops keep their original order, so the FIRST crossing found is the same.
//   P-2 (regions): single-linkage clustering of component boxes through a uniform grid of boxes expanded by
//       gap/2 instead of all O(n²) pairs. Every pair with boxGap <= gap shares a cell, so the partition is the
//       same; regions are sorted by their first member as before.
// Budget: work actually done is charged against the SAME maxPairChecks (point-to-polyline calls x segments,
// segment pairs tested, region pairs tested). Changing what the budget counts is Agent 1's decision.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const P1_FROM = `        const ga = geom[i]!, gb = geom[j]!;
        pairChecks += (ga.length / 2) * (gb.length / 2);
        if (pairChecks > L.maxPairChecks) throw pdfLimit('ink-pair-checks');
        let near = false;
        let cross: [number, number] | null = null;
        const ma = ga.length / 2, mb = gb.length / 2;
        const ca = a.closed, cb = b.closed;
        for (let p = 0; p < ma && !near; p++) if (pointPolylineDist(ga[2 * p]!, ga[2 * p + 1]!, gb, cb) <= touchTol(a, b)) near = true;
        if (ma > 1 && mb > 1) {
          for (let p = 0; p < ma - (ca ? 0 : 1) && cross === null; p++) {
            const p2 = (p + 1) % ma;
            for (let q = 0; q < mb - (cb ? 0 : 1) && cross === null; q++) {
              const q2 = (q + 1) % mb;
              cross = segIntersect(ga[2 * p]!, ga[2 * p + 1]!, ga[2 * p2]!, ga[2 * p2 + 1]!, gb[2 * q]!, gb[2 * q + 1]!, gb[2 * q2]!, gb[2 * q2 + 1]!);
            }
          }
        }`;

export const P1_TO = `        const ga = geom[i]!, gb = geom[j]!;
        let near = false;
        let cross: [number, number] | null = null;
        const ma = ga.length / 2, mb = gb.length / 2;
        const ca = a.closed, cb = b.closed;
        const tol = touchTol(a, b), E = 1e-6;
        const ab = gbox[i]!, bb = gbox[j]!;
        for (let p = 0; p < ma && !near; p++) {
          const x = ga[2 * p]!, y = ga[2 * p + 1]!;
          if (x < bb.x0 - tol - E || x > bb.x1 + tol + E || y < bb.y0 - tol - E || y > bb.y1 + tol + E) continue; // farther than tol from B's box
          pairChecks += mb;
          if (pairChecks > L.maxPairChecks) throw pdfLimit('ink-pair-checks');
          if (pointPolylineDist(x, y, gb, cb) <= tol) near = true;
        }
        if (ma > 1 && mb > 1) {
          const qs: number[] = [];
          for (let q = 0; q < mb - (cb ? 0 : 1); q++) {
            const q2 = (q + 1) % mb;
            if (Math.max(gb[2 * q]!, gb[2 * q2]!) < ab.x0 - E || Math.min(gb[2 * q]!, gb[2 * q2]!) > ab.x1 + E || Math.max(gb[2 * q + 1]!, gb[2 * q2 + 1]!) < ab.y0 - E || Math.min(gb[2 * q + 1]!, gb[2 * q2 + 1]!) > ab.y1 + E) continue;
            qs.push(q);
          }
          for (let p = 0; p < ma - (ca ? 0 : 1) && cross === null && qs.length > 0; p++) {
            const p2 = (p + 1) % ma;
            const px0 = Math.min(ga[2 * p]!, ga[2 * p2]!) - E, px1 = Math.max(ga[2 * p]!, ga[2 * p2]!) + E;
            const py0 = Math.min(ga[2 * p + 1]!, ga[2 * p2 + 1]!) - E, py1 = Math.max(ga[2 * p + 1]!, ga[2 * p2 + 1]!) + E;
            if (px1 < bb.x0 || px0 > bb.x1 || py1 < bb.y0 || py0 > bb.y1) continue;
            for (let k = 0; k < qs.length && cross === null; k++) {
              const q = qs[k]!, q2 = (q + 1) % mb;
              if (Math.max(gb[2 * q]!, gb[2 * q2]!) < px0 || Math.min(gb[2 * q]!, gb[2 * q2]!) > px1 || Math.max(gb[2 * q + 1]!, gb[2 * q2 + 1]!) < py0 || Math.min(gb[2 * q + 1]!, gb[2 * q2 + 1]!) > py1) continue;
              if (++pairChecks > L.maxPairChecks) throw pdfLimit('ink-pair-checks');
              cross = segIntersect(ga[2 * p]!, ga[2 * p + 1]!, ga[2 * p2]!, ga[2 * p2 + 1]!, gb[2 * q]!, gb[2 * q + 1]!, gb[2 * q2]!, gb[2 * q2 + 1]!);
            }
          }
        }`;

export const GEOM_FROM = `  const touchTol = (a: InkUnit, b: InkUnit) =>`;
export const GEOM_TO = `  const gbox = geom.map((g) => bboxOf([g]));
  const touchTol = (a: InkUnit, b: InkUnit) =>`;

export const P2_FROM = `  for (let i = 0; i < components.length; i++) {
    for (let j = i + 1; j < components.length; j++) {
      if (++pairChecks > L.maxPairChecks) throw pdfLimit('ink-pair-checks');
      if (boxGap(components[i]!.bbox, components[j]!.bbox) <= gap) rp[rfind(i)] = rfind(j);
    }
  }`;
export const P2_TO = `  {
    const rc = Math.max(gap, 1e-6), h = gap / 2 + 1e-6;
    const rgrid = new Map<string, number[]>();
    components.forEach((c, i) => {
      for (let gx = Math.floor((c.bbox.x0 - h) / rc); gx <= Math.floor((c.bbox.x1 + h) / rc); gx++)
        for (let gy = Math.floor((c.bbox.y0 - h) / rc); gy <= Math.floor((c.bbox.y1 + h) / rc); gy++) {
          const k = gx + ',' + gy; const l = rgrid.get(k); if (l === undefined) rgrid.set(k, [i]); else l.push(i);
        }
    });
    const rseen = new Set<number>();
    for (const l of rgrid.values()) for (let x = 0; x < l.length; x++) for (let y = x + 1; y < l.length; y++) {
      const i = l[x]!, j = l[y]!, key = i * components.length + j;
      if (rseen.has(key)) continue;
      rseen.add(key);
      if (++pairChecks > L.maxPairChecks) throw pdfLimit('ink-pair-checks');
      if (boxGap(components[i]!.bbox, components[j]!.bbox) <= gap) rp[rfind(i)] = rfind(j);
    }
  }`;

// P-3 (end-pair search in fitOpen): exact early abandoning of a candidate alignment. Along any warping path the
// accumulated cost never decreases (each step adds a distance >= 0), so after row i the final total is at least
// min_j D[i][j], and the path length is at most n + m - 1. If min_j D[i][j] / (n + m - 1) >= the best score so
// far, the candidate cannot replace it (replacement needs score < best), so it is abandoned. IEEE division and
// addition are monotone, so the bound holds in floating point too. The best pair, and so the output, is unchanged.
export const P3_FROM = `      const score = align(A, B, false).cost;`;
export const P3_TO = `      const score = alignBounded(A, B, best === null ? Infinity : best.score);`;
export const P3_FN_FROM = `/** Open stroke: split the outline at its two caps and align the two sides. */`;
export const P3_FN_TO = `function alignBounded(A: Float64Array, B: Float64Array, bound: number): number {
  const n = A.length / 2, m = B.length / 2, lmax = n + m - 1;
  const D = new Float64Array(n * m).fill(Infinity);
  const L = new Uint16Array(n * m);
  const d = (i: number, j: number) => Math.hypot(A[2 * i]! - B[2 * j]!, A[2 * i + 1]! - B[2 * j + 1]!);
  D[0] = d(0, 0);
  L[0] = 1;
  for (let i = 0; i < n; i++) {
    let rowMin = i === 0 ? D[0]! : Infinity;
    for (let j = 0; j < m; j++) {
      if (i === 0 && j === 0) continue;
      let best = Infinity, len = 0;
      if (i > 0 && D[(i - 1) * m + j]! < best) { best = D[(i - 1) * m + j]!; len = L[(i - 1) * m + j]!; }
      if (j > 0 && D[i * m + j - 1]! < best) { best = D[i * m + j - 1]!; len = L[i * m + j - 1]!; }
      if (i > 0 && j > 0 && D[(i - 1) * m + j - 1]! <= best) { best = D[(i - 1) * m + j - 1]!; len = L[(i - 1) * m + j - 1]!; }
      D[i * m + j] = best + d(i, j);
      L[i * m + j] = len + 1;
      if (D[i * m + j]! < rowMin) rowMin = D[i * m + j]!;
    }
    if (rowMin / lmax >= bound) return Infinity; // cannot be < bound
  }
  return D[n * m - 1]! / L[n * m - 1]!;
}

/** Open stroke: split the outline at its two caps and align the two sides. */`;

/** Writes the patched module and returns its URL. Throws if Agent 1's code no longer matches the anchors. */
export function buildVariant(a1Root: string, patches: readonly ('pairs' | 'dtw')[] = ['pairs', 'dtw']): { url: string; sourceSha256: string } {
  const srcPath = join(a1Root, 'src', 'extraction', 'strokes.ts');
  const src = readFileSync(srcPath, 'utf8');
  for (const [name, from] of [['P-1', P1_FROM], ['geom', GEOM_FROM], ['P-2', P2_FROM], ['P-3', P3_FROM], ['P-3 fn', P3_FN_FROM]] as const) {
    const n = src.split(from).length - 1;
    if (n !== 1) throw new Error(`anchor ${name} found ${n} times in Agent 1's strokes.ts: the variant must be re-derived`);
  }
  const extDir = pathToFileURL(join(a1Root, 'src', 'extraction')).href;
  let patched = src;
  if (patches.includes('pairs')) patched = patched.replace(P1_FROM, P1_TO).replace(GEOM_FROM, GEOM_TO).replace(P2_FROM, P2_TO);
  if (patches.includes('dtw')) patched = patched.replace(P3_FROM, P3_TO).replace(P3_FN_FROM, P3_FN_TO);
  patched = patched
    .replace(/from '\.\/([A-Za-z]+\.ts)'/g, (_m, f: string) => `from '${extDir}/${f}'`);
  const sourceSha256 = createHash('sha256').update(src).digest('hex');
  const dir = join(tmpdir(), `agent7-e3a-${sourceSha256.slice(0, 12)}-${[...patches].sort().join('-') || 'none'}`);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'strokesVariant.ts');
  writeFileSync(file, patched);
  return { url: pathToFileURL(file).href, sourceSha256 };
}

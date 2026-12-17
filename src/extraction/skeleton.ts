// E3c-R: centre-lines from the ink area itself (raster skeleton). Pure; no I/O.
//
// The two-sided fit in strokes.ts assumes an outline made of a left side, an end cap, a
// right side and a start cap (the synthetic fixtures draw exactly that). The real tablet
// export draws the BOUNDARY of each stroke's area instead: loops become holes, and
// retraced or self-touching parts merge into one band. That model then fails (E3c: strokes
// closing two or more loops got no centre-line; loops with tails and retraced strokes fit
// badly). This module works on the ink area:
//   1. rasterize the unit's rings at about `pxPerWidth` pixels per stroke width;
//   2. thin the ink to a one-pixel skeleton (Zhang & Suen 1984);
//   3. build a graph of ends, junction clusters and the branches between them; prune
//      spurs shorter than about one stroke width (thinning artefacts at caps and corners);
//   4. walk every branch in ONE continuous path, as a pen would: start at the left-most
//      end, take the straightest continuation at each junction, and at a dead end go back
//      along the shortest already-drawn way to the nearest junction with branches left
//      (a retrace, as a pen does in "n" or "m").
// Pen direction, pen order and pen lifts are NOT in the PDF: step 4 is a stated heuristic,
// like the left-to-right orientation of the two-sided fit. Work is bounded by the raster
// size (SKELETON_LIMITS); a unit over the bound gets no skeleton (null), never a guess.

import { coverage, type FillRule } from './raster.ts';
import type { BBoxPt } from './vectorContent.ts';

export const SKELETON_LIMITS = Object.freeze({
  /** Pixels of one unit's raster. */
  maxPixels: 1_000_000,
  /** Graph size (nodes plus branches) of one unit's skeleton. */
  maxGraph: 20_000,
});

export interface SkeletonOptions {
  /** Raster resolution in pixels per stroke width (default 6). */
  readonly pxPerWidth?: number;
  /** Branches with a free end shorter than this many stroke widths are pruned (default 1). */
  readonly spurWidths?: number;
}

export interface SkeletonPath {
  /** Page-space points: every branch once, plus the retraces needed to reach them in one path. */
  readonly path: Float64Array;
  /** Length of the path that goes back over branches already drawn (points). */
  readonly retraced: number;
  readonly branches: number;
  readonly junctions: number;
  readonly ends: number;
  /** Raster pixels used (for page-level work budgets). */
  readonly pixels: number;
}

interface Edge { a: number; b: number; px: number[]; dead: boolean }
interface GNode { pixels: number[]; px: number }

/** Zhang-Suen thinning in place; img is 0/1 with a zero border. */
function thin(img: Uint8Array, W: number, H: number): void {
  const del: number[] = [];
  for (let changed = true; changed;) {
    changed = false;
    for (let step = 0; step < 2; step++) {
      del.length = 0;
      for (let y = 1; y < H - 1; y++) {
        for (let x = 1; x < W - 1; x++) {
          const i = y * W + x;
          if (img[i] === 0) continue;
          const p2 = img[i - W]!, p3 = img[i - W + 1]!, p4 = img[i + 1]!, p5 = img[i + W + 1]!;
          const p6 = img[i + W]!, p7 = img[i + W - 1]!, p8 = img[i - 1]!, p9 = img[i - W - 1]!;
          const b = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
          if (b < 2 || b > 6) continue;
          const a = (p2 < p3 ? 1 : 0) + (p3 < p4 ? 1 : 0) + (p4 < p5 ? 1 : 0) + (p5 < p6 ? 1 : 0) +
            (p6 < p7 ? 1 : 0) + (p7 < p8 ? 1 : 0) + (p8 < p9 ? 1 : 0) + (p9 < p2 ? 1 : 0);
          if (a !== 1) continue;
          if (step === 0 ? (p2 * p4 * p6 !== 0 || p4 * p6 * p8 !== 0) : (p2 * p4 * p8 !== 0 || p2 * p6 * p8 !== 0)) continue;
          del.push(i);
        }
      }
      if (del.length > 0) { changed = true; for (const i of del) img[i] = 0; }
    }
  }
}

function rdp(p: number[], tol: number): number[] {
  const n = p.length / 2;
  if (n <= 2) return p;
  const keep = new Uint8Array(n);
  keep[0] = 1; keep[n - 1] = 1;
  const stack: Array<[number, number]> = [[0, n - 1]];
  while (stack.length > 0) {
    const [s, e] = stack.pop()!;
    const ax = p[2 * s]!, ay = p[2 * s + 1]!, bx = p[2 * e]!, by = p[2 * e + 1]!;
    const L = Math.hypot(bx - ax, by - ay);
    let best = -1, bd = tol;
    for (let i = s + 1; i < e; i++) {
      const px = p[2 * i]!, py = p[2 * i + 1]!;
      const d = L < 1e-12 ? Math.hypot(px - ax, py - ay) : Math.abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / L;
      if (d > bd) { bd = d; best = i; }
    }
    if (best >= 0) { keep[best] = 1; stack.push([s, best], [best, e]); }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(p[2 * i]!, p[2 * i + 1]!);
  return out;
}

/**
 * One continuous pen-like path through the skeleton of the ink inside `rings`, or null when
 * the ink has no extent at this resolution or the unit is over the work bounds.
 */
export function skeletonPath(rings: readonly Float64Array[], rule: FillRule, box: BBoxPt, width: number, opts: SkeletonOptions = {}): SkeletonPath | null {
  const pxPerWidth = Math.max(2, Math.min(16, opts.pxPerWidth ?? 6));
  const w = Math.max(0.05, width);
  const bw = Math.max(0, box.x1 - box.x0), bh = Math.max(0, box.y1 - box.y0);
  if (!Number.isFinite(bw) || !Number.isFinite(bh)) return null;
  const pad = 3;
  let scale = pxPerWidth / w;
  const size = (s: number) => (Math.ceil(bw * s) + 2 * pad) * (Math.ceil(bh * s) + 2 * pad);
  for (let k = 0; k < 64 && size(scale) > SKELETON_LIMITS.maxPixels; k++) scale *= 0.8;
  const W = Math.ceil(bw * scale) + 2 * pad, H = Math.ceil(bh * scale) + 2 * pad;
  if (W * H > SKELETON_LIMITS.maxPixels || scale * w < 1.5) return null; // too coarse to thin reliably
  const x0 = box.x0 - pad / scale, y0 = box.y0 - pad / scale;
  const cov = coverage(rings, rule, { x0, y0, scale, width: W, height: H }, 2);
  const img = new Uint8Array(W * H);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; img[i] = cov[i]! >= 128 ? 1 : 0; }
  thin(img, W, H);

  // ---- graph: ends (degree <= 1), junction clusters (degree >= 3), branches between them
  const N8 = [-W - 1, -W, -W + 1, 1, W + 1, W, W - 1, -1];
  const sk: number[] = [];
  const deg = new Uint8Array(W * H);
  for (let i = 0; i < img.length; i++) {
    if (img[i] === 0) continue;
    sk.push(i);
    let d = 0;
    for (const o of N8) d += img[i + o]!;
    deg[i] = d;
  }
  if (sk.length < 2) return null;
  const nodeOf = new Int32Array(W * H).fill(-1);
  const nodes: GNode[] = [];
  const addCluster = (seed: number): void => {
    const id = nodes.length, pixels: number[] = [];
    const stack = [seed];
    nodeOf[seed] = id;
    while (stack.length > 0) {
      const p = stack.pop()!;
      pixels.push(p);
      for (const o of N8) { const q = p + o; if (img[q] === 1 && deg[q]! >= 3 && nodeOf[q] === -1) { nodeOf[q] = id; stack.push(q); } }
    }
    let cx = 0, cy = 0;
    for (const p of pixels) { cx += p % W; cy += (p / W) | 0; }
    cx /= pixels.length; cy /= pixels.length;
    let best = pixels[0]!, bd = Infinity;
    for (const p of pixels) { const d = (p % W - cx) ** 2 + (((p / W) | 0) - cy) ** 2; if (d < bd) { bd = d; best = p; } }
    nodes.push({ pixels, px: best });
  };
  for (const i of sk) {
    if (nodeOf[i] !== -1) continue;
    if (deg[i]! <= 1) { nodeOf[i] = nodes.length; nodes.push({ pixels: [i], px: i }); } else if (deg[i]! >= 3) addCluster(i);
  }
  const edges: Edge[] = [];
  const seen = new Uint8Array(W * H);
  const direct = new Set<number>();
  const trace = (n: number, from: number, first: number): void => {
    const px: number[] = [];
    let prev = from, cur = first;
    for (let guard = 0; guard <= sk.length; guard++) {
      if (nodeOf[cur] !== -1) { edges.push({ a: n, b: nodeOf[cur]!, px, dead: false }); return; }
      if (seen[cur] === 1) return;
      seen[cur] = 1;
      px.push(cur);
      let next = -1;
      for (const o of N8) { const q = cur + o; if (img[q] === 1 && q !== prev && (seen[q] === 0 || nodeOf[q] !== -1)) { next = q; break; } }
      if (next === -1) return;
      prev = cur; cur = next;
    }
  };
  for (let n = 0; n < nodes.length; n++) {
    for (const p of nodes[n]!.pixels) {
      for (const o of N8) {
        const q = p + o;
        if (img[q] !== 1) continue;
        const m = nodeOf[q]!;
        if (m !== -1) {
          if (m !== n) { const k = Math.min(n, m) * 1_000_003 + Math.max(n, m); if (!direct.has(k)) { direct.add(k); edges.push({ a: n, b: m, px: [], dead: false }); } }
          continue;
        }
        if (seen[q] === 0) trace(n, p, q);
      }
    }
  }
  // Closed loops without any end or junction: make the left-most pixel a node.
  for (const i of sk) {
    if (nodeOf[i] !== -1 || seen[i] === 1) continue;
    const loop: number[] = [i];
    let prev = -1, cur = i;
    for (let guard = 0; guard <= sk.length; guard++) {
      let next = -1;
      for (const o of N8) { const q = cur + o; if (img[q] === 1 && q !== prev && nodeOf[q] === -1 && seen[q] === 0) { next = q; break; } }
      if (next === -1 || next === i) break;
      loop.push(next); prev = cur; cur = next;
    }
    let left = loop[0]!;
    for (const p of loop) if (p % W < left % W || (p % W === left % W && p < left)) left = p;
    const id = nodes.length;
    nodeOf[left] = id;
    nodes.push({ pixels: [left], px: left });
    for (const o of N8) { const q = left + o; if (img[q] === 1 && nodeOf[q] === -1 && seen[q] === 0) { trace(id, left, q); break; } }
  }
  if (nodes.length + edges.length > SKELETON_LIMITS.maxGraph) return null;

  // ---- simplify: prune short spurs, merge pass-through nodes
  const degreeOf = (): number[] => {
    const d = nodes.map(() => 0);
    for (const e of edges) if (!e.dead) { d[e.a]!++; d[e.b]!++; }
    return d;
  };
  const len = (e: Edge) => e.px.length + 1;
  const reverse = (e: Edge): Edge => ({ a: e.b, b: e.a, px: [...e.px].reverse(), dead: false });
  const mergePassThrough = (): void => {
    for (let changed = true; changed;) {
      changed = false;
      const d = degreeOf();
      for (let n = 0; n < nodes.length && !changed; n++) {
        if (d[n] !== 2) continue;
        const inc = edges.filter((e) => !e.dead && (e.a === n || e.b === n));
        if (inc.length !== 2) continue; // a closed loop through one node: keep it
        const s1 = inc[0]!.b === n ? inc[0]! : reverse(inc[0]!);
        const s2 = inc[1]!.a === n ? inc[1]! : reverse(inc[1]!);
        inc[0]!.dead = true; inc[1]!.dead = true;
        edges.push({ a: s1.a, b: s2.b, px: [...s1.px, nodes[n]!.px, ...s2.px], dead: false });
        changed = true;
      }
    }
  };
  const spurPx = Math.max(2, (opts.spurWidths ?? 1) * pxPerWidth);
  mergePassThrough();
  for (let round = 0; round < 4; round++) {
    const d = degreeOf();
    let pruned = 0;
    const alive = edges.filter((e) => !e.dead).length;
    for (const e of edges) {
      if (e.dead || alive - pruned <= 1) continue;
      const spur = (d[e.a] === 1 && d[e.b]! >= 3) || (d[e.b] === 1 && d[e.a]! >= 3);
      const tinyLoop = e.a === e.b && d[e.a]! > 2;
      if ((spur || tinyLoop) && len(e) < spurPx) { e.dead = true; pruned++; }
    }
    if (pruned === 0) break;
    mergePassThrough();
  }
  const live = edges.filter((e) => !e.dead);
  if (live.length === 0) return null;

  // ---- one pen-like walk over every branch
  const d = degreeOf();
  const inc: number[][] = nodes.map(() => []);
  live.forEach((e, k) => { inc[e.a]!.push(k); if (e.b !== e.a) inc[e.b]!.push(k); });
  const xy = (p: number): [number, number] => [p % W, (p / W) | 0];
  const look = Math.max(2, Math.round(pxPerWidth));
  const unit = (dx: number, dy: number): [number, number] => { const L = Math.hypot(dx, dy) || 1; return [dx / L, dy / L]; };
  const used = new Uint8Array(live.length);
  let start = -1;
  for (let n = 0; n < nodes.length; n++) {
    if (d[n] === 0) continue;
    if (start === -1) { start = n; continue; }
    const [x, y] = xy(nodes[n]!.px), [sx, sy] = xy(nodes[start]!.px);
    const odd = d[n]! % 2 === 1, sOdd = d[start]! % 2 === 1;
    if (odd !== sOdd) { if (odd) start = n; continue; } // an odd node first: fewer retraces
    if (x < sx - look || (Math.abs(x - sx) <= look && y < sy)) start = n;
  }
  const out: number[] = [nodes[start]!.px];
  let cur = start;
  let dirIn: [number, number] | null = null;
  let left = live.length;
  let retracedPx = 0;
  const seqOf = (k: number, fromNode: number, rev: boolean): { seq: number[]; end: number } => {
    const e = live[k]!;
    const reversed = e.a === e.b ? rev : e.a !== fromNode;
    return { seq: reversed ? [...e.px].reverse() : e.px, end: reversed ? e.a : e.b };
  };
  const exitDir = (seq: number[], endNode: number): [number, number] => {
    const pts = [...seq, nodes[endNode]!.px];
    const [ax, ay] = xy(pts[Math.max(0, pts.length - 1 - look)]!), [bx, by] = xy(pts[pts.length - 1]!);
    return unit(bx - ax, by - ay);
  };
  while (left > 0) {
    let best: { k: number; rev: boolean; cost: number } | null = null;
    for (const k of inc[cur]!) {
      if (used[k] === 1) continue;
      for (const rev of live[k]!.a === live[k]!.b ? [false, true] : [false]) {
        const { seq, end } = seqOf(k, cur, rev);
        const [ax, ay] = xy(nodes[cur]!.px);
        const target = seq.length > 0 ? seq[Math.min(seq.length - 1, look - 1)]! : nodes[end]!.px;
        const [bx, by] = xy(target);
        const dir = unit(bx - ax, by - ay);
        const ref = dirIn ?? ([0, 1] as [number, number]); // no incoming direction: prefer heading down (anticlockwise round a loop from its left-most point)
        const cost = Math.acos(Math.max(-1, Math.min(1, dir[0] * ref[0] + dir[1] * ref[1])));
        if (best === null || cost < best.cost - 1e-9) best = { k, rev, cost };
      }
    }
    if (best !== null) {
      const { seq, end } = seqOf(best.k, cur, best.rev);
      out.push(...seq, nodes[end]!.px);
      used[best.k] = 1; left--;
      dirIn = exitDir(seq, end);
      cur = end;
      continue;
    }
    // Dead end: retrace along the shortest drawn way to the nearest node with branches left.
    const dist = nodes.map(() => Infinity);
    const via: Array<{ k: number; from: number } | null> = nodes.map(() => null);
    const done = new Uint8Array(nodes.length);
    dist[cur] = 0;
    let target = -1;
    for (;;) {
      let u = -1;
      for (let n = 0; n < nodes.length; n++) if (done[n] === 0 && dist[n]! < Infinity && (u === -1 || dist[n]! < dist[u]!)) u = n;
      if (u === -1) break;
      done[u] = 1;
      if (inc[u]!.some((k) => used[k] === 0)) { target = u; break; }
      for (const k of inc[u]!) {
        const e = live[k]!;
        const v = e.a === u ? e.b : e.a;
        if (dist[u]! + len(e) < dist[v]!) { dist[v] = dist[u]! + len(e); via[v] = { k, from: u }; }
      }
    }
    if (target === -1) break; // nothing reachable is left (cannot happen for one connected ink area)
    const chain: Array<{ k: number; from: number }> = [];
    for (let n = target; n !== cur; n = via[n]!.from) chain.push(via[n]!);
    chain.reverse();
    for (const step of chain) {
      const { seq, end } = seqOf(step.k, step.from, false);
      out.push(...seq, nodes[end]!.px);
      retracedPx += len(live[step.k]!);
      dirIn = exitDir(seq, end);
    }
    cur = target;
  }

  // ---- pixels to page space; light smoothing (staircases); simplification
  const raw: number[] = [];
  for (const p of out) {
    const x = x0 + ((p % W) + 0.5) / scale, y = y0 + (((p / W) | 0) + 0.5) / scale;
    const n = raw.length;
    if (n >= 2 && raw[n - 2] === x && raw[n - 1] === y) continue;
    raw.push(x, y);
  }
  const m = raw.length / 2;
  const r = Math.max(1, Math.round(pxPerWidth / 3));
  const smooth: number[] = [];
  for (let i = 0; i < m; i++) {
    if (i === 0 || i === m - 1) { smooth.push(raw[2 * i]!, raw[2 * i + 1]!); continue; }
    let sx = 0, sy = 0, c = 0;
    for (let j = Math.max(0, i - r); j <= Math.min(m - 1, i + r); j++) { sx += raw[2 * j]!; sy += raw[2 * j + 1]!; c++; }
    smooth.push(sx / c, sy / c);
  }
  const path = Float64Array.from(rdp(smooth, 0.1 * w));
  if (path.length < 4) return null;
  return Object.freeze({
    path,
    retraced: retracedPx / scale,
    branches: live.length,
    junctions: nodes.filter((_, n) => d[n]! >= 3).length,
    ends: nodes.filter((_, n) => d[n] === 1).length,
    pixels: W * H,
  });
}

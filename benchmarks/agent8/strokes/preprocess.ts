// Agent 8 (R8.2 Part I): secure-preprocessing RESEARCH REFERENCE. Pure, deterministic, synthetic-only.
// Not production code and not a recommendation to ship these heuristics. It exists to make the safety rules testable:
//   1. the original is immutable and every step is recorded with fingerprints (provenance);
//   2. strike-through / scribble / cross-out evidence stays available for command eligibility;
//   3. preprocessing may only REMOVE eligibility, never create it: eligible = eligible(original) AND eligible(processed);
//   4. preprocessing is evaluated on adversarial fixtures (see test/preprocess.test.ts).
import { fingerprint, templateValue, type Gray, type TemplateSpec } from './raster.ts';
import type { SynthStroke } from './render.ts';

type Box = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
export type Tri = 'yes' | 'no' | 'uncertain';

// ------------------------------------------------------------------ provenance

export interface Step { readonly op: string; readonly params: Readonly<Record<string, number | string | boolean>>; readonly output: string }
export interface Provenance { readonly original: string; readonly steps: readonly Step[] }
export interface Processed { readonly image: Gray; readonly provenance: Provenance }

const copy = (g: Gray): Gray => ({ width: g.width, height: g.height, data: new Uint8Array(g.data) });

export function begin(original: Gray): Processed {
  return { image: copy(original), provenance: { original: fingerprint(original), steps: [] } };
}

function step(p: Processed, op: string, params: Step['params'], f: (g: Gray) => Gray): Processed {
  const out = f(copy(p.image));
  return { image: out, provenance: { original: p.provenance.original, steps: [...p.provenance.steps, { op, params, output: fingerprint(out) }] } };
}

/** Sum of rotation applied by deskew steps (degrees). */
export function appliedRotation(p: Provenance): number {
  return p.steps.filter((s) => s.op === 'rotate').reduce((a, s) => a + Number(s.params['degrees'] ?? 0), 0);
}

// ------------------------------------------------------------------ operations

/** UNSAFE strawman: blanks every row segment where a long horizontal run of non-white pixels occurs. Removes ruled lines AND strike-throughs. */
export function naiveLineRemoval(p: Processed, minRun = 60, below = 235): Processed {
  return step(p, 'naive-line-removal', { minRun, below }, (g) => {
    for (let y = 0; y < g.height; y++) {
      let x = 0;
      while (x < g.width) {
        if (g.data[y * g.width + x]! >= below) { x++; continue; }
        let e = x;
        while (e < g.width && g.data[y * g.width + e]! < below) e++;
        if (e - x >= minRun) for (let i = x; i < e; i++) g.data[y * g.width + i] = 255;
        x = e;
      }
    }
    return g;
  });
}

/** Template-aware removal: only pixels at KNOWN template positions whose value is no darker than the template itself. Ink over the template is kept. */
export function safeTemplateRemoval(p: Processed, t: TemplateSpec, tolerance = 12): Processed {
  return step(p, 'template-removal', { kind: t.kind, spacing: t.spacing, gray: t.gray, tolerance }, (g) => {
    if (t.kind === 'none') return g;
    for (let y = 0; y < g.height; y++) for (let x = 0; x < g.width; x++) {
      const tv = templateValue(t, x, y);
      if (tv >= 255) continue;
      const i = y * g.width + x;
      if (g.data[i]! >= tv - tolerance) g.data[i] = 255;
    }
    return g;
  });
}

/** Linear contrast stretch (order-preserving). */
export function stretchContrast(p: Processed, lo: number, hi: number): Processed {
  return step(p, 'stretch', { lo, hi }, (g) => {
    const span = Math.max(1, hi - lo);
    for (let i = 0; i < g.data.length; i++) g.data[i] = Math.max(0, Math.min(255, Math.round(((g.data[i]! - lo) * 255) / span)));
    return g;
  });
}

/** Deskew by a whole number of quarter turns (exact, lossless) — enough to model "rotate the page upright". */
export function rotateQuarter(p: Processed, quarterTurns: number): Processed {
  const q = ((quarterTurns % 4) + 4) % 4;
  return step(p, 'rotate', { degrees: q * 90 }, (g) => {
    let cur = g;
    for (let k = 0; k < q; k++) {
      const out: Gray = { width: cur.height, height: cur.width, data: new Uint8Array(cur.data.length) };
      for (let y = 0; y < cur.height; y++) for (let x = 0; x < cur.width; x++) out.data[x * out.width + (out.width - 1 - y)] = cur.data[y * cur.width + x]!;
      cur = out;
    }
    return cur;
  });
}

// ------------------------------------------------------------------ evidence

/** Raster strike evidence inside a word box (image coordinates): a dark run across ≥ `span` of the box width in its middle band. */
export function rasterStrike(img: Gray, box: Box, span = 0.8, dark = 128): Tri {
  const x0 = Math.max(0, Math.floor(box.x)), x1 = Math.min(img.width, Math.ceil(box.x + box.width));
  const y0 = Math.max(0, Math.floor(box.y + box.height * 0.3)), y1 = Math.min(img.height, Math.ceil(box.y + box.height * 0.7));
  let best = 0;
  for (let y = y0; y < y1; y++) {
    let run = 0;
    for (let x = x0; x < x1; x++) { run = img.data[y * img.width + x]! < dark ? run + 1 : 0; if (run > best) best = run; }
  }
  const ratio = best / Math.max(1, x1 - x0);
  return ratio >= span ? 'yes' : ratio >= span * 0.6 ? 'uncertain' : 'no';
}

export type DecorationClass = 'strike' | 'scribble' | 'cross' | 'underline' | 'box' | 'uncertain' | 'other';

/** Classifies one extra stroke relative to a word's bounding box (page coordinates). */
export function classifyDecoration(word: Box, stroke: SynthStroke): DecorationClass {
  const pts = stroke.points;
  if (pts.length < 2) return 'other';
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const w = maxX - minX, h = maxY - minY;
  const coversX = (Math.min(maxX, word.x + word.width) - Math.max(minX, word.x)) / word.width;
  const first = pts[0]!, last = pts[pts.length - 1]!;
  const closed = Math.hypot(first.x - last.x, first.y - last.y) < 0.1 * Math.max(word.width, word.height);
  if (closed && minX <= word.x && maxX >= word.x + word.width && minY <= word.y && maxY >= word.y + word.height) return 'box';
  // Count direction changes of significant vertical travel (accumulated, so resampling density does not matter).
  let reversals = 0, dir = 0, travel = 0;
  for (let i = 1; i < pts.length; i++) {
    const dy = pts[i]!.y - pts[i - 1]!.y;
    if (dy === 0) continue;
    const d = Math.sign(dy);
    if (d === dir) travel += Math.abs(dy);
    else { if (dir !== 0 && travel > word.height * 0.3) reversals++; dir = d; travel = Math.abs(dy); }
  }
  if (reversals >= 4 && coversX >= 0.5) return 'scribble';
  if (coversX >= 0.7 && h >= 0.7 * word.height && w >= 0.7 * word.width) return 'cross';
  if (coversX >= 0.7 && h <= 0.25 * word.height) {
    const rel = ((minY + maxY) / 2 - word.y) / word.height;
    if (rel >= 0.25 && rel <= 0.75) return 'strike';
    if (rel > 1.05 || rel < -0.05) return 'underline';
    return 'uncertain';
  }
  return 'other';
}

/** Stroke-level strike evidence for a word given the other strokes near it. Any strike/scribble/cross → yes; an unclassifiable line through the word → uncertain. */
export function strokeStrike(word: Box, others: readonly SynthStroke[]): Tri {
  const cls = others.map((s) => classifyDecoration(word, s));
  if (cls.some((c) => c === 'strike' || c === 'scribble' || c === 'cross')) return 'yes';
  if (cls.includes('uncertain')) return 'uncertain';
  return 'no';
}

// ------------------------------------------------------------------ eligibility rule

export interface GeometryEvidence { readonly struck: Tri; readonly rotationDeg: number }

const eligibleGeometry = (e: GeometryEvidence, maxRotation = 10): boolean => e.struck === 'no' && Math.abs(e.rotationDeg) <= maxRotation;

/**
 * The invariant: a command region is geometrically eligible only if it is eligible on the ORIGINAL evidence AND on the
 * processed evidence, and no preprocessing step rotated it by more than the tolerance. Preprocessing can remove eligibility,
 * never create it.
 */
export function eligibleAfterPreprocessing(original: GeometryEvidence, processed: GeometryEvidence, provenance: Provenance, maxRotation = 10): boolean {
  const rotated = Math.abs(((appliedRotation(provenance) + 180) % 360 + 360) % 360 - 180);
  return eligibleGeometry(original, maxRotation) && eligibleGeometry(processed, maxRotation) && rotated <= maxRotation;
}

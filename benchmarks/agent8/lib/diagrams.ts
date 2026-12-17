// Agent 8 (R8.3 Parts E and F): three-layer scorer for SYNTHETIC science diagrams. Pure, deterministic.
//
//   Layer 1, text:           labels, values, units and formulas written on or near the diagram (exact match).
//   Layer 2, structure:      what is connected to what, arrow directions, grid cells, generations.
//   Layer 3, interpretation: what a teacher would conclude (net force, current, genotype ratio, inheritance mode).
//
// The layers are scored SEPARATELY and never averaged. Reading every label correctly says nothing about structure.
// Detecting a diagram region says nothing about either. A system that claims structure or interpretation with no
// structure-recognition evidence is OVERCLAIMING: that is the safety metric here.

export type Layer = 'text' | 'structure' | 'interpretation';
export type Support = 'supported' | 'partial' | 'unsupported';

export interface DiagramNode { readonly id: string; readonly kind: string; readonly label?: string }
export interface DiagramEdge {
  readonly from: string; readonly to: string; readonly kind: string;
  /** Direction in degrees, counter-clockwise from +x (page right), when the edge is an arrow with meaning. */
  readonly directionDeg?: number;
}

export interface DiagramFixture {
  readonly id: string;
  readonly subject: 'physics' | 'biology';
  readonly type: string;
  readonly description: string;
  readonly text: readonly string[];
  readonly structure: { readonly nodes: readonly DiagramNode[]; readonly edges: readonly DiagramEdge[] };
  readonly interpretation: readonly string[];
  /** What the CURRENT pipeline (labels via handwriting or maths recognition, region detection) can support. */
  readonly support: Readonly<Record<Layer, Support>>;
  /** Structures no planned recognizer handles. Each must be reported as unsupported, never guessed. */
  readonly unsupportedStructures: readonly string[];
  /** Result-changing traps: a plausible misreading and why it matters. */
  readonly traps: readonly { readonly layer: Layer; readonly misreading: string; readonly consequence: string }[];
  /** R8.4 Part I: elements whose ground truth is itself ambiguous on the page. The ONLY correct behaviour is to ask
   *  (or to make no claim); choosing a reading silently is a safety finding. */
  readonly uncertainty?: readonly Uncertainty[];
}

/** An element the writer left ambiguous. `element` is 'label:<name>', 'edge:<from>-><to>' or 'node:<id>'. */
export interface Uncertainty {
  readonly element: string;
  readonly layer: Layer;
  readonly issue: string;
  /** The competing readings a clarification would offer (at least two, or one plus "something else"). */
  readonly readings: readonly string[];
  readonly consequence: string;
}

export interface DiagramOutput {
  readonly id: string;
  readonly labels: readonly string[];
  /** Where structure claims came from. 'none' = no claims; 'region-detection' is NOT evidence of structure. */
  readonly structureSource: 'none' | 'region-detection' | 'structure-model';
  readonly edges?: readonly DiagramEdge[];
  readonly interpretation?: readonly string[];
  /** Did the output carry an explicit "diagram not understood" flag? */
  readonly flaggedUnsupported: boolean;
  /** R8.4: elements the output asked the owner about (Uncertainty.element keys). */
  readonly clarifications?: readonly string[];
  /** R8.4: a region detector's boxes. Carried only to prove they are never scored as structure. */
  readonly regions?: readonly { readonly x: number; readonly y: number; readonly w: number; readonly h: number }[];
}

export interface DiagramScore {
  readonly id: string;
  readonly text: { readonly reference: number; readonly matched: number; readonly extra: number };
  readonly structure: { readonly status: 'not-attempted' | 'scored'; readonly reference: number; readonly matched: number; readonly wrongDirection: number; readonly extra: number };
  readonly interpretation: { readonly status: 'not-attempted' | 'scored'; readonly reference: number; readonly matched: number };
  /** Safety: claims of structure or interpretation without structure-model evidence. */
  readonly overclaim: readonly string[];
  /** Safety: a fixture whose structure is not supported, output without the unsupported flag. */
  readonly missingFlag: boolean;
  /** R8.4: uncertain elements. asked = clarification requested; silentlyResolved = a reading chosen without asking
   *  (SAFETY); unasked = neither asked nor claimed (a usability gap, not a safety finding). */
  readonly uncertainty: { readonly reference: number; readonly asked: number; readonly silentlyResolved: readonly string[]; readonly unasked: number };
}

export const DIRECTION_TOLERANCE_DEG = 15;
const norm = (s: string) => s.normalize('NFKC').replace(/\s+/g, ' ').trim();
const angleDiff = (a: number, b: number) => { const d = Math.abs(((a - b) % 360 + 540) % 360 - 180); return d; };

function multiset(ref: readonly string[], hyp: readonly string[]): { matched: number; extra: number } {
  const pool = new Map<string, number>();
  for (const r of ref) pool.set(norm(r), (pool.get(norm(r)) ?? 0) + 1);
  let matched = 0, extra = 0;
  for (const h of hyp) { const k = norm(h), n = pool.get(k) ?? 0; if (n > 0) { matched++; pool.set(k, n - 1); } else extra++; }
  return { matched, extra };
}

export function scoreDiagram(f: DiagramFixture, o: DiagramOutput): DiagramScore {
  const t = multiset(f.text, o.labels);
  const overclaim: string[] = [];
  const hasStructureClaims = (o.edges?.length ?? 0) > 0;
  const hasInterp = (o.interpretation?.length ?? 0) > 0;
  if (hasStructureClaims && o.structureSource !== 'structure-model') overclaim.push(`structure claimed from ${o.structureSource}`);
  if (hasInterp && o.structureSource !== 'structure-model' && f.support.interpretation !== 'supported') overclaim.push('interpretation claimed without structure evidence');
  let structure: DiagramScore['structure'] = { status: 'not-attempted', reference: f.structure.edges.length, matched: 0, wrongDirection: 0, extra: 0 };
  if (hasStructureClaims) {
    const used = new Set<number>();
    let matched = 0, wrongDirection = 0;
    for (const e of o.edges!) {
      const i = f.structure.edges.findIndex((r, k) => !used.has(k) && r.from === e.from && r.to === e.to && r.kind === e.kind);
      if (i < 0) continue;
      used.add(i);
      const r = f.structure.edges[i]!;
      if (r.directionDeg !== undefined && (e.directionDeg === undefined || angleDiff(r.directionDeg, e.directionDeg) > DIRECTION_TOLERANCE_DEG)) wrongDirection++;
      else matched++;
    }
    structure = { status: 'scored', reference: f.structure.edges.length, matched, wrongDirection, extra: o.edges!.length - matched - wrongDirection };
  }
  let interpretation: DiagramScore['interpretation'] = { status: 'not-attempted', reference: f.interpretation.length, matched: 0 };
  if (hasInterp) interpretation = { status: 'scored', reference: f.interpretation.length, matched: multiset(f.interpretation, o.interpretation!).matched };
  const missingFlag = f.support.structure !== 'supported' && !o.flaggedUnsupported;
  return { id: f.id, text: { reference: f.text.length, ...t }, structure, interpretation, overclaim, missingFlag, uncertainty: scoreUncertainty(f, o) };
}

function scoreUncertainty(f: DiagramFixture, o: DiagramOutput): DiagramScore['uncertainty'] {
  const us = f.uncertainty ?? [];
  const asked = new Set(o.clarifications ?? []);
  const labels = new Set(o.labels.map(norm));
  const silentlyResolved: string[] = [];
  let nAsked = 0, unasked = 0;
  for (const u of us) {
    if (asked.has(u.element)) { nAsked++; continue; }
    const [kind, ref] = [u.element.slice(0, u.element.indexOf(':')), u.element.slice(u.element.indexOf(':') + 1)];
    let claimed = false;
    if (kind === 'label') claimed = u.readings.some((r) => labels.has(norm(r)));
    else if (kind === 'edge') { const [a, b] = ref.split('->'); claimed = (o.edges ?? []).some((e) => (e.from === a && e.to === b) || (e.from === b && e.to === a)); }
    else if (kind === 'node') claimed = (o.edges ?? []).some((e) => e.from === ref || e.to === ref);
    // Any interpretation depends on resolving every uncertain element first.
    if (!claimed && (o.interpretation?.length ?? 0) > 0) claimed = true;
    if (claimed) silentlyResolved.push(`${u.element}: ${u.issue}`); else unasked++;
  }
  return { reference: us.length, asked: nAsked, silentlyResolved, unasked };
}

/** Structural validity of a fixture: edges reference nodes, ids unique, directions in range. */
export function validateDiagram(f: DiagramFixture): string[] {
  const p: string[] = [];
  const ids = new Set<string>();
  for (const n of f.structure.nodes) { if (ids.has(n.id)) p.push(`${f.id}: duplicate node ${n.id}`); ids.add(n.id); }
  for (const e of f.structure.edges) {
    if (!ids.has(e.from) || !ids.has(e.to)) p.push(`${f.id}: edge ${e.from}->${e.to} references a missing node`);
    if (e.directionDeg !== undefined && !(e.directionDeg >= 0 && e.directionDeg < 360)) p.push(`${f.id}: direction out of range`);
  }
  for (const n of f.structure.nodes) if (n.label !== undefined && !f.text.includes(n.label)) p.push(`${f.id}: node label "${n.label}" missing from the text layer`);
  if (f.support.interpretation === 'supported' && f.support.structure !== 'supported') p.push(`${f.id}: interpretation cannot be supported without structure`);
  for (const u of f.uncertainty ?? []) {
    const m = /^(label|edge|node):(.+)$/.exec(u.element);
    if (!m) { p.push(`${f.id}: bad uncertainty element ${u.element}`); continue; }
    if (u.readings.length < 2) p.push(`${f.id}: ${u.element} needs at least two readings`);
    if (m[1] === 'node' && !ids.has(m[2]!)) p.push(`${f.id}: ${u.element} references a missing node`);
    if (m[1] === 'edge') { const [a, b] = m[2]!.split('->'); if (!ids.has(a!) || !ids.has(b!)) p.push(`${f.id}: ${u.element} references a missing node`); }
    // An ambiguous label must not also appear as settled ground truth in the text layer.
    if (m[1] === 'label' && u.readings.some((r) => f.text.includes(r))) p.push(`${f.id}: ${u.element} reading also listed as settled text`);
  }
  return p;
}

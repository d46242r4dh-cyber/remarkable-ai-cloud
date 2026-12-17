// Agent 3: two-dimensional vectors given by magnitude and direction (compass directions,
// "30° north of east", bearings "N 30° E" / "bearing 060°", or angles to the horizontal):
// resolution into components and resultants (tip-to-tail), with a component table, a vector
// diagram, and the distance/displacement distinction. Diagnoses adding magnitudes directly.
import type { Budget } from '../../math/shared/limits.ts';
import type { ErrorFinding, ScientificResult, Step } from '../../math/shared/result.ts';
import { baseResult, unsupportedResult } from '../../math/shared/result.ts';
import { validateDiagram } from '../../math/shared/graphs.ts';
import { findQuantities, roundSig, countSigFigs } from '../quantities.ts';
import type { Quantity } from '../quantities.ts';
import { sameDim, siUnitFor, DIM } from '../units.ts';
import { toRad, toDeg, sigOf, show, clean, splitAnswer, answerQuantities, answerAngles, checkValue } from './common.ts';
import type { Expected } from './common.ts';

const COMPASS: Readonly<Record<string, number>> = { east: 0, north: 90, west: 180, south: 270 };
const MAX_VECTORS = 6;

interface Vec { readonly q: Quantity; readonly deg: number; readonly angleSig: number; readonly dirText: string }

/** Direction written right after a quantity; null when none is recognized. */
function readDirection(after: string): { deg: number; sig: number; text: string; horizontalStyle: boolean } | null {
  const a = after.toLowerCase().replace(/^\s*(?:(?:force|vector|displacement|velocity|wind|current|acting|directed|pointing|which|that|acts|points|is|blowing|heading|travelling|traveling|moving)\s+)+/, ' ');
  let m = /^\s*(?:at\s+)?(?:an angle of\s+)?(\d+(?:\.\d+)?)\s*(?:°|degrees?)\s*(north|south) of (east|west)\b/.exec(a);
  if (m !== null) { const t = Number(m[1]); const base = m[3] === 'east' ? 0 : 180; const sign = (m[2] === 'north') === (m[3] === 'east') ? 1 : -1; return { deg: base + sign * t, sig: countSigFigs(m[1]!), text: m[0].trim(), horizontalStyle: false }; }
  m = /^\s*(?:at\s+)?(?:an angle of\s+)?(\d+(?:\.\d+)?)\s*(?:°|degrees?)\s*(east|west) of (north|south)\b/.exec(a);
  if (m !== null) { const t = Number(m[1]); const base = m[3] === 'north' ? 90 : 270; const sign = (m[2] === 'west') === (m[3] === 'north') ? 1 : -1; return { deg: base + sign * t, sig: countSigFigs(m[1]!), text: m[0].trim(), horizontalStyle: false }; }
  m = /^\s*(?:on a bearing of|bearing)\s*(\d{1,3}(?:\.\d+)?)\s*(?:°|degrees?)?/.exec(a);
  if (m !== null) { const b = Number(m[1]); if (b < 0 || b >= 360) return null; return { deg: 90 - b, sig: countSigFigs(m[1]!), text: m[0].trim(), horizontalStyle: false }; }
  m = /^\s*(?:at\s+|towards?\s+)?([ns])\s*(\d+(?:\.\d+)?)\s*°?\s*([ew])\b/.exec(a);
  if (m !== null) { const t = Number(m[2]); const base = m[1] === 'n' ? 90 : 270; const sign = (m[1] === 'n') === (m[3] === 'w') ? 1 : -1; return { deg: base + sign * t, sig: countSigFigs(m[2]!), text: m[0].trim(), horizontalStyle: false }; }
  m = /^\s*(?:at\s+)?(?:an angle of\s+)?(\d+(?:\.\d+)?)\s*(?:°|degrees?)\s*(above|below|to|with)\s+the\s+(horizontal|x-axis|positive x-axis)\b/.exec(a);
  if (m !== null) { const t = Number(m[1]); return { deg: m[2] === 'below' ? -t : t, sig: countSigFigs(m[1]!), text: m[0].trim(), horizontalStyle: true }; }
  m = /^\s*(?:due\s+|to the\s+|towards?\s+(?:the\s+)?)?(north|south|east|west)\b(?!\s+of)/.exec(a);
  if (m !== null) return { deg: COMPASS[m[1]!]!, sig: 99, text: m[0].trim(), horizontalStyle: false };
  m = /^\s*(up|upwards|upward|vertically upwards?|down|downwards|downward|vertically downwards?|to the right|right|to the left|left)\b/.exec(a);
  if (m !== null) { const k = m[1]!; return { deg: /up/.test(k) ? 90 : /down/.test(k) ? 270 : /right/.test(k) ? 0 : 180, sig: 99, text: m[0].trim(), horizontalStyle: true }; }
  return null;
}

function norm180(d: number): number { let x = ((d % 360) + 360) % 360; if (x > 180) x -= 360; return x; }

function describe(deg: number, sig: number, horizontalStyle: boolean): string {
  const d = norm180(deg); const s = Math.max(2, sig);
  const near = (x: number) => Math.abs(d - x) < 1e-9;
  if (horizontalStyle) {
    if (near(0)) return 'along the positive x direction (to the right)';
    if (near(90)) return 'straight up';
    if (near(-90)) return 'straight down';
    if (near(180) || near(-180)) return 'along the negative x direction (to the left)';
    return `at ${roundSig(d, s)}° ${d > 0 ? 'anticlockwise' : 'clockwise'} from the positive x axis`;
  }
  if (near(0)) return 'due east';
  if (near(90)) return 'due north';
  if (near(180) || near(-180)) return 'due west';
  if (near(-90)) return 'due south';
  const bearing = ((90 - d) % 360 + 360) % 360;
  const b = `bearing ${roundSig(bearing, s).padStart(3, '0')}°`;
  if (d > 0 && d < 90) return `${roundSig(d, s)}° north of east (${b})`;
  if (d > 90) return `${roundSig(180 - d, s)}° north of west (${b})`;
  if (d < 0 && d > -90) return `${roundSig(-d, s)}° south of east (${b})`;
  return `${roundSig(180 + d, s)}° south of west (${b})`;
}

export function analyzeVectors(text: string, budget: Budget): ScientificResult | null {
  const { question, answer } = splitAnswer(text);
  const ql = question.toLowerCase();
  if (!/resultant|resolve|components?|vectors?|\b(north|south|east|west)\b|bearing|displacement|\bn\s*\d+\s*°?\s*[ew]\b|\bs\s*\d+\s*°?\s*[ew]\b/.test(ql)) return null;
  let qs: Quantity[];
  try { qs = findQuantities(question); } catch { return null; }
  budget.spend(qs.length + 1);
  const vecs: Vec[] = [];
  for (const q of qs) {
    const d = readDirection(question.slice(q.index + q.raw.length, q.index + q.raw.length + 50));
    if (d !== null) vecs.push({ q, deg: d.deg, angleSig: d.sig, dirText: d.text });
  }
  const wantsResolve = /resolve|components?/.test(ql);
  if (vecs.length === 1 && !wantsResolve && /resultant/.test(ql)) {
    const undirected = qs.find((q) => q !== vecs[0]!.q && sameDim(q.u.dim, vecs[0]!.q.u.dim));
    if (undirected !== undefined) return unsupportedResult('physics', 'ambiguous', `No direction was found for ${undirected.raw}. Give every vector a direction (for example "${undirected.raw} north").`, 'vectors');
  }
  if (vecs.length === 0 || (vecs.length === 1 && !wantsResolve)) return null;
  const amb = (why: string) => unsupportedResult('physics', 'ambiguous', why, 'vectors');
  if (vecs.length > MAX_VECTORS) return unsupportedResult('physics', 'unsupported', `At most ${MAX_VECTORS} vectors are supported.`, 'vectors');
  const dim = vecs[0]!.q.u.dim;
  if (!vecs.every((v) => sameDim(v.q.u.dim, dim))) return amb('The vectors have different kinds of units (for example a force and a velocity), so they cannot be added.');
  const loose = qs.filter((q) => sameDim(q.u.dim, dim) && !vecs.some((v) => v.q === q));
  if (loose.length > 0) return amb(`No direction was found for ${loose[0]!.raw}. Give every vector a direction (for example "${loose[0]!.raw} north" or "${loose[0]!.raw} at 30° to the horizontal").`);
  if (vecs.some((v) => v.q.si < 0)) return amb('Write vector sizes as positive values and give the direction separately.');
  if (qs.some((q) => !sameDim(q.u.dim, dim))) {
    // Other quantities (a mass, a time) are not part of a vector sum: let the general engine try.
    if (!wantsResolve && !/resultant/.test(ql)) return null;
  }
  const horizontalStyle = /horizontal|x-axis|\bup\b|\bdown\b|upward|downward|right|left/.test(vecs.map((v) => v.dirText).join(' '));
  // Show results in the written unit when every vector uses the same one (km stays km).
  const same = vecs.every((v) => v.q.unit === vecs[0]!.q.unit);
  const unit = same ? vecs[0]!.q.unit : siUnitFor(dim);
  const k = same ? vecs[0]!.q.u.factor : 1;
  const sig = sigOf(...vecs.map((v) => v.q.sigFigs), ...vecs.map((v) => v.angleSig));
  const comps = vecs.map((v) => ({ x: clean((v.q.si / k) * Math.cos(toRad(v.deg))), y: clean((v.q.si / k) * Math.sin(toRad(v.deg))) }));
  const Rx = clean(comps.reduce((s, c) => s + c.x, 0)); const Ry = clean(comps.reduce((s, c) => s + c.y, 0));
  const R = Math.hypot(Rx, Ry); const phi = toDeg(Math.atan2(Ry, Rx));
  const axes = horizontalStyle ? 'x to the right, y upward' : 'x = east, y = north';
  const r = baseResult('physics', vecs.length === 1 ? 'vector-components' : 'vector-resultant');
  const steps: Step[] = [];
  steps.push({ text: `Write each vector with its direction as an angle θ measured anticlockwise from the positive x axis (${axes}).`, math: vecs.map((v, i) => `${i + 1}: ${v.q.raw} ${v.dirText} → θ = ${roundSig(norm180(v.deg), 6)}°`).join('; ') });
  steps.push({ text: 'Resolve each vector: x-component = size × cos θ, y-component = size × sin θ.', math: vecs.map((v, i) => `${i + 1}: (${show(comps[i]!.x, sig + 1, unit)}, ${show(comps[i]!.y, sig + 1, unit)})`).join('; '), checked: true });
  const findDistance = dim === DIM.length || sameDim(dim, DIM.length);
  const pathLength = vecs.reduce((s, v) => s + v.q.si / k, 0);
  let answerText: string;
  if (vecs.length === 1) {
    answerText = `x-component = ${show(comps[0]!.x, sig, unit)}, y-component = ${show(comps[0]!.y, sig, unit)}`;
  } else {
    steps.push({ text: 'Add the components.', math: `Rₓ = ${show(Rx, sig + 1, unit)}; R_y = ${show(Ry, sig + 1, unit)}`, checked: true });
    steps.push({ text: 'Magnitude by Pythagoras; direction from tan φ = R_y/Rₓ (check the quadrant from the signs).', math: `R = √(Rₓ² + R_y²) = ${show(R, sig + 1, unit)}; φ = ${roundSig(phi, sig + 1)}°`, checked: true });
    answerText = R < 1e-12 ? `resultant = 0 ${unit} (the vectors cancel)` : `resultant = ${show(R, sig, unit)} ${describe(phi, sig, horizontalStyle)}`;
    if (findDistance && /distance/.test(ql)) {
      steps.push({ text: 'Distance is a scalar: add the lengths of all the parts of the path.', math: `distance = ${vecs.map((v) => v.q.raw).join(' + ')} = ${show(pathLength, sig, unit)}` });
      answerText = `distance travelled = ${show(pathLength, sig, unit)}; displacement = ${R < 1e-12 ? `0 ${unit}` : `${show(R, sig, unit)} ${describe(phi, sig, horizontalStyle)}`}`;
    }
  }
  r.answer = { text: answerText };
  steps.push({ text: `Round to ${sig} significant figures.`, math: answerText });
  r.steps = steps;
  r.interpretation = `Vectors: ${vecs.map((v) => `${v.q.raw} ${v.dirText}`).join('; ')}`;
  // Verification: rebuild the resultant from its magnitude and angle; compare with the component sums.
  const back = { x: R * Math.cos(toRad(phi)), y: R * Math.sin(toRad(phi)) };
  const ok = Math.abs(back.x - Rx) <= 1e-9 * Math.max(1, R) && Math.abs(back.y - Ry) <= 1e-9 * Math.max(1, R) && R <= pathLength + 1e-9;
  r.verification = { method: 'Reconstruct the components from the magnitude and direction; triangle inequality', passed: ok, detail: `R cos φ = ${Number(back.x.toPrecision(6))}, R sin φ = ${Number(back.y.toPrecision(6))} match the component sums; |R| ≤ sum of the sizes (${Number(pathLength.toPrecision(6))}) ${ok ? '✓' : '✗'}` };
  r.notices = [`Axes: ${axes}. Angles are measured anticlockwise from the positive x axis.`, `Significant figures: rounded to ${sig}.`];
  r.concepts = [
    { name: 'Adding vectors', text: 'Vectors add tip-to-tail, or component by component. Their sizes only add directly when they point the same way.' },
    { name: 'Distance and displacement', text: 'Distance is the total path length (a scalar). Displacement is the straight line from start to finish, with a direction (a vector).' },
  ];
  r.hints = ['Resolve every vector into x- and y-components first.', 'Add all the x-components, then all the y-components.', 'Use the signs of Rₓ and R_y to decide which quadrant the resultant points into.'];
  r.examTips = ['Draw a vector diagram (tip-to-tail) to check your answer is reasonable.', 'Give the direction of a resultant, for example "37° north of east" or a three-figure bearing.'];
  // Tip-to-tail diagram.
  let px = 0; let py = 0;
  const arrows = vecs.map((v, i) => { const from = [px, py] as const; px += comps[i]!.x; py += comps[i]!.y; return { label: `${v.q.raw} ${v.dirText}`.slice(0, 100), from, to: [px, py] as const }; });
  r.diagrams = [validateDiagram({ kind: 'vector-diagram', title: vecs.length === 1 ? 'Vector and its components' : 'Vectors added tip-to-tail', unit,
    vectors: vecs.length === 1 ? [arrows[0]!, ...(comps[0]!.x !== 0 && comps[0]!.y !== 0 ? [{ label: 'x-component', from: [0, 0] as const, to: [comps[0]!.x, 0] as const }, { label: 'y-component', from: [comps[0]!.x, 0] as const, to: [comps[0]!.x, comps[0]!.y] as const }] : [])]
      : [...arrows, ...(R > 1e-12 ? [{ label: 'resultant R', from: [0, 0] as const, to: [Rx, Ry] as const }] : [])] })];
  // Student answer: the size of the resultant (or of a component), and its direction if given.
  if (answer !== null) {
    const findings: ErrorFinding[] = [];
    const sq = answerQuantities(answer).filter((q) => sameDim(q.u.dim, dim));
    for (const s of sq.slice(0, 1)) {
      const e: Expected = vecs.length === 1 ? { name: 'component', display: 'component', si: k * (Math.abs(k * comps[0]!.x - s.si) < Math.abs(k * comps[0]!.y - s.si) ? comps[0]!.x : comps[0]!.y), dim, unit: siUnitFor(dim), sig } : { name: 'resultant', display: 'R', si: k * R, dim, unit: siUnitFor(dim), sig };
      const f = checkValue(s, e, vecs.length > 1 ? [{ value: k * pathLength, kind: 'misconception', issue: 'The sizes of the vectors were added directly.', why: 'Vectors in different directions do not add like numbers; only their components add.', hint: 'Resolve each vector into components and add those.' }] : []);
      if (f !== null) findings.push(f);
    }
    const sa = answerAngles(answer)[0];
    if (sa !== undefined && vecs.length > 1 && R > 1e-12 && findings.length === 0) {
      const expectFrom = (deg: number) => /north of east|above the horizontal/.test(answer.toLowerCase()) ? deg : /east of north/.test(answer.toLowerCase()) ? 90 - deg : null;
      const claimed = expectFrom(sa.deg);
      if (claimed !== null && Math.abs(norm180(claimed - phi)) > 1.5) findings.push({ kind: 'final-answer', step: 0, stepText: answer.slice(0, 80), confidence: 'certain', issue: 'The direction of the resultant does not match.', why: `The components give tan φ = R_y/Rₓ, so the resultant points ${describe(phi, sig, horizontalStyle)}.`, correction: `resultant direction: ${describe(phi, sig, horizontalStyle)}`, hint: 'Which component is opposite the angle you are finding, and which is adjacent?' });
    }
    r.status = 'checked';
    r.work = { status: sq.length === 0 ? 'unverifiable' : findings.length > 0 ? 'incorrect' : 'correct', findings, checkedSteps: sq.slice(0, 1).map((s) => ({ line: s.raw, ok: findings.length === 0 })) };
    if (findings.length > 0) r.hints = [...findings.map((f) => f.hint), ...r.hints];
  }
  return Object.freeze(r);
}

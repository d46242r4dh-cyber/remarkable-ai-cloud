// Agent 3: the physics engine: knowns → formula selection (bounded chaining) → rearrangement
// → substitution → SI result with significant figures → residual verification, plus motion
// graphs, force diagrams and checking of a student's answer or formula.
import { LIMITS, LimitError } from '../math/shared/limits.ts';
import type { Budget } from '../math/shared/limits.ts';
import type { ErrorFinding, ScientificResult, Step, Concept } from '../math/shared/result.ts';
import { baseResult, unsupportedResult } from '../math/shared/result.ts';
import type { DiagramData, GraphData } from '../math/shared/graphs.ts';
import { validateDiagram, validateGraph } from '../math/shared/graphs.ts';
import { parseExpression } from '../math/parser.ts';
import { normalizeMathText } from '../math/latex.ts';
import { FORMULAS, QUANTITIES, G_EARTH, dimsTable } from './formulas.ts';
import type { Formula, Values } from './formulas.ts';
import { extractProblem } from './problem.ts';
import type { Known, PhysicsProblem } from './problem.ts';
import { roundSig, countSigFigs, sigFigInfo, findQuantities } from './quantities.ts';
import type { Quantity } from './quantities.ts';
import { siUnitOf, sameDim, formatDim, DIM, parseUnit } from './units.ts';
import type { Unit } from './units.ts';
import { dimensionOf, DimensionError } from './dimensions.ts';
import { analyzeAdvancedPhysics } from './advanced/index.ts';
import { normalizeUnits } from './advanced/common.ts';
import { statedDragReason } from './conditions.ts';
import { physicsPlainText } from './latex.ts';

type Mutable = ReturnType<typeof baseResult>;

interface Derivation { readonly symbol: string; readonly formula: Formula; readonly inputs: readonly string[]; readonly value: number }

const fmt = (symbol: string, si: number, sig: number) => `${QUANTITIES[symbol]!.display} = ${roundSig(si, sig)}${unitOf(symbol)}`;
const unitOf = (symbol: string) => { const u = siUnitOf(QUANTITIES[symbol]!); return u === '' ? (symbol.startsWith('theta') ? '°' : '') : ` ${u}`; };

const NOT_CHECKED_CONVERSION = 'The conversion uses the defined unit factor shown in the steps. The factor is not independently checked, so this result is not labelled verified.';

const CONCEPTS: Readonly<Record<string, Concept>> = {
  kinematics: { name: 'Kinematics', text: 'Distance (scalar) is the total path length; displacement (vector) is the straight-line change in position with a direction. Speed is a scalar; velocity is a vector. With constant acceleration use the equations of motion v = u + at, s = ut + ½at², v² = u² + 2as.' },
  dynamics: { name: "Newton's laws", text: "1st law: an object keeps its velocity unless a net force acts. 2nd law: F_net = ma. 3rd law: forces come in equal and opposite pairs acting on different objects. Weight F_g = mg acts downward; mass is measured in kg, weight in N." },
  momentum: { name: 'Momentum and impulse', text: 'Momentum p = mv is a vector. Impulse J = FΔt equals the change in momentum. In an isolated system total momentum is conserved.' },
  energy: { name: 'Work and energy', text: 'Work W = Fd cos θ transfers energy (scalar, joules). Kinetic energy ½mv², gravitational potential energy mgh. Without friction or air resistance mechanical energy is conserved.' },
  power: { name: 'Power', text: 'Power is the rate of energy transfer: P = W/t = E/t, measured in watts (J/s).' },
  electricity: { name: 'Electric circuits', text: "Current I is the rate of charge flow (A = C/s). Ohm's law V = IR for ohmic resistors. Electrical power P = VI = I²R = V²/R." },
  waves: { name: 'Waves', text: 'Wave speed v = fλ. Frequency f = 1/T. Frequency is set by the source; speed by the medium.' },
  scalarVector: { name: 'Scalars and vectors', text: 'Scalars have size only (mass, time, distance, speed, energy, power). Vectors have size and direction (displacement, velocity, acceleration, force, momentum, impulse); a negative sign means the opposite direction.' },
  friction: { name: 'Friction', text: 'Friction acts along the surface, opposing (attempted) motion. Its maximum is μF_N; the normal force is perpendicular to the surface and is not always equal to the weight.' },
  circular: { name: 'Circular motion', text: 'At constant speed in a circle the velocity changes direction, so there is a centripetal acceleration v²/r towards the centre, caused by a net inward force F_c = mv²/r.' },
  gravitation: { name: 'Gravitation', text: 'F = Gm₁m₂/r² (inverse-square law). Field strength g = GM/r². For circular orbits gravity provides the centripetal force.' },
  electrostatics: { name: 'Electric forces and fields', text: 'Like charges repel, unlike charges attract: F = kq₁q₂/r². Field strength E = F/q (N/C) is the force per unit positive charge.' },
  rotation: { name: 'Moments (torque)', text: 'The turning effect of a force is τ = Fr sin θ about the pivot. In equilibrium, clockwise moments equal anticlockwise moments.' },
  optics: { name: 'Refraction and lenses', text: 'Snell’s law n₁ sin θ₁ = n₂ sin θ₂ (angles from the normal). Total internal reflection beyond the critical angle. Thin lens 1/f = 1/d_o + 1/d_i; magnification M = −d_i/d_o.' },
  thermal: { name: 'Thermal physics', text: 'Q = mcΔT changes temperature; Q = mL changes state at constant temperature. A temperature change of 1 °C equals 1 K.' },
  sigfigs: { name: 'Significant figures', text: 'Round a calculated answer to the fewest significant figures in the measured data used (for multiplication and division). Keep extra digits in intermediate steps and round only at the end.' },
};

/** Find the value of `target` by applying formulas with exactly one unknown, at most LIMITS.maxChainSteps rounds. */
function chain(target: string, knowns: Map<string, number>, budget: Budget, skip: ReadonlySet<string> = new Set()): { derivations: Derivation[]; problem?: { kind: 'impossible' | 'ambiguous'; text: string; formula: Formula } } {
  const derived: Derivation[] = [];
  for (let round = 0; round < LIMITS.maxChainSteps && !knowns.has(target); round++) {
    const found = new Map<string, { value: number; formula: Formula; inputs: string[] }[]>();
    for (const f of FORMULAS) {
      budget.spend(f.vars.length);
      // W = Fd is the θ = 0 special case of W = Fd cos θ: do not use it when an angle is given.
      if (f.id === 'work' && knowns.has('theta')) continue;
      if (f.id === 'torque' && knowns.has('theta')) continue;
      if (skip.has(f.id)) continue;
      const unknown = f.vars.filter((v) => !knowns.has(v));
      if (unknown.length !== 1) continue;
      const x = unknown[0]!;
      const r = f.solve[x];
      if (r === undefined) continue;
      const vals: Values = Object.fromEntries(f.vars.filter((v) => v !== x).map((v) => [v, knowns.get(v)!]));
      const out = r.f(vals);
      if (typeof out !== 'number') {
        if (x === target) return { derivations: derived, problem: { kind: 'impossible' in out ? 'impossible' : 'ambiguous', text: 'impossible' in out ? out.impossible : out.ambiguous, formula: f } };
        continue;
      }
      if (!Number.isFinite(out)) continue;
      const list = found.get(x) ?? [];
      list.push({ value: out, formula: f, inputs: f.vars.filter((v) => v !== x) });
      found.set(x, list);
    }
    if (found.size === 0) break;
    for (const [x, list] of found) {
      const v0 = list[0]!.value;
      const bad = list.find((c) => Math.abs(c.value - v0) > 1e-6 * Math.max(1, Math.abs(v0)));
      if (bad !== undefined && x === target) {
        return { derivations: derived, problem: { kind: 'ambiguous', text: `The given data are inconsistent: ${list[0]!.formula.name} gives ${roundSig(v0, 4)} but ${bad.formula.name} gives ${roundSig(bad.value, 4)}. Check the values.`, formula: bad.formula } };
      }
      // Prefer, for the target, the formula listed first; otherwise any.
      const pick = list[0]!;
      knowns.set(x, pick.value);
      derived.push({ symbol: x, formula: pick.formula, inputs: pick.inputs, value: pick.value });
    }
  }
  // Keep only the derivations needed for the target.
  const needed = new Set<string>([target]);
  const used: Derivation[] = [];
  for (const d of [...derived].reverse()) if (needed.has(d.symbol)) { used.unshift(d); d.inputs.forEach((i) => needed.add(i)); }
  return { derivations: used };
}

function prettyEquation(e: string): string {
  return e.replace(/\*/g, '·').replace(/theta_1°/g, 'θ₁').replace(/theta_2°/g, 'θ₂').replace(/theta_c°/g, 'θ_c').replace(/theta°/g, 'θ').replace(/1\/2/g, '½').replace(/sqrt/g, '√')
    .replace(/lambda/g, 'λ').replace(/omega/g, 'ω').replace(/\btau\b/g, 'τ').replace(/\bmu\b/g, 'μ').replace(/\beta\b/g, 'η').replace(/\bpi\b/g, 'π').replace(/\bdT\b/g, 'ΔT')
    .replace(/\bE_f\b/g, 'E').replace(/\bQ_h\b/g, 'Q').replace(/\bc_s\b/g, 'c').replace(/\bL_h\b/g, 'L').replace(/\bk_s\b/g, 'k').replace(/\bf_l\b/g, 'f').replace(/\bmag\b/g, 'M').replace(/\bF_a\b/g, 'F_app')
    .replace(/_1/g, '₁').replace(/_2/g, '₂').replace(/_/g, '');
}

function missingReport(target: string, knowns: ReadonlySet<string>): string {
  const options = FORMULAS.filter((f) => f.vars.includes(target) && f.solve[target] !== undefined)
    .map((f) => ({ f, missing: f.vars.filter((v) => v !== target && !knowns.has(v)) }))
    .sort((a, b) => a.missing.length - b.missing.length).slice(0, 3);
  const t = QUANTITIES[target]!;
  if (options.length === 0) return `No formula in the supported library gives ${t.name}.`;
  return `To find ${t.name} (${t.display}), the supported formulas need more information:\n${options.map((o) => `• ${o.f.name}: ${prettyEquation(o.f.equation)} — missing ${o.missing.map((m) => `${QUANTITIES[m]!.name} (${QUANTITIES[m]!.display})`).join(', ')}`).join('\n')}\nNo value was invented for the missing quantities.`;
}

function motionGraphs(u: number, a: number, t: number): GraphData[] {
  if (!(t > 0) || t > 1e6) return [];
  const n = 51;
  const ts = Array.from({ length: n }, (_, i) => (t * i) / (n - 1));
  const pos = ts.map((x) => [Number(x.toPrecision(10)), Number((u * x + 0.5 * a * x * x).toPrecision(10))] as [number, number]);
  const vel = ts.map((x) => [Number(x.toPrecision(10)), Number((u + a * x).toPrecision(10))] as [number, number]);
  const acc = ts.map((x) => [Number(x.toPrecision(10)), a] as [number, number]);
  const range = (pts: [number, number][]) => { const ys = pts.map((p) => p[1]); let lo = Math.min(...ys, 0); let hi = Math.max(...ys, 0); if (lo === hi) { lo -= 1; hi += 1; } return { min: lo, max: hi }; };
  const x = { label: 'time t', unit: 's', min: 0, max: t };
  return [
    validateGraph({ kind: 'position-time', title: 'Position–time graph (constant acceleration)', x, y: { label: 'displacement s', unit: 'm', ...range(pos) }, series: [{ label: 's = ut + ½at²', points: pos }], keyPoints: [] }),
    validateGraph({ kind: 'velocity-time', title: 'Velocity–time graph (slope = acceleration, area = displacement)', x, y: { label: 'velocity v', unit: 'm/s', ...range(vel) }, series: [{ label: 'v = u + at', points: vel }], keyPoints: [] }),
    validateGraph({ kind: 'acceleration-time', title: 'Acceleration–time graph (constant acceleration)', x, y: { label: 'acceleration a', unit: 'm/s²', ...range(acc) }, series: [{ label: 'a', points: acc }], keyPoints: [] }),
  ];
}

function forceDiagram(p: PhysicsProblem, values: ReadonlyMap<string, number>, used: readonly Formula[]): DiagramData | null {
  const ids = new Set(used.map((f) => f.id));
  const m = values.get('m'); const g = values.get('g');
  if (ids.has('newton-second') && values.has('F')) {
    const F = values.get('F')!;
    return validateDiagram({ kind: 'force-diagram', title: 'Free-body diagram (net force)', body: 'object', forces: [{ label: 'net force F', magnitude: Math.abs(F), directionDeg: F >= 0 ? 0 : 180 }], notes: ['Only the net force is known; individual forces (weight, normal force, friction) are not given, so they are not drawn.', 'The positive direction is taken to the right.'] });
  }
  if (ids.has('weight') && m !== undefined && g !== undefined) {
    const forces = [{ label: 'weight F_g = mg', magnitude: m * g, directionDeg: 270 }];
    const notes = ['Weight acts vertically downward from the centre of mass.'];
    if (p.flags.onSurface) { forces.push({ label: 'normal force F_N', magnitude: m * g, directionDeg: 90 }); notes.push('Assumed: the object rests on a horizontal surface with no vertical acceleration, so F_N = F_g (balanced forces, Newton’s 1st law).'); }
    return validateDiagram({ kind: 'force-diagram', title: 'Free-body diagram', body: 'object', forces, notes });
  }
  return null;
}

/** Formulas fully determined by given values that those values do not satisfy (beyond rounding). */
function inconsistentData(p: PhysicsProblem, skip: ReadonlySet<string>): ErrorFinding[] {
  const given = new Map([...p.knowns].filter(([, k]) => k.source === 'given'));
  if (given.size < 2) return [];
  const out: ErrorFinding[] = [];
  for (const f of FORMULAS) {
    if (skip.has(f.id) || (f.id === 'work' && given.has('theta')) || (f.id === 'torque' && given.has('theta'))) continue;
    if (!f.vars.every((v) => given.has(v))) continue;
    if (f.vars.some((v) => v === p.target)) continue;
    const vals = Object.fromEntries(f.vars.map((v) => [v, given.get(v)!.si]));
    const minSig = Math.min(...f.vars.map((v) => given.get(v)!.sigFigs));
    const tol = Math.max(0.02, 0.75 * 10 ** (1 - minSig));
    const scale = f.scale(vals);
    if (!(scale > 0)) continue;
    const rel = (2 * Math.abs(f.residual(vals))) / scale;
    if (rel > tol) {
      const list = f.vars.map((v) => given.get(v)!.text).join(', ');
      out.push({ kind: 'inconsistent-data', step: 0, stepText: list, confidence: 'certain', issue: `${list} do not satisfy ${f.name} (${prettyEquation(f.equation)}): they differ by about ${Math.round(rel * 100)}%.`, why: 'Every value in a formula is given, so the values must satisfy it; a difference larger than rounding means a measurement or a reading is wrong, or a value belongs to a different quantity.', correction: `Check which value is wrong; ${prettyEquation(f.equation)} must hold.`, hint: `Substitute the given values into ${prettyEquation(f.equation)}. Do both sides agree?` });
      if (out.length >= 3) break;
    }
  }
  return out;
}

/**
 * P2: the student's value equals the correct value rounded to the student's own significant figures,
 * at the precision of the data or finer. Before, only a 1.5 % band around the unrounded value was
 * accepted, so with data of one or two significant figures the engine's own rounded answer was
 * marked wrong ("13 m/s does not match the calculated 13 m/s" for 12.5 m/s). An answer rounded more
 * coarsely than the data ("10 m/s") is still judged by the 1.5 % band.
 */
function roundedAsWritten(written: number, si: number, correct: number, digits: string | undefined, sig: number): boolean {
  if (digits === undefined || !Number.isFinite(written) || written === 0 || !Number.isFinite(correct)) return false;
  const perUnit = si / written; // SI value of one written unit
  if (!(perUnit > 0) || !Number.isFinite(perUnit)) return false;
  const inWritten = Number((correct / perUnit).toPrecision(12)); // floating noise removed before rounding
  const { min, max } = sigFigInfo(digits);
  for (let s = Math.max(min, Math.min(sig, 15)); s <= Math.min(max, 15); s++) {
    if (Math.abs(Number(inWritten.toPrecision(s)) - written) <= 1e-9 * Math.max(1, Math.abs(written))) return true;
  }
  return false;
}

function checkAnswer(p: PhysicsProblem, correct: number, sig: number, used: readonly Formula[]): { finding: ErrorFinding | null; note?: string } {
  const sa = p.studentAnswer!;
  const t = QUANTITIES[p.target!]!;
  const shown = `${t.display} = ${sa.text}`;
  const correctText = `${t.display} = ${roundSig(correct, sig)}${unitOf(p.target!)}`;
  let si: number;
  if (sa.quantity === null) {
    if (sa.unitless === null) return { finding: null, note: 'Your answer could not be read as a number with a unit, so it was not checked.' };
    if (!sameDim(t.dim, DIM.none)) {
      return { finding: { kind: 'unit', step: 0, stepText: shown, confidence: 'certain', issue: 'The answer has no unit.', why: `A physical quantity needs a unit; ${t.name} is measured in ${siUnitOf(t)}.`, correction: correctText, hint: `What is the SI unit of ${t.name}?` } };
    }
    si = sa.unitless;
  } else {
    if (!sameDim(sa.quantity.u.dim, t.dim)) {
      return { finding: { kind: 'unit', step: 0, stepText: shown, confidence: 'certain', issue: `The unit ${sa.quantity.unit} is not a unit of ${t.name}.`, why: `${sa.quantity.unit} has dimension ${formatDim(sa.quantity.u.dim)}, but ${t.name} has dimension ${formatDim(t.dim)} (SI unit ${siUnitOf(t)}).`, correction: correctText, hint: 'Work out the units by putting the units of each quantity into the formula.' } };
    }
    si = sa.quantity.si;
  }
  const rel = (x: number) => Math.abs(x - correct) / Math.max(Math.abs(correct), 1e-300);
  const digits = (sa.quantity?.raw ?? sa.text).replace(/\s*[x×*·]\s*10.*$/, '').replace(/[eE][-+]?\d+.*$/, '').match(/-?\d+(?:\.\d*)?|\.\d+/)?.[0];
  if (rel(si) <= 0.015 || Math.abs(si - correct) < 1e-12 || roundedAsWritten(sa.quantity?.value ?? sa.unitless ?? Number.NaN, si, correct, digits, sig)) {
    // Right value: check the precision claimed (only over-precision is reported).
    const sf = digits === undefined ? 0 : sigFigInfo(digits).min; // Batch 4 (F): certain digits only
    if (sig < 90 && sf > sig + 2) return { finding: { kind: 'significant-figures', step: 0, stepText: shown, confidence: 'certain', issue: `The value is right but is written to ${sf} significant figures.`, why: `The least precise data have ${sig} significant figure${sig === 1 ? '' : 's'}, so the answer cannot be more precise than that.`, correction: correctText, hint: 'How many significant figures does the least precise value in the question have?' } };
    return { finding: null };
  }
  const ratio = si / correct;
  const near = (r: number) => Math.abs(ratio - r) <= 0.015 * Math.abs(r);
  if (used.some((f) => f.vars.includes('g')) && (near(10 / G_EARTH) || near(9.8 / G_EARTH))) return { finding: null, note: `Your answer matches g = ${near(10 / G_EARTH) ? '10' : '9.8'} m/s²; this solution used g = ${G_EARTH} m/s². Both are accepted if your course uses that value.` };
  const base = { step: 0, stepText: shown, correction: correctText } as const;
  if (near(-1)) return { finding: { ...base, kind: 'sign', confidence: 'likely', issue: 'The size is right but the sign (direction) is wrong.', why: `${t.name} is a ${t.vector ? 'vector, so its sign shows its direction relative to the chosen positive direction' : 'quantity whose sign matters here'}.`, hint: 'Choose a positive direction and check the sign of each velocity, force or displacement.' } };
  for (const [r, why, hint] of [
    [1000, 'It is 1000 times too large: a quantity given with a prefix such as k (kilo) or a gram value may not have been converted.', 'Convert every value to SI units (m, kg, s) before substituting.'],
    [0.001, 'It is 1000 times too small: check conversions between g and kg, mm and m, or ms and s.', 'Convert every value to SI units before substituting.'],
    [3.6, 'It is 3.6 times too large: km/h may not have been converted to m/s (divide by 3.6).', 'How many m/s is 1 km/h?'],
    [1 / 3.6, 'It is 3.6 times too small: check the conversion between km/h and m/s.', 'How many m/s is 1 km/h?'],
    [60, 'It is 60 times too large or the time was not converted from minutes to seconds.', 'Convert times to seconds.'],
    [1 / 60, 'It is 60 times too small: check the conversion of minutes to seconds.', 'Convert times to seconds.'],
    [3600, 'It is 3600 times off: check the conversion of hours to seconds.', 'Convert times to seconds.'],
  ] as const) {
    if (near(r)) return { finding: { ...base, kind: 'unit', confidence: 'likely', issue: 'The answer is off by a unit-conversion factor.', why, hint } };
  }
  const half = used.some((f) => /1\/2/.test(f.equation));
  if (half && (near(2) || near(0.5))) return { finding: { ...base, kind: 'formula', confidence: 'likely', issue: `The answer is ${near(2) ? 'twice' : 'half'} the correct value.`, why: 'The formula used contains a factor ½ that seems to have been left out or applied twice.', hint: 'Write the formula out in full before substituting, including any ½.' } };
  return { finding: { ...base, kind: 'arithmetic', confidence: 'certain', issue: `The value ${sa.text} does not match the calculated ${roundSig(correct, sig)}${unitOf(p.target!)}.`, why: 'Recalculating with the given data gives a different result.', hint: 'Check the formula, the substitution and the calculator steps one by one.' } };
}

/**
 * Quantities that can never be negative as given values: a minus sign on one is an impossible
 * question (or a misread mark), never a direction. Weight, forces, g, heights and lens distances
 * are left out: a sign convention may give them a sign.
 */
const GIVEN_NOT_NEGATIVE: ReadonlySet<string> = new Set(['m', 'm_1', 'm_2', 'M', 't', 'd', 'v_av', 'E_k', 'R', 'f', 'lambda', 'T', 'mu', 'r', 'n', 'c_s', 'L_h', 'k_s', 'E_e', 'eta', 'E_in']);

/**
 * P2: a unit conversion with the student's answer under it is converted and the answer checked.
 * Before, any answer line made the conversion be skipped and the question was refused for missing
 * data. The conversion itself stays unverified (the same factor would be used to check it).
 */
function checkConvertedAnswer(r: Mutable, p: PhysicsProblem, correct: number, sig: number): void {
  const sa = p.studentAnswer;
  if (sa === null || p.target === null) return;
  const ca = checkAnswer(p, correct, sig, []);
  const findings = ca.finding === null ? [] : [ca.finding];
  if (ca.note !== undefined) r.notices = [...r.notices, ca.note];
  r.status = 'checked';
  r.work = { status: findings.length > 0 ? 'incorrect' : sa.quantity === null && sa.unitless === null ? 'unverifiable' : 'correct', findings, checkedSteps: [{ line: `${QUANTITIES[p.target]!.display} = ${sa.text}`, ok: findings.length === 0 }] };
  if (findings.length > 0) r.hints = [...findings.map((f) => f.hint), ...r.hints];
}

function checkFormulas(p: PhysicsProblem): ErrorFinding[] {
  const out: ErrorFinding[] = [];
  const dims = dimsTable();
  p.studentFormulas.slice(0, 6).forEach((sf, i) => {
    // A line still holding a LaTeX command was not read: it is unverifiable, never a proven error.
    if (/\\[A-Za-z]/.test(sf.line)) return;
    let rhs;
    try { rhs = parseExpression(normalizeMathText(sf.rhs.replace(/\bKE\b|\bEk\b/g, 'E_k').replace(/\bPE\b|\bEp\b/g, 'E_p').replace(/λ/g, 'lambda'))); } catch { return; }
    const lhsInfo = QUANTITIES[sf.lhs]!;
    let d;
    try { d = dimensionOf(rhs, dims); } catch (e) {
      if (e instanceof DimensionError) out.push({ kind: 'formula', step: i + 1, stepText: sf.line, confidence: 'certain', issue: 'The right-hand side mixes quantities that cannot be added or combined this way.', why: e.message, correction: 'Check the formula in your formula sheet.', hint: 'Only quantities with the same units can be added or subtracted.' });
      return;
    }
    if (!sameDim(d, lhsInfo.dim)) {
      const lib = FORMULAS.find((f) => f.vars[0] === sf.lhs && f.equation.startsWith(`${sf.lhs} =`));
      out.push({ kind: 'formula', step: i + 1, stepText: sf.line, confidence: 'certain', issue: `This formula is not dimensionally consistent: ${lhsInfo.display} has units ${formatDim(lhsInfo.dim)} but the right-hand side has units ${formatDim(d)}.`, why: 'Both sides of a correct physics equation must have the same units.', correction: lib === undefined ? 'Check the formula in your formula sheet.' : `The usual formula is ${lib.equation.replace(/\*/g, '·').replace(/_/g, '').replace('1/2', '½')}.`, hint: 'Put the units of each quantity into the formula and see whether both sides match.' });
    }
  });
  return out;
}


/**
 * A unit the question asks the answer to be given in ("Find the speed in km/h"). Only the
 * question sentence is read, and only a token that parses as a known unit counts (R9-P05).
 */
function dimName(d: Unit['dim']): string {
  const names: [Unit['dim'], string][] = [[DIM.length, 'length'], [DIM.mass, 'mass'], [DIM.time, 'time'], [DIM.velocity, 'speed or velocity'], [DIM.acceleration, 'acceleration'], [DIM.force, 'force'], [DIM.energy, 'energy (or torque)'], [DIM.power, 'power'], [DIM.momentum, 'momentum or impulse'], [DIM.charge, 'charge'], [DIM.voltage, 'potential difference'], [DIM.resistance, 'resistance'], [DIM.frequency, 'frequency'], [DIM.current, 'current'], [DIM.pressure, 'pressure'], [DIM.temperature, 'temperature']];
  return names.find(([k]) => sameDim(k, d))?.[1] ?? formatDim(d);
}

function requestedUnit(lines: readonly string[]): { text: string; unit: Unit } | null {
  const sentences = lines.join('\n').split(/(?<=[.?!])\s+|\n/).map((x) => x.trim()).filter((x) => x.length > 0);
  const q = [...sentences].reverse().find((x) => x.includes('?') || /^(find|calculate|determine|what|how|work out|give)/i.test(x));
  if (q === undefined) return null;
  // At the end ("… in kJ?"), or (R3) between commas ("the energy, in kJ, of …") or straight after the
  // quantity asked for ("find the force in kN on …"): before, those two were ignored, even "in kg" for a force.
  const UNIT = '([A-Za-zΩµμ°][A-Za-zΩµμ°/·*^\\d²³]{0,11})';
  const m = new RegExp(`\\b(?:in|into|in units of)\\s+${UNIT}\\s*[?.!]?\\s*$`).exec(q)
    ?? new RegExp(`,\\s*in\\s+${UNIT}\\s*,`).exec(q)
    ?? new RegExp(`^(?:find|calculate|determine|work out|give|what is)\\s+(?:the\\s+|its\\s+)?(?:[a-z-]+\\s+){0,2}?[a-z-]+\\s+in\\s+${UNIT}(?=[\\s?.!,]|$)`, 'i').exec(q);
  if (m === null || /^(a|an|the|it|total|air|water|space|vacuum)$/i.test(m[1]!)) return null;
  try { return { text: m[1]!, unit: parseUnit(m[1]!) }; } catch { return null; }
}

/** Batch 4 (F): the rounding statement, labelled when a whole number of unstated precision limits it. */
function sigNotice(sig: number, knowns: readonly Known[]): string {
  const base = `Significant figures: the answer is rounded to ${sig} (the least precise given value). Exact values from words such as "from rest" do not limit precision.`;
  const vague = knowns.filter((k) => k.source === 'given' && k.unspecified === true && k.si !== 0 && k.sigFigs <= sig);
  if (vague.length === 0) return base;
  const names = vague.slice(0, 3).map((k) => `"${k.text.replace(/^.*= /, '')}"`).join(', ');
  return `Significant figures: ${names} ${vague.length === 1 ? 'is a whole number whose' : 'are whole numbers whose'} precision is not stated (no decimal point), so the number of significant figures in the data is not known. The answer is rounded to ${sig} significant figures as a working precision; this is an approximation choice, not a measured property of the data. Exact values from words such as "from rest" do not limit precision.`;
}

const ti0 = (sym: string): string => QUANTITIES[sym]?.display ?? sym;

/**
 * P2: the student's answer written on the line(s) under a question (in any mode, as the formula
 * engine already reads "v = 10 m/s" under "Find its final velocity"). The dedicated modules read
 * only "Answer: …" or "I got …", so a bare "R = 2.0 ohm" under "3.0 Ω and 6.0 Ω in parallel" was a
 * third resistor ("R_eq = 1.0 Ω", verified) and "a = 4.9 m/s²" under an incline was taken as g.
 * The lines after the question are read as the student's work only when ALL of these hold: a module
 * solves the question without them; the last line is one value with a unit (after its last "=");
 * that value is of a quantity the answer gives (same dimension); and it is not written as an
 * initial value (u, v₀, vᵢ). Otherwise nothing changes. Only the final value is checked.
 */
const ASKED = /\b(?:find|calculate|determine|work out|what|how|show)\b|\?/i;
const INITIAL_VALUE = /^(?:u[\w₀-₉']*|v_?(?:0|₀|i|o)|v_?[\d₀-₉]_?i|initial[\w ]*)$/i;
const MAX_WORK_LINES = 8;
const BARE_NUMBER = /^-?\d+(?:\.\d+)?(?:\s*[×x]\s*10\^\s*-?\d+)?$/;
/**
 * P2: "a = 4.5" under "Find the acceleration and the tension": a value with no unit. Its quantity is the
 * one the answer names with the same letter (a = 3.3 m/s²): the value is checked in that unit and the
 * missing unit is marked, as the core does ("The answer has no unit."). Before, the multi-quantity
 * modules ignored the line, so a wrong value was neither marked nor mentioned. A letter the answer
 * does not name is not guessed at.
 */
function unitlessAnswer(lines: readonly string[], ask: number, symbol: string, tail: string, budget: Budget): ScientificResult | null {
  if (lines.length - 2 !== ask) return null;
  const question = lines.slice(0, ask + 1);
  const alone = analyzeAdvancedPhysics(question, budget);
  if (alone === null || alone.status !== 'solved' || alone.answer === undefined) return null;
  const sym = symbol.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`(?:^|[\\s;(])${sym}\\s*=\\s*-?[\\d.]+(?:\\s*×\\s*10\\^-?\\d+)?\\s*([^\\s;,()]+)`).exec(alone.answer.text);
  if (m === null || /^\d/.test(m[1]!)) return null;
  const unit = m[1]!;
  const checked = analyzeAdvancedPhysics([...question, `Answer: ${tail} ${unit}`], budget);
  if (checked === null || checked.status !== 'checked' || checked.work === undefined) return null;
  const shown = `${symbol} = ${tail}`;
  const noUnit: ErrorFinding = { kind: 'unit', step: 0, stepText: shown, confidence: 'certain', issue: 'The answer has no unit.', why: `A physical quantity needs a unit; ${symbol} is measured in ${unit}.`, correction: `${symbol} = ${m[0]!.replace(/^[\s;(]/, '').replace(new RegExp(`^${sym}\\s*=\\s*`), '')}`, hint: `What is the unit of ${symbol}?` };
  // The value's own check, in the unit the answer uses; the line is read as written.
  const findings = [...checked.work.findings.map((f) => ({ ...f, stepText: shown, issue: f.issue.split(`${tail} ${unit}`).join(tail) })), noUnit];
  return Object.freeze({
    ...checked,
    interpretation: `${checked.interpretation ?? ''}`.replace(`${tail} ${unit}`, `${tail} (no unit written; checked as ${unit})`),
    work: { status: 'incorrect' as const, findings, checkedSteps: [{ line: shown, ok: false }] },
    hints: [findings[0]!.hint, ...checked.hints.filter((h) => h !== findings[0]!.hint)],
  });
}

function answerUnderQuestion(lines: readonly string[], budget: Budget): ScientificResult | null {
  if (lines.length < 2 || /\b(?:my answer|i got|answer\s*[:=])/i.test(lines.join('\n'))) return null;
  let ask = -1;
  for (let i = lines.length - 2; i >= 0; i--) if (ASKED.test(lines[i]!)) { ask = i; break; }
  if (ask < 0 || lines.length - 1 - ask > MAX_WORK_LINES) return null;
  const last = normalizeUnits(lines[lines.length - 1]!.trim().replace(/\.$/, ''));
  const named = /^\s*([^=]{1,12}?)\s*=/.exec(last);
  const initial = named !== null && INITIAL_VALUE.test(named[1]!.replace(/\s+/g, '')) ? named[1]!.replace(/\s+/g, '') : null;
  const tail = last.includes('=') ? last.slice(last.lastIndexOf('=') + 1).trim() : last.trim();
  let value: Quantity | undefined;
  try { const qs = findQuantities(tail); value = qs.length === 1 ? qs[0] : undefined; } catch { return null; }
  if (value === undefined && named !== null && BARE_NUMBER.test(tail)) return unitlessAnswer(lines, ask, named[1]!.trim(), tail, budget);
  if (value === undefined || tail.slice(0, value.index).trim() !== '') return null;
  const rest = tail.slice(value.index + value.raw.length).trim();
  if (rest.length > 40 || /\d|=/.test(rest)) return null;
  const question = lines.slice(0, ask + 1);
  const alone = analyzeAdvancedPhysics(question, budget);
  if (alone === null || alone.status !== 'solved' || alone.answer === undefined) return null;
  // An initial value (u, v₀) is the answer only when the answer is that quantity ("launch speed u = 21 m/s").
  if (initial !== null && !new RegExp(`(?:^|[\\s;(])${initial.replace(/[^\w₀-₉']/g, '')}\\s*=`).test(alone.answer.text)) return null;
  let asked: Quantity[];
  try { asked = findQuantities(normalizeUnits(alone.answer.text)); } catch { return null; }
  if (!asked.some((q) => sameDim(q.u.dim, value.u.dim))) return null;
  const checked = analyzeAdvancedPhysics([...question, `Answer: ${tail}`], budget);
  if (checked === null || checked.status !== 'checked') return null;
  const working = lines.length - 2 - ask;
  if (working === 0) return checked;
  const range = working === 1 ? `Line ${ask + 2} is` : `Lines ${ask + 2}–${lines.length - 1} are`;
  return Object.freeze({ ...checked, notices: [...checked.notices, `${range} read as your working; only your final value (${tail}) was checked, and the working above it was not checked.`] });
}

export function analyzePhysics(recognized: readonly string[], budget: Budget): ScientificResult {
  // Recognized maths regions arrive as LaTeX ("m=5\,\mathrm{kg}"): read them in plain notation.
  const lines = recognized.map(physicsPlainText);
  if (lines.join('\n').length > LIMITS.maxInputChars) return unsupportedResult('physics', 'unsupported', 'The question is longer than the supported limit.', 'limit');
  // D-29: stated air resistance is never answered with the drag-free model.
  const drag = statedDragReason(lines.join('\n'));
  if (drag !== null) return unsupportedResult('physics', 'unsupported', drag, 'stated-condition');
  const answered = answerUnderQuestion(lines, budget);
  if (answered !== null) return answered;
  const special = analyzeAdvancedPhysics(lines, budget);
  if (special !== null) return special;
  const p = extractProblem(lines);
  const r: Mutable = baseResult('physics', 'physics-problem');
  const knownList = [...p.knowns.values()];
  r.interpretation = [
    knownList.length > 0 ? `Known: ${knownList.map((k) => k.text).join('; ')}` : 'Known: (no values with units found)',
    `Unknown: ${p.target === null ? '(not identified)' : `${QUANTITIES[p.target]!.name} (${QUANTITIES[p.target]!.display})`}`,
    ...(p.studentAnswer !== null ? [`Your answer: ${p.studentAnswer.text}`] : []),
  ].join('\n');
  for (const [symbol, k] of p.knowns) {
    if (!GIVEN_NOT_NEGATIVE.has(symbol) || !(k.si < 0)) continue;
    const q = QUANTITIES[symbol]!;
    return unsupportedResult('physics', 'ambiguous', `A ${q.name} cannot be negative, but the question gives ${k.text}. Check the value as written (a mark may have been read as a minus sign).`, 'extraction', r.interpretation);
  }
  const findings: ErrorFinding[] = [];
  for (const u of p.unitErrors) {
    findings.push({ kind: 'unit', step: 0, stepText: u.text, confidence: 'certain', issue: `The unit ${u.got} does not fit ${QUANTITIES[u.symbol]!.name}.`, why: `${QUANTITIES[u.symbol]!.name} is measured in ${u.expected}; ${u.got} measures a different kind of quantity.`, correction: `Write ${QUANTITIES[u.symbol]!.display} with a unit of ${u.expected} (or a multiple such as k${u.expected}).`, hint: 'Check which quantity each value describes and its unit.' });
  }
  findings.push(...checkFormulas(p));
  if (p.target === null) {
    if (findings.length > 0) { r.status = 'checked'; r.work = { status: 'incorrect', findings, checkedSteps: [] }; r.hints = findings.map((f) => f.hint); r.concepts = [CONCEPTS.scalarVector!]; return Object.freeze(r); }
    return unsupportedResult('physics', 'ambiguous', 'The unknown quantity could not be identified. Write what you want to find, for example "a = ?" or "Find the acceleration."', 'target', r.interpretation);
  }
  if (p.unitErrors.length > 0) {
    r.status = 'checked'; r.work = { status: 'incorrect', findings, checkedSteps: [] }; r.hints = findings.map((f) => f.hint);
    r.reason = 'A value has a unit that does not match its quantity.';
    return Object.freeze(r);
  }
  if (p.ambiguities.length > 0) return unsupportedResult('physics', 'ambiguous', p.ambiguities.join('\n'), 'extraction', r.interpretation);

  const values = new Map<string, number>([...p.knowns].map(([k, v]) => [k, v.si]));
  const notices: string[] = [...p.notices];
  const steps: Step[] = [];
  const assumptions = new Set<string>();
  const sourceKnowns = new Map<string, Known>(p.knowns);
  // Distance/height as displacement for straight-line motion; free fall; g.
  const target = p.target;
  const given = p.knowns.get(target);
  if (given !== undefined && given.conversion !== undefined) {
    // A unit conversion only (for example rpm → rad/s): no formula is needed.
    const ti0 = QUANTITIES[target]!;
    r.steps = [{ text: 'Write down the given value.', math: given.text }, { text: `Convert to SI units (${siUnitOf(ti0)}).`, math: given.conversion, checked: true }, { text: `Round to ${given.sigFigs} significant figures (as given).`, math: fmt(target, given.si, given.sigFigs) }];
    r.answer = { text: fmt(target, given.si, given.sigFigs), approximate: `unrounded: ${Number(given.si.toPrecision(8))}${unitOf(target)}` };
    r.task = 'unit-conversion';
    // Label audit: a conversion applies the defined factor; nothing checks the factor independently,
    // so the result is not labelled verified (the factor and the arithmetic are shown in the steps).
    r.notices = [`Only a unit conversion was needed: ${ti0.name} was given in another unit.`, NOT_CHECKED_CONVERSION, ...(given.unspecified === true ? [sigNotice(given.sigFigs, [given])] : []), ...(target === 'omega' ? ['1 revolution = 2π rad and 1 min = 60 s, so 1 rpm = 2π/60 rad/s.'] : [])];
    r.hints = [`Write the conversion factor for ${given.text.replace(/^.*= /, '')} into SI units.`];
    r.concepts = [CONCEPTS.sigfigs!];
    checkConvertedAnswer(r, p, given.si, given.sigFigs);
    return Object.freeze(r);
  }
  const wantConv = requestedUnit(lines);
  if (given === undefined && p.givenTarget !== null && wantConv !== null && sameDim(wantConv.unit.dim, p.givenTarget.u.dim)) {
    // "A car moves at 72 km/h. What is its speed in m/s?": a conversion of the stated value only.
    const g = p.givenTarget; const ti1 = QUANTITIES[target]!;
    const conv = g.si / wantConv.unit.factor;
    r.steps = [{ text: 'Write down the given value.', math: `${ti1.display} = ${g.raw}` }, { text: `Convert to ${wantConv.text} (1 ${g.unit} = ${Number((g.u.factor / wantConv.unit.factor).toPrecision(10))} ${wantConv.text}).`, math: `${g.raw} = ${Number(conv.toPrecision(8))} ${wantConv.text}`, checked: true }, { text: `Round to ${g.sigFigs} significant figure${g.sigFigs === 1 ? '' : 's'} (as given).`, math: `${ti1.display} = ${roundSig(conv, g.sigFigs)} ${wantConv.text}` }];
    r.answer = { text: `${ti1.display} = ${roundSig(conv, g.sigFigs)} ${wantConv.text}`, ...(Number(roundSig(conv, g.sigFigs).replace(/ × 10\^/, 'e')) !== Number(conv.toPrecision(8)) ? { approximate: `unrounded: ${Number(conv.toPrecision(8))} ${wantConv.text}` } : {}) };
    r.task = 'unit-conversion';
    // Label audit: converting back uses the same factors, so it is not an independent check.
    r.notices = [`Only a unit conversion was needed: ${ti1.name} was given in ${g.unit}.`, NOT_CHECKED_CONVERSION];
    r.hints = [`Write the conversion factor between ${g.unit} and ${wantConv.text}.`];
    r.concepts = [CONCEPTS.sigfigs!];
    checkConvertedAnswer(r, p, g.si, g.sigFigs);
    return Object.freeze(r);
  }
  const skip = new Set<string>([...(p.flags.incline ? ['normal-flat'] : []), ...(p.flags.friction ? [] : ['net-force-friction'])]);
  // Inconsistent data: a formula whose every quantity was given must be satisfied by the values.
  const inconsistent = inconsistentData(p, skip);
  if (inconsistent.length > 0) {
    const out: Mutable = { ...unsupportedResult('physics', 'ambiguous', `The given values do not agree with each other: ${inconsistent.map((f) => f.issue).join(' ')} Check the measurements (or which quantity each value describes) before calculating.`, 'inconsistent-data', r.interpretation) } as Mutable;
    out.work = { status: 'incorrect', findings: inconsistent, checkedSteps: [] };
    out.hints = inconsistent.map((f) => f.hint);
    return Object.freeze(out);
  }
  const tryChain = () => chain(target, new Map(values), budget, skip);
  let res = tryChain();
  if (!values.has(target) && (res.derivations.length === 0 || !res.derivations.some((d) => d.symbol === target)) && res.problem === undefined) {
    if (!values.has('s') && (values.has('d') || (values.has('h') && p.flags.freeFall))) {
      const from = values.has('d') ? 'd' : 'h';
      values.set('s', values.get(from)!);
      sourceKnowns.set('s', { ...p.knowns.get(from)!, symbol: 's' });
      notices.push(`The ${QUANTITIES[from]!.name} is used as the displacement s (straight-line motion in one direction${from === 'h' ? ', downward taken as positive' : ''}).`);
    }
    if (target === 'd' || target === 'h') { /* computed through s below */ }
    if (p.flags.freeFall && !values.has('a')) {
      values.set('a', G_EARTH); assumptions.add(`Free fall: a = g = ${G_EARTH} m/s² downward (downward positive), air resistance neglected.`);
      sourceKnowns.set('a', { symbol: 'a', si: G_EARTH, sigFigs: 3, source: 'assumed', text: `a = g = ${G_EARTH} m/s²` });
    }
    res = tryChain();
  }
  if ((target === 'd' || target === 'h') && !res.derivations.some((d) => d.symbol === target)) {
    const viaS = chain('s', new Map(values), budget, skip);
    if (viaS.derivations.some((d) => d.symbol === 's')) { res = { derivations: viaS.derivations }; notices.push(`The ${QUANTITIES[target]!.name} equals the size of the displacement s for straight-line motion in one direction.`); }
  }
  const usesG = (rr: typeof res) => rr.derivations.length === 0 && FORMULAS.some((f) => f.vars.includes(target) && f.vars.includes('g'));
  if (!values.has('g') && (p.flags.earth || usesG(res)) && !res.derivations.some((d) => d.symbol === target)) {
    values.set('g', G_EARTH);
    const again = tryChain();
    if (again.derivations.some((d) => d.symbol === target) || again.problem !== undefined) {
      res = again;
      assumptions.add(`g = ${G_EARTH} m/s² (near Earth’s surface). If your course uses 9.8 or 10 m/s², the answer changes slightly.`);
      sourceKnowns.set('g', { symbol: 'g', si: G_EARTH, sigFigs: 3, source: 'assumed', text: `g = ${G_EARTH} m/s²` });
    } else values.delete('g');
  }
  if (res.problem !== undefined) {
    // Impossible or inconsistent data: ask the student to check the values (never guess).
    return unsupportedResult('physics', 'ambiguous', `${res.problem.formula.name}: ${res.problem.text}${res.problem.kind === 'impossible' ? ' Check the given values and their signs.' : ''}`, 'physics-problem', r.interpretation);
  }
  const final = res.derivations.find((d) => d.symbol === target) ?? (target === 'd' || target === 'h' ? res.derivations.find((d) => d.symbol === 's') : undefined);
  // Closure (the D-29 rule): a given coefficient of friction is never silently left out. When the
  // only force given reads as the net force, its role is asked instead of answering a = F/m.
  if (final !== undefined && p.knowns.has('mu') && p.knowns.has('F') && target !== 'mu' && !res.derivations.some((d) => d.inputs.includes('mu'))
    && res.derivations.some((d) => d.inputs.includes('F')) && !/\b(?:net|resultant|unbalanced)\s+force\b/i.test(lines.join(' '))) {
    return unsupportedResult('physics', 'ambiguous', 'The coefficient of friction is given, but the force in the question reads as the net force, so friction would be left out. Say whether the force is the applied force (for example "applied force = 40 N") or the net force.', 'stated-condition', r.interpretation);
  }
  if (final === undefined) {
    const report = missingReport(target, new Set(values.keys()));
    const out: Mutable = { ...unsupportedResult('physics', 'ambiguous', report, 'missing-variable', r.interpretation) } as Mutable;
    out.hints = ['List the quantities you know, with units, and the one you want.', 'Choose a formula that contains the unknown and only quantities you know.'];
    return Object.freeze(out);
  }

  // Values after solving (unrounded) and significant figures of the given data.
  const allValues = new Map(values);
  for (const d of res.derivations) allValues.set(d.symbol, d.value);
  const givenSig = [...sourceKnowns.values()].filter((k) => k.source === 'given' && k.si !== 0).map((k) => k.sigFigs);
  const sig = Math.max(1, Math.min(...(givenSig.length > 0 ? givenSig : [3])));
  const conversions = [...sourceKnowns.values()].filter((k) => k.conversion !== undefined);
  steps.push({ text: 'Write down the known quantities.', math: [...sourceKnowns.values()].map((k) => k.text).join('; ') });
  for (const k of conversions) steps.push({ text: 'Convert to SI units.', math: k.conversion!, checked: true });
  const ti = QUANTITIES[target]!;
  steps.push({ text: `Identify the unknown: ${ti.name} (${ti.display}), a ${ti.vector ? 'vector quantity (it has a direction)' : 'scalar quantity'} measured in ${siUnitOf(ti) || 'degrees'}.` });
  for (const d of res.derivations) {
    const f = d.formula; const re = f.solve[d.symbol]!;
    steps.push({ text: `Choose the formula: ${f.name}, ${prettyEquation(f.equation)}. It contains ${QUANTITIES[d.symbol]!.display} and only known quantities.` });
    steps.push({ text: `Rearrange for ${QUANTITIES[d.symbol]!.display}.`, math: `${QUANTITIES[d.symbol]!.display} = ${re.expr}` });
    steps.push({ text: 'Substitute the values in SI units.', math: d.inputs.map((i) => `${QUANTITIES[i]!.display} = ${Number(allValues.get(i)!.toPrecision(8))}${unitOf(i)}`).join(', ') });
    steps.push({ text: 'Calculate.', math: `${QUANTITIES[d.symbol]!.display} = ${Number(d.value.toPrecision(8))}${unitOf(d.symbol)}`, checked: true });
    if (re.note !== undefined) notices.push(re.note);
    f.assumptions.forEach((a) => assumptions.add(a));
    const q = QUANTITIES[d.symbol]!;
    if (q.constraint === 'positive' && !(d.value > 0)) return unsupportedResult('physics', 'ambiguous', `The calculation gives ${q.name} = ${roundSig(d.value, 4)}${unitOf(d.symbol)}, which is not physically possible (it must be positive). Check the given values and their signs.`, 'constraint', r.interpretation);
    if (q.constraint === 'non-negative' && d.value < -1e-12) return unsupportedResult('physics', 'ambiguous', `The calculation gives a negative ${q.name}, which is not physically possible. Check the given values and their signs.`, 'constraint', r.interpretation);
  }
  const value = final.value;
  if (p.givenTarget !== null) {
    // R9-P09: the question states a value for the quantity it asks for. Compare it with the value the
    // other givens imply; a disagreement is contradictory data, not a student error.
    const g = p.givenTarget; const half = 0.5 * 10 ** (Math.floor(Math.log10(Math.abs(g.si) || 1)) - g.sigFigs + 1);
    const agree = Math.abs(g.si - value) <= Math.max(half, 0.02 * Math.abs(value));
    const implied = `${fmt(target, value, Math.max(2, g.sigFigs))}`;
    if (!agree) {
      const out: Mutable = { ...unsupportedResult('physics', 'ambiguous', `The given values contradict each other: the question states ${ti0(target)} = ${g.raw}, but the other values give ${implied} (${res.derivations.map((d) => d.formula.name).join(', ')}). They do not agree, so no single answer can be given. Check which values are correct (or whether "${g.raw}" is meant to be your answer: write it as "My answer: ${g.raw}").`, 'inconsistent-data', r.interpretation) } as Mutable;
      out.notices = [`Contradictory data: ${g.raw} conflicts with ${implied} calculated from the other given values.`];
      out.hints = ['Check each given value against the question.', 'If one of the values is your own answer, write it after "My answer:".'];
      return Object.freeze(out);
    }
    notices.push(`The question already states ${ti0(target)} = ${g.raw}; the other given values agree with it (they give ${implied}).`);
  }
  const answerSymbol = target;
  const shownValue = answerSymbol === 'd' || answerSymbol === 'h' ? Math.abs(value) : value;
  steps.push({ text: `Round to ${sig} significant figure${sig === 1 ? '' : 's'} ${[...sourceKnowns.values()].some((k) => k.source === 'given' && k.unspecified === true && k.si !== 0 && k.sigFigs <= sig) ? ' (a working precision: some given whole numbers do not state their precision)' : ' (the fewest in the given data)'}.`, math: fmt(answerSymbol, shownValue, sig) });
  const direction = answerSymbol === 'F_g' ? ' (downward)' : ti.vector && value < 0 ? ' (the negative sign means opposite to the chosen positive direction)' : '';
  r.answer = { text: `${fmt(answerSymbol, shownValue, sig)}${direction}`, ...(Number(roundSig(shownValue, sig).replace(/ × 10\^/, 'e')) !== Number(shownValue.toPrecision(8)) ? { approximate: `unrounded: ${Number(shownValue.toPrecision(8))}${unitOf(answerSymbol)}` } : {}) };
  const wantUnit = requestedUnit(lines);
  if (wantUnit !== null) {
    if (sameDim(wantUnit.unit.dim, ti.dim) && wantUnit.unit.factor !== 1) {
      const conv = shownValue / wantUnit.unit.factor;
      steps.push({ text: `Convert to the requested unit (1 ${wantUnit.text} = ${Number(wantUnit.unit.factor.toPrecision(10))} ${siUnitOf(ti)}).`, math: `${roundSig(shownValue, sig)} ${siUnitOf(ti)} = ${roundSig(conv, sig)} ${wantUnit.text}`, checked: true });
      // R9-P08: the requested unit leads; the SI value follows in brackets.
      const siText = r.answer.text.replace(direction, '').replace(/^[^=]*=\s*/, '');
      const unrounded = `unrounded: ${Number(conv.toPrecision(8))} ${wantUnit.text}`;
      r.answer = { text: `${ti.display} = ${roundSig(conv, sig)} ${wantUnit.text} (= ${siText})${direction}`, ...(Number(roundSig(conv, sig).replace(/ × 10\^/, 'e')) !== Number(conv.toPrecision(8)) ? { approximate: unrounded } : {}) };
    } else if (!sameDim(wantUnit.unit.dim, ti.dim)) {
      notices.unshift(`The question asks for the answer in ${wantUnit.text}, but ${wantUnit.text} is not a unit of ${ti.name} (${wantUnit.text} is a unit of ${dimName(wantUnit.unit.dim)}; ${ti.name} is measured in ${siUnitOf(ti) || 'degrees'}). The answer is given in ${siUnitOf(ti) || 'degrees'}; check which quantity is wanted.`);
    }
  }
  r.steps = steps;
  // Verification: every formula used is satisfied by the final values; units are consistent.
  const residualOk = res.derivations.every((d) => {
    const vals = Object.fromEntries(d.formula.vars.map((v) => [v, allValues.get(v)!]));
    return Math.abs(d.formula.residual(vals)) <= 1e-9 * Math.max(1, d.formula.scale(vals));
  });
  r.verification = { method: 'Substitution back into each formula used, and a dimension check', passed: residualOk, detail: `${res.derivations.map((d) => d.formula.name).join(', ')}: ${residualOk ? 'satisfied by the result' : 'NOT satisfied'}; every given unit matches its quantity and the answer is in ${siUnitOf(ti) || 'degrees'} ✓` };
  r.notices = [...notices, ...[...assumptions].map((a) => `Assumption: ${a}`), sigNotice(sig, [...sourceKnowns.values()])];
  const usedFormulas = res.derivations.map((d) => d.formula);
  r.hints = [
    `List what you know (with units, converted to SI) and what you need: ${ti.name}.`,
    `Find a formula that links ${ti.display} with quantities you already know${usedFormulas.length > 1 ? ' — you may need an intermediate quantity first' : ''}.`,
    `Rearrange the formula for ${ti.display} before substituting numbers.`,
  ];
  const topics = [...new Set(usedFormulas.map((f) => f.topic))];
  r.concepts = [...topics.map((t) => CONCEPTS[t]!), ...usedFormulas.map((f) => ({ name: f.name, text: f.explanation.startsWith(`${f.name}: `) ? f.explanation.slice(f.name.length + 2) : f.explanation })), ...(ti.vector ? [CONCEPTS.scalarVector!] : []), CONCEPTS.sigfigs!];
  r.examTips = ['Write the formula, then the rearranged formula, then the substitution with units, then the answer with units.', 'Convert every value to SI units first (km/h → m/s, g → kg, min → s).', 'Give the answer to the same number of significant figures as the least precise data.', ...(ti.vector ? ['State the direction for vector answers (or use a sign with a stated positive direction).'] : [])];
  r.task = topics.join('+');
  // Graphs and diagrams.
  // S6-F10: a graph or diagram outside the plotting limits is omitted; the verified answer stays.
  const omitted = (what: string) => { r.notices = [...r.notices, `The ${what} was omitted because its values are outside the supported plotting range; the answer above is unaffected.`]; };
  if (topics.includes('kinematics') && allValues.has('u') && allValues.has('a') && allValues.has('t')) {
    try { r.graphs = motionGraphs(allValues.get('u')!, allValues.get('a')!, allValues.get('t')!); } catch (e) { if (e instanceof LimitError) omitted('motion graph'); else throw e; }
  }
  try { const fd = forceDiagram(p, allValues, usedFormulas); if (fd !== null) r.diagrams = [fd]; } catch (e) { if (e instanceof LimitError) omitted('force diagram'); else throw e; }
  // Student work.
  if (p.studentAnswer !== null || findings.length > 0) {
    const ca = p.studentAnswer === null ? { finding: null } : checkAnswer(p, shownValue, sig, usedFormulas);
    if (ca.finding !== null) findings.push(ca.finding);
    if (ca.note !== undefined) r.notices = [...r.notices, ca.note];
    r.status = 'checked';
    // P2: an answer that could not be read is never marked with a tick.
    const status = findings.length > 0 ? 'incorrect' : p.studentAnswer?.quantity === null && p.studentAnswer?.unitless === null ? 'unverifiable' : 'correct';
    r.work = { status, findings, checkedSteps: p.studentAnswer === null ? [] : [{ line: `${ti.display} = ${p.studentAnswer.text}`, ok: status === 'unverifiable' ? null : findings.length === 0 }] };
    if (findings.length > 0) r.hints = [...findings.map((f) => f.hint), ...r.hints];
  }
  return Object.freeze(r);
}

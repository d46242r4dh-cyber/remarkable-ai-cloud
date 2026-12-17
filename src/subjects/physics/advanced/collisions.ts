// Agent 3 (Batch 4): head-on (one-dimensional) collisions of two objects.
//   Perfectly inelastic ("stick together"): v = (m₁u₁ + m₂u₂)/(m₁ + m₂).
//   Elastic: v₁ = ((m₁ − m₂)u₁ + 2m₂u₂)/(m₁ + m₂),  v₂ = ((m₂ − m₁)u₂ + 2m₁u₁)/(m₁ + m₂).
//   One final velocity given: the other from conservation of momentum.
// Sign convention: positive is the direction object 1 (the first mass named) moves initially.
// A direction is never guessed: a second moving object needs "towards each other", "in the same
// direction", "left/right" or a signed value. A result that would increase the total kinetic
// energy, or make the objects pass through each other, is physically impossible and is refused.
// Verification is independent of the formula used: the total momentum and the kinetic energy
// are recomputed object by object from the final velocities.
import type { Budget } from '../../math/shared/limits.ts';
import type { ErrorFinding, ScientificResult, Step } from '../../math/shared/result.ts';
import { baseResult, unsupportedResult } from '../../math/shared/result.ts';
import { findQuantities } from '../quantities.ts';
import type { Quantity } from '../quantities.ts';
import { DIM, sameDim } from '../units.ts';
import { sigOf, show, clean, splitAnswer, answerQuantities, checkValue, workStatus, normalizeUnits } from './common.ts';

const AFTER = /\b(after the (collision|impact|crash)|after(wards)?\b(?! (it|they) (collide|hit|strike))|then\b|subsequently|rebounds?|bounces? (back|off)|as a result)/i;
const REST = /\b(stationary|at rest|not moving|initially at rest|is at rest|stops|comes to rest|comes to a stop|at a standstill)\b/;
const STICK = /stick(s)? (together|to)|stuck together|coalesce|couple(s|d)? together|join(s)? together|move (off )?together|moving together|combine|perfectly inelastic|totally inelastic|completely inelastic/;

interface Obj { readonly m: Quantity; u: number | null; uRaw: string; v: number | null; vRaw: string }

function direction(ctx: string): 1 | -1 | 0 {
  if (/\b(to the right|rightwards?|eastwards?|to the east|due east)\b/.test(ctx)) return 1;
  if (/\b(to the left|leftwards?|westwards?|to the west|due west)\b/.test(ctx)) return -1;
  return 0;
}

export function analyzeCollision(text: string, budget: Budget): ScientificResult | null {
  const split = splitAnswer(text);
  const question = normalizeUnits(split.question); const answer = split.answer;
  const ql = question.toLowerCase();
  if (!/\b(collid(e|es|ed|ing)|collision|crash(es|ed)? into|hits|strikes|bump(s|ed)? into)\b/.test(ql) && !STICK.test(ql)) return null;
  if (/\bwall\b|\bground\b|\bfloor\b|\bbat\b|\bracket\b|\bclub\b/.test(ql)) return null; // one object against a fixed surface: change.ts
  let qs: Quantity[];
  try { qs = findQuantities(question); } catch { return null; }
  budget.spend(qs.length + 1);
  const task = 'collision';
  const amb = (why: string) => unsupportedResult('physics', 'ambiguous', why, task);
  const uns = (why: string) => unsupportedResult('physics', 'unsupported', why, task);
  const masses = qs.filter((q) => sameDim(q.u.dim, DIM.mass));
  if (masses.length < 2) return null;
  if (/coefficient of restitution|\bangle\b|°|degrees|glancing|oblique|two dimensions|2d|perpendicular/.test(ql)) return uns('Collisions in two dimensions and the coefficient of restitution are not supported. Supported: head-on collisions along a line.');
  if (/explo|recoil|push(es)? (each other |off )?apart|spring(s)? apart|fires? a/.test(ql)) return uns('Explosions and recoil are not supported in this version. Supported: two objects colliding along a line.');
  const cut = AFTER.exec(question)?.index ?? question.length;
  const askAt = (() => { const m = /\b(find|calculate|determine|what is|what are|how (much|fast)|work out)\b/i.exec(question); return m === null ? question.length : m.index; })();
  const before = masses.filter((q) => q.index < Math.min(cut, askAt));
  if (before.length > 2) return uns('More than two objects were found. This version handles collisions of two objects.');
  if (before.length < 2) return amb('Two objects with their masses are needed before the collision is described.');
  if (before.some((q) => !(q.si > 0))) return amb('Every mass must be positive.');
  const objs: Obj[] = before.map((m) => ({ m, u: null, uRaw: '', v: null, vRaw: '' }));
  const vels = qs.filter((q) => sameDim(q.u.dim, DIM.velocity));
  const others = qs.filter((q) => !masses.includes(q) && !vels.includes(q) && !sameDim(q.u.dim, DIM.energy) && !sameDim(q.u.dim, DIM.momentum));
  if (others.length > 0) return amb(`It is unclear what ${others[0]!.raw} describes in this collision.`);
  if (qs.some((q) => sameDim(q.u.dim, DIM.energy) || sameDim(q.u.dim, DIM.momentum))) return uns('Energies or momenta given as data are not supported here; give the masses and velocities.');
  const objAt = (i: number) => { let best: Obj | null = null; for (const o of objs) if (o.m.index < i) best = o; return best; };
  const sameMass = Math.abs(objs[0]!.m.si - objs[1]!.m.si) <= 1e-12 * objs[0]!.m.si;
  // Initial velocities: each belongs to the object named just before it.
  for (const q of vels.filter((x) => x.index < cut)) {
    const o = objAt(q.index);
    if (o === null) return amb(`It is unclear which object moves at ${q.raw}.`);
    if (o.u !== null) return amb(`Two velocities were found for the ${o.m.raw} object before the collision.`);
    o.u = q.si; o.uRaw = q.raw;
  }
  for (const o of objs) {
    if (o.u !== null) continue;
    // Words just before the other object's mass ("a stationary 1.0 kg") describe that object, not this one.
    const k = objs.indexOf(o); const prev = objs[k - 1]; const next = objs[k + 1];
    const from = Math.max(0, o.m.index - 30, prev === undefined ? 0 : prev.m.index + prev.m.raw.length);
    const to = Math.min(cut, o.m.index + o.m.raw.length + 30, next === undefined ? cut : next.m.index - 16);
    const ctx = question.slice(from, Math.max(to, o.m.index + o.m.raw.length)).toLowerCase();
    if (REST.test(ctx)) { o.u = 0; o.uRaw = 'at rest'; } else return amb(`The initial velocity of the ${o.m.raw} object was not found. Give its velocity, or say it is at rest.`);
  }
  // Directions before the collision.
  const [o1, o2] = objs as [Obj, Obj];
  if (o1.u === 0 && o2.u === 0) return amb('Both objects are at rest before the collision, so they cannot collide.');
  const signed = vels.some((q) => q.value < 0);
  const dirOf = (q: Quantity | undefined) => q === undefined ? 0 : direction(question.slice(q.index + q.raw.length, q.index + q.raw.length + 22).toLowerCase());
  const uq1 = vels.find((q) => q.raw === o1.uRaw && q.index < cut); const uq2 = vels.find((q) => q.raw === o2.uRaw && q.index < cut && q !== uq1);
  const d1 = dirOf(uq1); const d2 = dirOf(uq2);
  let axisNote = `Sign convention: positive is the direction the ${o1.m.raw} object moves initially.`;
  if (o1.u === 0) { [o1.u, o2.u] = [0, Math.abs(o2.u!)]; axisNote = `Sign convention: positive is the direction the ${o2.m.raw} object moves initially.`; }
  else if (o2.u === 0) o1.u = Math.abs(o1.u!);
  else if (d1 !== 0 && d2 !== 0) { o1.u = d1 * Math.abs(o1.u!); o2.u = d2 * Math.abs(o2.u!); axisNote = 'Sign convention: positive is to the right (east).'; }
  else if (signed) axisNote = 'Sign convention: the signs of the given velocities are used as written (one common axis).';
  else if (/towards each other|toward each other|head[- ]on|opposite directions?|in the opposite direction/.test(ql.slice(0, cut))) { o1.u = Math.abs(o1.u!); o2.u = -Math.abs(o2.u!); }
  else if (/same direction|catches up|from behind|ahead of it|in front of it/.test(ql.slice(0, cut))) { o1.u = Math.abs(o1.u!); o2.u = Math.abs(o2.u!); }
  else return amb(`Both objects are moving: say whether they move towards each other or in the same direction (or give left/right). The direction of the ${o2.m.raw} object is not assumed.`);
  // Final velocities: after the cut, each belongs to the object whose mass is named just before it.
  const after = question.slice(cut);
  const finalVels = vels.filter((q) => q.index >= cut && (askAt <= cut || q.index < askAt));
  for (const q of finalVels) {
    const named = masses.filter((m) => m.index >= cut && m.index < q.index).pop();
    let o: Obj | null = null;
    if (named !== undefined && !sameMass) o = objs.find((x) => Math.abs(x.m.si - named.si) <= 1e-9 * x.m.si) ?? null;
    if (o === null && /\bfirst\b/.test(question.slice(Math.max(cut, q.index - 40), q.index).toLowerCase())) o = o1;
    if (o === null && /\bsecond\b/.test(question.slice(Math.max(cut, q.index - 40), q.index).toLowerCase())) o = o2;
    if (o === null) return amb(`It is unclear which object moves at ${q.raw} after the collision.`);
    const ctx = question.slice(q.index + q.raw.length, q.index + q.raw.length + 40).toLowerCase() + ' ' + question.slice(Math.max(cut, q.index - 40), q.index).toLowerCase();
    let s: number;
    const dd = direction(ctx);
    if (q.value < 0 && signed) s = -1;
    else if (dd !== 0 && (d1 !== 0 || d2 !== 0)) s = dd;
    else if (/same direction|continues|keeps moving|carries on/.test(ctx)) s = Math.sign(o.u === 0 ? (objs.find((x) => x !== o)!.u ?? 1) : o.u!) || 1;
    else if (/opposite direction|bounces back|rebounds|reverses|backwards/.test(ctx)) s = -(Math.sign(o.u === 0 ? (objs.find((x) => x !== o)!.u ?? 1) : o.u!) || 1);
    else if (/\bforward/.test(ctx)) s = 1;
    else return amb(`Say which way the object moving at ${q.raw} moves after the collision (for example "in the same direction" or "bounces back"). The direction is not assumed.`);
    if (o.v !== null) return amb(`Two final velocities were found for the ${o.m.raw} object.`);
    o.v = s * Math.abs(q.si); o.vRaw = q.raw;
  }
  // "...the 2.0 kg ball is at rest / stops" after the collision.
  for (const m of masses.filter((x) => x.index >= cut && x.index < askAt)) {
    const ctx = question.slice(m.index, m.index + m.raw.length + 30).toLowerCase();
    if (!REST.test(ctx)) continue;
    const o = sameMass ? null : objs.find((x) => Math.abs(x.m.si - m.si) <= 1e-9 * x.m.si) ?? null;
    if (o === null) return amb('It is unclear which object is at rest after the collision.');
    if (o.v === null) { o.v = 0; o.vRaw = 'at rest'; }
  }
  if (/\bfirst\b[^.]{0,30}\b(stops|comes to rest|is at rest)/.test(after.toLowerCase()) && o1.v === null) { o1.v = 0; o1.vRaw = 'at rest'; }
  const stick = STICK.test(ql); const elastic = /\b(perfectly )?elastic(ally)?\b/.test(ql.replace(/inelastic(ally)?/g, ''));
  const u1 = o1.u!; const u2 = o2.u!; const m1 = o1.m.si; const m2 = o2.m.si; const M = m1 + m2;
  if (u1 === u2) return amb('Both objects move with the same velocity, so they never meet.');
  const p0 = m1 * u1 + m2 * u2; const K0 = 0.5 * m1 * u1 * u1 + 0.5 * m2 * u2 * u2;
  let v1: number; let v2: number; let kind: 'stick' | 'elastic' | 'momentum';
  const given = [o1.v, o2.v].filter((x) => x !== null).length;
  if (stick && elastic) return amb('The collision is described as both elastic and "sticking together". Which is it?');
  if (stick) {
    if (given > 0) return amb('The objects stick together, so their final velocity follows from momentum alone; a final velocity was also given and may contradict it. Give only the initial data.');
    v1 = v2 = p0 / M; kind = 'stick';
  } else if (elastic) {
    if (given > 0) return amb('For an elastic collision both final velocities follow from the initial data; a final velocity was also given and may contradict it. Give only the initial data.');
    v1 = ((m1 - m2) * u1 + 2 * m2 * u2) / M; v2 = ((m2 - m1) * u2 + 2 * m1 * u1) / M; kind = 'elastic';
  } else if (given === 1) {
    if (o1.v !== null) { v1 = o1.v; v2 = (p0 - m1 * v1) / m2; } else { v2 = o2.v!; v1 = (p0 - m2 * v2) / m1; }
    kind = 'momentum';
  } else if (given === 2) return amb('Both final velocities were given, so there is nothing left to calculate from momentum. Ask for something specific (for example the kinetic energy lost).');
  else return amb('Say what kind of collision it is (elastic, or the objects stick together) or give one final velocity. Neither was found, and nothing is assumed.');
  const K1 = 0.5 * m1 * v1 * v1 + 0.5 * m2 * v2 * v2;
  if (K1 > K0 * (1 + 1e-9) + 1e-12) return uns(`This collision is impossible: the final kinetic energy (${show(K1, 3, 'J')}) would be greater than the initial kinetic energy (${show(K0, 3, 'J')}). A collision cannot create kinetic energy. Check the given velocities.`);
  // The objects may not pass through each other: the relative velocity must reverse or vanish.
  if ((v2 - v1) * (u1 - u2) < -1e-9 * Math.max(Math.abs(u1), Math.abs(u2))) return uns('This collision is impossible: after it the objects would still be approaching each other (one would pass through the other). Check the given velocities.');
  const sg = sigOf(o1.m.sigFigs, o2.m.sigFigs, ...vels.map((q) => q.sigFigs));
  const lost = K0 - K1;
  const r = baseResult('physics', task);
  const steps: Step[] = [];
  const fmtV = (x: number) => show(clean(x), sg, 'm/s');
  const named = (o: Obj) => `the ${o.m.raw} object`;
  const dirWord = (x: number) => Math.abs(x) < 1e-12 ? 'at rest' : axisNote.includes('right') ? (x > 0 ? 'to the right' : 'to the left') : x > 0 ? (u1 !== 0 ? `in the direction ${named(o1)} was moving initially` : `in the direction ${named(o2)} was moving initially`) : (u1 !== 0 && u2 !== 0 ? `in the direction ${named(o2)} was moving initially` : 'in the opposite direction');
  steps.push({ text: `Write down the known quantities. ${axisNote}`, math: `m₁ = ${o1.m.raw}, u₁ = ${show(u1, sg + 1, 'm/s')}; m₂ = ${o2.m.raw}, u₂ = ${show(u2, sg + 1, 'm/s')}` });
  steps.push({ text: 'Total momentum before the collision (momentum is conserved: no external horizontal force).', math: `p = m₁u₁ + m₂u₂ = ${show(p0, sg + 2, 'kg·m/s')}`, checked: true });
  if (kind === 'stick') steps.push({ text: 'The objects move together afterwards with one velocity v.', math: `v = p/(m₁ + m₂) = ${show(p0, sg + 2, 'kg·m/s')} / ${show(M, sg + 2, 'kg')} = ${show(v1, sg + 2, 'm/s')}`, checked: true });
  else if (kind === 'elastic') steps.push({ text: 'Elastic: momentum and kinetic energy are both conserved. Solving the two equations together gives:', math: `v₁ = ((m₁ − m₂)u₁ + 2m₂u₂)/(m₁ + m₂) = ${show(v1, sg + 2, 'm/s')};  v₂ = ((m₂ − m₁)u₂ + 2m₁u₁)/(m₁ + m₂) = ${show(v2, sg + 2, 'm/s')}`, checked: true });
  else steps.push({ text: 'One final velocity is known; conservation of momentum gives the other.', math: o2.v === null ? `v₂ = (p − m₁v₁)/m₂ = (${show(p0, sg + 2, 'kg·m/s')} − ${show(m1 * v1, sg + 2, 'kg·m/s')}) / ${o2.m.raw} = ${show(v2, sg + 2, 'm/s')}` : `v₁ = (p − m₂v₂)/m₁ = (${show(p0, sg + 2, 'kg·m/s')} − ${show(m2 * v2, sg + 2, 'kg·m/s')}) / ${o1.m.raw} = ${show(v1, sg + 2, 'm/s')}`, checked: true });
  steps.push({ text: 'Kinetic energy before and after.', math: `E_k before = ${show(K0, sg + 2, 'J')};  after = ${show(K1, sg + 2, 'J')};  lost = ${show(lost, sg + 2, 'J')}`, checked: true });
  const wantsKE = /kinetic energy|energy (lost|loss|dissipated|transferred|converted)|loss of energy/.test(ql);
  const parts: string[] = [];
  if (kind === 'stick') parts.push(`v = ${fmtV(v1)}${(u2 !== 0 && u1 !== 0) || v1 < 0 ? ` ${dirWord(v1)}` : ''}`);
  else if (kind === 'elastic') parts.push(`v₁ = ${fmtV(v1)} (${o1.m.raw}, ${dirWord(v1)})`, `v₂ = ${fmtV(v2)} (${o2.m.raw}, ${dirWord(v2)})`);
  else { const o = o1.v === null ? o1 : o2; const v = o === o1 ? v1 : v2; parts.push(`velocity of the ${o.m.raw} object = ${fmtV(v)} (${dirWord(v)})`); }
  if (wantsKE) parts.push(`kinetic energy lost = ${show(clean(lost), sg, 'J')}`);
  r.answer = { text: parts.join('; '), approximate: `unrounded: v₁ = ${Number(v1.toPrecision(8))} m/s, v₂ = ${Number(v2.toPrecision(8))} m/s, E_k lost = ${Number(lost.toPrecision(8))} J` };
  // Independent check: momentum and kinetic energy recomputed object by object.
  const p1 = m1 * v1 + m2 * v2;
  const pOk = Math.abs(p1 - p0) <= 1e-9 * Math.max(1, Math.abs(m1 * u1) + Math.abs(m2 * u2));
  const kOk = kind === 'elastic' ? Math.abs(K1 - K0) <= 1e-9 * Math.max(1, K0) : K1 <= K0 * (1 + 1e-9) + 1e-12;
  const ok = pOk && kOk && (kind !== 'stick' || Math.abs(v1 - v2) <= 1e-12 * Math.max(1, Math.abs(v1)));
  r.verification = { method: 'Total momentum recomputed from each object’s final velocity, and a kinetic energy check', passed: ok, detail: `momentum before ${Number(p0.toPrecision(6))} kg·m/s, after ${Number(p1.toPrecision(6))} kg·m/s; kinetic energy before ${Number(K0.toPrecision(6))} J, after ${Number(K1.toPrecision(6))} J (${kind === 'elastic' ? 'must be equal' : 'must not increase'}) ${ok ? '✓' : '✗'}` };
  r.steps = steps;
  r.interpretation = `Head-on collision: ${o1.m.raw} (${o1.uRaw}) and ${o2.m.raw} (${o2.uRaw})${kind === 'stick' ? ', sticking together' : kind === 'elastic' ? ', elastic' : ''}`;
  r.notices = ['Assumption: the collision is head-on (along one line) and no external horizontal force (friction, air resistance) acts during it.', axisNote, ...(kind === 'momentum' ? ['The collision type was not stated; only conservation of momentum is used, and the result was checked not to increase the kinetic energy.'] : []), `Significant figures: rounded to ${sg}.`];
  r.concepts = [{ name: 'Conservation of momentum', text: 'In any collision with no external force, the total momentum is the same before and after. Kinetic energy is conserved only in an elastic collision; when objects stick together the most kinetic energy is lost.' }];
  r.hints = ['Choose a positive direction and give every velocity a sign.', 'Write total momentum before = total momentum after.', kind === 'elastic' ? 'Elastic: kinetic energy is also conserved (relative speed of approach = relative speed of separation).' : 'Then compare the kinetic energy before and after.'];
  r.examTips = ['A velocity in the opposite direction must be negative in the momentum equation.', 'Kinetic energy is never gained in a collision without an energy source; use this to check your answer.'];
  if (answer !== null) {
    const sq = answerQuantities(normalizeUnits(answer)); const checked: string[] = []; const findings: ErrorFinding[] = [];
    const targets = kind === 'elastic' ? [v1, v2] : kind === 'stick' ? [v1] : [o1.v === null ? v1 : v2];
    let vi = 0;
    for (const q of sq) {
      let f: ErrorFinding | null;
      if (sameDim(q.u.dim, DIM.velocity) && vi < targets.length) {
        const t = targets[vi++]!;
        f = checkValue(q, { name: 'final velocity', display: 'v', si: t, dim: DIM.velocity, unit: 'm/s', sig: sg }, [
          { value: Math.abs(u1) + Math.abs(u2), kind: 'misconception', issue: 'The speeds were added instead of using momentum.', why: 'Velocities are not conserved; total momentum (m·v) is.', hint: 'Write m₁u₁ + m₂u₂ = (m₁ + m₂)v.' },
          { value: (m1 * Math.abs(u1) + m2 * Math.abs(u2)) / M, kind: 'sign', issue: 'Both initial velocities were taken as positive.', why: 'The objects move in opposite directions, so one momentum is negative.', hint: 'Give the velocity in the opposite direction a negative sign.' },
          { value: kind === 'stick' ? p0 / m1 : Number.NaN, kind: 'missing-step', issue: 'The momentum was divided by one mass only.', why: 'After sticking together both masses move with v.', hint: 'What is the total mass after the collision?' },
        ]);
      } else if (sameDim(q.u.dim, DIM.energy)) f = checkValue(q, { name: 'kinetic energy lost', display: 'ΔE_k', si: lost, dim: DIM.energy, unit: 'J', sig: sg }, [{ value: K1, kind: 'missing-step', issue: 'This is the kinetic energy after the collision, not the amount lost.', why: 'Energy lost = kinetic energy before − kinetic energy after.', hint: 'Subtract the final kinetic energy from the initial one.' }]);
      else continue;
      checked.push(q.raw);
      if (f !== null) findings.push(f);
    }
    r.status = 'checked';
    r.work = { status: workStatus(sq, checked, findings), findings, checkedSteps: sq.map((q) => ({ line: q.raw, ok: !findings.some((x) => x.stepText.endsWith(q.raw)) })) };
    if (findings.length > 0) r.hints = [...findings.map((x) => x.hint), ...r.hints];
  }
  return Object.freeze(r);
}

// Agent 3 (Batch 4): one object on a level surface with ONE applied force at an angle above or
// below the horizontal (a pull on a rope, a push on a handle), frictionless or with μ.
//   F_x = F·cos θ;  F_y = ±F·sin θ (+ above, − below);  F_N = m·g − F_y.
// If F_N would be negative the object is lifted off the surface: the model no longer applies and
// the question is refused. The object moves only if F_x exceeds μ_s·F_N; then
// a = (F_x − μ_k·F_N)/m. Verification: the components are rebuilt into the original force
// (magnitude and angle), and ΣF_y = 0 and ΣF_x = m·a are checked with the computed values.
import type { Budget } from '../../math/shared/limits.ts';
import type { ErrorFinding, ScientificResult, Step } from '../../math/shared/result.ts';
import { baseResult, unsupportedResult } from '../../math/shared/result.ts';
import { validateDiagram } from '../../math/shared/graphs.ts';
import { findQuantities } from '../quantities.ts';
import type { Quantity } from '../quantities.ts';
import { DIM, sameDim } from '../units.ts';
import { G_STD, toRad, toDeg, sigOf, show, findAngles, stripAngles, splitAnswer, answerQuantities, checkValue, workStatus, readFriction, givenG } from './common.ts';

export function analyzeAngledForce(text: string, budget: Budget): ScientificResult | null {
  const { question, answer } = splitAnswer(text);
  const ql = question.toLowerCase();
  if (!/\b(floor|ground|table|horizontal surface|level surface|surface|ice|snow|road|track)\b/.test(ql) && !/\b(pull|push|drag|tow|haul)(s|ed|ing)?\b/.test(ql)) return null;
  if (/\b(project(ed|ile)|launch(ed)?|thrown|kick(ed)?|fired)\b/.test(ql)) return null;
  if (/\b(incline[ds]?|slope|ramp|pulley)\b/.test(ql)) return null;
  if (!/accelerat|normal (reaction )?force|friction(al)? force|force of friction|(will|does) it (move|slide)|start to move|(stay|remain)s? at rest/.test(ql)) return null;
  const angles = findAngles(question);
  if (angles.length === 0) return null;
  let qs: Quantity[];
  try { qs = findQuantities(stripAngles(question)); } catch { return null; }
  budget.spend(qs.length + 1);
  const masses = qs.filter((q) => sameDim(q.u.dim, DIM.mass)); const forces = qs.filter((q) => sameDim(q.u.dim, DIM.force));
  if (masses.length === 0 || forces.length === 0) return null;
  const task = 'angled-force';
  const amb = (why: string) => unsupportedResult('physics', 'ambiguous', why, task);
  const uns = (why: string) => unsupportedResult('physics', 'unsupported', why, task);
  if (masses.length > 1) return uns('More than one mass was found. This version handles one object with one applied force.');
  if (forces.length > 1 || angles.length > 1) return uns('More than one applied force (or angle) was found. This version handles one force at an angle; for several forces, add their components first.');
  const accel = qs.filter((q) => sameDim(q.u.dim, DIM.acceleration)); const gq = givenG(question, accel);
  const others = qs.filter((q) => q !== masses[0] && q !== forces[0] && q !== gq);
  if (others.length > 0) return amb(`It is unclear what ${others[0]!.raw} describes. Give the mass, the force, its angle and the friction.`);
  const m = masses[0]!; const F = forces[0]!; const A = angles[0]!;
  if (!(m.si > 0)) return amb('The mass must be positive.');
  if (!(F.si > 0)) return amb('Give the size of the force as a positive value and its direction in words.');
  if (!(A.deg >= 0 && A.deg < 90)) return amb('Give the angle between the force and the horizontal, from 0° up to (not including) 90°.');
  if (/\bvertical\b/.test(A.after)) return uns('The angle is measured from the vertical. Give the angle above or below the horizontal.');
  const above = /^\s*(above|up from|upward from|upwards from)\b/.test(A.after) || /\bupward(s)? at\s*$/.test(A.before);
  const below = /^\s*(below|down from|downward from|downwards from)\b/.test(A.after) || /\bdownward(s)? at\s*$/.test(A.before);
  if (above === below) return amb(`Say whether the force acts at ${A.deg}° above or below the horizontal. The direction changes the normal force, so it is not assumed.`);
  if (/\b(moon|mars|jupiter|another planet)\b/.test(ql) && gq === null) return amb('The question is not set on Earth, so give the value of g; none is assumed.');
  const g = gq?.si ?? G_STD;
  if (!(g > 0)) return amb('g must be positive.');
  const fr = readFriction(question, 'surface');
  if (typeof fr === 'string') return amb(fr);
  const th = toRad(A.deg); const Fx = F.si * Math.cos(th); const Fy = (above ? 1 : -1) * F.si * Math.sin(th);
  const W = m.si * g; const N = W - Fy;
  if (N < -1e-9 * W) return uns(`The upward component of the force (F·sin θ = ${show(Fy, 3, 'N')}) is larger than the weight (${show(W, 3, 'N')}), so the object lifts off the surface. This version handles objects that stay on the surface.`);
  const Np = Math.max(0, N);
  const fsMax = fr.muS * Np; const moves = Fx > fsMax + 1e-12;
  if (moves && Number.isNaN(fr.muK)) return amb('The object moves, so the kinetic coefficient μ_k is needed; only a static coefficient was given.');
  const f = moves ? fr.muK * Np : Fx; const a = moves ? (Fx - f) / m.si : 0;
  const sg = sigOf(m.sigFigs, F.sigFigs, A.sigFigs, gq?.sigFigs ?? 99, ...fr.sigs);
  const r = baseResult('physics', task);
  const steps: Step[] = [];
  steps.push({ text: 'Write down the known quantities. Take x along the surface (in the direction of the horizontal component) and y upward.', math: `m = ${m.raw}; F = ${F.raw} at ${A.deg}° ${above ? 'above' : 'below'} the horizontal; ${fr.shown}; g = ${gq?.raw ?? `${G_STD} m/s²`}` });
  steps.push({ text: 'Resolve the force into components.', math: `F_x = F·cos θ = ${show(Fx, sg + 2, 'N')};  F_y = ${above ? '+' : '−'}F·sin θ = ${show(Fy, sg + 2, 'N')}`, checked: true });
  steps.push({ text: `Vertical forces balance (no vertical motion): F_N + F_y − m·g = 0. ${above ? 'Pulling upward reduces' : 'Pushing downward increases'} the normal force.`, math: `F_N = m·g − F_y = ${show(W, sg + 2, 'N')} ${above ? '−' : '+'} ${show(Math.abs(Fy), sg + 2, 'N')} = ${show(Np, sg + 2, 'N')}`, checked: true });
  if (!fr.smooth) steps.push({ text: 'Does it move? Compare F_x with the maximum static friction μ_s·F_N.', math: `f_max = ${show(fsMax, sg + 2, 'N')} ${moves ? '<' : '≥'} ${show(Fx, sg + 2, 'N')}  →  ${moves ? 'it moves' : 'it stays at rest'}`, checked: true });
  if (moves) steps.push({ text: `Newton’s second law along the surface${fr.smooth ? '' : ' (kinetic friction μ_k·F_N opposes the motion)'}.`, math: `a = (F_x${fr.smooth ? '' : ' − μ_k·F_N'})/m = (${show(Fx, sg + 2, 'N')}${fr.smooth ? '' : ` − ${show(f, sg + 2, 'N')}`}) / ${m.raw} = ${show(a, sg + 2, 'm/s²')}`, checked: true });
  else steps.push({ text: 'Static friction balances the horizontal component, so the acceleration is zero.', math: `friction = ${show(f, sg + 2, 'N')}` });
  const parts = [moves ? `a = ${show(a, sg, 'm/s²')}` : `The object stays at rest: a = 0 m/s² (static friction ${show(f, sg, 'N')})`];
  parts.push(`normal force F_N = ${show(Np, sg, 'N')}`);
  if (moves && !fr.smooth) parts.push(`friction = ${show(f, sg, 'N')}`);
  r.answer = { text: parts.join('; '), approximate: `unrounded: a = ${Number(a.toPrecision(8))} m/s², F_N = ${Number(Np.toPrecision(8))} N` };
  // Independent check: rebuild the force from its components, then the force balance in x and y.
  const back = Math.hypot(Fx, Fy); const backDeg = toDeg(Math.atan2(Math.abs(Fy), Fx));
  const sumY = Np + Fy - W; const sumX = Fx - f - m.si * a;
  const tol = 1e-9 * Math.max(1, W, F.si);
  const ok = Math.abs(back - F.si) <= tol && Math.abs(backDeg - A.deg) <= 1e-9 * Math.max(1, A.deg) && Math.abs(sumY) <= tol && Math.abs(sumX) <= tol && a >= 0;
  r.verification = { method: 'Components rebuilt into the original force, and force balance (ΣF_y = 0, ΣF_x = m·a)', passed: ok, detail: `|(F_x, F_y)| = ${Number(back.toPrecision(6))} N at ${Number(backDeg.toPrecision(6))}°; ΣF_y = ${Number(sumY.toPrecision(3))} N; ΣF_x − m·a = ${Number(sumX.toPrecision(3))} N ${ok ? '✓' : '✗'}` };
  r.steps = steps;
  r.interpretation = `${m.raw} on a level ${fr.smooth ? 'frictionless ' : ''}surface, ${F.raw} applied at ${A.deg}° ${above ? 'above' : 'below'} the horizontal`;
  r.notices = ['Assumption: the surface is horizontal and the object starts from rest.', 'Assumption: the object stays in contact with the surface.', `Assumption: g = ${gq?.raw ?? `${G_STD} m/s²`}.`, ...fr.notices, `Significant figures: rounded to ${sg}.`];
  r.concepts = [{ name: 'Normal force with an angled force', text: 'A force pulling upward at an angle takes some of the weight, so the normal force (and the friction) is less than m·g; a force pushing downward at an angle increases it.' }];
  r.hints = ['Resolve the applied force into horizontal and vertical components.', 'Use the vertical balance to find the normal force — it is not m·g here.', 'Friction depends on that normal force; then use ΣF = m·a horizontally.'];
  r.examTips = ['Only the horizontal component accelerates the object along the surface.', 'Do not take F_N = m·g when a force has a vertical component.'];
  r.diagrams = [validateDiagram({ kind: 'force-diagram', title: `Free-body diagram: force at ${A.deg}° ${above ? 'above' : 'below'} the horizontal`, body: 'object on a level surface', forces: [
    { label: 'weight mg', magnitude: W, directionDeg: 270 }, { label: 'normal force F_N', magnitude: Np, directionDeg: 90 },
    { label: `applied force F (${A.deg}° ${above ? 'above' : 'below'} the horizontal)`, magnitude: F.si, directionDeg: above ? A.deg : 360 - A.deg },
    ...(f > 1e-12 ? [{ label: `friction (${moves ? 'kinetic' : 'static'})`, magnitude: f, directionDeg: 180 }] : []),
  ], notes: ['Directions are angles from the positive x direction (along the surface).', `F_N = ${show(Np, sg, 'N')}, ${above ? 'less' : 'more'} than the weight ${show(W, sg, 'N')}.`] })];
  if (answer !== null) {
    const sq = answerQuantities(answer); const checked: string[] = []; const findings: ErrorFinding[] = [];
    for (const q of sq) {
      let fd: ErrorFinding | null;
      if (sameDim(q.u.dim, DIM.acceleration)) fd = checkValue(q, { name: 'acceleration', display: 'a', si: a, dim: DIM.acceleration, unit: 'm/s²', sig: sg }, [
        { value: moves ? (F.si - fr.muK * Np) / m.si : Number.NaN, kind: 'missing-step', issue: 'The whole force was used instead of its horizontal component.', why: 'Only F·cos θ acts along the surface.', hint: 'Resolve the force into components first.' },
        { value: moves ? (Fx - fr.muK * W) / m.si : Number.NaN, kind: 'misconception', issue: 'The normal force was taken as m·g.', why: `The vertical component of the force ${above ? 'reduces' : 'increases'} the normal force.`, hint: 'Balance the vertical forces to find F_N.' },
        { value: moves ? (F.si * Math.sin(th) - fr.muK * Np) / m.si : Number.NaN, kind: 'formula', issue: 'sin and cos were swapped.', why: 'With θ measured from the horizontal, the horizontal component is F·cos θ.', hint: 'Which side of the triangle is adjacent to θ?' }]);
      else if (sameDim(q.u.dim, DIM.force) && /friction|f_f|\bf\s*=/i.test(answer.slice(Math.max(0, q.index - 14), q.index))) fd = checkValue(q, { name: 'friction force', display: 'f', si: f, dim: DIM.force, unit: 'N', sig: sg }, [{ value: fr.muK * W, kind: 'misconception', issue: 'The friction was calculated with F_N = m·g.', why: `The vertical component of the applied force ${above ? 'reduces' : 'increases'} the normal force.`, hint: 'Find F_N from the vertical balance first.' }]);
      else if (sameDim(q.u.dim, DIM.force) && /normal|f_n|reaction/i.test(answer.slice(Math.max(0, q.index - 16), q.index))) fd = checkValue(q, { name: 'normal force', display: 'F_N', si: Np, dim: DIM.force, unit: 'N', sig: sg }, [{ value: W, kind: 'misconception', issue: 'The normal force was taken as m·g.', why: `The vertical component of the applied force ${above ? 'reduces' : 'increases'} it.`, hint: 'Balance the vertical forces.' }]);
      else continue;
      checked.push(q.raw);
      if (fd !== null) findings.push(fd);
    }
    r.status = 'checked';
    r.work = { status: workStatus(sq, checked, findings), findings, checkedSteps: sq.map((q) => ({ line: q.raw, ok: !findings.some((x) => x.stepText.endsWith(q.raw)) })) };
    if (findings.length > 0) r.hints = [...findings.map((x) => x.hint), ...r.hints];
  }
  return Object.freeze(r);
}

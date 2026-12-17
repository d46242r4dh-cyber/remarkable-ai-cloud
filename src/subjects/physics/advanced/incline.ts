// Agent 3: an object on a fixed inclined plane: weight components, normal force, friction,
// whether it slides (static check), and its acceleration, with a free-body diagram and
// diagnosis of sin/cos swaps and "normal force = weight". One applied force parallel to the
// slope is handled in inclineForce.ts (Batch 3).
import type { Budget } from '../../math/shared/limits.ts';
import type { ErrorFinding, ScientificResult, Step } from '../../math/shared/result.ts';
import { baseResult, unsupportedResult } from '../../math/shared/result.ts';
import { validateDiagram } from '../../math/shared/graphs.ts';
import { findQuantities, countSigFigs } from '../quantities.ts';
import type { Quantity } from '../quantities.ts';
import { DIM, sameDim } from '../units.ts';
import { G_STD, toRad, sigOf, show, findAngles, stripAngles, splitAnswer, answerQuantities, checkValue, workStatus } from './common.ts';
import type { Expected, WrongPath } from './common.ts';
import { analyzeInclineApplied } from './inclineForce.ts';

type Want = 'normal' | 'parallel' | 'friction' | 'acceleration' | 'slides';

function wanted(q: string): Want[] {
  const w: Want[] = [];
  if (/normal (reaction )?force|reaction force|\bnormal\b/.test(q)) w.push('normal');
  if (/(component|part) of (the )?weight|parallel to the (slope|incline|ramp|plane)|down the (slope|incline|ramp|plane)[^.?]*(force|component)|force (acting )?down the (slope|incline|ramp)/.test(q)) w.push('parallel');
  if (/friction(al)? force|force of friction|size of (the )?friction/.test(q)) w.push('friction');
  if (/acceleration|accelerate/.test(q)) w.push('acceleration');
  if (/will it (slide|move|slip)|does it (slide|move|slip)|(remain|stay) at rest|start to (slide|move)|whether/.test(q)) w.push('slides');
  return w;
}

export function analyzeIncline(text: string, budget: Budget): ScientificResult | null {
  const lower = text.toLowerCase();
  if (!/\b(incline[ds]?|slope|ramp|inclined plane)\b/.test(lower)) return null;
  const { question, answer } = splitAnswer(text);
  const ql = question.toLowerCase();
  const angles = findAngles(question);
  let qs: Quantity[];
  try { qs = findQuantities(stripAngles(question)); } catch { return null; }
  budget.spend(qs.length + 1);
  const masses = qs.filter((q) => sameDim(q.u.dim, DIM.mass));
  if (masses.length === 0 || angles.length === 0) return null;
  const amb = (why: string) => unsupportedResult('physics', 'ambiguous', why, 'incline');
  if (masses.length > 1) return amb('More than one mass was found. This version handles a single object on the incline (connected objects and pulleys are not supported yet).');
  if (angles.length > 1) return amb('More than one angle was found. Give the single angle of the incline above the horizontal.');
  const forces = qs.filter((q) => sameDim(q.u.dim, DIM.force));
  const accel = qs.filter((q) => sameDim(q.u.dim, DIM.acceleration));
  if (accel.length > 1) return amb('More than one acceleration was found; give one value of g.');
  if (forces.length > 0) {
    const others = qs.filter((q) => !masses.includes(q) && !accel.includes(q) && !forces.includes(q));
    if (others.length > 0) return amb(`It is unclear what ${others[0]!.raw} describes in this incline question (only the mass, angle, applied force, μ and g are used).`);
    let th0 = angles[0]!.deg; if (/(to|from|with) the vertical/.test(angles[0]!.after)) th0 = 90 - th0;
    if (!(th0 > 0 && th0 < 90)) return amb('The incline angle must be between 0° and 90° above the horizontal.');
    return analyzeInclineApplied({ question, answer, mass: masses[0]!, theta: th0, thetaSig: angles[0]!.sigFigs, forces, accel });
  }
  const other = qs.filter((q) => !masses.includes(q) && !accel.includes(q));
  if (other.length > 0) return amb(`It is unclear what ${other[0]!.raw} describes in this incline question (only the mass, angle, μ and g are used).`);
  const m = masses[0]!; const a0 = angles[0]!;
  let theta = a0.deg;
  if (/(to|from|with) the vertical/.test(a0.after)) theta = 90 - theta;
  if (!(theta > 0 && theta < 90)) return amb('The incline angle must be between 0° and 90° above the horizontal.');
  const g = accel[0]?.si ?? G_STD;
  if (!(g > 0)) return amb('g must be positive.');
  const smooth = /\b(smooth|frictionless|no friction|negligible friction)\b/.test(lower);
  const muM = /(?:coefficient of (static |kinetic |sliding )?friction(?: between [^,.;]{1,40}?)?\s*(?:is|of|=|:)?\s*|(?:μ|\bmu)(_?[sk])?\s*=\s*)(\d*\.?\d+)/i.exec(question);
  const mu = muM === null ? null : Number(muM[3]);
  const muWord = (muM?.[1] ?? '').trim(); const muSub = (muM?.[2] ?? '').replace('_', '');
  const muKind = muM === null ? null : muWord === 'static' || muSub === 's' ? 'static' : muWord === 'kinetic' || muWord === 'sliding' || muSub === 'k' ? 'kinetic' : 'unspecified';
  if (mu !== null && !(mu >= 0 && mu <= 5)) return amb('The coefficient of friction must be between 0 and 5.');
  if (smooth && mu !== null && mu > 0) return amb('The slope is described as smooth (frictionless) but a coefficient of friction is also given. Which applies?');
  const w = wanted(ql);
  const needsFriction = w.includes('acceleration') || w.includes('friction') || w.includes('slides');
  if (needsFriction && !smooth && mu === null) return amb('To find the acceleration or friction, the question must say whether the slope is frictionless (smooth) or give the coefficient of friction μ. Neither was found, and none is assumed.');

  const th = toRad(theta);
  const W = m.si * g; const Wpar = W * Math.sin(th); const N = W * Math.cos(th);
  const muv = smooth ? 0 : mu ?? 0;
  const maxF = muv * N;
  const slides = Wpar > maxF + 1e-12;
  const fr = slides ? maxF : Wpar;
  const acc = slides ? (Wpar - maxF) / m.si : 0;
  const sig = sigOf(m.sigFigs, a0.sigFigs, accel[0]?.sigFigs ?? 99, muM === null ? 99 : countSigFigs(muM[3]!));
  const r = baseResult('physics', 'incline');
  const steps: Step[] = [];
  steps.push({ text: 'Write down the known quantities. Take axes along the slope (down the slope positive) and perpendicular to it.', math: [`m = ${m.raw}`, `θ = ${theta}°`, `g = ${accel[0]?.raw ?? `${G_STD} m/s²`}`, smooth ? 'frictionless' : mu !== null ? `μ = ${muM![3]}` : 'friction not needed'].join('; ') });
  steps.push({ text: 'Weight.', math: `W = m·g = ${show(W, sig + 2, 'N')}`, checked: true });
  steps.push({ text: 'Resolve the weight. The component along the slope uses sin θ; the component into the slope uses cos θ.', math: `W∥ = m·g·sin θ = ${show(Wpar, sig + 2, 'N')};  W⊥ = m·g·cos θ = ${show(N, sig + 2, 'N')}`, checked: true });
  steps.push({ text: 'No acceleration perpendicular to the slope, so the normal force balances W⊥ (it is less than the weight).', math: `F_N = m·g·cos θ = ${show(N, sig + 2, 'N')}`, checked: true });
  if (needsFriction || mu !== null || smooth) {
    if (smooth || muv === 0) steps.push({ text: 'The slope is frictionless, so the only force along the slope is W∥.', math: `a = g·sin θ = ${show(acc, sig + 2, 'm/s²')}`, checked: true });
    else {
      steps.push({ text: 'Maximum friction: f_max = μ·F_N. Compare it with W∥.', math: `f_max = ${muM![3]} × ${show(N, sig + 2, 'N')} = ${show(maxF, sig + 2, 'N')}; W∥ = ${show(Wpar, sig + 2, 'N')}`, checked: true });
      if (slides) steps.push({ text: 'W∥ is larger than the maximum friction, so the object slides down; kinetic friction μF_N acts up the slope.', math: `a = (W∥ − μF_N)/m = g(sin θ − μ cos θ) = ${show(acc, sig + 2, 'm/s²')}`, checked: true });
      else steps.push({ text: 'W∥ is not larger than the maximum friction, so the object stays at rest; static friction equals W∥ (not μF_N).', math: `f = W∥ = ${show(fr, sig + 2, 'N')}; a = 0`, checked: true });
    }
  }
  const results: Record<Want, string> = {
    normal: `F_N = ${show(N, sig, 'N')}`,
    parallel: `component of weight down the slope W∥ = ${show(Wpar, sig, 'N')}`,
    friction: `friction f = ${show(fr, sig, 'N')} up the slope${slides ? ' (kinetic, μF_N)' : ' (static, equal to W∥)'}`,
    acceleration: `a = ${show(acc, sig, 'm/s²')}${acc > 0 ? ' down the slope' : ' (it stays at rest)'}`,
    slides: slides ? 'it slides down the slope (W∥ > μF_N)' : 'it stays at rest (W∥ ≤ μF_N)',
  };
  const shown: Want[] = w.length > 0 ? w : ['normal', 'parallel', ...(needsFriction || mu !== null || smooth ? ['acceleration' as const] : [])];
  r.answer = { text: shown.map((k) => results[k]).join('; ') };
  steps.push({ text: `Round to ${sig} significant figures.`, math: r.answer.text });
  r.steps = steps;
  r.interpretation = `Incline: mass ${m.raw} on a slope at ${theta}°${smooth ? ', frictionless' : mu !== null ? `, μ = ${muM![3]}` : ''}${w.length > 0 ? `; find: ${w.join(', ')}` : ''}`;
  const perp = N - W * Math.cos(th); const par = m.si * acc - (Wpar - fr);
  const ok = Math.abs(perp) <= 1e-9 * W && Math.abs(par) <= 1e-9 * W;
  r.verification = { method: 'Newton’s second law along and perpendicular to the slope', passed: ok, detail: `Perpendicular: F_N − mg cos θ = ${Number(perp.toPrecision(2))} N; along: ma − (mg sin θ − f) = ${Number(par.toPrecision(2))} N ${ok ? '✓' : '✗'}` };
  r.notices = [
    `Assumption: g = ${g} m/s²${accel.length === 0 ? ' (near Earth’s surface)' : ' (as given)'}.`,
    'Assumption: the incline is fixed, the object is a point mass, and air resistance is neglected.',
    ...(muKind === 'unspecified' && !slides && mu !== null ? ['The coefficient was not labelled static or kinetic; it was used as the static coefficient to decide whether the object slides.'] : []),
    ...(muKind === 'kinetic' && !slides ? ['Only a kinetic coefficient was given. Whether the object starts to slide depends on the static coefficient, which is usually larger, so "stays at rest" assumes it is not already moving.'] : []),
    `Significant figures: rounded to ${sig}.`,
  ];
  r.concepts = [
    { name: 'Resolving on an incline', text: 'Along the slope: mg sin θ. Perpendicular to the slope: mg cos θ. The normal force balances mg cos θ, so on a slope it is smaller than the weight.' },
    { name: 'Static and kinetic friction', text: 'Static friction adjusts up to μ_s F_N to prevent sliding; once sliding, kinetic friction is μ_k F_N.' },
  ];
  r.hints = ['Rotate your axes so that the first lies along the slope and the second is perpendicular to it.', 'Which component of the weight uses sin θ? Check with θ = 0 (flat ground: no component along the surface).', 'Is the normal force equal to the weight on a slope?'];
  r.examTips = ['Check the extreme cases: at θ = 0, W∥ = 0 and F_N = mg; at θ = 90°, W∥ = mg.', 'Compare mg sin θ with μmg cos θ (that is, tan θ with μ) before assuming the object slides.'];
  // Free-body diagram: slope rising to the right at θ; the object tends to slide down-left.
  r.diagrams = [validateDiagram({ kind: 'force-diagram', title: `Free-body diagram on a ${theta}° incline`, body: 'block on the incline', forces: [
    { label: 'weight mg', magnitude: W, directionDeg: 270 },
    { label: 'normal force F_N', magnitude: N, directionDeg: 90 + theta },
    ...(fr > 1e-12 ? [{ label: `friction f (${slides ? 'kinetic' : 'static'})`, magnitude: fr, directionDeg: theta }] : []),
  ], notes: [`The slope rises to the right at ${theta}°; directions are measured anticlockwise from the horizontal.`, 'The weight can be resolved into mg sin θ down the slope and mg cos θ into the slope.', ...(acc > 0 ? [`Net force ${show(m.si * acc, sig, 'N')} down the slope.`] : ['The forces balance: the object is in equilibrium.'])] })];
  // Student answer.
  if (answer !== null) {
    const findings: ErrorFinding[] = [];
    const sq = answerQuantities(answer);
    const checked: string[] = [];
    const swapPar = W * Math.cos(th); const swapN = W * Math.sin(th);
    const swap = { kind: 'formula' as const, issue: 'The value matches using sin θ and cos θ the wrong way round.', why: 'Along the slope the weight component is mg sin θ; into the slope it is mg cos θ.', hint: 'Check with θ = 0: on flat ground the component along the surface must be zero.' };
    for (const s of sq) {
      let e: Expected | null = null; let wrong: WrongPath[] = [];
      if (sameDim(s.u.dim, DIM.force)) {
        const which: Want = w.find((x) => x === 'normal' || x === 'parallel' || x === 'friction') ?? 'normal';
        if (which === 'normal') { e = { name: 'normal force', display: 'F_N', si: N, dim: DIM.force, unit: 'N', sig }; wrong = [{ value: W, kind: 'misconception', issue: 'The normal force was taken to be equal to the weight.', why: 'On a slope the normal force balances only the component of the weight perpendicular to the surface, mg cos θ.', hint: 'Which part of the weight pushes into the slope?' }, { value: swapN, ...swap }]; }
        else if (which === 'parallel') { e = { name: 'component of weight along the slope', display: 'W∥', si: Wpar, dim: DIM.force, unit: 'N', sig }; wrong = [{ value: swapPar, ...swap }]; }
        else { e = { name: 'friction force', display: 'f', si: fr, dim: DIM.force, unit: 'N', sig }; wrong = slides ? [{ value: muv * W, kind: 'misconception', issue: 'Friction was calculated from the weight instead of the normal force.', why: 'Friction is μ times the normal force, which on a slope is mg cos θ.', hint: 'What is the normal force on a slope?' }] : [{ value: maxF, kind: 'misconception', issue: 'The maximum friction μF_N was used, but the object does not slide.', why: 'Static friction only grows as large as needed to stop sliding; here that is mg sin θ.', hint: 'Does the object actually slide? If not, what must the friction balance?' }]; }
      } else if (sameDim(s.u.dim, DIM.acceleration)) {
        e = { name: 'acceleration', display: 'a', si: acc, dim: DIM.acceleration, unit: 'm/s²', sig };
        wrong = [{ value: g * Math.cos(th) - (slides ? muv * g * Math.sin(th) : 0), ...swap }, { value: g * Math.sin(th), kind: 'missing-step', issue: 'Friction was left out.', why: 'Friction acts up the slope and reduces the acceleration.', hint: 'Which forces act along the slope?' }, { value: g * (Math.sin(th) - muv), kind: 'misconception', issue: 'Friction was taken as μmg instead of μmg cos θ.', why: 'Friction depends on the normal force, which on a slope is mg cos θ.', hint: 'What is the normal force on a slope?' }];
      }
      if (e === null) continue;
      checked.push(s.raw);
      const f = checkValue(s, e, wrong);
      if (f !== null) findings.push(f);
    }
    r.status = 'checked';
    r.work = { status: workStatus(sq, checked, findings), findings, checkedSteps: sq.map((s) => ({ line: s.raw, ok: !findings.some((f) => f.stepText.endsWith(s.raw)) })) };
    if (findings.length > 0) r.hints = [...findings.map((f) => f.hint), ...r.hints];
  }
  return Object.freeze(r);
}

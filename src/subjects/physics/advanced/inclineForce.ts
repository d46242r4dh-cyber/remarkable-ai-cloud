// Agent 3 (Batch 3): one object on a fixed incline with ONE applied force parallel to the slope
// (a push or pull "up the slope" or "down the slope"), with friction (μ) or a smooth slope.
// Method: take up the slope as positive. Without friction the net force along the slope is
// F_app·s − m·g·sin θ (s = +1 up, −1 down). If its size does not exceed the maximum static
// friction μ_s·N the object stays at rest (friction balances it); otherwise it accelerates in
// the direction of that net force and kinetic friction μ_k·N opposes the motion.
// Not supported (refused): forces at an angle to the slope, horizontal pushes, several applied
// forces, connected objects and pulleys. The object is assumed to start from rest; this is said.
import type { ScientificResult, Step, ErrorFinding } from '../../math/shared/result.ts';
import { baseResult, unsupportedResult } from '../../math/shared/result.ts';
import { validateDiagram } from '../../math/shared/graphs.ts';
import { countSigFigs } from '../quantities.ts';
import type { Quantity } from '../quantities.ts';
import { DIM, sameDim } from '../units.ts';
import { G_STD, toRad, sigOf, show, answerQuantities, checkValue, workStatus } from './common.ts';

export interface AppliedInput {
  readonly question: string;
  readonly answer: string | null;
  readonly mass: Quantity;
  readonly theta: number;
  readonly thetaSig: number;
  readonly forces: readonly Quantity[];
  readonly accel: readonly Quantity[];
}

const MU = /(?:coefficient of (static |kinetic |sliding )?friction(?: between [^,.;]{1,40}?)?\s*(?:is|of|=|:)?\s*|(?:μ|\bmu)(_?[sk])?\s*=\s*)(\d*\.?\d+)/gi;

export function analyzeInclineApplied(inp: AppliedInput): ScientificResult {
  const { question, mass: m, theta, forces } = inp;
  const ql = question.toLowerCase();
  const amb = (why: string) => unsupportedResult('physics', 'ambiguous', why, 'incline-applied-force');
  const uns = (why: string) => unsupportedResult('physics', 'unsupported', why, 'incline-applied-force');
  if (forces.length > 1) return uns('More than one applied force was found. This version handles one applied force parallel to the slope.');
  if (/pulley|connected|string over|tied to|attached to (a|another)|hanging mass/.test(ql)) return uns('Connected objects and pulleys are not supported yet. Supported: one object with one applied force parallel to the slope.');
  const F = forces[0]!;
  const ctx = question.slice(Math.max(0, F.index - 60), F.index + F.raw.length + 60).toLowerCase();
  if (/horizontal(ly)?|at an angle|° (to|above|below) the (slope|incline)|degrees (to|above) the (slope|incline)/.test(ctx) && !/parallel to the (slope|incline|ramp|plane)/.test(ctx)) return uns('Only a force parallel to the slope is supported. A horizontal force or a force at an angle to the slope needs resolving into two components, which this version does not do.');
  const up = /\b(up|pull(s|ed|ing)? up|push(es|ed|ing)? up)\b[^.]{0,20}\b(slope|incline|ramp|plane)\b|up the (slope|incline|ramp|plane)/.test(ctx);
  const down = /down the (slope|incline|ramp|plane)/.test(ctx);
  if (up === down) return amb(`Say whether the ${F.raw} force acts up the slope or down the slope (parallel to it). The direction is not assumed.`);
  if (!(F.si > 0)) return amb('Give the size of the applied force as a positive value and its direction in words.');
  const g = inp.accel[0]?.si ?? G_STD;
  if (!(g > 0)) return amb('g must be positive.');
  const smooth = /\b(smooth|frictionless|no friction|negligible friction)\b/.test(ql);
  const mus = [...question.matchAll(MU)].map((x) => ({ v: Number(x[3]), raw: x[3]!, kind: ((x[1] ?? '').trim() === 'static' || (x[2] ?? '').replace('_', '') === 's') ? 'static' : ((x[1] ?? '').trim() === 'kinetic' || (x[1] ?? '').trim() === 'sliding' || (x[2] ?? '').replace('_', '') === 'k') ? 'kinetic' : 'unspecified' }));
  if (mus.length > 2) return amb('More than two friction coefficients were found.');
  if (mus.some((x) => !(x.v >= 0 && x.v <= 5))) return amb('The coefficient of friction must be between 0 and 5.');
  if (smooth && mus.some((x) => x.v > 0)) return amb('The slope is described as smooth (frictionless) but a coefficient of friction is also given. Which applies?');
  if (!smooth && mus.length === 0) return amb('Say whether the slope is frictionless (smooth) or give the coefficient of friction μ. Neither was found, and none is assumed.');
  if (mus.length === 2 && mus[0]!.kind === mus[1]!.kind) return amb('Two friction coefficients of the same kind were found. Label them μ_s (static) and μ_k (kinetic).');
  const notices: string[] = ['Assumption: the object starts from rest.', 'Assumption: the applied force acts parallel to the slope.'];
  const muS = smooth ? 0 : (mus.find((x) => x.kind === 'static') ?? mus.find((x) => x.kind === 'unspecified') ?? mus[0]!).v;
  const muKq = smooth ? null : (mus.find((x) => x.kind === 'kinetic') ?? mus.find((x) => x.kind === 'unspecified') ?? null);
  const muK = smooth ? 0 : muKq?.v ?? Number.NaN;
  if (!smooth && mus.length === 1 && mus[0]!.kind === 'kinetic') notices.push('Only the kinetic coefficient was given, so it is also used to decide whether the object starts to move (μ_s is usually a little larger).');
  if (!smooth && mus.length === 1 && mus[0]!.kind === 'unspecified') notices.push('The coefficient was not labelled static or kinetic, so the same value is used for both.');

  const th = toRad(theta);
  const W = m.si * g; const Wpar = W * Math.sin(th); const N = W * Math.cos(th);
  const s = up ? 1 : -1;
  const net0 = s * F.si - Wpar; // up the slope positive, before friction
  const fsMax = muS * N;
  const moves = Math.abs(net0) > fsMax + 1e-12;
  const dirUp = net0 > 0;
  if (moves && !smooth && Number.isNaN(muK)) return amb('The object moves, so the kinetic coefficient μ_k is needed; only a static coefficient was given.');
  const fr = moves ? muK * N : Math.abs(net0);
  const a = moves ? (Math.abs(net0) - muK * N) / m.si : 0;
  const sig = sigOf(m.sigFigs, inp.thetaSig, F.sigFigs, inp.accel[0]?.sigFigs ?? 99, ...mus.map((x) => countSigFigs(x.raw)));
  const r = baseResult('physics', 'incline-applied-force');
  const steps: Step[] = [];
  steps.push({ text: 'Write down the known quantities. Take axes along the slope (up the slope positive) and perpendicular to it.', math: [`m = ${m.raw}`, `θ = ${theta}°`, `F = ${F.raw} ${up ? 'up' : 'down'} the slope`, smooth ? 'frictionless' : mus.map((x) => `μ${x.kind === 'static' ? '_s' : x.kind === 'kinetic' ? '_k' : ''} = ${x.raw}`).join(', '), `g = ${inp.accel[0]?.raw ?? `${G_STD} m/s²`}`].join('; ') });
  steps.push({ text: 'Resolve the weight: along the slope m·g·sin θ (down the slope), into the slope m·g·cos θ.', math: `W∥ = ${show(Wpar, sig + 2, 'N')};  W⊥ = ${show(N, sig + 2, 'N')}`, checked: true });
  steps.push({ text: 'The applied force is parallel to the slope, so it does not change the normal force.', math: `F_N = m·g·cos θ = ${show(N, sig + 2, 'N')}`, checked: true });
  steps.push({ text: 'Net force along the slope before friction (up positive).', math: `${up ? '+' : '−'}${show(F.si, sig + 2, 'N')} − ${show(Wpar, sig + 2, 'N')} = ${show(net0, sig + 2, 'N')}`, checked: true });
  if (smooth) steps.push({ text: 'The slope is frictionless.' });
  else steps.push({ text: 'Compare with the maximum static friction μ_s·F_N.', math: `f_max = ${show(fsMax, sig + 2, 'N')} ${moves ? '<' : '≥'} |${show(net0, sig + 2, 'N')}|  →  ${moves ? `it moves ${dirUp ? 'up' : 'down'} the slope` : 'it stays at rest'}`, checked: true });
  if (moves) steps.push({ text: `Kinetic friction μ_k·F_N acts ${dirUp ? 'down' : 'up'} the slope, opposite to the motion. Newton’s second law along the slope:`, math: `a = (|net| − μ_k·F_N)/m = (${show(Math.abs(net0), sig + 2, 'N')} − ${show(muK * N, sig + 2, 'N')}) / ${m.raw} = ${show(a, sig + 2, 'm/s²')}`, checked: true });
  else steps.push({ text: 'Static friction adjusts to balance the other forces, so the acceleration is zero.', math: `friction = ${show(fr, sig + 2, 'N')} ${net0 > 0 ? 'down' : 'up'} the slope` });
  r.answer = { text: moves ? `a = ${show(a, sig, 'm/s²')} ${dirUp ? 'up' : 'down'} the slope (friction ${show(fr, sig, 'N')}, normal force ${show(N, sig, 'N')})` : `The object stays at rest: a = 0 m/s² (static friction ${show(fr, sig, 'N')} ${net0 > 0 ? 'down' : 'up'} the slope; normal force ${show(N, sig, 'N')})`, approximate: `unrounded: a = ${Number(a.toPrecision(8))} m/s², N = ${Number(N.toPrecision(8))} N` };
  // Independent check: sum of all forces along the slope equals m·a, and perpendicular forces cancel.
  const frSigned = moves ? (dirUp ? -fr : fr) : -net0;
  const sumPar = s * F.si - Wpar + frSigned; const ma = (moves ? (dirUp ? a : -a) : 0) * m.si;
  const sumPerp = N - W * Math.cos(th);
  const ok = Math.abs(sumPar - ma) <= 1e-9 * Math.max(1, W, F.si) && Math.abs(sumPerp) <= 1e-9 * Math.max(1, W) && a >= -1e-12;
  r.verification = { method: 'Force balance (ΣF = m·a along and perpendicular to the slope)', passed: ok, detail: `along: ΣF = ${Number(sumPar.toPrecision(6))} N, m·a = ${Number(ma.toPrecision(6))} N; perpendicular: ΣF = ${Number(sumPerp.toPrecision(3))} N ${ok ? '✓' : '✗'}` };
  r.steps = steps;
  r.interpretation = `Incline: ${m.raw} on a ${theta}° slope with ${F.raw} applied ${up ? 'up' : 'down'} the slope${smooth ? ', frictionless' : ''}`;
  r.notices = [...notices, `Assumption: g = ${g} m/s².`, `Significant figures: rounded to ${sig}.`];
  r.concepts = [{ name: 'Friction opposes motion', text: 'Kinetic friction acts opposite to the direction of motion; static friction takes whatever value (up to μ_s·N) keeps the object at rest.' }, { name: 'Normal force on a slope', text: 'With no force perpendicular to the slope other than the weight, N = m·g·cos θ (less than the weight).' }];
  r.hints = ['Draw a free-body diagram with axes along and perpendicular to the slope.', 'Find the net force along the slope without friction first: which way would it move?', 'Friction then acts opposite to that motion; use ΣF = m·a along the slope.'];
  r.examTips = ['Decide the direction of motion before choosing the direction of friction.', 'Check whether the object moves at all by comparing with μ_s·N.'];
  // Directions in degrees from the horizontal (the slope rises at θ to the right; up the slope = θ).
  r.diagrams = [validateDiagram({ kind: 'force-diagram', title: `Free-body diagram on a ${theta}° incline with an applied force`, body: 'block on the incline', forces: [
    { label: 'weight mg', magnitude: W, directionDeg: 270 },
    { label: 'normal force F_N', magnitude: N, directionDeg: 90 + theta },
    { label: `applied force F (${up ? 'up' : 'down'} the slope)`, magnitude: F.si, directionDeg: up ? theta : 180 + theta },
    ...(fr > 1e-12 ? [{ label: `friction f (${moves ? 'kinetic' : 'static'})`, magnitude: fr, directionDeg: frSigned > 0 ? theta : 180 + theta }] : []),
  ], notes: ['Directions are angles from the horizontal; the slope rises to the right.', moves ? `Friction opposes the motion (${dirUp ? 'up' : 'down'} the slope).` : 'Static friction balances the other forces along the slope.'] })];
  if (inp.answer !== null) {
    const sq = answerQuantities(inp.answer); const checked: string[] = []; const findings: ErrorFinding[] = [];
    for (const q of sq) {
      if (!sameDim(q.u.dim, DIM.acceleration)) continue;
      checked.push(q.raw);
      const noFr = Math.abs(net0) / m.si; const wrongN = moves ? (Math.abs(net0) - muK * W) / m.si : Number.NaN;
      const f = checkValue(q, { name: 'acceleration', display: 'a', si: a, dim: DIM.acceleration, unit: 'm/s²', sig }, [
        { value: noFr, kind: 'missing-step', issue: 'Friction was left out.', why: 'The slope is rough, so kinetic friction μ_k·N opposes the motion.', hint: 'Which way does friction act, and how large is it?' },
        { value: wrongN, kind: 'misconception', issue: 'The normal force was taken as the full weight m·g.', why: 'On a slope the normal force is m·g·cos θ.', hint: 'Resolve the weight perpendicular to the slope.' },
        { value: moves ? (Math.abs(net0) + muK * N) / m.si : Number.NaN, kind: 'sign', issue: 'Friction was added in the direction of motion instead of opposing it.', why: 'Kinetic friction always acts opposite to the motion.', hint: 'Check the direction of the friction force in your diagram.' },
      ]);
      if (f !== null) findings.push(f);
    }
    r.status = 'checked';
    r.work = { status: workStatus(sq, checked, findings), findings, checkedSteps: sq.map((q) => ({ line: q.raw, ok: !findings.some((f) => f.stepText.endsWith(q.raw)) })) };
    if (findings.length > 0) r.hints = [...findings.map((f) => f.hint), ...r.hints];
  }
  return Object.freeze(r);
}

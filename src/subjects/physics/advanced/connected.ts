// Agent 3 (Batch 4): two objects joined by a light inextensible string over a light
// frictionless pulley.
//   (a) Atwood machine: both masses hang. a = (m₂ − m₁)g/(m₁ + m₂), T = 2m₁m₂g/(m₁ + m₂).
//   (b) Table pulley: one mass on a horizontal table (frictionless, or with μ), the other hangs.
//       The system moves only if the hanging weight exceeds the maximum static friction μ_s·m_t·g;
//       then a = (m_h·g − μ_k·m_t·g)/(m_t + m_h) and T = m_h(g − a).
// Verification is independent of the combined-system formula: Newton's second law is applied
// to each object separately with the computed a and T, and energy conservation is checked over
// 1 m of motion. Refused: a pulley with mass, more than two objects, a table that is not level,
// friction that is not stated, and layouts where it is unclear which object hangs.
import type { Budget } from '../../math/shared/limits.ts';
import type { ErrorFinding, ScientificResult, Step } from '../../math/shared/result.ts';
import { baseResult, unsupportedResult } from '../../math/shared/result.ts';
import { validateDiagram } from '../../math/shared/graphs.ts';
import { findQuantities } from '../quantities.ts';
import type { Quantity } from '../quantities.ts';
import { DIM, sameDim } from '../units.ts';
import { G_STD, sigOf, show, splitAnswer, answerQuantities, checkValue, workStatus, readFriction, givenG, findAngles } from './common.ts';

interface Mass { readonly q: Quantity; readonly raw: string; readonly si: number; readonly sigFigs: number }

export function analyzeConnected(text: string, budget: Budget): ScientificResult | null {
  const { question, answer } = splitAnswer(text);
  const ql = question.toLowerCase();
  if (!/\b(atwood|pulley|pulleys)\b/.test(ql) && !(/\bhang(s|ing)?\b/.test(ql) && /\b(string|rope|cord)\b/.test(ql))) return null;
  let qs: Quantity[];
  try { qs = findQuantities(question); } catch { return null; }
  budget.spend(qs.length + 1);
  const task = 'connected-objects';
  const amb = (why: string) => unsupportedResult('physics', 'ambiguous', why, task);
  const uns = (why: string) => unsupportedResult('physics', 'unsupported', why, task);
  const massQs = qs.filter((q) => sameDim(q.u.dim, DIM.mass));
  if (massQs.length === 0) return null;
  if (/\b(incline[ds]?|slope|ramp)\b/.test(ql)) return uns('A pulley with one object on a slope is not supported yet. Supported: an Atwood machine (both masses hang) and a block on a level table connected to a hanging mass.');
  if (/moment of inertia|(mass|massive|heavy|solid|uniform) (of the )?pulley|pulley (of|with|has a) mass|pulley (has|is) (a )?(mass|heavy)|pulley weighs/.test(ql) || massQs.some((q) => /pulley\s+(of mass|of|with a mass of|with mass|has a mass of|has mass|weighing|weighs)\s*$/.test(question.slice(Math.max(0, q.index - 30), q.index).toLowerCase()) || /^\s*([a-z]+\s+)?pulley/.test(question.slice(q.index + q.raw.length, q.index + q.raw.length + 20).toLowerCase()))) return uns('A pulley with mass (or a moment of inertia) needs rotational dynamics, which this version does not do. Supported: a light (massless) frictionless pulley.');
  if (/friction(al)? (in|at|of) the pulley|pulley (is not|isn't) (smooth|frictionless)/.test(ql)) return uns('Friction in the pulley is not supported. Supported: a light frictionless pulley.');
  if (/\b(two|three|several) pulleys|block and tackle|movable pulley|compound pulley/.test(ql)) return uns('Systems of several pulleys are not supported. Supported: one fixed pulley with two objects.');
  const otherQs = qs.filter((q) => !sameDim(q.u.dim, DIM.mass) && !sameDim(q.u.dim, DIM.acceleration));
  if (otherQs.length > 0) return amb(`It is unclear what ${otherQs[0]!.raw} describes. This version finds the acceleration and string tension from the two masses (and the friction).`);
  // "Two 2.0 kg masses" is two equal masses.
  const masses: Mass[] = massQs.map((q) => ({ q, raw: q.raw, si: q.si, sigFigs: q.sigFigs }));
  if (masses.length === 1 && /\b(two|2|both)\s+$/.test(question.slice(Math.max(0, masses[0]!.q.index - 8), masses[0]!.q.index).toLowerCase())) masses.push(masses[0]!);
  if (masses.length > 2) return uns('More than two objects were found. This version handles two objects connected over one pulley.');
  if (masses.length < 2) return amb('Two masses are needed (one on each end of the string). Only one was found.');
  if (masses.some((m) => !(m.si > 0))) return amb('Every mass must be positive.');
  const accel = qs.filter((q) => sameDim(q.u.dim, DIM.acceleration));
  const gq = givenG(question, accel);
  if (accel.length > (gq === null ? 0 : 1)) return amb('An acceleration was given in the question. Give only the masses (and g); the acceleration is what is calculated.');
  if (gq !== null && !(gq.si > 0)) return amb('g must be positive.');
  if (/\b(moon|mars|jupiter|another planet)\b/.test(ql) && gq === null) return amb('The question is not set on Earth, so give the value of g; none is assumed.');
  if (findAngles(question).length > 0) return uns('An angle was given. This version handles vertical strings and a level table only.');
  const g = gq?.si ?? G_STD;
  const table = /\b(table|bench|desk|horizontal surface|level surface|horizontal bench|horizontal table)\b/.test(ql);
  const near = (m: Mass) => question.slice(Math.max(0, m.q.index - 16), m.q.index + m.raw.length + 14).toLowerCase();
  const sig = (...extra: number[]) => sigOf(masses[0]!.sigFigs, masses[1]!.sigFigs, gq?.sigFigs ?? 99, ...extra);
  const r = baseResult('physics', task);
  const steps: Step[] = [];
  const notices = ['Assumption: the string is light and inextensible and the pulley is light (massless) and frictionless, so the tension is the same on both sides.', 'Assumption: the system starts from rest.', `Assumption: g = ${gq?.raw ?? `${G_STD} m/s²`}.`];
  const wantsT = /tension/.test(ql); const wantsA = /accelerat/.test(ql) || !wantsT;
  let a: number; let T: number; let ok: boolean; let detail: string; let sg: number;
  let answerText: string; let wrong: { a: { value: number; issue: string; why: string; hint: string }[]; t: { value: number; issue: string; why: string; hint: string }[] };
  if (!table) {
    if (/\b(floor|ground|surface)\b/.test(ql)) return amb('It is unclear whether one object rests on a surface. Say "on a horizontal table" or say that both masses hang.');
    // Atwood: m2 is the heavier side (moves down).
    const [m1, m2] = masses[0]!.si <= masses[1]!.si ? [masses[0]!, masses[1]!] : [masses[1]!, masses[0]!];
    const M = m1.si + m2.si;
    a = ((m2.si - m1.si) * g) / M; T = (2 * m1.si * m2.si * g) / M; sg = sig();
    steps.push({ text: 'Write down the known quantities. Both masses hang from the string over the pulley.', math: `m₁ = ${m1.raw}; m₂ = ${m2.raw}; g = ${gq?.raw ?? `${G_STD} m/s²`}` });
    steps.push({ text: 'Treat the two masses as one system. The net force along the string is the difference of the weights; the total mass moves.', math: `a = (m₂ − m₁)g/(m₁ + m₂) = (${show(m2.si, sg + 2, 'kg')} − ${show(m1.si, sg + 2, 'kg')})·${g} / ${show(M, sg + 2, 'kg')} = ${show(a, sg + 2, 'm/s²')}`, checked: true });
    steps.push({ text: 'Apply Newton’s second law to the lighter mass alone (it accelerates upward): T − m₁g = m₁a.', math: `T = m₁(g + a) = ${show(m1.si * (g + a), sg + 2, 'N')}  (= 2m₁m₂g/(m₁ + m₂))`, checked: true });
    // Independent: each object separately, and energy over 1 m.
    const eq1 = T - m1.si * g - m1.si * a; const eq2 = m2.si * g - T - m2.si * a;
    const v2 = 2 * a * 1; const dE = (m2.si - m1.si) * g * 1 - 0.5 * M * v2;
    const tol = 1e-9 * Math.max(1, M * g);
    ok = Math.abs(eq1) <= tol && Math.abs(eq2) <= tol && Math.abs(dE) <= tol && a >= 0 && T > 0;
    detail = `m₁: T − m₁g − m₁a = ${Number(eq1.toPrecision(3))} N; m₂: m₂g − T − m₂a = ${Number(eq2.toPrecision(3))} N; energy over 1 m: (m₂ − m₁)g·1 m − ½(m₁ + m₂)v² = ${Number(dE.toPrecision(3))} J ${ok ? '✓' : '✗'}`;
    const motion = a === 0 ? 'the masses are balanced: from rest they stay at rest' : `the ${m2.raw} mass moves down and the ${m1.raw} mass moves up`;
    const parts: string[] = [];
    if (wantsA) parts.push(`a = ${show(a, sg, 'm/s²')} (${motion})`);
    if (wantsT) parts.push(`tension T = ${show(T, sg, 'N')}`);
    answerText = parts.join('; ');
    r.interpretation = `Atwood machine: ${m1.raw} and ${m2.raw} hanging over a light frictionless pulley`;
    r.diagrams = [validateDiagram({ kind: 'force-diagram', title: 'Atwood machine: forces on each mass', body: 'two masses on a string over a pulley', forces: [
      { label: `tension T on ${m1.raw}`, magnitude: T, directionDeg: 90 }, { label: `weight of ${m1.raw}`, magnitude: m1.si * g, directionDeg: 270 },
      { label: `tension T on ${m2.raw}`, magnitude: T, directionDeg: 90 }, { label: `weight of ${m2.raw}`, magnitude: m2.si * g, directionDeg: 270 },
    ], notes: ['The same tension acts upward on both masses (light string, light frictionless pulley).', `The heavier mass (${m2.raw}) accelerates downward; the lighter one upward, with the same size of acceleration.`] })];
    wrong = {
      a: [{ value: g, issue: 'The acceleration was taken as g.', why: 'Only the difference of the weights accelerates the system, and it has to accelerate both masses.', hint: 'Net force = (m₂ − m₁)g; total mass = m₁ + m₂.' },
        { value: ((m2.si - m1.si) * g) / m2.si, issue: 'Only the heavier mass was divided into the net force.', why: 'Both masses accelerate, so divide by the total mass m₁ + m₂.', hint: 'Which mass does the net force accelerate?' }],
      t: [{ value: m2.si * g, issue: 'The tension was taken as the weight of the heavier mass.', why: 'The heavier mass accelerates downward, so the tension is less than its weight.', hint: 'Apply ΣF = ma to one mass alone.' },
        { value: m1.si * g, issue: 'The tension was taken as the weight of the lighter mass.', why: 'The lighter mass accelerates upward, so the tension is more than its weight.', hint: 'Apply ΣF = ma to one mass alone.' }],
    };
  } else {
    const hanging = masses.filter((m) => /\bhang(s|ing)?\b|suspended|dangl/.test(near(m)));
    if (masses[0] === masses[1] || hanging.length !== 1) return amb('Say which object is on the table and which one hangs from the string (for example "a 2.0 kg block on the table is connected over a pulley to a hanging 1.0 kg mass").');
    const mh = hanging[0]!; const mt = masses.find((m) => m !== mh)!;
    const fr = readFriction(question, 'table');
    if (typeof fr === 'string') return amb(fr);
    notices.push('Assumption: the table is horizontal and the string to the block is horizontal.', ...fr.notices);
    const Wh = mh.si * g; const N = mt.si * g; const fsMax = fr.muS * N;
    const moves = Wh > fsMax + 1e-12;
    if (moves && Number.isNaN(fr.muK)) return amb('The system moves, so the kinetic coefficient μ_k is needed; only a static coefficient was given.');
    const M = mt.si + mh.si; const fk = moves ? fr.muK * N : 0;
    a = moves ? (Wh - fk) / M : 0; T = mh.si * (g - a); sg = sig(...fr.sigs);
    const friction = moves ? fk : Wh;
    steps.push({ text: 'Write down the known quantities.', math: `block on the table m_t = ${mt.raw}; hanging mass m_h = ${mh.raw}; ${fr.shown}; g = ${gq?.raw ?? `${G_STD} m/s²`}` });
    steps.push({ text: 'The hanging weight pulls the system; the normal force on the block equals its weight (the string is horizontal).', math: `m_h·g = ${show(Wh, sg + 2, 'N')};  F_N = m_t·g = ${show(N, sg + 2, 'N')}`, checked: true });
    if (!fr.smooth) steps.push({ text: 'Does it move? Compare the hanging weight with the maximum static friction μ_s·F_N.', math: `f_max = ${show(fsMax, sg + 2, 'N')} ${moves ? '<' : '≥'} ${show(Wh, sg + 2, 'N')}  →  ${moves ? 'it moves' : 'it stays at rest'}`, checked: true });
    if (moves) {
      steps.push({ text: `Treat the two objects as one system: net force = hanging weight${fr.smooth ? '' : ' − kinetic friction'}, total mass m_t + m_h.`, math: `a = (${show(Wh, sg + 2, 'N')}${fr.smooth ? '' : ` − ${show(fk, sg + 2, 'N')}`}) / ${show(M, sg + 2, 'kg')} = ${show(a, sg + 2, 'm/s²')}`, checked: true });
      steps.push({ text: 'Apply Newton’s second law to the hanging mass alone: m_h·g − T = m_h·a.', math: `T = m_h(g − a) = ${show(T, sg + 2, 'N')}`, checked: true });
    } else steps.push({ text: 'Static friction balances the hanging weight, so nothing accelerates and the tension equals the hanging weight.', math: `T = m_h·g = ${show(T, sg + 2, 'N')}; friction = ${show(friction, sg + 2, 'N')}` });
    const eqT = T - fk - mt.si * a; const eqH = Wh - T - mh.si * a;
    const dE = (Wh - fk) * 1 - 0.5 * M * (2 * a * 1);
    const tol = 1e-9 * Math.max(1, M * g);
    ok = Math.abs(eqT - (moves ? 0 : friction)) <= tol && Math.abs(eqH) <= tol && (!moves || Math.abs(dE) <= tol) && a >= 0 && T >= 0;
    detail = `block: T − f − m_t·a = ${Number((eqT - (moves ? 0 : friction)).toPrecision(3))} N; hanging mass: m_h·g − T − m_h·a = ${Number(eqH.toPrecision(3))} N${moves ? `; energy over 1 m: (m_h·g − f)·1 m − ½(m_t + m_h)v² = ${Number(dE.toPrecision(3))} J` : ''} ${ok ? '✓' : '✗'}`;
    const parts: string[] = [];
    if (!moves) parts.push(`The system stays at rest: a = 0 m/s² (static friction ${show(friction, sg, 'N')} balances the hanging weight)`);
    else if (wantsA) parts.push(`a = ${show(a, sg, 'm/s²')}`);
    if (wantsT || !moves) parts.push(`tension T = ${show(T, sg, 'N')}`);
    answerText = parts.join('; ');
    r.interpretation = `Table pulley: ${mt.raw} on a ${fr.smooth ? 'frictionless ' : ''}horizontal table connected over a light frictionless pulley to a hanging ${mh.raw}`;
    r.diagrams = [validateDiagram({ kind: 'force-diagram', title: 'Block on a table connected to a hanging mass: forces on the block', body: `block (${mt.raw}) on the table`, forces: [
      { label: 'tension T (towards the pulley)', magnitude: T, directionDeg: 0 }, { label: 'weight m_t·g', magnitude: N, directionDeg: 270 }, { label: 'normal force F_N', magnitude: N, directionDeg: 90 },
      ...(friction > 1e-12 ? [{ label: `friction (${moves ? 'kinetic' : 'static'})`, magnitude: friction, directionDeg: 180 }] : []),
    ], notes: [`Forces on the hanging mass: tension T upward, weight ${show(Wh, sg, 'N')} downward.`, 'The pulley is to the right of the block; the hanging mass moves down as the block moves right.'] })];
    wrong = {
      a: [{ value: g, issue: 'The acceleration was taken as g.', why: 'The hanging weight has to accelerate both objects (and overcome any friction).', hint: 'Divide the net force by the total mass m_t + m_h.' },
        { value: (Wh - fk) / mh.si, issue: 'Only the hanging mass was divided into the net force.', why: 'The block on the table accelerates too, so divide by the total mass.', hint: 'Which masses does the net force accelerate?' },
        { value: Wh / M, issue: 'Friction was left out.', why: 'The table is rough, so kinetic friction μ_k·m_t·g opposes the motion.', hint: 'How large is the friction on the block?' }],
      t: [{ value: Wh, issue: 'The tension was taken as the hanging weight.', why: 'The hanging mass accelerates downward, so the tension is less than its weight.', hint: 'Apply ΣF = ma to the hanging mass alone.' }],
    };
  }
  r.answer = { text: answerText, approximate: `unrounded: a = ${Number(a.toPrecision(8))} m/s², T = ${Number(T.toPrecision(8))} N` };
  r.verification = { method: 'Newton’s second law applied to each object separately, and energy conservation over 1 m of motion', passed: ok, detail };
  r.steps = steps;
  r.notices = [...notices, `Significant figures: rounded to ${sg}.`];
  r.concepts = [{ name: 'Connected objects', text: 'Objects joined by a taut inextensible string have the same size of acceleration. Treat them as one system to find a, then one object alone to find the tension.' }];
  r.hints = ['Draw a separate free-body diagram for each object.', 'Treat the two objects as one system: which force drives the motion, and what is the total mass?', 'Then use ΣF = ma for one object alone to find the tension.'];
  r.examTips = ['The tension is never equal to the hanging weight while the system accelerates.', 'Check your tension with the other object: both equations must give the same T.'];
  if (answer !== null) {
    const sq = answerQuantities(answer); const checked: string[] = []; const findings: ErrorFinding[] = [];
    for (const q of sq) {
      let f: ErrorFinding | null;
      if (sameDim(q.u.dim, DIM.acceleration)) f = checkValue(q, { name: 'acceleration', display: 'a', si: a, dim: DIM.acceleration, unit: 'm/s²', sig: sg }, wrong.a.map((w) => ({ ...w, kind: 'missing-step' as const })));
      else if (sameDim(q.u.dim, DIM.force)) f = checkValue(q, { name: 'tension', display: 'T', si: T, dim: DIM.force, unit: 'N', sig: sg }, wrong.t.map((w) => ({ ...w, kind: 'misconception' as const })));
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

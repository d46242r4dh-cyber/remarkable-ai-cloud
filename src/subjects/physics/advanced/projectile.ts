// Agent 3: two-dimensional projectile motion (no air resistance, uniform g): components of
// the launch velocity, time of flight, maximum height, range and impact velocity, with a
// trajectory graph, a velocity-component diagram, an energy cross-check and diagnosis of
// common mistakes (sin/cos swapped, time to the top only, level-ground formula from a height).
import type { Budget } from '../../math/shared/limits.ts';
import type { ErrorFinding, ScientificResult, Step } from '../../math/shared/result.ts';
import { baseResult, unsupportedResult } from '../../math/shared/result.ts';
import { validateDiagram, validateGraph } from '../../math/shared/graphs.ts';
import { findQuantities } from '../quantities.ts';
import type { Quantity } from '../quantities.ts';
import { DIM, sameDim } from '../units.ts';
import { G_STD, toRad, toDeg, sigOf, show, clean, findAngles, stripAngles, splitAnswer, answerQuantities, checkValue, workStatus } from './common.ts';
import type { Expected, WrongPath } from './common.ts';

const TRIGGER = /\b(projectile|launched|thrown|kicked|fired|projected|hit|struck|horizontally|rolls off|off the edge|leaves the edge)\b|above the horizontal|to the horizontal|with the horizontal|below the horizontal/;
const HEIGHT_WORDS = /cliff|tall|high|height|above the (ground|floor|water|sea)|building|tower|table|platform|bench|roof|bridge|window|balcony|from a|from the top/;

type Want = 'components' | 'time' | 'maxHeight' | 'range' | 'impact';

function wanted(q: string): Want[] {
  const w: Want[] = [];
  if (/components?/.test(q)) w.push('components');
  if (/time of flight|flight time|how long|time (taken|in the air|to (land|hit|reach the ground|fall))|total time/.test(q)) w.push('time');
  if (/maximum height|max\.? height|how high|highest point|greatest height/.test(q)) w.push('maxHeight');
  if (/\brange\b|horizontal distance|how far|lands? (from|away)|distance from the (base|foot|edge|cliff|building|table)/.test(q)) w.push('range');
  if (/(speed|velocity) (when|as|just before|with which|at which) it (hits|lands|reaches|strikes)|impact (speed|velocity)|(final|landing) (speed|velocity)|hits the (ground|water) with/.test(q)) w.push('impact');
  return w;
}

export function analyzeProjectile(text: string, budget: Budget): ScientificResult | null {
  const lower = text.toLowerCase();
  if (!TRIGGER.test(lower) || /\b(incline|ramp|slope)\b/.test(lower)) return null;
  const { question, answer } = splitAnswer(text);
  const ql = question.toLowerCase();
  const angles = findAngles(question);
  let qs: Quantity[];
  try { qs = findQuantities(stripAngles(question)); } catch { return null; }
  budget.spend(qs.length + 1);
  const vels = qs.filter((q) => sameDim(q.u.dim, DIM.velocity));
  const horizontal = /\bhorizontally\b|rolls off|off the edge|leaves the edge|horizontal (speed|velocity) of/.test(ql);
  if (vels.length === 0 || (angles.length === 0 && !horizontal)) return null;
  // Purely vertical motion is one-dimensional: the general engine handles it.
  if (angles.length === 1 && Math.abs(angles[0]!.deg) === 90 && !horizontal) return null;
  const r = baseResult('physics', 'projectile');
  const amb = (why: string) => unsupportedResult('physics', 'ambiguous', why, 'projectile');
  if (vels.length > 1) return amb('More than one speed was found. Give only the launch speed (for example "launched at 20 m/s at 30° above the horizontal"); this version does not find the launch speed from other data.');
  const u = vels[0]!;
  if (!(u.si > 0)) return amb('The launch speed must be positive.');
  let theta = 0; let thetaSig = 99; const notices: string[] = [];
  if (!horizontal) {
    if (angles.length > 1) return amb('More than one angle was found. Give the single launch angle measured from the horizontal.');
    const a = angles[0]!;
    theta = a.deg; thetaSig = a.sigFigs;
    if (/below the horizontal|downward|downwards/.test(a.after)) theta = -theta;
    else if (/(to|from|with) the vertical/.test(a.after)) { theta = 90 - theta; notices.push(`The angle was given from the vertical, so the angle above the horizontal is 90° − ${a.deg}° = ${theta}°.`); }
    if (!(theta > -90 && theta < 90)) return amb('The launch angle must be between −90° and 90° from the horizontal.');
  }
  // Height of the launch point above the landing level.
  const lengths = qs.filter((q) => sameDim(q.u.dim, DIM.length));
  const heights = lengths.filter((q) => HEIGHT_WORDS.test(question.slice(Math.max(0, q.index - 40), q.index + q.raw.length + 25).toLowerCase()));
  if (lengths.length > heights.length) return unsupportedResult('physics', 'unsupported', 'This version finds the motion from the launch speed, angle and launch height. Questions that give a range or a target distance (and ask for the speed or angle) are not supported yet.', 'projectile');
  if (heights.length > 1) return amb('More than one height was found. Give the single height of the launch point above the landing level.');
  const accel = qs.filter((q) => sameDim(q.u.dim, DIM.acceleration));
  if (accel.length > 1) return amb('More than one acceleration was found; give one value of g.');
  const masses = qs.filter((q) => sameDim(q.u.dim, DIM.mass));
  const g = accel[0]?.si ?? G_STD;
  if (!(g > 0)) return amb('g must be positive (its direction is taken as downward).');
  const h0 = heights[0]?.si ?? 0;
  if (h0 < 0) return amb('The launch height must not be negative.');
  if (heights.length === 0) {
    if (horizontal) return amb('An object launched horizontally needs a launch height (for example "from a 20 m high cliff"). No height was found, and none is assumed.');
    notices.push('No launch height was given, so the object is assumed to be launched from and land on the same level (level ground).');
  }
  const extra = qs.filter((q) => ![...vels, ...heights, ...accel, ...masses].includes(q));
  if (extra.length > 0) return amb(`It is unclear what ${extra[0]!.raw} describes in this projectile question. Label each value (launch speed, angle, height).`);
  if (masses.length > 0) notices.push(`The mass (${masses[0]!.raw}) is not needed: without air resistance, projectile motion does not depend on mass.`);

  const th = toRad(theta);
  const ux = clean(u.si * Math.cos(th)); const uy = clean(u.si * Math.sin(th));
  const disc = uy * uy + 2 * g * h0;
  const T = (uy + Math.sqrt(disc)) / g;
  if (!(T > 0)) return amb('With these values the object never leaves the landing level (it is launched downward from ground level). Check the angle and height.');
  const tTop = uy > 0 ? uy / g : 0;
  const H = h0 + (uy > 0 ? (uy * uy) / (2 * g) : 0);
  const R = ux * T;
  const vyImp = uy - g * T; const vImp = Math.hypot(ux, vyImp); const impAngle = toDeg(Math.atan2(-vyImp, ux));
  const sig = sigOf(u.sigFigs, thetaSig, heights[0]?.sigFigs ?? 99, accel[0]?.sigFigs ?? 99);

  const steps: Step[] = [];
  steps.push({ text: 'Write down the known quantities (take upward and forward as positive).', math: [`u = ${u.raw}`, `θ = ${theta}° ${horizontal ? '(launched horizontally)' : 'above the horizontal'}`, `launch height h₀ = ${heights[0]?.raw ?? '0 m (level ground)'}`, `g = ${accel[0]?.raw ?? `${G_STD} m/s²`} (downward)`].join('; ') });
  steps.push({ text: 'Resolve the launch velocity into components. The horizontal component stays constant; the vertical component changes at −g.', math: `uₓ = u·cos θ = ${show(ux, sig + 2, 'm/s')};  u_y = u·sin θ = ${show(uy, sig + 2, 'm/s')}`, checked: true });
  steps.push({ text: 'Vertical motion: y = h₀ + u_y·t − ½·g·t². It lands when y = 0; take the positive root of the quadratic.', math: `t = (u_y + √(u_y² + 2·g·h₀))/g = ${show(T, sig + 2, 's')}`, checked: true });
  if (uy > 0) steps.push({ text: 'At the highest point the vertical velocity is zero (the horizontal velocity is not).', math: `t_top = u_y/g = ${show(tTop, sig + 2, 's')};  H = h₀ + u_y²/(2g) = ${show(H, sig + 2, 'm')}`, checked: true });
  else steps.push({ text: 'The launch is horizontal or downward, so the highest point is the launch point.', math: `H = h₀ = ${show(H, sig + 2, 'm')}` });
  steps.push({ text: 'Horizontal motion has constant velocity (no air resistance).', math: `R = uₓ·t = ${show(R, sig + 2, 'm')}`, checked: true });
  steps.push({ text: 'Velocity at impact: combine the components with Pythagoras; the angle is below the horizontal.', math: `v_y = u_y − g·t = ${show(vyImp, sig + 2, 'm/s')};  v = √(uₓ² + v_y²) = ${show(vImp, sig + 2, 'm/s')} at ${show(impAngle, 3, '°')} below the horizontal`, checked: true });

  const results: Record<Want, string> = {
    components: `uₓ = ${show(ux, sig, 'm/s')}, u_y = ${show(uy, sig, 'm/s')}`,
    time: `time of flight t = ${show(T, sig, 's')}`,
    maxHeight: `maximum height ${heights.length > 0 ? 'above the landing level ' : ''}H = ${show(H, sig, 'm')}`,
    range: `horizontal distance R = ${show(R, sig, 'm')}`,
    impact: `impact speed v = ${show(vImp, sig, 'm/s')} at ${show(impAngle, sig, '°')} below the horizontal`,
  };
  const w = wanted(ql);
  const shown: Want[] = w.length > 0 ? w : ['components', 'time', 'maxHeight', 'range', 'impact'];
  steps.push({ text: `Round to ${sig} significant figures (the fewest in the given data).`, math: shown.map((k) => results[k]).join('; ') });
  r.answer = { text: shown.map((k) => results[k]).join('; '), approximate: `unrounded: t = ${Number(T.toPrecision(8))} s, H = ${Number(H.toPrecision(8))} m, R = ${Number(R.toPrecision(8))} m, v = ${Number(vImp.toPrecision(8))} m/s` };
  r.steps = steps;
  r.interpretation = `Projectile: launch speed ${u.raw} at ${theta}° to the horizontal from a height of ${heights[0]?.raw ?? '0 m'}${w.length > 0 ? `; find: ${w.join(', ')}` : '; no specific quantity asked, so all key results are given'}`;
  // Independent checks: the landing time satisfies y = 0; energy conservation gives the same impact speed.
  const yT = h0 + uy * T - 0.5 * g * T * T;
  const vEnergy = Math.sqrt(u.si * u.si + 2 * g * h0);
  const ok = Math.abs(yT) <= 1e-9 * Math.max(1, h0, Math.abs(uy * T)) && Math.abs(vEnergy - vImp) <= 1e-9 * Math.max(1, vImp);
  r.verification = { method: 'Substitution and energy conservation', passed: ok, detail: `y(t) = ${Number(yT.toPrecision(3))} m at landing (should be 0); energy conservation √(u² + 2gh₀) = ${Number(vEnergy.toPrecision(6))} m/s matches the impact speed ${Number(vImp.toPrecision(6))} m/s ${ok ? '✓' : '✗'}` };
  r.notices = [...notices, 'Assumption: air resistance is neglected, so the horizontal velocity is constant.', `Assumption: g = ${g} m/s² downward${accel.length === 0 ? ' (near Earth’s surface; 9.8 or 10 m/s² changes the answer slightly)' : ' (as given)'}.`, 'Assumption: the object is treated as a point (no spin), and the ground is horizontal.', `Significant figures: rounded to ${sig}.`];
  r.concepts = [
    { name: 'Independence of components', text: 'Horizontal and vertical motions are independent: horizontally the velocity is constant; vertically the acceleration is g downward. Time links the two.' },
    { name: 'At the top', text: 'At the highest point only the vertical velocity is zero; the object still moves horizontally at uₓ.' },
  ];
  r.hints = ['Resolve the launch velocity into horizontal and vertical components first.', 'Use the vertical motion to find the time; then use the time in the horizontal motion.', 'Which component is u·sin θ and which is u·cos θ? Draw the triangle.'];
  r.examTips = ['Make a table: horizontal (constant velocity) and vertical (constant acceleration g) columns.', 'Only use R = u² sin 2θ / g when the launch and landing heights are equal.', 'State the direction of the impact velocity as an angle below the horizontal.'];
  // Trajectory graph and component diagram.
  if (R > 1e-9) {
    const N = 40; const pts: [number, number][] = [];
    for (let i = 0; i <= N; i++) { const t = (T * i) / N; pts.push([ux * t, Math.max(0, h0 + uy * t - 0.5 * g * t * t)]); }
    budget.spend(N);
    r.graphs = [validateGraph({ kind: 'trajectory', title: 'Trajectory (height against horizontal distance)', x: { label: 'horizontal distance x', unit: 'm', min: 0, max: R * 1.05 }, y: { label: 'height y', unit: 'm', min: 0, max: Math.max(H * 1.15, 1e-6) },
      series: [{ label: 'path', points: pts }], keyPoints: [{ label: 'launch', x: 0, y: h0 }, ...(uy > 0 ? [{ label: 'highest point', x: ux * tTop, y: H }] : []), { label: 'landing', x: R, y: 0 }] })];
  }
  r.diagrams = [validateDiagram({ kind: 'vector-diagram', title: 'Launch velocity and its components', unit: 'm/s', vectors: [
    { label: `u = ${u.raw}`, from: [0, 0], to: [ux, uy] },
    ...(Math.abs(uy) > 1e-12 && Math.abs(ux) > 1e-12 ? [{ label: `uₓ = ${show(ux, sig, 'm/s')}`, from: [0, 0] as const, to: [ux, 0] as const }, { label: `u_y = ${show(uy, sig, 'm/s')}`, from: [ux, 0] as const, to: [ux, uy] as const }] : []),
  ] })];
  // Student answer.
  const sq = answerQuantities(answer);
    const checked: string[] = [];
  if (answer !== null) {
    const findings: ErrorFinding[] = [];
    const thSwap = toRad(90 - theta); const uxS = u.si * Math.cos(thSwap); const uyS = u.si * Math.sin(thSwap);
    const TS = (uyS + Math.sqrt(uyS * uyS + 2 * g * h0)) / g;
    const swap = { kind: 'formula' as const, issue: 'The value matches using sin θ and cos θ the wrong way round.', why: 'The horizontal component is u·cos θ and the vertical component is u·sin θ when θ is measured from the horizontal.', hint: 'Draw the velocity triangle: which side is opposite the angle?' };
    for (const s of sq) {
      let e: Expected | null = null; let wrong: WrongPath[] = [];
      if (sameDim(s.u.dim, DIM.time)) {
        e = { name: 'time of flight', display: 't', si: T, dim: DIM.time, unit: 's', sig };
        wrong = [{ value: tTop, kind: 'missing-step', issue: 'This is the time to reach the highest point, not the whole flight.', why: 'The object must also fall from the highest point to the ground.', hint: 'Does the object stop at the top? Find when the height returns to the landing level.' }, { value: TS, ...swap }];
      } else if (sameDim(s.u.dim, DIM.length)) {
        const wantsH = w.includes('maxHeight') && !w.includes('range');
        e = wantsH ? { name: 'maximum height', display: 'H', si: H, dim: DIM.length, unit: 'm', sig } : { name: 'horizontal distance (range)', display: 'R', si: R, dim: DIM.length, unit: 'm', sig };
        wrong = wantsH
          ? [{ value: H - h0, kind: 'missing-step', issue: 'This is the rise above the launch point, not the height above the ground.', why: 'The launch point is already above the ground, so its height must be added.', hint: 'Where is the height measured from?' }, { value: h0 + (uyS > 0 ? (uyS * uyS) / (2 * g) : 0), ...swap }]
          : [{ value: (u.si * u.si * Math.sin(2 * th)) / g, kind: 'formula', issue: 'The level-ground range formula R = u² sin 2θ / g was used, but the launch point is above the landing level.', why: 'That formula assumes the object lands at the same height it was launched from.', hint: 'Find the full time of flight from the vertical motion, then use R = uₓt.' }, { value: uxS * TS, ...swap }];
      } else if (sameDim(s.u.dim, DIM.velocity)) {
        e = { name: 'impact speed', display: 'v', si: vImp, dim: DIM.velocity, unit: 'm/s', sig };
        wrong = [{ value: Math.abs(vyImp), kind: 'missing-step', issue: 'This is only the vertical component of the impact velocity.', why: 'The object still moves horizontally at uₓ when it lands; the speed combines both components.', hint: 'Combine the horizontal and vertical components with Pythagoras.' }];
      }
      if (e === null) continue;
      checked.push(s.raw);
      const f = checkValue(s, e, wrong);
      if (f !== null) findings.push(f);
    }
    r.status = 'checked';
    r.work = { status: workStatus(sq, checked, findings), findings, checkedSteps: sq.map((s) => ({ line: s.raw, ok: !findings.some((f) => f.stepText.endsWith(s.raw)) })) };
    if (findings.length > 0) r.hints = [...findings.map((f) => f.hint), ...r.hints];
    if (sq.length === 0) r.notices = [...r.notices, 'Your answer could not be read as a value with a unit, so it was not checked.'];
  }
  return Object.freeze(r);
}

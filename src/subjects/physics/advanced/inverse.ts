// Agent 3 (Batch 3): inverse projectile problems (no air resistance, uniform g).
//   • launch speed from the launch angle and the horizontal distance (range);
//   • every launch angle from the launch speed and the range (0, 1 or 2 angles).
// Launch and landing heights may differ: a launch height h₀ above the landing level is used
// when it is stated; with no height stated, level ground is assumed and said so.
// Derivation used (worked by hand, see docs): landing when y = 0 at x = R gives
//   h₀ + R·tan θ − g·R² / (2u²·cos²θ) = 0
// so  u² = g·R² / (2·cos²θ·(h₀ + R·tan θ))                     (speed from angle)
// and k·T² − R·T + (k − h₀) = 0 with T = tan θ, k = g·R²/(2u²)  (angles from speed).
// Each answer is verified by simulating the forward problem and comparing the range.
import type { Budget } from '../../math/shared/limits.ts';
import type { ErrorFinding, ScientificResult, Step } from '../../math/shared/result.ts';
import { baseResult, unsupportedResult } from '../../math/shared/result.ts';
import { findQuantities } from '../quantities.ts';
import type { Quantity } from '../quantities.ts';
import { DIM, sameDim } from '../units.ts';
import { G_STD, toRad, toDeg, sigOf, show, findAngles, stripAngles, splitAnswer, answerQuantities, answerAngles, checkValue, workStatus } from './common.ts';

const HEIGHT_WORDS = /cliff|tall|high|height|above the (ground|floor|water|sea|landing)|building|tower|table|platform|bench|roof|bridge|window|balcony|from the top/;
const ASKS_SPEED = /(launch|initial|projection|starting) (speed|velocity)|what (speed|velocity)|how fast|speed (was it|did it|must it|is it) (launched|thrown|kicked|fired|projected)|with what (speed|velocity)/;
const ASKS_ANGLE = /(at )?what angles?|launch angles?|angles? of (launch|projection|elevation)|angles? (was it|must it|should it|did it|can it|could it) (be )?(launched|thrown|kicked|fired|projected|aimed)|which angles?/;

/** Range reached when launched at speed u, angle θ (rad), from height h0 above the landing level. */
export function forwardRange(u: number, th: number, h0: number, g: number): number {
  const ux = u * Math.cos(th); const uy = u * Math.sin(th);
  const disc = uy * uy + 2 * g * h0;
  if (disc < 0) return Number.NaN;
  return ux * ((uy + Math.sqrt(disc)) / g);
}

export function analyzeInverseProjectile(text: string, budget: Budget): ScientificResult | null {
  const { question, answer } = splitAnswer(text);
  const ql = question.toLowerCase();
  const wantSpeed = ASKS_SPEED.test(ql); const wantAngle = ASKS_ANGLE.test(ql);
  if (!wantSpeed && !wantAngle) return null;
  if (!/\b(projectile|launched|thrown|kicked|fired|projected|lobbed|hit|struck)\b/.test(ql)) return null;
  if (/\b(incline|ramp|slope)\b/.test(ql)) return null;
  const amb = (why: string) => unsupportedResult('physics', 'ambiguous', why, 'projectile-inverse');
  if (wantSpeed && wantAngle) return amb('Ask for either the launch speed (given the angle) or the launch angle (given the speed), not both: one of them must be given.');
  const angles = findAngles(question);
  let qs: Quantity[];
  try { qs = findQuantities(stripAngles(question)); } catch { return null; }
  budget.spend(qs.length + 1);
  const vels = qs.filter((q) => sameDim(q.u.dim, DIM.velocity));
  const lengths = qs.filter((q) => sameDim(q.u.dim, DIM.length));
  // Classify each length by the words right next to it, never by distant context.
  const before = (q: Quantity) => question.slice(Math.max(0, q.index - 24), q.index).toLowerCase();
  const after = (q: Quantity) => question.slice(q.index + q.raw.length, q.index + q.raw.length + 28).toLowerCase();
  const isRange = (q: Quantity) => /^\s*(away|from (the|its) (base|foot|edge|launch)|horizontally|downrange|along the ground)|^\s*(range|horizontal distance)/.test(after(q)) || /(lands?|landing|travels?|range( of| is)?|horizontal distance( of| is)?|distance of|target)\s*(at\s*)?$/.test(before(q));
  const isHeight = (q: Quantity) => !isRange(q) && (/^\s*(high|tall|above|up)\b/.test(after(q)) || HEIGHT_WORDS.test(before(q)));
  const heights = lengths.filter(isHeight);
  const ranges = lengths.filter((q) => !heights.includes(q));
  if (ranges.some((q) => !isRange(q))) return amb(`It is unclear whether ${ranges.find((q) => !isRange(q))!.raw} is a height or a horizontal distance. Say "lands … away" for the range and "from a … high cliff" for the height.`);
  const accel = qs.filter((q) => sameDim(q.u.dim, DIM.acceleration));
  const masses = qs.filter((q) => sameDim(q.u.dim, DIM.mass));
  const extra = qs.filter((q) => ![...vels, ...lengths, ...accel, ...masses].includes(q));
  if (ranges.length === 0) return amb('No horizontal distance (range) was found. An inverse projectile question needs the range, for example "lands 40 m away".');
  if (ranges.length > 1) return amb('More than one horizontal distance was found. Give the single horizontal distance from the launch point to the landing point.');
  if (heights.length > 1) return amb('More than one height was found. Give the single height of the launch point above the landing level.');
  if (accel.length > 1) return amb('More than one acceleration was found; give one value of g.');
  if (extra.length > 0) return amb(`It is unclear what ${extra[0]!.raw} describes. Label each value (launch angle or speed, range, height).`);
  if (/(lands?|target|hits?|reach(es)?) (on|at) (a|the) (higher|raised|elevated)|higher than the launch|above the launch/.test(ql)) return unsupportedResult('physics', 'unsupported', 'A landing point higher than the launch point is not supported yet. Supported: landing at the same level as, or below, the launch point.', 'projectile-inverse');
  const R = ranges[0]!; const g = accel[0]?.si ?? G_STD; const h0 = heights[0]?.si ?? 0;
  if (!(R.si > 0)) return amb('The horizontal distance must be positive.');
  if (!(g > 0)) return amb('g must be positive (its direction is taken as downward).');
  if (h0 < 0) return amb('The launch height must not be negative.');
  const notices: string[] = [];
  if (heights.length === 0) notices.push('No launch height was given, so launch and landing are assumed to be at the same level (level ground).');
  if (masses.length > 0) notices.push(`The mass (${masses[0]!.raw}) is not needed: without air resistance, projectile motion does not depend on mass.`);
  notices.push('Assumption: air resistance is neglected.', `Assumption: g = ${g} m/s² downward${accel.length === 0 ? ' (near Earth’s surface)' : ' (as given)'}.`);
  const known = [`R = ${R.raw}`, `h₀ = ${heights[0]?.raw ?? '0 m (level ground)'}`, `g = ${accel[0]?.raw ?? `${G_STD} m/s²`}`];
  const r = baseResult('physics', 'projectile-inverse');
  const steps: Step[] = [];
  const findings: ErrorFinding[] = []; const checked: string[] = [];
  const sq = answerQuantities(answer);

  if (wantSpeed) {
    if (vels.length > 0) return amb('A speed was given, but the question asks for the launch speed. Remove the extra speed or ask for a different quantity.');
    if (angles.length !== 1) return amb(angles.length === 0 ? 'The launch angle is needed to find the launch speed from the range; none was found, and none is assumed.' : 'More than one angle was found. Give the single launch angle above the horizontal.');
    const theta = angles[0]!.deg;
    if (!(theta > 0 && theta < 90)) return amb('The launch angle must be between 0° and 90° above the horizontal for this calculation.');
    const th = toRad(theta); const c = Math.cos(th);
    const denom = 2 * c * c * (h0 + R.si * Math.tan(th));
    if (!(denom > 0)) return amb('No launch speed reaches this distance at this angle.');
    const u = Math.sqrt((g * R.si * R.si) / denom);
    const sig = sigOf(R.sigFigs, angles[0]!.sigFigs, heights[0]?.sigFigs ?? 99, accel[0]?.sigFigs ?? 99);
    steps.push({ text: 'Write down the known quantities (upward and forward positive).', math: [`θ = ${theta}°`, ...known].join('; ') });
    steps.push({ text: 'Horizontal: x = u·cos θ·t, so the flight time is t = R/(u·cos θ).' });
    steps.push({ text: 'Vertical: it lands when y = h₀ + u·sin θ·t − ½·g·t² = 0. Substitute t and rearrange for u².', math: 'u² = g·R² / (2·cos²θ·(h₀ + R·tan θ))' });
    steps.push({ text: 'Substitute the values.', math: `u = √(${g}·${R.si}² / (2·cos²(${theta}°)·(${h0} + ${R.si}·tan ${theta}°))) = ${show(u, sig + 2, 'm/s')}`, checked: true });
    if (h0 === 0) r.alternatives = [{ title: 'Level-ground range formula', summary: 'With equal launch and landing heights, R = u²·sin 2θ / g, so u = √(R·g / sin 2θ).', steps: [{ text: `u = √(${R.si}·${g} / sin ${2 * theta}°) = ${show(Math.sqrt((R.si * g) / Math.sin(2 * th)), sig + 2, 'm/s')}` }] }];
    r.answer = { text: `launch speed u = ${show(u, sig, 'm/s')}`, approximate: `unrounded: u = ${Number(u.toPrecision(8))} m/s` };
    const back = forwardRange(u, th, h0, g); const ok = Math.abs(back - R.si) <= 1e-9 * R.si;
    r.verification = { method: 'Forward simulation', passed: ok, detail: `launching at u = ${Number(u.toPrecision(6))} m/s and ${theta}° gives a range of ${Number(back.toPrecision(6))} m (given ${R.raw}) ${ok ? '✓' : '✗'}` };
    r.interpretation = `Find the launch speed: angle ${theta}°, range ${R.raw}, launch height ${heights[0]?.raw ?? '0 m'}`;
    for (const s of sq) {
      if (!sameDim(s.u.dim, DIM.velocity)) continue;
      checked.push(s.raw);
      const swapU = Math.sqrt((g * R.si * R.si) / (2 * Math.sin(th) ** 2 * (h0 + R.si / Math.tan(th))));
      const f = checkValue(s, { name: 'launch speed', display: 'u', si: u, dim: DIM.velocity, unit: 'm/s', sig }, [
        ...(h0 > 0 ? [{ value: Math.sqrt((R.si * g) / Math.sin(2 * th)), kind: 'formula' as const, issue: 'The level-ground formula R = u² sin 2θ / g was used, but the launch point is above the landing level.', why: 'That formula only holds when launch and landing heights are equal.', hint: 'Use the vertical equation with y = 0 at landing, including the launch height.' }] : []),
        { value: swapU, kind: 'formula' as const, issue: 'The value matches using sin θ and cos θ the wrong way round.', why: 'With θ from the horizontal, the horizontal component is u·cos θ.', hint: 'Draw the velocity triangle: which side is adjacent to the angle?' },
      ]);
      if (f !== null) findings.push(f);
    }
  } else {
    if (vels.length !== 1) return amb(vels.length === 0 ? 'The launch speed is needed to find the launch angle from the range; none was found, and none is assumed.' : 'More than one speed was found. Give only the launch speed.');
    if (angles.length > 0) return amb('An angle was given, but the question asks for the launch angle. Remove the extra angle or ask for a different quantity.');
    const u = vels[0]!.si;
    if (!(u > 0)) return amb('The launch speed must be positive.');
    const sig = sigOf(R.sigFigs, vels[0]!.sigFigs, heights[0]?.sigFigs ?? 99, accel[0]?.sigFigs ?? 99);
    const k = (g * R.si * R.si) / (2 * u * u);
    const disc = R.si * R.si - 4 * k * (k - h0);
    steps.push({ text: 'Write down the known quantities (upward and forward positive).', math: [`u = ${vels[0]!.raw}`, ...known].join('; ') });
    steps.push({ text: 'Landing at x = R, y = 0 gives h₀ + R·tan θ − g·R²/(2u²·cos²θ) = 0. Use 1/cos²θ = 1 + tan²θ to get a quadratic in T = tan θ.', math: 'k·T² − R·T + (k − h₀) = 0, where k = g·R²/(2u²)' });
    steps.push({ text: 'Substitute.', math: `k = ${Number(k.toPrecision(6))} m; discriminant R² − 4k(k − h₀) = ${Number(disc.toPrecision(6))} m²` });
    if (disc < -1e-12 * R.si * R.si) {
      const maxR = h0 === 0 ? (u * u) / g : Number.NaN;
      r.status = 'solved';
      r.answer = { text: `No launch angle works: at ${vels[0]!.raw} the projectile cannot reach ${R.raw}${h0 === 0 ? ` (the maximum range on level ground is u²/g = ${show(maxR, sig, 'm')}, at 45°)` : ''}.` };
      steps.push({ text: 'The discriminant is negative, so there is no real value of tan θ: the distance is out of reach at this speed.' });
      const best = h0 === 0 ? forwardRange(u, Math.PI / 4, 0, g) : Number.NaN;
      const ok = h0 !== 0 || Math.abs(best - maxR) <= 1e-9 * maxR;
      r.verification = { method: 'Forward simulation (maximum range)', passed: ok && (h0 !== 0 || maxR < R.si), detail: h0 === 0 ? `the largest range at this speed is ${Number(best.toPrecision(6))} m, less than ${R.raw} ✓` : 'negative discriminant: no real launch angle' };
    } else {
      const sq0 = Math.sqrt(Math.max(0, disc));
      const ts = [...new Set([(R.si - sq0) / (2 * k), (R.si + sq0) / (2 * k)].map((t) => Number(toDeg(Math.atan(t)).toFixed(9))))].filter((d) => d > -90 && d < 90).sort((a, b) => a - b);
      steps.push({ text: `Solve the quadratic and take θ = arctan T for each root.`, math: ts.map((d, i) => `θ${ts.length > 1 ? (i === 0 ? '₁' : '₂') : ''} = ${show(d, sig + 1, '°')}`).join(';  '), checked: true });
      if (ts.length === 2) steps.push({ text: h0 === 0 ? 'On level ground the two angles add up to 90° (complementary angles give the same range): a low, fast-arriving path and a high lob.' : 'Two angles reach the target: a low path and a high lob.' });
      const dir = (d: number) => (d < 0 ? `${show(-d, sig, '°')} below the horizontal` : `${show(d, sig, '°')} above the horizontal`);
      r.answer = { text: ts.length === 2 ? `two launch angles: θ = ${dir(ts[0]!)} or θ = ${dir(ts[1]!)}` : `launch angle θ = ${dir(ts[0]!)}`, approximate: `unrounded: ${ts.map((d) => `${Number(d.toPrecision(8))}°`).join(', ')}` };
      const backs = ts.map((d) => forwardRange(u, toRad(d), h0, g));
      const ok = backs.every((b) => Math.abs(b - R.si) <= 1e-6 * R.si);
      r.verification = { method: 'Forward simulation', passed: ok, detail: `launching at ${vels[0]!.raw} at ${ts.map((d) => `${Number(d.toPrecision(5))}°`).join(' and ')} gives ranges of ${backs.map((b) => `${Number(b.toPrecision(6))} m`).join(' and ')} (given ${R.raw}) ${ok ? '✓' : '✗'}` };
      if (answer !== null) {
        const sa = answerAngles(answer);
        if (sa.length > 0) checked.push(...sa.map((a) => `${a.deg}°`));
        for (const a of sa) {
          if (!ts.some((d) => Math.abs(d - a.deg) <= Math.max(0.5, 0.01 * d))) findings.push({ kind: 'final-answer', step: 0, stepText: `θ = ${a.deg}°`, confidence: 'certain', issue: `θ = ${a.deg}° does not give a range of ${R.raw}.`, why: `Launching at ${a.deg}° gives a range of ${show(forwardRange(u, toRad(a.deg), h0, g), sig, 'm')}.`, correction: r.answer.text, hint: 'Set up the vertical equation with y = 0 at landing and solve for tan θ.' });
        }
        if (sa.length > 0 && findings.length === 0 && ts.length === 2 && new Set(sa.map((a) => ts.findIndex((d) => Math.abs(d - a.deg) <= Math.max(0.5, 0.01 * d)))).size < 2) {
          findings.push({ kind: 'missing-step', step: 0, stepText: sa.map((a) => `θ = ${a.deg}°`).join(', '), confidence: 'certain', issue: 'The answer is incomplete: two launch angles reach this distance, but only one is given.', why: 'The quadratic in tan θ has two positive roots here.', correction: r.answer.text, hint: 'A quadratic can have two roots. Is there a second angle?' });
        }
        for (const s of sq) if (sameDim(s.u.dim, DIM.none)) checked.push(s.raw);
      }
      r.interpretation = `Find the launch angle(s): speed ${vels[0]!.raw}, range ${R.raw}, launch height ${heights[0]?.raw ?? '0 m'}`;
    }
  }
  r.steps = steps;
  r.notices = notices;
  r.concepts = [{ name: 'Inverse projectile problem', text: 'Use the same two equations (horizontal: constant velocity; vertical: constant acceleration g) and solve for the unknown launch quantity instead of the motion.' }];
  r.hints = ['Write x = u·cos θ·t and y = h₀ + u·sin θ·t − ½gt²; the projectile lands where y = 0.', 'Eliminate t using the horizontal equation, then solve for the unknown.', wantAngle ? 'You get a quadratic in tan θ: how many roots can it have?' : 'Rearrange for u² before taking the square root.'];
  r.examTips = ['R = u² sin 2θ / g only applies when the launch and landing heights are equal.', 'When finding an angle, check for a second solution.'];
  if (answer !== null) {
    const given = wantSpeed ? sq : [...answerAngles(answer).map((a) => ({ raw: `${a.deg}°` }) as unknown as Quantity)];
    r.status = 'checked';
    r.work = { status: given.length === 0 ? 'unverifiable' : workStatus(given, checked, findings), findings, checkedSteps: given.map((s) => ({ line: s.raw, ok: !findings.some((f) => f.stepText.includes(s.raw)) })) };
    if (findings.length > 0) r.hints = [...findings.map((f) => f.hint), ...r.hints];
  }
  return Object.freeze(r);
}

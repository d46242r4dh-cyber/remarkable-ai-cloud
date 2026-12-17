// Agent 3 (Batch 4): simple harmonic oscillators.
//   Simple pendulum (small angles): T = 2π√(L/g); rearranged L = g·T²/(4π²).
//   Mass on a spring: T = 2π√(m/k); rearranged m = k·T²/(4π²), k = 4π²m/T².
//   f = 1/T and ω = 2π/T.
// A pendulum released from more than 15° is refused: the small-angle formula is then not an
// adequate model, and the exact period has no elementary form. The period of a pendulum does not
// depend on its mass or amplitude (said when a mass is given). Verification: the result is put
// back through the opposite rearrangement and must reproduce the given value, and ω² equals
// g/L (or k/m) independently.
import type { Budget } from '../../math/shared/limits.ts';
import type { ErrorFinding, ScientificResult, Step } from '../../math/shared/result.ts';
import { baseResult, unsupportedResult } from '../../math/shared/result.ts';
import { findQuantities } from '../quantities.ts';
import type { Quantity } from '../quantities.ts';
import { DIM, sameDim } from '../units.ts';
import { G_STD, sigOf, show, findAngles, stripAngles, splitAnswer, answerQuantities, checkValue, workStatus, givenG } from './common.ts';

const SMALL_ANGLE_LIMIT = 15;

export function analyzeOscillation(text: string, budget: Budget): ScientificResult | null {
  const { question, answer } = splitAnswer(text);
  const ql = question.toLowerCase();
  const pendulum = /\bpendulum\b/.test(ql);
  const spring = /\bspring\b/.test(ql) && /oscillat|period|frequency|bounc|vibrat|simple harmonic|\bshm\b|angular frequency/.test(ql);
  if (!pendulum && !spring) return null;
  const task = 'oscillation';
  const amb = (why: string) => unsupportedResult('physics', 'ambiguous', why, task);
  const uns = (why: string) => unsupportedResult('physics', 'unsupported', why, task);
  if (pendulum && spring) return uns('A pendulum combined with a spring is not supported.');
  if (/\b(physical|compound|conical|torsion(al)?) pendulum|damp(ed|ing)|forced|resonan|springs? in (series|parallel)|two springs/.test(ql)) return uns('Damped, forced, compound and conical oscillators, and combinations of springs, are not supported. Supported: a simple pendulum (small angles) and one mass on one spring.');
  const angles = findAngles(question);
  let qs: Quantity[];
  try { qs = findQuantities(stripAngles(question)); } catch { return null; }
  budget.spend(qs.length + 1);
  const accel = qs.filter((q) => sameDim(q.u.dim, DIM.acceleration)); const gq = givenG(question, accel);
  if (accel.length > (gq === null ? 0 : 1)) return amb('An acceleration was given that is not g. Give the length (or the mass and spring constant).');
  const L = qs.filter((q) => sameDim(q.u.dim, DIM.length)); const Ts = qs.filter((q) => sameDim(q.u.dim, DIM.time)); const fs = qs.filter((q) => sameDim(q.u.dim, DIM.frequency));
  const ms = qs.filter((q) => sameDim(q.u.dim, DIM.mass)); const ks = qs.filter((q) => sameDim(q.u.dim, DIM.springConstant));
  const known = new Set([...L, ...Ts, ...fs, ...ms, ...ks, ...(gq === null ? [] : [gq])]);
  const stray = qs.filter((q) => !known.has(q));
  if (stray.length > 0) return amb(`It is unclear what ${stray[0]!.raw} describes for this oscillator.`);
  if (L.length > 1 || Ts.length > 1 || fs.length > 1 || ms.length > 1 || ks.length > 1) return amb('A quantity was given more than once (for example two lengths). Give each value once.');
  if (Ts.length + fs.length > 1) return amb('Both the period and the frequency were given; one fixes the other, so the data may be inconsistent. Give only one.');
  if ([...known].some((q) => !(q.si > 0))) return amb('Every given value must be positive.');
  if (/\b(moon|mars|jupiter|another planet)\b/.test(ql) && gq === null && pendulum) return amb('The pendulum is not on Earth, so give the value of g; none is assumed.');
  const g = gq?.si ?? G_STD;
  const notices: string[] = [];
  const period = Ts[0]?.si ?? (fs[0] !== undefined ? 1 / fs[0].si : null);
  const periodRaw = Ts[0]?.raw ?? fs[0]?.raw ?? '';
  const sg = sigOf(...[...known].map((q) => q.sigFigs));
  const r = baseResult('physics', task);
  const steps: Step[] = [];
  const wantsF = /(?<!angular )frequency/.test(ql) && fs.length === 0;
  const wantsW = /angular (frequency|velocity)/.test(ql);
  let T: number; let ok: boolean; let detail: string; let main: string; let formulaName: string;
  let expected: { name: string; display: string; si: number; dim: typeof DIM.time; unit: string } ;
  const wrong: { value: number; kind: 'formula' | 'missing-step' | 'misconception'; issue: string; why: string; hint: string }[] = [];
  if (pendulum) {
    const big = angles.find((a) => Math.abs(a.deg) > SMALL_ANGLE_LIMIT);
    if (big !== undefined) return uns(`The pendulum swings through ${big.deg}°, more than about ${SMALL_ANGLE_LIMIT}°. The formula T = 2π√(L/g) holds only for small angles, and the exact period has no simple formula, so no value is given.`);
    if (ks.length > 0) return amb('A spring constant was given for a pendulum.');
    if (ms.length > 0) notices.push('The period of a simple pendulum does not depend on the mass of the bob, so the mass is not used.');
    notices.push(`Assumption: small-angle oscillations (amplitude below about ${SMALL_ANGLE_LIMIT}°), a light inextensible string and a point-mass bob; no air resistance.`);
    formulaName = 'T = 2π√(L/g)';
    if (L.length === 1 && period === null) {
      const Lv = L[0]!.si; T = 2 * Math.PI * Math.sqrt(Lv / g);
      steps.push({ text: 'Write down the known quantities.', math: `L = ${L[0]!.raw}; g = ${gq?.raw ?? `${G_STD} m/s²`}` });
      steps.push({ text: 'Period of a simple pendulum (small angles).', math: `T = 2π√(L/g) = 2π√(${Lv}/${g}) = ${show(T, sg + 2, 's')}`, checked: true });
      const back = (g * T * T) / (4 * Math.PI * Math.PI); const w2 = (2 * Math.PI / T) ** 2;
      ok = Math.abs(back - Lv) <= 1e-9 * Lv && Math.abs(w2 - g / Lv) <= 1e-9 * (g / Lv);
      detail = `L = g·T²/(4π²) = ${Number(back.toPrecision(8))} m (given ${Lv} m); ω² = ${Number(w2.toPrecision(8))} s⁻², g/L = ${Number((g / Lv).toPrecision(8))} s⁻² ${ok ? '✓' : '✗'}`;
      main = `T = ${show(T, sg, 's')}`;
      expected = { name: 'period', display: 'T', si: T, dim: DIM.time, unit: 's' };
      wrong.push({ value: 2 * Math.PI * Math.sqrt(g / Lv), kind: 'formula', issue: 'L and g were swapped inside the square root.', why: 'A longer pendulum has a longer period, so L is on top: T = 2π√(L/g).', hint: 'Should a longer pendulum swing faster or slower?' },
        { value: Math.sqrt(Lv / g), kind: 'missing-step', issue: 'The factor 2π was left out.', why: 'T = 2π√(L/g).', hint: 'Check the full formula for the period.' });
    } else if (L.length === 0 && period !== null) {
      const Lv = (g * period * period) / (4 * Math.PI * Math.PI); T = period;
      steps.push({ text: 'Write down the known quantities.', math: `${Ts.length > 0 ? `T = ${periodRaw}` : `f = ${periodRaw}, so T = 1/f = ${show(period, sg + 2, 's')}`}; g = ${gq?.raw ?? `${G_STD} m/s²`}` });
      steps.push({ text: 'Rearrange T = 2π√(L/g) for the length: square both sides, then multiply by g/(4π²).', math: `L = g·T²/(4π²) = ${show(Lv, sg + 2, 'm')}`, checked: true });
      const back = 2 * Math.PI * Math.sqrt(Lv / g);
      ok = Math.abs(back - period) <= 1e-9 * period;
      detail = `T = 2π√(L/g) with L = ${Number(Lv.toPrecision(8))} m gives ${Number(back.toPrecision(8))} s (given ${Number(period.toPrecision(8))} s) ${ok ? '✓' : '✗'}`;
      main = `length L = ${show(Lv, sg, 'm')}`;
      expected = { name: 'length', display: 'L', si: Lv, dim: DIM.length, unit: 'm' };
      wrong.push({ value: (g * period) / (2 * Math.PI), kind: 'formula', issue: 'The period was not squared.', why: 'Squaring T = 2π√(L/g) gives T² = 4π²L/g.', hint: 'Square both sides before isolating L.' });
    } else return amb(L.length === 0 ? 'Give the length of the pendulum (or its period, to find the length).' : 'The length and the period were both given; one fixes the other. Ask for one of them.');
  } else {
    notices.push('Assumption: a light spring obeying Hooke’s law, no friction or air resistance; the period is the same horizontally and vertically.');
    formulaName = 'T = 2π√(m/k)';
    const m = ms[0]?.si; const k = ks[0]?.si;
    if (m !== undefined && k !== undefined && period === null) {
      T = 2 * Math.PI * Math.sqrt(m / k);
      steps.push({ text: 'Write down the known quantities.', math: `m = ${ms[0]!.raw}; k = ${ks[0]!.raw}` });
      steps.push({ text: 'Period of a mass on a spring.', math: `T = 2π√(m/k) = 2π√(${m}/${k}) = ${show(T, sg + 2, 's')}`, checked: true });
      const back = (k * T * T) / (4 * Math.PI * Math.PI); const w2 = (2 * Math.PI / T) ** 2;
      ok = Math.abs(back - m) <= 1e-9 * m && Math.abs(w2 - k / m) <= 1e-9 * (k / m);
      detail = `m = k·T²/(4π²) = ${Number(back.toPrecision(8))} kg (given ${m} kg); ω² = ${Number(w2.toPrecision(8))} s⁻², k/m = ${Number((k / m).toPrecision(8))} s⁻² ${ok ? '✓' : '✗'}`;
      main = `T = ${show(T, sg, 's')}`;
      expected = { name: 'period', display: 'T', si: T, dim: DIM.time, unit: 's' };
      wrong.push({ value: 2 * Math.PI * Math.sqrt(k / m), kind: 'formula', issue: 'm and k were swapped inside the square root.', why: 'A heavier mass oscillates more slowly, so m is on top: T = 2π√(m/k).', hint: 'Should a heavier mass oscillate faster or slower?' });
    } else if (period !== null && (m === undefined) !== (k === undefined)) {
      T = period;
      const findK = k === undefined; const val = findK ? (4 * Math.PI * Math.PI * m!) / (period * period) : (k! * period * period) / (4 * Math.PI * Math.PI);
      steps.push({ text: 'Write down the known quantities.', math: `${Ts.length > 0 ? `T = ${periodRaw}` : `f = ${periodRaw}, so T = 1/f = ${show(period, sg + 2, 's')}`}; ${findK ? `m = ${ms[0]!.raw}` : `k = ${ks[0]!.raw}`}` });
      steps.push({ text: `Rearrange T = 2π√(m/k) for ${findK ? 'the spring constant' : 'the mass'} (square both sides first).`, math: findK ? `k = 4π²m/T² = ${show(val, sg + 2, 'N/m')}` : `m = k·T²/(4π²) = ${show(val, sg + 2, 'kg')}`, checked: true });
      const back = 2 * Math.PI * Math.sqrt((findK ? m! : val) / (findK ? val : k!));
      ok = Math.abs(back - period) <= 1e-9 * period;
      detail = `T = 2π√(m/k) with the result gives ${Number(back.toPrecision(8))} s (given ${Number(period.toPrecision(8))} s) ${ok ? '✓' : '✗'}`;
      main = findK ? `spring constant k = ${show(val, sg, 'N/m')}` : `mass m = ${show(val, sg, 'kg')}`;
      expected = findK ? { name: 'spring constant', display: 'k', si: val, dim: DIM.springConstant, unit: 'N/m' } : { name: 'mass', display: 'm', si: val, dim: DIM.mass, unit: 'kg' };
    } else return amb('Give the mass and the spring constant (or the period with one of them).');
  }
  const parts = [main];
  if (wantsF && expected.dim === DIM.time) parts.push(`f = 1/T = ${show(1 / T, sg, 'Hz')}`);
  if (wantsW) parts.push(`ω = 2π/T = ${show(2 * Math.PI / T, sg, 'rad/s')}`);
  if (wantsF || wantsW) steps.push({ text: 'Frequency and angular frequency from the period.', math: `f = 1/T = ${show(1 / T, sg + 2, 'Hz')};  ω = 2π/T = ${show(2 * Math.PI / T, sg + 2, 'rad/s')}`, checked: true });
  r.answer = { text: parts.join('; '), approximate: `unrounded: T = ${Number(T.toPrecision(8))} s, ${expected.display} = ${Number(expected.si.toPrecision(8))} ${expected.unit}` };
  r.verification = { method: `Result substituted back into ${formulaName} (opposite rearrangement), and ω² checked against ${pendulum ? 'g/L' : 'k/m'}`, passed: ok, detail };
  r.steps = steps;
  r.interpretation = pendulum ? `Simple pendulum${L[0] !== undefined ? ` of length ${L[0].raw}` : ''}${periodRaw !== '' ? ` (${Ts.length > 0 ? 'period' : 'frequency'} ${periodRaw})` : ''}` : `Mass on a spring${ms[0] !== undefined ? `: ${ms[0].raw}` : ''}${ks[0] !== undefined ? `, k = ${ks[0].raw}` : ''}`;
  r.notices = [...notices, ...(pendulum ? [`Assumption: g = ${gq?.raw ?? `${G_STD} m/s²`}.`] : []), `Significant figures: rounded to ${sg}.`];
  r.concepts = [{ name: 'Simple harmonic motion', text: pendulum ? 'For small swings a pendulum’s period depends only on its length and g — not on the mass or the amplitude.' : 'A mass on a spring oscillates with a period that depends only on the mass and the spring constant — not on the amplitude.' }];
  r.hints = [pendulum ? 'Which quantities does the period of a pendulum depend on?' : 'Which quantities does the period of a mass on a spring depend on?', `Use ${formulaName}; square both sides to rearrange it.`];
  r.examTips = ['Use the period T (seconds per cycle), not the frequency, in T = 2π√(…).', pendulum ? 'The length is measured to the centre of the bob.' : 'A stiffer spring (larger k) gives a shorter period.'];
  if (answer !== null) {
    const sq = answerQuantities(answer); const checked: string[] = []; const findings: ErrorFinding[] = [];
    for (const q of sq) {
      let f: ErrorFinding | null;
      if (sameDim(q.u.dim, expected.dim)) f = checkValue(q, { ...expected, sig: sg }, wrong);
      else if (sameDim(q.u.dim, DIM.frequency) && expected.dim === DIM.time) f = checkValue(q, { name: 'frequency', display: 'f', si: 1 / T, dim: DIM.frequency, unit: 'Hz', sig: sg }, []);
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

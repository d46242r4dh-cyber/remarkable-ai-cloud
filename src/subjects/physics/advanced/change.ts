// Agent 3: change-in quantities (R9-P01). "Change in momentum / velocity / speed / kinetic
// energy", "gain / loss of kinetic energy" and impulse from two velocities are computed as
// final − initial, with initial and final values, signs and directions kept explicit.
// A change-in question is never answered with the final value: when the initial or final
// state, the mass or the quantity is missing, the question is refused with the reason.
// Pure text processing with fixed patterns; nothing is evaluated.
import type { Budget } from '../../math/shared/limits.ts';
import type { ErrorFinding, ScientificResult, Step } from '../../math/shared/result.ts';
import { baseResult, unsupportedResult } from '../../math/shared/result.ts';
import { findQuantities, roundSig } from '../quantities.ts';
import type { Quantity } from '../quantities.ts';
import { DIM, sameDim } from '../units.ts';
import { sigOf, show, clean, splitAnswer, answerQuantities, checkValue, normalizeUnits, workStatus } from './common.ts';
import type { Expected, WrongPath } from './common.ts';

type Target = 'momentum' | 'velocity' | 'speed' | 'kinetic' | 'impulse';

const CHANGE = /\b(?:change|changes|changed|difference)\s+(?:in|of)\s+(?:the\s+|its\s+|their\s+|his\s+|her\s+)?(?:[a-z]+(?:'s|’s)\s+)?([a-z ]{2,40}?)(?=[?.,;:]|\s+(?:when|as|if|during|of|for|after|before|between|from|in)\b|$)/;
const GAINLOSS = /\b(gain|gained|loss|lost|increase|decrease|drop)\b(?:\s+(?:in|of))?\s+(?:the\s+|its\s+)?(kinetic energy|momentum|speed|velocity)\b/;
// R9-P01h adjacent: "How much kinetic energy does the cart gain?", "How much momentum has it lost?"
const HOWMUCH = /how much (kinetic energy|momentum) (?:is|was|does|did|has|had|will|would)\s+(?:(?:the|its|their)\s+)?(?:[a-z]+\s+)?(?:it\s+)?(lost|gained|lose|gain)\b/;
const DELTA = /Δ\s*(p|v|E_?k|KE)\b/;
// Batch 4 (new A3 finding): "Find the kinetic energy lost", "the momentum gained".
const POSTPOSITIVE = /\b(kinetic energy|momentum|speed|velocity)\s+(lost|gained|dissipated)\b/;
// R9-P01d: "How much did the momentum change?", "By how much does its speed increase?"
const HOWMUCH_CHANGE = /how much (?:did|does|has|will|do|is|was)\s+(?:the\s+|its\s+|their\s+|his\s+|her\s+)?(?:\w+(?:'s)?\s+)?(momentum|velocity|speed|kinetic energy)\s+(changed?|increased?|decreased?|go(?:ne)? up|go(?:ne)? down|drop(?:ped)?|rise|risen)\b/;
// R9-P01h: "Calculate the momentum change.", "the kinetic energy gain", "the momentum difference" (asked part only).
const COMPOUND = /\b(?:the|its|their|his|her)\s+(?:[a-z]+(?:'s|’s)\s+)?(linear momentum|momentum|velocity|speed|kinetic energy)\s+(change|gain|increase|decrease|loss|drop|difference)\b/;
/** The sentences that ask something (a question mark or an instruction), where an asked quantity is named. */
const askedPart = (ql: string) => ql.split(/(?<=[.?!])\s+|\n/).filter((x) => x.includes('?') || /^\s*(?:find|calculate|determine|work out|state|show|what|how|by how)\b/.test(x)).join(' ');

function target(phrase: string): Target | 'other' {
  const p = phrase.trim();
  if (/^(linear\s+)?momentum$/.test(p)) return 'momentum';
  if (/^velocity$/.test(p)) return 'velocity';
  if (/^speed$/.test(p)) return 'speed';
  if (/^(the\s+)?kinetic energy$|^ke$|^e_?k$/.test(p)) return 'kinetic';
  return 'other';
}

interface Ask { readonly target: Target | 'other'; readonly phrase: string; readonly sense: 'change' | 'gain' | 'loss' }

/** What change the question asks for, or null when it is not a change-in question. */
export function askedChange(q: string): Ask | null {
  const ql = q.toLowerCase();
  let m = GAINLOSS.exec(ql);
  if (m !== null) return { target: target(m[2]!), phrase: m[2]!, sense: /gain|increase/.test(m[1]!) ? 'gain' : 'loss' };
  m = HOWMUCH.exec(ql);
  if (m !== null) return { target: target(m[1]!), phrase: m[1]!, sense: /gain/.test(m[2]!) ? 'gain' : 'loss' };
  m = POSTPOSITIVE.exec(ql);
  if (m !== null) return { target: target(m[1]!), phrase: m[1]!, sense: /gain/.test(m[2]!) ? 'gain' : 'loss' };
  m = HOWMUCH_CHANGE.exec(ql);
  if (m !== null) return { target: target(m[1]!), phrase: m[1]!, sense: /increase|up|ris/.test(m[2]!) ? 'gain' : /decrease|down|drop/.test(m[2]!) ? 'loss' : 'change' };
  m = COMPOUND.exec(askedPart(ql));
  if (m !== null) return { target: target(m[1]!), phrase: m[1]!, sense: /gain|increase/.test(m[2]!) ? 'gain' : /loss|decrease|drop/.test(m[2]!) ? 'loss' : 'change' };
  m = CHANGE.exec(ql);
  if (m !== null) return { target: target(m[1]!), phrase: m[1]!.trim(), sense: 'change' };
  m = DELTA.exec(q);
  if (m !== null) return { target: m[1] === 'p' ? 'momentum' : m[1] === 'v' ? 'velocity' : 'kinetic', phrase: `Δ${m[1]}`, sense: 'change' };
  if (/\bimpulse\b/.test(ql) && !/\b(force|newton|N)\b.*\b(for|during)\b/.test(q) && !/\b\d+(?:\.\d+)?\s*N\b/.test(q)) return { target: 'impulse', phrase: 'impulse', sense: 'change' };
  return null;
}

const REVERSE = /\b(rebound\w*|bounc\w*\s+(?:back|off)|reverses?\w*|opposite direction|back along|comes? back|returns?\w*|recoil\w*)\b/;
const STOPS = /\b(stops?|stopped|stopping|comes? to (?:a )?(?:rest|stop|halt)|brought to rest|at rest afterwards|to rest|halts?)\b/;
const FROM_REST = /\bfrom rest\b|\bstarts? (?:at|from) rest\b|\binitially at rest\b|\bstationary\b(?=[^.]*\b(?:then|until|to)\b)/;

/** A plain number for substitution lines (no artificial trailing zeros). */
const num = (x: number) => String(Number(x.toPrecision(6)));

interface Vel { readonly si: number; readonly q: Quantity | null; readonly label: string; readonly exact: boolean }

export function analyzeChange(text: string, budget: Budget): ScientificResult | null {
  const { question, answer } = splitAnswer(text);
  const ask = askedChange(question);
  if (ask === null) return null;
  const ql = question.toLowerCase();
  const refuse = (why: string) => unsupportedResult('physics', 'ambiguous', why, 'change');
  if (ask.target === 'other') {
    return unsupportedResult('physics', 'unsupported', `Change in "${ask.phrase}" is not supported in this version (supported: change in momentum, velocity, speed or kinetic energy, and impulse). The final value is not given as if it were the change.`, 'change');
  }
  let qs: Quantity[];
  try { qs = findQuantities(question); } catch { return null; }
  budget.spend(qs.length + 1);
  const masses = qs.filter((q) => sameDim(q.u.dim, DIM.mass));
  const speeds = qs.filter((q) => sameDim(q.u.dim, DIM.velocity));
  const forces = qs.filter((q) => sameDim(q.u.dim, DIM.force));
  if (ask.target === 'impulse' && forces.length > 0) return null; // J = F·t belongs to the formula engine.
  const needMass = ask.target === 'momentum' || ask.target === 'kinetic' || ask.target === 'impulse';
  if (needMass && masses.length === 0) return refuse(`To find the ${ask.phrase === 'impulse' ? 'impulse' : `change in ${ask.phrase}`}, the mass is needed. None was found, and none is assumed.`);
  if (masses.length > 1) return refuse('Several masses were found. This calculation supports one object; say which mass belongs to it.');
  if (speeds.length > 2) return refuse('More than two velocities were found. Say which is the initial velocity and which is the final velocity.');
  // Initial and final states.
  const explicitU = speeds.find((q) => /\bu\s*=\s*$/.test(question.slice(Math.max(0, q.index - 6), q.index)));
  const explicitV = speeds.find((q) => /\bv\s*=\s*$/.test(question.slice(Math.max(0, q.index - 6), q.index)));
  const fromRest = FROM_REST.test(ql);
  const stops = STOPS.test(ql);
  const reverse = REVERSE.test(ql);
  let u: Vel | null = null; let v: Vel | null = null;
  const vel = (q: Quantity, label: string): Vel => ({ si: q.si, q, label, exact: false });
  if (explicitU !== undefined && explicitV !== undefined) { u = vel(explicitU, 'u'); v = vel(explicitV, 'v'); }
  else if (speeds.length === 2) { const [a, b] = [...speeds].sort((x, y) => x.index - y.index) as [Quantity, Quantity]; u = vel(a, 'u'); v = vel(b, 'v'); }
  else if (speeds.length === 1 && fromRest && !stops) { u = { si: 0, q: null, label: 'u', exact: true }; v = vel(speeds[0]!, 'v'); }
  else if (speeds.length === 1 && stops && !fromRest) { u = vel(speeds[0]!, 'u'); v = { si: 0, q: null, label: 'v', exact: true }; }
  if (u === null || v === null) {
    return refuse(`A change needs both the initial and the final ${ask.target === 'kinetic' ? 'speed' : 'velocity'}. ${speeds.length === 0 ? 'No velocity was found' : 'Only one state was found'}; the other is not assumed.`);
  }
  const notices: string[] = [];
  const signedGiven = (explicitU !== undefined && explicitV !== undefined) || [u, v].some((x) => x.q !== null && x.q.value < 0);
  let vSigned = v.si;
  if (!signedGiven && u.si !== 0 && v.si !== 0) {
    if (reverse) { vSigned = -Math.abs(v.si); notices.push('Sign convention: the initial direction of motion is taken as positive, so the velocity after the reversal is negative.'); }
    else if (ask.target !== 'kinetic' && ask.target !== 'speed') notices.push('Assumption: both velocities are in the same direction (no reversal is described). If the object reverses, the change is different.');
  } else if (signedGiven) notices.push('The signs of the velocities are used as written (positive and negative show direction).');
  if (reverse && signedGiven) notices.push('Note: a reversal is described; the written signs are used as given.');
  if (!notices.some((n) => /positive/.test(n)) && (ask.target === 'momentum' || ask.target === 'velocity' || ask.target === 'impulse')) notices.unshift('Sign convention: the initial direction of motion is taken as positive.');
  const m = masses[0];
  const sig = sigOf(...[u, v].filter((x) => x.q !== null).map((x) => x.q!.sigFigs), ...(m !== undefined && needMass ? [m.sigFigs] : []));
  const r = baseResult('physics', 'change');
  const steps: Step[] = [];
  const shownV = (x: Vel, signed: number) => (x.q === null ? `${x.label} = 0 m/s (${x.label === 'u' ? 'starts from rest' : 'comes to rest'}: exact)` : `${x.label} = ${roundSig(signed, Math.max(x.q.sigFigs, 2))} m/s`);
  const known = [...(m !== undefined && needMass ? [`m = ${m.raw}`] : []), shownV(u, u.si), shownV(v, vSigned)];
  steps.push({ text: 'Write down the initial state (before) and the final state (after).', math: known.join('; ') });
  let main: { name: string; symbol: string; value: number; unit: string; dim: typeof DIM.velocity };
  let finalOnly: number;
  const um = u.si; const vm = vSigned;
  if (ask.target === 'momentum' || ask.target === 'impulse') {
    const dp = m!.si * (vm - um);
    steps.push({ text: `${ask.target === 'impulse' ? 'Impulse equals the change in momentum' : 'Change in momentum'}: final − initial. Momentum is a vector, so the signs (directions) matter.`, math: `Δp = m(v − u) = ${num(m!.si)} × (${num(vm)} − ${num(um)}) = ${show(clean(dp), sig + 2, 'kg·m/s')}`, checked: true });
    main = { name: ask.target === 'impulse' ? 'impulse' : 'change in momentum', symbol: ask.target === 'impulse' ? 'J = Δp' : 'Δp', value: clean(dp), unit: 'kg·m/s', dim: DIM.momentum };
    finalOnly = m!.si * Math.abs(v.si);
  } else if (ask.target === 'velocity') {
    const dv = vm - um;
    steps.push({ text: 'Change in velocity: final − initial, with signs for direction.', math: `Δv = v − u = ${num(vm)} − ${num(um)} = ${show(clean(dv), sig + 2, 'm/s')}`, checked: true });
    main = { name: 'change in velocity', symbol: 'Δv', value: clean(dv), unit: 'm/s', dim: DIM.velocity };
    finalOnly = Math.abs(v.si);
  } else if (ask.target === 'speed') {
    const ds = Math.abs(vm) - Math.abs(um);
    steps.push({ text: 'Change in speed: final speed − initial speed. Speed is a scalar, so directions are ignored.', math: `Δ|v| = |v| − |u| = ${num(Math.abs(vm))} − ${num(Math.abs(um))} = ${show(clean(ds), sig + 2, 'm/s')}`, checked: true });
    main = { name: 'change in speed', symbol: 'Δ(speed)', value: clean(ds), unit: 'm/s', dim: DIM.velocity };
    finalOnly = Math.abs(v.si);
  } else {
    const ek0 = 0.5 * m!.si * um * um; const ek1 = 0.5 * m!.si * vm * vm;
    steps.push({ text: 'Kinetic energy before and after (a scalar: it depends on speed only, not direction).', math: `E_k,initial = ½mu² = ${show(ek0, sig + 2, 'J')}; E_k,final = ½mv² = ${show(ek1, sig + 2, 'J')}`, checked: true });
    const dk = ek1 - ek0;
    steps.push({ text: 'Change in kinetic energy: final − initial.', math: `ΔE_k = ${show(ek1, sig + 2, 'J')} − ${show(ek0, sig + 2, 'J')} = ${show(clean(dk), sig + 2, 'J')}`, checked: true });
    main = { name: 'change in kinetic energy', symbol: 'ΔE_k', value: clean(dk), unit: 'J', dim: DIM.energy };
    finalOnly = ek1;
  }
  const val = main.value;
  // R9-P01i: the answer line states only the asked quantity (one value). When a size is asked
  // (a loss, a gain, a magnitude), the signed change is kept in the working, not on the answer line.
  let answerText: string;
  let signed: string | null = null;
  const signedText = `${main.symbol} = ${show(val, sig, main.unit)}`;
  if (ask.sense === 'loss' && ask.target === 'kinetic') { answerText = `kinetic energy lost = ${show(-val, sig, 'J')}`; signed = signedText; }
  else if (ask.sense === 'gain' && ask.target === 'kinetic') { answerText = `kinetic energy gained = ${show(val, sig, 'J')}`; signed = signedText; }
  else if (ask.sense !== 'change' && ask.target !== 'impulse' && ((ask.sense === 'loss') === (val < 0)) && val !== 0) {
    // "By how much does its speed decrease?": report the size of the decrease / increase.
    const what = ask.target === 'speed' ? 'speed' : ask.target === 'velocity' ? 'velocity' : 'momentum';
    answerText = `${ask.sense === 'loss' ? 'decrease' : 'increase'} in ${what} = ${show(Math.abs(val), sig, main.unit)}`;
    signed = signedText;
  } else if (/\b(magnitude|size)\b/.test(ql) && (ask.target === 'momentum' || ask.target === 'impulse' || ask.target === 'velocity')) {
    // R9-P01g: a magnitude is asked for, so report the (positive) size and give the direction in words.
    const sym = ask.target === 'impulse' ? '|J|' : `|${main.symbol}|`;
    const dir = val === 0 ? '' : `, directed ${val < 0 ? 'opposite to the initial direction of motion' : 'along the initial direction of motion'}`;
    answerText = `${sym} = ${show(Math.abs(val), sig, main.unit)}${dir}`;
    if (val !== 0) signed = signedText;
  } else {
    const dir = (ask.target === 'momentum' || ask.target === 'impulse' || ask.target === 'velocity') && val !== 0 ? ` (${val < 0 ? 'opposite to the initial direction of motion' : 'in the initial direction of motion'})` : ask.target === 'speed' || ask.target === 'kinetic' ? (val === 0 ? '' : ` (${val < 0 ? 'a decrease' : 'an increase'})`) : '';
    answerText = `${main.symbol} = ${show(val, sig, main.unit)}${dir}`;
  }
  if (signed !== null) steps.push({ text: `With signs (final − initial; negative means ${ask.target === 'speed' || ask.target === 'kinetic' ? 'a decrease' : 'opposite to the initial direction of motion'}):`, math: signed, checked: true });
  if ((ask.sense === 'loss' && val > 0) || (ask.sense === 'gain' && val < 0)) notices.push(`Note: the question asks for a ${ask.sense}, but the calculation shows ${val > 0 ? 'an increase' : 'a decrease'}. Check the initial and final values.`);
  r.answer = { text: answerText };
  steps.push({ text: `Round to ${sig} significant figure${sig === 1 ? '' : 's'}${u.exact || v.exact ? ' (the exact 0 from "rest" does not limit precision)' : ''}.`, math: answerText });
  r.steps = steps;
  r.task = `change-${ask.target}`;
  r.interpretation = `Find the ${main.name} (final − initial). Initial: ${shownV(u, u.si)}. Final: ${shownV(v, vSigned)}.${m !== undefined && needMass ? ` Mass: ${m.raw}.` : ''}`;
  // Independent check: recompute from the states in a different form.
  let ok: boolean; let detail: string;
  if (ask.target === 'kinetic') {
    const alt = 0.5 * m!.si * (vm - um) * (vm + um);
    ok = Math.abs(alt - val) <= 1e-9 * Math.max(1, Math.abs(val));
    detail = `Factorised form ½m(v − u)(v + u) = ${show(clean(alt), sig + 2, 'J')} agrees ${ok ? '✓' : '✗'}`;
  } else if (ask.target === 'speed') {
    ok = Math.abs(Math.abs(um) + val - Math.abs(vm)) < 1e-9 * Math.max(1, Math.abs(vm));
    detail = `Initial speed + change = final speed ${ok ? '✓' : '✗'}`;
  } else {
    const per = ask.target === 'velocity' ? 1 : m!.si;
    ok = Math.abs(per * um + val - per * vm) < 1e-9 * Math.max(1, Math.abs(per * vm));
    detail = `Initial ${ask.target === 'velocity' ? 'velocity' : 'momentum'} + change = final ${ask.target === 'velocity' ? 'velocity' : 'momentum'} (with signs) ${ok ? '✓' : '✗'}`;
  }
  r.verification = { method: 'Recomputed from the initial and final states in an independent form', passed: ok, detail };
  r.notices = [...notices, `Significant figures: rounded to ${sig}.`];
  r.concepts = [
    { name: 'Change in a quantity', text: 'A change (Δ) is always final − initial. A negative change means a decrease (for a scalar) or a change opposite to the positive direction (for a vector).' },
    ...(ask.target === 'momentum' || ask.target === 'impulse' || ask.target === 'velocity' ? [{ name: 'Vectors and direction', text: 'Velocity and momentum are vectors. When an object reverses, its final velocity has the opposite sign, so the size of the change is the sum of the two speeds.' }] : []),
    ...(ask.target === 'impulse' ? [{ name: 'Impulse', text: 'Impulse J = F·Δt equals the change in momentum Δp.' }] : []),
  ];
  r.hints = [
    'Write the initial and the final state separately before calculating.',
    ...(reverse ? ['Choose a positive direction. What is the sign of the velocity after the object reverses?'] : []),
    'A change is final − initial; do not use only the final value.',
  ];
  r.examTips = ['State your positive direction when vectors change direction.', 'For kinetic energy, the change is ½mv² − ½mu², not ½m(v − u)².'];
  // Student answer.
  if (answer !== null) {
    const sq = answerQuantities(normalizeUnits(answer));
    const findings: ErrorFinding[] = [];
    const checked: string[] = [];
    const e: Expected = { name: main.name, display: main.symbol, si: val, dim: main.dim, unit: main.unit, sig };
    const wrong: WrongPath[] = [
      { value: finalOnly, kind: 'formula', issue: `The final ${ask.target === 'kinetic' ? 'kinetic energy' : ask.target === 'impulse' ? 'momentum' : ask.target} was given instead of the change.`, why: 'A change is final − initial; the initial state must be subtracted.', hint: 'What was the value before the change?' },
      ...(ask.target === 'momentum' || ask.target === 'impulse' ? [{ value: m!.si * (Math.abs(v.si) - Math.abs(u.si)), kind: 'sign' as const, issue: 'The direction reversal was ignored: the speeds were subtracted.', why: 'Momentum is a vector. After a rebound the final velocity is negative, so the sizes add.', hint: 'Which way is the object moving after the collision?' }] : []),
      ...(ask.target === 'kinetic' ? [{ value: 0.5 * m!.si * (vm - um) ** 2, kind: 'formula' as const, issue: '½m(v − u)² was used.', why: 'The change in kinetic energy is ½mv² − ½mu², which is not ½m(v − u)².', hint: 'Find each kinetic energy first, then subtract.' }] : []),
    ];
    for (const s of sq) {
      if (!sameDim(s.u.dim, main.dim)) continue;
      checked.push(s.raw);
      // A "loss"/"decrease" (or "gain"/"increase") question is naturally answered with the positive size;
      // the signed Δ form is equally correct. Compare against whichever form the student used.
      const sized = ask.sense === 'loss' ? -val : val;
      const useSigned = ask.sense === 'change' || Math.abs(s.si - val) <= Math.abs(s.si - sized);
      const f = checkValue(s, useSigned ? e : { ...e, si: sized }, wrong);
      if (f !== null) findings.push(f);
    }
    r.status = 'checked';
    r.work = { status: workStatus(sq, checked, findings), findings, checkedSteps: sq.filter((s) => checked.includes(s.raw)).map((s) => ({ line: s.raw, ok: !findings.some((f) => f.stepText.endsWith(s.raw)) })) };
    if (findings.length > 0) r.hints = [...findings.map((f) => f.hint), ...r.hints];
  }
  return Object.freeze(r);
}

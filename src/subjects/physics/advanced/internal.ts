// Agent 3 (Batch 3): a source with internal resistance r connected to ONE external resistor R.
//   ε = I(R + r);  terminal p.d. V = ε − I·r = I·R;  "lost volts" I·r;
//   power to R = I²R; power wasted in r = I²r; efficiency = R/(R + r).
// Two question shapes are supported:
//   (a) ε, r and R given → I, V, lost volts, powers, efficiency;
//   (b) ε, R and the terminal p.d. V given → I = V/R, then r = (ε − V)/I.
// A terminal p.d. larger than the emf (for a source delivering current) is impossible and is
// refused, as are several external resistors, several sources and charging circuits.
import type { Budget } from '../../math/shared/limits.ts';
import type { ErrorFinding, ScientificResult, Step } from '../../math/shared/result.ts';
import { baseResult, unsupportedResult } from '../../math/shared/result.ts';
import { validateDiagram } from '../../math/shared/graphs.ts';
import { findQuantities } from '../quantities.ts';
import type { Quantity } from '../quantities.ts';
import { DIM, sameDim } from '../units.ts';
import { sigOf, show, splitAnswer, answerQuantities, checkValue, workStatus } from './common.ts';

export function analyzeInternal(text: string, budget: Budget): ScientificResult | null {
  const { question, answer } = splitAnswer(text);
  const ql = question.toLowerCase();
  if (!/internal resistance/.test(ql)) return null;
  let qs: Quantity[];
  try { qs = findQuantities(question); } catch { return null; }
  budget.spend(qs.length + 1);
  const amb = (why: string) => unsupportedResult('physics', 'ambiguous', why, 'internal-resistance');
  const uns = (why: string) => unsupportedResult('physics', 'unsupported', why, 'internal-resistance');
  if (/charg(ing|ed) (a|the) (battery|cell)|being charged|capacitor|two (cells|batteries)|cells in (series|parallel)/.test(ql)) return uns('Charging circuits, several sources and capacitors are not supported. Supported: one source with internal resistance connected to one external resistor.');
  const ctx = (q: Quantity, before = 40) => question.slice(Math.max(0, q.index - before), q.index + q.raw.length + 20).toLowerCase();
  const rs = qs.filter((q) => sameDim(q.u.dim, DIM.resistance));
  const vs = qs.filter((q) => sameDim(q.u.dim, DIM.voltage));
  const others = qs.filter((q) => !rs.includes(q) && !vs.includes(q));
  if (others.length > 0) return amb(`It is unclear what ${others[0]!.raw} describes. Give the emf, the internal resistance and the external resistance (or the terminal p.d.).`);
  const internal = rs.filter((q) => /internal/.test(question.slice(Math.max(0, q.index - 30), q.index).toLowerCase()) || /^\s*(internal|\(internal)/.test(question.slice(q.index + q.raw.length, q.index + q.raw.length + 15).toLowerCase()));
  const external = rs.filter((q) => !internal.includes(q));
  const emfs = vs.filter((q) => (/\bemf\b|e\.m\.f|electromotive|ε/.test(ctx(q)) || /^\s*(battery|cell|source|supply)\b/.test(question.slice(q.index + q.raw.length, q.index + q.raw.length + 12).toLowerCase())) && !/terminal|across (the )?(resistor|external|load)|reads|voltmeter/.test(question.slice(Math.max(0, q.index - 25), q.index).toLowerCase()));
  const terms = vs.filter((q) => !emfs.includes(q));
  if (emfs.length !== 1) return amb(emfs.length === 0 ? 'The emf of the source was not found. Write it as, for example, "a battery of emf 12 V".' : 'More than one emf was found. Only one source is supported.');
  if (internal.length > 1 || external.length > 1) return uns('Only one internal resistance and one external resistor are supported. For several external resistors, combine them first (or ask for the equivalent resistance).');
  if (terms.length > 1) return amb('More than one terminal potential difference was found.');
  const E = emfs[0]!; const R = external[0]; const r0 = internal[0]; const V0 = terms[0];
  if (!(E.si > 0)) return amb('The emf must be positive.');
  if (R === undefined) return amb('The external resistance was not found, and none is assumed.');
  if (!(R.si > 0)) return amb('The external resistance must be positive.');
  let I: number; let r: number; let V: number;
  const steps: Step[] = [];
  const shape: 'forward' | 'find-r' = r0 !== undefined ? 'forward' : 'find-r';
  if (r0 !== undefined && V0 !== undefined) return amb('The emf, internal resistance, external resistance and terminal p.d. were all given; three of them fix the fourth, so the data may be inconsistent. Give only three.');
  if (shape === 'forward') {
    r = r0!.si;
    if (!(r >= 0)) return amb('The internal resistance must not be negative.');
    I = E.si / (R.si + r); V = I * R.si;
  } else {
    if (V0 === undefined) return amb('Give either the internal resistance or the terminal p.d., so the circuit is determined. Neither was found, and none is assumed.');
    V = V0.si;
    if (!(V > 0)) return amb('The terminal p.d. must be positive.');
    if (V > E.si * (1 + 1e-12)) return uns(`This circuit is impossible: the terminal p.d. (${V0.raw}) of a source delivering current cannot exceed its emf (${E.raw}), since V = ε − I·r with I·r ≥ 0.`);
    I = V / R.si; r = (E.si - V) / I;
  }
  const sig = sigOf(E.sigFigs, R.sigFigs, r0?.sigFigs ?? 99, V0?.sigFigs ?? 99);
  const lost = I * r; const PR = I * I * R.si; const Pr = I * I * r; const eff = R.si / (R.si + r);
  steps.push({ text: 'Write down the known quantities.', math: [`ε = ${E.raw}`, `R = ${R.raw} (external)`, shape === 'forward' ? `r = ${r0!.raw} (internal)` : `terminal p.d. V = ${V0!.raw}`].join('; ') });
  if (shape === 'forward') {
    steps.push({ text: 'The internal resistance is in series with the external resistor, so ε = I(R + r).', math: `I = ε/(R + r) = ${E.raw} / (${show(R.si, sig + 2, 'Ω')} + ${show(r, sig + 2, 'Ω')}) = ${show(I, sig + 2, 'A')}`, checked: true });
    steps.push({ text: 'Terminal p.d.: the voltage across the external resistor.', math: `V = I·R = ${show(V, sig + 2, 'V')}`, checked: true });
  } else {
    steps.push({ text: 'The terminal p.d. is the voltage across the external resistor, so the current is I = V/R.', math: `I = ${show(V, sig + 2, 'V')} / ${show(R.si, sig + 2, 'Ω')} = ${show(I, sig + 2, 'A')}`, checked: true });
    steps.push({ text: 'The "lost volts" across the internal resistance are ε − V, so r = (ε − V)/I.', math: `r = (${show(E.si, sig + 2, 'V')} − ${show(V, sig + 2, 'V')}) / ${show(I, sig + 2, 'A')} = ${show(r, sig + 2, 'Ω')}`, checked: true });
  }
  steps.push({ text: 'Lost volts and power.', math: `I·r = ${show(lost, sig + 2, 'V')};  P(R) = I²R = ${show(PR, sig + 2, 'W')};  P(r) = I²r = ${show(Pr, sig + 2, 'W')};  efficiency R/(R + r) = ${show(eff * 100, sig + 1, '%')}`, checked: true });
  const r_ = baseResult('physics', 'internal-resistance');
  const wantsCurrent = /\bcurrent\b/.test(ql); const wantsV = /terminal|potential difference|p\.d\.|voltage across/.test(ql); const wantsR = /(find|calculate|what is|determine)[^.?]*internal resistance/.test(ql) || shape === 'find-r';
  const wantsP = /\bpower\b/.test(ql); const wantsEff = /efficien/.test(ql); const wantsLost = /lost volts/.test(ql);
  const parts: string[] = [];
  if (wantsCurrent || (!wantsV && !wantsR && !wantsP && !wantsEff && !wantsLost)) parts.push(`I = ${show(I, sig, 'A')}`);
  if (shape === 'find-r' || wantsR) parts.push(`internal resistance r = ${show(r, sig, 'Ω')}`);
  if (wantsV && shape === 'forward') parts.push(`terminal p.d. V = ${show(V, sig, 'V')}`);
  if (wantsLost) parts.push(`lost volts I·r = ${show(lost, sig, 'V')}`);
  if (wantsP) parts.push(`power delivered to R = ${show(PR, sig, 'W')} (wasted in r: ${show(Pr, sig, 'W')})`);
  if (wantsEff) parts.push(`efficiency = ${show(eff * 100, sig, '%')}`);
  r_.answer = { text: parts.join('; '), approximate: `unrounded: I = ${Number(I.toPrecision(8))} A, V = ${Number(V.toPrecision(8))} V, r = ${Number(r.toPrecision(8))} Ω` };
  // Independent check (Kirchhoff's voltage law round the loop, and power balance).
  const kvl = E.si - I * r - I * R.si; const pBal = E.si * I - PR - Pr;
  const ok = Math.abs(kvl) <= 1e-9 * E.si && Math.abs(pBal) <= 1e-9 * Math.max(1, E.si * I);
  r_.verification = { method: 'Kirchhoff’s voltage law and power balance', passed: ok, detail: `ε − I·r − I·R = ${Number(kvl.toPrecision(3))} V (should be 0); ε·I = I²R + I²r: ${Number((E.si * I).toPrecision(6))} W = ${Number((PR + Pr).toPrecision(6))} W ${ok ? '✓' : '✗'}` };
  r_.steps = steps;
  r_.interpretation = `Source of emf ${E.raw}${shape === 'forward' ? ` with internal resistance ${r0!.raw}` : ''} connected to an external ${R.raw} resistor${shape === 'find-r' ? `; terminal p.d. ${V0!.raw}` : ''}`;
  r_.notices = ['Assumption: the connecting wires have negligible resistance and the voltmeter (if any) draws no current.', `Significant figures: rounded to ${sig}.`];
  r_.concepts = [{ name: 'Internal resistance', text: 'A real source behaves like an ideal emf ε in series with a small resistance r. When current flows, some voltage (I·r, the "lost volts") is used inside the source, so the terminal p.d. is less than the emf.' }];
  r_.hints = ['Treat the internal resistance as a resistor in series with the external one.', shape === 'forward' ? 'Use ε = I(R + r) to find the current first.' : 'Use V = I·R for the external resistor to find the current, then ε − V for the lost volts.'];
  r_.examTips = ['The terminal p.d. equals the emf only when no current flows.', 'Maximum power is delivered to the load when R = r (efficiency then 50 %).'];
  r_.diagrams = [validateDiagram({ kind: 'circuit', title: 'Source with internal resistance and an external resistor (one loop)', arrangement: 'series', components: [
    { kind: 'cell', label: 'emf ε', value: E.si, unit: 'V' },
    { kind: 'resistor', label: 'internal resistance r (inside the source)', value: r, unit: 'Ω' },
    { kind: 'resistor', label: 'external resistor R', value: R.si, unit: 'Ω' },
  ], notes: ['The internal resistance is in series with the external resistor: the same current flows through both.', `Terminal p.d. V = ${show(V, sig, 'V')}; lost volts I·r = ${show(lost, sig, 'V')}.`] })];
  if (answer !== null) {
    const sq = answerQuantities(answer); const checked: string[] = []; const findings: ErrorFinding[] = [];
    for (const q of sq) {
      let f: ErrorFinding | null = null;
      if (sameDim(q.u.dim, DIM.current)) f = checkValue(q, { name: 'current', display: 'I', si: I, dim: DIM.current, unit: 'A', sig }, [{ value: E.si / R.si, kind: 'missing-step', issue: 'The internal resistance was left out.', why: 'The current flows through the internal resistance too, so the total resistance is R + r.', hint: 'Which resistances does the current pass through?' }]);
      else if (sameDim(q.u.dim, DIM.voltage)) f = checkValue(q, { name: 'terminal p.d.', display: 'V', si: V, dim: DIM.voltage, unit: 'V', sig }, [{ value: E.si, kind: 'misconception', issue: 'The terminal p.d. was taken to be equal to the emf.', why: 'When current flows, I·r is lost inside the source.', hint: 'How much voltage is used across the internal resistance?' }]);
      else if (sameDim(q.u.dim, DIM.resistance)) f = checkValue(q, { name: 'internal resistance', display: 'r', si: r, dim: DIM.resistance, unit: 'Ω', sig }, [{ value: E.si / I, kind: 'missing-step', issue: 'This is the total resistance R + r, not the internal resistance.', why: 'ε/I gives the resistance of the whole loop.', hint: 'Subtract the external resistance, or use (ε − V)/I.' }]);
      else continue;
      checked.push(q.raw);
      if (f !== null) findings.push(f);
    }
    r_.status = 'checked';
    r_.work = { status: workStatus(sq, checked, findings), findings, checkedSteps: sq.map((q) => ({ line: q.raw, ok: !findings.some((f) => f.stepText.endsWith(q.raw)) })) };
    if (findings.length > 0) r_.hints = [...findings.map((f) => f.hint), ...r_.hints];
  }
  return Object.freeze(r_);
}

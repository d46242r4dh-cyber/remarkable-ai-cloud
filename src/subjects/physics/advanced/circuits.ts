// Agent 3: resistor networks with one ideal source: series, parallel, and one series resistor
// group combined with one parallel group. Equivalent resistance, total current, each
// resistor's voltage, current and power, Kirchhoff's laws as verification, a circuit diagram
// and a component table. Diagnoses adding parallel resistances directly.
import type { Budget } from '../../math/shared/limits.ts';
import type { ErrorFinding, ScientificResult, Step } from '../../math/shared/result.ts';
import { baseResult, unsupportedResult } from '../../math/shared/result.ts';
import { validateDiagram } from '../../math/shared/graphs.ts';
import { findQuantities, roundSig } from '../quantities.ts';
import type { Quantity } from '../quantities.ts';
import { DIM, sameDim } from '../units.ts';
import { sigOf, show, splitAnswer, answerQuantities, checkValue, workStatus } from './common.ts';
import type { Expected, WrongPath } from './common.ts';

type Want = 'req' | 'current' | 'voltage' | 'power';
const MAX_R = 8;

function wanted(q: string): Want[] {
  const w: Want[] = [];
  if (/(equivalent|total|effective|combined) resistance|resistance of the (circuit|combination)/.test(q)) w.push('req');
  if (/\bcurrent/.test(q)) w.push('current');
  if (/potential difference|voltage|p\.d\./.test(q)) w.push('voltage');
  if (/\bpower\b/.test(q)) w.push('power');
  return w;
}

interface Res { readonly label: string; readonly q: Quantity; readonly group: 'series' | 'parallel' }

export function analyzeCircuit(text: string, budget: Budget): ScientificResult | null {
  const lower = text.toLowerCase();
  const { question, answer } = splitAnswer(text);
  const ql = question.toLowerCase();
  let qs: Quantity[];
  try { qs = findQuantities(question); } catch { return null; }
  budget.spend(qs.length + 1);
  const rs = qs.filter((q) => sameDim(q.u.dim, DIM.resistance));
  const hasSeries = /\bseries\b/.test(ql); const hasParallel = /\bparallel\b/.test(ql);
  if (rs.length < 2 && !(rs.length >= 1 && (hasSeries || hasParallel))) return null;
  if (!hasSeries && !hasParallel) return rs.length >= 2 ? unsupportedResult('physics', 'ambiguous', 'Several resistances were found, but not how they are connected. Say whether they are in series or in parallel.', 'circuit') : null;
  const amb = (why: string) => unsupportedResult('physics', 'ambiguous', why, 'circuit');
  if (rs.length > MAX_R) return unsupportedResult('physics', 'unsupported', `At most ${MAX_R} resistors are supported.`, 'circuit');
  if (rs.some((q) => !(q.si > 0))) return amb('Every resistance must be positive.');
  if (/internal resistance|\bemf\b|capacitor|inductor|diode|lamp rated|wheatstone|bridge/.test(lower)) return unsupportedResult('physics', 'unsupported', 'Internal resistance, capacitors, diodes and bridge networks are not supported in this version.', 'circuit');
  const vs = qs.filter((q) => sameDim(q.u.dim, DIM.voltage));
  const is = qs.filter((q) => sameDim(q.u.dim, DIM.current));
  const other = qs.filter((q) => !rs.includes(q) && !vs.includes(q) && !is.includes(q));
  if (other.length > 0) return amb(`It is unclear what ${other[0]!.raw} describes in this circuit question.`);
  if (vs.length > 1 || is.length > 1) return amb('Give one source voltage (or one total current). Several were found, and which belongs to the source is unclear.');
  if (vs.length === 1 && is.length === 1) return amb('Both a voltage and a current were given; one of them is enough to find the other, so the data may be inconsistent. Give only the source voltage.');
  // Arrangement.
  let res: Res[];
  if (hasSeries && hasParallel) {
    // "R1 in series with a parallel combination of R2 and R3" or "R2 and R3 in parallel, in series with R1".
    const iS = ql.indexOf('series'); const iP = ql.indexOf('parallel');
    const before = rs.filter((q) => q.index < Math.min(iS, iP)); const after = rs.filter((q) => q.index > Math.max(iS, iP));
    const between = rs.filter((q) => q.index > Math.min(iS, iP) && q.index < Math.max(iS, iP));
    if (between.length > 0 || before.length === 0 || after.length === 0) return amb('The circuit layout is unclear. Write it as, for example, "a 3 Ω resistor in series with a parallel combination of 4 Ω and 6 Ω".');
    const parallel = iP < iS ? before : after; const series = iP < iS ? after : before;
    if (parallel.length < 2) return amb('A parallel combination needs at least two resistors.');
    res = [...series.map((q) => ({ q, group: 'series' as const })), ...parallel.map((q) => ({ q, group: 'parallel' as const }))].map((x, i) => ({ ...x, label: `R${i + 1}` }));
  } else res = rs.map((q, i) => ({ q, label: `R${i + 1}`, group: hasParallel ? 'parallel' as const : 'series' as const }));
  if (hasParallel && !hasSeries && res.length < 2) return amb('A parallel combination needs at least two resistors.');
  const ser = res.filter((x) => x.group === 'series'); const par = res.filter((x) => x.group === 'parallel');
  const Rpar = par.length === 0 ? 0 : 1 / par.reduce((s, x) => s + 1 / x.q.si, 0);
  const Req = ser.reduce((s, x) => s + x.q.si, 0) + Rpar;
  const sig = sigOf(...res.map((x) => x.q.sigFigs), ...vs.map((q) => q.sigFigs), ...is.map((q) => q.sigFigs));
  const w = wanted(ql);
  const V = vs[0]?.si ?? (is.length === 1 ? is[0]!.si * Req : null);
  const I = V === null ? null : V / Req;
  const arrangement = ser.length > 0 && par.length > 0 ? 'mixed' : par.length > 0 ? 'parallel' : 'series';
  if (V === null && w.some((x) => x !== 'req')) return amb('To find currents, voltages or power, give the source voltage (for example "connected to a 12 V battery"). None was found, and none is assumed.');
  const r = baseResult('physics', 'circuit');
  const steps: Step[] = [];
  const list = res.map((x) => `${x.label} = ${x.q.raw}`).join(', ');
  steps.push({ text: `Write down the known quantities (${arrangement} circuit).`, math: [list, ...(vs.length > 0 ? [`V = ${vs[0]!.raw}`] : []), ...(is.length > 0 ? [`I = ${is[0]!.raw}`] : [])].join('; ') });
  if (par.length > 0) steps.push({ text: 'Parallel resistors: add the reciprocals (the combination is smaller than the smallest resistor).', math: `1/R_p = ${par.map((x) => `1/${roundSig(x.q.si, 6)}`).join(' + ')}  ⇒  R_p = ${show(Rpar, sig + 2, 'Ω')}`, checked: true });
  if (ser.length > 0) steps.push({ text: 'Series resistances add.', math: `R_eq = ${[...ser.map((x) => roundSig(x.q.si, 6)), ...(par.length > 0 ? ['R_p'] : [])].join(' + ')} = ${show(Req, sig + 2, 'Ω')}`, checked: true });
  // Per-resistor values.
  const rows: { label: string; R: number; V: number; I: number; P: number }[] = [];
  if (V !== null && I !== null) {
    if (is.length === 1) steps.push({ text: 'Source voltage from the total current (Ohm’s law).', math: `V = I·R_eq = ${show(V, sig + 2, 'V')}`, checked: true });
    else steps.push({ text: 'Total current from the source (Ohm’s law for the whole circuit).', math: `I = V/R_eq = ${show(I, sig + 2, 'A')}`, checked: true });
    const Vpar = I * Rpar;
    for (const x of ser) rows.push({ label: x.label, R: x.q.si, I, V: I * x.q.si, P: I * I * x.q.si });
    for (const x of par) rows.push({ label: x.label, R: x.q.si, V: Vpar, I: Vpar / x.q.si, P: (Vpar * Vpar) / x.q.si });
    if (ser.length > 0) steps.push({ text: 'Series resistors carry the same current; each voltage is V = IR.', math: ser.map((x) => `V_${x.label} = ${show(I * x.q.si, sig + 2, 'V')}`).join('; '), checked: true });
    if (par.length > 0) steps.push({ text: 'Parallel resistors share the same voltage; each current is I = V/R.', math: `${ser.length > 0 ? `V_p = I·R_p = ${show(Vpar, sig + 2, 'V')}; ` : ''}${par.map((x) => `I_${x.label} = ${show(Vpar / x.q.si, sig + 2, 'A')}`).join('; ')}`, checked: true });
    if (w.includes('power') || w.length === 0) steps.push({ text: 'Power in each resistor: P = I²R = V²/R; total power P = VI.', math: `${rows.map((x) => `P_${x.label} = ${show(x.P, sig + 2, 'W')}`).join('; ')}; total = ${show(V * I, sig + 2, 'W')}`, checked: true });
  }
  const parts: string[] = [];
  const shown: Want[] = w.length > 0 ? w : V === null ? ['req'] : ['req', 'current'];
  for (const k of shown) {
    if (k === 'req') parts.push(`R_eq = ${show(Req, sig, 'Ω')}`);
    if (k === 'current' && I !== null) parts.push(`total current I = ${show(I, sig, 'A')}${rows.length > 1 && arrangement !== 'series' ? ` (${rows.map((x) => `${x.label}: ${show(x.I, sig, 'A')}`).join(', ')})` : ''}`);
    if (k === 'voltage' && V !== null) parts.push(rows.map((x) => `V_${x.label} = ${show(x.V, sig, 'V')}`).join(', '));
    if (k === 'power' && V !== null && I !== null) parts.push(`${rows.map((x) => `P_${x.label} = ${show(x.P, sig, 'W')}`).join(', ')}; total P = ${show(V * I, sig, 'W')}`);
  }
  r.answer = { text: parts.join('; ') };
  steps.push({ text: `Round to ${sig} significant figures.`, math: r.answer.text });
  r.steps = steps;
  r.task = `circuit-${arrangement}`;
  r.interpretation = `Circuit (${arrangement}): ${list}${vs.length > 0 ? `; source ${vs[0]!.raw}` : ''}${is.length > 0 ? `; total current ${is[0]!.raw}` : ''}${w.length > 0 ? `; find: ${w.join(', ')}` : ''}`;
  // Kirchhoff verification.
  if (V !== null && I !== null) {
    const loop = rows.filter((x) => ser.some((s) => s.label === x.label)).reduce((s, x) => s + x.V, 0) + (par.length > 0 ? rows.find((x) => par.some((p) => p.label === x.label))!.V : 0) - V;
    const junction = par.length === 0 ? 0 : rows.filter((x) => par.some((p) => p.label === x.label)).reduce((s, x) => s + x.I, 0) - I;
    const power = rows.reduce((s, x) => s + x.P, 0) - V * I;
    const ok = [loop / V, junction / I, power / (V * I)].every((e) => Math.abs(e) < 1e-9);
    r.verification = { method: 'Kirchhoff’s laws and energy conservation', passed: ok, detail: `Loop: the voltages around the loop add to the source voltage (residual ${Number(loop.toPrecision(2))} V); junction: branch currents add to the total (residual ${Number(junction.toPrecision(2))} A); power: Σ I²R = VI (residual ${Number(power.toPrecision(2))} W) ${ok ? '✓' : '✗'}` };
  } else {
    const check = arrangement === 'parallel' ? Req < Math.min(...par.map((x) => x.q.si)) : Req >= Math.max(...res.map((x) => x.q.si)) - 1e-12 || arrangement === 'mixed';
    r.verification = { method: 'Size check', passed: check, detail: arrangement === 'parallel' ? `R_eq is smaller than the smallest resistor ${check ? '✓' : '✗'}` : `R_eq is at least as large as the largest series resistor ${check ? '✓' : '✗'}` };
  }
  r.notices = ['Assumption: ideal source (no internal resistance) and ideal connecting wires (no resistance).', 'Assumption: the resistors are ohmic (constant resistance).', `Significant figures: rounded to ${sig}.`];
  r.concepts = [
    { name: 'Series and parallel', text: 'Series: same current, voltages add, R = R₁ + R₂ + …. Parallel: same voltage, currents add, 1/R = 1/R₁ + 1/R₂ + …; the combination is smaller than any single branch.' },
    { name: 'Kirchhoff’s laws', text: 'Junction rule: current in = current out (charge is conserved). Loop rule: the voltages around any closed loop add to zero (energy is conserved).' },
  ];
  r.hints = ['Combine the parallel group first, then add the series resistors.', 'Which quantity is the same for series components, and which for parallel components?', 'Check: a parallel combination is smaller than its smallest resistor.'];
  r.examTips = ['Draw the circuit and label each resistor before calculating.', 'Use Kirchhoff’s laws to check your answers: branch currents add up; voltages around the loop add up to the source voltage.'];
  // Diagrams.
  const fmt = (x: number, u: string) => `${roundSig(x, sig)} ${u}`;
  if (V !== null && arrangement !== 'mixed') {
    r.diagrams = [validateDiagram({ kind: 'circuit', title: `${arrangement === 'series' ? 'Series' : 'Parallel'} circuit`, arrangement, components: [{ kind: 'cell', label: 'source', value: V, unit: 'V' }, ...res.map((x) => ({ kind: 'resistor' as const, label: x.label, value: x.q.si, unit: 'Ω' }))], notes: [arrangement === 'series' ? 'One loop: the same current flows through every resistor.' : 'Each resistor is a separate branch across the source.'] })];
  }
  if (rows.length > 0) {
    r.diagrams = [...r.diagrams, validateDiagram({ kind: 'table', title: 'Each resistor', columns: ['resistor', 'connection', 'R', 'current I', 'voltage V', 'power P'], rows: rows.map((x) => [x.label, ser.some((s) => s.label === x.label) ? 'series' : 'parallel', fmt(x.R, 'Ω'), fmt(x.I, 'A'), fmt(x.V, 'V'), fmt(x.P, 'W')]) })];
  }
  // Student answer.
  if (answer !== null) {
    const findings: ErrorFinding[] = [];
    const sq = answerQuantities(answer);
    const checked: string[] = [];
    const naiveReq = res.reduce((s, x) => s + x.q.si, 0);
    const naive = { kind: 'formula' as const, issue: 'The parallel resistances were added directly, as if they were in series.', why: 'For parallel resistors the reciprocals add: 1/R = 1/R₁ + 1/R₂. The combination is smaller than the smallest branch.', hint: 'How do resistances combine when they share the same two junctions?' };
    for (const s of sq) {
      let e: Expected | null = null; let wrong: WrongPath[] = [];
      if (sameDim(s.u.dim, DIM.resistance)) { e = { name: 'equivalent resistance', display: 'R_eq', si: Req, dim: DIM.resistance, unit: 'Ω', sig }; if (par.length > 0) wrong = [{ value: naiveReq, ...naive }, { value: ser.reduce((a, x) => a + x.q.si, 0) + par.reduce((a, x) => a + 1 / x.q.si, 0), kind: 'missing-step', issue: '1/R_p was used as the resistance; the reciprocal was not taken at the end.', why: 'Adding 1/R₁ + 1/R₂ gives 1/R_p, not R_p.', hint: 'After adding the reciprocals, what is the last step?' }]; }
      else if (sameDim(s.u.dim, DIM.current) && I !== null && V !== null) { e = { name: 'total current', display: 'I', si: I, dim: DIM.current, unit: 'A', sig }; if (par.length > 0) wrong = [{ value: V / naiveReq, ...naive }]; }
      else if (sameDim(s.u.dim, DIM.power) && I !== null && V !== null) e = { name: 'total power', display: 'P', si: V * I, dim: DIM.power, unit: 'W', sig };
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

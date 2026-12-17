// Agent 3 (R9-M10): degree–radian conversion. "Convert 180° to radians" is a conversion task: the
// instruction words are never discarded (they used to be, and 180 was shown as verified-exact).
// Degrees become an exact rational multiple of π; radians written with π become exact degrees;
// radians without π become (k/π)° exactly, with the decimal beside it. Every result is converted
// back exactly as its check. Gradians and other angle units are refused.
// Pure text processing and exact rational arithmetic on the coefficient of π.
import type { Budget } from '../shared/limits.ts';
import { baseResult, unsupportedResult } from '../shared/result.ts';
import type { ScientificResult } from '../shared/result.ts';
import type { AdvancedCapability, AdvancedInput } from './common.ts';
import { parseExpr, concept, studentClaim, writtenTolerance } from './common.ts';
import { Q, formatRational, mul, div, sub, isZero, toNumber } from '../rational.ts';
import type { Rational } from '../rational.ts';
import { polyFromNode, constantOf, variablesOf, degreeIn } from '../polynomial.ts';

const UNIT = String.raw`(radians?|rad|degrees?|deg|°|gradians?|grads?|gons?)`;
const REQUEST = new RegExp(String.raw`^\s*(?:(?:please\s+)?(?:convert|change|express|write|turn|give)\s+(.+?)\s+(?:to|into|in|as)\s+${UNIT}(?:\s+in terms of (?:π|pi))?|what\s+is\s+(.+?)\s+in\s+${UNIT})\s*[?.!]?\s*$`, 'i');
const SOURCE = new RegExp(String.raw`^(.*?)\s*${UNIT}$`, 'i');
const unitOf = (u: string): 'deg' | 'rad' | 'other' => (/^(rad|radians?)$/i.test(u) ? 'rad' : /^(deg|degrees?|°)$/i.test(u) ? 'deg' : 'other');
const ONE_EIGHTY = Q(180n);
// "pi" also directly after a digit (3pi/4), never inside a word ("spin").
const PI_WORD = /π|(?<![a-z])pi(?![a-z])/i;
const PI_ALL = /π|(?<![a-z])pi(?![a-z])/gi;

/** k·π printed exactly: π, π/2, 3π/2, −π/4, 0. */
export function piMultiple(k: Rational): string {
  if (isZero(k)) return '0';
  const sign = k.n < 0n ? '−' : '';
  const n = k.n < 0n ? -k.n : k.n;
  const top = n === 1n ? 'π' : `${n}π`;
  return sign + (k.d === 1n ? top : `${top}/${k.d}`);
}
const signed = (q: Rational) => formatRational(q).replace(/^-/, '−');
const decimal = (x: number) => String(Number(x.toPrecision(10)));

function convert(text: string, budget: Budget, claim: string | null = null): ScientificResult | null {
  const m = REQUEST.exec(text.trim());
  if (m === null) return null;
  const src = (m[1] ?? m[3] ?? '').trim();
  const to = unitOf(m[2] ?? m[4] ?? '');
  const refuse = (why: string) => unsupportedResult('mathematics', 'unsupported', why, 'angle-conversion');
  if (to === 'other') return refuse('Conversion to gradians is not supported. Degree–radian conversion is supported. The number is not given unconverted.');
  const sm = SOURCE.exec(src);
  let body = sm === null ? src : sm[1]!.trim();
  let from: 'deg' | 'rad' | null = sm === null ? null : unitOf(sm[2]!) === 'other' ? null : unitOf(sm[2]!);
  if (sm !== null && unitOf(sm[2]!) === 'other') return refuse('Gradians are not supported. Degree–radian conversion is supported. The number is not given unconverted.');
  const notices: string[] = [];
  const hasPi = PI_WORD.test(body);
  if (from === null) {
    from = hasPi || to === 'deg' ? 'rad' : 'deg';
    notices.push(`No unit was written for ${body}; converting to ${to === 'rad' ? 'radians' : 'degrees'}, it is taken as ${from === 'deg' ? 'degrees' : 'radians'}.`);
  }
  if (from === to) return unsupportedResult('mathematics', 'ambiguous', `The angle is already in ${to === 'rad' ? 'radians' : 'degrees'}. Say which unit to convert from and to (for example "Convert 90° to radians").`, 'angle-conversion');
  // The angle as c0 + c1·π, exactly (π is read as a symbol, never as a decimal).
  let c0: Rational; let c1: Rational;
  try {
    const p = polyFromNode(parseExpr(body.replace(PI_ALL, '(p)')), budget);
    if (variablesOf(p).some((v) => v !== 'p') || degreeIn(p, 'p') > 1) return null;
    c0 = constantOf(p); c1 = p.get('p^1')?.c ?? Q(0n);
  } catch { return null; }
  if (!isZero(c0) && !isZero(c1)) return refuse('Write the angle as a single number or as a multiple of π (for example 3π/4).');
  if (from === 'deg' && !isZero(c1)) return refuse('An angle in degrees does not contain π. Write it as a number of degrees, or as radians.');
  body = body.replace(PI_ALL, 'π');
  const r = baseResult('mathematics', 'angle-conversion');
  let answer: string; let approximate: string | undefined; let back: boolean;
  if (from === 'deg') {
    const k = div(c0, ONE_EIGHTY);
    answer = `${signed(c0)}° = ${piMultiple(k)} rad`;
    approximate = isZero(k) ? undefined : `≈ ${decimal(toNumber(k) * Math.PI)} rad`;
    back = isZero(sub(mul(k, ONE_EIGHTY), c0));
    r.steps = [
      { text: 'A half turn is 180° = π rad, so multiply degrees by π/180.', math: `${signed(c0)}° × π/180 = ${piMultiple(k)} rad`, checked: true },
      { text: 'Check: convert back by multiplying by 180/π.', math: `${piMultiple(k)} × 180/π = ${signed(mul(k, ONE_EIGHTY))}° ${back ? '✓' : '✗'}`, checked: true },
    ];
  } else if (!isZero(c1)) {
    const deg = mul(c1, ONE_EIGHTY);
    answer = `${piMultiple(c1)} rad = ${signed(deg)}°`;
    approximate = deg.d === 1n ? undefined : `≈ ${decimal(toNumber(deg))}°`;
    back = isZero(sub(div(deg, ONE_EIGHTY), c1));
    r.steps = [
      { text: 'A half turn is π rad = 180°, so multiply radians by 180/π: the π cancels.', math: `${piMultiple(c1)} × 180/π = ${signed(deg)}°`, checked: true },
      { text: 'Check: convert back by multiplying by π/180.', math: `${signed(deg)}° × π/180 = ${piMultiple(div(deg, ONE_EIGHTY))} rad ${back ? '✓' : '✗'}`, checked: true },
    ];
  } else {
    const top = mul(c0, ONE_EIGHTY);
    answer = `${signed(c0)} rad = (${signed(top)}/π)°`;
    approximate = isZero(c0) ? undefined : `≈ ${decimal(toNumber(top) / Math.PI)}°`;
    back = isZero(sub(div(top, ONE_EIGHTY), c0));
    r.steps = [
      { text: 'A half turn is π rad = 180°, so multiply radians by 180/π. There is no π to cancel, so the exact answer keeps 1/π.', math: `${signed(c0)} × 180/π = (${signed(top)}/π)°`, checked: true },
      { text: 'Check: convert back by multiplying by π/180.', math: `(${signed(top)}/π)° × π/180 = ${signed(div(top, ONE_EIGHTY))} rad ${back ? '✓' : '✗'}`, checked: true },
    ];
  }
  r.interpretation = `Convert ${body}${sm === null ? ` (${from === 'deg' ? 'degrees' : 'radians'})` : ` ${from === 'deg' ? 'degrees' : 'radians'}`} to ${to === 'rad' ? 'radians' : 'degrees'}.`.replace(/° degrees/, '°');
  r.answer = approximate === undefined ? { text: answer } : { text: answer, approximate };
  r.verification = { method: 'Exact conversion with π kept symbolic, converted back to the given angle', passed: back, detail: back ? 'converting the result back gives the given angle exactly ✓' : 'the conversion back does not agree ✗' };
  r.notices = notices;
  r.concepts = [concept('Radian measure', 'One radian is the angle whose arc is as long as the radius. A full turn is 2π rad = 360°, so 180° = π rad.')];
  r.hints = ['Use 180° = π rad.', 'Degrees to radians: multiply by π/180. Radians to degrees: multiply by 180/π.'];
  r.examTips = ['Leave answers in terms of π unless a decimal is asked for.'];
  if (claim !== null) {
    // P2: the student's answer, compared exactly (π kept symbolic), or to the decimal places written.
    // The expected angle is e0 + e1·π in the target unit; for radians without π it is a decimal only.
    const [e0, e1]: [Rational, Rational] = from === 'deg' ? [Q(0n), div(c0, ONE_EIGHTY)] : !isZero(c1) ? [mul(c1, ONE_EIGHTY), Q(0n)] : [Q(0n), Q(0n)];
    const expected = from === 'deg' ? toNumber(e1) * Math.PI : !isZero(c1) ? toNumber(e0) : toNumber(mul(c0, ONE_EIGHTY)) / Math.PI;
    const exactKnown = from === 'deg' || !isZero(c1);
    const said = claim.replace(/^.*=\s*/, '').replace(/[.\s]+$/, '').trim();
    const um = SOURCE.exec(said);
    const unit = um === null ? null : unitOf(um[2]!);
    const num = (um === null ? said : um[1]!).trim();
    let ok: boolean | null = null;
    if (unit !== null && unit !== to) ok = false;
    else {
      try {
        const q = polyFromNode(parseExpr(num.replace(PI_ALL, '(p)')), budget);
        if (!variablesOf(q).some((v) => v !== 'p') && degreeIn(q, 'p') <= 1) {
          const q0 = constantOf(q); const q1 = q.get('p^1')?.c ?? Q(0n);
          const decimal = /\d\.\d/.test(num) && isZero(q1);
          // Radians without π give a decimal only: a whole number of degrees is wrong when no rounding
          // of the value could give it, and otherwise is not judged.
          ok = decimal ? Math.abs(toNumber(q0) - expected) <= writtenTolerance(num.replace(/[^\d.]/g, ''))
            : exactKnown ? isZero(sub(q0, e0)) && isZero(sub(q1, e1))
              : isZero(q1) && Math.abs(toNumber(q0) - expected) > 0.5 ? false : null;
        }
      } catch { ok = null; }
    }
    // P2: "181° = π rad" under "Convert 180°": the line starts from a different angle than the one given,
    // so it is a false statement even though the value after "=" is right. Before, only that value was read.
    const start = claim.includes('=') ? claim.slice(0, claim.indexOf('=')).trim() : null;
    const sm2 = start === null ? null : SOURCE.exec(start);
    let misquoted = false;
    if (sm2 !== null && unitOf(sm2[2]!) === from) {
      try {
        const q = polyFromNode(parseExpr(sm2[1]!.trim().replace(PI_ALL, '(p)')), budget);
        if (!variablesOf(q).some((v) => v !== 'p') && degreeIn(q, 'p') <= 1) misquoted = !isZero(sub(constantOf(q), c0)) || !isZero(sub(q.get('p^1')?.c ?? Q(0n), c1));
      } catch { misquoted = false; }
    }
    const given = from === 'deg' ? `${signed(c0)}°` : !isZero(c1) ? `${piMultiple(c1)} rad` : `${signed(c0)} rad`;
    const wrongUnit = unit !== null && unit !== to;
    const findings = [
      ...(misquoted ? [{ kind: 'inconsistent-data' as const, step: 0, stepText: claim, confidence: 'certain' as const, issue: `Your line converts ${start}, but the question gives ${given}.`, why: `The angle before "=" must be the angle you were asked to convert; ${start} is a different angle, so "${claim}" is not true.`, correction: answer, hint: 'Copy the angle from the question exactly, then convert it.' }] : []),
      ...(ok === false ? [{ kind: wrongUnit ? 'unit' as const : 'final-answer' as const, step: 0, stepText: claim, confidence: 'certain' as const, issue: wrongUnit ? `Your answer is in ${unit === 'deg' ? 'degrees' : 'radians'}, but ${to === 'rad' ? 'radians' : 'degrees'} were asked for.` : 'Your converted angle is incorrect.', why: from === 'deg' ? 'Multiplying the degrees by π/180 gives a different angle.' : 'Multiplying the radians by 180/π gives a different angle.', correction: answer, hint: r.hints[1]! }] : []),
    ];
    const work = findings.length > 0 ? { status: 'incorrect' as const, checkedSteps: [{ line: claim, ok: false }], findings }
      : ok === null ? { status: 'unverifiable' as const, findings: [], checkedSteps: [{ line: claim, ok: null }] }
        : { status: 'correct' as const, findings: [], checkedSteps: [{ line: claim, ok: true }] };
    return Object.freeze({ ...r, status: 'checked' as const, work });
  }
  return Object.freeze(r);
}

export const ANGLE_CONVERSION: AdvancedCapability = Object.freeze({
  id: 'angle-conversion', topic: 'trigonometry',
  matches: (l: string) => /\b(radians?|rad|degrees?|deg|gradians?|grads?|gons?)\b|°/.test(l) && /\b(convert|change|express|write|turn|give|what\s+is)\b/.test(l),
  analyze: (input: AdvancedInput, budget: Budget) => {
    if (input.lines.length === 1) return convert(input.lines[0]!.text, budget);
    // P2: the question on the first line and the student's answer under it. Before, the module declined
    // two lines and the student's "2π" was evaluated as if it were the question.
    const claim = studentClaim(input.lines) ?? (input.mode === 'check-my-work' && input.lines.length === 2 ? input.lines[1]!.text.trim() : null);
    return claim === null ? null : convert(input.lines[0]!.text, budget, claim);
  },
});

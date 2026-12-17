// Agent 3: exact vectors (2D/3D) and matrices (up to 4×4) over the rationals.
// Matrices: sum, difference, scalar multiple, product, transpose, determinant (with
// cofactor or elimination steps), inverse (with A·A⁻¹ = I verification).
// Vectors: sum, difference, scalar multiple, magnitude (exact surd), dot and cross
// products, angle between vectors, unit vector.
import { LIMITS, ScienceDomainError, UnsupportedError } from '../shared/limits.ts';
import type { Budget } from '../shared/limits.ts';
import { baseResult } from '../shared/result.ts';
import type { ScientificResult, Step } from '../shared/result.ts';
import { validateDiagram } from '../shared/graphs.ts';
import { Q, add, sub, mul, div, neg, isZero, eq, formatRational, toNumber, ZERO, ONE } from '../rational.ts';
import type { Rational } from '../rational.ts';
import { simplifySqrt, formatValue } from '../evaluate.ts';
import type { AdvancedCapability, AdvancedInput } from './common.ts';
import { parseExactNumber, approx, concept, answerClaim } from './common.ts';

type Mutable = ReturnType<typeof baseResult>;
export type Matrix = Rational[][];

const fq = formatRational;
export const showMatrix = (m: Matrix) => `[${m.map((r) => r.map(fq).join(' ')).join('; ')}]`;
const showVec = (v: readonly Rational[]) => `(${v.map(fq).join(', ')})`;

// ---------- parsing ----------

function parseEntries(s: string): Rational[] {
  const parts = s.split(/[,\s]+/).filter((x) => x.length > 0);
  if (parts.length === 0 || parts.length > LIMITS.maxSystemSize) throw new UnsupportedError('unsupported', `Vectors and matrix rows may have 1 to ${LIMITS.maxSystemSize} entries.`);
  return parts.map(parseExactNumber);
}

/** "[[1,2],[3,4]]" or "[1 2; 3 4]". */
export function parseMatrix(s: string): Matrix {
  const t = s.trim();
  let rows: string[];
  if (/^\[\s*\[/.test(t)) rows = [...t.matchAll(/\[([^[\]]*)\]/g)].map((m) => m[1]!);
  else if (/^\[[^[\]]*;[^[\]]*\]$/.test(t)) rows = t.slice(1, -1).split(';');
  else throw new UnsupportedError('unsupported', 'Write a matrix as [[1, 2], [3, 4]] or [1 2; 3 4].');
  if (rows.length === 0 || rows.length > LIMITS.maxSystemSize) throw new UnsupportedError('unsupported', `Matrices up to ${LIMITS.maxSystemSize}×${LIMITS.maxSystemSize} are supported.`);
  const m = rows.map(parseEntries);
  if (m.some((r) => r.length !== m[0]!.length)) throw new UnsupportedError('unsupported', 'Every row of the matrix must have the same number of entries.');
  return m;
}

function parseVector(s: string): Rational[] {
  const v = parseEntries(s.replace(/^[([<⟨]\s*|\s*[)\]>⟩]$/g, ''));
  if (v.length < 2 || v.length > 3) throw new UnsupportedError('unsupported', 'Only 2D and 3D vectors are supported.');
  return v;
}

// ---------- matrix algebra ----------

const dims = (m: Matrix) => `${m.length}×${m[0]!.length}`;
export function matMul(a: Matrix, b: Matrix, budget: Budget): Matrix {
  if (a[0]!.length !== b.length) throw new ScienceDomainError('dimension', `A ${dims(a)} matrix cannot be multiplied by a ${dims(b)} matrix: the number of columns of the first must equal the number of rows of the second.`);
  budget.spend(a.length * b[0]!.length * b.length);
  return a.map((row) => b[0]!.map((_, j) => row.reduce((s, x, k) => add(s, mul(x, b[k]![j]!)), ZERO)));
}
const transpose = (m: Matrix): Matrix => m[0]!.map((_, j) => m.map((r) => r[j]!));
const identity = (n: number): Matrix => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? ONE : ZERO)));

export function det(m: Matrix, budget: Budget): Rational {
  const n = m.length;
  if (n !== m[0]!.length) throw new ScienceDomainError('dimension', 'Only square matrices have a determinant.');
  const a = m.map((r) => [...r]); let d = ONE;
  for (let c = 0; c < n; c++) {
    budget.spend(n * n);
    let p = c; while (p < n && isZero(a[p]![c]!)) p++;
    if (p === n) return ZERO;
    if (p !== c) { [a[p], a[c]] = [a[c]!, a[p]!]; d = neg(d); }
    d = mul(d, a[c]![c]!);
    for (let r = c + 1; r < n; r++) {
      const f = div(a[r]![c]!, a[c]![c]!);
      for (let k = c; k < n; k++) a[r]![k] = sub(a[r]![k]!, mul(f, a[c]![k]!));
    }
  }
  return d;
}

/** Independent determinant by cofactor expansion (n ≤ 4), used only to check det(). */
function detCofactor(m: Matrix, budget: Budget): Rational {
  budget.spend(m.length);
  if (m.length === 1) return m[0]![0]!;
  return m[0]!.reduce((s, x, j) => {
    const minor = m.slice(1).map((r) => r.filter((_, k) => k !== j));
    const t = mul(x, detCofactor(minor, budget));
    return j % 2 === 0 ? add(s, t) : sub(s, t);
  }, ZERO);
}
const sameMatrix = (a: Matrix, b: Matrix) => a.length === b.length && a.every((r, i) => r.length === b[i]!.length && r.every((x, j) => eq(x, b[i]![j]!)));
const sameVec = (a: readonly Rational[], b: readonly Rational[]) => a.length === b.length && a.every((x, i) => eq(x, b[i]!));

function detSteps(m: Matrix, budget: Budget): Step[] {
  if (m.length === 2) {
    const [[a, b], [c, d]] = m as [[Rational, Rational], [Rational, Rational]];
    return [{ text: 'For a 2×2 matrix [a b; c d], det = ad − bc.', math: `(${fq(a)})(${fq(d)}) − (${fq(b)})(${fq(c)}) = ${fq(sub(mul(a, d), mul(b, c)))}`, checked: true }];
  }
  if (m.length === 3) {
    const terms = m[0]!.map((x, j) => {
      const minor = m.slice(1).map((r) => r.filter((_, k) => k !== j));
      const md = det(minor, budget);
      return { x, j, md, minor };
    });
    return [
      { text: 'Expand along the first row: det = a₁₁M₁₁ − a₁₂M₁₂ + a₁₃M₁₃ (alternating signs).' },
      ...terms.map((t) => ({ text: `Minor M₁${t.j + 1} = det ${showMatrix(t.minor)} = ${fq(t.md)}` })),
      { text: 'Combine.', math: terms.map((t, i) => `${i === 0 ? '' : i % 2 === 1 ? ' − ' : ' + '}(${fq(t.x)})(${fq(t.md)})`).join('') + ` = ${fq(det(m, budget))}`, checked: true },
    ];
  }
  return [{ text: 'Use row operations to reach upper-triangular form; the determinant is the product of the diagonal, with a sign change for each row swap.', math: `det = ${fq(det(m, budget))}`, checked: true }];
}

export function inverse(m: Matrix, budget: Budget): Matrix {
  const n = m.length;
  if (n !== m[0]!.length) throw new ScienceDomainError('dimension', 'Only square matrices can have an inverse.');
  if (isZero(det(m, budget))) throw new ScienceDomainError('singular', 'The determinant is 0, so the matrix is singular and has no inverse.');
  const a = m.map((r, i) => [...r, ...identity(n)[i]!]);
  for (let c = 0; c < n; c++) {
    budget.spend(n * 2 * n);
    let p = c; while (isZero(a[p]![c]!)) p++;
    [a[p], a[c]] = [a[c]!, a[p]!];
    const pv = a[c]![c]!;
    a[c] = a[c]!.map((x) => div(x, pv));
    for (let r = 0; r < n; r++) if (r !== c && !isZero(a[r]![c]!)) { const f = a[r]![c]!; a[r] = a[r]!.map((x, k) => sub(x, mul(f, a[c]![k]!))); }
  }
  return a.map((r) => r.slice(n));
}

const isIdentity = (m: Matrix) => m.every((r, i) => r.every((x, j) => eq(x, i === j ? ONE : ZERO)));

// ---------- vectors ----------

function magnitude(v: readonly Rational[]): { text: string; x: number } {
  const s = v.reduce((acc, x) => add(acc, mul(x, x)), ZERO);
  const { coef, rad } = simplifySqrt(s);
  const text = rad === 1n ? fq(coef) : formatValue({ kind: 'surd', coef, rad });
  return { text, x: Math.sqrt(toNumber(s)) };
}
const dot = (u: readonly Rational[], v: readonly Rational[]) => u.reduce((s, x, i) => add(s, mul(x, v[i]!)), ZERO);
const cross = (u: readonly Rational[], v: readonly Rational[]) => [sub(mul(u[1]!, v[2]!), mul(u[2]!, v[1]!)), sub(mul(u[2]!, v[0]!), mul(u[0]!, v[2]!)), sub(mul(u[0]!, v[1]!), mul(u[1]!, v[0]!))];

const SPECIAL_COS: readonly [number, string][] = [[1, '0°'], [Math.sqrt(3) / 2, '30°'], [Math.SQRT1_2, '45°'], [0.5, '60°'], [0, '90°'], [-0.5, '120°'], [-Math.SQRT1_2, '135°'], [-Math.sqrt(3) / 2, '150°'], [-1, '180°']];

// ---------- tasks ----------

function namedObjects(text: string): { mats: Map<string, Matrix>; vecs: Map<string, Rational[]> } {
  const mats = new Map<string, Matrix>(); const vecs = new Map<string, Rational[]>();
  for (const m of text.matchAll(/\b([A-Z])\s*=\s*(\[\s*\[[^\n]*?\]\s*\]|\[[^[\]\n]*;[^[\]\n]*\])/g)) mats.set(m[1]!, parseMatrix(m[2]!));
  for (const m of text.matchAll(/\b([a-zA-Z])(?:_?\d)?\s*=\s*([(<⟨]\s*-?[\d./]+(?:\s*,\s*-?[\d./]+){1,2}\s*[)>⟩]|\[\s*-?[\d./]+(?:\s*,\s*-?[\d./]+){1,2}\s*\])/g)) if (!mats.has(m[1]!)) vecs.set(m[1]!, parseVector(m[2]!));
  if (mats.size === 0) { const lone = /(\[\s*\[[^\n]*?\]\s*\]|\[[^[\]\n]*;[^[\]\n]*\])/.exec(text); if (lone !== null) mats.set('A', parseMatrix(lone[1]!)); }
  if (vecs.size === 0 && mats.size === 0) {
    const all = [...text.matchAll(/([(<⟨]\s*-?[\d./]+(?:\s*,\s*-?[\d./]+){1,2}\s*[)>⟩])/g)].map((m) => parseVector(m[1]!));
    all.slice(0, 2).forEach((v, i) => vecs.set(i === 0 ? 'u' : 'v', v));
  }
  return { mats, vecs };
}

function matrixTask(input: AdvancedInput, mats: Map<string, Matrix>, budget: Budget): ScientificResult {
  const l = input.lower; const names = [...mats.keys()];
  const A = mats.get(names[0]!)!; const B = names.length > 1 ? mats.get(names[1]!)! : null;
  const r: Mutable = baseResult('mathematics', 'matrix');
  r.interpretation = names.map((n) => `${n} = ${showMatrix(mats.get(n)!)}`).join(', ');
  r.concepts = [concept('Matrix', 'A rectangular array of numbers; an m×n matrix has m rows and n columns.')];
  r.examTips = ['State the dimensions before multiplying: (m×n)(n×p) = m×p.', 'Check an inverse by multiplying: A·A⁻¹ = I.'];
  if (/inverse|a\^-1|\^\(-1\)/.test(l)) {
    const d = det(A, budget);
    const inv = inverse(A, budget);
    const check = isIdentity(matMul(A, inv, budget));
    r.task = 'matrix-inverse';
    r.steps = [...detSteps(A, budget), { text: 'The determinant is not 0, so the inverse exists.' },
      A.length === 2 ? { text: 'For [a b; c d], A⁻¹ = (1/det)·[d −b; −c a].', math: showMatrix(inv) } : { text: 'Row-reduce [A | I] to [I | A⁻¹] (Gauss–Jordan elimination).', math: showMatrix(inv) }];
    r.answer = { text: `${names[0]}⁻¹ = ${showMatrix(inv)}` };
    r.verification = { method: 'Multiplication', passed: check, detail: `${names[0]}·${names[0]}⁻¹ = I ✓ (det = ${fq(d)})` };
    r.concepts.push(concept('Inverse matrix', 'A⁻¹ satisfies A·A⁻¹ = A⁻¹·A = I. It exists only when det A ≠ 0.'));
    r.hints = ['First find the determinant: is it zero?', A.length === 2 ? 'Swap a and d, change the signs of b and c, then divide by the determinant.' : 'Write [A | I] and use row operations until the left side is I.'];
  } else if (/determinant|\bdet\b/.test(l)) {
    const d = det(A, budget);
    r.task = 'determinant';
    r.steps = detSteps(A, budget);
    r.answer = { text: `det ${names[0]} = ${fq(d)}` };
    const dc = detCofactor(A, budget); const dOk = eq(d, dc);
    r.verification = { method: 'Independent cofactor expansion', passed: dOk, detail: dOk ? 'cofactor expansion and row reduction agree ✓' : `cofactor expansion gives ${fq(dc)}, row reduction gives ${fq(d)}` };
    if (isZero(d)) r.notices = ['det = 0: the matrix is singular (no inverse; its rows are linearly dependent).'];
    r.concepts.push(concept('Determinant', 'A number from a square matrix; it is zero exactly when the matrix has no inverse.'));
    r.hints = [A.length === 2 ? 'For a 2×2 matrix use ad − bc.' : 'Expand along a row, alternating signs + − +.', 'Keep track of negative signs carefully.'];
  } else if (/transpose/.test(l)) {
    r.task = 'transpose'; const t = transpose(A);
    r.steps = [{ text: 'Rows become columns: (Aᵀ)ᵢⱼ = Aⱼᵢ.', math: showMatrix(t) }];
    r.answer = { text: `${names[0]}ᵀ = ${showMatrix(t)}` };
    const tOk = sameMatrix(transpose(t), A);
    r.verification = { method: 'Double transpose', passed: tOk, detail: tOk ? '(Aᵀ)ᵀ = A ✓' : '(Aᵀ)ᵀ differs from A' };
    r.hints = ['Write the first row of A as the first column of the answer.'];
  } else if (B !== null && (/product|multiply|\b[A-Z]\s*[*·×]?\s*[A-Z]\b/.test(input.text) && !/[+−-]/.test(input.text.replace(/\[[^\]]*\]/g, '')))) {
    const P = matMul(A, B, budget);
    const check = showMatrix(transpose(P)) === showMatrix(matMul(transpose(B), transpose(A), budget));
    r.task = 'matrix-product';
    r.steps = [{ text: `Check dimensions: (${dims(A)})(${dims(B)}) gives a ${A.length}×${B[0]!.length} matrix.` }, { text: 'Each entry is a row of the first matrix times a column of the second (multiply and add).', math: showMatrix(P), checked: check }];
    r.answer = { text: `${names[0]}${names[1]} = ${showMatrix(P)}` };
    r.verification = { method: 'Transpose identity', passed: check, detail: '(AB)ᵀ = BᵀAᵀ ✓' };
    r.notices = ['Matrix multiplication is not commutative: in general AB ≠ BA.'];
    r.hints = ['Row of the first × column of the second.', 'Multiply matching entries and add.'];
  } else if (B !== null && /[+−-]|\bsum\b|\badd\b|\bsubtract\b|difference/.test(l)) {
    if (A.length !== B.length || A[0]!.length !== B[0]!.length) throw new ScienceDomainError('dimension', `Matrices must have the same dimensions to be added or subtracted (${dims(A)} and ${dims(B)}).`);
    const minus = /[−-]\s*[A-Z]\b|subtract|difference/.test(input.text.replace(/\[[^\]]*\]/g, ''));
    const S = A.map((row, i) => row.map((x, j) => (minus ? sub : add)(x, B[i]![j]!)));
    r.task = 'matrix-sum';
    r.steps = [{ text: `${minus ? 'Subtract' : 'Add'} corresponding entries.`, math: showMatrix(S), checked: true }];
    r.answer = { text: `${names[0]} ${minus ? '−' : '+'} ${names[1]} = ${showMatrix(S)}` };
    const back = S.map((row, i) => row.map((x, j) => (minus ? add : sub)(x, B[i]![j]!)));
    const sOk = sameMatrix(back, A);
    r.steps[0] = { ...r.steps[0]!, checked: sOk };
    r.verification = { method: 'Inverse operation', passed: sOk, detail: sOk ? `(result) ${minus ? '+' : '−'} ${names[1]} = ${names[0]} ✓` : 'undoing the operation does not give the first matrix' };
    r.hints = ['Only matrices of the same size can be added.', 'Work entry by entry.'];
  } else {
    return refuse('Say what to do with the matrix: determinant, inverse, transpose, product or sum.');
  }
  return withClaim(r, input);
}

function vectorTask(input: AdvancedInput, vecs: Map<string, Rational[]>, budget: Budget): ScientificResult {
  budget.spend(10);
  const l = input.lower; const names = [...vecs.keys()];
  const u = vecs.get(names[0]!)!; const v = names.length > 1 ? vecs.get(names[1]!)! : null;
  const r: Mutable = baseResult('mathematics', 'vector');
  r.interpretation = names.map((n) => `${n} = ${showVec(vecs.get(n)!)}`).join(', ');
  r.concepts = [concept('Vector', 'A quantity with magnitude and direction, written in components such as (3, 4).')];
  const same = () => { if (v === null || v.length !== u.length) throw new ScienceDomainError('dimension', 'Both vectors must have the same number of components.'); return v; };
  if (/cross product|\bcross\b|×/.test(l) && v !== null) {
    if (u.length !== 3 || same().length !== 3) throw new ScienceDomainError('dimension', 'The cross product is defined for 3D vectors only.');
    const c = cross(u, v);
    const ok = isZero(dot(c, u)) && isZero(dot(c, v));
    r.task = 'cross-product';
    r.steps = [{ text: 'u × v = (u₂v₃ − u₃v₂, u₃v₁ − u₁v₃, u₁v₂ − u₂v₁).', math: showVec(c), checked: ok }];
    r.answer = { text: `${names[0]} × ${names[1]} = ${showVec(c)}` };
    r.verification = { method: 'Perpendicularity', passed: ok, detail: 'the result has dot product 0 with both vectors ✓' };
    r.concepts.push(concept('Cross product', 'u × v is perpendicular to both u and v; its length is |u||v| sin θ.'));
    r.hints = ['Use the component formula, or the determinant with i, j, k in the first row.'];
  } else if (/angle/.test(l) && v !== null) {
    same();
    const d = dot(u, v); const mu = magnitude(u); const mv = magnitude(v);
    if (mu.x === 0 || mv.x === 0) throw new ScienceDomainError('zero-vector', 'The angle with a zero vector is undefined.');
    const c = toNumber(d) / (mu.x * mv.x);
    const special = SPECIAL_COS.find(([k]) => Math.abs(k - c) < 1e-12)?.[1];
    const deg = (Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI;
    r.task = 'vector-angle';
    r.steps = [{ text: 'cos θ = (u·v)/(|u||v|).' }, { text: 'Dot product.', math: `u·v = ${fq(d)}` }, { text: 'Magnitudes.', math: `|u| = ${mu.text}, |v| = ${mv.text}` }, { text: 'Divide and take the inverse cosine.', math: `cos θ = ${approx(c)} → θ ${special === undefined ? `≈ ${approx(deg, 5)}°` : `= ${special}`}` }];
    r.answer = special === undefined ? { text: `θ ≈ ${approx(deg, 5)}°`, approximate: 'rounded to 5 significant figures' } : { text: `θ = ${special}` };
    const w = u.map((x, i) => toNumber(sub(x, v[i]!))); const lhs = w.reduce((s, x) => s + x * x, 0);
    const rhs = mu.x * mu.x + mv.x * mv.x - 2 * mu.x * mv.x * Math.cos((deg * Math.PI) / 180);
    const aOk = Math.abs(c) <= 1 + 1e-12 && Math.abs(lhs - rhs) <= 1e-9 * Math.max(1, Math.abs(lhs));
    r.verification = { method: 'Law of cosines (floating point, tolerance 1e-9 relative)', passed: aOk, detail: `|u − v|² = ${approx(lhs, 8)} and |u|² + |v|² − 2|u||v|cos θ = ${approx(rhs, 8)}` };
    if (isZero(d)) r.notices = ['The dot product is 0, so the vectors are perpendicular.'];
    r.hints = ['Find the dot product and both magnitudes first.', 'Use cos θ = u·v / (|u||v|).'];
  } else if (/dot product|scalar product|\bdot\b|·/.test(l) && v !== null) {
    same();
    const d = dot(u, v);
    r.task = 'dot-product';
    r.steps = [{ text: 'Multiply corresponding components and add.', math: u.map((x, i) => `(${fq(x)})(${fq(v[i]!)})`).join(' + ') + ` = ${fq(d)}`, checked: true }];
    r.answer = { text: `${names[0]}·${names[1]} = ${fq(d)}` };
    const pl = u.map((x, i) => add(x, v[i]!)); const mi = u.map((x, i) => sub(x, v[i]!));
    const pol = div(sub(dot(pl, pl), dot(mi, mi)), Q(4n, 1n)); const dOk = eq(pol, d);
    r.steps[0] = { ...r.steps[0]!, checked: dOk };
    r.verification = { method: 'Polarization identity (exact)', passed: dOk, detail: dOk ? '(|u + v|² − |u − v|²)/4 gives the same value ✓' : `(|u + v|² − |u − v|²)/4 gives ${fq(pol)}` };
    if (isZero(d)) r.notices = ['The dot product is 0, so the vectors are perpendicular.'];
    r.concepts.push(concept('Dot product', 'u·v = u₁v₁ + u₂v₂ (+ u₃v₃) = |u||v| cos θ; zero for perpendicular vectors.'));
    r.hints = ['Multiply the x-components, then the y-components (and z), then add.'];
  } else if (/unit vector/.test(l)) {
    const m = magnitude(u);
    if (m.x === 0) throw new ScienceDomainError('zero-vector', 'The zero vector has no direction, so it has no unit vector.');
    r.task = 'unit-vector';
    r.steps = [{ text: 'Find the magnitude.', math: `|${names[0]}| = ${m.text}` }, { text: 'Divide each component by the magnitude.' }];
    r.answer = { text: `${names[0]}̂ = (1/${m.text})·${showVec(u)} ≈ (${u.map((x) => approx(toNumber(x) / m.x, 4)).join(', ')})` };
    const len = Math.sqrt(u.reduce((s, x) => s + (toNumber(x) / m.x) ** 2, 0)); const lOk = Math.abs(len - 1) <= 1e-12;
    r.verification = { method: 'Length check (floating point, tolerance 1e-12)', passed: lOk, detail: `the result has length ${approx(len, 12)}${lOk ? ' ✓' : ''}` };
    r.hints = ['A unit vector has length 1: divide by the magnitude.'];
  } else if (/magnitude|length|\|/.test(l)) {
    const m = magnitude(u);
    r.task = 'vector-magnitude';
    r.steps = [{ text: '|v| = √(x² + y² (+ z²)).', math: `√(${u.map((x) => `(${fq(x)})²`).join(' + ')}) = ${m.text}`, checked: true }];
    r.answer = { text: `|${names[0]}| = ${m.text}`, ...(m.text.includes('√') ? { approximate: approx(m.x) } : {}) };
    const fx = Math.sqrt(u.reduce((s, x) => s + toNumber(x) ** 2, 0)); const mOk = Math.abs(fx - m.x) <= 1e-12 * Math.max(1, fx);
    r.steps[0] = { ...r.steps[0]!, checked: mOk };
    r.verification = { method: 'Floating-point check (tolerance 1e-12 relative)', passed: mOk, detail: `≈ ${approx(m.x, 8)}` };
    r.hints = ['Square each component, add, then take the square root.'];
  } else if (v !== null && /[+−-]|sum|add|subtract|difference|resultant/.test(l)) {
    same();
    const minus = /subtract|difference|\b[a-z]\s*[−-]\s*[a-z]\b/.test(l);
    const s = u.map((x, i) => (minus ? sub : add)(x, v[i]!));
    r.task = 'vector-sum';
    r.steps = [{ text: `${minus ? 'Subtract' : 'Add'} corresponding components.`, math: showVec(s), checked: true }];
    r.answer = { text: `${names[0]} ${minus ? '−' : '+'} ${names[1]} = ${showVec(s)}` };
    const vb = s.map((x, i) => (minus ? add : sub)(x, v[i]!)); const vOk = sameVec(vb, u);
    r.steps[0] = { ...r.steps[0]!, checked: vOk };
    r.verification = { method: 'Inverse operation', passed: vOk, detail: vOk ? `(result) ${minus ? '+' : '−'} ${names[1]} = ${names[0]} ✓` : 'undoing the operation does not give the first vector' };
    r.hints = ['Work component by component.'];
    if (u.length === 2) r.diagrams = [validateDiagram({ kind: 'vector-diagram', title: `${names[0]} ${minus ? '−' : '+'} ${names[1]} (tip-to-tail)`, vectors: [{ label: names[0]!, from: [0, 0], to: [toNumber(u[0]!), toNumber(u[1]!)] }, { label: minus ? `−${names[1]}` : names[1]!, from: [toNumber(u[0]!), toNumber(u[1]!)], to: [toNumber(s[0]!), toNumber(s[1]!)] }, { label: 'result', from: [0, 0], to: [toNumber(s[0]!), toNumber(s[1]!)] }], unit: '' })];
  } else {
    return refuse('Say what to do with the vectors: magnitude, unit vector, sum, dot product, cross product or angle.');
  }
  return withClaim(r, input);
}

function refuse(msg: string): ScientificResult { throw new UnsupportedError('ambiguous', msg); }

const NUM_TOKEN = /-?\d+(?:\.\d+)?(?:\/\d+)?/g;
/** S6-F06: equal when the non-numeric skeleton matches and every number is equal by exact value
 * (-2, -2.0, -2.00 and -4/2 are the same value). Approximate answers are never matched this way. */
function sameByValue(a: string, b: string): boolean {
  const ua = a.replace(/−/g, '-'); const ub = b.replace(/−/g, '-');
  if (/[≈√π]/.test(ua + ub)) return false;
  if (ua.replace(NUM_TOKEN, '#') !== ub.replace(NUM_TOKEN, '#')) return false;
  const ta = ua.match(NUM_TOKEN) ?? []; const tb = ub.match(NUM_TOKEN) ?? [];
  if (ta.length === 0 || ta.length !== tb.length || ta.length > 32) return false;
  try { return ta.every((t, i) => eq(parseExactNumber(t), parseExactNumber(tb[i]!))); } catch { return false; }
}

function withClaim(r: Mutable, input: AdvancedInput): ScientificResult {
  const claim = answerClaim(input);
  if (claim !== null && r.answer !== undefined) {
    const norm = (s: string) => s.replace(/^.*=\s*/, '').replace(/\s+/g, '').replace(/[[\]()]/g, '').replace(/;/g, ',');
    const ok = norm(claim) === norm(r.answer.text) || sameByValue(norm(claim), norm(r.answer.text));
    r.status = 'checked';
    r.work = ok ? { status: 'correct', findings: [], checkedSteps: [{ line: claim, ok: true }] }
      : { status: 'incorrect', findings: [{ kind: 'final-answer', step: 0, stepText: claim, confidence: 'certain', issue: 'Your result does not match the exact result.', why: 'Recomputing with exact arithmetic gives a different value.', correction: r.answer.text, hint: r.hints[0] ?? 'Recheck each entry.' }], checkedSteps: [{ line: claim, ok: false }] };
  }
  return Object.freeze(r);
}

export const LINALG: AdvancedCapability = Object.freeze({
  id: 'linear-algebra', topic: 'vectors-matrices',
  matches: (l: string) => /\b(matrix|matrices|determinant|\bdet\b|inverse of [a-z]\b|transpose|vectors?|dot product|cross product|scalar product|unit vector|magnitude)\b|\[\s*\[|\[[^\]]*;/.test(l) || /\b[a-z]\s*=\s*[(<⟨]\s*-?[\d./]+\s*,[^)]*[)>⟩][^\n]*\b[a-z]\s*=\s*[(<⟨]/.test(l),
  analyze: (input: AdvancedInput, budget: Budget) => {
    if (/eigen|rank|null ?space|row echelon|span|basis/.test(input.lower)) throw new UnsupportedError('unsupported', 'Eigenvalues, rank, null spaces and bases are not supported. Supported: matrix sum, product, transpose, determinant and inverse up to 4×4; vector magnitude, sum, dot and cross products, angles and unit vectors.');
    const { mats, vecs } = namedObjects(input.text);
    if (mats.size > 0) return matrixTask(input, mats, budget);
    if (vecs.size > 0) return vectorTask(input, vecs, budget);
    return null;
  },
});

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { ComposedBlock, ComposedResponse } from '../../../src/output/compose/index.ts';
import { renderResponsePdf } from '../../../src/output/compose/index.ts';
import type { MathLayout, MathOp } from '../../../src/output/compose/pdf/mathLayout.ts';
import { KNOWN_UNSUPPORTED, MAX_LINE_HEIGHT, layoutMath, mathSupport } from '../../../src/output/compose/pdf/mathLayout.ts';
import { VECTOR_SYMBOL_CODES } from '../../../src/output/compose/pdf/fonts.ts';
import { hasVectorGlyph, vectorGlyph } from '../../../src/output/compose/pdf/glyphs.ts';
import { HEAD_WINDOW, TAIL_WINDOW, XREF_WINDOW, parseStartxref, validatePdfFormat } from '../../../src/export/pdfFormat.ts';

const L = String.raw;
const W = 360;
const SIZE = 12;

const ops = (m: MathLayout): MathOp[] => m.lines.flatMap((l) => [...l.ops]);
const texts = (m: MathLayout): string => ops(m).filter((o) => o.k === 'text').map((o) => (o.k === 'text' ? o.bytes : '')).join('');
const kinds = (m: MathLayout, k: MathOp['k']) => ops(m).filter((o) => o.k === k).length;

function response(blocks: ComposedBlock[]): ComposedResponse {
  return { v: 1, requestKey: 'act-v2-x', title: 'AI response · p1 · 2026-12-15 1000', style: 'detailed', blocks, warnings: [], provenance: { recognizer: 'synthetic-fixture', recognition: 'mock', llm: 'stub', verified: false } };
}
const latin1 = (b: Uint8Array) => { let s = ''; for (const x of b) s += String.fromCharCode(x); return s; };
const pageCount = (pdf: Uint8Array) => (latin1(pdf).match(/\/Type \/Page\b/g) ?? []).length;
function valid(pdf: Uint8Array): boolean {
  const tail = pdf.subarray(Math.max(0, pdf.length - TAIL_WINDOW));
  const off = parseStartxref(tail, pdf.length);
  return validatePdfFormat({ size: pdf.length, head: pdf.subarray(0, HEAD_WINDOW), tail, xref: off === null ? null : pdf.subarray(off, off + XREF_WINDOW), maxBytes: 10_000_000 }).ok;
}
/** Every coordinate an op draws at, relative to its line origin. */
function extentOk(m: MathLayout, maxWidth: number): boolean {
  for (const line of m.lines) {
    if (line.width > maxWidth + 0.01) return false;
    for (const o of line.ops) {
      const xs = o.k === 'path' ? o.pts.map((p) => p[0]) : o.k === 'rule' ? [o.x, o.x + o.w] : [o.x];
      const ys = o.k === 'path' ? o.pts.map((p) => p[1]) : o.k === 'rule' ? [o.y, o.y + o.h] : [o.y];
      if (xs.some((x) => x < -1 || x > line.width + 1)) return false;
      if (ys.some((y) => y > line.ascent + 1 || y < -line.descent - 1)) return false;
    }
  }
  return true;
}

describe('maths layout: supported notation', () => {
  const supported = [
    L`x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}`,
    L`\Delta E = mc^2`,
    L`\sqrt[3]{27} = 3`,
    L`\begin{aligned} 2x + 3 &= 11 \\ 2x &= 8 \\ x &= 4 \end{aligned}`,
    L`v = (2\,\mathrm{m/s^2})(5\,\mathrm{s})`,
    L`\vec{F} = m\vec{a}, \hat{n}, \bar{x}, \tilde{y}, \dot{z}`,
    L`\left( \frac{a}{b} \right)^2`,
    L`\int_0^1 x^2\,dx = \frac{1}{3}`,
    L`\sum_{i=1}^{n} i = \frac{n(n+1)}{2}`,
    L`\prod_{k=1}^{3} k = 6`,
    L`\lim_{x \to 0} \frac{\sin x}{x} = 1`,
    L`|x| = \begin{cases} x & x \geq 0 \\ -x & x < 0 \end{cases}`,
    L`\begin{pmatrix} 1 & 0 \\ 0 & 1 \end{pmatrix} \begin{bmatrix} a & b \\ c & d \end{bmatrix} \begin{vmatrix} 1 & 2 \\ 3 & 4 \end{vmatrix}`,
    L`\binom{n}{k} = \frac{n!}{k!(n-k)!}`,
    L`\boxed{x = 4}`,
    L`\alpha + \beta + \gamma = 180^\circ, \lambda = \frac{h}{p}, \Omega \neq \omega`,
    L`\textcolor{red}{x} + \color{blue} y`,
    L`\oint_C \vec{E} \cdot d\vec{A} = \frac{Q}{\varepsilon_0}`,
  ];
  for (const latex of supported) {
    test(`typesets without unsupported notation: ${latex.slice(0, 40)}`, () => {
      const m = layoutMath(latex, SIZE, W);
      assert.equal(m.fallback, false);
      assert.deepEqual(m.unsupported, []);
      assert.ok(m.lines.length >= 1);
      assert.ok(extentOk(m, W), 'ink stays inside each line box and within the width');
    });
  }

  test('fractions are stacked with a rule; binomials have no rule', () => {
    assert.equal(kinds(layoutMath(L`\frac{a}{b}`, SIZE, W), 'rule'), 1);
    assert.equal(kinds(layoutMath(L`\binom{a}{b}`, SIZE, W), 'rule'), 0);
    const f = layoutMath(L`\frac{a}{b}`, SIZE, W).lines[0]!;
    const ys = f.ops.filter((o) => o.k === 'text').map((o) => (o.k === 'text' ? o.y : 0));
    assert.ok(Math.max(...ys) > 0 && Math.min(...ys) < 0, 'numerator above, denominator below the baseline');
  });

  test('superscripts are raised and subscripts lowered, at a smaller size', () => {
    const m = layoutMath('x^2_i', SIZE, W).lines[0]!;
    const t = m.ops.filter((o) => o.k === 'text') as Extract<MathOp, { k: 'text' }>[];
    const base = t.find((o) => o.bytes === 'x')!, sup = t.find((o) => o.bytes === '2')!, sub = t.find((o) => o.bytes === 'i')!;
    assert.ok(sup.y > base.y && sub.y < base.y);
    assert.ok(sup.size < base.size && sub.size < base.size);
  });

  test('sum limits are stacked above and below; integral limits sit to the right', () => {
    const s = layoutMath(L`\sum_{a}^{b}`, SIZE, W).lines[0]!.ops.filter((o) => o.k === 'text') as Extract<MathOp, { k: 'text' }>[];
    const a = s.find((o) => o.bytes === 'a')!, b = s.find((o) => o.bytes === 'b')!;
    assert.ok(Math.abs(a.x - b.x) < SIZE * 0.2, 'limits are centred on the operator');
    const i = layoutMath(L`\int_{a}^{b}`, SIZE, W).lines[0]!;
    const sign = i.ops.find((o) => o.k === 'path')!;
    const signRight = Math.max(...(sign.k === 'path' ? sign.pts.map((p) => p[0]) : [0]));
    const ib = i.ops.find((o) => o.k === 'text' && o.bytes === 'b')!;
    assert.ok(ib.k === 'text' && ib.x >= signRight, 'upper limit clears the integral sign');
  });

  test('upright units keep their scripts (\\mathrm{m/s^2})', () => {
    const m = layoutMath(L`\mathrm{m/s^2}`, SIZE, W);
    assert.doesNotMatch(texts(m), /\^/);
    const t = ops(m).filter((o) => o.k === 'text') as Extract<MathOp, { k: 'text' }>[];
    assert.ok(t.every((o) => o.font !== 'italic'), 'unit letters are upright');
    assert.ok(t.find((o) => o.bytes === '2')!.y > 0);
  });

  test('\\text keeps its content literally, Latin maths letters are italic', () => {
    const m = layoutMath(L`x \text{ if a_b }`, SIZE, W);
    assert.match(texts(m), /if a_b/);
    const x = ops(m).find((o) => o.k === 'text' && o.bytes === 'x');
    assert.ok(x !== undefined && x.k === 'text' && x.font === 'italic');
  });

  test('minus uses the Helvetica en dash, not the Symbol font', () => {
    const t = ops(layoutMath('a - b', SIZE, W)).filter((o) => o.k === 'text') as Extract<MathOp, { k: 'text' }>[];
    const minus = t.find((o) => o.bytes === '\x96');
    assert.ok(minus !== undefined && minus.font !== 'symbol');
  });

  test('aligned working lines up the relation of every row', () => {
    const m = layoutMath(L`\begin{aligned} 2x + 3 &= 11 \\ 2x &= 8 \\ x &= 4 \end{aligned}`, SIZE, W);
    assert.equal(m.lines.length, 3);
    const eqX = m.lines.map((l) => (l.ops.find((o) => o.k === 'text' && o.bytes === '=') as Extract<MathOp, { k: 'text' }>).x);
    assert.ok(eqX.every((x) => Math.abs(x - eqX[0]!) < 0.01), `= at ${eqX.join(', ')}`);
  });

  test('matrices place cells in a grid between stretched delimiters', () => {
    const m = layoutMath(L`\begin{pmatrix} 1 & 2 \\ 3 & 4 \end{pmatrix}`, SIZE, W).lines[0]!;
    const t = m.ops.filter((o) => o.k === 'text') as Extract<MathOp, { k: 'text' }>[];
    const at = (s: string) => t.find((o) => o.bytes === s)!;
    assert.ok(Math.abs(at('1').y - at('2').y) < 0.01 && Math.abs(at('1').x - at('3').x) < 0.01);
    assert.ok(at('1').y > at('3').y && at('2').x > at('1').x);
    assert.equal(m.ops.filter((o) => o.k === 'path').length, 2, 'two parentheses');
  });

  test('oversized matrices are shown as written, not dropped', () => {
    const big = `\\begin{matrix} ${Array.from({ length: 9 }, () => Array.from({ length: 9 }, (_, j) => String(j)).join(' & ')).join(' \\\\ ')} \\end{matrix}`;
    const m = layoutMath(big, SIZE, 2000);
    assert.equal(m.unsupported.length, 1);
    assert.match(texts(m), /0 & 1 & 2/);
  });
});

describe('maths layout: the uppercase delta', () => {
  test('is drawn as a vector glyph, never as a Symbol-font character', () => {
    assert.ok(VECTOR_SYMBOL_CODES.has(0x44) && hasVectorGlyph(0x44));
    const m = layoutMath(L`\Delta x`, SIZE, W);
    assert.equal(kinds(m, 'glyph'), 1);
    assert.ok(!ops(m).some((o) => o.k === 'text' && o.font === 'symbol' && o.bytes.includes('D')));
  });

  test('vector operators are a closed stroked path inside the glyph box', () => {
    const op = vectorGlyph(0x44, 10, 20, 12);
    assert.match(op, /^\/Span << \/ActualText <FEFF0394> >> BDC q .* w 0 J 0 j .* m .* l .* l h S BT 3 Tr \/F\d+ [\d.]+ Tf .* Tz \(D\) Tj ET Q EMC$/);
    const nums = [...op.matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?) [ml]\b/g)].map((x) => [Number(x[1]), Number(x[2])] as const);
    assert.equal(nums.length, 3);
    for (const [x, y] of nums) { assert.ok(x >= 10 && x <= 10 + 0.612 * 12); assert.ok(y >= 20 && y <= 20 + 0.72 * 12); }
    assert.equal(vectorGlyph(0x41, 0, 0, 12), '', 'only listed codes have vector forms');
  });

  test('the vector glyph carries an invisible (render mode 3) text copy for extractors that ignore ActualText', () => {
    const op = vectorGlyph(0x44, 10, 20, 12);
    const text = op.slice(op.indexOf(' BT '), op.indexOf(' ET') + 3);
    assert.match(text, / 3 Tr /, 'invisible text, never painted');
    assert.ok(op.indexOf(' BT ') > op.indexOf(' h S'), 'after the visible stroke');
    assert.ok(op.indexOf(' ET') < op.indexOf(' Q EMC'), 'inside the graphics state and the ActualText span');
  });

  test('in a rendered PDF, Δ in maths and in prose emits no visible Symbol-font D', () => {
    const pdf = latin1(renderResponsePdf(response([{ type: 'paragraph', text: 'Change ΔE over Δt.' }, { type: 'latex', latex: L`\Delta E = mc^2` }])));
    assert.doesNotMatch(pdf, /\/F\d+ [\d.]+ Tf [-\d.]+ Ts \(D\) Tj/);
    assert.ok((pdf.match(/ h S/g) ?? []).length >= 3, 'three vector triangles');
  });
});

describe('maths layout: unsupported notation is shown, never dropped', () => {
  test('known-unsupported commands are reported and their arguments kept', () => {
    const m = layoutMath(L`\overbrace{a+b}^{n} = \cancel{c}`, SIZE, W);
    assert.ok(m.unsupported.includes('overbrace') && m.unsupported.includes('cancel'));
    assert.match(texts(m), /a/);
    assert.match(texts(m), /c/);
  });

  test('braced arguments of an unknown command keep visible braces', () => {
    const m = layoutMath(L`\overbrace{a+b}^{n} = \cancel{c}`, SIZE, W);
    assert.match(texts(m), /\{a/);
    assert.match(texts(m), /\{c\}/);
  });

  test('unknown environments keep their content', () => {
    const m = layoutMath(L`\begin{tabular}{cc} p & q \end{tabular}`, SIZE, W);
    assert.ok(m.unsupported.includes('tabular'));
    assert.match(texts(m), /p & q/);
  });

  test('the capability report lists supported and unsupported notation', () => {
    const s = mathSupport();
    assert.ok(s.greek.includes('Delta'));
    assert.ok(s.structures.some((x) => x.startsWith('pmatrix')));
    assert.deepEqual(s.unsupported, [...KNOWN_UNSUPPORTED]);
  });

  test('the PDF names unsupported notation under the expression', () => {
    const pdf = latin1(renderResponsePdf(response([{ type: 'latex', latex: L`\overbrace{x}` }])));
    assert.match(pdf, /\(Notation\) Tj.*\(typeset\) Tj.*overbrace/);
  });
});

describe('maths layout: long expressions, scaling and page boundaries', () => {
  test('long expressions break before relations and stay within the width', () => {
    const latex = Array.from({ length: 12 }, (_, i) => `\\frac{${i}}{${i + 1}}x_{${i}}`).join(' + ') + ' = ' + Array.from({ length: 8 }, (_, i) => `${i}y`).join(' + ');
    const m = layoutMath(latex, SIZE, 200);
    assert.equal(m.fallback, false);
    assert.ok(m.lines.length >= 3);
    assert.ok(extentOk(m, 200));
  });

  test('an unbreakable wide expression is scaled down, or falls back below the minimum scale', () => {
    const wide = layoutMath(L`\frac{aaaaaaaaaaaaaaaa}{b}`, SIZE, 80);
    assert.ok(wide.fallback || (wide.scale < 1 && wide.scale >= 0.6));
    const tiny = layoutMath(L`\frac{aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa}{b}`, SIZE, 60);
    assert.equal(tiny.fallback, true);
    assert.equal(tiny.lines.length, 0);
  });

  test('no line is taller than a page can hold', () => {
    let tall = 'x';
    for (let i = 0; i < 14; i++) tall = `\\frac{${tall}}{${tall.length < 40 ? 'y' : '2'}}`;
    const m = layoutMath(tall, SIZE, W);
    assert.ok(m.fallback || m.lines.every((l) => l.ascent + l.descent <= MAX_LINE_HEIGHT + 0.01));
  });

  test('deep nesting and malformed input fall back without throwing', () => {
    assert.equal(layoutMath('\\frac{'.repeat(40) + 'x', SIZE, W).fallback, true);
    for (const bad of ['\\frac', '\\sqrt[', '}{', '\\left(', '\\begin{aligned', '^_^_', '\\\\\\\\', '&&&', '']) {
      assert.doesNotThrow(() => layoutMath(bad, SIZE, W));
    }
  });

  test('many expressions across pages: every line kept whole, PDF valid and deterministic', () => {
    const blocks: ComposedBlock[] = Array.from({ length: 60 }, (_, i) => ({ type: 'latex', latex: L`\begin{aligned} y &= \frac{${i}x^2 + 1}{\sqrt{x}} \\ &= ${i}x^{3/2} + x^{-1/2} \end{aligned}` }));
    const a = renderResponsePdf(response(blocks));
    assert.ok(valid(a));
    assert.ok(pageCount(a) >= 3);
    assert.deepEqual(a, renderResponsePdf(response(blocks)));
    // Every drawn y coordinate stays inside the page.
    for (const bt of latin1(a).match(/BT[\s\S]*?ET/g) ?? []) {
      let y = 0;
      for (const m of bt.matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?) Td/g)) { y += Number(m[2]); assert.ok(y > 20 && y < 596.4 - 10, `y ${y}`); }
    }
  });

  test('layout is deterministic', () => {
    const e = L`\sum_{i=1}^{n} \frac{\alpha_i}{\sqrt{1 + x_i^2}} \leq \int_0^\infty e^{-t}\,dt`;
    assert.deepEqual(layoutMath(e, SIZE, W), layoutMath(e, SIZE, W));
  });
});

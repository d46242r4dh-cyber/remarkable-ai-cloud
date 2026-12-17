// Agent 3: recognized mathematics (LaTeX from a recogniser, Unicode symbols, escaped characters,
// placeholders). A reading that could change the question is never chosen silently: it is
// asked about. Expected values worked by hand. Synthetic only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createMathSolver } from '../../../../src/subjects/math/solver.ts';
import { request, signal } from '../../../fixtures/subjects/requests.ts';

const m = createMathSolver();
const analyze = (lines: string[]) => m.analyze(request(lines, { subject: 'mathematics', mode: 'full-explanation', hintsFirst: false }), signal());

describe('an unbraced exponent or subscript in LaTeX is asked about, never re-read', () => {
  // In LaTeX only the first character after ^ or _ is raised or lowered: 2^23 is 2²3, not 2^{23}.
  for (const [name, line] of [['2^23', '$2^23'], ['x^23', '$x^23'], ['2^10', '$2^10'], ['x^2.5', '$x^2.5'], ['spaced 2^ 23', '$2^ 23'], ['x_12', '$x_12+1']]) {
    test(`${name} is ambiguous`, async () => {
      const r = await analyze([line!]);
      assert.equal(r.status, 'ambiguous', `${r.status}: ${r.answer?.text ?? r.reason}`);
      assert.equal(r.answer, undefined);
      assert.match(r.reason ?? '', /brackets|braces/i);
    });
  }
  test('the reason quotes what was read and both readings', async () => {
    const r = await analyze(['$2^23']);
    assert.match(r.reason ?? '', /2\^23/);
    assert.match(r.reason ?? '', /2\^\{?23\}?/);
    assert.match(r.reason ?? '', /2\^\{?2\}?/);
  });
  test('braced exponents and subscripts are read as written', async () => {
    const a = await analyze(['$2^{23}']);
    assert.equal(a.status, 'solved', a.reason);
    assert.equal(a.answer?.text, '8388608');
    const b = await analyze(['$x_{12}+1']);
    assert.equal(b.status, 'solved', b.reason);
  });
  test('typed caret notation in a text line is unchanged: the whole number is the exponent', async () => {
    const r = await analyze(['Evaluate 2^23']);
    assert.equal(r.answer?.text, '8388608');
  });
  test('single-character exponents, and exponents followed by a letter or operator, are not affected', async () => {
    for (const [line, want] of [['$x^2+1=5', 'x = -2 or x = 2'], ['$x^2x', 'x^3'], ['$10^-2', '1/100']] as const) {
      const r = await analyze([line]);
      assert.equal(r.status, 'solved', `${line}: ${r.reason}`);
      assert.equal(r.answer?.text, want, line);
    }
  });
});

describe('Unicode superscripts written together are one exponent', () => {
  test('2²³ is 2^23, not 2^(2^3)', async () => {
    const r = await analyze(['Evaluate 2²³']);
    assert.equal(r.status, 'solved', r.reason);
    assert.equal(r.answer?.text, '8388608');
  });
  test('a superscript minus sign belongs to the exponent: 10⁻² = 1/100', async () => {
    const r = await analyze(['Evaluate 10⁻²']);
    assert.equal(r.status, 'solved', r.reason);
    assert.equal(r.answer?.text, '1/100');
  });
  test('separate superscripts stay separate: x²·x³ = x^5', async () => {
    const r = await analyze(['Simplify x²·x³']);
    assert.equal(r.answer?.text, 'x^5');
  });
});

describe('characters the recogniser escapes in LaTeX', () => {
  test('\\% is a percent sign: 15\\% of 80 = 12', async () => {
    const r = await analyze(['$15\\% of 80']);
    assert.equal(r.status, 'solved', r.reason);
    assert.equal(r.answer?.text, '12');
  });
  test('"% of" in a maths block is read as in a text line', async () => {
    const r = await analyze(['$15% of 80']);
    assert.equal(r.status, 'solved', r.reason);
    assert.equal(r.answer?.text, '12');
  });
  test('a caret written inline (\\textasciicircum{}) is caret notation: the digits after it are the exponent', async () => {
    const a = await analyze(['$2\\textasciicircum{}23']);
    assert.equal(a.status, 'solved', a.reason);
    assert.equal(a.answer?.text, '8388608');
    const b = await analyze(['$x\\textasciicircum{}2+1=5']);
    assert.equal(b.answer?.text, 'x = -2 or x = 2');
  });
  test('other escaped characters are still refused, not dropped', async () => {
    for (const line of ['$2\\textbackslash{}3', '$\\{x\\}', '$2\\textasciitilde{}3', '$x\\_1+2']) {
      const r = await analyze([line]);
      assert.notEqual(r.status, 'solved', line);
    }
  });
});

describe('recognition placeholders are never part of the question', () => {
  // Agent 2's reading path marks what it could not transcribe: a figure becomes a 'diagram' block
  // "[graph]", "[table]" or "[diagram]"; unread ink inside a line becomes "[unreadable]".
  const req = (lines: string[], context?: string[]) => {
    const r = request(lines.map((l) => (l.startsWith('#') ? l.slice(1) : l)), { subject: 'mathematics', mode: 'full-explanation', hintsFirst: false, ...(context === undefined ? {} : { context }) });
    return { ...r, question: r.question.map((b, i) => (lines[i]!.startsWith('#') ? { ...b, kind: 'diagram' as const } : b)) };
  };
  test('a [graph] placeholder is not the instruction "graph"', async () => {
    const without = await m.analyze(req(['$y=2x+1']), signal());
    for (const lines of [['#[graph]', '$y=2x+1'], ['[graph]', '$y=2x+1']]) {
      const r = await m.analyze(req(lines), signal());
      assert.equal(r.status, without.status, lines.join(' / '));
      assert.doesNotMatch(r.interpretation ?? '', /^Graph/);
    }
  });
  test('the written question is answered, with a note that the figure was not read', async () => {
    const r = await m.solve(req(['#[table]', 'Solve 2x+3=7']), signal());
    assert.ok(r.sections.some((s) => /x = 2/.test(s.text)));
    assert.ok(r.warnings.some((w) => /table/i.test(w) && /not (be )?read/i.test(w)), r.warnings.join(' | '));
  });
  test('a page with only an unread figure is refused with the reason', async () => {
    const r = await m.analyze(req(['#[diagram]']), signal());
    assert.equal(r.status, 'unsupported');
    assert.match(r.reason ?? '', /diagram/i);
    assert.match(r.reason ?? '', /could not be read/i);
  });
  test('[unreadable] in the question asks for the handwriting again, it is never answered around', async () => {
    for (const line of ['Solve 2x + 3 = 7 [unreadable]', '$2x+[unreadable]=7']) {
      const r = await m.analyze(req([line]), signal());
      assert.equal(r.status, 'ambiguous', line);
      assert.match(r.reason ?? '', /could not be read/i, line);
    }
  });
  test('[unclear: a | b] lists the readings and chooses none', async () => {
    const r = await m.analyze(req(['Solve 2x + [unclear: 3 | 8] = 11']), signal());
    assert.equal(r.status, 'ambiguous');
    assert.equal(r.answer, undefined);
    assert.match(r.reason ?? '', /"3" or "8"/);
  });
  test('an unreadable context line is left out; the question is still answered', async () => {
    const r = await m.analyze(req(['Solve 2x + 3 = 7'], ['[unreadable] notes from last week']), signal());
    assert.equal(r.status, 'solved', r.reason);
    assert.equal(r.answer?.text, 'x = 2');
  });
});

describe('derivative notation', () => {
  test('a second derivative is answered with the second derivative, never the first', async () => {
    // d²/dx² x³ = 6x and (x⁴ + x)″ = 12x²; the first derivative must never be given as the answer.
    // (Agent 3 P2: second, third and fourth derivatives are supported; before, they were refused.)
    for (const [lines, want] of [[['Find the second derivative of x^3'], 'f″(x) = 6x'], [['f(x) = x^4 + x. Find the second derivative.'], 'f″(x) = 12x^2'], [['y = x^3. Find d2y/dx2'], 'd²y/dx² = 6x'],
      [['f(x) = x^3. Find f\'\'(x)'], 'f″(x) = 6x'], [['f(x) = x^3. Find f″(x)'], 'f″(x) = 6x'], [['$y=x^{3}', '$\\frac{d^{2}y}{dx^{2}}'], 'd²y/dx² = 6x'], [['$f(x)=x^{3}', '$f\'\'(x)'], 'f″(x) = 6x']] as const) {
      const r = await analyze([...lines]);
      assert.equal(r.status, 'solved', `${lines.join(' / ')}: ${r.reason}`);
      assert.equal(r.answer?.text, want, lines.join(' / '));
    }
  });
  test('prime and Leibniz notation ask for the derivative: d/dx x³ = 3x²', async () => {
    for (const lines of [['f(x) = x^3. Find f\'(x)'], ['f(x) = x^3', 'Find f\'(x)'], ['Find f′(x)', '$f(x)=x^{3}'], ['$f(x)=x^{3}', '$f′(x)'], ['$\\frac{d}{dx}(x^{3})']]) {
      const r = await analyze(lines);
      assert.equal(r.status, 'solved', `${lines.join(' / ')}: ${r.reason ?? r.interpretation}`);
      assert.equal(r.answer?.text, 'f′(x) = 3x^2', lines.join(' / '));
    }
    const y = await analyze(['$y=x^{3}', '$\\frac{dy}{dx}']);
    assert.equal(y.answer?.text, 'dy/dx = 3x^2', y.reason);
  });
  test('d/dt differentiates with respect to t: d/dt (t² + 3t) = 2t + 3', async () => {
    const r = await analyze(['Find d/dt (t^2 + 3t)']);
    assert.equal(r.status, 'solved', r.reason);
    assert.match(r.answer?.text ?? '', /= 2t \+ 3$/);
  });
  test("f'(2) is the derivative at x = 2: 3 × 2² = 12", async () => {
    const r = await analyze(['f(x) = x^3. Find f\'(2)']);
    assert.equal(r.status, 'solved', r.reason);
    assert.match(r.answer?.text ?? '', /\b12$/);
  });
});

describe('more recognized LaTeX forms are read as written', () => {
  test('a braced variable exponent: 2^{x} = 8 gives x = 3, 3^{2x} = 81 gives x = 2', async () => {
    for (const [line, want] of [['$2^{x}=8', 'x = 3'], ['$3^{2x}=81', 'x = 2']] as const) {
      const r = await analyze([line]);
      assert.equal(r.status, 'solved', `${line}: ${r.reason}`);
      assert.equal(r.answer?.text, want, line);
    }
  });
  test('a braced log base ends at its brace: \\log_{2}8 = 3, \\log_{10}100 = 2', async () => {
    const a = await analyze(['$\\log_{2}8']);
    assert.equal(a.status, 'solved', a.reason);
    assert.match(a.answer?.text ?? '', /= 3$/);
    const b = await analyze(['$\\log_{10}100']);
    assert.match(b.answer?.text ?? '', /= 2$/, b.reason);
  });
  test('an unbraced two-digit log base is asked about: \\log_28 is log_{2}8 in LaTeX', async () => {
    const r = await analyze(['$\\log_28']);
    assert.equal(r.status, 'ambiguous', r.answer?.text);
    assert.match(r.reason ?? '', /subscript/);
  });
  test('a system written as cases, aligned or array rows is read row by row: x = 3, y = 2', async () => {
    for (const line of ['$\\begin{cases}x+y=5\\\\x-y=1\\end{cases}', '$\\begin{aligned}x+y&=5\\\\x-y&=1\\end{aligned}', '$\\left\\{\\begin{array}{l}x+y=5\\\\x-y=1\\end{array}\\right.']) {
      const r = await analyze([line]);
      assert.equal(r.status, 'solved', `${line}: ${r.reason}`);
      assert.equal(r.answer?.text, 'x = 3, y = 2', line);
    }
  });
  test('other environments are still refused', async () => {
    const r = await analyze(['$\\begin{matrix}1&2\\\\3&4\\end{matrix}']);
    assert.notEqual(r.status, 'solved');
  });
});

describe('a letter O in an expression may be a zero', () => {
  for (const line of ['Solve O + 3 = 5', 'Evaluate 1O × 3', 'Simplify 2o+1', '$x+1O=15']) {
    test(`${line} is asked about`, async () => {
      const r = await analyze([line]);
      assert.equal(r.status, 'ambiguous', `${r.status}: ${r.answer?.text ?? r.reason}`);
      assert.match(r.reason ?? '', /zero/i);
    });
  }
  test('controls: cos, log and words with o are not affected', async () => {
    for (const [line, want] of [['Evaluate cos(0)', '1'], ['Solve 2x + 10 = 30', 'x = 10'], ['What is 15% of 80?', '12']] as const) {
      const r = await analyze([line]);
      assert.equal(r.answer?.text, want, `${line}: ${r.reason}`);
    }
  });
});

// Agent 9 R9.2 G: documents produced by the INTEGRATED flow (recognition mock → chatbot → Agent 3
// solvers → Agent 2 composer → PDF), checked with Agent 9's own reader (pdfread.ts). Agent 2's unit
// suites already test each figure kind, the maths layout and the writer in isolation; they are not
// duplicated here. What is checked:
//   STRUCTURE       the file is self-consistent, bounded, deterministic, and numbered page by page
//   BOUNDS          every drawn point and text origin lies inside its page (after transforms)
//   TEXT EXTRACTION what a text extractor recovers, compared with the plain-text rendering
//   FIGURES         figure descriptions are true to the data (independent oracle); fallbacks
// Not claimed: visual readability or anything about the tablet (Agent 1's physical checks).
// Requires A2 @ 6f586fc and A3 @ 8cf7f09. Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { ask } from '../../fixtures/agent9/requests.ts';
import { defect, load, needs, prng } from './support.ts';
import { scriptedLlm } from './faults.ts';
import { A2_MODULES, a2, harness } from './harness.ts';
import { DRAWN_NOT_TEXT, encodable, inspectPdf, pages, scan } from './pdfread.ts';

const SOLVERS = ['src/subjects/math/solver.ts', 'src/subjects/physics/solver.ts', 'src/subjects/biology/solver.ts'];
const [M, P, B] = await Promise.all(SOLVERS.map((s) => load<any>(s)));
const NEEDS = [...A2_MODULES, ...SOLVERS, 'tests/mocks/memoryStore.ts', 'tests/mocks/mockDevice.ts'];
const reply = JSON.stringify({ sections: [{ role: 'explanation', heading: 'Explanation', text: 'A synthetic explanation.' }] });
const OPTS = { requestKey: 'r9-key-1', recognizer: { name: 'r9-synthetic', mock: true }, llmName: 'r9-stub', now: new Date('2026-12-14T10:00:00Z') };

async function integrated(lines: string[], llm = scriptedLlm([reply])) {
  const h = await harness({ solvers: [M.createMathSolver(), P.createPhysicsSolver(), B.createBiologySolver()], llm });
  h.setPage(h.nbA, 0, [...lines.map((text, line) => ({ text, line })), { text: 'ANSWER', line: lines.length }]);
  const r = await h.handle(h.nbA);
  assert.equal(r.responses.length, 1, `one response for ${lines.join(' / ')}`);
  const resp = r.responses[0];
  const bytes: Uint8Array = a2.COMPOSE.renderResponsePdf(resp);
  return { resp, plain: a2.COMPOSE.renderPlainText(resp) as string, bytes, scans: pages(bytes).map((p) => scan(p)) };
}
const pdfText = (scans: ReturnType<typeof scan>[]) => scans.map((s) => s.lines.join(' ')).join(' ').replace(/\s+/g, ' ');

// Engine-verified questions across the three subjects, including long and multi-page output.
const ACADEMIC = [
  'Evaluate 2/3 + 5/6 * 3/4', 'Solve x^2 - 5x + 6 = 0', 'Solve x^2 + 6x + 2 = 0', 'Simplify sqrt(50)', 'Plot y = 2x + 1',
  'Solve sin(x) = 0.5', 'Solve sqrt(x + 7) = x + 1', 'Expand (x + 1)^8', 'Evaluate 123456789 * 987654321',
  'A ball is launched at 20 m/s at 30 degrees above the horizontal on level ground. Find the range.',
  'Two resistors of 4.0 Ω and 6.0 Ω are connected in parallel to a 12 V battery. What is the total current?',
  'A wave has a frequency of 50 Hz and a wavelength of 2.0 m. What is its speed?',
  'Find the resultant of 3.0 N east and 4.0 N north.',
];

/** Plain-text words that a faithful PDF must also contain (characters the fonts cannot encode → '?'). */
function essentialWords(plain: string): string[] {
  const out: string[] = [];
  let inFigure = false;
  for (const line of plain.split('\n')) {
    if (/^\s*\[figure/.test(line)) { inFigure = true; continue; }
    if (inFigure && /^\s{4}/.test(line)) continue; // figure descriptions: the PDF draws the figure instead
    inFigure = false;
    if (/^\s*\$/.test(line)) continue; // LaTeX: typeset spatially in the PDF, not as a linear string
    for (const raw of line.replace(/^[#>|\s]+/, '').split(/\s+/)) {
      const w = [...raw.replace(/^[(“"'‘]+|[)”"',.;:’]+$/g, '')].filter((c) => !DRAWN_NOT_TEXT.has(c)).map((c) => (encodable(c) ? c : '?')).join('');
      if (w.length >= 2) out.push(w);
    }
  }
  return out;
}

describe('R9.2 G: integrated academic documents: structure, bounds, determinism', needs(...NEEDS), () => {
  test('every document is a valid, bounded PDF with "Page i of n" on each page', async () => {
    for (const q of ACADEMIC) {
      const { resp, bytes, scans } = await integrated([q]);
      // Precondition: the engine answered. R9.2 CP6: A3 d4ac3ea labels interval-scan checks (trigonometry)
      // "Calculated by the engine's rules; not verified", so the precondition no longer requires verified.
      // R9.4 follow-up (test oracle): A2 e4d0044 (S6-E07b/c) renames the "Answer" heading "Final answer"; both match.
      assert.match(a2.COMPOSE.renderPlainText(resp) as string, /## (?:Final answer|Answer)\n\s*\((Verified by the calculation engine|Calculated by the engine's rules)[^)]*\)/, `${q}: precondition, the engine answered`);
      const { pages: n } = inspectPdf(bytes);
      assert.ok(n >= 1 && n <= a2.COMPOSE.MAX_PAGES, `${q}: ${n} pages`);
      scans.forEach((s, i) => assert.ok(s.lines.some((l) => l.includes(`Page ${i + 1} of ${n}`)), `${q}: page ${i + 1} numbered`));
    }
  });

  test('nothing is drawn or written outside the page: every point and text origin, after transforms', async () => {
    for (const q of ACADEMIC) {
      const { scans } = await integrated([q]);
      scans.forEach((s, i) => assert.deepEqual(s.outside, [], `${q}: page ${i + 1}`));
    }
  });

  test('every Symbol-font character decodes to a known symbol (nothing undecodable is emitted)', async () => {
    for (const q of ACADEMIC) {
      const { scans } = await integrated([q]);
      assert.equal(scans.reduce((a, s) => a + s.unknown, 0), 0, q);
    }
  });

  test('the whole pipeline is deterministic: two fresh runs give identical PDF bytes', async () => {
    for (const q of ['Solve x^2 - 5x + 6 = 0', 'Plot y = 2x + 1', 'Find the resultant of 3.0 N east and 4.0 N north.']) {
      const a = await integrated([q]);
      const b = await integrated([q]);
      assert.deepEqual(Buffer.from(b.bytes), Buffer.from(a.bytes), q);
    }
  });
});

describe('R9.2 G: text extraction (what a text extractor recovers from the PDF)', needs(...NEEDS), () => {
  test('apart from characters the fonts cannot encode, every word of the plain text is in the PDF text', async () => {
    for (const q of ACADEMIC) {
      const { plain, scans } = await integrated([q]);
      const pdf = pdfText(scans);
      const missing = [...new Set(essentialWords(plain))].filter((w) => !pdf.includes(w));
      assert.deepEqual(missing, [], `${q}: words lost between the plain text and the PDF`);
    }
  });

  test('R9-G02: no character of the engine\'s answer is replaced by "?" in the PDF (✓/✗ marks, subscripts R₁/R₂, h₀, uₓ)', defect('R9-G02', ...NEEDS), async () => {
    const lost: string[] = [];
    for (const q of ACADEMIC) {
      const { plain, scans } = await integrated([q]);
      const extra = (pdfText(scans).match(/\?/g) ?? []).length - (plain.match(/\?/g) ?? []).length;
      if (extra > 0) lost.push(`${q.slice(0, 40)}: ${extra}× "?" [${[...new Set([...plain].filter((c) => !/\s/.test(c) && !encodable(c) && !DRAWN_NOT_TEXT.has(c)))].join(' ')}]`);
    }
    assert.deepEqual(lost, []);
  });

  test('R9-G02 (worst case): the PDF distinguishes the rejected root from the valid root', defect('R9-G02', ...NEEDS), async () => {
    const { plain, scans } = await integrated(['Solve sqrt(x + 7) = x + 1']);
    assert.match(plain, /x = -3 ✗ extraneous; x = 2 ✓/, 'precondition: the plain text marks both roots');
    assert.doesNotMatch(pdfText(scans), /x = -3 \? extraneous; x = 2 \?/, 'both roots carry the same "?" mark in the PDF');
  });

  test('typeset maths and Δ are drawn, not text: recorded extraction limits (not defects)', async () => {
    const { scans } = await integrated(['Solve x^2 + 6x + 2 = 0']);
    const pdf = pdfText(scans);
    // The answer prose keeps a linear form a reader or extractor can use, even though the typeset
    // LaTeX lines are laid out spatially.
    assert.ok(pdf.includes('x = -3 ± √7'), 'the exact roots are extractable from the prose');
    assert.ok(pdf.includes('x ≈ -5.64575 and -0.354249'), 'the approximations are extractable');
  });
});

describe('R9.2 G: figures in the integrated flow', needs(...NEEDS), () => {
  /** Parse "The horizontal axis runs from A to B; the vertical axis from C to D." and the shape word. */
  const described = (text: string) => {
    const m = /horizontal axis runs from (-?[\d.]+) to (-?[\d.]+); the vertical axis from (-?[\d.]+) to (-?[\d.]+)\. 1 line: “[^”]*” (rises throughout|falls throughout|is constant|falls to a minimum of (-?[\d.]+) at x = (-?[\d.]+), then rises)/.exec(text);
    assert.ok(m, `graph description not found in: ${text.slice(0, 200)}`);
    return { x: [+m[1]!, +m[2]!], y: [+m[3]!, +m[4]!], shape: m[5]!, min: m[6] === undefined ? null : [+m[6], +m[7]!] };
  };

  test('generated lines: the graph description states the true range and direction (independent oracle, seed 401)', async () => {
    const rnd = prng(401);
    for (let i = 0; i < 8; i++) {
      const m = Math.floor(rnd() * 9) - 4 || 3, c = Math.floor(rnd() * 11) - 5;
      const { plain, scans } = await integrated([`Plot y = ${m}x ${c < 0 ? '-' : '+'} ${Math.abs(c)}`]);
      const d = described(plain);
      const ends = [-10 * m + c, 10 * m + c];
      assert.deepEqual(d.x, [-10, 10]);
      assert.deepEqual(d.y, [Math.min(...ends), Math.max(...ends)], `y = ${m}x + ${c}`);
      assert.equal(d.shape, m > 0 ? 'rises throughout' : 'falls throughout', `y = ${m}x + ${c}`);
      assert.ok(pdfText(scans).includes('rises throughout') || pdfText(scans).includes('falls throughout'), 'the description is also in the PDF');
    }
  });

  test('generated parabolas: the stated minimum and its x are the true vertex (independent oracle, seed 402)', async () => {
    const rnd = prng(402);
    for (let i = 0; i < 6; i++) {
      const h = Math.floor(rnd() * 7) - 3, k = Math.floor(rnd() * 9) - 4; // y = (x − h)² + k
      const b = -2 * h, c = h * h + k;
      const q = `Plot y = x^2 ${b < 0 ? '-' : '+'} ${Math.abs(b)}x ${c < 0 ? '-' : '+'} ${Math.abs(c)}`;
      const { plain } = await integrated([q]);
      const d = described(plain);
      assert.deepEqual(d.min, [k, h], `${q}: vertex (${h}, ${k})`);
      const f = (x: number) => x * x + b * x + c;
      assert.equal(d.y[1], Math.max(f(-10), f(10)), `${q}: top of the range`);
    }
  });

  test('a graph page draws inside the page, and the graph section is labelled as engine output', async () => {
    const { plain, scans } = await integrated(['Plot y = 2x + 1']);
    assert.match(plain, /## Graph\n\s+\(Verified by the calculation engine\)/);
    const drawn = scans.map((s) => s.outside.length);
    assert.deepEqual(drawn, drawn.map(() => 0));
  });

  test('figures or plots supplied by the MODEL are never drawn under an engine label; the PDF stays valid', async () => {
    const replies = [
      { sections: [{ role: 'explanation', heading: 'Model graph', text: 'A model graph.', plots: [{ title: 'Model line', series: [{ label: 'y', points: [[0, 0], [1, 2]] }] }] }] },
      { sections: [{ role: 'explanation', heading: 'Model graph', text: 'Bad graph.', plots: [{ title: 'Bad', series: [{ label: 'y', points: [[0, 'NaN'], [1e308, 1e308], [null, 2]] }] }] }] },
      { sections: [{ role: 'explanation', heading: 'Model figure', text: 'A model circuit.', figures: [{ kind: 'circuit', title: 'Model circuit', elements: [{ type: 'battery', value: 6, unit: 'V' }] }] }] },
    ];
    for (const r of replies) {
      const { plain, bytes, scans } = await integrated(['Why do synthetic graphs help?'], scriptedLlm([JSON.stringify(r)]));
      inspectPdf(bytes);
      assert.ok(!plain.includes('Verified by the calculation engine'), 'model content under an engine label');
      for (const t of ['Model line', 'Bad', 'Model circuit']) if (plain.includes(`[figure: ${t}]`)) assert.match(plain, /AI-generated, not verified/);
      scans.forEach((s) => assert.deepEqual(s.outside, []));
    }
  });

  test('a diagram the engine describes but the composer does not draw is still given in words in the PDF (R9-G01 context)', async () => {
    const { plain, scans } = await integrated(['Two resistors of 4.0 Ω and 6.0 Ω are connected in parallel to a 12 V battery. What is the total current?']);
    assert.match(plain, /## Diagram:/);
    const pdf = pdfText(scans);
    for (const w of ['Parallel circuit (branches across the cell):', 'source (12 V)', 'R1 (4 Ω)', 'R2 (6 Ω)', 'Each resistor is a separate branch across the source.']) assert.ok(pdf.includes(w), w);
  });
});

describe('R9.2 G: curated biology rendered through the composer (direct; the chatbot drops it, R9-I01)', needs(...NEEDS), () => {
  const viaComposer = async (q: string) => {
    const req = ask([q], { subject: 'biology' } as never);
    const res = await B.createBiologySolver().solve(req, new AbortController().signal);
    const resp = a2.COMPOSE.composeResponse({ request: req, sections: res.sections, verified: res.verified, warnings: res.warnings }, OPTS);
    const bytes: Uint8Array = a2.COMPOSE.renderResponsePdf(resp);
    inspectPdf(bytes);
    const scans = pages(bytes).map((p) => scan(p));
    scans.forEach((s, i) => assert.deepEqual(s.outside, [], `${q}: page ${i + 1}`));
    return { res, pdf: pdfText(scans) };
  };

  test('a Punnett cross: the PDF text carries the ratio the independent oracle expects (Aa × Aa → 1:2:1, 3:1)', async () => {
    const { pdf } = await viaComposer('Cross Aa x Aa');
    assert.match(pdf, /1 AA : 2 Aa : 1 aa/);
    assert.match(pdf, /3 dominant A : 1 recessive a/);
  });

  test('a comparison table keeps its anchored rows in the PDF (mitosis vs meiosis: one/two divisions, two/four cells)', async () => {
    const { pdf } = await viaComposer('Compare mitosis and meiosis');
    assert.match(pdf, /Number of divisions \| One \| Two/);
    assert.match(pdf, /Daughter cells \| Two \| Four/);
  });

  test('a process keeps its stages in order across page boundaries', async () => {
    const { pdf } = await viaComposer('Describe the stages of mitosis');
    const at = ['Prophase', 'Metaphase', 'Anaphase', 'Telophase'].map((s) => pdf.indexOf(s));
    assert.ok(at.every((v, i) => v >= 0 && (i === 0 || v > at[i - 1]!)), `stage positions ${at}`);
  });

  test('R9-I01 (label aspect): curated, non-AI content is not labelled "AI-generated"', defect('R9-I01', ...NEEDS), async () => {
    const { res, pdf } = await viaComposer('Compare mitosis and meiosis');
    assert.ok(res.sections.length > 0);
    assert.doesNotMatch(pdf, /AI-generated, not verified/, 'curated content presented as AI-generated');
  });
});

// Negative controls for Agent 9's own reader: hand-written content streams, no Agent 2 code. A bounds
// checker or extractor that never fires would make the tests above vacuous.
describe('R9.2 G: reader self-test (negative controls)', () => {
  const page = (content: string) => ({ media: [0, 0, 100, 100] as const, content });

  test('points outside the page are found, including after cm and through q/Q nesting', () => {
    assert.deepEqual(scan(page('10 10 m 90 90 l S')).outside, []);
    assert.equal(scan(page('101 50 m 50 50 l S')).outside.length, 1);
    assert.equal(scan(page('q 1 0 0 1 60 0 cm 0 0 m 50 10 l S Q')).outside.length, 1, 'translated by cm');
    assert.deepEqual(scan(page('q 1 0 0 1 60 0 cm Q 50 10 m 90 10 l S')).outside, [], 'Q restores the matrix');
    assert.deepEqual(scan(page('q 2 0 0 2 0 0 cm 10 10 40 40 re f Q')).outside, [], 'scaled corner exactly on the edge is inside');
    assert.equal(scan(page('q 2 0 0 2 0 0 cm 10 10 45 45 re f Q')).outside.length, 1, 'scaled rectangle corner beyond the edge');
    assert.equal(scan(page('BT 95 50 Td 10 0 Td (x) Tj ET')).outside.length, 1, 'relative Td moves the origin off the page');
    assert.equal(scan(page('10 10 m 20 20 30 -5 40 40 c S')).outside.length, 1, 'Bézier control point');
  });

  test('text is decoded from escapes, cp1252 and the Symbol font', () => {
    const s = scan(page('BT 10 10 Td /F1 10 Tf (a\\(b\\)) Tj ( ) Tj (\\226) Tj ( ) Tj /F5 10 Tf (\\336) Tj ( ) Tj (W) Tj /F1 10 Tf (\\267) Tj ET'));
    assert.deepEqual(s.lines, ['a(b) – ⇒ Ω·']);
    assert.equal(s.unknown, 0);
    assert.equal(scan(page('BT /F5 10 Tf (\\001) Tj ET')).unknown, 1, 'an undecodable Symbol code is counted');
  });

  test('the parity oracle notices a dropped word, and maps unencodable characters to "?"', () => {
    assert.deepEqual(essentialWords('## Answer\nx = 2 ✓ verified'), ['Answer', 'verified'], 'markup and words under 2 characters are not compared (G02 covers single marks)');
    const words = essentialWords('R₁ and R₂ in parallel');
    assert.deepEqual(words, ['R?', 'and', 'R?', 'in', 'parallel']);
    assert.ok(!'R? and in'.includes(words[4]!), 'a missing word is detectable');
  });
});

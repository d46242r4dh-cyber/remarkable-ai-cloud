import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { ComposedBlock, ComposedResponse } from '../../../src/output/compose/index.ts';
import { MAX_PAGES, linearizeLatex, pdfString, renderResponsePdf } from '../../../src/output/compose/index.ts';
import { encodeText } from '../../../src/output/compose/pdf/fonts.ts';
import { HEAD_WINDOW, TAIL_WINDOW, XREF_WINDOW, parseStartxref, validatePdfFormat } from '../../../src/export/pdfFormat.ts';

function response(blocks: ComposedBlock[], title = 'AI response · p1 · 2026-12-14 1000'): ComposedResponse {
  return { v: 1, requestKey: 'act-v2-x', title, style: 'detailed', blocks, warnings: [], provenance: { recognizer: 'synthetic-fixture', recognition: 'mock', llm: 'stub', verified: false } };
}
const latin1 = (b: Uint8Array) => { let s = ''; for (const x of b) s += String.fromCharCode(x); return s; };
const pages = (pdf: Uint8Array) => (latin1(pdf).match(/\/Type \/Page\b/g) ?? []).length;
function valid(pdf: Uint8Array): boolean {
  const tail = pdf.subarray(Math.max(0, pdf.length - TAIL_WINDOW));
  const off = parseStartxref(tail, pdf.length);
  return validatePdfFormat({ size: pdf.length, head: pdf.subarray(0, HEAD_WINDOW), tail, xref: off === null ? null : pdf.subarray(off, off + XREF_WINDOW), maxBytes: 10_000_000 }).ok;
}
const sample: ComposedBlock[] = [
  { type: 'notice', text: 'Interim response document.' },
  { type: 'heading', text: 'Your question (as recognized)' },
  { type: 'transcript', lines: [{ kind: 'math', text: 'x^2 - 5x + 6 = 0', uncertain: false }, { kind: 'text', text: 'smudged', uncertain: true }] },
  { type: 'heading', text: 'Hint — Look for two numbers' },
  { type: 'source', source: 'general-knowledge', label: 'General knowledge (AI-generated, not verified)' },
  { type: 'paragraph', text: 'Find two numbers whose product is 6 and whose sum is −5.' },
  { type: 'latex', latex: String.raw`x = \frac{-b \pm \sqrt{b^2-4ac}}{2a}` },
  { type: 'plot', plot: { title: 'y = x^2', series: [{ label: 'y', points: [[-2, 4], [0, 0], [2, 4]] }, { label: 'bad', points: [[Number.NaN, 1], [1, Infinity]] }] } },
];

describe('PDF response rendering (dependency-free)', () => {
  test('produces a PDF that passes Agent 1\'s format validation', () => {
    const pdf = renderResponsePdf(response(sample));
    assert.ok(valid(pdf));
    assert.equal(pages(pdf), 1);
    assert.match(latin1(pdf.subarray(0, 9)), /^%PDF-1\.4/);
  });

  test('is deterministic: the same response always gives the same bytes', () => {
    assert.deepEqual(renderResponsePdf(response(sample)), renderResponsePdf(response(sample)));
  });

  test('long answers flow over several pages with page numbers; the page count is bounded', () => {
    const long = renderResponsePdf(response([{ type: 'paragraph', text: 'Synthetic explanation sentence. '.repeat(1_500) }]));
    assert.ok(valid(long));
    const n = pages(long);
    assert.ok(n > 3 && n <= MAX_PAGES, String(n));
    assert.match(latin1(long), new RegExp(`Page ${n} of ${n}`));
    const huge = renderResponsePdf(response([{ type: 'paragraph', text: 'x '.repeat(200_000) }]));
    assert.equal(pages(huge), MAX_PAGES);
    assert.match(latin1(huge), /page limit reached/);
  });

  test('contains no actions, scripts, links, forms, attachments or compression', () => {
    const text = latin1(renderResponsePdf(response([...sample, { type: 'paragraph', text: '/JavaScript /OpenAction /URI (app.alert(1)) /Launch' }])));
    for (const re of [/\/JS\b/, /\/AA\b/, /\/OpenAction/, /\/URI\b/, /\/Launch/, /\/AcroForm/, /\/EmbeddedFile/, /\/Filter/, /\/JavaScript\s*\d/]) {
      assert.doesNotMatch(text.replace(/\((?:\\.|[^\\)])*\)/g, '()'), re, String(re));
    }
  });

  test('content is ASCII and every string is escaped (no way to break out of a string)', () => {
    const pdf = renderResponsePdf(response([{ type: 'paragraph', text: 'a) Tj ET q BT (b \\ c' }]));
    const body = latin1(pdf).split('\n').slice(2).join('\n');
    assert.ok([...body].every((c) => c.charCodeAt(0) < 128));
    assert.match(body, /\(a\\\)\) Tj/);
    assert.equal(pdfString('a(b)c\\dé'), '(a\\(b\\)c\\\\d\\351)');
  });

  test('the title is in the document info; notebook text never is', () => {
    const text = latin1(renderResponsePdf(response(sample)));
    assert.match(text, /\/Title \(AI response \\267 p1 \\267 2026-12-14 1000\)/);
    assert.doesNotMatch(text.slice(text.indexOf('/Info')), /smudged/);
  });

  test('characters are encoded as WinAnsi, Greek and maths symbols as Symbol, the rest visibly as ?', () => {
    assert.deepEqual(encodeText('Café α≤', 'regular').map((r) => r.font), ['regular', 'symbol']);
    assert.equal(encodeText('日', 'regular')[0]!.bytes, '?');
  });
});

describe('LaTeX linearization', () => {
  const lin = (s: string) => linearizeLatex(s).map((r) => (r.script === 'base' ? r.text : `${r.script}[${r.text}]`)).join('');
  test('fractions, roots, powers, indices and Greek letters', () => {
    assert.equal(lin(String.raw`x = \frac{-b \pm \sqrt{b^2-4ac}}{2a}`), 'x = (−b ± √(b²−4ac))/2a');
    assert.equal(lin(String.raw`v_0 + a t^{2}`), 'vsub[0] + a tsup[2]');
    assert.equal(lin(String.raw`\Delta E \approx \frac{1}{2} m v^2`), 'Δ E ≈ 1/2 m vsup[2]');
    assert.equal(lin(String.raw`F = 3\,\text{N}, \; \theta \leq 30^\circ`), 'F = 3 N, θ ≤ 30sup[°]');
  });
  test('unknown commands stay visible; deep nesting and long input are bounded', () => {
    assert.equal(lin(String.raw`\unknowncmd{x}`), 'unknowncmdx');
    assert.ok(lin('{'.repeat(500) + 'x' + '}'.repeat(500)).length < 10);
    assert.ok(linearizeLatex('x'.repeat(10_000))[0]!.text.length <= 2_000);
  });
});

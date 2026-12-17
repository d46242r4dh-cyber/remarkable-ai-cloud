// Agent 9 R9.1 J: document output reliability of Agent 2's response composition and PDF writer.
// Structural checks use an INDEPENDENT minimal PDF reader below (xref offsets, page count, trailer),
// not Agent 2's code. Physical tablet readability is NOT claimed: it needs Agent 1's physical check.
// Requires Agent 2 (claude/hopeful-hypatia-airb3y @ 1046a27). Synthetic content only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { ask } from '../../fixtures/agent9/requests.ts';
import { defect, gen, load, needs, property } from './support.ts';

const COMPOSE = 'src/output/compose/index.ts';
const C: any = await load(COMPOSE);
const OPTS = { requestKey: 'r9-key-1', recognizer: { name: 'r9-synthetic', mock: true }, llmName: 'r9-stub', now: new Date('2026-12-14T10:00:00Z') };
type Section = { heading: string; text: string; source: 'engine' | 'course-material' | 'general-knowledge'; latex?: string[]; plots?: any[] };
const doc = (sections: Section[], o: { verified?: boolean; warnings?: string[]; mode?: string } = {}) =>
  ({ request: ask(['Synthetic question for layout'], { mode: (o.mode ?? 'full-explanation') as never }), sections, verified: o.verified ?? true, warnings: o.warnings ?? [] });
const latin1 = (b: Uint8Array) => new TextDecoder('latin1').decode(b);
/** Visible text: the string operands of Tj operators, unescaped, joined per text object. */
function pdfText(b: Uint8Array): string {
  return [...latin1(b).matchAll(/BT([\s\S]*?)ET/g)].map((m) => [...m[1]!.matchAll(/\(((?:[^\\()]|\\.)*)\)\s*Tj/g)].map((x) => x[1]!.replace(/\\([()\\])/g, '$1')).join('')).join('\n');
}

/** Independent structural reader: every xref offset points at "<n> 0 obj", /Count = page objects. */
function inspectPdf(bytes: Uint8Array): { pages: number; objects: number } {
  const t = latin1(bytes);
  assert.ok(t.startsWith('%PDF-1.'), 'header');
  assert.match(t.slice(-32), /%%EOF\s*$/, 'EOF marker');
  const sx = Number(/startxref\s+(\d+)\s+%%EOF\s*$/.exec(t)?.[1]);
  assert.ok(Number.isSafeInteger(sx) && t.startsWith('xref', sx), 'startxref points at the xref table');
  const head = /xref\s+0 (\d+)\s+/.exec(t.slice(sx))!;
  const n = Number(head[1]);
  const rows = t.slice(sx + head[0].length).split(/\r?\n/).slice(0, n);
  rows.slice(1).forEach((row, i) => {
    const off = Number(row.slice(0, 10));
    assert.ok(t.startsWith(`${i + 1} 0 obj`, off), `object ${i + 1} at offset ${off}`);
  });
  assert.match(t, new RegExp(`/Size ${n}\\b`));
  const pageObjs = (t.match(/\/Type\s*\/Page\b/g) ?? []).length;
  const count = Number(/\/Type\s*\/Pages[^>]*\/Count (\d+)/.exec(t)?.[1]);
  assert.equal(count, pageObjs, '/Count equals the number of page objects');
  // Every content stream's /Length matches its bytes.
  for (const m of t.matchAll(/<< \/Length (\d+) >>\s*stream\n/g)) {
    const start = m.index! + m[0].length;
    assert.ok(t.startsWith('\nendstream', start + Number(m[1])) || t.startsWith('endstream', start + Number(m[1])), 'stream /Length');
  }
  return { pages: count, objects: n - 1 };
}

describe('R9 PDF: structure, determinism and bounds', needs(COMPOSE), () => {
  test('a short answer renders to one valid page; rendering twice gives identical bytes', () => {
    const r = C.composeResponse(doc([{ heading: 'Answer', text: 'x = 2 or x = 3', source: 'engine' }]), OPTS);
    const a = C.renderResponsePdf(r), b = C.renderResponsePdf(r);
    assert.deepEqual(a, b);
    assert.equal(inspectPdf(a).pages, 1);
    assert.match(pdfText(a), /x = 2 or x = 3/, 'the essential answer text is present in the page content');
  });

  test('a long explanation spans several pages and every page is numbered "Page i of n"', () => {
    const para = 'This synthetic explanation sentence is repeated to force a page break. ';
    const r = C.composeResponse(doc([{ heading: 'Explanation', text: Array.from({ length: 12 }, () => para.repeat(25)).join('\n\n'), source: 'general-knowledge' }], { verified: false }), OPTS);
    const pdf = C.renderResponsePdf(r);
    const { pages } = inspectPdf(pdf);
    assert.ok(pages > 1 && pages <= C.MAX_PAGES);
    for (let i = 1; i <= pages; i++) assert.match(pdfText(pdf), new RegExp(`Page ${i} of ${pages}`));
  });

  test('an unbounded answer is cut at MAX_PAGES with a visible "shortened" notice', () => {
    const r = C.composeResponse(doc([{ heading: 'Explanation', text: Array.from({ length: 400 }, (_, i) => `Paragraph ${i}: ${'lorem '.repeat(150)}`).join('\n\n'), source: 'general-knowledge' }], { verified: false }), OPTS);
    const pdf = C.renderResponsePdf(r);
    assert.equal(inspectPdf(pdf).pages, C.MAX_PAGES);
    assert.match(pdfText(pdf), /Response shortened: page limit reached\./);
  });

  test('symbols, accents, CJK, emoji, control characters and PDF delimiters never break the file', () => {
    const nasty = 'π ≤ ≥ ≠ √ ∫ ∑ → é ü ß 中文 😀 \u0000\u0007\u001b ( ) \\ ) endstream %%EOF trailer';
    const r = C.composeResponse(doc([{ heading: `Heading ${nasty}`, text: nasty, source: 'engine', latex: ['\\frac{a}{b} + \\sqrt{x^2}', '\\int_0^1 x\\,dx'] }]), OPTS);
    const pdf = C.renderResponsePdf(r);
    inspectPdf(pdf);
    // User text such as "%%EOF" or "endstream" may appear, but only inside escaped string operands of a
    // content stream whose /Length is exact (checked above), so the real trailer stays the last one.
    assert.match(pdfText(pdf), /%%EOF trailer/);
    assert.ok(latin1(pdf).lastIndexOf('%%EOF') > latin1(pdf).lastIndexOf('startxref'));
  });

  test('a very long unbroken token and a very long label stay within the page budget', () => {
    const r = C.composeResponse(doc([{ heading: 'H'.repeat(400), text: 'x'.repeat(5000), source: 'engine' }]), OPTS);
    const { pages } = inspectPdf(C.renderResponsePdf(r));
    assert.ok(pages >= 1 && pages <= C.MAX_PAGES);
  });

  test('graph data renders and stays deterministic', () => {
    const points = Array.from({ length: 201 }, (_, i) => [i / 10 - 10, (i / 10 - 10) ** 2 - 4] as [number, number]);
    const r = C.composeResponse(doc([{ heading: 'Graph', text: 'Graph of y = x^2 - 4', source: 'engine', plots: [{ title: 'y = x^2 - 4', series: [{ label: 'y', points }] }] }]), OPTS);
    const a = C.renderResponsePdf(r);
    inspectPdf(a);
    assert.deepEqual(C.renderResponsePdf(r), a);
  });

  test('generated documents: always a valid, bounded, deterministic PDF', () => {
    const chunk = gen.oneOf(['x = 4', 'The derivative of x^3 is 3x^2.', 'π r²', '½ + ¼ = ¾', '(nested (parens))', 'back\\slash', '中', '', 'Long words: ' + 'abcdefghij'.repeat(30), '\n\n']);
    const section = gen.tuple(gen.oneOf(['Answer', 'Hint — try this', 'Step 1', 'Explanation', 'Check']), gen.array(chunk, 0, 12), gen.oneOf(['engine', 'general-knowledge', 'course-material'] as const));
    property('pdf generation', gen.array(section, 1, 8), (secs) => {
      const r = C.composeResponse(doc(secs.map(([h, parts, source]) => ({ heading: h, text: parts.join(' ') || '…', source }))), OPTS);
      const a = C.renderResponsePdf(r);
      const { pages } = inspectPdf(a);
      assert.ok(pages >= 1 && pages <= C.MAX_PAGES);
      assert.deepEqual(C.renderResponsePdf(r), a);
    }, { runs: 60 });
  });
});

describe('R9 PDF: no silent loss of essential answer information', needs(COMPOSE), () => {
  test('hints-first tutoring withholds the solution and SAYS so', () => {
    const r = C.composeResponse({ ...doc([{ heading: 'Hint — start here', text: 'Undo the addition first.', source: 'engine' }, { heading: 'Answer', text: 'x = 4', source: 'engine' }], { mode: 'tutor' }), request: { ...ask(['Solve 2x + 3 = 11'], { mode: 'tutor', hintsFirst: true }) } }, OPTS);
    const text = C.renderPlainText(r);
    assert.doesNotMatch(text, /x = 4/);
    assert.match(text, /full solution is held back/);
  });

  test('R9-C01: warnings carried by the answer document are visible in the rendered response', defect('R9-C01', COMPOSE), () => {
    const w = 'Some handwriting was recognized with low confidence. Please check that the interpreted question matches what you wrote.';
    const r = C.composeResponse(doc([{ heading: 'Answer', text: 'x = 5', source: 'engine' }], { warnings: [w] }), OPTS);
    assert.deepEqual(r.warnings, [w], 'kept in metadata');
    assert.match(C.renderPlainText(r), /low confidence/, 'shown to the student');
    assert.match(pdfText(C.renderResponsePdf(r)), /low confidence/, 'present in the PDF');
  });

  test('R9-C02: a document with no sections states that no answer was produced', defect('R9-C02', COMPOSE), () => {
    const r = C.composeResponse(doc([]), OPTS);
    const text = C.renderPlainText(r);
    assert.match(text, /no answer|could not|unable/i, 'an answer-less response must say so instead of showing only the question');
  });
});

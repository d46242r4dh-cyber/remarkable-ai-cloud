// Agent 10 presentation adapter against Agent 2's REAL font encoder and renderer.
// Skips unless AGENT10_TREE names a checkout (or scratch combined tree) that holds Agent 2's src/output/compose.
//   AGENT10_TREE=<tree> node --test prototypes/agent10/tests/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { present, presentText } from '../interface/present.mjs';
import { alternativeReadingDocument } from '../interface/states.mjs';

const TREE = process.env.AGENT10_TREE;
const skip = TREE && existsSync(join(TREE, 'src/output/compose/pdf/fonts.ts')) ? false : 'set AGENT10_TREE to a tree with Agent 2 compose';
const load = (rel) => import(pathToFileURL(join(TREE, rel)).href);

// Strings seen in Agent 2/3 output or likely from a model (synthetic).
const CORPUS = [
  '✓ Substitution into the original equation: x = 4: left side = 11, right side = 11 ✓',
  '✗ x = 7 gives left side = 17, right side = 11',
  'v₀ = 0 m/s, v₁ = 12 m/s, F₁₂ = 3 N',
  'x⁴ - 1 = (x² - 1)(x² + 1) and 10⁻³',
  'x^2 - 5x + 6 = 0; a = 3 m/s^2; sqrt(2)*3; 2*3',
  'ΔE = mcΔT with c ≈ 4.2 kJ/(kg·°C); θ ≥ 30°; x ≠ 0 → y ∈ ℝ',
];

test('every adapter output encodes without "?" in Agent 2\'s standard fonts (except characters outside the adapter\'s rules)', { skip }, async () => {
  const { encodeText } = await load('src/output/compose/pdf/fonts.ts');
  const qs = (s) => encodeText(s, 'regular').reduce((n, r) => n + [...r.bytes].filter((c) => c === '?').length, 0);
  for (const s of CORPUS) {
    const out = presentText(s).text;
    const originalQ = (s.match(/\?/g) ?? []).length;
    const remaining = qs(out) - originalQ;
    // ℝ has no printable form and no adapter rule: it is reported, not hidden.
    const allowed = [...out].filter((c) => c === 'ℝ').length;
    assert.equal(remaining, allowed, `"${out}" still prints ${remaining} "?"`);
  }
});

test('a presented response renders through Agent 2\'s renderer with fewer substituted glyphs and the same pages structure', { skip }, async () => {
  const { renderResponsePdf } = await load('src/output/compose/index.ts');
  const resp = {
    v: 1, requestKey: 'agent10-present-test', title: 'AI response · p1', style: 'detailed', warnings: [],
    provenance: { recognizer: 'synthetic-fixture', recognition: 'mock', llm: null, verified: true },
    blocks: [
      { type: 'notice', text: 'Recognition source: synthetic test fixture (MOCK). This is not real handwriting recognition.' },
      { type: 'heading', text: 'Your question (as recognized)' },
      { type: 'transcript', lines: [{ kind: 'math', text: 'x^2 - 5x + 6 = 0', uncertain: false }] },
      { type: 'heading', text: 'Verification' },
      { type: 'source', source: 'engine', label: 'Verified by the calculation engine' },
      { type: 'paragraph', text: CORPUS[0] },
    ],
  };
  const raw = Buffer.from(renderResponsePdf(resp)).toString('latin1');
  const shown = Buffer.from(renderResponsePdf(present(resp).response)).toString('latin1');
  const marks = (pdf) => [...pdf.matchAll(/\(((?:\\.|[^\\)])*)\)\s*Tj/g)].map((m) => m[1]).join('').split('?').length - 1;
  assert.ok(marks(shown) < marks(raw), `presented ${marks(shown)} vs raw ${marks(raw)} "?"`);
  assert.equal(marks(shown), 0);
});

test('alternative-reading document goes through Agent 2\'s composeClarification and renderer: both readings printed, no AI label, no model', { skip }, async () => {
  const C = await load('src/output/compose/index.ts');
  const d = alternativeReadingDocument({ region: 0, reason: 'conflict', options: ['x^2 = 3.5', 'x^2 = 35'] });
  const resp = C.composeClarification({ request: { pageIndex: 3, mode: 'full-explanation', detail: 'adaptive', hintsFirst: true, question: [{ kind: 'math', content: 'x^2 = 3.5', confidence: 0.45 }] } }, { requestKey: 'agent10-alt-test', recognizer: { name: 'synthetic-fixture', mock: true }, llmName: 'scripted', now: new Date('2026-12-15T10:00:00Z') }, d.heading, d.text, d.warnings);
  assert.equal(resp.provenance.llm, null, 'composeClarification never names a model');
  const shown = present(resp).response;
  const plain = C.renderPlainText(shown);
  assert.match(plain, /^1\. “x² = 3\.5”$/m);
  assert.match(plain, /^2\. “x² = 35”$/m);
  assert.match(plain, /rewrite that part clearly, then write ANSWER again\.$/m);
  assert.doesNotMatch(plain, /AI-generated|Then write ANSWER again/);
  assert.match(plain, /MOCK/);
  assert.match(plain, /x² = 3\.5 \(read with low confidence\)/, 'the recognized line is never shown as confirmed');
  const pdf = Buffer.from(C.renderResponsePdf(shown)).toString('latin1');
  const strings = [...pdf.matchAll(/\(((?:\\.|[^\\)])*)\)\s*Tj/g)].map((m) => m[1]).join('');
  // Agent 2's own uncertainty marker "[?]" is deliberate, not a substituted glyph.
  assert.equal(strings.replace(/\[\?\]/g, '').split('?').length - 1, 0, 'no substituted glyphs');
});

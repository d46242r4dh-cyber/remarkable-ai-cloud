// Agent 10 design tooling (UX10.3 section B). Not production code; not part of `npm test`.
// Writes paired renderer-remediation fixtures to tests/fixtures/agent10/renderer-remediation/.
// For each renderer finding F-R1…F-R7 (plus R9-G02 subscripts) there is:
//   <id>-before : the input that shows the defect today (acceptance expected to FAIL until Agent 2 fixes it)
//   <id>-after  : either the same input (spec-only: no workaround exists, expected to FAIL until fixed) or
//                 a readable text alternative that works with today's renderer (expected to PASS now).
// Acceptance checks are measured on the rendered PDF by check-remediation.mjs (pdftotext + content-stream parsing).
//
//   node prototypes/agent10/tools/build-remediation-fixtures.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('../../../tests/fixtures/agent10/renderer-remediation/', import.meta.url));
const ADV = fileURLToPath(new URL('../../../tests/fixtures/agent10/renderer-advanced/', import.meta.url));
const L = String.raw;
const h = (text) => ({ type: 'heading', text });
const p = (text) => ({ type: 'paragraph', text });
const m = (latex) => ({ type: 'latex', latex });
const n = (text) => ({ type: 'notice', text });
const VER = { type: 'source', source: 'engine', label: 'Verified by the calculation engine' };
const tr = (kind, text) => ({ type: 'transcript', lines: [{ kind, text, uncertain: false }] });
const INTERIM = n('Interim response document. Your original page is unchanged.');
const resp = (key, title, blocks) => ({ v: 1, requestKey: `agent10-rem-${key}`, title, style: 'detailed', blocks: [INTERIM, ...blocks], warnings: [],
  provenance: { recognizer: 'synthetic-fixture', recognition: 'mock', llm: null, verified: true } });

const out = [];
function pair(id, finding, priority, requirement, acceptance, before, after, afterKind, note) {
  for (const [variant, r, expect] of [['before', before, 'fail-until-fixed'], ['after', after, afterKind === 'text-alternative' ? 'pass-now' : 'fail-until-fixed']]) {
    out.push({
      $comment: 'Agent 10 synthetic renderer-remediation fixture (UX10.3 B). Not engine output.',
      synthetic: true, id: `${id}-${variant}`, finding, priority, variant, afterKind: variant === 'after' ? afterKind : null,
      requirement, acceptance, expect, note, response: r,
    });
  }
}

// F-R1 verification glyphs
pair('rem01-check-glyphs', 'F-R1 (= Agent 9 R9-G02, part 1)', 'P1',
  'A verification mark must never print as "?" or any substitute character. Either draw ✓/✗ as vector glyphs with the words, or print the words only.',
  [{ check: 'no-new-question-marks' }],
  resp('01b', 'Checking two roots', [h('Check'), VER, p('✓ x = 2: 4 − 10 + 6 = 0'), p('✗ x = −1: rejected, the left side is 1 but the right side is −1')]),
  resp('01a', 'Checking two roots', [h('Check'), VER, p('Check passed: x = 2 gives 4 − 10 + 6 = 0.'), p('Check failed: x = −1 is rejected; the left side is 1 but the right side is −1.')]),
  'text-alternative', 'Text alternative is the wording-system rule today (WORDING-SYSTEM §1 rule 7).');

// R9-G02 subscripts in prose
pair('rem02-prose-subscripts', 'R9-G02 (subscripts in prose)', 'P1',
  'Subscripted symbols in prose must render as a lowered smaller character or as a readable text alternative; never "?".',
  [{ check: 'no-new-question-marks' }],
  resp('02b', 'Two forces on a box', [h('Given'), p('F₁ = 50 N to the right, F₂ = 30 N to the left, v₀ = 0.')]),
  resp('02a', 'Two forces on a box', [h('Given'), m(L`F_1 = 50\,\mathrm{N} \text{ (right)}, \quad F_2 = 30\,\mathrm{N} \text{ (left)}, \quad v_0 = 0`), p('F1 and F2 are the two forces; v0 is the starting speed.')]),
  'text-alternative', 'Symbols with subscripts go in maths blocks (typeset correctly today); prose names them without subscripts.');

// F-R2 orphaned heading (heading + figure pagination)
const m06 = JSON.parse(readFileSync(`${ADV}m06-calculus.json`, 'utf8')).response;
pair('rem03-orphan-heading', 'F-R2', 'P1',
  'A heading, its evidence label and the first following block (figure, maths line or first paragraph line) must start on the same page. If the figure does not fit, the heading moves with it.',
  [{ check: 'same-page', first: 'Graph for part (b)', second: 'Figure 1' }],
  m06, m06, 'spec-only', 'No workaround in input: depends on page fill. Measured with the m06 advanced fixture.');

// F-R3 raw notation in transcripts
pair('rem04-transcript-notation', 'F-R3', 'P2',
  'A maths-kind transcript line must show typeset or Unicode notation (x²), never recognizer syntax (x^2, sqrt(), */).',
  [{ check: 'not-contains', values: ['^', 'sqrt(', '*'] }],
  resp('04b', 'Solving a quadratic', [h('Your question (as read)'), tr('math', 'x^2 - 5x + 6 = 0'), tr('math', 'y = sqrt(x) * 3')]),
  resp('04a', 'Solving a quadratic', [h('Your question (as read)'), tr('text', 'x² − 5x + 6 = 0'), tr('text', 'y = 3√x')]),
  'text-alternative', 'Alternative: the composer passes a Unicode reading (² ³ √ −) as a text line; full fix: typeset math-kind lines.');

// F-R4 repeated evidence label
pair('rem05-repeated-label', 'F-R4', 'P3',
  'The same evidence label appears at most once per page for a run of consecutive sections with the same evidence; it is repeated after a page break.',
  [{ check: 'max-occurrences-per-page', value: 'Verified by the calculation engine', max: 1 }],
  resp('05b', 'Three parts', [h('Part (a)'), VER, m(L`x = 2`), h('Part (b)'), VER, m(L`y = 5`), h('Part (c)'), VER, m(L`z = 7`)]),
  resp('05a', 'Three parts', [h('Part (a)'), VER, m(L`x = 2`), h('Part (b)'), m(L`y = 5`), h('Part (c)'), m(L`z = 7`)]),
  'text-alternative', 'Alternative: the composer emits the label once per run. Full fix: renderer de-duplicates.');

// F-R5 title line is the file title
pair('rem06-title-line', 'F-R5', 'P2',
  'The first line of page 1 is a readable document title (≤ 60 characters), not the file-name pattern; the file-name pattern stays in the device title (DOCUMENT-IDENTITY).',
  [{ check: 'first-line-not-matching', pattern: '^AI · .* · p\\d+ · \\d{4}-\\d{2}-\\d{2}' }],
  resp('06b', 'AI · Math · Solution · p3 · 2026-12-15 1500', [h('Answer'), VER, m(L`x = 2 \text{ or } x = 3`)]),
  resp('06a', 'Solving a quadratic equation', [h('Answer'), VER, m(L`x = 2 \text{ or } x = 3`)]),
  'text-alternative', 'Alternative: response.title is the readable title; the device file title is produced separately.');

// F-R6 prose minus spacing (visual; measured by text layout)
pair('rem07-prose-minus', 'F-R6', 'P3',
  'A minus sign between two terms has equal visible space on both sides (ink gaps differ by at most 1 pt at 300 dpi, measured between upright digits), in prose as in typeset maths; none before a negative number.',
  [{ check: 'minus-gap-balance', tol: 1 }],
  resp('07b', 'Minus spacing', [p('Subtract: 12 − 5 = 7, then 7 − 3 = 4, so 40 − 36 = 4.')]),
  resp('07a', 'Minus spacing', [m(L`12 - 5 = 7, \quad 7 - 3 = 4, \quad 40 - 36 = 4`), p('Subtract each pair as shown above.')]),
  'text-alternative', 'Measured from pdftotext word boxes (plain text extraction cannot see this defect; found by raster inspection). Raster check remains the final judge.');

// F-R7 small furniture
pair('rem08-furniture-size', 'F-R7', 'P1',
  'Every text run a user must read is at least 8 pt: running header, footer, figure notes and notation notices included.',
  [{ check: 'min-font-size', min: 8 }],
  resp('08b', 'Furniture size', [h('Answer'), VER, m(L`x = 2`), p('Short body text.')]),
  resp('08b', 'Furniture size', [h('Answer'), VER, m(L`x = 2`), p('Short body text.')]),
  'spec-only', 'Renderer-only fix (header 7.5 pt, footer 7 pt, notes 7.5 pt today).');

// F-R8 (UX10.3 late refresh, Agent 2 e4d0044): command lines are neutralized in composeResponse, not at the render
// boundary; a response composed elsewhere (reference sheets, study materials, overlays) can still print one.
pair('rem09-command-line', 'F-R8 (new, ACTIVATION-SECURITY-UX §5)', 'P1',
  'No rendered line, heading or label reads as an activation command on its own, whichever component composed the blocks: apply the command-line neutralization (commandSafety.ts) inside renderResponsePdf as well as in composeResponse.',
  [{ check: 'no-standalone-command-line' }],
  resp('09a', 'Command words', [h('ANSWER'), VER, m(L`x = 2`), h('How to stop the AI'), p('LOCK AI'), p('Write it on its own line in any notebook the AI reads.')]),
  resp('09b', 'Command words', [h('Final answer'), VER, m(L`x = 2`), h('How to stop the AI'), p('Write LOCK AI on its own line in any notebook the AI reads.')]),
  'text-alternative', 'The text alternative is what composeResponse already produces; the fix makes the renderer enforce it for every producer.');

// F-R8 part 2 (Codex 2 audit §3, queue item #18): the title is drawn on page 1 and repeated as the running header on
// later pages outside the per-block command check, so a title that is itself a command still prints as one.
const longBody = Array.from({ length: 34 }, (_, i) => p(`Step ${i + 1}. Check the page lock status before writing; the AI reads only unlocked notebooks.`));
pair('rem10-command-title', 'F-R8 part 2 (Codex 2 audit §3: title and repeated header)', 'P1',
  'Neither the page-1 title nor the running header repeated on later pages reads as an activation command on its own: apply the same command-line check to the title as to body blocks.',
  [{ check: 'no-standalone-command-line' }, { check: 'min-pages', min: 2 }],
  resp('10a', 'UNLOCK AI', [h('Turning the AI back on'), ...longBody]),
  resp('10b', 'Turning the AI back on', [h('Turning the AI back on'), ...longBody]),
  'text-alternative', 'Two pages, so the running header is exercised as well as the title. The text alternative is a descriptive title.');

mkdirSync(OUT, { recursive: true });
for (const f of out) writeFileSync(`${OUT}${f.id}.json`, JSON.stringify(f, null, 2) + '\n');
console.log(`wrote ${out.length} remediation fixtures`);

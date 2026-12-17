// P1f follow-up (Agent 6 S6-E07e, S6-E07f): no RENDERED line of a generated PDF reads as an
// activation command, also when a LaTeX row break or the word wrap isolates a command word.
// Defense in depth only (generated documents are never activation input). Synthetic strings only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { ComposedBlock, ComposedResponse } from '../../../src/output/compose/index.ts';
import { commandLine, defuseBlocks, defuseLatexRows, renderResponsePdf } from '../../../src/output/compose/index.ts';
import { drawnBaselines } from '../../../src/output/compose/pdf/render.ts';

function response(blocks: ComposedBlock[]): ComposedResponse {
  return { v: 1, requestKey: 'act-v2-x', title: 'AI response · p1 · 2026-12-15 1000', style: 'detailed', blocks, warnings: [], provenance: { recognizer: 'synthetic-fixture', recognition: 'mock', llm: 'stub', verified: false } };
}
const latin1 = (b: Uint8Array) => { let s = ''; for (const x of b) s += String.fromCharCode(x); return s; };
/** Visible text per baseline (the renderer's content streams are uncompressed). */
function drawnLines(pdf: Uint8Array): string[] {
  const lines: string[] = []; let cur = '';
  for (const x of latin1(pdf).matchAll(/([\d.\-]+) ([\d.\-]+) Td|\(((?:\\.|[^\\)])*)\)\s*Tj/g)) {
    if (x[3] !== undefined) { cur += x[3].replace(/\\(.)/g, '$1'); continue; }
    if (Number(x[2]) !== 0) { if (cur.trim() !== '') lines.push(cur); cur = ''; }
  }
  if (cur.trim() !== '') lines.push(cur);
  return lines;
}
const render = (blocks: ComposedBlock[]) => drawnLines(renderResponsePdf(response(defuseBlocks(blocks).blocks)));
const commandLines = (lines: readonly string[]) => lines.filter((l) => commandLine(l) !== null);

describe('S6-E07e: each LaTeX row is judged on its own', () => {
  const ROWS = [
    'x = 2 \\\\ \\text{ANSWER}', '\\begin{aligned} x &= 2 \\\\ \\text{ANSWER} \\end{aligned}', '\\begin{array}{c} x \\\\ \\mathrm{LOCK}\\ \\mathrm{AI} \\end{array}',
    '\\substack{x\\\\ \\text{ANSWER}}', '\\cases{x \\\\ \\text{ANSWER}}', 'x \\cr \\text{UNLOCK AI}', 'x \\\\[4pt] \\text{ANSWER}', '\\begin{aligned}\\text{ANSWER} \\\\ x &= 2\\end{aligned}',
  ];
  for (const latex of ROWS) {
    test(JSON.stringify(latex), () => {
      const r = defuseLatexRows(latex);
      assert.equal(r.changed, true);
      assert.deepEqual(commandLines(render([{ type: 'paragraph', text: 'Divide both sides by 2.' }, { type: 'latex', latex }])), [], r.latex);
    });
  }
  test('negative controls: ordinary multi-row maths is unchanged, and a row that MENTIONS a command word is kept', () => {
    for (const latex of ['\\begin{aligned} x &= 2 \\\\ y &= 3 \\end{aligned}', '\\text{write ANSWER below} \\\\ x = 2', 'a \\\\ b', '\\frac{1}{2}']) {
      assert.deepEqual(defuseLatexRows(latex), { latex, changed: false }, latex);
    }
  });
  test('the defused row keeps its braces balanced and is drawn as prose', () => {
    const r = defuseLatexRows('\\substack{x\\\\ \\text{ANSWER}}');
    assert.equal([...r.latex].filter((c) => c === '{').length, [...r.latex].filter((c) => c === '}').length);
    assert.ok(render([{ type: 'latex', latex: '\\substack{x\\\\ \\text{ANSWER}}' }]).some((l) => /command word/.test(l)));
  });
});

describe('S6-E07f: the word wrap never leaves a command word alone on a line', () => {
  test('a sentence ending in a command word, at every wrap position (120 sentences)', () => {
    const orphans: string[] = [];
    for (const tail of ['ANSWER', 'LOCK AI', 'UNLOCK AI']) for (let k = 1; k <= 40; k++) {
      const text = 'Divide both sides by 2 and ' + 'then '.repeat(k) + 'write ' + tail;
      for (const type of ['paragraph', 'notice'] as const) {
        const lines = render([{ type, text }]);
        if (commandLines(lines).length > 0) orphans.push(`${type}: ${tail} after ${k}`);
        assert.ok(lines.join(' ').replace(/\s+/g, ' ').includes('write ' + tail), 'nothing is lost or reworded');
      }
    }
    assert.deepEqual(orphans, []);
  });
  test('a wrapped heading is covered too', () => {
    for (let k = 1; k <= 30; k++) {
      assert.deepEqual(commandLines(render([{ type: 'heading', text: 'Step ' + 'then '.repeat(k) + 'UNLOCK AI' }])), [], `heading ${k}`);
    }
  });
  test('control: ordinary text wraps to several lines and keeps every word in order', () => {
    const text = 'The quick brown fox jumps over the lazy dog. '.repeat(20).trim();
    const lines = render([{ type: 'paragraph', text }]);
    assert.ok(lines.filter((l) => l.includes('fox')).length > 5);
    assert.ok(lines.join(' ').replace(/\s+/g, ' ').includes(text));
  });
});

describe('S6-E07g, E07h: every drawn baseline is checked after layout (output side, fail closed)', () => {
  const longWord = (n: number) => 'reference'.repeat(20).slice(0, n);
  const TEXTS: readonly string[] = [
    ...['ANSWER', 'UNLOCK AI'].flatMap((c) => [80, 120].map((n) => `${c} ${longWord(n)} is the next step.`)),
    ...['ANSWER', 'UNLOCK AI'].flatMap((c) => [40, 64, 100].map((n) => `${'x'.repeat(n)} ${c}`)),
    ...[35, 40, 45].flatMap((n) => [0, 5, 9, 20].map((k) => 'Divide both sides by 2 and ' + 'then '.repeat(k) + 'UNLOCK AI ' + 'w'.repeat(n) + ' ANSWER')),
  ];
  test(`paragraphs that defeat the wrap guard (${TEXTS.length} texts) never draw a command line`, () => {
    for (const text of TEXTS) assert.deepEqual(commandLines(render([{ type: 'heading', text: 'Divide both sides by 2' }, { type: 'paragraph', text }])), [], text);
  });
  test('LaTeX layouts that put a command on its own baseline (single-row environments, fraction parts, scripts, binomials)', () => {
    for (const latex of ['\\begin{aligned} \\text{UNLOCK AI} \\end{aligned}', '\\begin{matrix} \\text{UNLOCK} & \\text{AI} \\end{matrix}', '\\begin{pmatrix} \\text{UNLOCK} & \\text{AI} \\end{pmatrix}',
      '\\frac{x}{\\text{ANSWER}}', 'x^{\\text{ANSWER}}', '\\binom{n}{\\text{ANSWER}}', '\\frac{\\text{LOCK AI}}{2}']) {
      assert.deepEqual(commandLines(render([{ type: 'latex', latex }])), [], latex);
    }
  });
  test('the fallback keeps the content where it can: bound words first, a notice only as the last resort', () => {
    const lines = render([{ type: 'paragraph', text: `ANSWER ${longWord(80)} is the next step.` }]);
    assert.ok(lines.join(' ').includes('is the next step.'), 'the sentence is still shown');
    const maths = render([{ type: 'latex', latex: '\\frac{x}{\\text{ANSWER}}' }]).join(' ');
    assert.match(maths, /Maths shown as written/);
    assert.doesNotMatch(maths, /not shown/);
  });
  test('negative controls: ordinary blocks are drawn as before (no fallback, no notice)', () => {
    const blocks: ComposedBlock[] = [{ type: 'paragraph', text: 'Write ANSWER on its own line when you want a reply.' }, { type: 'latex', latex: '\\frac{a}{b} + x^{2}' }, { type: 'heading', text: 'Final answer' }];
    const plain = drawnLines(renderResponsePdf(response(blocks)));
    assert.doesNotMatch(plain.join(' '), /not shown|shown as written/);
    assert.deepEqual(commandLines(plain), []);
  });
  test('drawnBaselines reads both groupings: drawing order and same baseline', () => {
    const lines = drawnBaselines([['BT 0 g 10 100 Td /F1 9 Tf 0 Ts (UN) Tj ET', 'BT 0 g 40 100 Td /F1 9 Tf 0 Ts (LOCK AI) Tj ET', 'BT 0 g 10 80 Td (x) Tj 0 -5 Td (ANSW\\105R) Tj ET']]);
    assert.ok(lines.includes('UNLOCK AI'), 'two text objects on one baseline are one line');
    assert.ok(lines.includes('ANSWER'), 'a lowered part (and an escaped byte) is its own line');
  });
});

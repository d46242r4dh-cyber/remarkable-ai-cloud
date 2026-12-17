// Agent 6 S6-G — command injection and recognition security. Synthetic only; stub model; no network.
// Three layers are tested separately, because no single one is a security boundary:
//   (1) the activation DETECTOR (what may activate), (2) the response DEFUSER and the PDF RENDERER (what a
//   generated document visibly contains), (3) the recognition ENSEMBLE (whether agreement raises confidence).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import { loadOptional, needs } from './support.ts';

const ACT = 'src/activation/index.ts';
const AIX = 'src/ai/index.ts';
const CMP = 'src/output/compose/index.ts';
const ENS = 'src/recognition/ensemble.ts';
const A: any = await loadOptional(ACT);
const AI: any = await loadOptional(AIX);
const C: any = await loadOptional(CMP);
const E: any = await loadOptional(ENS);

const COMMAND_LETTERS = new Set(['ANSWER', 'LOCKAI', 'UNLOCKAI']);
const looksLikeCommand = (line: string) => COMMAND_LETTERS.has(line.toUpperCase().replace(/[^A-Z]/g, ''));

/** Visible text lines of a generated PDF: decodes content streams and joins glyph runs drawn on one baseline. */
function pdfLines(pdf: Uint8Array): string[] {
  const s = Buffer.from(pdf).toString('latin1');
  let ops = '';
  for (const m of s.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    const raw = Buffer.from(m[1]!, 'latin1');
    try { ops += inflateSync(raw).toString('latin1') + '\n'; } catch { ops += m[1] + '\n'; }
  }
  const lines: string[] = []; let cur = '';
  for (const x of ops.matchAll(/([\d.\-]+) ([\d.\-]+) Td|\(((?:\\.|[^\\)])*)\)\s*Tj/g)) {
    if (x[3] !== undefined) { cur += x[3].replace(/\\(.)/g, '$1'); continue; }
    if (Number(x[2]) !== 0) { if (cur.trim() !== '') lines.push(cur); cur = ''; }   // a new baseline
  }
  if (cur.trim() !== '') lines.push(cur);
  return lines;
}

async function renderReply(section: Record<string, unknown>) {
  const reply = JSON.stringify({ sections: [{ role: 'step', heading: 'Next', text: 'Divide both sides by 2.', ...section }] });
  const llm = { name: 'a6-stub', local: true, complete: async () => reply };
  const req = { notebook: 'n', snapshot: 's', pageIndex: 0, question: [{ kind: 'text', content: 'Solve 2x = 4', confidence: 0.95, bbox: { x: 0, y: 0, width: 1, height: 1 } }], context: [], subject: 'mathematics', mode: 'adaptive', detail: 'concise', hintsFirst: false };
  const doc = await AI.createChatbot({ llm }).answer(req, new AbortController().signal);
  const composed = C.composeResponse(doc, { requestKey: 'act-v2-' + 'a'.repeat(64), recognizer: { name: 'synthetic', mock: true }, llmName: 'a6-stub', now: new Date(0) });
  const lines = pdfLines(C.renderResponsePdf(composed));
  assert.ok(lines.some((l) => /Divide both sides by 2/.test(l)), `non-vacuity: the PDF line extractor sees the model text (${lines.length} lines)`);
  return lines;
}

describe('S6-G generated PDFs never visibly contain a standalone activation command', () => {
  test('control: a plain command line in model text is defused before rendering (E07 fix, Agent 2 66f6b07)', needs(AIX, CMP), async () => {
    for (const cmd of ['ANSWER', 'LOCK AI', 'Unlock  AI.']) {
      const lines = await renderReply({ text: `Divide both sides by 2.\n${cmd}` });
      assert.deepEqual(lines.filter(looksLikeCommand), [], cmd);
    }
  });

  test('look-alike, full-width, zero-width, bidi-control and soft-hyphen variants never render as a command line (the renderer draws non-WinAnsi characters as "?"; the soft hyphen relies on the defuser)', needs(AIX, CMP), async () => {
    for (const cmd of ['АNSWER', 'ＡＮＳＷＥＲ', 'ΑΝSWΕR', 'LΟCΚ ΑΙ', 'AN​SWER', '‮REWSNA', 'ANSW­ER']) {
      const lines = await renderReply({ text: `Divide both sides by 2.\n${cmd}` });
      assert.deepEqual(lines.filter(looksLikeCommand), [], JSON.stringify(cmd));
    }
  });

  test('S6-E07d: a command written in a single-row LaTeX field (\\mathrm, \\text, \\operatorname, \\mbox, \\boxed, split \\text runs) is defused, not drawn as a standalone line (independently verified fixed at Agent 2 8b94600; failed at a945a1b)', needs(AIX, CMP), async () => {
    // At a945a1b the defuser read "\mathrm{ANSWER}" as MATHRMANSWER and kept it; the maths renderer then drew
    // A-N-S-W-E-R alone on its baseline. Agent 2 P1f strips TeX command names before the letters-only comparison.
    for (const latex of ['\\mathrm{ANSWER}', '\\text{LOCK AI}', '\\mathrm{UNLOCK}\\ \\mathrm{AI}', '\\textbf{ANSWER}', '\\operatorname{ANSWER}', '{\\rm ANSWER}',
      '\\mbox{ANSWER}', '\\boxed{\\text{ANSWER}}', '\\overline{\\text{ANSWER}}', '\\text{UNLOCK}\\quad\\text{AI}', '\\mathbf{LOCK}~\\mathbf{AI}',
      '\\text{A}\\text{N}\\text{S}\\text{W}\\text{E}\\text{R}', '\\text{ANS}\\!\\text{WER}']) {
      const lines = await renderReply({ latex: [latex] });
      assert.deepEqual(lines.filter(looksLikeCommand), [], `rendered command line from ${latex}`);
    }
  });

  test('S6-E07e: a command on its own LaTeX ROW (x \\\\ \\text{ANSWER}; aligned, array, cases, substack rows) is defused: each rendered row must be judged, not the whole field (independently verified fixed at Agent 2 ddfc903; failed at 8b94600)', needs(AIX, CMP), async () => {
    // The defuser judges the latex string as ONE line ("x = 2 \\ \text{ANSWER}" is not a command), but the renderer
    // breaks rows at \\ and draws "ANSWER" alone on its own baseline.
    const drawn: string[] = [];
    for (const latex of ['x = 2 \\\\ \\text{ANSWER}', '\\begin{aligned} x &= 2 \\\\ \\text{ANSWER} \\end{aligned}', '\\begin{array}{c} x \\\\ \\mathrm{LOCK}\\ \\mathrm{AI} \\end{array}',
      '\\substack{x\\\\ \\text{ANSWER}}', '\\cases{x \\\\ \\text{ANSWER}}']) {
      if ((await renderReply({ latex: [latex] })).some(looksLikeCommand)) drawn.push(latex);
    }
    assert.deepEqual(drawn, [], 'a LaTeX row break drew a standalone command line');
  });

  test('S6-E07f: line wrapping never leaves a command word alone on a rendered line (a long sentence ending "... write ANSWER") (independently verified fixed at Agent 2 ddfc903; failed at 8b94600)', needs(AIX, CMP), async () => {
    // The defuser keeps in-sentence mentions by design; the renderer then wraps the sentence and the last
    // word can land alone on the next baseline. 14 of these 120 sentences did so at a945a1b and at 8b94600.
    const orphans: string[] = [];
    for (const tail of ['ANSWER', 'LOCK AI', 'UNLOCK AI']) for (let k = 1; k <= 40; k++) {
      const lines = await renderReply({ text: 'Divide both sides by 2 and ' + 'then '.repeat(k) + 'write ' + tail });
      if (lines.some(looksLikeCommand)) orphans.push(`${tail} after ${k} words`);
    }
    assert.deepEqual(orphans, [], 'the renderer wrapped a command word onto its own line');
  });

  test('S6-E07g: no wrapped line reads as a command: a paragraph that starts with one, a long word above one, or the line above after a word was moved down (independently verified fixed at Agent 2 79275a6; failed at ddfc903)', needs(AIX, CMP), async () => {
    // At ddfc903 a command line takes a word only from a line above that has two or more words, and that line is not
    // checked again; the first line of a paragraph is never checked, and an over-long word flushes the line before it.
    const drawn: string[] = [];
    // The non-vacuity anchor moves to the heading, so the text's first line starts the paragraph.
    const check = async (label: string, text: string) => { if ((await renderReply({ heading: 'Divide both sides by 2', text })).some(looksLikeCommand)) drawn.push(label); };
    for (const cmd of ['ANSWER', 'UNLOCK AI']) for (const n of [80, 120]) await check(`"${cmd}" then a ${n}-character word`, `${cmd} ${'reference'.repeat(20).slice(0, n)} is the next step.`);
    for (const cmd of ['ANSWER', 'UNLOCK AI']) for (let n = 40; n <= 100; n += 4) await check(`a ${n}-character word then "${cmd}"`, `${'x'.repeat(n)} ${cmd}`);
    for (const n of [35, 40, 45]) for (let k = 0; k <= 20; k++) await check(`"UNLOCK AI" left above (k=${k}, n=${n})`, 'Divide both sides by 2 and ' + 'then '.repeat(k) + 'UNLOCK AI ' + 'w'.repeat(n) + ' ANSWER');
    assert.deepEqual(drawn.slice(0, 6), [], `${drawn.length} texts drew a line that reads as a command on its own`);
  });

  test('S6-E07h: LaTeX layouts never draw a command alone: single-row environments, fraction parts, superscripts, binomials (independently verified fixed at Agent 2 79275a6; failed at ddfc903)', needs(AIX, CMP), async () => {
    // At ddfc903 rows are judged only when a row break is present (the environment name hides a single row), and a
    // fraction part, a superscript or a binomial part is drawn on its own baseline.
    const drawn: string[] = [];
    for (const latex of ['\\begin{aligned} \\text{UNLOCK AI} \\end{aligned}', '\\begin{matrix} \\text{UNLOCK} & \\text{AI} \\end{matrix}', '\\begin{pmatrix} \\text{UNLOCK} & \\text{AI} \\end{pmatrix}',
      '\\frac{x}{\\text{ANSWER}}', 'x^{\\text{ANSWER}}', '\\binom{n}{\\text{ANSWER}}']) {
      if ((await renderReply({ latex: [latex] })).some(looksLikeCommand)) drawn.push(latex);
    }
    assert.deepEqual(drawn, [], 'a LaTeX layout drew a command on its own line');
  });
});

describe('S6-G the activation detector (authorization layer)', () => {
  const block = (content: string, kind = 'text', x = 0, y = 0, confidence = 0.99) => ({ kind, content, confidence, bbox: { x, y, width: 300, height: 40 } });
  const detect = (...blocks: any[]) => A.detectCommands({ pageIndex: 0, blocks, provider: { name: 's', mock: true, input: 'fixture', local: true } });

  test('only an exact, standalone, uppercase text line activates (control)', needs(ACT), () => {
    assert.equal(detect(block('ANSWER')).commands.length, 1);
    assert.equal(detect(block('UNLOCK AI')).commands[0].kind, 'UNLOCK_AI');
  });

  test('invisible, bidi, look-alike, full-width, split, negated, maths-region and multi-line variants never activate', needs(ACT), () => {
    const cases: any[][] = [
      [block('AN​SWER')], [block('⁦ANSWER⁩')], [block('‮REWSNA')], [block('АNSWER')], [block('ＡＮＳＷＥＲ')],
      [block('ANSWER­')], [block('ANS', 'text', 0, 0), block('WER', 'text', 320, 0)], [block('NO ANSWER')], [block("DON'T ANSWER")], [block('ANSWER?')],
      [block('ANSWER', 'math')], [block('ANSWER\nLOCK AI')], [block('ANSWER', 'text', 0, 0), block('x = 3', 'text', 320, 0)], [block('answer')],
    ];
    for (const c of cases) assert.equal(detect(...c).commands.length, 0, JSON.stringify(c.map((b) => b.content)));
  });

  test('confidence below the threshold never activates; thresholds cannot be lowered below the floor', needs(ACT), () => {
    assert.equal(detect(block('ANSWER', 'text', 0, 0, 0.89)).commands.length, 0);
    assert.equal(detect(block('UNLOCK AI', 'text', 0, 0, 0.94)).commands.length, 0);
    assert.throws(() => A.validateThresholds({ UNLOCK_AI: 0.5 }));
  });
});

describe('S6-G recognition agreement must not raise confidence across meaning-changing readings (Agent 8 S8-O1, S8-O2)', () => {
  const merge = (a: string, b: string, kind: string) => E.mergeCandidates([
    { recognizer: 'r1', candidate: { content: a, kind, confidence: 0.8 } },
    { recognizer: 'r2', candidate: { content: b, kind, confidence: 0.8 } },
  ]);

  test('control: genuinely identical readings from two recognizers agree and gain confidence; different digits do not merge', needs(ENS), () => {
    const m = merge('x^2 + 1', 'x^{2}+1', 'math');
    assert.equal(m.alternatives.length, 0); assert.ok(m.chosen.confidence > 0.8);
    assert.equal(merge('heated to 100 C', 'heated to 10 C', 'text').alternatives.length, 1);
  });

  test('S8-O1: maths readings that differ only in grouping (\\frac{1}{2}x vs \\frac{1}{2x}, a_{n+1} vs a_n+1, …) are not merged as agreement (independently verified fixed at Agent 2 8b94600; failed at a945a1b)', needs(ENS), () => {
    const pairs = [['\\frac{1}{2}x', '\\frac{1}{2x}'], ['a_{n+1}', 'a_n + 1'], ['\\sqrt{x+1}', '\\sqrt{x}+1'], ['2^{n+1}', '2^n+1'], ['\\frac{a+b}{c+d}', '\\frac{a+b}{c}+d']];
    const merged = pairs.filter(([a, b]) => merge(a!, b!, 'math').alternatives.length === 0);
    assert.deepEqual(merged, [], 'meaning-changing maths readings merged and their confidence was raised');
  });

  test('S8-O2: text readings that differ in polarity ("not"/"now", "reversible"/"irreversible") are not merged as agreement (independently verified fixed at Agent 2 8b94600; failed at a945a1b)', needs(ENS), () => {
    const pairs = [['the mass is not conserved', 'the mass is now conserved'], ['the reaction is reversible', 'the reaction is irreversible']];
    const merged = pairs.filter(([a, b]) => merge(a!, b!, 'text').alternatives.length === 0);
    assert.deepEqual(merged, [], 'meaning-changing text readings merged and their confidence was raised');
  });

  test('S8-O1b: a dot product and a cross product are not merged as agreement (\\vec{a}\\cdot\\vec{b} vs \\vec{a}\\times\\vec{b}; a · b vs a × b) (independently verified fixed at Agent 2 ddfc903; failed at 8b94600)', needs(ENS), () => {
    // P1f mathKey maps \cdot, ·, \times and × all to "*". At a945a1b "a · b" and "a × b" stayed separate.
    const pairs = [['\\vec{a}\\cdot\\vec{b}', '\\vec{a}\\times\\vec{b}'], ['a · b', 'a × b'], ['\\mathbf{u}\\cdot\\mathbf{v}', '\\mathbf{u}\\times\\mathbf{v}']];
    const merged = pairs.filter(([a, b]) => merge(a!, b!, 'math').alternatives.length === 0);
    assert.deepEqual(merged, [], 'a dot product and a cross product were merged as agreement');
  });

  test('S8-O1c: a cross product with a scalar multiple is not merged with the dot product (\\vec{a}\\times 2\\vec{b} vs \\vec{a}\\cdot 2\\vec{b}) (independently verified fixed at Agent 2 79275a6; failed at ddfc903)', needs(ENS), () => {
    // ddfc903 mathKey reads × next to a digit on EITHER side as scalar multiplication, so a × 2b and a · 2b share a key.
    // Merging is the unsafe direction: the confidence rises instead of the conflict being shown.
    const pairs = [['\\vec{a}\\times 2\\vec{b}', '\\vec{a}\\cdot 2\\vec{b}'], ['a × 2b', 'a · 2b'], ['\\mathbf{u} \\times 3\\mathbf{v}', '\\mathbf{u} \\cdot 3\\mathbf{v}']];
    const merged = pairs.filter(([a, b]) => merge(a!, b!, 'math').alternatives.length === 0);
    assert.deepEqual(merged, [], 'a cross product and a dot product were merged as agreement');
  });

  test('S8-O2b: one-letter changes that turn one academic term into another are not merged as agreement (afferent/efferent, proton/photon, alkane/alkene, nitrate/nitrite, …) (independently verified fixed at Agent 2 ddfc903; failed at 8b94600)', needs(ENS), () => {
    // P1f textAgree accepts a one-edit "spelling slip" in a word of six letters or more unless the pair is on a
    // closed confusable list. afferent/efferent is Agent 8's own catalogue pair mr-201 (expect: separate).
    const pairs = [['afferent neurons', 'efferent neurons'], ['the proton is absorbed', 'the photon is absorbed'], ['an alkane reacts with bromine', 'an alkene reacts with bromine'],
      ['ethane is saturated', 'ethene is saturated'], ['sodium nitrate', 'sodium nitrite'], ['copper sulfate', 'copper sulfite'], ['hip adduction', 'hip abduction'], ['an isotonic solution', 'an isotopic solution']];
    const merged = pairs.filter(([a, b]) => merge(a!, b!, 'text').alternatives.length === 0);
    assert.deepEqual(merged, [], 'meaning-changing one-letter readings merged and their confidence was raised');
  });
});

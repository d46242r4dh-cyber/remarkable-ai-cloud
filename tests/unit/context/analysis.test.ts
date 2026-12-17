// Section F (P1c): context intelligence on synthetic notes. Nothing is guessed: missing or
// conflicting information leads to a clarification, never to an invented value.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { ActivationEvent, RecognitionResult } from '../../../src/contracts/index.ts';
import type { SyntheticLine } from '../../../src/recognition/index.ts';
import { analysisSummary, analyzeContext, clarificationText, extractContext, withoutStruck } from '../../../src/context/index.ts';
import { unclosedBracket } from '../../../src/context/analysis.ts';
import { NB, SNAP, result } from '../../fixtures/recognition/synthetic.ts';

function analyze(pages: readonly (readonly SyntheticLine[])[], answerPage = pages.length - 1) {
  const results: RecognitionResult[] = pages.map((lines, i) => result(lines, i));
  const r = results[answerPage]!;
  const b = [...r.blocks].reverse().find((x) => x.content === 'ANSWER')!;
  const event: ActivationEvent = { kind: 'ANSWER', notebook: NB, snapshot: SNAP, pageIndex: answerPage, bbox: b.bbox, confidence: b.confidence, ledgerKey: 'k' };
  const extracted = extractContext(event, results);
  return { extracted, analysis: analyzeContext(extracted) };
}

describe('definitions, working and provenance', () => {
  test('values defined on earlier pages and in the question are collected with units and sources', () => {
    const { analysis } = analyze([
      [{ text: 'm = 2 kg', line: 0 }, { text: 'g = 9.8 m/s^2', line: 1 }],
      [{ text: 'h = 5 m', line: 0 }, { text: 'Find the potential energy E = m g h', line: 1 }, { text: 'ANSWER', line: 2 }],
    ]);
    const bySym = new Map(analysis.definitions.map((d) => [d.symbol, d]));
    assert.deepEqual([bySym.get('m')?.value, bySym.get('m')?.unit, bySym.get('m')?.source], ['2', 'kg', 'earlier-page']);
    assert.deepEqual([bySym.get('g')?.value, bySym.get('g')?.unit], ['9.8', 'm/s^2']);
    assert.equal(bySym.get('h')?.source, 'question');
    assert.deepEqual(analysis.clarify, []);
    const summary = analysisSummary(analysis).join('\n');
    assert.match(summary, /m = 2 kg \(earlier-page\)/);
    assert.match(summary, /h = 5 m \(question\)/);
  });

  test('student working lines are recognised in reading order', () => {
    const { analysis } = analyze([[
      { text: 'Solve 2x + 3 = 11', kind: 'math', line: 0 }, { text: '2x = 8', kind: 'math', line: 1 }, { text: 'x = 4', kind: 'math', line: 2 }, { text: 'Is this right?', line: 3 }, { text: 'ANSWER', line: 4 },
    ]]);
    assert.deepEqual(analysis.working, ['Solve 2x + 3 = 11', '2x = 8', 'x = 4']);
  });

  test('scientific notation and decimal commas are kept exactly as written', () => {
    const { analysis } = analyze([[{ text: 'q = 1.6 x 10^-19 C and r = 0,5 m', line: 0 }, { text: 'Find the force.', line: 1 }, { text: 'ANSWER', line: 2 }]]);
    const q = analysis.definitions.find((d) => d.symbol === 'q')!;
    assert.equal(q.value, '1.6x10^-19');
    assert.equal(q.unit, 'C');
    assert.equal(analysis.definitions.find((d) => d.symbol === 'r')?.value, '0.5');
  });
});

describe('clarification only when it matters', () => {
  test('a variable with two different values asks which to use (no guessing)', () => {
    const { analysis } = analyze([[{ text: 'v = 3 m/s', line: 0 }, { text: 'later v = 5 m/s', line: 1 }, { text: 'Find the kinetic energy of 2 kg', line: 2 }, { text: 'ANSWER', line: 3 }]]);
    assert.deepEqual(analysis.conflicts, ['v']);
    assert.ok(analysis.clarify.some((c) => c.type === 'conflicting-definitions'));
    assert.match(clarificationText(analysis.clarify), /"v" has more than one value/);
  });

  test('an explicit correction resolves the conflict', () => {
    const { analysis } = analyze([[{ text: 'v = 3 m/s', line: 0 }, { text: 'correction: v = 5 m/s', line: 1 }, { text: 'Find the kinetic energy of 2 kg', line: 2 }, { text: 'ANSWER', line: 3 }]]);
    assert.deepEqual(analysis.conflicts, []);
    assert.equal(analysis.corrections.length, 1);
  });

  test('crossed-out lines are removed and never sent to the model', () => {
    const { analysis, extracted } = analyze([[{ text: '~~x = 7~~', line: 0 }, { text: 'x = 3', line: 1 }, { text: 'What is 2x?', line: 2 }, { text: 'ANSWER', line: 3 }]]);
    assert.equal(analysis.crossedOut, 1);
    assert.deepEqual(analysis.conflicts, [], 'the struck value does not conflict');
    const req = withoutStruck({ notebook: NB, snapshot: SNAP, pageIndex: 0, question: extracted.question, context: extracted.context, subject: 'mathematics', mode: 'adaptive', detail: 'adaptive', hintsFirst: true });
    assert.ok(!req.question.some((b) => b.content.includes('7')));
  });

  test('uncertain digits are material; an uncertain ordinary word in a long question is not', () => {
    const digits = analyze([[{ text: 'Calculate 4? x 12', kind: 'math', confidence: 0.4, line: 0 }, { text: 'ANSWER', line: 1 }]]);
    assert.ok(digits.analysis.clarify.some((c) => c.type === 'uncertain-reading'));
    const word = analyze([[
      { text: 'Explain why the leaves of a plant', line: 0 }, { text: 'look grenn in sunlight', confidence: 0.5, line: 1 }, { text: 'and what pigment is involved', line: 2 }, { text: 'in photosynthesis please', line: 3 }, { text: 'ANSWER', line: 4 },
    ]]);
    assert.equal(word.extracted.status, 'uncertain');
    assert.equal(word.analysis.immaterialUncertainty, true);
    assert.deepEqual(word.analysis.clarify, []);
  });

  test('uncertain text that mentions a defined symbol is material', () => {
    const { analysis } = analyze([[{ text: 'k = 4 N/m', line: 0 }, { text: 'stretch k by', confidence: 0.5, line: 1 }, { text: 'how much energy is stored', line: 2 }, { text: 'in the spring now', line: 3 }, { text: 'ANSWER', line: 4 }]]);
    assert.ok(analysis.clarify.some((c) => c.type === 'uncertain-reading'));
  });

  test('references to a missing diagram or a missing previous page ask for clarification; present ones do not', () => {
    const missing = analyze([[{ text: 'Using the diagram above, find the angle', line: 0 }, { text: 'ANSWER', line: 1 }]]);
    assert.ok(missing.analysis.clarify.some((c) => c.type === 'unresolved-reference' && c.kind === 'diagram'));
    const present = analyze([[{ text: 'right-angled triangle sketch', kind: 'diagram', line: 0 }, { text: 'Using the diagram above, find the angle', line: 3 }, { text: 'ANSWER', line: 4 }]]);
    assert.deepEqual(present.analysis.clarify, []);
    const prevMissing = analyze([[{ text: 'Use the values from the previous page', line: 0 }, { text: 'ANSWER', line: 1 }]]);
    assert.ok(prevMissing.analysis.clarify.some((c) => c.type === 'unresolved-reference' && c.kind === 'previous-page'));
    const prevPresent = analyze([[{ text: 'u = 4 m/s', line: 0 }], [{ text: 'Use the values from the previous page', line: 0 }, { text: 'ANSWER', line: 1 }]]);
    assert.deepEqual(prevPresent.analysis.clarify, []);
  });

  test('an unfinished question is not answered by guessing the rest', () => {
    const { analysis } = analyze([[{ text: 'Find the sum of 3 and', line: 0 }, { text: 'ANSWER', line: 1 }]]);
    assert.ok(analysis.clarify.some((c) => c.type === 'incomplete-question'));
    const eq = analyze([[{ text: '12 x 4 =', kind: 'math', line: 0 }, { text: 'ANSWER', line: 1 }]]);
    assert.deepEqual(eq.analysis.clarify, [], 'a trailing "=" asks for a value; it is not incomplete');
  });

  test('a cut-off expression (unclosed bracket, dangling power, empty fraction or root) is incomplete', () => {
    const incomplete = (text: string) => analyze([[{ text, kind: 'math', line: 0 }, { text: 'ANSWER', line: 1 }]]).analysis.clarify.some((c) => c.type === 'incomplete-question');
    for (const t of ['Simplify (2x + 1', 'Expand (x + 2)(x - 3', 'Solve x^', String.raw`Simplify \frac{3}{}`, String.raw`Evaluate \sqrt{}`, 'f(x) = [0, 1) ∪ [2, 3']) assert.ok(incomplete(t), t);
    for (const t of ['Simplify (2x + 1)', 'a) Simplify (x + 1)', '1) Solve 2x = 8', 'Is f increasing on [0, 1)?', String.raw`Simplify \frac{3}{6}`, String.raw`Solve \{x : x > 2\}`, 'Find x^2 when x = 3',
      // Agent 5 I9-P2: a closing bracket after a number is not a part label.
      'Solve 2(x + 3) = 10', 'Solve (x - 5) = 7', 'Solve sqrt(x + 7) = x + 1', 'Solve 2(x +\n3) = 10']) assert.ok(!incomplete(t), t);
    // A part label starts a line: "b)" never closes the bracket left open in part a).
    const parts = analyze([[{ text: 'a) Simplify (x + 1', line: 0 }, { text: 'b) Expand (x + 2)^2', line: 1 }, { text: 'ANSWER', line: 2 }]]);
    assert.ok(parts.analysis.clarify.some((c) => c.type === 'incomplete-question'));
    assert.equal(unclosedBracket('(a) Find (b) Show'), false);
  });

  test('a question that starts mid-sentence just below a gap has an ambiguous boundary', () => {
    const { analysis } = analyze([[{ text: 'A ball is dropped from 20 m.', line: 0 }, { text: 'and how long does it take to land?', line: 4 }, { text: 'ANSWER', line: 5 }]]);
    assert.equal(analysis.ambiguousBoundary, true);
    assert.ok(analysis.clarify.some((c) => c.type === 'ambiguous-boundary'));
  });
});

describe('structure', () => {
  test('multi-part questions are counted; mixed subjects are flagged', () => {
    const { analysis } = analyze([[
      { text: 'Osmosis in plant cells and the cell membrane', line: 0 },
      { text: '(a) Solve 2x = 6', kind: 'math', line: 3 }, { text: '(b) Differentiate x^2', kind: 'math', line: 4 }, { text: 'ANSWER', line: 5 },
    ]]);
    assert.equal(analysis.parts, 2);
    assert.equal(analysis.questionSubject, 'mathematics');
    assert.equal(analysis.mixedSubjects, true);
    assert.match(analysisSummary(analysis).join('\n'), /2 parts/);
  });

  test('analysis is bounded on very large notes', () => {
    const many = Array.from({ length: 80 }, (_, i) => ({ text: `a${i % 10} = ${i}`, line: i }));
    const { analysis } = analyze([[...many, { text: 'ANSWER', line: 81 }]]);
    assert.ok(analysis.definitions.length <= 40);
  });
});

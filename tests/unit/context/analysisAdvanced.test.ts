// P1d section F: advanced context intelligence on SYNTHETIC notes. Nothing is invented and
// conflicting information is never resolved silently.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { ActivationEvent, RecognitionResult } from '../../../src/contracts/index.ts';
import type { SyntheticLine } from '../../../src/recognition/index.ts';
import { analysisSummary, analyzeContext, clarificationText, extractContext } from '../../../src/context/index.ts';
import { NB, SNAP, result } from '../../fixtures/recognition/synthetic.ts';

function analyze(pages: readonly (readonly SyntheticLine[])[], answerPage = pages.length - 1) {
  const results: RecognitionResult[] = pages.map((lines, i) => result(lines, i));
  const r = results[answerPage]!;
  const b = [...r.blocks].reverse().find((x) => x.content === 'ANSWER')!;
  const event: ActivationEvent = { kind: 'ANSWER', notebook: NB, snapshot: SNAP, pageIndex: answerPage, bbox: b.bbox, confidence: b.confidence, ledgerKey: 'k' };
  return analyzeContext(extractContext(event, results));
}

describe('variables across pages and explicit corrections', () => {
  test('a value defined two pages back is carried with its provenance', () => {
    const a = analyze([[{ text: 'u = 4 m/s', line: 0 }], [{ text: 'Notes on motion', line: 0 }], [{ text: 'a = 2 m/s^2', line: 0 }, { text: 'Find v after t = 3 s', line: 1 }, { text: 'ANSWER', line: 2 }]]);
    const u = a.definitions.find((d) => d.symbol === 'u');
    assert.equal(u?.source, 'earlier-page');
    assert.deepEqual(a.clarify, []);
  });

  test('a correction that writes the value resolves the conflict, and the summary names what it replaces', () => {
    const a = analyze([[{ text: 'm = 3 kg', line: 0 }, { text: 'correction: m = 5 kg', line: 1 }, { text: 'Find the weight of m', line: 2 }, { text: 'ANSWER', line: 3 }]]);
    assert.deepEqual(a.conflicts, []);
    const s = analysisSummary(a).join('\n');
    assert.match(s, /m = 5 kg \(question, corrected in the notes; replaces 3 kg\)/);
  });

  test('a correction that only names the symbol resolves nothing (one clarification)', () => {
    const a = analyze([[{ text: 'm = 3 kg', line: 0 }, { text: 'm = 5 kg', line: 1 }, { text: 'correction: m is wrong above', line: 2 }, { text: 'Find the weight', line: 3 }, { text: 'ANSWER', line: 4 }]]);
    assert.deepEqual(a.conflicts, ['m']);
    assert.ok(a.clarify.some((c) => c.type === 'conflicting-definitions'));
  });
});

describe('several objects, missing values and units', () => {
  test('m_1 and m_2 with a bare m in the question asks which one (never picks)', () => {
    const a = analyze([[{ text: 'm_1 = 2 kg', line: 0 }, { text: 'm_2 = 3 kg', line: 1 }, { text: 'Find the force F = m a on the block', line: 2 }, { text: 'a = 4 m/s^2', line: 3 }, { text: 'ANSWER', line: 4 }]]);
    const c = a.clarify.find((x) => x.type === 'ambiguous-symbol');
    assert.ok(c !== undefined && c.type === 'ambiguous-symbol');
    assert.equal(c.symbol, 'm');
    assert.deepEqual([...c.candidates].sort(), ['m_1', 'm_2']);
    assert.match(clarificationText(a.clarify), /"m" could mean "m_\d" or "m_\d"/);
  });

  test('two objects with their own subscripts and no bare symbol need no clarification', () => {
    const a = analyze([[{ text: 'm_1 = 2 kg', line: 0 }, { text: 'm_2 = 3 kg', line: 1 }, { text: 'Find the total mass m_1 + m_2', line: 2 }, { text: 'ANSWER', line: 3 }]]);
    assert.ok(!a.clarify.some((x) => x.type === 'ambiguous-symbol'));
  });

  test('symbols with no value are listed, never filled in', () => {
    const a = analyze([[{ text: 'Calculate E = m c^2', kind: 'math', line: 0 }, { text: 'm = 2 kg', line: 1 }, { text: 'ANSWER', line: 2 }]]);
    assert.ok(a.undefinedSymbols.includes('c'));
    assert.ok(a.undefinedSymbols.includes('E'));
    assert.ok(!a.undefinedSymbols.includes('m'));
    assert.match(analysisSummary(a).join('\n'), /Never invent values/);
  });

  test('units carried through a product are checked: a mismatch is reported, a match is not', () => {
    const bad = analyze([[{ text: 'v = 12 m/s', line: 0 }, { text: 't = 3 s', line: 1 }, { text: 'd = v t = 36 m/s', line: 2 }, { text: 'Is this right?', line: 3 }, { text: 'ANSWER', line: 4 }]]);
    assert.equal(bad.unitIssues.length, 1);
    assert.match(bad.unitIssues[0]!, /Possible unit mismatch/);
    const good = analyze([[{ text: 'v = 12 m/s', line: 0 }, { text: 't = 3 s', line: 1 }, { text: 'd = v t = 36 m', line: 2 }, { text: 'Is this right?', line: 3 }, { text: 'ANSWER', line: 4 }]]);
    assert.deepEqual(good.unitIssues, []);
    const quotient = analyze([[{ text: 'd = 100 m', line: 0 }, { text: 't = 20 s', line: 1 }, { text: 'v = d / t = 5 m/s', line: 2 }, { text: 'ANSWER', line: 3 }]]);
    assert.deepEqual(quotient.unitIssues, []);
  });

  test('sums, powers and unknown symbols are skipped rather than guessed', () => {
    const a = analyze([[{ text: 'x = 2 m', line: 0 }, { text: 'y = x + z = 5 s', line: 1 }, { text: 'w = q r = 4 m', line: 2 }, { text: 'ANSWER', line: 3 }]]);
    assert.deepEqual(a.unitIssues, []);
  });
});

describe('question type and relevance', () => {
  test('process, calculation, explanation, check-work and definition questions are told apart', () => {
    const t = (q: string) => analyze([[{ text: q, line: 0 }, { text: 'ANSWER', line: 1 }]]).questionType;
    assert.equal(t('Describe the stages of mitosis'), 'process');
    assert.equal(t('Calculate the resistance of the wire'), 'calculation');
    assert.equal(t('Explain why the sky appears blue'), 'explanation');
    assert.equal(t('Check my working for question 3'), 'check-work');
    assert.equal(t('Prove that the sum of two even numbers is even'), 'proof');
    assert.equal(t('Define osmosis'), 'definition');
  });

  test('surrounding notes unrelated to the question are counted, related ones are not', () => {
    const a = analyze([[{ text: 'Shopping: bread, milk', line: 0 }, { text: 'Osmosis moves water across membranes', line: 1 }], [{ text: 'Explain osmosis in plant cells', line: 0 }, { text: 'ANSWER', line: 1 }]]);
    assert.equal(a.irrelevantContext, 1);
  });

  test('a biology process question is summarized as ordered stages for the model', () => {
    const a = analyze([[{ text: 'Describe the process of photosynthesis', line: 0 }, { text: 'ANSWER', line: 1 }]]);
    assert.match(analysisSummary(a).join('\n'), /ordered stages/);
  });
});

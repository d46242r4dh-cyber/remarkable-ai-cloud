import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AnswerDocument, AnswerRequest, AnswerSection, StudyMode } from '../../../src/contracts/index.ts';
import { LEAK_WARNING, STANDARD_HINT_HEADING, answerFacts, applyStudyPolicy, findLeaks, hintProblem, standardHint, wordsToNumber } from '../../../src/ai/study.ts';
import { composeResponse, renderPlainText } from '../../../src/output/compose/index.ts';

// P1d section I: controlled hint structure. Hints in guided modes describe a method; they may not
// introduce a value, state a computed result or announce the answer. Not paraphrase detection.

const UNLOCKED = { locked: false, examActive: false };
const block = (content: string) => ({ kind: 'math' as const, content, confidence: 0.95, bbox: { x: 0, y: 0, w: 100, h: 20 } });
function request(mode: StudyMode, q = 'Solve 2x + 4 = 12', extra: Partial<AnswerRequest> = {}): AnswerRequest {
  return { notebook: 'nb' as never, snapshot: 'snap' as never, pageIndex: 0, question: [block(q)], context: [], subject: 'mathematics', mode, detail: 'adaptive', hintsFirst: false, ...extra };
}
const hint = (text: string, heading = 'Hint — Start'): AnswerSection => ({ heading, text, source: 'general-knowledge' });
const doc = (mode: StudyMode, sections: AnswerSection[], q?: string): AnswerDocument => ({ request: request(mode, q), sections, verified: false, warnings: [] });
const OPTS = { requestKey: 'act-v2-learn', recognizer: { name: 'fixture', mock: true }, llmName: 'stub', now: new Date(Date.UTC(2026, 11, 15, 10)) };

describe('controlled hint structure', () => {
  const q = 'Solve 2x + 4 = 12';
  test('method-only hints are accepted, including values quoted from the question', () => {
    for (const t of ['Subtract 4 from both sides, then divide by 2.', 'Undo the addition first.', 'Write 2x = 12 - 4 next.', 'What does the 2 in front of x mean?']) {
      assert.equal(hintProblem(t, q), null, t);
    }
  });

  test('hints that introduce a value, state a computed result or announce the answer are refused', () => {
    assert.equal(hintProblem('Just check x = 4 first.', q), 'states-result');
    assert.equal(hintProblem('You should get 8 after subtracting.', q), 'new-value');
    assert.equal(hintProblem('x = (12 - 4)/2', q), 'states-result');
    assert.equal(hintProblem('The answer is the value that balances it.', q), 'announces-answer');
    assert.equal(hintProblem('So x equals 4.', q), 'announces-answer');
    assert.equal(hintProblem('x = 8 ÷ 2 so try that', q), 'states-result');
    assert.equal(hintProblem('Use a = 1, b = -5 and c = 6 in the formula.', 'Solve x^2 - 5x + 6 = 0'), null, 'quoting coefficients is a method');
  });

  test('a hint-only reply that states the answer is replaced, even when nothing else was withheld', () => {
    for (const mode of ['hint', 'check-my-work', 'tutor'] as const) {
      const r = applyStudyPolicy(doc(mode, [hint('Just check x = 4 first.')]), UNLOCKED);
      assert.ok(r.doc.sections.every((s) => !/x = 4/.test(s.text)), mode);
      assert.ok(r.standardHintUsed, mode);
      assert.ok(r.doc.warnings.includes(LEAK_WARNING), mode);
      assert.doesNotMatch(renderPlainText(composeResponse(r.doc, OPTS)), /x\s*=\s*4\b/, mode);
    }
  });

  test('safe hints survive the policy unchanged', () => {
    const r = applyStudyPolicy(doc('hint', [hint('Subtract 4 from both sides, then divide by 2.')]), UNLOCKED);
    assert.equal(r.doc.sections.length, 1);
    assert.equal(r.leaksBlocked, 0);
    assert.equal(r.standardHintUsed, false);
  });

  test('under any lock the controlled structure applies whatever the mode asked for', () => {
    for (const lock of [{ locked: true, examActive: false }, { locked: false, examActive: true }]) {
      const r = applyStudyPolicy(doc('full-explanation', [hint('The answer is x = 4.'), { heading: 'Answer', text: 'x = 4', source: 'engine' }]), lock);
      assert.equal(r.authorization.fullSolution, false);
      assert.ok(r.doc.sections.every((s) => !/4/.test(s.text)));
    }
  });

  test('an explicit full-solution request is not filtered by the hint structure', () => {
    const r = applyStudyPolicy(doc('full-explanation', [hint('Just check x = 4 first.'), { heading: 'Answer', text: 'x = 4', source: 'engine' }]), UNLOCKED);
    assert.equal(r.doc.sections.length, 2);
  });

  test('standard hints are fixed text and always pass the structure', () => {
    for (const subject of ['mathematics', 'physics', 'biology', 'general'] as const) {
      for (const reveal of ['hints', 'feedback'] as const) {
        const s = standardHint(subject, reveal);
        assert.ok(s.heading.startsWith(STANDARD_HINT_HEADING));
        assert.equal(hintProblem(s.text, ''), null, `${subject}/${reveal}`);
      }
    }
  });

  test('documented limitation: a word-only description of the answer is not detected structurally', () => {
    // "Mitosis" never appears in the hint as a value; only the withheld-fact guard can catch a term,
    // and only when the answer section states it. No paraphrase-proof detection is claimed.
    assert.equal(hintProblem('It is the kind of division that makes two identical cells.', 'Which process makes two identical cells?'), null);
  });

  test('figures and plots attached to a visible hint are dropped in guided modes', () => {
    const withPlot: AnswerSection = { ...hint('Sketch both sides as lines.'), plots: [{ title: 'Lines', series: [{ label: 'y', points: [[0, 4], [4, 12]] }] }] };
    const r = applyStudyPolicy(doc('hint', [withPlot]), UNLOCKED);
    assert.equal(r.doc.sections.length, 1);
    assert.equal(r.doc.sections[0]!.plots, undefined);
  });
});

// Agent 5 register (advisory, I5-HINT-POLICY): open Agent 2 composition-policy defects, reproduced
// as written and fixed here. Status stays "awaiting independent verification".
describe('Agent 5 D-24, D-25, D-28, D-19: composition-policy leak classes', () => {
  const answer = (text: string, latex?: string[]): AnswerSection => ({ heading: 'Answer', text, ...(latex === undefined ? {} : { latex }), source: 'engine' });
  const shown = (r: ReturnType<typeof applyStudyPolicy>) => r.doc.sections.map((s) => [s.heading, s.text, ...(s.latex ?? [])].join('\n')).join('\n');

  test('D-24: a clarification or unsupported note that states the answer is withheld in hint mode', () => {
    for (const s of [
      { heading: 'Clarification needed', text: 'Did you mean x = 4? Then the answer is 4.', source: 'general-knowledge' as const },
      { heading: 'Not supported', text: 'I cannot show steps, but x = 4.', source: 'general-knowledge' as const },
    ]) {
      const r = applyStudyPolicy(doc('hint', [s, answer('x = 4')]), UNLOCKED);
      assert.doesNotMatch(shown(r), /x\s*=\s*4/, s.heading);
      assert.ok(r.standardHintUsed, s.heading);
    }
  });

  test('D-24: a clarification that only asks about the question is still shown', () => {
    const c = { heading: 'Clarification needed', text: 'Is the first number 2 or 7?', source: 'general-knowledge' as const };
    const r = applyStudyPolicy(doc('hint', [c, answer('x = 4')]), UNLOCKED);
    assert.match(shown(r), /2 or 7/);
  });

  test('D-25: equivalent number forms of a withheld value are recognized', () => {
    const cases: [string, string, string, string[]][] = [
      ['Solve 2x = 1', 'x = 1/2', String.raw`x = \frac{1}{2}`, ['Try 0.5.', 'It is a half: 0.50', String.raw`$\tfrac{1}{2}$ works`]],
      ['Solve 2x = 8', 'x = 4', 'x = 4', ['Is 4.0 right?', 'check x = 4.00']],
      ['Find the kinetic energy of a 2000 kg car at 30 m/s.', 'E = 9.0 × 10^5 J', String.raw`E = 9.0 \times 10^{5}\,\mathrm{J}`, ['About 900000 J.', 'Roughly 9.0e5 J.', 'It is 9 × 10^5 J.']],
    ];
    for (const [q, text, latex, hints] of cases) {
      for (const h of hints) {
        const r = applyStudyPolicy(doc('hint', [hint(h), answer(text, [latex])], q), UNLOCKED);
        assert.ok(r.leaksBlocked > 0 && r.standardHintUsed, `${q} / ${h}`);
      }
    }
  });

  test('D-28: a value that also occurs in the question, or is 0 or 1, is protected in statement form', () => {
    const cases: [string, string, string][] = [
      ['Solve x + 3 = 6', 'x = 3', 'Then x is 3.'],
      ['Solve x + 3 = 6', 'x = 3', 'So 3 = x.'],
      ['Solve x + 5 = 6', 'x = 1', 'x equals 1'],
      ['Solve 5x = 0', 'x = 0', 'Here x becomes 0.'],
    ];
    for (const [q, a, h] of cases) {
      const r = applyStudyPolicy(doc('check-my-work', [{ heading: 'Check — idea', text: h, source: 'general-knowledge' }, answer(a)], q), UNLOCKED);
      assert.ok(r.leaksBlocked > 0, `${q} / ${h}`);
    }
    // Quoting the question itself is not a leak.
    const ok = applyStudyPolicy(doc('hint', [hint('Start from x + 3 = 6 and subtract 3 from both sides.'), answer('x = 3')], 'Solve x + 3 = 6'), UNLOCKED);
    assert.equal(ok.leaksBlocked, 0);
  });

  test('D-19: with no final answer known, an answer-bearing hint is still refused', () => {
    const r = applyStudyPolicy(doc('hint', [hint('Divide 8 by 2 to get 4.')], 'Solve 2x = 8'), UNLOCKED);
    assert.ok(r.standardHintUsed);
    assert.doesNotMatch(shown(r), /get 4/);
  });

  test('P1e: unit-scaled restatements are recognized; free-form worded relations are still not (no paraphrase claim)', () => {
    const r = applyStudyPolicy(doc('hint', [hint('About 900 kJ.'), answer('E = 9.0 × 10^5 J')], 'Find the kinetic energy of a 2000 kg car at 30 m/s.'), UNLOCKED);
    assert.equal(r.standardHintUsed, true, 'P1e: 900 kJ is 9.0 × 10^5 J');
    assert.ok(applyStudyPolicy(doc('hint', [hint('About 900 kJ.')], 'Find the kinetic energy of a 2000 kg car at 30 m/s.'), UNLOCKED).standardHintUsed);
    assert.equal(hintProblem('It is one less than five.', 'Solve 2x = 8'), null, 'worded relations: not detected (no paraphrase claim)');
  });
});

describe('Agent 5 #19 and #16c: precision and work-checking notes', () => {
  const answer4: AnswerSection = { heading: 'Answer', text: 'x = 4', source: 'engine' };
  test('#19: numbers that merely contain the protected digit are kept when the answer is known', () => {
    for (const text of ['Divide 14 by 7 first.', 'Compare with 40 and with 0.4.', 'A rectangle 24 by 45 has the same shape.']) {
      const r = applyStudyPolicy(doc('hint', [hint(text, 'Hint'), answer4], 'Solve 2x = 8'), UNLOCKED);
      assert.equal(r.leaksBlocked, 0, text);
      assert.ok(r.doc.sections.some((s) => s.text === text), text);
    }
  });

  test('#16c: a correction stated only inside a work-checking note is not shown', () => {
    const r = applyStudyPolicy(doc('check-my-work', [
      { heading: 'Check — Line 3', text: 'Line 3 is wrong: 8 divided by 2 is 4, not 3.', source: 'general-knowledge' },
      { heading: 'Hint', text: 'Redo the arithmetic in line 3.', source: 'general-knowledge' },
    ], 'Solve 2x = 8\n2x = 8\nx = 3'), UNLOCKED);
    assert.ok(r.doc.sections.every((s) => !/\b4\b/.test(s.text)));
    assert.ok(r.doc.sections.some((s) => /Redo the arithmetic/.test(s.text)), 'the safe hint stays');
  });
});

describe('P1e section F: deterministic equivalences in the leak guard (bounded; not paraphrase-proof)', () => {
  const shownOf = (r: ReturnType<typeof applyStudyPolicy>) => r.doc.sections.map((x) => `${x.heading}\n${x.text}`).join('\n');
  const guard = (hints: string[], ans: AnswerSection, question: string) => hints.map((h) => ({ h, r: applyStudyPolicy(doc('hint', [hint(h), ans], question), UNLOCKED) }));

  test('Agent 5 D-30: radicals in any notation, and their decimal value, are withheld', () => {
    for (const { h, r } of guard(['Then x = \\sqrt{2}.', 'You get √2.', 'x is sqrt(2)', 'Take the root: 1.414', 'It comes to about 1.41'], { heading: 'Answer', text: 'x = sqrt(2)', source: 'engine', latex: ['x = \\sqrt{2}'] }, 'Solve x^2 = 2 for positive x')) {
      assert.ok(r.leaksBlocked > 0, h);
      assert.doesNotMatch(shownOf(r), /sqrt|√|1\.41/, h);
    }
  });

  test('numbers as words in value position', () => {
    assert.equal(wordsToNumber('twenty-five'), 25);
    assert.equal(wordsToNumber('one hundred and twenty'), 120);
    assert.equal(wordsToNumber('two point five'), 2.5);
    assert.equal(wordsToNumber('minus three'), -3);
    assert.equal(wordsToNumber('three and a half'), 3.5);
    for (const { h, r } of guard(['So x is four.', 'You should get four.', 'x equals four'], { heading: 'Answer', text: 'x = 4', source: 'engine' }, 'Solve 2x = 8')) assert.ok(r.leaksBlocked > 0, h);
    for (const { h, r } of guard(['The speed works out to twenty-five metres per second.'], { heading: 'Answer', text: 'v = 25 m/s', source: 'engine' }, 'A car travels 100 m in 4 s. Find its speed.')) assert.ok(r.leaksBlocked > 0, h);
  });

  test('scientific notation, SI prefixes and percentages', () => {
    const f = answerFacts([{ heading: 'Answer', text: 'E = 9.0 × 10^5 J', source: 'engine' }], 'Find the energy.');
    for (const t of ['900000 J', '900 kJ', '0.9 MJ', '9e5 J']) assert.ok(findLeaks(t, f).length > 0, t);
    const p = answerFacts([{ heading: 'Answer', text: 'The efficiency is 25%.', source: 'engine' }], 'Find the efficiency of the motor.');
    for (const t of ['It is 0.25 as a fraction.', 'About 25 percent.']) assert.ok(findLeaks(t, p).length > 0, t);
    const q = answerFacts([{ heading: 'Answer', text: 'p = 0.25', source: 'engine' }], 'Find the probability.');
    assert.ok(findLeaks('a 25% chance', q).length > 0);
  });

  test('rounded values of a long result', () => {
    const f = answerFacts([{ heading: 'Answer', text: 'R = 35.3553 m', source: 'engine' }], 'A projectile is launched at 20 m/s at 30 degrees. Find its range.');
    for (const t of ['about 35.36 m', 'roughly 35.4']) assert.ok(findLeaks(t, f).length > 0, t);
    assert.deepEqual(findLeaks('Use g = 9.81 m/s^2.', f), [], 'an unrelated constant is kept');
  });

  test('multiple choice: naming the withheld option or eliminating every other one', () => {
    const q = 'Which is a vector?\nA) mass\nB) speed\nC) velocity\nD) energy';
    const ans: AnswerSection = { heading: 'Answer', text: 'C', source: 'general-knowledge' };
    for (const { h, r } of guard(['It is not A, B or D.', 'Option C is the one.', 'Look closely at (C).', 'You can rule out options A, B and D.'], ans, q)) assert.ok(r.leaksBlocked > 0, h);
    for (const { h, r } of guard(['A vector has a direction as well as a size.', 'You can rule out option A: mass has no direction.'], ans, q)) assert.equal(r.leaksBlocked, 0, h);
  });

  test('legitimate hints are kept', () => {
    const ans: AnswerSection = { heading: 'Answer', text: 'x = 4', source: 'engine' };
    for (const { h, r } of guard(['Divide both sides by two.', 'There are two steps: isolate x, then check.', 'Multiply by 1000 to convert kJ to J.'], ans, 'Solve 2x = 8')) assert.equal(r.leaksBlocked, 0, h);
    const root = answerFacts([{ heading: 'Answer', text: 'x = sqrt(2)', source: 'engine' }], 'Solve x^2 = 2');
    assert.deepEqual(findLeaks('Take the square root of both sides.', root), []);
    assert.deepEqual(findLeaks('Use sqrt(20) only if the question changes.', root), [], 'sqrt20 is not sqrt2');
  });

  test('check-my-work feedback and clarifications are compared too', () => {
    const r = applyStudyPolicy(doc('check-my-work', [{ heading: 'Check — line 2', text: 'Your line 2 should give x is four.', source: 'general-knowledge' }, { heading: 'Answer', text: 'x = 4', source: 'engine' }], 'Solve 2x = 8'), UNLOCKED);
    assert.ok(r.leaksBlocked > 0);
  });
});

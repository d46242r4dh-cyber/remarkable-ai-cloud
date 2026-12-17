// Security remediation (batch 5 part A): forged and contradictory solver signals, Agent 3's
// version 2 signal, uncertain evidence and answer protection for LaTeX forms (Agent 10 request).
// Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AnswerSection } from '../../../src/contracts/index.ts';
import { analyzeMasteryProfile, evidenceFromSolverSignal, protectSolution, screenStrict } from '../../../src/study/index.ts';

const ctx = { topicId: 'mx.linear-systems', at: '2026-12-10T10:00:00Z', hintsUsed: 0, activity: 'practice' as const, catalogue: [] };
const V2 = {
  signalVersion: 2, subject: 'mathematics', topic: 'Linear equations and systems', subtopic: 'linear-equation', difficulty: 'core', outcome: 'work-incorrect',
  misconceptions: [], reasoningErrors: [{ kind: 'arithmetic', step: 2, confidence: 'certain', verified: true }],
  prerequisites: ['algebraic manipulation'], verifiedResult: true, practiceTopics: ['solving linear equations'], hintsAvailable: 3, confidence: 'high',
  limitations: [], evidenceCategory: 'exact', errorClasses: { reasoning: 0, calculation: 1, terminology: 0, misconception: 0 },
  difficultyBasis: 'rule-based', learnerAbility: 'not-measured', hintLadder: [{ level: 1, text: 'Undo the addition first.' }],
};

describe('Agent 3 signal version 2', () => {
  test('a genuine v2 signal is accepted with its provenance', () => {
    const r = evidenceFromSolverSignal(V2, ctx);
    assert.deepEqual(r.evidence?.errors, ['calculation']);
    assert.equal(r.provenance.signalVersion, 2);
    assert.equal(r.provenance.evidenceCategory, 'exact');
  });

  test('forged fields are refused: measured ability, other difficulty bases, bad categories and shapes', () => {
    for (const bad of [
      { learnerAbility: 'high' }, { learnerAbility: undefined }, { difficultyBasis: 'learner-model' }, { evidenceCategory: 'proven' }, { evidenceCategory: 'toString' },
      { verifiedResult: 'yes' }, { confidence: 'certain' }, { errorClasses: { reasoning: -1, calculation: 0, terminology: 0, misconception: 0 } },
      { errorClasses: null }, { hintLadder: 'x' }, { hintsAvailable: 1.5 }, { prerequisites: [1] }, { limitations: new Array(31).fill('x') }, { signalVersion: 3 },
    ]) assert.throws(() => evidenceFromSolverSignal({ ...V2, ...bad }, ctx), JSON.stringify(bad));
  });

  test('contradictory or weak signals are never evidence; they go to review', () => {
    const cases: [Record<string, unknown>, RegExp][] = [
      // A correct outcome is 'work-correct': Agent 3's 'solved' (no student work) is never evidence (integration batch).
      [{ outcome: 'work-correct' }, /correct result together with confirmed errors/],
      [{ outcome: 'work-correct', reasoningErrors: [], verifiedResult: false }, /not independently confirmed/],
      [{ outcome: 'work-correct', reasoningErrors: [], evidenceCategory: 'approximate' }, /not independently confirmed/],
      [{ outcome: 'work-correct', reasoningErrors: [], evidenceCategory: 'numerical-evidence' }, /not independently confirmed/],
      [{ confidence: 'low' }, /low confidence/],
    ];
    for (const [patch, why] of cases) {
      const r = evidenceFromSolverSignal({ ...V2, ...patch }, ctx);
      assert.equal(r.evidence, null, JSON.stringify(patch));
      assert.match(r.review.join(' '), why);
    }
    assert.equal(evidenceFromSolverSignal({ ...V2, evidenceCategory: 'curated' }, ctx).evidence, null);
  });

  test('version 1 successes are kept as unconfirmed, so they never count', () => {
    const v1 = { signalVersion: 1, subject: 'mathematics', topic: 'algebra', difficulty: 'core', outcome: 'work-correct', misconceptions: [], reasoningErrors: [] };
    const r = evidenceFromSolverSignal(v1, ctx);
    assert.equal(r.evidence?.certainty, 'uncertain');
    const p = analyzeMasteryProfile([r.evidence!, r.evidence!, r.evidence!], { today: '2026-12-14' });
    assert.deepEqual(p, [], 'three unconfirmed successes make no topic profile');
  });
});

describe('uncertain evidence never counts as a mistake', () => {
  test('uncertain incorrect attempts are excluded and reported', () => {
    const base = { topicId: 'bx.genetics', hintsUsed: 0, difficulty: 2, activity: 'practice' as const };
    const items = [1, 2, 3].map((d) => ({ ...base, at: `2026-12-0${d}T10:00:00Z`, outcome: 'correct' as const }));
    const uncertain = [4, 5, 6].map((d) => ({ ...base, at: `2026-12-0${d}T10:00:00Z`, outcome: 'incorrect' as const, errors: ['terminology' as const], source: 'handwriting' as const, certainty: 'uncertain' as const }));
    const [p] = analyzeMasteryProfile([...items, ...uncertain], { today: '2026-12-14' });
    assert.equal(p!.attempts, 3);
    assert.equal(p!.unconfirmed, 3);
    assert.deepEqual(p!.errorCounts, {});
    assert.throws(() => analyzeMasteryProfile([{ ...items[0]!, certainty: 'maybe' } as never], { today: '2026-12-14' }));
    assert.throws(() => analyzeMasteryProfile([{ ...items[0]!, source: 'model' } as never], { today: '2026-12-14' }));
  });
});

describe('answer protection: LaTeX forms (Agent 10 V12 request)', () => {
  const FINAL: AnswerSection = { heading: 'Final answer', text: 'x = 4', source: 'engine' };
  const p = protectSolution([{ heading: 'Step 1', text: '2x = 8', source: 'engine' }, FINAL], 'Solve 2x + 3 = 11');
  test('fractions, boxes, text and spacing commands do not hide the answer', () => {
    for (const t of ['$x = \\frac{8}{2}$', '\\(x=\\boxed{4}\\)', 'x = \\dfrac{16}{4}', '$\\sqrt{16}$ is it', 'x=\\text{four}', 'x = 2^{2}', 'x \\approx 4.0', '\\mathrm{x}=4', 'x = \\left(4\\right)', 'the answer: \\textbf{4}']) {
      for (const o of ['template', 'solver', 'provider'] as const) assert.notEqual(screenStrict(t, p, o), null, `${o}: ${t}`);
    }
  });
});

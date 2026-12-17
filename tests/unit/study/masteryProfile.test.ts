// Multi-dimensional mastery evidence (batch 4 part B). Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { EvidenceItem } from '../../../src/study/index.ts';
import { analyzeMasteryProfile, evidenceFromEvents, MASTERY_PROFILE_RULES } from '../../../src/study/index.ts';

const TODAY = '2026-12-14';
const day = (n: number, h = 10) => `2026-12-${String(n).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00Z`;
const ev = (o: Partial<EvidenceItem> & { at: string }): EvidenceItem => ({ topicId: 'alg.linear', outcome: 'correct', hintsUsed: 0, difficulty: 2, activity: 'practice', ...o });
const one = (items: EvidenceItem[], today = TODAY) => {
  const r = analyzeMasteryProfile(items, { today });
  assert.equal(r.length, 1);
  return r[0]!;
};
const dim = (p: ReturnType<typeof one>, d: string) => p.dimensions.find((x) => x.dimension === d)!;

describe('dimensions are separated', () => {
  test('calculation slips do not count against conceptual or procedural understanding', () => {
    const p = one([
      ev({ at: day(1) }), ev({ at: day(2) }), ev({ at: day(3) }),
      ev({ at: day(4), outcome: 'incorrect', errors: ['calculation'] }), ev({ at: day(5), outcome: 'incorrect', errors: ['calculation'] }),
      ev({ at: day(6), outcome: 'incorrect', errors: ['calculation'] }), ev({ at: day(7), outcome: 'incorrect', errors: ['calculation'] }),
    ]);
    assert.equal(dim(p, 'conceptual').status, 'secure');
    assert.equal(dim(p, 'procedural').status, 'secure');
    assert.deepEqual([dim(p, 'calculation').successes, dim(p, 'calculation').observations, dim(p, 'calculation').status], [3, 7, 'needs-work']);
    assert.equal(p.recommendations[0]!.action, 'practise-accuracy');
    assert.ok(p.recommendations[0]!.evidence.some((e) => /3 of 7/.test(e)), 'evidence carries a denominator');
    assert.ok(p.recommendations[0]!.reasoning.length > 20);
  });

  test('conceptual and procedural errors are told apart', () => {
    const conceptual = one([ev({ at: day(1), outcome: 'incorrect', errors: ['conceptual'] }), ev({ at: day(2), outcome: 'incorrect', errors: ['formula-selection'] }), ev({ at: day(3), outcome: 'incorrect', errors: ['conceptual'] })]);
    assert.equal(dim(conceptual, 'conceptual').status, 'needs-work');
    assert.equal(dim(conceptual, 'procedural').observations, 0, 'no evidence either way for the method');
    assert.equal(conceptual.recommendations[0]!.action, 'rebuild-concept');
    const procedural = one([ev({ at: day(1), outcome: 'incorrect', errors: ['missing-step'] }), ev({ at: day(2), outcome: 'incorrect', errors: ['procedural'] }), ev({ at: day(3), outcome: 'incorrect', errors: ['sequencing'] })]);
    assert.equal(procedural.recommendations[0]!.action, 'practise-method');
  });

  test('unit errors are distinguished from arithmetic errors', () => {
    const p = one([ev({ at: day(1), outcome: 'incorrect', errors: ['unit'] }), ev({ at: day(2), outcome: 'incorrect', errors: ['unit'] }), ev({ at: day(3), outcome: 'incorrect', errors: ['calculation'] })]);
    assert.equal(p.recommendations[0]!.action, 'check-units');
    assert.ok(p.recommendations[0]!.evidence.some((e) => /2 unit errors and 1 arithmetic errors in 3 attempts/.test(e)));
  });

  test('unclassified mistakes count in no dimension', () => {
    const p = one([ev({ at: day(1), outcome: 'incorrect' }), ev({ at: day(2), outcome: 'incorrect', errors: ['unknown'] })]);
    assert.equal(p.unclassifiedErrors, 2);
    for (const d of p.dimensions) assert.equal(d.observations, 0);
    assert.equal(p.recommendations[0]!.action, 'gather-evidence');
  });
});

describe('insufficient evidence and speed', () => {
  test('one correct answer is not mastery; one wrong answer is not inability', () => {
    for (const outcome of ['correct', 'incorrect'] as const) {
      const p = one([ev({ at: day(13), outcome, ...(outcome === 'incorrect' ? { errors: ['conceptual' as const] } : {}) })]);
      for (const d of p.dimensions) assert.equal(d.status, 'insufficient-evidence', `${outcome} ${d.dimension}`);
      assert.equal(p.recommendations[0]!.action, 'gather-evidence');
    }
  });

  test('speed is never used: duration fields are ignored and do not change the output', () => {
    const base = [ev({ at: day(1) }), ev({ at: day(2), outcome: 'incorrect', errors: ['calculation'] }), ev({ at: day(3) })];
    const fast = base.map((e) => ({ ...e, durationMs: 1_000, secondsTaken: 1 }) as EvidenceItem);
    const slow = base.map((e) => ({ ...e, durationMs: 900_000, secondsTaken: 900 }) as EvidenceItem);
    assert.deepEqual(one(fast), one(base));
    assert.deepEqual(one(slow), one(base));
  });
});

describe('retention, transfer, misconceptions, calibration, periods, subtopics', () => {
  test('retention: success after a gap is evidence; a long gap prompts review', () => {
    const p = one([ev({ at: day(1) }), ev({ at: day(9), outcome: 'incorrect', errors: ['recall'] })], '2026-12-30');
    assert.deepEqual([dim(p, 'retention').successes, dim(p, 'retention').observations], [0, 1]);
    assert.ok(p.recommendations.some((r) => r.action === 'review-after-gap' && r.evidence.some((e) => /21 days/.test(e))));
  });

  test('transfer needs hint-free success on harder, exam or mixed items; hints never count', () => {
    const p = one([
      ev({ at: day(1), difficulty: 2 }), ev({ at: day(2), difficulty: 2 }), ev({ at: day(3), difficulty: 2 }),
      ev({ at: day(4), difficulty: 3, hintsUsed: 2 }), ev({ at: day(5), activity: 'exam' }), ev({ at: day(6), activity: 'mixed-practice' }),
    ]);
    assert.deepEqual([dim(p, 'transfer').successes, dim(p, 'transfer').observations], [2, 3]);
  });

  test('misconceptions: repeated and active, then improving, then corrected', () => {
    const mis = [ev({ at: day(1), outcome: 'incorrect', errors: ['conceptual'], misconception: 'sign-flip-inequality' }), ev({ at: day(2), outcome: 'incorrect', errors: ['conceptual'], misconception: 'sign-flip-inequality' })];
    const active = one(mis);
    assert.equal(active.misconceptions[0]!.state, 'repeated-active');
    assert.equal(active.recommendations[0]!.action, 'correct-misconception');
    assert.equal(active.recommendations[0]!.target, 'sign-flip-inequality');
    assert.equal(one([...mis, ev({ at: day(3) })]).misconceptions[0]!.state, 'improving');
    const corrected = one([...mis, ev({ at: day(3) }), ev({ at: day(4) })]);
    assert.equal(corrected.misconceptions[0]!.state, 'corrected');
    assert.ok(!corrected.recommendations.some((r) => r.action === 'correct-misconception'));
    assert.equal(one([mis[0]!]).misconceptions[0]!.state, 'single-occurrence');
    assert.equal(one([mis[0]!, ev({ at: day(3), hintsUsed: 1 }), ev({ at: day(4), hintsUsed: 1 })]).misconceptions[0]!.correctSince, 0, 'hint-assisted work does not correct');
  });

  test('confidence calibration needs enough rated answers and is only a flag', () => {
    const over = Array.from({ length: 4 }, (_, i) => ev({ at: day(i + 1), outcome: 'incorrect', errors: ['calculation'], confidence: 0.9 }));
    assert.equal(one(over.slice(0, 3)).calibration.state, 'insufficient-evidence');
    const p = one(over);
    assert.deepEqual([p.calibration.state, p.calibration.rated, p.calibration.bias], ['over-confident', 4, 0.9]);
    const under = one(Array.from({ length: 4 }, (_, i) => ev({ at: day(i + 1), confidence: 0.2 })));
    assert.equal(under.calibration.state, 'under-confident');
    assert.equal(one(Array.from({ length: 4 }, (_, i) => ev({ at: day(i + 1), confidence: 0.9 }))).calibration.state, 'well-calibrated');
  });

  test('recent and historical results are separate and only trend with enough of each', () => {
    const old = [1, 2, 3].map((d) => ev({ at: `2026-11-0${d}T10:00:00Z`, outcome: 'incorrect', errors: ['calculation'] }));
    const recent = [10, 11, 12].map((d) => ev({ at: day(d) }));
    const p = one([...old, ...recent]);
    assert.deepEqual(p.period, { recent: { attempts: 3, accuracy: 1 }, historical: { attempts: 3, accuracy: 0 }, trend: 'improving' });
    assert.equal(one([...old, recent[0]!]).period.trend, 'insufficient-evidence');
    assert.equal(one([...recent.map((e) => ({ ...e, at: e.at.replace('2026-12-1', '2026-11-1') })), ...[10, 11, 12].map((d) => ev({ at: day(d), outcome: 'incorrect', errors: ['procedural'] }))]).period.trend, 'declining');
  });

  test('subtopic estimates are separate and carry uncertainty', () => {
    const p = one([
      ...[1, 2, 3].map((d) => ev({ at: day(d), subtopic: 'two-step' })),
      ...[4, 5, 6].map((d) => ev({ at: day(d), subtopic: 'brackets', outcome: 'incorrect', errors: ['procedural'] })),
      ev({ at: day(7), subtopic: 'fractions' }),
    ]);
    const by = Object.fromEntries(p.subtopics.map((s) => [s.subtopic, s]));
    assert.equal(by['two-step']!.estimate, 0.8);
    assert.equal(by.brackets!.estimate, 0.2);
    assert.equal(by.fractions!.status, 'insufficient-evidence');
    assert.ok(by.fractions!.uncertainty > by['two-step']!.uncertainty);
    assert.ok(p.recommendations.some((r) => r.target === 'subtopic:brackets'));
  });
});

describe('recommendations, determinism and validation', () => {
  test('at most three recommendations, each with evidence and reasoning; output is deterministic', () => {
    const items = [
      ev({ at: day(1), outcome: 'incorrect', errors: ['conceptual'], misconception: 'm1', confidence: 1 }),
      ev({ at: day(2), outcome: 'incorrect', errors: ['conceptual', 'procedural'], misconception: 'm1', confidence: 1 }),
      ev({ at: day(3), outcome: 'incorrect', errors: ['conceptual', 'procedural', 'calculation'], misconception: 'm2', confidence: 1 }),
      ev({ at: day(4), outcome: 'incorrect', errors: ['procedural', 'calculation'], misconception: 'm2', confidence: 1 }),
      ev({ at: day(5), outcome: 'incorrect', errors: ['calculation'], confidence: 1 }),
    ];
    const a = one(items);
    assert.ok(a.recommendations.length <= MASTERY_PROFILE_RULES.maxRecommendations);
    for (const r of a.recommendations) { assert.ok(r.evidence.length > 0); assert.ok(r.reasoning.length > 0); }
    assert.deepEqual(one([...items].reverse()), a, 'input order does not matter');
  });

  test('future-dated evidence is ignored; invalid input fails closed', () => {
    assert.equal(analyzeMasteryProfile([ev({ at: '2027-01-01T00:00:00Z' })], { today: TODAY }).length, 0);
    for (const bad of [{ topicId: '../x' }, { outcome: 'great' }, { hintsUsed: -1 }, { difficulty: 9 }, { errors: ['made-up'] }, { confidence: 2 }, { misconception: 'free text with spaces' }, { activity: 'game' }]) {
      assert.throws(() => analyzeMasteryProfile([ev({ at: day(1), ...bad } as never)], { today: TODAY }), /STUDY|invalid/i, JSON.stringify(bad));
    }
    assert.throws(() => analyzeMasteryProfile(Array.from({ length: MASTERY_PROFILE_RULES.maxEvidence + 1 }, () => ev({ at: day(1) })), { today: TODAY }));
  });

  test('stored learning events adapt into evidence', () => {
    const items = evidenceFromEvents([
      { topicId: 'alg.linear', subject: 'mathematics', activity: 'practice', outcome: 'incorrect', mistake: 'calculation', hintsUsed: 0, difficulty: 2, at: day(1) },
      { topicId: 'alg.linear', subject: 'mathematics', activity: 'practice', outcome: 'skipped', hintsUsed: 0, difficulty: 2, at: day(2) },
      { topicId: 'alg.linear', subject: 'mathematics', activity: 'practice', outcome: 'correct', mistake: 'calculation', hintsUsed: 0, difficulty: 2, at: day(3) },
    ]);
    assert.equal(items.length, 2);
    assert.deepEqual(items[0]!.errors, ['calculation']);
    assert.equal(items[1]!.errors, undefined);
  });
});

// Personalised academic profile (batch 5 part C). Synthetic evidence only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { EvidenceItem } from '../../../src/study/index.ts';
import { createCurriculum, evidenceFromSolverSignal, findProfileNode, learningProfile, shareableProfile, SYNTHETIC_COURSES } from '../../../src/study/index.ts';

const cur = createCurriculum(SYNTHETIC_COURSES);
const TODAY = '2026-12-14';
const at = (d: number) => `2026-12-${String(d).padStart(2, '0')}T10:00:00Z`;
const ev = (topicId: string, d: number, o: Partial<EvidenceItem> = {}): EvidenceItem => ({ topicId, at: at(d), outcome: 'correct', hintsUsed: 0, difficulty: 2, activity: 'practice', source: 'practice', ...o });

describe('hierarchy and statuses', () => {
  test('subject → course → unit → topic → subtopic, with coverage counts', () => {
    const p = learningProfile([
      ev('math.linear-equations', 1, { subtopic: 'two-step' }), ev('math.linear-equations', 2, { subtopic: 'two-step' }), ev('math.linear-equations', 3, { subtopic: 'brackets' }),
      ev('physics.circuits', 4, { outcome: 'incorrect', errors: ['unit'] }), ev('physics.circuits', 5, { outcome: 'incorrect', errors: ['unit'] }), ev('physics.circuits', 6, { outcome: 'incorrect', errors: ['calculation'] }),
    ], cur, { today: TODAY });
    assert.equal(p.version, 1);
    assert.deepEqual(p.subjects.map((s) => s.id), ['biology', 'general', 'mathematics', 'physics']);
    const lin = findProfileNode(p, 'topic', 'math.linear-equations')!;
    assert.equal(lin.status, 'secure');
    assert.deepEqual(lin.children.map((c) => [c.title, c.attempts, c.status]), [['brackets', 1, 'insufficient-evidence'], ['two-step', 2, 'insufficient-evidence']]);
    const unit = findProfileNode(p, 'unit', 'syn-math-algebra')!;
    assert.deepEqual([unit.topicsAssessed, unit.topicsTotal, unit.status], [1, 3, 'secure']);
    const phys = findProfileNode(p, 'subject', 'physics')!;
    assert.equal(phys.status, 'needs-work');
    assert.equal(phys.dimensions.find((d) => d.dimension === 'calculation')!.observations > 0, true);
    assert.equal(findProfileNode(p, 'subject', 'biology')!.status, 'no-evidence');
  });

  test('insufficient evidence is never shown as poor understanding', () => {
    const p = learningProfile([ev('math.quadratics', 1, { outcome: 'incorrect', errors: ['conceptual'] }), ev('math.quadratics', 2, { outcome: 'incorrect', errors: ['conceptual'] })], cur, { today: TODAY });
    const q = findProfileNode(p, 'topic', 'math.quadratics')!;
    assert.equal(q.status, 'insufficient-evidence');
    assert.equal(findProfileNode(p, 'unit', 'syn-math-algebra')!.status, 'insufficient-evidence');
    assert.notEqual(findProfileNode(p, 'subject', 'mathematics')!.status, 'needs-work');
  });

  test('speed is never used: timing fields are dropped and change nothing', () => {
    const base = [ev('math.arithmetic', 1), ev('math.arithmetic', 2), ev('math.arithmetic', 3, { outcome: 'incorrect', errors: ['calculation'] })];
    const slow = base.map((e) => ({ ...e, durationMs: 900_000, secondsTaken: 600 })) as unknown as EvidenceItem[];
    assert.deepEqual(learningProfile(slow, cur, { today: TODAY }), learningProfile(base, cur, { today: TODAY }));
  });
});

describe('uncertain recognition and provenance', () => {
  test('uncertain handwriting is not counted as a mistake; it is reported for review', () => {
    const p = learningProfile([
      ev('bio12.enzymes', 1), ev('bio12.enzymes', 2),
      ev('bio12.enzymes', 3, { outcome: 'incorrect', errors: ['terminology'], source: 'handwriting', certainty: 'uncertain' }),
      ev('bio12.enzymes', 4, { outcome: 'incorrect', errors: ['terminology'], source: 'handwriting', certainty: 'uncertain' }),
    ], cur, { today: TODAY });
    const t = findProfileNode(p, 'topic', 'bio12.enzymes')!;
    assert.deepEqual([t.attempts, t.unconfirmed, t.status], [2, 2, 'insufficient-evidence']);
    assert.ok(p.notices.some((n) => /could not be confirmed/.test(n)));
    const r = p.recommendations.find((x) => x.topicId === 'bio12.enzymes')!;
    assert.equal(r.action, 'gather-evidence');
    assert.deepEqual(r.provenance, { sources: { practice: 2 }, confirmedAttempts: 2, unconfirmed: 2 });
  });

  test('recommendations keep evidence with denominators, reasoning and sources; at most three, one per topic', () => {
    const items: EvidenceItem[] = [];
    for (const t of ['math.quadratics', 'physics.circuits', 'bio12.dna-structure', 'math.functions']) for (let d = 1; d <= 4; d++) items.push(ev(t, d, { outcome: 'incorrect', errors: ['conceptual'], misconception: `${t}:m1`, source: d % 2 === 0 ? 'exam' : 'practice' }));
    const p = learningProfile(items, cur, { today: TODAY });
    assert.ok(p.recommendations.length <= 3);
    assert.equal(new Set(p.recommendations.map((r) => r.topicId)).size, p.recommendations.length);
    for (const r of p.recommendations) {
      assert.ok(r.evidence.length > 0 && r.evidence.every((e) => /\d+ (of|out of) \d+|\d+ attempt/.test(e) || /\d/.test(e)), JSON.stringify(r.evidence));
      assert.ok(r.reasoning.length > 10);
      assert.deepEqual(r.provenance.sources, { exam: 2, practice: 2 });
    }
    assert.deepEqual(findProfileNode(p, 'topic', 'math.quadratics')!.recurringMisconceptions, ['math.quadratics:m1']);
  });

  test('solver evidence carries its provenance; unverified successes are not counted', () => {
    const v2 = { signalVersion: 2, subject: 'mathematics', topic: 'Quadratics', subtopic: 'factorising', difficulty: 'core', outcome: 'work-correct', misconceptions: [], reasoningErrors: [],
      prerequisites: [], verifiedResult: true, practiceTopics: [], hintsAvailable: 2, confidence: 'high', limitations: ['Real roots only.'], evidenceCategory: 'exact',
      errorClasses: { reasoning: 0, calculation: 0, terminology: 0, misconception: 0 }, difficultyBasis: 'rule-based', learnerAbility: 'not-measured', hintLadder: [] };
    const ctx = { topicId: 'math.quadratics', at: at(5), hintsUsed: 0, activity: 'practice' as const, catalogue: [] };
    const ok = evidenceFromSolverSignal(v2, ctx);
    assert.deepEqual(ok.provenance, { source: 'agent-3-solver', signalVersion: 2, limitations: ['Real roots only.'], evidenceCategory: 'exact', verifiedResult: true, solverConfidence: 'high' });
    assert.equal(ok.evidence?.source, 'solver-signal');
    assert.equal(evidenceFromSolverSignal({ ...v2, verifiedResult: false }, ctx).evidence, null);
    const p = learningProfile([ok.evidence!], cur, { today: TODAY });
    assert.deepEqual(findProfileNode(p, 'topic', 'math.quadratics')!.children.map((c) => c.title), ['factorising']);
  });
});

describe('scope and sharing', () => {
  test('course filter, outside-curriculum evidence and the shareable view', () => {
    const p = learningProfile([ev('math.arithmetic', 1), ev('unknown.topic', 1), ev('bio11.evolution', 2)], cur, { today: TODAY, courseIds: ['syn-math-secondary'] });
    assert.deepEqual(p.subjects.map((s) => s.id), ['mathematics']);
    assert.equal(p.outsideCurriculum, 1);
    assert.ok(!JSON.stringify(p).includes('bio11.evolution'), 'other courses never appear');
    const share = shareableProfile(p);
    assert.ok(share.topics.every((t) => Object.keys(t).sort().join() === 'status,topicId'));
    assert.ok(!JSON.stringify(share).includes('Arithmetic'), 'no titles or text are shared');
    assert.throws(() => learningProfile([], cur, { today: TODAY, courseIds: ['nope'] }), /courseIds/);
    assert.throws(() => learningProfile([{ ...ev('math.arithmetic', 1), outcome: 'great' } as never], cur, { today: TODAY }));
  });
});

// Batch 5 parts D, E and F: mathematics mistake kinds and practice, physics setups (assumption vs
// formula, friction, drag, missing parameters, contradictory units), graphs, experimental reasoning
// and biology skills. Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  assessGraphReading, assessPhysicsSetup, biologySkillSummary, classifyMathsWork, createCurriculum, dimensionalCheck, EXTENDED_SYNTHETIC_COURSES,
  markBiologySkill, mathsPracticeProposals, reviewExperimentPlan, sequencingQuestion, SYNTHETIC_BIOLOGY_PROCESSES, SYNTHETIC_COURSES,
} from '../../../src/study/index.ts';
import type { MathsAttemptRecord, PhysicsSetup } from '../../../src/study/index.ts';

const sig = (outcome: string, errors: { kind: string; step?: number; confidence?: string; verified?: boolean }[] = []) => ({
  signalVersion: 1, subject: 'mathematics', topic: 'x', difficulty: 'core', outcome, misconceptions: [],
  reasoningErrors: errors.map((e) => ({ step: 1, confidence: 'certain', verified: true, ...e })),
});

describe('synthetic curriculum coverage (D, E, F)', () => {
  test('the extended synthetic courses cover the batch 5 topics and stay synthetic', () => {
    const cur = createCurriculum([...SYNTHETIC_COURSES, ...EXTENDED_SYNTHETIC_COURSES]);
    for (const id of ['mx.vectors', 'mx.scientific-notation', 'mx.proofs', 'mx.derivations', 'mx.word-problems', 'px.free-body', 'px.circuits', 'px.dimensional-analysis', 'px.experimental', 'bx.mitosis', 'bx.meiosis', 'bx.experimental']) {
      assert.ok(cur.topic(id) !== undefined, id);
    }
    for (const p of SYNTHETIC_BIOLOGY_PROCESSES) assert.ok(cur.topic(p.topicId) !== undefined, p.topicId);
  });
});

describe('mathematics mistake kinds (D)', () => {
  test('arithmetic, procedural, conceptual and notation mistakes are distinguished', () => {
    assert.equal(classifyMathsWork(sig('work-incorrect', [{ kind: 'arithmetic' }])).primary, 'arithmetic');
    assert.equal(classifyMathsWork(sig('work-incorrect', [{ kind: 'one-sided-operation' }])).primary, 'procedural');
    assert.equal(classifyMathsWork(sig('work-incorrect', [{ kind: 'invalid-operation' }])).primary, 'conceptual');
    assert.equal(classifyMathsWork(sig('work-incorrect', [{ kind: 'significant-figures' }])).primary, 'notation');
    assert.equal(classifyMathsWork(sig('work-incorrect'), ['power-of-sum']).primary, 'conceptual');
    assert.equal(classifyMathsWork(sig('work-incorrect'), ['distribution']).primary, 'procedural');
  });

  test('suspected mistakes are not counted; unclear causes and contradictions go to review', () => {
    const s = classifyMathsWork(sig('work-incorrect', [{ kind: 'arithmetic', confidence: 'likely', verified: false }]));
    assert.equal(s.counts.arithmetic, 0);
    assert.equal(s.primary, null);
    assert.equal(s.review, true);
    assert.equal(classifyMathsWork(sig('work-incorrect', [{ kind: 'final-answer' }])).review, true);
    assert.equal(classifyMathsWork(sig('solved', [{ kind: 'sign' }])).review, true);
    assert.equal(classifyMathsWork(sig('solved')).review, false);
  });

  test('forged signals and unknown patterns are refused', () => {
    assert.throws(() => classifyMathsWork({ ...sig('solved'), signalVersion: 9 }));
    assert.throws(() => classifyMathsWork(sig('solved'), ['toString' as never]));
    assert.throws(() => classifyMathsWork(sig('work-incorrect', [{ kind: 'constructor' }])));
  });

  test('practice proposals come only from confirmed mistakes, with topic formats for proofs and word problems', () => {
    const rec = (topicId: string, kind: string, verified = true): MathsAttemptRecord => ({ topicId, classification: classifyMathsWork(sig('work-incorrect', [{ kind, verified, confidence: verified ? 'certain' : 'likely' }])) });
    const out = mathsPracticeProposals([
      rec('mx.proofs', 'invalid-operation'), rec('mx.proofs', 'misconception'),
      rec('mx.word-problems', 'missing-variable'),
      rec('mx.vectors', 'arithmetic', false), rec('mx.vectors', 'arithmetic', false),
    ]);
    assert.equal(out[0]!.topicId, 'mx.proofs');
    assert.equal(out[0]!.strength, 'demonstrated');
    assert.ok(out[0]!.formats.includes('find-a-counterexample'));
    const wp = out.find((p) => p.topicId === 'mx.word-problems')!;
    assert.equal(wp.strength, 'emerging');
    assert.ok(wp.formats.includes('define-variables-and-interpret'));
    assert.equal(out.some((p) => p.topicId === 'mx.vectors'), false, 'suspected mistakes never become a demonstrated weakness');
    for (const p of out) assert.equal(p.correctnessFrom, 'agent-3-solver');
  });
});

describe('physics setups (E)', () => {
  const base: PhysicsSetup = {
    required: { m: 'kg', u: 'm/s', t: 's' }, given: { m: { unit: 'kg' }, u: { unit: 'km/h' }, t: { unit: 's' } },
    friction: 'stated-present', drag: 'stated-absent', learnerAssumptions: ['friction-included', 'no-drag'], statedAssumptions: ['no-drag'],
    expectedFormula: 'f.newton2', usedFormula: 'f.newton2',
  };

  test('a consistent setup is never reported as a verified model', () => {
    const a = assessPhysicsSetup(base);
    assert.equal(a.status, 'consistent');
    assert.equal(a.modelVerified, false);
    assert.ok(a.notes.some((n) => /needs converting/.test(n)));
    assert.ok(a.notes.some((n) => /do not prove/.test(n)));
  });

  test('an incorrect assumption is separated from an incorrect formula', () => {
    const wrongAssumption = assessPhysicsSetup({ ...base, learnerAssumptions: ['no-friction', 'no-drag'], usedFormula: 'f.frictionless' });
    assert.deepEqual(wrongAssumption.findings.map((f) => f.kind), ['incorrect-assumption']);
    assert.deepEqual(wrongAssumption.errors, ['conceptual']);
    assert.ok(wrongAssumption.notes.some((n) => /fix the assumption first/.test(n)));
    const wrongFormula = assessPhysicsSetup({ ...base, usedFormula: 'f.momentum' });
    assert.deepEqual(wrongFormula.findings.map((f) => f.kind), ['incorrect-formula']);
    assert.deepEqual(wrongFormula.errors, ['formula-selection']);
  });

  test('friction and drag: stated, ignored, unspecified, and drag breaking constant acceleration', () => {
    const ignoredGiven = assessPhysicsSetup({ ...base, friction: 'stated-absent', learnerAssumptions: ['friction-included', 'no-drag'] });
    assert.equal(ignoredGiven.findings[0]!.kind, 'incorrect-assumption');
    const unspecified = assessPhysicsSetup({ ...base, friction: 'unspecified', learnerAssumptions: ['no-friction', 'no-drag'] });
    assert.equal(unspecified.status, 'needs-review');
    assert.equal(unspecified.findings[0]!.kind, 'unstated-assumption');
    assert.deepEqual(unspecified.errors, [], 'a reasonable unstated assumption is not a mistake');
    const drag = assessPhysicsSetup({ ...base, drag: 'stated-present', statedAssumptions: [], learnerAssumptions: ['friction-included', 'drag-included', 'constant-acceleration'] });
    assert.ok(drag.findings.some((f) => f.kind === 'incorrect-assumption' && f.subject === 'constant-acceleration'));
  });

  test('missing parameters and contradictory or unknown units block the assessment', () => {
    const missing = assessPhysicsSetup({ ...base, given: { m: { unit: 'kg' }, t: { unit: 's' } } });
    assert.equal(missing.status, 'cannot-assess');
    assert.equal(missing.findings[0]!.kind, 'missing-parameter');
    const contradictory = assessPhysicsSetup({ ...base, given: { ...base.given, t: { unit: 'm' } } });
    assert.equal(contradictory.status, 'cannot-assess');
    assert.deepEqual(contradictory.errors, ['unit']);
    assert.equal(assessPhysicsSetup({ ...base, given: { ...base.given, t: { unit: 'parsecs' } } }).findings[0]!.kind, 'unrecognised-unit');
  });

  test('malformed setups are refused', () => {
    assert.throws(() => assessPhysicsSetup({ ...base, friction: 'maybe' as never }));
    assert.throws(() => assessPhysicsSetup({ ...base, learnerAssumptions: ['frictionless-universe' as never] }));
    assert.throws(() => assessPhysicsSetup({ ...base, required: { 'Bad Key': 'kg' } }));
  });

  test('dimensional checks are necessary but never sufficient', () => {
    const ok = dimensionalCheck(['J', 'kg m^2 s^-2', 'N m']);
    assert.equal(ok.consistent, true);
    assert.match(ok.note, /not sufficient/);
    assert.equal(dimensionalCheck(['J', 'W']).consistent, false);
    assert.equal(dimensionalCheck(['J', 'zz']).consistent, null);
  });

  test('graph features: gradient and area meanings, and the value-for-gradient misconception', () => {
    assert.equal(assessGraphReading({ xUnit: 's', yUnit: 'm', feature: 'gradient', claimedQuantity: 'velocity' }).status, 'consistent');
    assert.equal(assessGraphReading({ xUnit: 's', yUnit: 'm/s', feature: 'area', claimedQuantity: 'displacement' }).status, 'consistent');
    const wrong = assessGraphReading({ xUnit: 's', yUnit: 'm/s', feature: 'gradient', claimedQuantity: 'velocity' });
    assert.equal(wrong.status, 'inconsistent');
    assert.equal(wrong.misconception, 'value-for-gradient');
    assert.equal(wrong.featureQuantity, 'acceleration');
    assert.equal(assessGraphReading({ xUnit: 'furlong', yUnit: 'm', feature: 'gradient', claimedQuantity: 'velocity' }).status, 'review');
  });
});

describe('experimental reasoning (E, F)', () => {
  test('a structural checklist that is never final, with a control group for biology', () => {
    const plan = { independent: 'light intensity', dependent: 'rate of bubbles', controls: ['temperature'], repeats: 3, values: 5, uncertaintyStated: true };
    const phys = reviewExperimentPlan(plan, 'physics');
    assert.deepEqual(phys.missing, []);
    assert.equal(phys.final, false);
    assert.deepEqual(reviewExperimentPlan(plan, 'biology').missing, ['control-group']);
    const weak = reviewExperimentPlan({ independent: 'Mass', dependent: 'mass', controls: [], repeats: 1, values: 2, uncertaintyStated: false }, 'physics');
    assert.deepEqual(weak.missing, ['distinct-variables', 'controlled-variables', 'repeats', 'range-of-values', 'uncertainty']);
    assert.throws(() => reviewExperimentPlan({ ...plan, repeats: -1 }, 'physics'));
  });
});

describe('biology skills stay separate (F)', () => {
  test('sequencing questions from processes are marked by the key; partial order earns partial marks', () => {
    const q = sequencingQuestion('proc.mitosis');
    assert.equal(markBiologySkill(q, ['prophase', 'metaphase', 'anaphase', 'telophase', 'cytokinesis']).mark.status, 'correct');
    const partial = markBiologySkill(q, ['metaphase', 'prophase', 'anaphase', 'telophase', 'cytokinesis']);
    assert.equal(partial.skill, 'process-sequencing');
    assert.equal(partial.mark.status, 'partially-correct');
    assert.deepEqual(partial.mark.errors, ['sequencing']);
    assert.throws(() => sequencingQuestion('proc.unknown'));
  });

  test('explanations and comparisons always go to review and are never scored', () => {
    const explain = markBiologySkill({ kind: 'explain', id: 'e1', marks: 2, markPoints: [{ id: 'p1', accepted: ['crossing over'] }, { id: 'p2', accepted: ['independent assortment'] }] }, 'Crossing over and independent assortment both create variation.');
    assert.equal(explain.grading, 'human-review');
    assert.equal(explain.mark.final, false);
    const recall = markBiologySkill({ kind: 'recall', id: 'r1', accepted: ['ribosome'], marks: 1 }, 'ribosome');
    const summary = biologySkillSummary([explain, recall]);
    const byName = Object.fromEntries(summary.map((s) => [s.skill, s]));
    assert.equal(byName['factual-recall']!.status, 'scored');
    assert.equal(byName['factual-recall']!.finalMarks, 1);
    assert.equal(byName['conceptual-explanation']!.status, 'awaiting-review');
    assert.equal(byName['conceptual-explanation']!.finalMax, 0, 'review answers are not in the score');
    assert.equal(byName['scientific-comparison']!.status, 'no-evidence');
    assert.equal(summary.length, 5);
  });

  test('an ambiguous diagram label goes to review', () => {
    const m = markBiologySkill({ kind: 'diagram', id: 'd1', labels: { A: ['nucleus'], B: ['mitochondrion', 'mitochondria'] } }, { A: 'nucleus', B: 'mitochondrian' });
    assert.equal(m.skill, 'diagram-labelling');
    assert.equal(m.mark.final, false);
  });
});

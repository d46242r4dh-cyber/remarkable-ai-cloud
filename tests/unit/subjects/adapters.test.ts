// Agent 3: adapters for Agent 2 (recognition preparation) and Agent 4 (learning signals),
// and visualization specs with accessibility descriptions. Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { prepareRecognized, analyzePrepared, resolveReadings } from '../../../src/subjects/math/shared/recognition.ts';
import { learningSignal } from '../../../src/subjects/math/shared/learning.ts';
import { visualSpecs, graphSpec } from '../../../src/subjects/math/shared/visual.ts';
import { createMathSolver } from '../../../src/subjects/math/solver.ts';
import { request, signal } from '../../fixtures/subjects/requests.ts';
import { analyzePhysics } from '../../../src/subjects/physics/engine.ts';
import { analyzeBiology } from '../../../src/subjects/biology/engine.ts';
import { Budget } from '../../../src/subjects/math/shared/limits.ts';

const mathSolver = createMathSolver();
const math = (lines: readonly string[]) => mathSolver.analyze(request([...lines], { mode: 'full-explanation' }), signal());
const phys = (lines: readonly string[]) => analyzePhysics(lines, new Budget());
const bio = (q: string, mode = 'full-explanation') => analyzeBiology(q.split('|'), mode, new Budget());

describe('recognition preparation (Agent 2 adapter)', () => {
  test('crossed-out lines and struck text are ignored and reported', () => {
    const p = prepareRecognized({ lines: [{ text: 'Solve 2x + 3 = 11' }, { text: '2x = 7', crossedOut: true }, { text: '2x = 8 ~~x = 3~~' }, { text: 'x = 4' }] });
    assert.equal(p.decision, 'proceed');
    assert.deepEqual(p.lines, ['Solve 2x + 3 = 11', '2x = 8', 'x = 4']);
    assert.match(p.notices.join('\n'), /Line 2 is crossed out/);
    assert.match(p.notices.join('\n'), /Crossed-out text on line 3/);
  });
  test('two close readings lead to labelled conditional reasoning', async () => {
    const p = prepareRecognized({ lines: [{ text: 'Solve x^2 - 5x + 6 = 0', confidence: 0.55, alternatives: [{ text: 'Solve x^2 - 5x - 6 = 0', confidence: 0.5 }] }] });
    assert.equal(p.decision, 'conditional');
    const res = await analyzePrepared(p, math);
    assert.equal(res.length, 2);
    assert.match(res[0]!.assumption, /If line 1 reads "Solve x\^2 - 5x \+ 6 = 0"/);
    assert.match(res[0]!.result.answer!.text, /2/);
    assert.match(res[1]!.result.answer!.text, /-1|6/);
  });
  test('confusable symbols are named', () => {
    const p = prepareRecognized({ lines: [{ text: 'm = 5 kg', confidence: 0.6, alternatives: [{ text: 'm = S kg', confidence: 0.55 }] }, { text: 'a = 2 m/s^2' }] });
    assert.equal(p.uncertainties[0]!.kind, 'confusable-symbol');
  });
  test('low confidence, lost notation, missing context and unreadable diagram labels ask for clarification', () => {
    assert.equal(prepareRecognized({ lines: [{ text: 'Solve 3x + 1 = 7', confidence: 0.3 }] }).decision, 'clarify');
    const sup = prepareRecognized({ lines: [{ text: 'x2 + 3x = 0' }] });
    assert.equal(sup.decision, 'clarify');
    assert.match(sup.question!, /lost superscript/);
    assert.equal(prepareRecognized({ lines: [{ text: 'Solve (2x + 1 = 7' }] }).decision, 'clarify');
    const ctx = prepareRecognized({ lines: [{ text: 'Using your answer to (a), find the speed.' }] });
    assert.equal(ctx.decision, 'clarify');
    assert.match(ctx.question!, /earlier part/);
    assert.equal(prepareRecognized({ lines: [{ text: 'Find the normal force.' }], diagramFacts: [{ label: 'θ', value: '30°', confidence: 0.2 }] }).decision, 'clarify');
  });
  test('subscripted symbols are not mistaken for lost superscripts', () => {
    assert.equal(prepareRecognized({ lines: [{ text: 'm1 = 2 kg, m2 = 3 kg' }] }).decision, 'proceed');
  });
  test('diagram facts, related parts and definitions become context', async () => {
    const p = prepareRecognized({ lines: [{ text: 'A 10 kg box is on a ramp.' }, { text: 'Find the normal force.' }], diagramFacts: [{ label: 'incline angle', value: '30', unit: '°' }] });
    assert.equal(p.decision, 'proceed');
    assert.match((await analyzePrepared(p, phys))[0]!.result.answer!.text, /F_N = 85 N/);
    const rel = prepareRecognized({ lines: [{ text: 'Hence find x when y = 10.' }], relatedPart: { label: '(a)', lines: ['y = 2x + 4'] } });
    assert.equal(rel.decision, 'proceed');
    assert.equal(rel.lines[0], 'y = 2x + 4');
    const defs = prepareRecognized({ lines: [{ text: 'Let k = 2.5' }, { text: 'where v = 3t' }, { text: 'find k v' }] });
    assert.deepEqual(defs.definitions.map((d) => `${d.symbol}=${d.value}`), ['k=2.5', 'v=3t']);
  });
  test('malformed and oversized input is handled safely', () => {
    assert.equal(prepareRecognized({} as never).decision, 'clarify');
    assert.equal(prepareRecognized({ lines: [{ text: 42 } as never] }).decision, 'clarify');
    const big = prepareRecognized({ lines: Array.from({ length: 200 }, () => ({ text: 'x = 1'.repeat(200) })) });
    assert.ok(big.lines.length <= 60 && big.lines.every((l) => l.length <= 400));
  });
});

describe('learning signals (Agent 4 adapter)', () => {
  test('a solved math problem: verified, topic and prerequisites', async () => {
    const s = learningSignal(await math(['Solve x^2 - 5x + 6 = 0']));
    assert.equal(s.subject, 'mathematics');
    assert.equal(s.topic, 'Quadratics');
    assert.equal(s.verifiedResult, true);
    assert.equal(s.outcome, 'solved');
    assert.ok(s.prerequisites.includes('factorising'));
    assert.equal(s.confidence, 'high');
  });
  test('student errors become reasoning errors and practice topics', () => {
    const s = learningSignal(phys(['A box of mass 10 kg is on a ramp inclined at 30°. Find the normal force. My answer: 49 N']));
    assert.equal(s.topic, 'Forces on inclines');
    assert.equal(s.outcome, 'work-incorrect');
    assert.equal(s.reasoningErrors[0]!.kind, 'formula');
    assert.equal(s.reasoningErrors[0]!.verified, false);
    assert.ok(s.practiceTopics.includes('choosing and recalling formulas'));
    assert.equal(s.confidence, 'medium');
  });
  test('misconceptions and terminology from biology; curated content is never verified', () => {
    const s = learningSignal(bio('Check: Osmosis moves glucose into the cell.'));
    assert.equal(s.subject, 'biology');
    assert.equal(s.misconceptions.length, 1);
    assert.equal(s.verifiedResult, false);
    assert.ok(s.limitations.some((l) => /Curated/.test(l)));
  });
  test('unanswered questions give a low-confidence signal', () => {
    const s = learningSignal(phys(['A ball is thrown horizontally at 10 m/s. How far does it travel?']));
    assert.equal(s.outcome, 'not-answered');
    assert.equal(s.confidence, 'low');
  });
});

describe('visualization specs', () => {
  test('a trajectory graph has units, ranges, key points and a text description', () => {
    const [spec] = visualSpecs(phys(['A ball is kicked at 20 m/s at 30° above the horizontal. Find its range.']));
    assert.equal(spec!.family, 'graph');
    assert.equal(spec!.units['horizontal distance x'], 'm');
    assert.ok(spec!.coordinates.points.some((p) => p.label === 'highest point'));
    assert.match(spec!.accessibility.description, /rises to a maximum of 5\.097 at x = 17\.66, then falls/);
    assert.ok(spec!.assumptions.some((a) => /air resistance/.test(a)));
  });
  test('diagram specs: force, circuit, Punnett square, vectors, structure', () => {
    const kinds = (r: ReturnType<typeof phys>) => visualSpecs(r).map((v) => v.kind);
    assert.deepEqual(kinds(phys(['A box of mass 10 kg is on a ramp inclined at 30°. Find the normal force.'])), ['force-diagram']);
    const c = visualSpecs(phys(['Resistors of 4.0 Ω and 6.0 Ω are connected in series to a 12 V battery. Find the current.']));
    assert.equal(c[0]!.relationships[1]!.relation, 'in series with');
    const p = visualSpecs(bio('Cross Bb x Bb. What is the probability that an offspring is bb?'));
    assert.equal(p[0]!.coordinates.system, 'grid');
    assert.match(p[0]!.accessibility.summary, /2 by 2 grid/);
    const v = visualSpecs(phys(['A hiker walks 3.0 km east and then 4.0 km north. Find the displacement.']));
    assert.equal(v[0]!.relationships[0]!.relation, 'starts at the tip of (tip-to-tail)');
    assert.match(visualSpecs(bio('Label a diagram of a nephron'))[0]!.accessibility.summary, /5 labelled parts/);
  });
  test('descriptions are bounded', () => {
    const g = graphSpec({ kind: 'function', title: 't', x: { label: 'x', min: 0, max: 1 }, y: { label: 'y', min: 0, max: 1 }, series: [{ label: 's'.repeat(100), points: [[0, 0], [1, 1]] }], keyPoints: Array.from({ length: 20 }, (_, i) => ({ label: `p${i}`.repeat(30), x: i, y: i })) });
    assert.ok(g.accessibility.description.length <= 2000);
  });
});

describe('learning signal v2 (Batch 3, section J)', () => {
  test('difficulty is labelled rule-based and ability is never measured', async () => {
    const l = learningSignal(await math(['Solve 2x + 3 = 11']));
    assert.equal(l.signalVersion, 2); assert.equal(l.difficultyBasis, 'rule-based'); assert.equal(l.learnerAbility, 'not-measured');
    assert.equal(l.evidenceCategory, 'exact');
  });
  test('errors are grouped: a calculation slip is not counted as a misconception', async () => {
    const r = await mathSolver.analyze(request(['Solve 2x + 3 = 11', 'x = 5'], { mode: 'check-my-work' }), signal());
    const l = learningSignal(r);
    assert.ok(l.errorClasses.calculation >= 1); assert.equal(l.errorClasses.misconception, 0);
  });
  test('curated biology is evidence "curated", never verified', () => {
    const l = learningSignal(bio('What is a codon?'));
    assert.equal(l.evidenceCategory, 'curated'); assert.equal(l.verifiedResult, false);
  });
  test('the hint ladder never states the final answer (a leaking hint is dropped)', async () => {
    const r = await math(['Solve 3x - 7 = 20']);
    const leaky = { ...r, hints: ['Add 7 to both sides.', 'Then x = 9.', 'Divide by 3.'] };
    const ladder = learningSignal(leaky).hintLadder;
    assert.deepEqual(ladder.map((h) => h.text), ['Add 7 to both sides.', 'Divide by 3.']);
    assert.deepEqual(ladder.map((h) => h.level), [1, 2]);
  });
  test('values already in the question may appear in hints', async () => {
    const r = await math(['Solve 3x - 7 = 20']);
    assert.ok(learningSignal({ ...r, hints: ['Start by adding 7 to 20.'] }).hintLadder.length === 1);
  });
});

describe('recognition: uncertainty that changes the answer vs uncertainty that does not (Batch 3, section I)', () => {
  test('readings with different answers ask for clarification without revealing either answer', async () => {
    const p = prepareRecognized({ lines: [{ text: 'Solve x^2 - 5x + 6 = 0', confidence: 0.55, alternatives: [{ text: 'Solve x^2 - 5x - 6 = 0', confidence: 0.5 }] }] });
    const res = resolveReadings(p, await analyzePrepared(p, math));
    assert.equal(res.impact, 'changes-answer'); assert.equal(res.result, undefined);
    assert.match(res.question!, /line 1/);
    // roots are 2, 3 and 6, −1: none may appear in the question beyond the readings themselves
    assert.doesNotMatch(res.question!.replace(/Solve x\^2 - 5x [+-] 6 = 0/g, ''), /\b(2|3|-1|6)\b/);
  });
  test('readings with the same answer proceed with a notice', async () => {
    // "2x + 4 = 10" and "2x+4 = 10" (spacing only) give x = 3 either way
    const p = prepareRecognized({ lines: [{ text: 'Solve 2x + 4 = 10', confidence: 0.55, alternatives: [{ text: 'Solve 2x+4 = 10', confidence: 0.5 }] }] });
    const res = resolveReadings(p, await analyzePrepared(p, math));
    assert.equal(p.decision, 'conditional');
    assert.equal(res.impact, 'none'); assert.match(res.result!.answer!.text, /x = 3/); assert.match(res.notices.join(' '), /does not affect the answer/);
  });
  test('clarification before analysis is reported as not analysed', () => {
    const p = prepareRecognized({ lines: [{ text: 'Solve x^2 = ?', confidence: 0.2 }] });
    assert.equal(p.decision, 'clarify');
    assert.equal(resolveReadings(p, []).impact, 'not-analysed');
  });
});

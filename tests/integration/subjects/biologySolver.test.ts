// Agent 3: the biology SubjectSolver end to end on synthetic AnswerRequests.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createBiologySolver } from '../../../src/subjects/biology/solver.ts';
import { request, sectionText, allText, signal } from '../../fixtures/subjects/requests.ts';

const solver = createBiologySolver();
const opts = (o: Parameters<typeof request>[1] = {}) => ({ subject: 'biology' as const, ...o });
const run = (lines: string[], o: Parameters<typeof request>[1] = {}) => solver.solve(request(lines, opts(o)), signal());
const analyze = (lines: string[], o: Parameters<typeof request>[1] = {}) => solver.analyze(request(lines, opts(o)), signal());

describe('biology solver: contract behaviour', () => {
  test('canHandle prefers biology questions and is pure', () => {
    const r = request(['What does the mitochondrion do?'], opts());
    assert.equal(solver.canHandle(r), solver.canHandle(r));
    assert.ok(solver.canHandle(r) >= 0.9);
    assert.ok(solver.canHandle(request(['Solve 2x + 3 = 11'])) < 0.2);
    assert.equal(solver.canHandle({} as never), 0);
  });

  test('curated content is labelled general-knowledge and never marked verified', async () => {
    const r = await run(['What does the mitochondrion do?'], { mode: 'full-explanation' });
    assert.ok(r.sections.every((s) => s.source === 'general-knowledge'));
    assert.equal(r.verified, false);
    assert.match(sectionText(r, 'About this answer')!, /curated reference/);
  });

  test('a Punnett cross is a verified deterministic calculation', async () => {
    const r = await run(['Cross Bb x Bb. What are the expected ratios?'], { mode: 'full-explanation' });
    assert.match(sectionText(r, 'Answer')!, /1 BB : 2 Bb : 1 bb/);
    assert.match(sectionText(r, 'Answer')!, /3 dominant B : 1 recessive b/);
    assert.ok(r.sections.every((s) => s.source === 'engine'));
    assert.equal(r.verified, true);
  });

  test('cancellation is honoured', async () => {
    const c = new AbortController(); c.abort(new Error('cancelled'));
    await assert.rejects(solver.solve(request(['What is DNA?'], opts()), c.signal), /cancelled/);
  });
});

describe('biology solver: question types', () => {
  test('definition with key facts and related vocabulary', async () => {
    const r = await analyze(['What is osmosis?']);
    assert.equal(r.task, 'definition');
    assert.match(r.answer!.text, /water/);
    assert.ok(r.concepts.some((c) => c.name === 'Diffusion'));
  });

  test('comparison table with similarities', async () => {
    const r = await analyze(['Compare mitosis and meiosis.']);
    assert.equal(r.task, 'comparison');
    assert.match(r.answer!.text, /Daughter cells \| Two \| Four/);
    assert.match(r.answer!.text, /Similarities/);
  });

  test('process stages with a flowchart', async () => {
    const r = await run(['Describe the stages of mitosis.'], { mode: 'full-explanation' });
    const steps = sectionText(r, 'Solution steps')!;
    assert.ok(steps.indexOf('Prophase') < steps.indexOf('Metaphase'));
    assert.ok(steps.indexOf('Anaphase') < steps.indexOf('Telophase'));
    assert.ok(r.sections.some((s) => s.heading.startsWith('Diagram: Mitosis')));
  });

  test('a cycle diagram returns to the start', async () => {
    const r = await analyze(['Explain the carbon cycle.']);
    assert.equal(r.diagrams[0]!.kind, 'cycle');
  });

  test('labelled structure diagram', async () => {
    const r = await analyze(['Draw a labelled diagram of an animal cell.']);
    const d = r.diagrams[0]!;
    assert.equal(d.kind, 'structure');
    assert.ok(d.kind === 'structure' && d.parts.some((p) => p.label === 'Mitochondria'));
    assert.ok(d.kind === 'structure' && !d.parts.some((p) => /cell wall/i.test(p.label)));
  });

  test('cause and effect', async () => {
    const r = await analyze(['What happens to an enzyme if the temperature is too high?']);
    assert.equal(r.task, 'cause-effect');
    assert.ok(r.steps.some((s) => /active site/.test(s.text)));
  });

  test('exam preparation adds vocabulary and a practice question', async () => {
    const r = await run(['What is an enzyme?'], { mode: 'exam-preparation' });
    const tips = sectionText(r, 'Exam tips')!;
    assert.match(tips, /Key vocabulary/);
    assert.match(tips, /Practice question/);
  });
});

describe('biology solver: misconceptions', () => {
  test('check my work reports misconceptions and withholds corrections when hints come first', async () => {
    const r = await run(['Plants do not respire, they only photosynthesise.', 'Osmosis is the movement of water across a membrane.'], { mode: 'check-my-work', hintsFirst: true });
    const check = sectionText(r, 'Check of your work')!;
    assert.match(check, /Line 1: ✗/);
    assert.match(check, /Line 2: –/);
    assert.match(check, /withheld/);
    assert.match(check, /common misconception/);
  });

  test('correct statements are not marked correct or wrong without proof', async () => {
    const r = await analyze(['Check: Enzymes are denatured at high temperature.']);
    assert.equal(r.work!.status, 'unverifiable');
    assert.equal(r.work!.findings.length, 0);
    assert.ok(r.notices.some((n) => /does not prove/.test(n)));
  });

  test('a misconception written as a statement is detected even without a check request', async () => {
    const r = await analyze(['The giraffe evolved a long neck because it needed to reach the leaves.']);
    assert.equal(r.work!.findings[0]!.kind, 'misconception');
  });
});

describe('biology solver: modes and safety', () => {
  test('hint mode does not reveal the definition', async () => {
    const r = await run(['What does the mitochondrion do?'], { mode: 'hint' });
    assert.ok(sectionText(r, 'Hints') !== undefined);
    assert.doesNotMatch(allText(r), /releases energy from glucose/);
  });

  test('topics outside the curated reference are refused, not invented', async () => {
    const r = await run(['Explain quantum chromodynamics.']);
    assert.match(sectionText(r, 'Not supported')!, /not in the curated biology reference/);
    assert.equal(r.verified, false);
  });

  test('medical advice is refused', async () => {
    const r = await run(['What dose of insulin should I take?']);
    assert.match(sectionText(r, 'Not supported')!, /medical advice/);
  });

  test('malformed and oversized input fails safely', async () => {
    for (const q of [[''], ['x'.repeat(3000)], ['%%%%'], Array.from({ length: 40 }, () => 'cell')]) {
      const r = await run(q);
      assert.ok(r.sections.length > 0);
      assert.equal(r.verified, false);
    }
  });

  test('low-confidence recognition fails closed', async () => {
    const r = await run(['What is DNA?'], { confidence: 0.3 });
    assert.ok(sectionText(r, 'Needs clarification') !== undefined);
  });
});

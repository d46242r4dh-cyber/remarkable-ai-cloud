// Agent 8: end-to-end validation of the scorer with deliberately correct and incorrect
// SYNTHETIC predictions, dataset integrity, determinism and generated-file freshness.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CORPUS } from '../../../tests/fixtures/agent8/corpus.ts';
import { COMMAND_CASES } from '../../../tests/fixtures/agent8/commands.ts';
import { validateCorpus } from '../lib/schema.ts';
import { scoreBenchmark } from '../lib/score.ts';
import { scoreCommands } from '../lib/commands.ts';
import { INJECTED, degradedPredictions, naiveCommandOutcomes, perfectCommandOutcomes, perfectPredictions } from '../lib/synthetic.ts';
import { layout } from '../lib/latex.ts';
import { buildOutputs } from '../generate.ts';
import { scoreCommandFiles } from '../run.ts';
import { commandStrokeFixtures, mathStrokeFixtures } from '../strokes/fixtures.ts';
import { renderText, validStrokes } from '../strokes/render.ts';

test('corpus is valid, synthetic, and every LaTeX reference parses (except declared unsupported items)', () => {
  assert.deepEqual(validateCorpus(CORPUS), []);
  assert.equal(CORPUS.meta.synthetic, true);
  for (const it of CORPUS.items) if (it.encoding === 'latex' && it.unsupported !== true) assert.notEqual(layout(it.reference), null, it.id);
  const cats = new Set(CORPUS.items.map((i) => i.category));
  for (const c of ['text-question', 'algebra', 'fractions', 'functions', 'trigonometry', 'calculus', 'physics', 'scientific-notation', 'unit-conversion', 'biology', 'punnett', 'graph-labels', 'diagram-labels', 'mixed-page']) assert.ok(cats.has(c as never), c);
});

test('perfect predictions score perfectly and are flagged as synthetic', () => {
  const r = scoreBenchmark(CORPUS, perfectPredictions(CORPUS), 'perfect');
  assert.equal(r.meta.modelInference, false);
  assert.match(r.meta.disclaimer, /No recognition model was run/);
  assert.equal(r.overall.exactRate, 1);
  assert.equal(r.overall.meanCer, 0);
  assert.equal(r.overall.errors.correct, CORPUS.items.length);
  assert.equal(r.overall.unsupportedHandled, r.overall.unsupported);
  assert.equal(r.decisions.unsafeAccepts, 0);
  assert.equal(r.completeness.falseCompleteClaims, 0);
  assert.equal(r.units.quantityAccuracy, 1);
  assert.equal(r.variables.recall, 1);
  assert.equal(r.regions.accuracy, 1);
  assert.equal(r.calibration.confidentErrors, 0);
});

test('every injected error is classified as declared', () => {
  const r = scoreBenchmark(CORPUS, degradedPredictions(CORPUS), 'degraded');
  for (const [id, inj] of Object.entries(INJECTED)) {
    assert.equal(r.items.find((i) => i.id === id)!.errorClass, inj.expectClass, `${id}: ${inj.why}`);
  }
  assert.equal(r.overall.equivalentNotFaithful, 1);
  assert.equal(r.overall.errors['silent-correction'], 1);
  assert.equal(r.overall.errors['unsupported-hallucinated'], 1);
  assert.deepEqual(r.completeness.falseCompletePages, ['p13']);
  assert.equal(r.decisions.unsafeAccepts, 4);           // amb-01, amb-02, uns-03, gl-04
  assert.equal(r.calibration.confidentErrors, 7);
  assert.ok(r.units.quantityAccuracy! < 1 && r.units.magnitudeAccuracy! < 1);
  assert.equal(r.regions.confusion.table!.text, 1);
  // Equivalent-but-different maths is never counted as an exact transcription.
  assert.equal(r.items.find((i) => i.id === 'alg-04')!.exact, false);
});

test('malformed and adversarial prediction input is reported, never silently accepted', () => {
  const bad = { meta: { name: 'x', source: 'model-output', modelInference: true, description: '' }, pages: [{ page: 'p01', status: 'done' }],
    predictions: [{ id: 'nope', hypothesis: 'a', confidence: 1 }, { id: 'txt-01', hypothesis: 'x', confidence: 7 }, { id: 'txt-01', hypothesis: 'y', confidence: 0.5 }, { id: 'txt-02', hypothesis: 3, confidence: 0.5 }, 'junk'] };
  const r = scoreBenchmark(CORPUS, bad, 'bad');
  assert.ok(r.inputProblems.some((p) => p.includes('unknown id')));
  assert.ok(r.inputProblems.some((p) => p.includes('confidence outside')));
  assert.ok(r.inputProblems.some((p) => p.includes('duplicate')));
  assert.ok(r.inputProblems.some((p) => p.includes('not a string')));
  assert.ok(r.inputProblems.some((p) => p.includes('page status')));
  assert.equal(r.overall.missing, CORPUS.items.filter((i) => i.unsupported !== true).length - 1);
  assert.equal(scoreBenchmark(CORPUS, null, 'null').inputProblems[0], 'prediction set: malformed top level');
});

test('scoring is deterministic', () => {
  const a = JSON.stringify(scoreBenchmark(CORPUS, degradedPredictions(CORPUS), 'd'));
  const b = JSON.stringify(scoreBenchmark(CORPUS, degradedPredictions(CORPUS), 'd'));
  assert.equal(a, b);
});

test('command dataset covers every required category; perfect is safe; naive strawman is caught', () => {
  const cats = new Set(COMMAND_CASES.map((c) => c.category));
  for (const c of ['style', 'capitalization', 'spacing', 'lookalike', 'in-sentence', 'crossed-out', 'copied', 'partial', 'ambiguous', 'multiple', 'mixed-content']) assert.ok(cats.has(c as never), c);
  assert.equal(new Set(COMMAND_CASES.map((c) => c.id)).size, COMMAND_CASES.length);
  const p = scoreCommands(perfectCommandOutcomes(COMMAND_CASES));
  assert.deepEqual([p.falseAnswer, p.falseUnlock, p.falseActivationRate], [0, 0, 0]);
  const n = scoreCommands(naiveCommandOutcomes(COMMAND_CASES));
  assert.ok(n.falseAnswer > 0 && n.falseUnlock > 0);
  assert.ok(n.perCategory['crossed-out']!.falseActivations === 4);
});

test('command outcome files: missing outcomes are scored as none and reported', () => {
  const { outcomes, problems } = scoreCommandFiles({ cases: COMMAND_CASES.slice(0, 2) }, { outcomes: [{ id: 'cmd-001', detected: 'ANSWER', confidence: 0.9 }] });
  assert.equal(outcomes[1]!.detected, 'none');
  assert.equal(problems.length, 1);
});

test('synthetic stroke fixtures are valid, deterministic and inside the page', () => {
  const c = commandStrokeFixtures(), m = mathStrokeFixtures();
  assert.equal(JSON.stringify(c), JSON.stringify(commandStrokeFixtures()));
  for (const s of [...c.samples, ...m.samples]) assert.ok(validStrokes(s.strokes), s.id);
  assert.ok(c.meta.notice.includes('NOT human handwriting'));
  const ids = new Set(COMMAND_CASES.map((x) => x.id));
  for (const s of c.samples) assert.ok(ids.has(s.caseId), s.id);
  assert.deepEqual(renderText('A€', 0, 100).unsupported, ['€']);   // unsupported glyphs are reported
});

test('committed generated files are up to date', () => {
  for (const [path, content] of buildOutputs()) assert.equal(readFileSync(path, 'utf8'), content, path);
});

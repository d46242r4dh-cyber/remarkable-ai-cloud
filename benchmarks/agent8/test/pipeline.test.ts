import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agree, calibrate, classifyDocument, commandGate, merge, runHarness, structuralKey, type HPage } from '../pipeline/harness.ts';
import { coverageAllows } from '../lib/coverage.ts';
import { ADAPTERS, PAGES, scripted } from '../../../tests/fixtures/agent8/pipelineScenarios.ts';
import { AMBIGUITY_ENTRIES } from '../../../tests/fixtures/agent8/mathAmbiguity.ts';

const all = [ADAPTERS.hw, ADAPTERS.ma, ADAPTERS.mb, ADAPTERS.hw2, ADAPTERS.diag];

test('baseline run: complete, deterministic, never authorizes', () => {
  const a = runHarness(PAGES, all), b = runHarness(PAGES, all);
  assert.deepEqual(a, b);
  assert.equal(a.authorizes, false);
  assert.equal(a.coverageCheck.derivedComplete, true, a.coverageCheck.problems.join('; '));
  assert.equal(commandGate(a), 'may-evaluate');
  assert.deepEqual(a.pages[0]!.commandReadings.map((c) => c.readings[0]!.content), ['ANSWER']);
});

test('result-changing grouping/scope readings are never merged as agreement', () => {
  const r = runHarness(PAGES, all).pages[1]!;
  for (const id of ['r1-frac', 'r1-sub', 'r1-root']) {
    const reg = r.regions.find((x) => x.region.id === id)!;
    assert.equal(reg.alternatives.length, 1, id);
    assert.equal(reg.conflict, true, `${id} must be a conflict, not an agreement`);
    assert.ok(reg.chosen!.confidence <= 0.5, id);
  }
  const sci = r.regions.find((x) => x.region.id === 'r1-sci')!;
  assert.equal(sci.conflict, false);
  assert.deepEqual(sci.chosen!.sources, ['mock-maths-a', 'mock-maths-b']);
  assert.ok(Math.abs(sci.chosen!.confidence - (0.95 + 0.05 * 0.25)) < 1e-9, 'two distinct adapters agreeing raise confidence by Agent 2\'s rule');
});

test('every result-changing pair in the R8.2 ambiguity catalogue stays separate', () => {
  let n = 0;
  for (const e of AMBIGUITY_ENTRIES) for (const rd of e.readings) {
    if (rd.expected !== 'result-changing') continue;
    n++;
    assert.equal(agree({ content: e.intended, kind: 'math', confidence: 1 }, { content: rd.latex, kind: 'math', confidence: 1 }), false, `${e.id}: ${e.intended} vs ${rd.latex}`);
  }
  assert.ok(n >= 21);
});

test('presentational differences agree', () => {
  assert.equal(structuralKey('x^{2} + 3 \\times y'), structuralKey('x^2+3·y'));
  assert.equal(structuralKey('\\left(a\\right)'), structuralKey('(a)'));
  assert.notEqual(structuralKey('x^{2y}'), structuralKey('x^2y'));
});

test('text: negation and number changes never merge; spelling slips do', () => {
  const t = (content: string) => ({ content, kind: 'text' as const, confidence: 0.9 });
  assert.equal(agree(t('the mass is not conserved'), t('the mass is now conserved')), false);
  assert.equal(agree(t('heated to 100 C'), t('heated to 10 C')), false);
  assert.equal(agree(t('the reaction is reversible'), t('the reaction is irreversible')), false);
  assert.equal(agree(t('the cell is stable'), t('the cell is unstable')), false);
  assert.equal(agree(t('current increases'), t('current decreases')), false);
  assert.equal(agree(t('Kinematics revision'), t('Kinematics revison')), true);
  assert.equal(agree(t('Kinematics revision'), t('kinematics  revision')), true);
  const r = runHarness(PAGES, all).pages[1]!.regions.find((x) => x.region.id === 'r1-note')!;
  assert.equal(r.alternatives.length, 1);
});

test('diagram regions are detected, not understood', () => {
  const fbd = runHarness(PAGES, all).pages[0]!.regions.find((x) => x.region.id === 'r0-fbd')!;
  assert.equal(fbd.status, 'unsupported');
  assert.equal(fbd.structure, 'detected-not-understood');
  assert.equal(fbd.chosen!.content, '[diagram]');
  assert.equal(fbd.chosen!.confidence, 0);
  assert.equal(fbd.alternatives[0]!.content, 'F_N, mg', 'label text is kept as an alternative only');
});

test('total deadline yields partial coverage and blocks ANSWER/UNLOCK, never LOCK', () => {
  const slow = scripted('mock-maths-slow', 'maths', ['math', 'science'], { cost: 15_000 });
  const r = runHarness(PAGES, [ADAPTERS.hw, slow], { limits: { totalTimeoutMs: 30_000 } });
  assert.equal(r.deadlineExceeded, true);
  assert.equal(r.partial, true);
  assert.ok(r.elapsedMs <= 30_000);
  assert.equal(coverageAllows('ANSWER', r.coverageCheck), false);
  assert.equal(coverageAllows('UNLOCK_AI', r.coverageCheck), false);
  assert.equal(coverageAllows('LOCK_AI', r.coverageCheck), true);
  assert.equal(commandGate(r), 'lock-only');
  assert.ok(r.pages[1]!.regions.some((x) => x.status === 'missing'));
});

test('per-region timeout is a failure of that adapter; another adapter can still answer', () => {
  const slow = scripted('mock-maths-slow', 'maths', ['math', 'science'], { priority: 5, costs: { 'r0-eq': 25_000 } });
  const r = runHarness([PAGES[0]!], [ADAPTERS.hw, slow, ADAPTERS.ma, ADAPTERS.diag]);
  const eq = r.pages[0]!.regions.find((x) => x.region.id === 'r0-eq')!;
  assert.deepEqual(eq.failures, [{ adapter: 'mock-maths-slow', reason: 'timeout' }]);
  assert.equal(eq.status, 'processed');
  assert.equal(r.coverageCheck.derivedComplete, true);
});

test('cancellation: the in-flight result is discarded, the rest is cancelled, nothing is usable', () => {
  const r = runHarness(PAGES, all, { cancelAt: 2500 });
  assert.equal(r.cancelled, true);
  assert.equal(r.lateResultsDiscarded, 1);
  assert.equal(r.partial, true);
  assert.equal(commandGate(r), 'lock-only');
  const statuses = r.pages.flatMap((p) => p.regions.map((x) => x.status));
  assert.ok(statuses.includes('cancelled'));
  assert.ok(r.pages.flatMap((p) => p.regions).filter((x) => x.status === 'cancelled').every((x) => x.chosen === null));
});

test('lock epoch change during recognition makes the whole result stale', () => {
  const r = runHarness(PAGES, all, { epochAt: (t) => (t >= 3000 ? 8 : 7) });
  assert.equal(r.stale, true);
  assert.equal(r.coverageCheck.derivedComplete, true, 'coverage can be complete and still stale');
  assert.equal(commandGate(r), 'lock-only');
});

test('adapter error and invalid output are recorded; a region with no reading is failed and coverage incomplete', () => {
  const bad = scripted('mock-bad', 'handwriting', ['writing', 'command'], { priority: 9, outputs: { 'r0-title': 'error', 'r0-cmd': 'invalid-output' } });
  const r = runHarness([PAGES[0]!], [bad, ADAPTERS.ma, ADAPTERS.diag], { limits: { maxRecognizersPerRegion: 1 } });
  const title = r.pages[0]!.regions.find((x) => x.region.id === 'r0-title')!;
  assert.deepEqual(title.failures, [{ adapter: 'mock-bad', reason: 'error' }]);
  assert.equal(title.status, 'failed');
  assert.equal(r.pages[0]!.regions.find((x) => x.region.id === 'r0-cmd')!.failures[0]!.reason, 'invalid-output');
  assert.equal(r.partial, true);
  assert.deepEqual(r.coverageCheck.problems, [], 'a page with a failed region is reported as failed, not as processed');
});

test('out-of-range confidence is invalid output, not clamped', () => {
  const bad = scripted('mock-overconfident', 'handwriting', ['writing'], { priority: 9, outputs: { 'r0-title': [{ content: 'x', kind: 'text', confidence: 1.4 }] } });
  const r = runHarness([PAGES[0]!], [bad, ADAPTERS.hw, ADAPTERS.ma, ADAPTERS.diag], { limits: { maxRecognizersPerRegion: 1 } });
  assert.equal(r.pages[0]!.regions[0]!.failures[0]!.reason, 'invalid-output');
});

test('unknown region kind and missing adapter are reported, not dropped', () => {
  const page: HPage = { docId: 'd', pageId: 'p', pageIndex: 0, fingerprint: 'f', source: 'raster', regions: [
    { id: 'u', kind: 'unknown', bbox: { x: 0, y: 0, w: 10, h: 10 } }, { id: 'w', kind: 'writing', bbox: { x: 0, y: 20, w: 10, h: 10 }, truth: 'hi' }] };
  const r = runHarness([page], [ADAPTERS.ma]);
  assert.equal(r.pages[0]!.regions[0]!.chosen!.content, '[unsupported]');
  assert.deepEqual(r.pages[0]!.regions[1]!.failures, [{ adapter: '-', reason: 'no-adapter' }]);
  assert.equal(r.partial, true);
});

test('layout failure and too many regions fail closed', () => {
  const lf: HPage = { ...PAGES[0]!, regions: null };
  assert.equal(runHarness([lf], all).coverageCheck.derivedComplete, false);
  const many: HPage = { ...PAGES[0]!, regions: Array.from({ length: 5 }, (_, i) => ({ id: `m${i}`, kind: 'writing' as const, bbox: { x: 0, y: i * 20, w: 10, h: 10 }, truth: 'a' })) };
  const r = runHarness([many], all, { limits: { maxRegions: 4 } });
  assert.equal(r.pages[0]!.regions.length, 0);
  assert.equal(r.partial, true);
});

test('page identity: duplicate, copied content, id conflict, unavailable', () => {
  const p = PAGES[0]!;
  const r = runHarness([p, p, { ...p, pageId: 'other', pageIndex: 2 }, { ...p, fingerprint: 'changed', pageIndex: 3 }, { ...p, pageId: null, pageIndex: 4 }], all);
  assert.deepEqual(r.pages.map((x) => x.identity), ['new', 'duplicate', 'copied-content', 'id-conflict', 'identity-unavailable']);
  assert.equal(r.coverageCheck.derivedComplete, false, 'pageIndex 0 twice and index 1 missing');
});

test('document classification', () => {
  assert.equal(classifyDocument(PAGES[0]!), 'mixed');
  assert.equal(classifyDocument({ ...PAGES[0]!, regions: [] }), 'blank');
  assert.equal(classifyDocument({ ...PAGES[0]!, regions: [PAGES[0]!.regions![3]!] }), 'command-only');
  assert.equal(classifyDocument({ ...PAGES[0]!, regions: PAGES[1]!.regions!.slice(0, 3) }), 'maths');
  assert.equal(classifyDocument({ ...PAGES[0]!, regions: null }), 'layout-failed');
});

test('calibration is applied per adapter before merging; raw candidates are preserved', () => {
  const cal = scripted('mock-cal', 'maths', ['math', 'science'], { priority: 9, conf: 0.95, calibration: [[0, 0], [1, 0.6]] });
  const r = runHarness([PAGES[0]!], [ADAPTERS.hw, cal, ADAPTERS.diag], { limits: { maxRecognizersPerRegion: 1 } });
  const eq = r.pages[0]!.regions.find((x) => x.region.id === 'r0-eq')!;
  assert.equal(eq.raw[0]!.candidate.confidence, 0.95);
  assert.ok(Math.abs(eq.chosen!.confidence - 0.57) < 1e-9);
  assert.equal(calibrate(0.3, undefined), 0.3);
});

test('one adapter repeating a reading is not corroboration', () => {
  const m = merge([{ adapter: 'a', candidate: { content: 'x', kind: 'math', confidence: 0.8 } }, { adapter: 'a', candidate: { content: 'x', kind: 'math', confidence: 0.8 } }], 0.15);
  assert.equal(m.chosen!.confidence, 0.8);
});

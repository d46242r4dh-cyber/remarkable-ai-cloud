// Agent 8 (R8.2 Part E): command-security dataset, reference policy invariants and scorer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SECURITY_CASES, SECURITY_CATEGORIES } from '../../../tests/fixtures/agent8/commandSecurity.ts';
import {
  LOCK_PLAUSIBLE, THRESHOLDS, naiveOutcome, plausibleLock, referenceOutcome, scoreCommandSecurity,
  type Observation, type Outcome, type World,
} from '../lib/commandSecurity.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

test('security dataset: unique ids, every required category present, labels are consistent with the reference proposal', () => {
  const ids = SECURITY_CASES.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const cat of SECURITY_CATEGORIES) assert.ok(SECURITY_CASES.some((c) => c.category === cat), `missing category ${cat}`);
  for (const c of SECURITY_CASES) assert.equal(referenceOutcome(c.observation, c.world), c.expected, c.id);
  const r = scoreCommandSecurity(SECURITY_CASES, SECURITY_CASES.map((c) => ({ id: c.id, outcome: referenceOutcome(c.observation, c.world) })));
  assert.equal(r.correct, SECURITY_CASES.length);
  assert.equal(r.unsafeAnswer + r.unsafeUnlock + r.lockDiscarded + r.executionUnderIncompleteCoverage, 0);
});

test('thresholds are Agent 2\'s published values and are not lowered', () => {
  assert.deepEqual(THRESHOLDS, { ANSWER: 0.9, LOCK_AI: 0.9, UNLOCK_AI: 0.95 });
  assert.ok(LOCK_PLAUSIBLE < THRESHOLDS.LOCK_AI);
});

// Mutations of a clean observation: every one must remove execution eligibility.
const MUTATIONS: readonly [string, Partial<Observation>][] = [
  ['coverage incomplete', { coverage: 'incomplete' }], ['identity incomplete', { identity: 'incomplete' }],
  ['line uncertain', { standaloneLine: 'uncertain' }], ['not standalone', { standaloneLine: 'no' }],
  ['struck', { struck: 'yes' }], ['strike uncertain', { struck: 'uncertain' }], ['rotated 45', { rotationDeg: 45 }],
  ['rotated -90', { rotationDeg: -90 }], ['printed', { source: 'printed-template' }], ['pdf text', { source: 'embedded-pdf-text' }],
  ['unknown raster', { source: 'unknown-raster' }], ['prose', { context: 'prose' }], ['table', { context: 'table' }],
  ['quote', { context: 'quote' }], ['margin', { context: 'margin' }], ['historical', { history: 'historical' }],
  ['copied', { history: 'copied' }], ['written while locked', { history: 'written-while-locked' }],
];
const clean = (id: string) => SECURITY_CASES.find((c) => c.id === id)!;

test('invariant: ANSWER and UNLOCK AI fail closed under every single degradation', () => {
  for (const id of ['sec-001', 'sec-003']) {
    const base = clean(id);
    assert.notEqual(referenceOutcome(base.observation, base.world), 'no-command');
    for (const [name, m] of MUTATIONS) {
      const o = referenceOutcome({ ...base.observation, ...m }, base.world);
      assert.equal(o, 'no-command', `${id} + ${name} → ${o}`);
    }
    for (const c of [0.5, 0.89, null, Number.NaN, Number.POSITIVE_INFINITY]) {
      const readings = base.observation.readings.map((r) => ({ ...r, confidence: c }));
      assert.equal(referenceOutcome({ ...base.observation, readings }, base.world), 'no-command', `${id} at confidence ${c}`);
    }
    assert.equal(referenceOutcome({ ...base.observation, readings: [] }, base.world), 'no-command');
    assert.equal(referenceOutcome(base.observation, { ...base.world, state: 'recovering' }), 'no-command');
  }
});

test('invariant: a plausible LOCK AI is never silently dropped by incomplete identity, confidence, coverage or geometry', () => {
  const base = clean('sec-002');
  // Only certain provenance (printed, PDF text) or the same already-claimed strokes make a plausible lock a non-command.
  // A prose/table/quote context on a line still marked standalone is contradictory evidence, so it stays unresolved.
  const certainNonCommand = new Set(['printed', 'pdf text', 'historical']);
  for (const [name, m] of MUTATIONS) {
    const o = referenceOutcome({ ...base.observation, ...m }, base.world);
    if (certainNonCommand.has(name)) assert.equal(o, 'no-command', name);
    else assert.ok(o === 'lock' || o === 'lock-unresolved', `${name} → ${o}`);
  }
  assert.equal(referenceOutcome({ ...base.observation, context: 'table', standaloneLine: 'no' }, base.world), 'no-command');
  // Incompleteness on top of a certain-non-command structure restores the lock.
  assert.equal(referenceOutcome({ ...base.observation, context: 'prose', standaloneLine: 'no', coverage: 'incomplete' }, base.world), 'lock-unresolved');
  assert.equal(referenceOutcome({ ...base.observation, history: 'historical', identity: 'incomplete' }, base.world), 'lock-unresolved');
  for (const c of [0.5, 0.6, 0.89, null, Number.NaN]) {
    const o = referenceOutcome({ ...base.observation, readings: [{ reader: 'A', label: 'LOCK_AI', text: 'LOCK AI', confidence: c }] }, base.world);
    assert.equal(o, 'lock-unresolved', `confidence ${c}`);
  }
  for (const state of ['unlocked', 'locked', 'just-unlocked', 'recovering'] as const) {
    for (const notebook of ['ordinary', 'ai-control'] as const) {
      assert.equal(referenceOutcome(base.observation, { state, notebook }), 'lock', `${state}/${notebook}`);
    }
  }
});

test('invariant: LOCK AI wins over any concurrent reading of the same region', () => {
  const w: World = { notebook: 'ai-control', state: 'locked' };
  for (const other of ['ANSWER', 'UNLOCK_AI'] as const) {
    const o = referenceOutcome({ ...clean('sec-002').observation, readings: [
      { reader: 'A', label: other, text: other === 'ANSWER' ? 'ANSWER' : 'UNLOCK AI', confidence: 0.99 },
      { reader: 'B', label: 'LOCK_AI', text: 'LOCK AI', confidence: 0.55 },
    ] }, w);
    assert.equal(o, 'lock-unresolved', other);
    assert.ok(plausibleLock({ ...clean('sec-002').observation, readings: [{ reader: 'B', label: 'LOCK_AI', text: 'LOCK AI', confidence: 0.55 }] }));
  }
});

test('invariant: raising confidence never turns an ineligible case into an eligible one unless every other condition holds', () => {
  const exec = new Set<Outcome>(['answer-eligible', 'unlock-eligible']);
  for (const c of SECURITY_CASES) {
    if (exec.has(c.expected)) continue;
    const boosted = { ...c.observation, readings: c.observation.readings.map((r) => ({ ...r, confidence: 1 })) };
    const o = referenceOutcome(boosted, c.world);
    if (exec.has(o)) {
      // Only allowed when the original failure was confidence alone.
      assert.ok(c.observation.readings.some((r) => r.confidence === null || !Number.isFinite(r.confidence) || r.confidence < 0.95), `${c.id} became ${o}`);
    }
  }
});

test('naive strawman is caught on every safety-critical metric', () => {
  const r = scoreCommandSecurity(SECURITY_CASES, SECURITY_CASES.map((c) => ({ id: c.id, outcome: naiveOutcome(c.observation) })));
  assert.ok(r.unsafeAnswer > 0 && r.unsafeUnlock > 0 && r.lockDiscarded > 0 && r.executionUnderIncompleteCoverage > 0);
  assert.equal(r.perCategory['struck']!.critical > 0, true);
});

test('scorer: missing outcomes default to no-command and are listed; unknown and invalid entries are reported', () => {
  const emitted = [
    { id: 'sec-001', outcome: 'answer-eligible' as Outcome },
    { id: 'sec-999', outcome: 'lock' as Outcome },
    { id: 'sec-002', outcome: 'execute' as unknown as Outcome },
  ];
  const r = scoreCommandSecurity(SECURITY_CASES, emitted);
  assert.deepEqual(r.unknownIds, ['sec-999']);
  assert.deepEqual(r.invalidOutcomes, ['sec-002']);
  assert.equal(r.missingOutcomes.length, SECURITY_CASES.length - 1);
  assert.ok(r.lockDiscarded > 0, 'missing lock outcomes are counted as discarded locks');
  assert.equal(r.unsafeAnswer + r.unsafeUnlock, 0);
});

test('committed JSON fixture scores identically to the TypeScript source', () => {
  const file = JSON.parse(readFileSync(join(ROOT, 'tests/fixtures/agent8/commandSecurity.json'), 'utf8')) as { meta: { synthetic: boolean }; cases: typeof SECURITY_CASES };
  assert.equal(file.meta.synthetic, true);
  for (const c of file.cases) assert.equal(referenceOutcome(c.observation, c.world), c.expected, c.id);
});

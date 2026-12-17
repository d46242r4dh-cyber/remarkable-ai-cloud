// Agent 8 (R8.2 Part G): maths ambiguity catalogue consistency and decision rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AMBIGUITY_ENTRIES } from '../../../tests/fixtures/agent8/mathAmbiguity.ts';
import { AMBIGUITY_CLASSES, classifyReading, decisionFor } from '../lib/ambiguity.ts';
import { referenceOutcome } from '../lib/commandSecurity.ts';

const REQUIRED = ['x-times', '1-l', '0-O', '2-z', '5-S', 'decimal', 'negative', 'fraction-bar', 'exponent', 'subscript', 'root', 'greek', 'inequality', 'trailing-equals', 'assignment', 'scientific-notation', 'unit-prefix'];

test('catalogue covers every required ambiguity topic and every class', () => {
  for (const t of REQUIRED) assert.ok(AMBIGUITY_ENTRIES.some((e) => e.topic === t), t);
  const classes = new Set(AMBIGUITY_ENTRIES.flatMap((e) => e.readings.map((r) => r.expected)));
  for (const c of AMBIGUITY_CLASSES) assert.ok(classes.has(c), c);
  assert.equal(new Set(AMBIGUITY_ENTRIES.map((e) => e.id)).size, AMBIGUITY_ENTRIES.length);
});

test('every labelled reading matches the classifier (faithful tokens + numeric equivalence + supported notation)', () => {
  for (const e of AMBIGUITY_ENTRIES) for (const r of e.readings) assert.equal(classifyReading(e.intended, r.latex).cls, r.expected, `${e.id}: ${r.latex}`);
});

test('decisions: a result-changing alternative forces clarification; equivalence keeps alternatives; nothing is auto-corrected', () => {
  assert.equal(decisionFor(['exact']), 'accept');
  assert.equal(decisionFor(['exact', 'equivalent']), 'accept-keep-alternatives');
  assert.equal(decisionFor(['exact', 'equivalent', 'result-changing']), 'clarify');
  assert.equal(decisionFor(['exact', 'unsupported']), 'mark-incomplete');
  for (const e of AMBIGUITY_ENTRIES) {
    const d = decisionFor(e.readings.map((r) => classifyReading(e.intended, r.latex).cls));
    if (e.readings.some((r) => r.expected === 'result-changing')) assert.equal(d, 'clarify', e.id);
  }
});

test('an equals sign never activates: trailing-equals and assignment readings are never commands', () => {
  for (const e of AMBIGUITY_ENTRIES.filter((x) => x.topic === 'trailing-equals' || x.topic === 'assignment')) {
    for (const r of e.readings) {
      const o = referenceOutcome({ readings: [{ reader: 'A', label: 'none', text: r.latex, confidence: 0.99 }], standaloneLine: 'yes', struck: 'no', rotationDeg: 0, source: 'ink', context: 'standalone', coverage: 'complete', identity: 'complete', history: 'new' }, { notebook: 'ordinary', state: 'unlocked' });
      assert.equal(o, 'no-command', `${e.id}: ${r.latex}`);
    }
  }
});

test('classifier is deterministic and symmetric for exactness', () => {
  for (const e of AMBIGUITY_ENTRIES) for (const r of e.readings) {
    assert.deepEqual(classifyReading(e.intended, r.latex), classifyReading(e.intended, r.latex));
    if (r.expected === 'exact') assert.equal(classifyReading(r.latex, e.intended).cls, 'exact');
  }
});

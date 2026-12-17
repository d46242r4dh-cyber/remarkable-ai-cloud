// P7.3 Part K: exhaustive synthetic tests of the Level 3 fallback reference model, plus mutation checks that show
// the invariants detect each weakened safeguard.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allContexts, decideLevel3, violations, type Level3Context, type Level3Decision } from '../fallback/level3.ts';

function run(decide: (c: Level3Context) => Level3Decision): { total: number; delivered: number; bad: Map<string, number> } {
  let total = 0, delivered = 0; const bad = new Map<string, number>();
  for (const c of allContexts()) {
    total++; const d = decide(c); if (d.action === 'deliver') delivered++;
    for (const v of violations(c, d)) bad.set(v, (bad.get(v) ?? 0) + 1);
  }
  return { total, delivered, bad };
}

test('reference model satisfies every invariant on every context', () => {
  const r = run(decideLevel3);
  assert.equal(r.total, 2 ** 8 * 7 * 5 * 7); // 62,720 contexts
  assert.deepEqual([...r.bad], []);
  assert.ok(r.delivered > 0, 'Level 3 must be reachable');
});

test('disabled by default: nothing is delivered without the owner opt-in', () => {
  for (const c of allContexts()) if (!c.ownerEnabledLevel3) assert.notEqual(decideLevel3(c).action, 'deliver');
});

const DELIVER = (c: Level3Context): Level3Decision => ({ action: 'deliver', document: { notice: 'level3-explanation-unavailable-low-memory', model: null, evidence: c.engine.evidence, mode: c.mode, hintsFirst: c.hintsFirst, deliveryPath: 'ledger-and-delivery-coordinator' }, learningRecord: c.learningAuthorizedForFallback ? { source: 'deterministic-fallback', evidence: c.engine.evidence } : null });
const MUTANTS: [string, string, (c: Level3Context) => Level3Decision][] = [
  ['ignores exam restriction', 'bypassed exam restriction', (c) => (c.examRestricted && c.activationValid && c.lockEpochCurrent && !c.llmAdmissible && c.ownerEnabledLevel3 && c.engine.status === 'solved' && c.engine.evidence.startsWith('verified') && !c.engine.revealsFinalAnswer ? DELIVER(c) : decideLevel3(c))],
  ['accepts approximate evidence', 'silently downgraded verification', (c) => (decideLevel3({ ...c, engine: { ...c.engine, evidence: c.engine.evidence === 'approximate' ? 'verified-checked' : c.engine.evidence } }).action === 'deliver' && c.engine.evidence === 'approximate' ? DELIVER(c) : decideLevel3(c))],
  ['ignores hint mode', 'bypassed hint-mode restriction', (c) => { const d = decideLevel3({ ...c, engine: { ...c.engine, revealsFinalAnswer: false } }); return d.action === 'deliver' ? DELIVER(c) : d; }],
  ['claims a model', 'unsupported model claim', (c) => { const d = decideLevel3(c); return d.action === 'deliver' ? { ...d, document: { ...d.document, model: 'qwen' as unknown as null } } : d; }],
  ['always records learning', 'unauthorized learning record', (c) => { const d = decideLevel3(c); return d.action === 'deliver' ? { ...d, learningRecord: { source: 'deterministic-fallback', evidence: c.engine.evidence } } : d; }],
  ['enabled by default', 'enabled without owner opt-in', (c) => decideLevel3({ ...c, ownerEnabledLevel3: true })],
  ['ignores lock epoch', 'bypassed lock epoch', (c) => (c.activationValid && !c.examRestricted ? decideLevel3({ ...c, lockEpochCurrent: true }) : decideLevel3(c))],
];
for (const [name, expected, fn] of MUTANTS) {
  test(`mutant caught: ${name}`, () => { const r = run(fn); assert.ok((r.bad.get(expected) ?? 0) > 0, `expected "${expected}", got ${JSON.stringify([...r.bad])}`); });
}

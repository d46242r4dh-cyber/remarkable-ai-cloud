// Agent 11 research tests (EXPERIMENTAL prototypes, synthetic data). PART P items 6-10.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyLine, decideEqualsAssistance, CURRENT_EQUALS_POLICY, type EqualsPolicyContext } from '../../../prototypes/agent11/equalsClassifier.ts';
import { SymbolTable } from '../../../prototypes/agent11/variables.ts';
import { buildGraph, evaluateAll, proposeRecalculation, decideRecalculation, CURRENT_POLICY_DEFAULTS, GRAPH_LIMITS, type RecalculationPolicyContext } from '../../../prototypes/agent11/dependencyGraph.ts';
import { parseExpression, parseUnit, sameDim } from '../../../prototypes/agent11/expression.ts';
import { PrototypeError } from '../../../prototypes/agent11/common.ts';
import { NB_BIO, NB_PHYS, NEWTON_PAGE_AFTER, NEWTON_PAGE_BEFORE, line } from '../../fixtures/agent11/syntheticNotebooks.ts';

const cat = (content: string, confidence = 0.95) => classifyLine({ content, confidence }).category;

describe('F12 prototype: equals-sign classification (recognition only)', () => {
  test('categories', () => {
    assert.equal(cat('3 + 4 ='), 'trailing-complete');
    assert.equal(cat('\\frac{1}{2} + \\frac{1}{3} ='), 'trailing-complete');
    assert.equal(cat('6.02e23 * 2 ='), 'trailing-complete');
    assert.equal(cat('(2 + 5 ='), 'trailing-incomplete');
    assert.equal(cat('3 + ='), 'trailing-incomplete');
    assert.equal(cat('m = 5 kg'), 'assignment');
    assert.equal(cat('F = ma'), 'assignment');
    assert.equal(cat('2x + 3 = 7'), 'equation');
    assert.equal(cat('= 4 + 3'), 'intermediate-step');
    assert.equal(cat('2 + 3 = 5 = 10/2'), 'chain');
    assert.equal(cat('x = ?'), 'query');
    assert.equal(cat('v ='), 'query');
    assert.equal(cat('x + 2'), 'no-equals');
    assert.equal(cat('3 + 4 =', 0.7), 'ambiguous');
    assert.equal(classifyLine({ content: '3 + 4 =', confidence: 0.99, equalsAlternatives: ['=', '-'] }).category, 'ambiguous');
  });

  test('classification never activates', () => {
    for (const s of ['3 + 4 =', 'x = ?', 'ANSWER', '1+1=']) assert.equal(classifyLine({ content: s, confidence: 1 }).activates, false);
  });

  test('authorization: current policy needs ANSWER; "=" alone never assists', () => {
    const c = classifyLine({ content: '3 + 4 =', confidence: 0.99 });
    const base: EqualsPolicyContext = { explicitAnswerActivation: false, ...CURRENT_EQUALS_POLICY, locked: false, examMode: false, recognitionComplete: true, ledgerKeyReserved: true };
    const d = decideEqualsAssistance(c, base);
    assert.equal(d.assist, false);
    assert.deepEqual(decideEqualsAssistance(c, { ...base, explicitAnswerActivation: true }), { assist: true, via: 'answer-command' });
    // Enabling the preference without owner approval is still refused.
    assert.equal(decideEqualsAssistance(c, { ...base, autoEqualsEnabled: true }).assist, false);
    // Lock, exam, incomplete recognition and missing ledger reservation always refuse, even with ANSWER.
    for (const k of ['locked', 'examMode'] as const) assert.equal(decideEqualsAssistance(c, { ...base, explicitAnswerActivation: true, [k]: true }).assist, false);
    assert.equal(decideEqualsAssistance(c, { ...base, explicitAnswerActivation: true, recognitionComplete: false }).assist, false);
    assert.equal(decideEqualsAssistance(c, { ...base, explicitAnswerActivation: true, ledgerKeyReserved: false }).assist, false);
    // Hypothetical future opt-in mode: only trailing-complete lines would qualify.
    const future = { ...base, autoEqualsEnabled: true, ownerApprovedAutomaticMode: true };
    assert.equal(decideEqualsAssistance(c, future).assist, true);
    assert.equal(decideEqualsAssistance(classifyLine({ content: '2x + 3 = 7', confidence: 0.99 }), future).assist, false);
  });
});

describe('F14 prototype: scoped variables with provenance', () => {
  test('m, a, F = ma are related; ma read as m·a with a visible note', () => {
    const t = SymbolTable.build(NB_PHYS, NEWTON_PAGE_BEFORE);
    const F = t.lookup('F', 0)!;
    assert.equal(F.statement.kind, 'formula');
    assert.deepEqual(F.statement.dependsOn, ['a', 'm']);
    assert.ok(F.statement.notes.some((n) => n.includes('product')));
    assert.equal(t.statedResults(0)[0]!.statement.line.content, 'F = 15 N');
    assert.equal(t.issues.length, 0);
  });

  test('units parse to SI dimensions', () => {
    assert.ok(sameDim(parseUnit('m/s²')!.dim, [0, 1, -2, 0, 0]));
    assert.ok(sameDim(parseUnit('N')!.dim, parseUnit('kg*m/s^2')!.dim));
    assert.equal(parseUnit('furlong'), null);
  });

  test('Greek letters and subscripts', () => {
    const t = SymbolTable.build(NB_PHYS, [line(0, 1, 'v_0 = 2 m/s'), line(0, 2, 'ω = 3'), line(0, 3, 'v = v_0 + ω')]);
    assert.deepEqual(t.lookup('v', 0)!.statement.dependsOn, ['omega', 'v_0']);
  });

  test('page scope: definitions do not leak to other pages; notebook scope opts in', () => {
    const lines = [line(0, 1, 'g = 9.8 m/s^2'), line(1, 1, 'W = m g')];
    const pageScoped = SymbolTable.build(NB_PHYS, lines, 'page');
    assert.equal(pageScoped.lookup('g', 1), null);
    assert.ok(pageScoped.issues.some((i) => i.kind === 'undefined-reference' && i.symbol === 'g'));
    const nbScoped = SymbolTable.build(NB_PHYS, lines, 'notebook');
    assert.equal(nbScoped.lookup('g', 1)!.statement.line.pageIndex, 0);
  });

  test('no forward references and no cross-notebook lines', () => {
    const t = SymbolTable.build(NB_PHYS, [line(0, 1, 'F = m a'), line(0, 2, 'm = 2 kg'), line(0, 3, 'a = 1 m/s^2')]);
    assert.ok(t.issues.some((i) => i.kind === 'undefined-reference' && i.symbol === 'm'));
    assert.throws(() => SymbolTable.build(NB_PHYS, [line(0, 1, 'm = 1 kg', 0.9, NB_BIO)]), PrototypeError);
  });

  test('conflicting redefinition is flagged (latest-wins not assumed); explicit correction is not', () => {
    const t = SymbolTable.build(NB_PHYS, [line(0, 1, 'm = 5 kg'), line(0, 2, 'm = 6 kg')]);
    assert.ok(t.hasConflict('m'));
    assert.equal(t.history('m', 0).length, 2);
    const c = SymbolTable.build(NB_PHYS, [line(0, 1, 'm = 5 kg'), line(0, 2, 'correction: m = 6 kg')]);
    assert.equal(c.hasConflict('m'), false);
  });

  test('uncertain recognition is flagged and blocks evaluation', () => {
    const t = SymbolTable.build(NB_PHYS, [line(0, 1, 'm = 5 kg', 0.4), line(0, 2, 'a = 2 m/s^2'), line(0, 3, 'F = m a')]);
    assert.ok(t.issues.some((i) => i.kind === 'uncertain'));
    const r = evaluateAll(buildGraph(t, 0), t);
    assert.equal(r.get('m')!.status, 'blocked-uncertain');
    assert.equal(r.get('F')!.status, 'error');
  });

  test('parser bounds', () => {
    assert.throws(() => parseExpression('('.repeat(30) + '1' + ')'.repeat(30)), PrototypeError);
    assert.throws(() => parseExpression('1+'.repeat(200) + '1'), PrototypeError);
    assert.throws(() => parseExpression('2 $ 3'), PrototypeError);
  });
});

describe('F16 prototype: dependency graph and bounded recalculation', () => {
  test('evaluates F = ma = 15 N in SI units', () => {
    const t = SymbolTable.build(NB_PHYS, NEWTON_PAGE_BEFORE);
    const g = buildGraph(t, 0);
    assert.deepEqual(g.order, ['a', 'm', 'F'].sort().filter((s) => s !== 'F').concat('F'));
    const F = evaluateAll(g, t).get('F')!;
    assert.equal(F.status, 'ok');
    assert.equal(F.value!.value, 15);
    assert.ok(sameDim(F.value!.dim, [1, 1, -2, 0, 0]));
  });

  test('changing m recalculates only dependents and marks the written result stale', () => {
    const before = SymbolTable.build(NB_PHYS, NEWTON_PAGE_BEFORE);
    const after = SymbolTable.build(NB_PHYS, NEWTON_PAGE_AFTER);
    const p = proposeRecalculation(before, after, 0);
    assert.deepEqual(p.changed, ['m']);
    assert.deepEqual(p.recomputed, ['m', 'F']);
    assert.equal(p.results.find((r) => r.symbol === 'F')!.value!.value, 24);
    assert.equal(p.staleResults[0]!.status, 'stale');
    assert.equal(p.staleResults[0]!.written!.value, 15);
    assert.equal(p.delivered, false);
    // Unchanged page: written result consistent, nothing recomputed.
    const same = proposeRecalculation(before, before, 0);
    assert.deepEqual(same.recomputed, []);
    assert.equal(same.staleResults[0]!.status, 'consistent');
  });

  test('circular dependencies are detected and block only the affected nodes', () => {
    const t = SymbolTable.build(NB_PHYS, [line(0, 1, 'x = 2'), line(0, 2, 'p = q + 1'), line(0, 3, 'q = p + 1'), line(0, 4, 'r = 2 p'), line(0, 5, 'y = 3 x')]);
    const g = buildGraph(t, 0);
    assert.deepEqual(g.cycles, [['p', 'q']]);
    assert.deepEqual(g.blocked, ['p', 'q', 'r']);
    const res = evaluateAll(g, t);
    assert.equal(res.get('y')!.value!.value, 6);
    assert.equal(res.get('r')!.status, 'blocked-cycle');
  });

  test('unit inconsistency is reported, not guessed', () => {
    const t = SymbolTable.build(NB_PHYS, [line(0, 1, 'm = 2 kg'), line(0, 2, 'v = 3 m/s'), line(0, 3, 'z = m + v')]);
    const z = evaluateAll(buildGraph(t, 0), t).get('z')!;
    assert.equal(z.status, 'error');
    assert.match(z.detail!, /cannot add/);
  });

  test('recalculation is bounded by a node budget', () => {
    const lines = [line(0, 0, 'x_0 = 1')];
    for (let i = 1; i <= GRAPH_LIMITS.maxRecalcNodes + 10; i++) lines.push(line(0, i, `x_${i} = x_${i - 1} + 1`));
    const changedLines = [line(0, 0, 'x_0 = 2'), ...lines.slice(1)];
    const p = proposeRecalculation(SymbolTable.build(NB_PHYS, lines), SymbolTable.build(NB_PHYS, changedLines), 0);
    assert.equal(p.budgetExhausted, true);
    assert.equal(p.recomputed.length, GRAPH_LIMITS.maxRecalcNodes);
    assert.ok(p.results.some((r) => r.status === 'not-recomputed-budget'));
  });

  test('delivery decision: refused under current policy; every safeguard is independent', () => {
    const p = proposeRecalculation(SymbolTable.build(NB_PHYS, NEWTON_PAGE_BEFORE), SymbolTable.build(NB_PHYS, NEWTON_PAGE_AFTER), 0);
    const ok: RecalculationPolicyContext = { ...CURRENT_POLICY_DEFAULTS, explicitActivation: false, locked: false, examMode: false, lockEpochAtDetection: 3, lockEpochNow: 3, recognitionComplete: true, uncertainInputs: false, ledgerKeyReserved: true, withinResourceBudget: true };
    assert.equal(decideRecalculation(p, ok).allowed, false);
    assert.deepEqual(decideRecalculation(p, { ...ok, explicitActivation: true }), { allowed: true, via: 'explicit-activation' });
    const blockers: Partial<RecalculationPolicyContext>[] = [{ locked: true }, { examMode: true }, { lockEpochNow: 4 }, { recognitionComplete: false }, { uncertainInputs: true }, { ledgerKeyReserved: false }, { withinResourceBudget: false }];
    for (const b of blockers) assert.equal(decideRecalculation(p, { ...ok, explicitActivation: true, ...b }).allowed, false, JSON.stringify(b));
    assert.equal(decideRecalculation(p, { ...ok, autoRecalculateEnabled: true }).allowed, false, 'preference alone is not enough');
  });
});

// Agent 11 F11.3 PARTS E, F, G tests (EXPERIMENTAL prototypes; synthetic data only).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeVariablesV3, classifyDerivation, decideEqualsV3, normalizeNotationV3, type EqualsLineV3 } from '../../../prototypes/agent11/mathIntelligenceV3.ts';
import { RecalculationWorkflowV3, type Context3 } from '../../../prototypes/agent11/recalcV3.ts';
import { buildVariableReport, type VarLine } from '../../../prototypes/agent11/variableIntelligence.ts';

let n = 0;
const L = (content: string, page = 0, extra: Partial<VarLine> = {}): VarLine => ({ id: `ln_${++n}`, notebook: 'nb_syn', pageIndex: page, line: n, content, confidence: 0.95, ...extra });
const NB = 'nb_syn';

describe('F14 v3: notation', () => {
  test('scientific notation in ×10^n, \\times 10^{n} and x 10^n forms', () => {
    const a = analyzeVariablesV3(NB, [L('c = 3.0 \\times 10^8 m/s'), L('c_1 = 3.0 × 10^{8} m/s'), L('N_A = 6.02 x 10^23'), L('q = 1.6 × 10^{-19}')]);
    const v = (s: string): number | null => a.base.entries.find((e) => e.symbol === s)?.value ?? null;
    assert.equal(v('c'), 3e8); assert.equal(v('c_1'), 3e8); assert.equal(v('N_A'), 6.02e23); assert.equal(v('q'), 1.6e-19);
    // v2 alone misread the unit as variables (preserved behaviour, recorded as the reason for v3)
    assert.ok(buildVariableReport(NB, [L('c = 3.0 \\times 10^8 m/s')]).entries.some((e) => e.status === 'missing'));
  });
  test('Greek with subscripts, Δ-quantities, Hz, π (disclosed) and coefficient products', () => {
    const a = analyzeVariablesV3(NB, [L('θ_0 = 0.5'), L('\\Delta t = 2 s'), L('f = 50 Hz'), L('ω = 2 π f')], { target: 'omega' });
    assert.ok(a.base.entries.some((e) => e.symbol === 'theta_0' && e.value === 0.5));
    assert.ok(a.base.entries.some((e) => e.symbol === 'Delta_t' && e.value === 2));
    assert.ok(Math.abs(a.target!.value! - 100 * Math.PI) < 1e-9);
    assert.ok(a.target!.disclosures.some((d) => d.startsWith('pi used as the built-in constant')));
  });
  test('every input line is accounted for; vectors are reported, never silently dropped or evaluated', () => {
    const lines = [L('\\vec{F} = 5 N'), L('F_x = 3 N'), L('m = 2 kg'), L('a = F_x / m'), L('Note the force acts along x'), L('b = 1', 0, { struck: true })];
    const a = analyzeVariablesV3(NB, lines, { target: 'a' });
    assert.equal(a.accounting.length, lines.length);
    assert.deepEqual(a.accounting.map((x) => x.disposition), ['unsupported-notation', 'used', 'used', 'used', 'prose', 'struck']);
    assert.equal(a.target!.value, 1.5);                                         // unrelated vector does not block
    const b = analyzeVariablesV3(NB, [L('\\vec{F} = 5 N'), L('m = 2 kg'), L('a = F / m')], { target: 'a' });
    assert.equal(b.target!.usable, false);                                      // dependent on the vector: blocked
    assert.equal(normalizeNotationV3(L('\\hat{n} = 1')).unsupported !== null, true);
  });
  test('letter+digit tokens: a left-side x0 is a subscript; a right-side c2 is a clarification', () => {
    const a = analyzeVariablesV3(NB, [L('x0 = 3 m'), L('m = 2 kg'), L('c = 3 m/s'), L('E = m c2')], { target: 'E' });
    assert.ok(a.base.entries.some((e) => e.symbol === 'x_0'));
    assert.ok(a.clarifications.some((c) => c.kind === 'ambiguous-token' && c.symbol === 'c2' && c.question.includes('c^2')));
    assert.equal(a.target!.usable, false);
  });
});

describe('F14 v3: definitions, conflicts, systems, domains', () => {
  test('conflicting definitions list every candidate and choose none', () => {
    const a = analyzeVariablesV3(NB, [L('m = 2 kg'), L('m = 4 kg', 1), L('a = 3 m/s^2'), L('F = m a')], { target: 'F' });
    const c = a.clarifications.find((x) => x.kind === 'conflicting-definitions')!;
    assert.deepEqual(c.candidates.map((k) => k.value).sort(), [2, 4]);
    assert.ok(c.candidates.every((k) => k.lineId.startsWith('ln_')));
    assert.equal(a.target!.value, null);
    assert.ok(a.target!.blockedBy.includes('conflicting-definitions:m'));
  });
  test('an explicit written correction resolves the conflict', () => {
    const a = analyzeVariablesV3(NB, [L('m = 2 kg'), L('a = 3 m/s^2'), L('F = m a'), L('correction: m = 5 kg')], { target: 'F' });
    assert.equal(a.target!.value, 15);
  });
  test('simultaneous equations are a system, not conflicting or missing definitions (R9-X02)', () => {
    const a = analyzeVariablesV3(NB, [L('x + y = 10'), L('x - y = 2')], { target: 'x' });
    assert.deepEqual(a.systems[0]?.unknowns, ['x', 'y']);
    assert.ok(!a.clarifications.some((c) => c.kind === 'conflicting-definitions' || c.kind === 'missing-value'));
    assert.ok(a.target!.blockedBy.some((b) => b.startsWith('equation-system')));
  });
  test('cross-page definitions carry provenance; missing values and cycles become clarifications', () => {
    const a = analyzeVariablesV3(NB, [L('m = 2 kg', 0), L('F = m g', 2)], { target: 'F' });
    assert.ok(a.clarifications.some((c) => c.kind === 'missing-value' && c.symbol === 'g'));
    const e = a.base.entries.find((x) => x.symbol === 'm')!;
    assert.equal(e.provenance[0]!.pageIndex, 0);
    const b = analyzeVariablesV3(NB, [L('a = b + 1'), L('b = a - 1')], { target: 'a' });
    assert.ok(b.clarifications.some((c) => c.kind === 'circular'));
    assert.equal(b.target!.usable, false);
  });
  test('domain restrictions are checked against values', () => {
    const a = analyzeVariablesV3(NB, [L('p = 1.4'), L('0 < p <= 1'), L('x = 2'), L('x > 0'), L('y = 0'), L('y \\neq 0')]);
    assert.deepEqual([...a.domainViolations].sort(), ['p', 'y']);
    assert.equal(a.accounting.filter((x) => x.disposition === 'domain-declaration').length, 3);
  });
  test('dimensional inconsistency blocks the target', () => {
    const a = analyzeVariablesV3(NB, [L('m = 2 kg'), L('v = 3 m/s'), L('P = m v + m')], { target: 'P' });
    assert.equal(a.target!.usable, false);
  });
});

describe('F14 v3: material vs non-material uncertainty', () => {
  test('a reading that changes the target is material and blocks it', () => {
    const a = analyzeVariablesV3(NB, [L('m = 2 kg'), L('a = 3 m/s^2', 0, { confidence: 0.5, alternatives: [{ content: 'a = 8 m/s^2', confidence: 0.3 }] }), L('F = m a')], { target: 'F' });
    assert.equal(a.uncertainties[0]!.materiality, 'material');
    assert.deepEqual(a.uncertainties[0]!.readings.map((r) => r.targetValue), [6, 16]);
    assert.equal(a.target!.value, null);
    assert.ok(a.clarifications.some((c) => c.kind === 'material-uncertainty'));
  });
  test('uncertainty the target does not depend on is non-material', () => {
    const a = analyzeVariablesV3(NB, [L('m = 2 kg'), L('a = 3 m/s^2'), L('F = m a'), L('k = 5', 0, { confidence: 0.5, alternatives: [{ content: 'k = 6', confidence: 0.3 }] })], { target: 'F' });
    assert.equal(a.uncertainties[0]!.materiality, 'non-material');
    assert.equal(a.target!.value, 6);
  });
  test('readings that all give the same result are non-material, used only with a disclosure', () => {
    const a = analyzeVariablesV3(NB, [L('m = 2 kg'), L('a = 3 m/s^2', 0, { confidence: 0.5, alternatives: [{ content: 'a = 3.0 m/s^2', confidence: 0.4 }] }), L('F = m a')], { target: 'F' });
    assert.equal(a.target!.value, 6);
    assert.equal(a.target!.disclosures.length, 1);
  });
  test('without a target, uncertainty is treated as material', () => {
    const a = analyzeVariablesV3(NB, [L('a = 3', 0, { confidence: 0.5, alternatives: [{ content: 'a = 8', confidence: 0.3 }] })]);
    assert.equal(a.uncertainties[0]!.materiality, 'unknown');
    assert.equal(a.authorizesAnswer, false);
  });
});

describe('F12 v3: equals detection', () => {
  const E = (lineId: string, content: string, origin: EqualsLineV3['origin'] = 'handwritten', inkEpoch = 3): EqualsLineV3 => ({ lineId, content, confidence: 0.95, origin, inkEpoch });
  const AUTO = { explicitAnswerActivation: false, autoEqualsEnabled: true, ownerApprovedAutomaticMode: true, locked: false, examMode: false, lockEpochAtDetection: 3, lockEpochNow: 3, recognitionComplete: true, ledgerKeyReserved: true, activationEpoch: 3 };
  test('multi-line derivations group continuation lines and detect a trailing equals', () => {
    const d = classifyDerivation([E('a', 'x^2 - 5x + 6 = 0'), E('b', '= (x-2)(x-3)'), E('c', 'z = 4 \\cdot 7'), E('d', '=')]);
    assert.deepEqual(d.map((x) => x.lineIds), [['a', 'b'], ['c', 'd']]);
    assert.deepEqual(d.map((x) => x.trailingEquals), [false, true]);
    assert.ok(d.every((x) => x.steps.every((s) => s.classification.activates === false)));
  });
  test('under the current policy nothing but ANSWER authorizes', () => {
    const r = decideEqualsV3(E('p', '3 + 4 ='), { ...AUTO, autoEqualsEnabled: false, ownerApprovedAutomaticMode: false });
    assert.equal(r.decision.assist, false);
    const ans = decideEqualsV3(E('p', '3 + 4 ='), { ...AUTO, autoEqualsEnabled: false, ownerApprovedAutomaticMode: false, explicitAnswerActivation: true });
    assert.deepEqual(ans.decision, { assist: true, activationKind: 'ANSWER', ledgerNamespace: 'answer' });
  });
  test('printed, imported and generated expressions are recognized but never the request, even with ANSWER', () => {
    for (const o of ['printed', 'imported', 'generated'] as const) {
      const r = decideEqualsV3(E('q', '3 + 4 =', o), { ...AUTO, explicitAnswerActivation: true });
      assert.equal(r.recognizedAs, 'trailing-complete');
      assert.equal(r.requestEligible, false);
      assert.equal(r.decision.assist, false);
    }
  });
  test('historical ink is never eligible for automatic help (even in a hypothetical approved automatic mode)', () => {
    const r = decideEqualsV3(E('s', '3 + 4 =', 'handwritten', 1), AUTO);
    assert.equal(r.decision.assist, false);
    assert.ok(r.reasons.some((x) => x.startsWith('historical')));
  });
  test('comparisons, approximations, chemical equations, struck and repeated equals are never automatic', () => {
    for (const c of ['x < 3', 'pi ≈ 3.14', '2H2 + O2 → 2H2O', '3 + 4 = =']) assert.equal(decideEqualsV3(E('t', c), AUTO).decision.assist, false, c);
    assert.equal(decideEqualsV3({ ...E('u', '3 + 4 ='), struck: true }, AUTO).decision.assist, false);
  });
});

describe('F16 v3: recalculation bound to proposal, relevant source revision and activation epoch', () => {
  const base = (): VarLine[] => [
    { id: 'l_m', notebook: NB, pageIndex: 0, line: 1, content: 'm = 2 kg', confidence: 0.95 },
    { id: 'l_a', notebook: NB, pageIndex: 0, line: 2, content: 'a = 3 m/s^2', confidence: 0.95 },
    { id: 'l_F', notebook: NB, pageIndex: 1, line: 1, content: 'F = m a', confidence: 0.95 },
    { id: 'l_p', notebook: NB, pageIndex: 1, line: 2, content: 'p = m v', confidence: 0.95 },
    { id: 'l_v', notebook: NB, pageIndex: 1, line: 3, content: 'v = 4 m/s', confidence: 0.95 },
    { id: 'l_Fw', notebook: NB, pageIndex: 1, line: 4, content: 'F = 6 N', confidence: 0.95 },
    { id: 'l_z', notebook: NB, pageIndex: 2, line: 1, content: 'z = 9', confidence: 0.95 },
  ];
  const edit = (ls: VarLine[], id: string, content: string): VarLine[] => ls.map((l) => (l.id === id ? { ...l, content } : l));
  const ctx = (live: VarLine[], over: Partial<Context3> = {}): Context3 => ({ locked: false, examMode: false, activationEpoch: 7, now: 1_000, liveLines: live, ...over });
  const approval = (p: { id: string; sourceRevision: string }) => ({ proposalId: p.id, sourceRevision: p.sourceRevision, activationEpoch: 7, approvedBy: 'owner' as const, channel: 'bridge-ui' as const });
  const flow = (): { w: RecalculationWorkflowV3; after: VarLine[]; id: string; rev: string } => {
    const w = new RecalculationWorkflowV3();
    const after = edit(base(), 'l_m', 'm = 3 kg');
    const r = w.propose(base(), after, ctx(after));
    assert.ok(r.ok);
    return { w, after, id: r.value.id, rev: r.value.sourceRevision };
  };

  test('a changed value recomputes every dependent across pages and lists invalidated written results', () => {
    const { w, id } = flow();
    const p = w.get(id)!;
    assert.deepEqual(p.changes, [{ symbol: 'm', kind: 'value-changed', before: 'm = 2 kg', after: 'm = 3 kg' }]);
    assert.deepEqual(p.affected.map((x) => [x.symbol, x.status, x.before, x.after]), [['F', 'recomputed', 6, 9], ['p', 'recomputed', 8, 12]]);
    assert.deepEqual(p.invalidated, [{ symbol: 'F', lineId: 'l_Fw' }]);             // the written "F = 6 N" is stale, not overwritten
    assert.ok(!p.relevantSources.some((s) => s.lineId === 'l_z'));               // unrelated line is not a source
    assert.ok(['l_m', 'l_a', 'l_F', 'l_p', 'l_v'].every((id) => p.relevantSources.some((s) => s.lineId === id)));
  });
  test('changed units, corrected definitions, changed assumptions and removals are classified', () => {
    const w = new RecalculationWorkflowV3();
    const u = edit(base(), 'l_m', 'm = 2 g');
    const r1 = w.propose(base(), u, ctx(u));
    assert.ok(r1.ok);
    assert.equal(r1.value.changes[0]!.kind, 'unit-changed');
    assert.ok(Math.abs(r1.value.affected.find((x) => x.symbol === 'F')!.after! - 0.006) < 1e-12);
    const c = [...base(), { id: 'l_c', notebook: NB, pageIndex: 2, line: 2, content: 'correction: a = 4 m/s^2', confidence: 0.95 }];
    const r2 = new RecalculationWorkflowV3().propose(base(), c, ctx(c));
    assert.ok(r2.ok && r2.value.changes.some((x) => x.symbol === 'a' && x.kind === 'definition-corrected'));
    const d = [...base(), { id: 'l_d', notebook: NB, pageIndex: 2, line: 3, content: 'm < 1', confidence: 0.95 }];
    const r3 = new RecalculationWorkflowV3().propose(base(), d, ctx(d));
    assert.ok(r3.ok && r3.value.changes.some((x) => x.kind === 'assumption-changed') && r3.value.affected.some((x) => x.status === 'blocked'));
    const rm = base().filter((l) => l.id !== 'l_a');
    const r4 = new RecalculationWorkflowV3().propose(base(), rm, ctx(rm));
    assert.ok(r4.ok && r4.value.changes.some((x) => x.kind === 'definition-removed') && r4.value.affected.find((x) => x.symbol === 'F')?.status === 'blocked');
  });
  test('circular and missing dependencies are blocked, never delivered', () => {
    const cyc = edit(base(), 'l_a', 'a = F / m');
    const r = new RecalculationWorkflowV3().propose(base(), cyc, ctx(cyc));
    assert.ok(r.ok && r.value.affected.every((x) => x.symbol !== 'F' || x.status === 'blocked'));
  });
  test('happy path needs preview + bound owner approval; delivery is a plan for a new copy', () => {
    const { w, after, id, rev } = flow();
    assert.equal(w.approve(approval({ id, sourceRevision: rev }), ctx(after)).ok, false);   // preview first
    assert.ok(w.preview(id, ctx(after)).ok);
    assert.equal(w.deliver(id, ctx(after)).ok, false);                                       // no approval → no delivery
    assert.ok(w.approve(approval({ id, sourceRevision: rev }), ctx(after)).ok);
    const d = w.deliver(id, ctx(after));
    assert.ok(d.ok);
    assert.equal(d.value.modifiesOriginal, false);
    assert.equal(d.value.target, 'new-document');
    assert.deepEqual([...d.value.items].sort(), ['F', 'p']);
    assert.deepEqual(w.deliver(id, ctx(after)), { ok: false, code: 'DUPLICATE', reasons: ['ALREADY_DELIVERED'] });
  });
  test('an unrelated edit does not invalidate approval; a relevant edit does (concurrent edits)', () => {
    const { w, after, id, rev } = flow();
    w.preview(id, ctx(after));
    const unrelated = edit(after, 'l_z', 'z = 10');
    assert.ok(w.approve(approval({ id, sourceRevision: rev }), ctx(unrelated)).ok);
    const relevant = edit(unrelated, 'l_a', 'a = 5 m/s^2');
    const d = w.deliver(id, ctx(relevant));
    assert.equal(d.ok, false);
    assert.ok(!d.ok && d.reasons.includes('SOURCE_CHANGED'));
    assert.equal(w.get(id)!.state, 'superseded');
  });
  test('approval for another revision or activation epoch is refused; lock, exam lock and unlock end proposals', () => {
    const { w, after, id, rev } = flow();
    w.preview(id, ctx(after));
    assert.equal(w.approve({ ...approval({ id, sourceRevision: 'other' }) }, ctx(after)).ok, false);
    assert.equal(w.approve({ ...approval({ id, sourceRevision: rev }), activationEpoch: 6 }, ctx(after)).ok, false);
    assert.equal(w.approve(approval({ id, sourceRevision: rev }), ctx(after, { activationEpoch: 8 })).ok, false);
    const f2 = flow();
    f2.w.preview(f2.id, ctx(f2.after));
    f2.w.approve(approval({ id: f2.id, sourceRevision: f2.rev }), ctx(f2.after));
    assert.equal(f2.w.onEpochChange(2_000, 'EXAM_MODE'), 1);
    assert.equal(f2.w.deliver(f2.id, ctx(f2.after)).ok, false);
    assert.equal(new RecalculationWorkflowV3().propose(base(), f2.after, ctx(f2.after, { locked: true })).ok, false);
  });
  test('duplicate, expired and cancelled proposals', () => {
    const { w, after, id } = flow();
    const again = w.propose(base(), after, ctx(after));
    assert.ok(again.ok && again.value.id === id);                                            // open duplicate → same record
    w.cancel(id, 1_500);
    assert.equal(w.propose(base(), after, ctx(after)).ok, false);                           // terminal duplicate refused
    const f = flow();
    assert.equal(f.w.preview(f.id, ctx(f.after, { now: 1_000 + 15 * 60_000 })).ok, false);
    assert.equal(f.w.get(f.id)!.state, 'expired');
  });
  test('restart: approvals do not survive, deliveries do; a corrupt snapshot fails closed', () => {
    const { w, after, id, rev } = flow();
    w.preview(id, ctx(after));
    w.approve(approval({ id, sourceRevision: rev }), ctx(after));
    const r = RecalculationWorkflowV3.restore(w.snapshot());
    assert.equal(r.intact, true);
    assert.equal(r.workflow.get(id)!.state, 'previewed');                                  // re-approval required
    assert.equal(r.workflow.deliver(id, ctx(after)).ok, false);
    const f = flow();
    f.w.preview(f.id, ctx(f.after)); f.w.approve(approval({ id: f.id, sourceRevision: f.rev }), ctx(f.after)); f.w.deliver(f.id, ctx(f.after));
    const snap = f.w.snapshot();
    const restored = RecalculationWorkflowV3.restore(snap).workflow;
    assert.equal(restored.get(f.id)!.state, 'delivered');
    const broken = RecalculationWorkflowV3.restore(snap.slice(0, -5));
    assert.equal(broken.intact, false);
    const p = broken.workflow.propose(base(), f.after, ctx(f.after));
    assert.ok(p.ok);
    broken.workflow.preview(p.value.id, ctx(f.after));
    broken.workflow.approve(approval({ id: p.value.id, sourceRevision: p.value.sourceRevision }), ctx(f.after));
    assert.deepEqual(broken.workflow.deliver(p.value.id, ctx(f.after)), { ok: false, code: 'REFUSED', reasons: ['LEDGER_UNVERIFIED'] });
    broken.workflow.confirmLedger([`recalc-${f.id}`]);
    assert.deepEqual(broken.workflow.deliver(p.value.id, ctx(f.after)), { ok: false, code: 'DUPLICATE', reasons: ['ALREADY_DELIVERED'] });
  });
});

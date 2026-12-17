// Agent 5 (I4): reference tests for the P3, P5, P6, P7 fixtures and owner decisions D2–D7.
// Reference-model results only: they prove the specification is consistent, not that any
// production implementation complies.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { classifyNotebook, commandIdentity, ledgerKey, responseId } from '../fixtures/agent5/contracts/identity.ts';
import { evaluateExact, show, verificationOf } from '../fixtures/agent5/contracts/verification.ts';
import { authorize, GENERIC_GUIDANCE, type Protected, type Section } from '../fixtures/agent5/contracts/structuredAuthorization.ts';
import { cleanupVerdict, compactLedger, deleteAllLearningData, planPrompt, recoveryStep, suppressed, type RecordInfo } from '../fixtures/agent5/contracts/operations.ts';

const digest = (s: string) => createHash('sha256').update(s).digest('hex');
const stable = { documentId: 'doc-A', idProvenStable: true };

describe('P3 identity and D3 copied notebooks (reference)', () => {
  test('identity needs a proven-stable document id, a page id and a stroke digest', () => {
    const page = { pageId: 'pg-1', pageIndex: 0 };
    assert.match(commandIdentity(stable, page, digest('s'))!, /^[0-9a-f]{64}$/);
    assert.equal(commandIdentity({ documentId: 'doc-A', idProvenStable: false }, page, digest('s')), null, 'weak evidence = unidentified');
    assert.equal(commandIdentity({ documentId: null, idProvenStable: true }, page, digest('s')), null);
    assert.equal(commandIdentity(stable, { pageId: null, pageIndex: 0 }, digest('s')), null, 'page index alone is not stable');
    assert.equal(commandIdentity(stable, page, null), null);
  });
  test('the same strokes in a copied notebook give a different identity', () => {
    const page = { pageId: 'pg-1', pageIndex: 0 };
    assert.notEqual(commandIdentity(stable, page, digest('s')), commandIdentity({ documentId: 'doc-B', idProvenStable: true }, page, digest('s')));
  });
  test('a copied notebook is independent and needs a baseline; ambiguous identity fails closed', () => {
    const known = new Set(['doc-A']);
    assert.equal(classifyNotebook({ documentId: 'doc-B', idProvenStable: true, copiedFrom: 'doc-A' }, known), 'independent-needs-baseline');
    assert.equal(classifyNotebook({ documentId: 'doc-A', idProvenStable: true }, known), 'same-notebook');
    assert.equal(classifyNotebook({ documentId: 'doc-B', idProvenStable: false }, known), 'fail-closed-ambiguous');
    assert.equal(classifyNotebook({ documentId: '../x', idProvenStable: true }, known), 'fail-closed-ambiguous');
  });
  test('response id depends on the ledger key only and contains no name', () => {
    const k = ledgerKey('c'.repeat(64), 'ANSWER');
    assert.equal(responseId(k), responseId(k));
    assert.match(responseId(k), /^rsp_[0-9a-f]{32}$/);
    assert.notEqual(ledgerKey('c'.repeat(64), 'ANSWER'), ledgerKey('c'.repeat(64), 'LOCK'));
  });
});

describe('P5 / D6 verification kinds (reference)', () => {
  test('numeric sample agreement alone is never "fully verified"', () => {
    const v = verificationOf([{ kind: 'numerical-consistency', passed: true }]);
    assert.equal(v.label, 'numerically-consistent');
    assert.equal(v.fullyVerified, false);
  });
  test('exact arithmetic and independent symbolic checks verify; approximations do not', () => {
    assert.equal(verificationOf([{ kind: 'exact-arithmetic', passed: true }, { kind: 'domain', passed: true }]).fullyVerified, true);
    assert.equal(verificationOf([{ kind: 'independent-symbolic', passed: true }, { kind: 'units', passed: true }]).label, 'verified-symbolic');
    assert.equal(verificationOf([{ kind: 'independent-symbolic', passed: true }, { kind: 'approximate', passed: true }]).fullyVerified, false);
    assert.equal(verificationOf([{ kind: 'units', passed: true }]).label, 'unverified', 'unit checks alone do not verify a value');
    assert.equal(verificationOf([{ kind: 'exact-arithmetic', passed: true }, { kind: 'units', passed: false }]).label, 'failed');
    assert.equal(verificationOf([]).label, 'unverified');
  });
  test('D-07 reference: trailing equals is accepted and evaluated exactly', () => {
    const cases: [string, string][] = [['3/4 + 1/6 =', '11/12'], ['2 + 3 =', '5'], ['12 + 30=', '42'], ['7 - 10 =', '-3'], ['2 + 3 * 4 =', '14']];
    for (const [input, want] of cases) {
      const r = evaluateExact(input);
      assert.ok('value' in r, input);
      assert.equal(show(r.value), want, input);
      assert.equal(r.trailingEquals, true);
    }
    assert.ok('error' in evaluateExact('3 + ='));
    assert.ok('error' in evaluateExact('x = 4'));
    assert.ok('error' in evaluateExact('1/0 ='));
  });
});

describe('P6 / D5 structured authorization (reference)', () => {
  const P: Protected = { values: [{ n: 4, d: 1 }], symbols: ['x=4'] };
  const all = (d: { sections: readonly Section[] }) => JSON.stringify(d.sections);
  const sections: Section[] = [
    { role: 'concept', items: [{ field: 'text', value: 'Isolate the variable by inverse operations.', disclosure: 'none' }, { field: 'formula', value: 'a x + b = c  ⇒  x = (c − b)/a', disclosure: 'none' }] },
    { role: 'hint', items: [{ field: 'text', value: 'First subtract 3 from both sides.', disclosure: 'none' }, { field: 'equation', value: '2x = 8', disclosure: 'intermediate', intermediateId: 'step1' }] },
    { role: 'hint', items: [{ field: 'graph', value: [[4, 0], [0, -8]], disclosure: 'protected' }, { field: 'plot-label', value: 'root at x = 4', disclosure: 'protected' }] },
    { role: 'hint', items: [{ field: 'table', value: [['x', 'y'], ['4', '0']], disclosure: 'unknown' }, { field: 'diagram-label', value: 'x', disclosure: 'none' }] },
    { role: 'mistake-type', items: [{ field: 'corrected-value', value: '4', disclosure: 'protected' }, { field: 'text', value: 'A sign error when moving a term.', disclosure: 'none' }] },
    { items: [{ field: 'text', value: 'Answer: x = 4', disclosure: 'protected' }] },
    { role: 'meta', items: [{ field: 'metadata', value: 'solution=4', disclosure: 'protected' }] },
    { role: 'hint', items: [{ field: 'alternative', value: '8/2', disclosure: 'protected' }] },
  ];
  test('hint-only: every protected field (graph, plot label, table, corrected value, metadata, alternative, missing role) is withheld', () => {
    const d = authorize(sections, 'hint-only', P);
    const out = all(d);
    assert.ok(!/root|solution|Answer|"4"|\[4,0\]|8\/2|2x = 8/.test(out), out);
    assert.ok(out.includes('Isolate the variable'));
    assert.ok(out.includes('A sign error'));
    assert.equal(d.generic, false);
  });
  test('the producer classification is primary: an "unknown" item is withheld even when the screen sees nothing', () => {
    const d = authorize([{ role: 'hint', items: [{ field: 'text', value: 'Think about balance.', disclosure: 'unknown' }] }], 'hint-only', P);
    assert.equal(d.generic, true);
  });
  test('the screen is defence in depth: a mislabelled "none" item that states an equivalent value is withheld', () => {
    for (const v of ['x = 4.0', 'the value 8/2', '\\frac{8}{2}', '4 = x']) {
      const d = authorize([{ role: 'hint', items: [{ field: 'text', value: v, disclosure: 'none' }] }], 'hint-only', P);
      assert.equal(d.generic, true, v);
    }
  });
  test('numbers that merely contain the digit are not false positives', () => {
    const d = authorize([{ role: 'hint', items: [{ field: 'text', value: 'Recall 14 and 40 are not involved; subtract 3.', disclosure: 'none' }] }], 'hint-only', P);
    assert.equal(d.generic, false);
  });
  test('step mode shows an explicitly authorized intermediate value that does not disclose the final answer', () => {
    assert.ok(all(authorize(sections, 'step', P, new Set(['step1']))).includes('2x = 8'));
    assert.ok(!all(authorize(sections, 'step', P, new Set())).includes('2x = 8'), 'not authorized → withheld');
    const disclosing: Section[] = [{ role: 'step', items: [{ field: 'equation', value: 'x = 8/2', disclosure: 'intermediate', intermediateId: 's' }] }];
    assert.equal(authorize(disclosing, 'step', P, new Set(['s'])).generic, true, 'an intermediate that equals the final answer is withheld');
  });
  test('no reliable protected values → conservative generic guidance only (D-19 class)', () => {
    const d = authorize([{ role: 'hint', items: [{ field: 'text', value: 'Divide 8 by 2 to get 4.', disclosure: 'none' }] }], 'hint-only', null);
    assert.deepEqual(d.sections, [GENERIC_GUIDANCE]);
  });
  test('full authorization passes everything', () => {
    assert.equal(authorize(sections, 'full', P).sections.length, sections.length);
  });

  // I5 Part D additions.
  test('I5: scientific-notation equivalents of a protected value are withheld (D-25 class)', () => {
    const KE: Protected = { values: [{ n: 900000, d: 1 }], symbols: [] };
    for (const v of ['about 900000 J', '9.0e5 J', '9 × 10^5 J', '9.0 \\times 10^{5}\\,J', '0.9e6 J']) {
      assert.equal(authorize([{ role: 'hint', items: [{ field: 'text', value: v, disclosure: 'none' }] }], 'hint-only', KE).generic, true, v);
    }
    assert.equal(authorize([{ role: 'hint', items: [{ field: 'text', value: 'Use E = ½ m v² with v = 30 m/s.', disclosure: 'none' }] }], 'hint-only', KE).generic, false);
  });
  test('I5: a protected value that also occurs in the question is still protected (D-28 class); the result stays non-empty', () => {
    const P3: Protected = { values: [{ n: 3, d: 1 }], symbols: ['x=3'] }; // Solve x + 3 = 6
    const d = authorize([{ role: 'hint', items: [{ field: 'text', value: 'Subtract 3 from both sides; then x is 3.', disclosure: 'none' }] }], 'hint-only', P3);
    assert.equal(d.generic, true, 'conservative: the item is withheld');
    assert.deepEqual(d.sections, [GENERIC_GUIDANCE], 'useful generic guidance, never silence');
  });
  test('I5: tables and metadata are never hint fields, whatever their classification', () => {
    for (const field of ['table', 'metadata'] as const) {
      const d = authorize([{ role: 'hint', items: [{ field, value: field === 'table' ? [['x', 'y'], ['1', '2']] : 'mode=hint', disclosure: 'none' }] }], 'hint-only', P);
      assert.equal(d.generic, true, field);
    }
  });
  test('I5: indirect hints are excluded by classification, not by text matching', () => {
    const indirect = { field: 'text' as const, value: 'The answer is one less than five.' };
    // The screen alone does not see it (documented limitation) …
    assert.equal(authorize([{ role: 'hint', items: [{ ...indirect, disclosure: 'none' }] }], 'hint-only', P).generic, false);
    // … so free model text carries disclosure 'unknown' unless the producer classified it, and is withheld.
    assert.equal(authorize([{ role: 'hint', items: [{ ...indirect, disclosure: 'unknown' }] }], 'hint-only', P).generic, true);
  });
  test('I5: conversation memory may hold only authorized output', () => {
    const remember = (d: { sections: readonly Section[] }) => d.sections.flatMap((s) => s.items.map((i) => String(i.value))).join('\n');
    const mem = remember(authorize(sections, 'hint-only', P));
    assert.ok(!/x = 4|solution|\b4\b/.test(mem), mem);
    assert.ok(mem.length > 0);
  });
  test('I5: authorize never returns an empty response at any level', () => {
    const inputs: Section[][] = [[], sections, [{ items: [] }], [{ role: 'answer', items: [{ field: 'text', value: 'x = 4', disclosure: 'protected' }] }]];
    for (const level of ['hint-only', 'step'] as const) {
      for (const input of inputs) for (const p of [P, null]) {
        const d = authorize(input, level, p);
        assert.ok(d.sections.length > 0 && d.sections.every((s) => s.items.length > 0), `${level} ${JSON.stringify(input).slice(0, 60)}`);
      }
    }
  });
});

describe('P7 context budget (reference)', () => {
  const parts = [
    { kind: 'system' as const, tokens: 200, id: 'sys' }, { kind: 'question' as const, tokens: 100, id: 'q' },
    { kind: 'required-context' as const, tokens: 100, id: 'ctx' },
    { kind: 'history' as const, tokens: 300, id: 'h-old' }, { kind: 'history' as const, tokens: 300, id: 'h-new' },
    { kind: 'earlier-pages' as const, tokens: 400, id: 'pg' }, { kind: 'course-material' as const, tokens: 300, id: 'cm' },
  ];
  test('output is reserved first; essential parts are never trimmed; oldest history is trimmed first', () => {
    const p = planPrompt(parts, 1500, 500);
    assert.equal(p.status, 'ok');
    if (p.status !== 'ok') return;
    for (const id of ['sys', 'q', 'ctx']) assert.ok(p.kept.includes(id));
    assert.ok(p.used <= 1000);
    assert.ok(p.trimmed.includes('h-old'));
    assert.ok(p.trimmed.indexOf('h-old') >= 0 && !p.trimmed.includes('cm'));
  });
  test('too small a window fails explicitly instead of losing the question', () => {
    const p = planPrompt(parts, 600, 300);
    assert.equal(p.status, 'insufficient-context');
  });
  test('no fixed window: any configured size is accepted', () => {
    for (const n of [2048, 4096, 8192, 32768]) assert.equal(planPrompt(parts, n, 512).status, 'ok');
  });
});

describe('D2 / D7 retention and cleanup (reference)', () => {
  const r = (x: Partial<RecordInfo> & Pick<RecordInfo, 'cls'>): RecordInfo => ({ ageDays: 1000, ...x });
  test('no record is ever deleted automatically; the strongest verdict is an owner-requested cleanup', () => {
    const verdicts = (['original-notebook', 'notebook-snapshot', 'response-content', 'response-metadata', 'activation-identity', 'unlock-baseline', 'operational-security', 'learning-data', 'study-material', 'delivery-evidence', 'lock-state'] as const)
      .map((cls) => cleanupVerdict(r({ cls })));
    assert.ok(!verdicts.includes('auto-delete' as never));
  });
  test('protected classes: notebooks and lock state never; unresolved delivery and active responses kept', () => {
    assert.equal(cleanupVerdict(r({ cls: 'original-notebook' })), 'never');
    assert.equal(cleanupVerdict(r({ cls: 'lock-state' })), 'never');
    assert.equal(cleanupVerdict(r({ cls: 'delivery-evidence', unresolved: true })), 'keep');
    assert.equal(cleanupVerdict(r({ cls: 'response-content', active: true })), 'keep');
    assert.equal(cleanupVerdict(r({ cls: 'response-metadata', suppressesDuplicates: true })), 'compact-only');
  });
  test('operational security records: 90-day target, longer while under investigation', () => {
    assert.equal(cleanupVerdict(r({ cls: 'operational-security', ageDays: 30 })), 'keep');
    assert.equal(cleanupVerdict(r({ cls: 'operational-security', ageDays: 91 })), 'eligible-on-owner-request');
    assert.equal(cleanupVerdict(r({ cls: 'operational-security', ageDays: 400, underInvestigation: true })), 'keep');
  });
  test('compaction never re-enables an old command', () => {
    const keys = Array.from({ length: 50 }, (_, i) => `act-${i}`);
    const c = compactLedger(keys);
    for (const k of keys) assert.equal(suppressed(c, k), true);
  });
  test('delete-all-learning-data keeps lock, activation, delivery and security records', () => {
    const recs: RecordInfo[] = [r({ cls: 'learning-data' }), r({ cls: 'lock-state' }), r({ cls: 'activation-identity' }), r({ cls: 'delivery-evidence' }), r({ cls: 'operational-security' }), r({ cls: 'response-metadata' })];
    const out = deleteAllLearningData(recs);
    assert.equal(out.removed.length, 1);
    assert.deepEqual(out.kept.map((x) => x.cls), ['lock-state', 'activation-identity', 'delivery-evidence', 'operational-security', 'response-metadata']);
  });
});

describe('D4 unidentified LOCK AI recovery (reference)', () => {
  const free = { pcLock: false, examLock: false };
  test('full recovery path: lock → owner at PC → removal → complete baseline → answers resume', () => {
    let s = recoveryStep('unlocked', { kind: 'unidentified-lock-seen' }, free).state;
    assert.equal(s, 'locked-unidentified');
    assert.equal(recoveryStep(s, { kind: 'answer-request' }, free).answerAllowed, false);
    s = recoveryStep(s, { kind: 'owner-starts-recovery', atPc: true }, free).state;
    s = recoveryStep(s, { kind: 'command-removed-on-tablet' }, free).state;
    assert.equal(recoveryStep(s, { kind: 'baseline', complete: false }, free).state, 'awaiting-baseline');
    s = recoveryStep(s, { kind: 'baseline', complete: true }, free).state;
    assert.equal(s, 'resumed');
    assert.equal(recoveryStep(s, { kind: 'answer-request' }, free).answerAllowed, true);
  });
  test('no remote or generic bypass: recovery needs the PC, an exact command and a complete baseline', () => {
    assert.equal(recoveryStep('locked-unidentified', { kind: 'owner-starts-recovery', atPc: false }, free).state, 'locked-unidentified');
    assert.equal(recoveryStep('awaiting-resolution', { kind: 'owner-confirms-ignore', atPc: true, strokeDigest: null }, free).state, 'awaiting-resolution');
    assert.equal(recoveryStep('awaiting-resolution', { kind: 'baseline', complete: true }, free).state, 'awaiting-resolution');
  });
  test('recovery never lifts a PC or exam lock', () => {
    const exam = { pcLock: false, examLock: true };
    const s = recoveryStep('awaiting-baseline', { kind: 'baseline', complete: true }, exam).state;
    assert.equal(s, 'locked-other');
    assert.equal(recoveryStep('resumed', { kind: 'answer-request' }, { pcLock: true, examLock: false }).answerAllowed, false);
  });
  test('the lock re-applies while the command is still present', () => {
    assert.equal(recoveryStep('resumed', { kind: 'unidentified-lock-seen' }, free).state, 'locked-unidentified');
  });
});

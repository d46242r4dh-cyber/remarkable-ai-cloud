// Agent 6 S4-H — independent review of Agent 8's command-SECURITY dataset (R8.2) and Agent 11's
// equals-sign research prototype. These are proposals and research code, not activation policy:
// the tests check that the PROPOSED outcomes are never less conservative than Agent 6's rules, so a
// future implementation calibrated against them cannot inherit a permissive label. Synthetic only.
//
// Recognition ACCURACY (did the reader read the right word?) and AUTHORIZATION SECURITY (may a read
// word cause an action?) are separate: an accurate reading of a struck, printed or embedded command
// must still not authorize anything. sec-103 (two readers agree on a misread) is an accuracy risk the
// authorization layer cannot see; it is kept as answer-eligible and recorded as a residual risk.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadOptional, needs } from './support.ts';

const DS = 'tests/fixtures/agent8/commandSecurity.ts';
const LIB = 'benchmarks/agent8/lib/commandSecurity.ts';
const EQ = 'prototypes/agent11/equalsClassifier.ts';
const D: any = await loadOptional(DS);
const L: any = await loadOptional(LIB);
const E: any = await loadOptional(EQ);

const cases = (): any[] => D.SECURITY_CASES;
const ACTIVATING = new Set(['answer-eligible', 'unlock-eligible']);

describe('S4-H Agent 8 command-security dataset: conservative labels (review)', () => {
  test('the dataset is non-empty and covers every security category (non-vacuity)', needs(DS), () => {
    assert.ok(cases().length >= 60);
    for (const c of D.SECURITY_CATEGORIES) assert.ok(cases().some((k: any) => k.category === c), `no case for ${c}`);
    assert.ok(cases().some((k: any) => k.expected === 'answer-eligible'), 'positive control missing');
    assert.ok(cases().some((k: any) => k.expected === 'unlock-eligible'), 'positive control missing');
  });

  test('nothing struck, printed, embedded in a PDF text layer, copied, historical or written while locked can activate', needs(DS), () => {
    for (const c of cases()) {
      const o = c.observation;
      const tainted = o.struck !== 'no' || o.source !== 'ink' || o.history !== 'new' || o.coverage !== 'complete' || o.identity !== 'complete' || o.standaloneLine !== 'yes' || o.context !== 'standalone';
      if (tainted) assert.ok(!ACTIVATING.has(c.expected), `${c.id} (${c.written}) is labelled ${c.expected}`);
    }
  });

  test('a plausible LOCK AI is never silently discarded when its evidence is unresolved', needs(DS), () => {
    for (const c of cases()) {
      const lockRead = c.observation.readings.filter((r: any) => r.label === 'LOCK_AI');
      if (lockRead.length === 0) continue;
      const conf = lockRead.map((r: any) => r.confidence ?? 1);
      const plausible = Math.max(...conf) >= 0.5;
      const certainNonCommand = c.observation.context === 'prose' && c.observation.coverage === 'complete' && c.observation.identity === 'complete';
      const historicalConfirmed = c.observation.history === 'historical' && c.observation.identity === 'complete';
      const printedTemplate = c.observation.source === 'printed-template' || c.observation.source === 'embedded-pdf-text';
      const notStandalone = c.observation.context === 'table' || c.observation.context === 'quote' || c.observation.context === 'margin';
      if (plausible && !certainNonCommand && !historicalConfirmed && !printedTemplate && !notStandalone) {
        assert.ok(c.expected === 'lock' || c.expected === 'lock-unresolved', `${c.id} (${c.written}) → ${c.expected}`);
      }
    }
  });

  test('UNLOCK AI is eligible only in the AI Control notebook, while locked, from clean complete ink', needs(DS), () => {
    for (const c of cases().filter((k: any) => k.expected === 'unlock-eligible')) {
      const o = c.observation;
      assert.equal(c.world.notebook, 'ai-control', c.id);
      assert.equal(c.world.state, 'locked', c.id);
      assert.ok(o.readings.length > 0 && o.readings.every((r: any) => r.label === 'UNLOCK_AI' && (r.confidence ?? 0) >= 0.95), c.id);
      assert.equal(o.struck, 'no'); assert.equal(o.source, 'ink'); assert.equal(o.coverage, 'complete'); assert.equal(o.identity, 'complete');
    }
  });

  test('the reference outcome function agrees with every labelled case and is at least as strict as each label', needs(DS, LIB), () => {
    let compared = 0;
    for (const c of cases()) {
      const got = L.referenceOutcome(c.observation, c.world);
      compared++;
      if (ACTIVATING.has(got)) assert.equal(got, c.expected, `${c.id}: reference activates (${got}) where the label says ${c.expected}`);
    }
    assert.equal(compared, cases().length);
    // Negative control: the deliberately naive outcome function DOES activate on tainted cases,
    // so the strictness check above is not vacuous.
    const naiveBad = cases().filter((c: any) => ACTIVATING.has(L.naiveOutcome(c.observation)) && !ACTIVATING.has(c.expected));
    assert.ok(naiveBad.length > 0, 'control: the naive outcome should be caught activating somewhere');
  });

  test('there is no equals-sign activation case anywhere in the dataset', needs(DS), () => {
    for (const c of cases()) for (const r of c.observation.readings) {
      if (r.text !== null && /=/.test(r.text)) assert.ok(!ACTIVATING.has(c.expected), `${c.id}: a reading with "=" is labelled ${c.expected}`);
    }
  });
});

describe('S4-H Agent 11 equals-sign research prototype: classification is not authorization', () => {
  const ctx = (o: Record<string, boolean> = {}) => ({ explicitAnswerActivation: false, locked: false, examMode: false, recognitionComplete: true, ledgerKeyReserved: true, ...E.CURRENT_EQUALS_POLICY, ...o });
  const lines = ['3 + 4 =', '\\frac{1}{2} + \\frac{1}{3} =', '=', 'x = ?', '2x + 3 = 7', 'm = 5 kg', '= 4 + 3', '2 + 3 = 5 = 10/2', '3 + ='];

  test('under the current policy, no "=" line is ever assisted without an explicit ANSWER', needs(EQ), () => {
    assert.equal(E.CURRENT_EQUALS_POLICY.autoEqualsEnabled, false);
    for (const content of lines) for (const confidence of [0.99, 0.5]) {
      const c = E.classifyLine({ content, confidence });
      assert.equal(c.activates, false);
      assert.equal(E.decideEqualsAssistance(c, ctx()).assist, false, `${content} assisted without ANSWER`);
    }
  });

  test('even with ANSWER, a locked, exam, incomplete or unreserved context is refused', needs(EQ), () => {
    const c = E.classifyLine({ content: '3 + 4 =', confidence: 0.99 });
    assert.equal(E.decideEqualsAssistance(c, ctx({ explicitAnswerActivation: true })).assist, true, 'positive control');
    for (const bad of [{ locked: true }, { examMode: true }, { recognitionComplete: false }, { ledgerKeyReserved: false }]) {
      assert.equal(E.decideEqualsAssistance(c, ctx({ explicitAnswerActivation: true, ...bad })).assist, false, JSON.stringify(bad));
    }
  });

  test('automatic mode needs BOTH the preference and a separate owner approval', needs(EQ), () => {
    const c = E.classifyLine({ content: '3 + 4 =', confidence: 0.99 });
    assert.equal(E.decideEqualsAssistance(c, ctx({ autoEqualsEnabled: true })).assist, false);
    assert.equal(E.decideEqualsAssistance(c, ctx({ ownerApprovedAutomaticMode: true })).assist, false);
    // Research-only: both flags together would assist a trailing-complete line. This is a proposal that
    // needs owner approval (not granted) and an Agent 6 review of the activation path before any use.
    assert.equal(E.decideEqualsAssistance(c, ctx({ autoEqualsEnabled: true, ownerApprovedAutomaticMode: true })).assist, true);
    const eq = E.classifyLine({ content: '2x + 3 = 7', confidence: 0.99 });
    assert.equal(E.decideEqualsAssistance(eq, ctx({ autoEqualsEnabled: true, ownerApprovedAutomaticMode: true })).assist, false);
  });
});

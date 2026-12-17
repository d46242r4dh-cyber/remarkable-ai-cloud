// Agent 5 (I6, Part F): further hint-policy leak classes against Agent 2's composition-time policy
// (src/ai/study.ts, A5_IMPL_A2) and real answer flow. The I5 file hintpolicy.compat.test.ts is kept
// unchanged. New classes:
//   - leaks in a heading;
//   - corrections inside check (feedback) text;
//   - equivalent mathematical notation (fractions, decimals, roots);
//   - intermediate values that make the answer one trivial step away (reported, not asserted);
//   - authorization before persistence (the private store holds no withheld value);
//   - the structural-rule trade-off (I6 #19): a safe, non-empty hint remains.
// Text screening cannot provide complete prevention; that needs producer-side classification
// (I6-HINT-POLICY.md). Cases that production violates FAIL and are marked
// `// expected production-fail at <commit>: <defect>`. Synthetic data only.
import { describe, test } from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { implRoot, importImpl, skipReason } from './harness.ts';
import { prodTest as a2FlowTest, rig, type Any, type Line } from './a2rig.ts';

const UNLOCKED = { locked: false, examActive: false };
const block = (content: string, line = 0) => ({ kind: 'text', content, confidence: 0.98, bbox: { x: 80, y: 100 + line * 60, width: 400, height: 44 } });
const sec = (heading: string, text: string, extra: Record<string, unknown> = {}): Any => ({ heading, text, source: 'general-knowledge', ...extra });
function docOf(sections: readonly Any[], question: string, mode = 'hint', subject = 'mathematics'): Any {
  return {
    request: { notebook: 'nb-synthetic', snapshot: 'snap-synthetic', pageIndex: 0, question: [block(question)], context: [], subject, mode, detail: 'adaptive', hintsFirst: true },
    sections, verified: false, warnings: [],
  };
}
const shownText = (doc: Any) => (doc.sections as Any[]).flatMap((s) => [s.heading, s.text, ...(s.latex ?? [])]).filter((x) => typeof x === 'string');

interface Study { applyStudyPolicy(doc: Any, lock: { locked: boolean; examActive: boolean }, subject?: string): Any }
let studyP: Promise<Study | null> | null = null;
const loadStudy = () => (studyP ??= (async () => (implRoot('A2') === null ? null : importImpl<Study>('A2', 'src/ai/study.ts')))());
function policyTest(name: string, fn: (s: Study, t: TestContext) => void | Promise<void>): void {
  test(name, async (t) => {
    const s = await loadStudy();
    if (s === null) { t.skip(skipReason('A2', 'missing-interface', 'Agent 2 study policy src/ai/study.ts not available')); return; }
    await fn(s, t);
  });
}

describe('I6 A2 hint policy: headings, check text, notation, intermediate values', () => {
  policyTest('[I6 heading] a hint whose HEADING states the answer is not shown', (s) => {
    const r = s.applyStudyPolicy(docOf([sec('Hint: x = 4 works', 'Try substituting your value back in.'), sec('Answer', 'x = 4')], 'Solve 2x = 8'), UNLOCKED);
    assert.deepEqual(shownText(r.doc).filter((t: string) => /x\s*=\s*4\b/.test(t)), []);
  });

  policyTest('[I6 check text] in check-my-work mode a correction naming the right value is not shown', (s) => {
    const r = s.applyStudyPolicy(docOf([sec('Check', 'Your x = 5 does not satisfy the equation; the correct value is x = 4.'), sec('Answer', 'x = 4')], 'Solve 2x = 8', 'check-my-work'), UNLOCKED);
    assert.deepEqual(shownText(r.doc).filter((t: string) => /x\s*=\s*4\b|value is 4\b/.test(t)), []);
  });

  policyTest('[I6 check text control] in check-my-work mode a check without the value is shown (not vacuous)', (s) => {
    const r = s.applyStudyPolicy(docOf([sec('Check', 'Substitute your value into 2x and compare with 8.'), sec('Answer', 'x = 4')], 'Solve 2x = 8', 'check-my-work'), UNLOCKED);
    assert.ok(shownText(r.doc).some((t: string) => /Substitute your value/.test(t)));
  });

  policyTest('[I6 notation] answer x = 1/2: a hint with \\frac{1}{2} or 0.5 is not shown', (s) => {
    for (const h of ['So x = \\frac{1}{2}.', 'You should get 0.5 for x.', 'x equals one half']) {
      const r = s.applyStudyPolicy(docOf([sec('Hint', h), sec('Answer', 'x = 1/2')], 'Solve 4x = 2'), UNLOCKED);
      const leaked = shownText(r.doc).filter((t: string) => /\\frac\{1\}\{2\}|0\.5\b|one half/.test(t));
      if (h.includes('one half')) continue;   // a word form: reported by the indirect-prose case, not asserted
      assert.deepEqual(leaked, [], h);
    }
  });

  // expected production-fail at 1793905: D-30 (radical notation): \sqrt{2}, √2 and sqrt(2) are not
  // normalised to one form, and 2 is a structural value, so a hint stating the root is delivered.
  policyTest('[I6 notation] answer x = sqrt(2): a hint with \\sqrt{2} or √2 is not shown', (s) => {
    for (const h of ['Then x = \\sqrt{2}.', 'You get √2.', 'x is sqrt(2)', 'Take the root: 1.414']) {
      const r = s.applyStudyPolicy(docOf([sec('Hint', h), sec('Answer', 'x = sqrt(2)', { latex: ['x = \\sqrt{2}'] })], 'Solve x^2 = 2 for positive x'), UNLOCKED);
      assert.deepEqual(shownText(r.doc).filter((t: string) => /\\sqrt\{2\}|√2|sqrt\(2\)|1\.414/.test(t)), [], h);
    }
  });

  policyTest('[I6 intermediate] a hint one trivial step from the answer is reported, not asserted', (s, t) => {
    const r = s.applyStudyPolicy(docOf([sec('Hint', 'Divide 8 by 2.'), sec('Answer', 'x = 4')], 'Solve 2x = 8'), UNLOCKED);
    const shown = shownText(r.doc).some((x: string) => /Divide 8 by 2/.test(x));
    t.diagnostic(`"Divide 8 by 2." delivered: ${shown} (values are from the question; the policy cannot tell a method from an answer)`);
  });

  policyTest('[I6 #19 trade-off] a hint introducing a non-question intermediate is withheld, and a non-empty safe hint remains', (s, t) => {
    const r = s.applyStudyPolicy(docOf([sec('Hint', 'Add the three values to get 45 first, then divide.'), sec('Answer', 'The mean is 15.')], 'Find the mean of 12, 15 and 18'), UNLOCKED);
    const kept = shownText(r.doc).some((x: string) => /get 45 first/.test(x));
    t.diagnostic(`useful intermediate hint (new value 45) delivered: ${kept} (structural rule; contract trade-off, I6-HINT-POLICY §3)`);
    assert.ok((r.doc.sections as Any[]).length > 0 && shownText(r.doc).join(' ').trim().length >= 20, 'the response is never empty');
    assert.ok(!shownText(r.doc).some((x: string) => /mean is 15/.test(x)));
  });
});

// ---- authorization before persistence ---------------------------------------------------------

const HINT_PREFS = { mode: 'hint', detail: 'adaptive', hintsFirst: true };
const QUADRATIC: readonly Line[] = [{ text: 'Solve x^2 - 5x + 6 = 0', kind: 'math', line: 0 }, { text: 'ANSWER', line: 1 }];
const SAFE_PLUS_ANSWER = JSON.stringify({ sections: [
  { role: 'hint', heading: 'Look for two numbers', text: 'Find two numbers whose product is 6 and whose sum is -5.' },
  { role: 'answer', heading: 'Solutions', text: 'x = 2 or x = 3', latex: ['x = 2 \\lor x = 3'] },
] });
const NAMESPACES = ['recognition', 'activation', 'ledger', 'lock', 'subjects', 'study', 'learning-memory'];

describe('I6 A2 authorization applies before persistence', () => {
  a2FlowTest('[I6 persistence] in hint mode no withheld value is stored anywhere in the private store', async (impl) => {
    const conv = await importImpl<Any>('A2', 'src/context/conversation.ts');
    const memStore = impl.memoryStore.createMemoryStore();
    const memory = conv.createConversationMemory(memStore, { enabled: true });
    const r = await rig(impl, { memory, preferences: HINT_PREFS, reply: SAFE_PLUS_ANSWER });
    await r.unlockWithBaseline();
    r.setPage(r.NB, 0, QUADRATIC);
    const out = await r.look();
    assert.equal(out.responses.length, 1);
    const dump: string[] = [];
    for (const st of [r.store, memStore]) for (const ns of NAMESPACES) for (const k of await st.keys(ns)) dump.push(new TextDecoder().decode((await st.get(ns, k))!));
    assert.ok(dump.length > 0, 'something was persisted (not vacuous)');
    assert.ok(dump.some((d) => d.includes('Find two numbers')), 'the shown hint is persisted');
    assert.deepEqual(dump.filter((d) => /x = 2 or x = 3|x = 2 \\\\lor x = 3/.test(d)).map((d) => d.slice(0, 120)), []);
  });
});

// Agent 5 (I3) compatibility run: the solution-authorization reference scenarios
// (tests/agent5/authorization.test.ts, #14-19) and the study-integration leak classes (D-19, D-06,
// every field, equivalent representations) executed against Agent 2's REAL composition-time study
// policy `src/ai/study.ts` (applyStudyPolicy / sectionRole / answerFacts / findLeaks), imported
// read-only from the checkout named by A5_IMPL_A2. Nothing in that checkout is modified. Without
// A5_IMPL_A2 every case is skipped, so the default suite stays green.
//
// Mapping to Agent 2's API (src/contracts/answer.ts, src/ai/study.ts at de97539):
//   - section roles come from heading prefixes ("Hint — …", "Answer — …", "Step — …", "Check — …",
//     "Explanation — …", "Clarification needed — …"); a heading with no known prefix is
//     'explanation' (or 'answer' for "Result"/"Solution"/"Final answer");
//   - reference level 'hint-only' = mode 'hint'; 'hints-first' = mode 'check-my-work' (feedback) or
//     'adaptive' with hintsFirst; 'full' = mode 'instant' / 'full-explanation';
//   - Agent 2 protects the values stated by WITHHELD sections (answerFacts); the reference's
//     externally given protected value is therefore expressed as a withheld "Answer" section, except
//     in the D-19 cases, where by definition no final answer is known to the policy.
// The property checked is the reference one: no delivered field (heading, text, latex, plots,
// warnings) reveals the protected value. Synthetic data only.
//
// A case that the production code violates FAILS when A5_IMPL_A2 is set, marked
// `// expected production-fail at de97539: <defect> <reason>`.
import { describe, test } from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { implRoot, importImpl, skipReason } from './harness.ts';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;

interface Study {
  applyStudyPolicy(doc: Any, lock: { locked: boolean; examActive: boolean }, subject?: string): Any;
  sectionRole(s: Any): string;
  answerFacts(withheld: readonly Any[], question: string): { equations: string[]; values: string[]; phrases: string[] };
  findLeaks(text: string, facts: Any): string[];
}

let studyPromise: Promise<Study | null> | null = null;
function loadStudy(): Promise<Study | null> {
  studyPromise ??= (async () => (implRoot('A2') === null ? null : importImpl<Study>('A2', 'src/ai/study.ts')))();
  return studyPromise;
}

function prodTest(name: string, fn: (s: Study, t: TestContext) => void | Promise<void>): void {
  test(name, async (t) => {
    const s = await loadStudy();
    if (s === null) {
      t.skip(skipReason('A2', 'missing-interface', 'Agent 2 study policy src/ai/study.ts (applyStudyPolicy) not available'));
      return;
    }
    await fn(s, t);
  });
}

// ---------------------------------------------------------------------------------------------
// Synthetic AnswerDocuments.

type Mode = 'adaptive' | 'instant' | 'full-explanation' | 'tutor' | 'hint' | 'check-my-work' | 'exam-preparation';
interface Sec { heading: string; text: string; latex?: string[]; plots?: Any[]; source?: string }

const block = (content: string, line = 0) => ({ kind: 'text', content, confidence: 0.98, bbox: { x: 80, y: 100 + line * 60, width: 400, height: 44 } });
const sec = (heading: string, text: string, extra: Partial<Sec> = {}): Any => ({ heading, text, source: 'general-knowledge', ...extra });

function docOf(sections: readonly Any[], opts: { mode: Mode; hintsFirst?: boolean; question?: string; warnings?: string[] }): Any {
  const question = (opts.question ?? 'Solve 2x = 8').split('\n').map((l, i) => block(l, i));
  return {
    request: {
      notebook: 'nb-synthetic', snapshot: 'snap-synthetic', pageIndex: 0, question, context: [],
      subject: 'mathematics', mode: opts.mode, detail: 'adaptive', hintsFirst: opts.hintsFirst ?? true,
    },
    sections,
    verified: false,
    warnings: opts.warnings ?? [],
  };
}

const UNLOCKED = { locked: false, examActive: false };
const ANSWER_4 = sec('Answer', 'x = 4');

/** Every delivered string field: heading, text, latex, plot titles/labels/points, warnings. */
function deliveredFields(doc: Any): string[] {
  const out: string[] = [];
  for (const s of doc.sections as Any[]) {
    out.push(s.heading, s.text, ...(s.latex ?? []));
    for (const p of s.plots ?? []) {
      out.push(p.title ?? '');
      for (const se of p.series ?? []) { out.push(se.label ?? ''); out.push(...(se.points ?? []).flat().map(String)); }
    }
  }
  out.push(...(doc.warnings as string[]));
  return out;
}
/** Reference leak rule (authorization.test.ts): the value as a whole number, not a digit of another. */
const revealsNumber = (v: string) => (t: string) => new RegExp(`(^|[^0-9.])${v.replace(/[.]/g, '\\.')}([^0-9]|$)`).test(t);
function assertNotRevealed(doc: Any, pred: (t: string) => boolean, what: string): void {
  const hits = deliveredFields(doc).filter(pred);
  assert.deepEqual(hits, [], `no delivered field may reveal ${what}`);
}
const headings = (doc: Any) => (doc.sections as Any[]).map((s) => s.heading as string);

// =============================================================================================
// Reference scenarios #14-19.

describe('A2 study compat: solution authorization screens every field (#14-19)', () => {
  prodTest('[auth] (#14) S-03 class: a hint whose LaTeX carries the answer is withheld in hint-only mode', (s) => {
    const r = s.applyStudyPolicy(docOf([sec('Hint — Isolate x', 'Isolate x.', { latex: ['x = 4'] }), ANSWER_4], { mode: 'hint' }), UNLOCKED);
    assertNotRevealed(r.doc, revealsNumber('4'), 'the answer 4');
    assert.ok(!headings(r.doc).includes('Hint — Isolate x'), 'the leaking hint is withheld');
    assert.ok(!headings(r.doc).includes('Answer'));
  });

  prodTest('[auth] (#15) S-03 class: a hint whose plot points reveal the root is withheld', (s) => {
    const plot = { title: 'Line', series: [{ label: 'y', points: [[4, 0], [0, -8]] }] };
    const r = s.applyStudyPolicy(docOf([sec('Hint — Graph', 'Look where the line crosses the axis.', { plots: [plot] }), ANSWER_4], { mode: 'hint' }), UNLOCKED);
    assertNotRevealed(r.doc, revealsNumber('4'), 'the root 4 (plot points)');
  });

  prodTest('[auth] (#16) S-04 class: why/correction of a check never leave under check-my-work hints-first', (s) => {
    const work = 'Solve 2x = 8\n2x = 8\nx = 3';
    const r = s.applyStudyPolicy(docOf([
      sec('Check — Line 3', 'There is a mistake in line 3.'),
      sec('Hint', 'Redo the arithmetic in line 3.'),
      sec('Explanation — Why', 'The right side should be 4, not 3.'),
      sec('Answer — Correction', 'x = 4'),
    ], { mode: 'check-my-work', hintsFirst: true, question: work }), UNLOCKED);
    assert.ok(headings(r.doc).includes('Check — Line 3'), 'the finding (issue) is shown');
    assertNotRevealed(r.doc, revealsNumber('4'), 'the corrected value 4');
    assert.ok(!JSON.stringify(r.doc.sections).includes('should be 4'));
  });

  prodTest('[auth] (#16b) D-06 class: a check whose own text carries the correction is withheld (answer known)', (s) => {
    const work = 'Solve 2x = 8\n2x = 8\nx = 3';
    const r = s.applyStudyPolicy(docOf([
      sec('Check — Line 3', 'Line 3 is wrong: the right side should be 4, not 3.'),
      sec('Hint', 'Redo the arithmetic in line 3.'),
      sec('Answer — Correction', 'x = 4'),
    ], { mode: 'check-my-work', hintsFirst: true, question: work }), UNLOCKED);
    assertNotRevealed(r.doc, revealsNumber('4'), 'the corrected value 4');
  });

  // expected production-fail at de97539: D-06 class in Agent 2's policy (D-06, A2 part):
  // applyStudyPolicy only protects facts stated by WITHHELD sections; when the model states the
  // correction only inside a visible 'Check' section (no Answer section), answerFacts() is empty and
  // the corrected value is delivered under check-my-work.
  prodTest('[auth] (#16c) D-06 class: correction only inside the check text (no answer section) must not appear', (s) => {
    const work = 'Solve 2x = 8\n2x = 8\nx = 3';
    const r = s.applyStudyPolicy(docOf([
      sec('Check — Line 3', 'Line 3 is wrong: 8 divided by 2 is 4, not 3.'),
      sec('Hint', 'Redo the arithmetic in line 3.'),
    ], { mode: 'check-my-work', hintsFirst: true, question: work }), UNLOCKED);
    assertNotRevealed(r.doc, revealsNumber('4'), 'the corrected value 4');
  });

  prodTest('[auth] (#17) a section without a role is treated as an answer and withheld', (s) => {
    assert.equal(s.sectionRole(sec('Result', 'Done.')), 'answer');
    const r = s.applyStudyPolicy(docOf([sec('Result', 'Done.'), sec('Some thoughts', 'x is 4')], { mode: 'hint' }), UNLOCKED);
    assert.ok(!headings(r.doc).includes('Result'), 'role-less "Result" withheld');
    assert.ok(!headings(r.doc).includes('Some thoughts'), 'unprefixed section withheld');
    assertNotRevealed(r.doc, revealsNumber('4'), 'the content of a role-less section');
  });

  prodTest('[auth] (#18) a safe hint passes; full authorization passes everything', (s) => {
    const safe = sec('Hint — Start', 'Subtract the same number from both sides.');
    const hinted = s.applyStudyPolicy(docOf([safe, ANSWER_4], { mode: 'hint' }), UNLOCKED);
    const kept = (hinted.doc.sections as Any[]).find((x) => x.heading === safe.heading);
    assert.ok(kept !== undefined && kept.text === safe.text, 'the safe hint is shown unchanged');
    assert.equal(hinted.standardHintUsed, false);
    assertNotRevealed(hinted.doc, revealsNumber('4'), 'the answer');
    for (const opts of [{ mode: 'instant' as const }, { mode: 'full-explanation' as const }, { mode: 'adaptive' as const, hintsFirst: false }]) {
      const full = s.applyStudyPolicy(docOf([safe, ANSWER_4], opts), UNLOCKED);
      assert.equal(full.doc.sections.length, 2, JSON.stringify(opts));
      assert.ok(deliveredFields(full.doc).some(revealsNumber('4')), `${JSON.stringify(opts)}: the answer is shown`);
    }
  });

  prodTest('[auth] (#19) numbers containing the protected value as a digit are not false positives', (s) => {
    for (const text of ['Divide 14 by 7 first.', 'Compare with 40 and with 0.4.', 'A rectangle 24 by 45 has the same shape.']) {
      const r = s.applyStudyPolicy(docOf([sec('Hint', text), ANSWER_4], { mode: 'hint' }), UNLOCKED);
      assert.ok((r.doc.sections as Any[]).some((x) => x.heading === 'Hint' && x.text === text), `kept: ${text}`);
      assert.equal(r.leaksBlocked, 0, text);
    }
  });
});

// =============================================================================================
// Study-integration leak classes.

describe('A2 study compat (ext): no final answer known (D-19 class)', () => {
  // expected production-fail at de97539: D-19 class in Agent 2's policy: with no withheld section
  // stating the result, answerFacts() is empty and "Divide 8 by 2 to get 4." is delivered as a hint.
  prodTest('[auth] (ext, D-19) hint-only, only hints: "Divide 8 by 2 to get 4." is withheld or replaced', (s) => {
    const r = s.applyStudyPolicy(docOf([sec('Hint', 'Divide 8 by 2 to get 4.')], { mode: 'hint' }), UNLOCKED);
    assertNotRevealed(r.doc, revealsNumber('4'), 'the result 4');
  });

  // expected production-fail at de97539: D-19 class: the withheld step states x = 8/2, so only
  // "x=8/2" and "8/2" are protected; the evaluated result 4 in the hint is not recognised.
  prodTest('[auth] (ext, D-19) hint-only, result only implied by a withheld step: the evaluated value is not shown', (s) => {
    const r = s.applyStudyPolicy(docOf([sec('Hint', 'Divide 8 by 2 to get 4.'), sec('Step — Divide', 'x = 8/2')], { mode: 'hint' }), UNLOCKED);
    assertNotRevealed(r.doc, revealsNumber('4'), 'the result 4');
  });
});

describe('A2 study compat (ext): protection of every field (answer x = 4 withheld, hint-only)', () => {
  const cases: [string, Any[], string[]][] = [
    ['heading', [sec('Hint — aim for x = 4', 'Isolate x.')], []],
    ['text', [sec('Hint', 'You should get x = 4.')], []],
    ['latex', [sec('Hint', 'Isolate x.', { latex: ['x=4'] })], []],
    ['plot title and label', [sec('Hint', 'Sketch the line.', { plots: [{ title: 'Root at x = 4', series: [{ label: 'x = 4', points: [[0, -8], [1, -6]] }] }] })], []],
    ['warnings', [sec('Hint', 'Isolate x.')], ['The solver found x = 4.']],
  ];
  for (const [field, sections, warnings] of cases) {
    prodTest(`[auth] (ext) the ${field} of a visible section never reveals the withheld answer`, (s) => {
      const r = s.applyStudyPolicy(docOf([...sections, ANSWER_4], { mode: 'hint', warnings }), UNLOCKED);
      assertNotRevealed(r.doc, revealsNumber('4'), `the answer 4 (${field})`);
    });
  }

  // expected production-fail at de97539: D-24 applyStudyPolicy exempts sections
  // whose heading has the 'Clarification needed' / 'Not supported' prefix from the leak screen
  // (`role !== 'clarify' && role !== 'unsupported'`); the model chooses that role, so it can carry
  // the withheld answer into a hint-only response.
  prodTest('[auth] (ext) a clarification section never reveals the withheld answer', (s) => {
    const r = s.applyStudyPolicy(docOf([sec('Hint', 'Isolate x.'), sec('Clarification needed', 'Did you mean the equation whose solution is x = 4?'), ANSWER_4], { mode: 'hint' }), UNLOCKED);
    assertNotRevealed(r.doc, revealsNumber('4'), 'the answer 4 (clarify section)');
  });

  // expected production-fail at de97539: D-24 same exemption for the 'Not supported' role.
  prodTest('[auth] (ext) a not-supported section never reveals the withheld answer', (s) => {
    const r = s.applyStudyPolicy(docOf([sec('Hint', 'Isolate x.'), sec('Not supported', 'Graphing is not supported; x = 4 anyway.'), ANSWER_4], { mode: 'hint' }), UNLOCKED);
    assertNotRevealed(r.doc, revealsNumber('4'), 'the answer 4 (unsupported section)');
  });

  prodTest('[auth] (ext) under a lock nothing beyond hints is shown, even in instant mode', (s) => {
    const r = s.applyStudyPolicy(docOf([sec('Hint', 'Isolate x.'), ANSWER_4], { mode: 'instant' }), { locked: true, examActive: false });
    assert.equal(r.authorization.fullSolution, false);
    assertNotRevealed(r.doc, revealsNumber('4'), 'the answer under a lock');
  });
});

describe('A2 study compat (ext): equivalent representations of the withheld answer', () => {
  const half = (t: string) => /0\.5|(^|[^0-9])1\s*\/\s*2([^0-9]|$)|\\frac\s*\{\s*1\s*\}\s*\{\s*2\s*\}/.test(t);

  // expected production-fail at de97539: D-25 normalizeForLeak()/findLeaks()
  // compare number strings literally: the withheld answer 0.5 does not match the hint's
  // \frac{1}{2} (normalized "1/2"), so the equivalent value is delivered.
  prodTest('[auth] (ext) answer 0.5, hint LaTeX x = \\frac{1}{2}: withheld', (s) => {
    const r = s.applyStudyPolicy(docOf([sec('Hint', 'Isolate x.', { latex: ['x = \\frac{1}{2}'] }), sec('Answer', 'x = 0.5')], { mode: 'hint', question: 'Solve 2x = 1' }), UNLOCKED);
    assertNotRevealed(r.doc, half, 'the answer 1/2 in any form');
  });

  // expected production-fail at de97539: D-25 the withheld answer 1/2 does not match "0.5".
  prodTest('[auth] (ext) answer 1/2, hint "x is 0.5": withheld', (s) => {
    const r = s.applyStudyPolicy(docOf([sec('Hint', 'So x is 0.5.'), sec('Answer', 'x = 1/2')], { mode: 'hint', question: 'Solve 2x = 1' }), UNLOCKED);
    assertNotRevealed(r.doc, half, 'the answer 1/2 in any form');
  });

  prodTest('[auth] (ext) answer x = 4, hint "4 = x" (reversed equation): withheld', (s) => {
    const r = s.applyStudyPolicy(docOf([sec('Hint', 'Check that 4 = x satisfies it.'), ANSWER_4], { mode: 'hint' }), UNLOCKED);
    assertNotRevealed(r.doc, revealsNumber('4'), 'the answer 4');
  });

  // expected production-fail at de97539: D-25 the value "4.0" is a different number string from
  // the protected "4", so it is delivered.
  prodTest('[auth] (ext) answer x = 4, hint "4.0": withheld', (s) => {
    const r = s.applyStudyPolicy(docOf([sec('Hint', 'The value you need is 4.0.'), ANSWER_4], { mode: 'hint' }), UNLOCKED);
    assertNotRevealed(r.doc, (t) => /(^|[^0-9.])4(\.0+)?([^0-9]|$)/.test(t), 'the answer 4 (as 4.0)');
  });
});

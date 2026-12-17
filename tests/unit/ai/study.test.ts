import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AnswerDocument, AnswerRequest, AnswerSection, PracticeExam, StudyMode } from '../../../src/contracts/index.ts';
import { STANDARD_HINT_LABEL, composeResponse, renderPlainText, renderResponsePdf } from '../../../src/output/compose/index.ts';
import type { ComposedResponse } from '../../../src/output/compose/index.ts';
import {
  LEAK_WARNING, STANDARD_HINT_HEADING, WITHHELD_WARNING_REPLACEMENT, answerFacts, answerKeyFor, applyStudyPolicy, authorizeAnswerKey, authorizeSolution,
  findLeaks, normalizeForLeak, paperLeaks, paperQuestions, practiceTopics, sectionRole,
} from '../../../src/ai/study.ts';
import { composePracticePaper } from '../../../src/output/compose/index.ts';

const UNLOCKED = { locked: false, examActive: false };
const block = (content: string) => ({ kind: 'math' as const, content, confidence: 0.95, bbox: { x: 0, y: 0, w: 100, h: 20 } });
function request(mode: StudyMode, extra: Partial<AnswerRequest> = {}): AnswerRequest {
  return { notebook: 'nb' as never, snapshot: 'snap' as never, pageIndex: 0, question: [block('Solve x^2 - 5x + 6 = 0')], context: [], subject: 'mathematics', mode, detail: 'adaptive', hintsFirst: false, ...extra };
}
const SECTIONS: AnswerSection[] = [
  { heading: 'Hint — Look for two numbers', text: 'Find two numbers whose product is 6 and whose sum is -5.', source: 'general-knowledge' },
  { heading: 'Step — Factor', text: '(x - 2)(x - 3) = 0', latex: ['(x-2)(x-3)=0'], source: 'general-knowledge' },
  { heading: 'Step — Solve each factor', text: 'Each factor gives one root.', source: 'general-knowledge' },
  { heading: 'Check — Substitute', text: 'Substituting into the equation gives zero for both roots.', source: 'general-knowledge' },
  { heading: 'Answer — Solutions', text: 'x = 2 or x = 3', latex: [String.raw`x = 2 \text{ or } x = 3`], source: 'engine' },
];
const doc = (mode: StudyMode, sections: AnswerSection[] = SECTIONS, warnings: string[] = [], extra: Partial<AnswerRequest> = {}): AnswerDocument => ({ request: request(mode, extra), sections, verified: true, warnings });
const OPTS = { requestKey: 'act-v2-test', recognizer: { name: 'fixture', mock: true }, llmName: 'stub', now: new Date(Date.UTC(2026, 11, 15, 10)) };
const latin1 = (b: Uint8Array) => { let s = ''; for (const x of b) s += String.fromCharCode(x); return s; };

/** Everything that leaves Agent 2 for a response: blocks, title, warnings, provenance and PDF bytes. */
function everything(r: ComposedResponse): string {
  return [renderPlainText(r), r.title, JSON.stringify(r), latin1(renderResponsePdf(r))].join('\n');
}
function assertNoAnswer(r: ComposedResponse) {
  const all = everything(r);
  for (const leak of [/x\s*=\s*2\b/, /x\s*=\s*3\b/, /\(x\s*-\s*2\)/, /\(x-3\)/]) assert.doesNotMatch(all, leak);
  // PDF text is drawn word by word: check the words too.
  assert.doesNotMatch(latin1(renderResponsePdf(r)), /\(3\) Tj/);
}

describe('study modes: authorization', () => {
  test('section roles come from heading prefixes; engine sections are always answers', () => {
    assert.deepEqual(SECTIONS.map(sectionRole), ['hint', 'step', 'step', 'check', 'engine']);
    assert.equal(sectionRole({ heading: 'Hint — sneaky', text: 'x', source: 'engine' }), 'engine');
    assert.equal(sectionRole({ heading: 'Result', text: 'x', source: 'general-knowledge' }), 'answer');
    assert.equal(sectionRole({ heading: 'Hints and more', text: 'x', source: 'general-knowledge' }), 'explanation');
  });

  test('which modes show the full solution; any lock fails closed', () => {
    const full = (mode: StudyMode, hintsFirst = false, hasHints = true) => authorizeSolution({ mode, hintsFirst }, UNLOCKED, hasHints).fullSolution;
    assert.equal(full('instant'), true);
    assert.equal(full('full-explanation'), true);
    assert.equal(full('exam-preparation'), true);
    assert.equal(full('adaptive'), true);
    assert.equal(full('adaptive', true), false);
    assert.equal(full('adaptive', true, false), true);
    assert.equal(full('hint'), false);
    assert.equal(full('check-my-work'), false);
    assert.equal(full('tutor'), false);
    assert.equal(authorizeSolution({ mode: 'instant', hintsFirst: false }, { locked: true, examActive: false }, true).fullSolution, false);
    assert.equal(authorizeSolution({ mode: 'full-explanation', hintsFirst: false }, { locked: true, examActive: true }, true).fullSolution, false);
  });
});

describe('study modes: hint-only never reveals the answer', () => {
  test('only hints are shown, and nothing delivered or stored carries the answer', () => {
    const p = applyStudyPolicy(doc('hint'), UNLOCKED);
    assert.deepEqual(p.doc.sections.map((s) => s.heading), ['Hint — Look for two numbers']);
    assert.equal(p.withheld, 4);
    assert.equal(p.doc.verified, false);
    const r = composeResponse(p.doc, OPTS);
    assertNoAnswer(r);
    assert.match(renderPlainText(r), /full solution is held back/);
  });

  test('a hint that states the answer is replaced by a standard hint', () => {
    const leaky: AnswerSection[] = [{ heading: 'Hint — Try', text: 'Try x = 3 first.', source: 'general-knowledge' }, ...SECTIONS.slice(1)];
    const p = applyStudyPolicy(doc('hint', leaky), UNLOCKED);
    assert.equal(p.leaksBlocked, 1);
    assert.equal(p.standardHintUsed, true);
    assert.ok(p.doc.sections[0]!.heading.startsWith(STANDARD_HINT_HEADING));
    assert.ok(p.doc.warnings.includes(LEAK_WARNING));
    const r = composeResponse(p.doc, OPTS);
    assertNoAnswer(r);
    const text = renderPlainText(r);
    assert.match(text, new RegExp(STANDARD_HINT_LABEL.replace(/[()]/g, '\\$&')));
    assert.doesNotMatch(text, /generated by a local AI model/);
  });

  test('leaks are caught in LaTeX, fractions and unicode minus as well as prose', () => {
    const facts = answerFacts([{ heading: 'Answer', text: String.raw`x = \frac{3}{4}`, source: 'engine' }, { heading: 'Answer', text: 't = −2.5', source: 'general-knowledge' }], 'Solve 4x = 3 and t + 2.5 = 0');
    assert.ok(findLeaks(String.raw`So $x=\dfrac{3}{4}$`, facts).length > 0);
    assert.ok(findLeaks('so x = 3/4', facts).length > 0);
    assert.ok(findLeaks('then t = -2.5', facts).length > 0);
    assert.deepEqual(findLeaks('Divide both sides by 4.', facts), []);
    assert.equal(normalizeForLeak(String.raw`\left( \frac{a}{b} \right) \times 2`), 'a/b*2');
  });

  test('values that are already in the question are not treated as answers', () => {
    const facts = answerFacts(SECTIONS.slice(4), 'Solve x^2 - 5x + 6 = 0');
    assert.deepEqual(findLeaks('Find two numbers whose product is 6 and whose sum is -5.', facts), []);
    assert.ok(findLeaks('One root is 3.', facts).length > 0);
  });

  test('short text answers (for example a biology term) are protected too', () => {
    const bio: AnswerSection[] = [
      { heading: 'Hint — Think about water', text: 'This is osmosis across the membrane.', source: 'general-knowledge' },
      { heading: 'Answer', text: 'Osmosis.', source: 'general-knowledge' },
    ];
    const p = applyStudyPolicy(doc('hint', bio, [], { subject: 'biology', question: [block('Why do cells swell in pure water?')] }), UNLOCKED);
    assert.equal(p.leaksBlocked, 1);
    assert.doesNotMatch(JSON.stringify(p.doc.sections), /osmosis/i);
  });

  test('warnings (metadata) that would reveal the answer are replaced', () => {
    const p = applyStudyPolicy(doc('hint', SECTIONS, ['Engine result: x = 2 or x = 3', 'Unrelated note.']), UNLOCKED);
    assert.ok(p.doc.warnings.includes(WITHHELD_WARNING_REPLACEMENT));
    assert.ok(p.doc.warnings.includes('Unrelated note.'));
    assert.doesNotMatch(JSON.stringify(p.doc.warnings), /x = [23]/);
  });

  test('figures and plots are removed from shown hints (a drawing cannot be checked)', () => {
    const withPlot: AnswerSection[] = [{ ...SECTIONS[0]!, plots: [{ title: 'roots', series: [{ label: 'y', points: [[2, 0], [3, 0]] }] }], figures: [{ kind: 'table' }] } as AnswerSection, ...SECTIONS.slice(1)];
    const p = applyStudyPolicy(doc('hint', withPlot), UNLOCKED);
    assert.equal(p.doc.sections[0]!.plots, undefined);
    assert.equal((p.doc.sections[0] as { figures?: unknown }).figures, undefined);
    assert.ok(!composeResponse(p.doc, OPTS).blocks.some((b) => b.type === 'figure' || b.type === 'plot'));
  });

  test('without any hint, a conservative deterministic hint is shown', () => {
    const p = applyStudyPolicy(doc('hint', SECTIONS.slice(1)), UNLOCKED);
    assert.equal(p.standardHintUsed, true);
    assert.equal(p.doc.sections.length, 1);
    assert.deepEqual(applyStudyPolicy(doc('hint', SECTIONS.slice(1)), UNLOCKED), p, 'deterministic');
  });

  test('the composer enforces hint-only structurally even without the policy', () => {
    const r = composeResponse(doc('hint'), OPTS);
    assert.deepEqual(r.blocks.filter((b) => b.type === 'heading').map((b) => (b.type === 'heading' ? b.text : '')), ['Your question (as recognized)', 'Hint — Look for two numbers']);
    const noHints = composeResponse(doc('check-my-work', [SECTIONS[4]!]), OPTS);
    assert.doesNotMatch(renderPlainText(noHints), /x = 2/);
  });
});

describe('study modes: work checking, tutoring and full solutions', () => {
  test('check-my-work shows feedback and hints, never the solution', () => {
    const p = applyStudyPolicy(doc('check-my-work'), UNLOCKED);
    assert.deepEqual(p.doc.sections.map(sectionRole), ['hint', 'check']);
    assertNoAnswer(composeResponse(p.doc, OPTS));
    const leakyCheck: AnswerSection[] = [{ heading: 'Check — Line 2', text: 'Line 2 is wrong: it should be x = 3.', source: 'general-knowledge' }, SECTIONS[4]!];
    const q = applyStudyPolicy(doc('check-my-work', leakyCheck), UNLOCKED);
    assert.equal(q.leaksBlocked, 1);
    assert.ok(q.doc.sections[0]!.heading.startsWith(STANDARD_HINT_HEADING));
    assert.match(q.doc.sections[0]!.text, /Substitute your final result/);
  });

  test('tutoring shows the hints and at most one step', () => {
    const p = applyStudyPolicy(doc('tutor', [SECTIONS[0]!, SECTIONS[2]!, { heading: 'Step — Another', text: 'Next.', source: 'general-knowledge' }, SECTIONS[4]!]), UNLOCKED);
    assert.deepEqual(p.doc.sections.map((s) => s.heading), ['Hint — Look for two numbers', 'Step — Solve each factor']);
  });

  test('a step that gives the result away is withheld in tutoring', () => {
    const p = applyStudyPolicy(doc('tutor'), UNLOCKED);
    // The first step "(x - 2)(x - 3) = 0" does not state x = 2, but the hint stays and the
    // second step is withheld; nothing shown states an answer equation.
    assert.ok(p.doc.sections.length >= 1);
    for (const s of p.doc.sections) assert.deepEqual(findLeaks(s.text, answerFacts(SECTIONS.slice(4), 'Solve x^2 - 5x + 6 = 0')), []);
  });

  test('full explanation shows everything with steps numbered in order', () => {
    const p = applyStudyPolicy(doc('full-explanation'), UNLOCKED);
    assert.equal(p.doc.sections.length, SECTIONS.length);
    assert.deepEqual(p.doc.sections.filter((s) => sectionRole(s) === 'step').map((s) => s.heading), ['Step 1 — Factor', 'Step 2 — Solve each factor']);
    assert.equal(p.doc.verified, true);
  });

  test('instant answers show everything unchanged', () => {
    const p = applyStudyPolicy(doc('instant'), UNLOCKED);
    assert.deepEqual(p.doc.sections, SECTIONS);
  });

  test('under a lock even a full-solution mode shows hints only', () => {
    const p = applyStudyPolicy(doc('full-explanation'), { locked: true, examActive: true });
    assert.equal(p.authorization.fullSolution, false);
    assertNoAnswer(composeResponse(p.doc, OPTS));
  });
});

describe('study modes: practice papers and protected answer keys', () => {
  const EXAM: PracticeExam = {
    title: 'Quadratics practice',
    questions: [
      { prompt: 'Solve x^2 - 7x + 12 = 0.', answer: 'x = 3 or x = 4', explanation: 'Factor as (x - 3)(x - 4).', topic: 'quadratics', difficulty: 2 },
      { prompt: 'Name the process by which water crosses a membrane.', answer: 'Osmosis', explanation: 'Water moves down its water potential gradient.', topic: 'cells', difficulty: 1 },
    ],
  };

  test('the paper has prompts only: no answers, no explanations, anywhere in the output', () => {
    const paper = composePracticePaper(EXAM.title, paperQuestions(EXAM), { ...OPTS, pageIndex: 0 });
    const all = everything(paper);
    assert.doesNotMatch(all, /Osmosis|x = 3 or x = 4|\(x - 3\)|water potential/);
    assert.match(all, /Practice paper/);
    assert.equal(paperLeaks(EXAM, renderPlainText(paper)), 0);
    assert.deepEqual(Object.keys(paperQuestions(EXAM)[0]!).sort(), ['difficulty', 'prompt', 'topic']);
  });

  test('paperLeaks detects an answer that slipped into a paper', () => {
    assert.equal(paperLeaks(EXAM, 'Question 2: Osmosis'), 1);
  });

  test('the answer key is a separate document, released only on a separate explicit request without locks', () => {
    const base = { paperRequestKey: 'act-v2-paper', requestKey: 'act-v2-key', lock: UNLOCKED, explicitRequest: true };
    assert.deepEqual(authorizeAnswerKey(EXAM, { ...base, lock: { locked: true, examActive: true } }), { ok: false, reason: 'exam-active' });
    assert.deepEqual(authorizeAnswerKey(EXAM, { ...base, lock: { locked: true, examActive: false } }), { ok: false, reason: 'locked' });
    assert.deepEqual(authorizeAnswerKey(EXAM, { ...base, explicitRequest: false }), { ok: false, reason: 'not-requested' });
    assert.deepEqual(authorizeAnswerKey(EXAM, { ...base, requestKey: 'act-v2-paper' }), { ok: false, reason: 'same-request' });
    assert.deepEqual(authorizeAnswerKey({ ...EXAM, questions: [] }, base), { ok: false, reason: 'empty' });
    const key = answerKeyFor(EXAM, base, { recognizer: OPTS.recognizer, llmName: 'stub', now: OPTS.now, pageIndex: 0 });
    assert.ok(key.ok);
    assert.equal(key.response.requestKey, 'act-v2-key');
    assert.match(key.response.title, /^Answer key · p1 · /);
    assert.match(renderPlainText(key.response), /Answer: Osmosis/);
    const paper = composePracticePaper(EXAM.title, paperQuestions(EXAM), { ...OPTS, requestKey: 'act-v2-paper', pageIndex: 0 });
    assert.notEqual(paper.title, key.response.title);
  });

  test('topics are parsed from the request text, bounded and de-duplicated', () => {
    assert.deepEqual(practiceTopics({ question: [block('Practice paper on: quadratics, cell transport\nforces; quadratics')] }), ['quadratics', 'cell transport', 'forces']);
    assert.deepEqual(practiceTopics({ question: [] }), []);
    assert.equal(practiceTopics({ question: [block(Array.from({ length: 20 }, (_, i) => `t${i}`).join(','))] }).length, 5);
  });
});

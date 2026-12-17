// Section E end to end: study modes through activation, composition and delivery (mock tablet,
// memory store, LLM stub, mock StudyService). Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { PracticeExam, StudyService } from '../../../src/contracts/index.ts';
import { STANDARD_HINT_HEADING } from '../../../src/ai/study.ts';
import { renderPlainText } from '../../../src/output/compose/index.ts';
import { createStubLlm } from '../../mocks/stubLlm.ts';
import { QUADRATIC } from '../../fixtures/recognition/synthetic.ts';
import { flowHarness as harness, latin1 } from '../../fixtures/ai/flowHarness.ts';

const EXAM: PracticeExam = {
  title: 'Synthetic practice',
  questions: [
    { prompt: 'Solve x^2 - 7x + 12 = 0.', answer: 'x = 3 or x = 4', explanation: 'Factor as (x - 3)(x - 4).', topic: 'quadratics', difficulty: 2 },
    { prompt: 'A 4 kg mass accelerates at 2 m/s^2. Find the net force.', answer: '8 N', explanation: 'F = ma = 4 × 2.', topic: 'forces', difficulty: 1 },
  ],
};

function mockStudy() {
  const calls: string[][] = [];
  const service: StudyService = {
    summarize: async () => '', studyGuide: async () => '', flashcards: async () => [],
    practiceExam: async (topics) => { calls.push([...topics]); return EXAM; },
    record: async () => { throw new Error('learning memory must not be used'); },
    weakTopics: async () => [],
  };
  return { service, calls };
}

const ANSWER_LEAKS = [/x = 2\b/, /x = 3\b/, /\(x - 2\)/, /\(x-2\)/, /\(2\) Tj/, /\(3\) Tj/, /or \(?x/];

describe('study modes end to end', () => {
  test('hint-only: the delivered PDF, the stored response and the conversation memory hold no answer', async () => {
    const h = await harness('hint', { memory: true });
    const [r] = await h.write(QUADRATIC);
    assert.deepEqual(r!.outcomes.map((o) => o.status), ['composed']);
    const response = r!.responses[0]!;
    const text = renderPlainText(response);
    assert.match(text, /Hint — Look for two numbers/);
    assert.match(text, /full solution is held back/);
    for (const re of ANSWER_LEAKS) assert.doesNotMatch(text + JSON.stringify(response), re);

    const reports = await h.delivery.deliverPending(new AbortController().signal);
    assert.deepEqual(reports.map((x) => x.status), ['delivered']);
    const pdf = latin1(h.device.uploads[0]!.pdf);
    for (const re of ANSWER_LEAKS) assert.doesNotMatch(pdf, re);
    assert.doesNotMatch(h.device.uploads[0]!.title, /x = |2 or 3/);

    const turns = await h.memory!.recent(h.maths);
    assert.equal(turns.length, 1);
    for (const re of ANSWER_LEAKS) assert.doesNotMatch(turns[0]!.answer, re);
  });

  test('hint-only: a generated hint that reveals the answer is replaced by a standard hint', async () => {
    const leaky = JSON.stringify({ sections: [{ role: 'hint', heading: 'Shortcut', text: 'Just check x = 3 first.' }, { role: 'answer', heading: 'Solutions', text: 'x = 2 or x = 3' }] });
    const h = await harness('hint', { llm: createStubLlm(() => leaky) });
    const [r] = await h.write(QUADRATIC);
    const response = r!.responses[0]!;
    const text = renderPlainText(response);
    assert.match(text, new RegExp(STANDARD_HINT_HEADING.replace(/[()]/g, '\\$&')));
    assert.match(text, /Standard study hint/);
    for (const re of ANSWER_LEAKS) assert.doesNotMatch(text + JSON.stringify(response), re);
    assert.ok(response.warnings.some((w) => /revealed the answer/.test(w)));
  });

  test('full explanation: everything is shown, steps numbered', async () => {
    const h = await harness('full-explanation');
    const [r] = await h.write(QUADRATIC);
    const text = renderPlainText(r!.responses[0]!);
    assert.match(text, /x = 2 or x = 3/);
    assert.match(text, /Step 1 — Factor/);
  });

  test('exam preparation: the practice paper is delivered without answers; the answer key is not', async () => {
    const study = mockStudy();
    const h = await harness('exam-preparation', { study: study.service });
    const [r] = await h.write([{ text: 'Practice paper on: quadratics, forces', line: 0 }, { text: 'ANSWER', line: 1 }]);
    assert.deepEqual(study.calls, [['quadratics', 'forces']]);
    assert.equal(h.llm.name !== '' && (h.llm as ReturnType<typeof createStubLlm>).calls.length, 0, 'the paper needs no chatbot call');
    const paper = r!.responses[0]!;
    assert.match(paper.title, /^Practice paper · p1 · /);
    await h.delivery.deliverPending(new AbortController().signal);
    assert.equal(h.device.uploads.length, 1, 'only the paper is delivered');
    const pdf = latin1(h.device.uploads[0]!.pdf);
    assert.match(pdf, /\(Question\) Tj/);
    for (const re of [/x = 3 or/, /\(8\) Tj \/F\d [\d.]+ Tf 0 Ts \( \) Tj \/F\d [\d.]+ Tf 0 Ts \(N\)/, /Factor as/, /F = ma/]) assert.doesNotMatch(pdf, re);
  });

  test('exam preparation without topics asks for them instead of guessing', async () => {
    const study = mockStudy();
    const h = await harness('exam-preparation', { study: study.service });
    const [r] = await h.write([{ text: 'Practice paper', line: 0 }, { text: 'ANSWER', line: 1 }]);
    assert.deepEqual(r!.outcomes.map((o) => o.status), ['clarification']);
    assert.equal(study.calls.length, 0);
  });

  // R9-E01 (Agent 9) / R-C1 (Agent 5), owner-approved; Agent 10's patch be3b362 incorporated. Agent 4 (5bbe1e6)
  // refuses a paper none of whose topics has questions with StudyError code NEEDS_CLARIFICATION (field 'topics';
  // its message never repeats the handwritten topics). Shaped here structurally: nothing is imported from src/study.
  const needsTopics = () => Object.assign(new Error('study input needs clarification: topics'), { name: 'StudyError', code: 'NEEDS_CLARIFICATION', field: 'topics' });
  for (const [label, practiceExam] of [
    ['topics with no practice questions (refused NEEDS_CLARIFICATION)', async () => { throw needsTopics(); }],
    ['a paper returned without questions', async () => ({ title: 'Synthetic practice', questions: [] })],
  ] as const) {
    test(`exam preparation: ${label} gets the topics clarification, never an empty paper`, async () => {
      const study = mockStudy();
      const llm = createStubLlm(() => { throw new Error('no model call for a practice paper'); });
      const h = await harness('exam-preparation', { study: { ...study.service, practiceExam }, llm });
      const [r] = await h.write([{ text: 'Practice exam on: vectors', line: 0 }, { text: 'ANSWER', line: 1 }]);
      assert.deepEqual(r!.outcomes.map((o) => o.status), ['clarification']);
      assert.equal(r!.responses.length, 1, 'the owner was not told what is missing');
      const text = renderPlainText(r!.responses[0]!);
      assert.match(text, /Please name the topics/);
      assert.match(text, /No questions were found for the topics written/);
      assert.doesNotMatch(text, /^## (Question|Practice)/m, 'a paper was composed');
      assert.match(r!.responses[0]!.title, /^AI response · /, 'titled as a paper');
      assert.deepEqual(r!.responses[0]!.warnings, ['clarify-topics']);
      assert.equal(llm.calls.length, 0);
      await h.delivery.deliverPending(new AbortController().signal);
      assert.equal(h.device.uploads.length, 1, 'the clarification is delivered');
      assert.doesNotMatch(latin1(h.device.uploads[0]!.pdf), /\(Question\) Tj/);
    });
  }

  test('exam preparation: any OTHER practiceExam failure still fails closed (no clarification, no paper)', async () => {
    for (const thrown of [Object.assign(new Error('synthetic storage fault'), { code: 'STORAGE_REJECTED' }), new TypeError('synthetic bug'), Object.assign(new Error('x'), { code: 'needs_clarification' })]) {
      const study = mockStudy();
      const h = await harness('exam-preparation', { study: { ...study.service, practiceExam: async () => { throw thrown; } } });
      const [r] = await h.write([{ text: 'Practice exam on: quadratics', line: 0 }, { text: 'ANSWER', line: 1 }]);
      assert.deepEqual(r!.outcomes, [{ ledgerKey: r!.outcomes[0]!.ledgerKey, status: 'failed', code: 'internal' }], thrown.message);
      assert.equal(r!.responses.length, 0);
      await h.delivery.deliverPending(new AbortController().signal);
      assert.equal(h.device.uploads.length, 0);
    }
  });

  test('an exam lock blocks every study mode: nothing is read, generated or delivered', async () => {
    const study = mockStudy();
    const h = await harness('exam-preparation', { study: study.service });
    await h.lock.pcExamLock(new Date('2026-12-14T12:00:00Z'));
    const [r] = await h.write([{ text: 'Practice paper on: quadratics', line: 0 }, { text: 'ANSWER', line: 1 }]);
    assert.equal(r!.status, 'locked');
    assert.equal(r!.responses.length, 0);
    assert.equal(study.calls.length, 0);
    await h.delivery.deliverPending(new AbortController().signal);
    assert.equal(h.device.uploads.length, 0);
  });
});

// #15 (Codex 2 audit §2): the study policy and the answer-key decision fail closed on anything but an
// explicit, well-formed unlocked state. Codex 2's probe: authorizeAnswerKey refused {locked:false,
// examActive:true} but authorized {locked:false} and {} (a missing exam state read as "no exam").
// Synthetic only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AnswerDocument, AnswerRequest, PracticeExam } from '../../../src/contracts/index.ts';
import { applyStudyPolicy, authorizeAnswerKey, authorizeSolution } from '../../../src/ai/study.ts';

const EXAM: PracticeExam = { title: 'Synthetic practice', questions: [{ prompt: 'p', answer: 'a', explanation: 'e', topic: 't', difficulty: 1 }] as never };
const UNLOCKED = { locked: false, examActive: false };
/** Malformed or partial states from a JS boundary: none of them is an explicit "unlocked, no exam". */
const MALFORMED: unknown[] = [
  {}, { locked: false }, { examActive: false }, { locked: 0, examActive: false }, { locked: false, examActive: 0 },
  { locked: 'false', examActive: false }, { locked: false, examActive: null }, { locked: false, examActive: undefined },
  null, undefined, 'unlocked', [], [false, false],
];
const request = (mode: AnswerRequest['mode']): Pick<AnswerRequest, 'mode' | 'hintsFirst'> => ({ mode, hintsFirst: false });

describe('#15: exam policy fails closed on missing or malformed lock state', () => {
  test('answer key: refused for every malformed state (Codex 2 probe), released only for the explicit unlocked state', () => {
    const base = { paperRequestKey: 'paper-1', requestKey: 'key-1', explicitRequest: true };
    for (const lock of MALFORMED) {
      const d = authorizeAnswerKey(EXAM, { ...base, lock: lock as never });
      assert.equal(d.ok, false, `released with ${JSON.stringify(lock)}`);
    }
    assert.deepEqual(authorizeAnswerKey(EXAM, { ...base, lock: { locked: false, examActive: true } }), { ok: false, reason: 'exam-active' });
    assert.deepEqual(authorizeAnswerKey(EXAM, { ...base, lock: { locked: false } as never }), { ok: false, reason: 'locked' });
    assert.deepEqual(authorizeAnswerKey(EXAM, { ...base, lock: UNLOCKED }), { ok: true });
  });

  test('answer key: the request must be explicit (exactly true) and name two different, non-empty request keys', () => {
    const ok = { paperRequestKey: 'paper-1', requestKey: 'key-1', explicitRequest: true, lock: UNLOCKED };
    for (const explicitRequest of [1, 'true', 'yes', {}, undefined]) assert.equal(authorizeAnswerKey(EXAM, { ...ok, explicitRequest: explicitRequest as never }).ok, false, String(explicitRequest));
    for (const k of ['', 42, null, undefined, 'x'.repeat(300)]) {
      assert.equal(authorizeAnswerKey(EXAM, { ...ok, paperRequestKey: k as never }).ok, false, `paper key ${String(k).slice(0, 10)}`);
      assert.equal(authorizeAnswerKey(EXAM, { ...ok, requestKey: k as never }).ok, false, `key ${String(k).slice(0, 10)}`);
    }
    assert.equal(authorizeAnswerKey({ title: 't', questions: undefined } as never, ok).ok, false);
  });

  test('full solutions: withheld for every malformed state, in every mode that would show them', () => {
    for (const mode of ['instant', 'full-explanation', 'exam-preparation', 'adaptive'] as const) {
      assert.equal(authorizeSolution(request(mode), UNLOCKED, false).fullSolution, true, `control ${mode}`);
      for (const lock of MALFORMED) assert.deepEqual(authorizeSolution(request(mode), lock as never, false), { reveal: 'hints', fullSolution: false, reason: 'locked' }, `${mode} ${JSON.stringify(lock)}`);
    }
  });

  test('applyStudyPolicy: a malformed state never shows the final answer', () => {
    const doc = {
      request: { notebook: 'nb', snapshot: 's', pageIndex: 0, question: [{ kind: 'math', content: 'Solve 2x = 8', confidence: 0.95, bbox: { x: 0, y: 0, w: 1, h: 1 } }], context: [], subject: 'mathematics', mode: 'instant', detail: 'adaptive', hintsFirst: false },
      sections: [{ heading: 'Answer', text: 'x = 4', source: 'engine' }], warnings: [], verified: true,
    } as unknown as AnswerDocument;
    const shown = (lock: unknown) => applyStudyPolicy(doc, lock as never).doc.sections.map((s) => s.text).join('\n');
    assert.match(shown(UNLOCKED), /x = 4/, 'control');
    for (const lock of MALFORMED) assert.doesNotMatch(shown(lock), /x = 4/, JSON.stringify(lock));
  });
});

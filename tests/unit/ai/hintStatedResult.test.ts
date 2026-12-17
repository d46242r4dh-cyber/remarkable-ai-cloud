// P1f (Agent 9 R9-L02, High): in guided modes the engine's result is withheld and its remaining
// sections only restate the givens (and number their own hints), so the withheld-fact guard has
// no result to compare with. A model hint that STATES a new value must still be replaced.
// Synthetic documents shaped like the physics engine's guided output; no solver is imported.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AnswerDocument, AnswerSection, StudyMode } from '../../../src/contracts/index.ts';
import { STANDARD_HINT_HEADING, applyStudyPolicy } from '../../../src/ai/study.ts';

const UNLOCKED = { locked: false, examActive: false };
const CART = 'A 5 kg cart accelerates at 2 m/s^2. Find the net force.';
const engine = (heading: string, text: string): AnswerSection => ({ heading, text, source: 'engine' });
const ENGINE_GUIDED: AnswerSection[] = [
  engine('Interpreted question', 'Known: m = 5 kg; a = 2 m/s^2\nUnknown: net force (F)'),
  engine('Hints', 'Hint 1: List what you know and what you need.\nHint 2: Which law links force, mass and acceleration?\nHint 3: Substitute and keep the units.'),
  engine('Notes', 'Assumption: F is the net (resultant) force on the object.'),
];
function guided(mode: StudyMode, hintText: string, question = CART): AnswerDocument {
  return {
    request: { notebook: 'nb' as never, snapshot: 's' as never, pageIndex: 0, question: [{ kind: 'text', content: question, confidence: 0.95, bbox: { x: 0, y: 0, width: 100, height: 20 } }], context: [], subject: 'physics', mode, detail: 'adaptive', hintsFirst: true },
    sections: [...ENGINE_GUIDED, { heading: 'Hint', text: hintText, source: 'general-knowledge' }], verified: true, warnings: [],
  } as AnswerDocument;
}
const shownText = (d: AnswerDocument) => d.sections.map((s) => `${s.heading}\n${s.text}`).join('\n');

describe('R9-L02: a hint stating the withheld result is replaced in every guided mode', () => {
  for (const mode of ['hint', 'tutor', 'check-my-work'] as StudyMode[]) {
    for (const leak of ['F = 10 N', 'The net force is 10 N.', 'F = 0.01 kN', 'So F equals ten newtons.']) {
      test(`${mode}: "${leak}"`, () => {
        const r = applyStudyPolicy(guided(mode, leak), UNLOCKED);
        assert.ok(!shownText(r.doc).includes(leak), shownText(r.doc));
        assert.ok(r.doc.sections.some((s) => s.heading.startsWith(STANDARD_HINT_HEADING)));
      });
    }
  }
  test('controls: method hints, and statements of the question\'s own values, are still shown', () => {
    for (const ok of ['Use Newton\'s second law: multiply the mass by the acceleration.', 'Here the mass is 5 kg; which law links mass and acceleration?', 'Start from t = 0.']) {
      const r = applyStudyPolicy(guided('hint', ok), UNLOCKED);
      assert.ok(shownText(r.doc).includes(ok), ok);
    }
  });
  test('known conservative limit (pre-existing, safe direction): restating "a = 2" is replaced, because the article "a" in the question reads as an unknown', () => {
    const r = applyStudyPolicy(guided('hint', 'Here m = 5 kg and a = 2 m/s^2.'), UNLOCKED);
    assert.ok(r.doc.sections.some((s) => s.heading.startsWith(STANDARD_HINT_HEADING)));
  });
});

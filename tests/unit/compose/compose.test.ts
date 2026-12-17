import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AnswerDocument, AnswerRequest } from '../../../src/contracts/index.ts';
import { parseModelResponse } from '../../../src/ai/index.ts';
import { INTERIM_NOTICE, chooseStyle, composeResponse, composeUnreadable, renderPlainText, responseTitle } from '../../../src/output/compose/index.ts';
import { JSON_REPLY, NB, QUADRATIC, SNAP, result } from '../../fixtures/recognition/synthetic.ts';

const question = result(QUADRATIC).blocks.filter((b) => b.content !== 'ANSWER');
function doc(over: Partial<AnswerRequest> = {}, verified = false): AnswerDocument {
  const parsed = parseModelResponse(JSON_REPLY);
  if (!parsed.ok) throw new Error('fixture');
  const request: AnswerRequest = { notebook: NB, snapshot: SNAP, pageIndex: 2, question, context: [], subject: 'mathematics', mode: 'adaptive', detail: 'adaptive', hintsFirst: true, ...over };
  return { request, sections: parsed.sections, verified, warnings: [] };
}
const opts = { requestKey: 'cmd-v1-abc', recognizer: { name: 'synthetic-fixture', mock: true }, llmName: 'stub', now: new Date('2026-12-14T14:05:00Z') };
const texts = (r: ReturnType<typeof composeResponse>) => JSON.stringify(r.blocks);

describe('response composition', () => {
  test('title has page and time only; request key is the ledger key; interim and mock are labelled', () => {
    const r = composeResponse(doc(), opts);
    assert.equal(r.title, 'AI response · p3 · 2026-12-14 140500');
    assert.equal(responseTitle(0, opts.now), 'AI response · p1 · 2026-12-14 140500');
    assert.equal(r.requestKey, 'cmd-v1-abc');
    assert.deepEqual(r.blocks[0], { type: 'notice', text: INTERIM_NOTICE });
    assert.match(texts(r), /synthetic test fixture \(MOCK\)/);
    assert.equal(r.provenance.recognition, 'mock');
    assert.doesNotMatch(r.title, /Solve|quadratic/);
  });

  test('the original handwriting is preserved verbatim as a transcript', () => {
    const r = composeResponse(doc(), opts);
    const t = r.blocks.find((b) => b.type === 'transcript');
    assert.ok(t && t.type === 'transcript');
    assert.deepEqual(t.lines.map((l) => l.text), question.map((b) => b.content));
    assert.match(INTERIM_NOTICE, /original page is unchanged/);
  });

  test('tutoring style with hints first withholds the full solution', () => {
    const r = composeResponse(doc({ mode: 'tutor' }), opts);
    assert.equal(r.style, 'tutoring');
    assert.match(texts(r), /Hint — Look for two numbers/);
    assert.doesNotMatch(texts(r), /x = 2 or x = 3/);
    assert.match(texts(r), /full solution is held back/);
  });

  test('concise style keeps the answer; detailed keeps every section', () => {
    const c = composeResponse(doc({ mode: 'instant', hintsFirst: false }), opts);
    assert.equal(c.style, 'concise');
    assert.match(texts(c), /x = 2 or x = 3/);
    assert.doesNotMatch(texts(c), /Look for two numbers/);
    const d = composeResponse(doc({ mode: 'full-explanation' }), opts);
    assert.equal(d.style, 'detailed');
    assert.equal(d.blocks.filter((b) => b.type === 'heading').length, 4);
    assert.ok(d.blocks.some((b) => b.type === 'latex'));
  });

  test('every section carries its source label; unverified AI output is flagged', () => {
    const r = composeResponse(doc({ mode: 'full-explanation' }), opts);
    assert.ok(r.blocks.filter((b) => b.type === 'source').every((b) => b.type === 'source' && b.source === 'general-knowledge'));
    assert.match(texts(r), /not been checked by a calculation engine/);
    assert.doesNotMatch(texts(composeResponse(doc({ mode: 'full-explanation' }), opts)).replace(/General knowledge[^"]*/, ''), /Verified by the calculation engine/);
  });

  test('adaptive style choice', () => {
    assert.equal(chooseStyle(doc()), 'tutoring');
    assert.equal(chooseStyle(doc({ hintsFirst: false })), 'detailed'); // three sections
    const short = doc({ hintsFirst: false });
    assert.equal(chooseStyle({ ...short, sections: short.sections.slice(2) }), 'concise');
    assert.equal(chooseStyle(doc({ detail: 'detailed', hintsFirst: false })), 'detailed');
  });

  test('an unreadable question gives a notice, not an answer', () => {
    const r = composeUnreadable({ request: doc().request }, opts, 'uncertain');
    assert.equal(r.provenance.llm, null);
    assert.match(texts(r), /could not be read reliably/);
  });

  test('plain-text preview renders every block type', () => {
    const text = renderPlainText(composeResponse(doc({ mode: 'full-explanation' }), opts));
    assert.match(text, /^AI response · p3/);
    assert.match(text, /\$\(x-2\)\(x-3\)=0\$/);
    assert.match(text, /\| Solve x\^2/);
  });
});

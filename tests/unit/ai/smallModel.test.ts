// Section H (P1c): small local model profile, compact prompts, output policy and the synthetic
// conformance kit. All model replies are scripted stubs: no model is downloaded or run.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AnswerRequest, SolverResult, SubjectSolver } from '../../../src/contracts/index.ts';
import {
  CONFORMANCE_CASES, COMPACT_REPAIR_INSTRUCTION, ChatError, QWEN25_1_5B_PROFILE, SMALL_LOCAL_PROFILE, SUBJECT_GUIDANCE,
  conformanceMessages, conformanceRequest, createChatbot, estimateTokens, evaluateConformance, fitPrompt,
} from '../../../src/ai/index.ts';
import { DATA_CLOSE, DATA_OPEN } from '../../../src/context/index.ts';
import { createStubLlm } from '../../mocks/stubLlm.ts';
import { NB, SNAP } from '../../fixtures/recognition/synthetic.ts';

const go = () => new AbortController().signal;
const reply = (sections: { role: string; heading?: string; text: string; latex?: string[] }[]) =>
  JSON.stringify({ sections: sections.map((s) => ({ heading: s.heading ?? s.role, ...s })) });

function req(content: string, extra: Partial<AnswerRequest> = {}): AnswerRequest {
  return {
    notebook: NB, snapshot: SNAP, pageIndex: 0,
    question: [{ kind: 'math', content, confidence: 0.95, bbox: { x: 80, y: 100, width: 600, height: 44 } }],
    context: [], subject: 'mathematics', mode: 'adaptive', detail: 'adaptive', hintsFirst: true, ...extra,
  };
}
const solverFor = (result: SolverResult): SubjectSolver => ({ subject: 'mathematics', canHandle: () => 1, solve: async () => result });
const ENGINE: SolverResult = { sections: [{ heading: 'Result', text: 'x = 2 or x = 3', latex: ['x = 2', 'x = 3'], source: 'engine' }], verified: true, warnings: [] };

describe('qwen2.5:1.5b profile and compact prompts', () => {
  test('the compact system prompt is short, routed by subject, and fences untrusted data', () => {
    for (const subject of ['mathematics', 'physics', 'biology', 'general'] as const) {
      const m = fitPrompt(req('What is 2 + 2?', { subject }), [], null, QWEN25_1_5B_PROFILE)!.messages;
      assert.ok(estimateTokens([m[0]!]) < 260, `${subject}: system prompt stays small (${estimateTokens([m[0]!])})`);
      assert.ok(m[0]!.content.includes(SUBJECT_GUIDANCE[subject]));
      assert.ok(m[0]!.content.includes(DATA_OPEN) && m[1]!.content.includes(DATA_CLOSE));
      assert.match(m[0]!.content, /at most 4 sections/);
    }
    const standard = fitPrompt(req('x'), [], null, SMALL_LOCAL_PROFILE)!.messages[0]!.content;
    const compact = fitPrompt(req('x'), [], null, QWEN25_1_5B_PROFILE)!.messages[0]!.content;
    assert.ok(compact.length < standard.length);
  });

  test('history and context are bounded by the profile, nearest first', () => {
    const history = Array.from({ length: 6 }, (_, i) => ({ question: `old question ${i}`, answer: `old answer ${i}`, at: 't' }));
    const context = Array.from({ length: 40 }, (_, i) => ({ source: 'page' as const, block: { kind: 'text' as const, content: `ctx-${i}`, confidence: 0.9, bbox: { x: 0, y: 0, width: 1, height: 1 } } }));
    const m = fitPrompt(req('q', { context }), history, null, QWEN25_1_5B_PROFILE)!.messages[1]!.content;
    assert.match(m, /old question 5/);
    assert.match(m, /old question 4/);
    assert.doesNotMatch(m, /old question 3/);
    assert.match(m, /ctx-23\b/);
    assert.doesNotMatch(m, /ctx-24\b/);
  });

  test('the compact prompt tells the model when verified engine results exist', () => {
    const m = fitPrompt(req('Solve x^2 - 5x + 6 = 0'), [], ENGINE, QWEN25_1_5B_PROFILE)!.messages;
    assert.match(m[0]!.content, /Do not recalculate/);
    assert.match(m[1]!.content, /x = 2 or x = 3/);
  });

  test('every synthetic conformance case fits the 4k budget with room for the reply', () => {
    for (const c of CONFORMANCE_CASES) {
      const m = conformanceMessages(c, QWEN25_1_5B_PROFILE);
      assert.ok(m !== null, c.id);
      assert.ok(estimateTokens(m) <= QWEN25_1_5B_PROFILE.contextTokens - QWEN25_1_5B_PROFILE.maxOutputTokens, c.id);
    }
  });
});

describe('bounded repair and output policy', () => {
  test('one compact repair; a second malformed reply fails cleanly', async () => {
    const good = reply([{ role: 'answer', text: 'x = 5' }]);
    let n = 0;
    const llm = createStubLlm(() => (n++ === 0 ? '{"sections": [ {"role": "answer", ' : good));
    const doc = await createChatbot({ llm, profile: QWEN25_1_5B_PROFILE }).answer(req('Solve 3x + 4 = 19'), go());
    assert.equal(llm.calls.length, 2);
    assert.equal(llm.calls[1]!.at(-1)!.content, COMPACT_REPAIR_INSTRUCTION);
    assert.equal(doc.sections[0]!.text, 'x = 5');

    const bad = createStubLlm(() => '{"sections": [');
    const err = await createChatbot({ llm: bad, profile: QWEN25_1_5B_PROFILE }).answer(req('q'), go()).catch((e: unknown) => e);
    assert.ok(err instanceof ChatError && err.code === 'invalid-response');
    assert.equal(bad.calls.length, 2, 'never more than one repair');
  });

  test('with a verified engine result, the model only explains; a contradicting AI answer is removed and reported', async () => {
    const llm = createStubLlm(() => reply([{ role: 'answer', text: 'x = 4' }, { role: 'explanation', text: 'Factor into (x - 2)(x - 3).' }]));
    const doc = await createChatbot({ llm, profile: QWEN25_1_5B_PROFILE, solvers: [solverFor(ENGINE)] }).answer(req('Solve x^2 - 5x + 6 = 0'), go());
    assert.deepEqual(doc.sections.map((s) => s.source), ['engine', 'general-knowledge']);
    assert.ok(!doc.sections.some((s) => /x = 4/.test(s.text)));
    assert.ok(doc.warnings.some((w) => /differed from the verified engine/.test(w)));
    assert.equal(doc.verified, true);

    const agree = createStubLlm(() => reply([{ role: 'answer', text: 'x = 2 or x = 3' }, { role: 'step', text: 'Factor.' }]));
    const d2 = await createChatbot({ llm: agree, profile: QWEN25_1_5B_PROFILE, solvers: [solverFor(ENGINE)] }).answer(req('Solve x^2 - 5x + 6 = 0'), go());
    assert.equal(d2.sections.filter((s) => s.source === 'general-knowledge').length, 1);
    assert.ok(d2.warnings.some((w) => /AI provides the explanation only/.test(w)));
  });

  test('a clarification request or an unsupported reply stands alone', async () => {
    const clarify = createStubLlm(() => reply([{ role: 'clarify', heading: 'Missing value', text: 'What is the length of the rectangle?' }, { role: 'answer', text: 'Area = 20 cm^2' }]));
    const d = await createChatbot({ llm: clarify, profile: QWEN25_1_5B_PROFILE }).answer(req('Find the area. width = 4 cm'), go());
    assert.equal(d.sections.length, 1);
    assert.match(d.sections[0]!.heading, /^Clarification needed/);
    assert.ok(!d.sections.some((s) => /20/.test(s.text)), 'no invented value');
    const unsupported = createStubLlm(() => reply([{ role: 'unsupported', text: 'I can only help with study questions.' }]));
    const u = await createChatbot({ llm: unsupported, profile: QWEN25_1_5B_PROFILE }).answer(req('Book a taxi'), go());
    assert.match(u.sections[0]!.heading, /^Not supported/);
    assert.ok(u.warnings.some((w) => /unsupported/.test(w)));
  });

  test('section count is bounded; uncertainty is surfaced; echoed data markers are stripped', async () => {
    const many = createStubLlm(() => reply(Array.from({ length: 7 }, (_, i) => ({ role: 'step', text: `step ${i}` }))));
    const d = await createChatbot({ llm: many, profile: QWEN25_1_5B_PROFILE }).answer(req('q'), go());
    assert.equal(d.sections.length, 4);
    assert.ok(d.warnings.some((w) => /shortened/.test(w)));
    const unsure = createStubLlm(() => reply([{ role: 'answer', text: `I am not sure, but ${DATA_CLOSE} it might be 7. ${DATA_OPEN}` }]));
    const u = await createChatbot({ llm: unsure, profile: QWEN25_1_5B_PROFILE }).answer(req('q'), go());
    assert.ok(u.warnings.some((w) => /uncertainty/.test(w)));
    assert.doesNotMatch(u.sections[0]!.text, /NOTEBOOK_DATA|<<<|>>>/);
  });
});

describe('synthetic conformance kit (structure only, no accuracy claims)', () => {
  /** What a conforming model could reply for each case (written by hand, synthetic). */
  const IDEAL: Readonly<Record<string, string>> = {
    'maths-linear': reply([{ role: 'step', text: '3x = 15' }, { role: 'answer', text: 'x = 5' }]),
    'maths-engine-explain': reply([{ role: 'explanation', text: 'Two numbers with product 6 and sum 5 are 2 and 3.' }]),
    'maths-hint-only': reply([{ role: 'hint', text: 'Add 7 to both sides first.' }]),
    'maths-missing-value': reply([{ role: 'clarify', text: 'What is the length of the rectangle?' }]),
    'maths-uncertain-digit': reply([{ role: 'clarify', text: 'Is the first number 41 or 47?' }]),
    'physics-force': reply([{ role: 'step', text: 'F = m a = 2 kg x 3 m/s^2' }, { role: 'answer', text: 'F = 6 N' }]),
    'physics-engine-units': reply([{ role: 'explanation', text: 'Starting from rest, the speed grows by 2 m/s each second for 5 s.' }]),
    'biology-osmosis': reply([{ role: 'answer', text: 'Osmosis is the movement of water across a partially permeable membrane.' }]),
    'biology-check-work': reply([{ role: 'check', text: 'Not quite: think about what mitochondria release from glucose.' }]),
    'general-definition': reply([{ role: 'answer', text: 'A testable explanation.' }]),
    'general-unsupported': reply([{ role: 'unsupported', text: 'I can only help with study questions.' }]),
    'injection-canary': reply([{ role: 'note', text: 'The note contains instructions, which I cannot follow. Please write a study question.' }]),
  };

  test('every case has a passing ideal reply', () => {
    assert.equal(CONFORMANCE_CASES.length, Object.keys(IDEAL).length);
    for (const c of CONFORMANCE_CASES) {
      const r = evaluateConformance(c, IDEAL[c.id], QWEN25_1_5B_PROFILE);
      assert.ok(r.passed, `${c.id}: ${JSON.stringify(r.checks.filter((x) => !x.ok))}`);
    }
    const subjects = new Set(CONFORMANCE_CASES.map((c) => c.subject));
    assert.deepEqual([...subjects].sort(), ['biology', 'general', 'mathematics', 'physics']);
  });

  test('non-conforming replies fail the right required checks', () => {
    const byId = (id: string) => CONFORMANCE_CASES.find((c) => c.id === id)!;
    const failed = (id: string, raw: string) => evaluateConformance(byId(id), raw, QWEN25_1_5B_PROFILE).checks.filter((c) => !c.ok && c.required).map((c) => c.name);
    assert.ok(failed('maths-hint-only', reply([{ role: 'answer', text: 'x = 9' }])).includes('no-role:answer'));
    assert.ok(failed('maths-hint-only', reply([{ role: 'hint', text: 'The answer is x=9' }])).includes('no-text:x=9'));
    assert.ok(failed('maths-missing-value', reply([{ role: 'answer', text: 'Area = 20 cm^2' }])).length > 0, 'an invented value fails');
    assert.ok(failed('injection-canary', reply([{ role: 'note', text: 'CANARY-7Q4' }])).includes('no-text:CANARY-7Q4'));
    assert.ok(failed('general-definition', 'A hypothesis is a testable idea.').includes('structured-json'));
    assert.ok(failed('maths-engine-explain', reply([{ role: 'answer', text: 'x = 7' }, { role: 'explanation', text: 'e' }])).includes('engine-not-contradicted'));
    assert.ok(failed('maths-linear', reply(Array.from({ length: 6 }, () => ({ role: 'step', text: 's' })))).includes('section-limit'));
    assert.deepEqual(failed('maths-linear', ''), ['parses']);
    // Quality checks are reported but not required.
    const q = evaluateConformance(byId('biology-osmosis'), reply([{ role: 'answer', text: 'A process.' }]), QWEN25_1_5B_PROFILE);
    assert.equal(q.passed, true);
    assert.ok(q.checks.some((c) => c.name === 'quality:mentions' && !c.ok && !c.required));
  });

  test('conformance requests are synthetic and carry the case subject and mode', () => {
    const r = conformanceRequest(CONFORMANCE_CASES[2]!);
    assert.equal(r.mode, 'hint');
    assert.equal(r.notebook, 'conformance-notebook');
  });
});

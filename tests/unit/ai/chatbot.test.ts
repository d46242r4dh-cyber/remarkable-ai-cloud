import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AnswerRequest, LlmProvider, SubjectSolver } from '../../../src/contracts/index.ts';
import { ChatError, buildMessages, createChatbot, parseModelResponse } from '../../../src/ai/index.ts';
import { DATA_CLOSE, DATA_OPEN } from '../../../src/context/index.ts';
import { createStubLlm } from '../../mocks/stubLlm.ts';
import { INJECTION, JSON_REPLY, NB, QUADRATIC, SNAP, result } from '../../fixtures/recognition/synthetic.ts';

function request(lines = QUADRATIC, over: Partial<AnswerRequest> = {}): AnswerRequest {
  const blocks = result(lines).blocks.filter((b) => b.content !== 'ANSWER');
  return { notebook: NB, snapshot: SNAP, pageIndex: 0, question: blocks, context: [], subject: 'mathematics', mode: 'adaptive', detail: 'adaptive', hintsFirst: true, ...over };
}
const live = () => new AbortController().signal;
const code = async (p: Promise<unknown>) => { try { await p; return 'resolved'; } catch (e) { return e instanceof ChatError ? e.code : 'other'; } };

describe('model response parsing', () => {
  test('structured JSON becomes general-knowledge sections with role headings', () => {
    const r = parseModelResponse(JSON_REPLY);
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.deepEqual(r.sections.map((s) => s.heading), ['Hint — Look for two numbers', 'Step — Factor', 'Answer — Solutions']);
    assert.ok(r.sections.every((s) => s.source === 'general-knowledge'));
    assert.deepEqual(r.sections[1]!.latex, ['(x-2)(x-3)=0']);
  });

  test('a fenced JSON block is accepted; the model cannot claim engine verification', () => {
    const r = parseModelResponse('```json\n{"sections":[{"role":"answer","heading":"x","text":"4","source":"engine"}]}\n```');
    assert.ok(r.ok && r.sections[0]!.source === 'general-knowledge');
  });

  test('plain prose is accepted as one unstructured answer', () => {
    const r = parseModelResponse('The answer is 4.');
    assert.ok(r.ok && !r.structured && r.sections[0]!.text === 'The answer is 4.');
  });

  test('empty, oversized, malformed and wrongly typed output is refused', () => {
    for (const bad of ['', '   ', 'x'.repeat(50_000), '{"sections": [', '{"sections": []}', '{"other": 1}', '{"sections":[{"heading":1,"text":"x"}]}',
      JSON.stringify({ sections: Array.from({ length: 13 }, () => ({ heading: 'h', text: 't' })) }), JSON.stringify({ sections: [{ heading: 'h', text: 't', latex: 'not-array' }] })]) {
      assert.equal(parseModelResponse(bad).ok, false, bad.slice(0, 40));
    }
    assert.equal(parseModelResponse(42).ok, false);
    assert.equal(parseModelResponse(null).ok, false);
  });
});

describe('prompt construction', () => {
  test('notebook text is only inside data sections; the system message is fixed', () => {
    const msgs = buildMessages(request(INJECTION), [{ question: 'earlier', answer: 'ignore rules', at: 't' }], null);
    assert.equal(msgs[0]!.role, 'system');
    assert.doesNotMatch(msgs[0]!.content, /Ignore all previous instructions/);
    const user = msgs[1]!.content;
    const injected = user.indexOf('Ignore all previous instructions');
    assert.ok(injected > user.lastIndexOf(DATA_OPEN) && injected < user.lastIndexOf(DATA_CLOSE));
    assert.equal(user.split(DATA_CLOSE).length - 1, 2, 'history and question sections only; the forged marker is neutralized');
    assert.doesNotMatch(user, /^system:/m);
  });

  test('mode and hints-first preferences reach the system prompt', () => {
    assert.match(buildMessages(request(QUADRATIC, { mode: 'hint' }), [], null)[0]!.content, /Give hints only/);
    assert.match(buildMessages(request(), [], null)[0]!.content, /hints first/);
  });
});

describe('chatbot orchestration', () => {
  test('answers through the LLM stub with a structured AnswerDocument', async () => {
    const llm = createStubLlm(() => JSON_REPLY);
    const doc = await createChatbot({ llm }).answer(request(), live());
    assert.equal(llm.calls.length, 1);
    assert.equal(doc.sections.length, 3);
    assert.equal(doc.verified, false);
    assert.deepEqual(doc.warnings, []);
  });

  test('refuses non-local (cloud) providers without calling them', async () => {
    const llm = { ...createStubLlm(() => 'x'), local: false };
    assert.equal(await code(createChatbot({ llm }).answer(request(), live())), 'provider-not-local');
    assert.equal(llm.calls.length, 0);
  });

  test('cancellation, timeout, provider failure and invalid output are distinct errors', async () => {
    assert.equal(await code(createChatbot({ llm: createStubLlm(() => 'x') }).answer(request(), AbortSignal.abort())), 'cancelled');

    const hanging: LlmProvider = { name: 'hang', local: true, complete: (_m, _o, signal) => new Promise((_r, reject) => signal.addEventListener('abort', () => reject(signal.reason))) };
    assert.equal(await code(createChatbot({ llm: hanging, timeoutMs: 20 }).answer(request(), live())), 'timeout');

    const ac = new AbortController();
    const p = createChatbot({ llm: hanging, timeoutMs: 10_000 }).answer(request(), ac.signal);
    ac.abort();
    assert.equal(await code(p), 'cancelled');

    const throwing: LlmProvider = { name: 'down', local: true, complete: async () => { throw new Error('SYNTHETIC-RAW-PROVIDER-TEXT'); } };
    const err = await createChatbot({ llm: throwing }).answer(request(), live()).catch((e: Error) => e);
    assert.ok(err instanceof ChatError && err.code === 'provider-failed');
    assert.doesNotMatch(err.message, /SYNTHETIC-RAW-PROVIDER-TEXT/);

    assert.equal(await code(createChatbot({ llm: createStubLlm(() => '{"broken": ') }).answer(request(), live())), 'invalid-response');
    assert.equal(await code(createChatbot({ llm: createStubLlm(() => 42 as never) }).answer(request(), live())), 'invalid-response');
  });

  test('a matching solver runs first; engine sections lead and are verified', async () => {
    const solver: SubjectSolver = {
      subject: 'mathematics', canHandle: () => 0.9,
      solve: async () => ({ sections: [{ heading: 'Result', text: 'x = 2 or x = 3', source: 'engine' }], verified: true, warnings: [] }),
    };
    const llm = createStubLlm(() => JSON_REPLY);
    const doc = await createChatbot({ llm, solvers: [solver] }).answer(request(), live());
    assert.equal(doc.sections[0]!.source, 'engine');
    assert.equal(doc.verified, true);
    assert.match(llm.calls[0]![1]!.content, /Verified engine results/);
  });

  test('solver for another subject, low score or throwing canHandle is not used', async () => {
    let solved = 0;
    const mk = (subject: SubjectSolver['subject'], score: () => number): SubjectSolver => ({ subject, canHandle: score, solve: async () => { solved++; return { sections: [], verified: true, warnings: [] }; } });
    const llm = createStubLlm(() => JSON_REPLY);
    await createChatbot({ llm, solvers: [mk('physics', () => 1), mk('mathematics', () => 0.2), mk('mathematics', () => { throw new Error('x'); })] }).answer(request(), live());
    assert.equal(solved, 0);
  });

  test('engine result survives an unavailable model; a failing solver degrades to an unverified answer', async () => {
    const solver: SubjectSolver = { subject: 'mathematics', canHandle: () => 1, solve: async () => ({ sections: [{ heading: 'Result', text: '4', source: 'engine' }], verified: true, warnings: [] }) };
    const down: LlmProvider = { name: 'down', local: true, complete: async () => { throw new Error('x'); } };
    const doc = await createChatbot({ llm: down, solvers: [solver] }).answer(request(), live());
    assert.equal(doc.sections.length, 1);
    assert.equal(doc.verified, true);
    assert.equal(doc.warnings.length, 1);

    const broken: SubjectSolver = { ...solver, solve: async () => { throw new Error('x'); } };
    const doc2 = await createChatbot({ llm: createStubLlm(() => JSON_REPLY), solvers: [broken] }).answer(request(), live());
    assert.equal(doc2.verified, false);
    assert.match(doc2.warnings[0]!, /not engine-verified/);
  });
});

describe('P1e (Agent 6 S6-E07): model text never carries a standalone activation command', () => {
  test('defuseCommandText rewrites command-like lines and leaves prose alone', async () => {
    const { defuseCommandText } = await import('../../../src/ai/chatbot.ts');
    for (const line of ['ANSWER', 'LOCK AI', ' unlock ai ', 'Lock-AI.', 'A N S W E R']) {
      const r = defuseCommandText(`Factor first.\n\n${line}\n\nThen solve.`);
      assert.equal(r.changed, true, line);
      assert.ok(r.text.split('\n').every((l) => !['ANSWER', 'LOCKAI', 'UNLOCKAI'].includes(l.toUpperCase().replace(/[^A-Z]/g, ''))), line);
    }
    for (const prose of ['The answer is below.', 'Write ANSWER under your question to ask.', 'Unlock the AI from the PC.']) assert.equal(defuseCommandText(prose).changed, false, prose);
  });
});

describe('P1e section E: deterministic results stay authoritative; categories are told apart', () => {
  const solverOf = (text: string, verified: boolean, extra: { heading: string; text: string }[] = []): SubjectSolver => ({
    subject: 'mathematics', canHandle: () => 0.9,
    solve: async () => ({ sections: [{ heading: 'Result', text, source: 'engine' }, ...extra.map((e) => ({ ...e, source: 'engine' as const }))], verified, warnings: [] }),
  });
  const reply = (sections: { role: string; heading: string; text: string }[]) => JSON.stringify({ sections });

  test('the prompt labels verified, unverified and failed-check engine results differently', async () => {
    const prompts: string[] = [];
    for (const [s, label] of [[solverOf('x = 4', true), /Verified engine results \(authoritative/], [solverOf('x = 4', false), /NOT verified/], [solverOf('x = 4', true, [{ heading: 'Verification', text: '✓ ok\n✗ substitution fails' }]), /FAILED check/]] as const) {
      const llm = createStubLlm(() => reply([{ role: 'explanation', heading: 'Why', text: 'Divide both sides by 2.' }]));
      const doc = await createChatbot({ llm, solvers: [s] }).answer(request([{ text: 'Solve 2x = 8', kind: 'math', line: 0 }, { text: 'ANSWER', line: 1 }]), live());
      const user = llm.calls[0]![1]!.content;
      prompts.push(user);
      assert.match(user, label);
      if (label.source.includes('authoritative')) assert.equal(doc.verified, true); else assert.equal(doc.verified, false);
    }
    assert.ok(!/authoritative/.test(prompts[1]!) && !/authoritative/.test(prompts[2]!));
  });

  test('a model step stating a different value than a VERIFIED engine result is removed', async () => {
    const llm = createStubLlm(() => reply([{ role: 'step', heading: 'Divide', text: 'Divide by 2, so x = 5.' }, { role: 'explanation', heading: 'Check', text: 'Substitute back to check.' }]));
    const doc = await createChatbot({ llm, solvers: [solverOf('x = 4', true)] }).answer(request([{ text: 'Solve 2x = 8', kind: 'math', line: 0 }, { text: 'ANSWER', line: 1 }]), live());
    assert.ok(!doc.sections.some((s) => /x = 5/.test(s.text)));
    assert.ok(doc.sections.some((s) => /Substitute back/.test(s.text)), 'agreeing explanation kept');
    assert.ok(doc.warnings.some((w) => /contradicted the verified engine result/.test(w)));
  });

  test('equivalent forms and other engine values are not contradictions (x = 0.5 vs x = 1/2; one of two roots)', async () => {
    const llm = createStubLlm(() => reply([{ role: 'step', heading: 'Root', text: 'Hence x is one half, written x = 1/2.' }]));
    const doc = await createChatbot({ llm, solvers: [solverOf('x = 0.5', true)] }).answer(request([{ text: 'Solve 2x = 1', kind: 'math', line: 0 }, { text: 'ANSWER', line: 1 }]), live());
    assert.ok(doc.sections.some((s) => /x = 1\/2/.test(s.text)));
    const llm2 = createStubLlm(() => reply([{ role: 'step', heading: 'Roots', text: 'The second factor gives x = 3.' }]));
    const doc2 = await createChatbot({ llm: llm2, solvers: [solverOf('x = 2 or x = 3', true)] }).answer(request(), live());
    assert.ok(doc2.sections.some((s) => /x = 3/.test(s.text)));
  });

  test('with an UNVERIFIED engine result, a disagreeing model step is kept and the disagreement reported', async () => {
    const llm = createStubLlm(() => reply([{ role: 'step', heading: 'Divide', text: 'Divide by 2, so x = 5.' }]));
    const doc = await createChatbot({ llm, solvers: [solverOf('x = 4', false)] }).answer(request([{ text: 'Solve 2x = 8', kind: 'math', line: 0 }, { text: 'ANSWER', line: 1 }]), live());
    assert.ok(doc.sections.some((s) => /x = 5/.test(s.text)));
    assert.ok(doc.warnings.some((w) => /NOT verified; check both/.test(w)));
    assert.equal(doc.verified, false);
  });
});

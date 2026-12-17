// Agent 6 S2-B — activation and authorization ACCEPTANCE scenario (synthetic, end to end through
// Agent 2's existing interfaces: lock controller, activation engine, answer flow, response store and
// delivery coordinator). No competing engine is implemented here: the harness only wires the real
// modules together with the in-memory store, the synthetic recognizer and a stub model.
//
// Each step of the owner-specified scenario is a separate test so the report shows exactly which
// steps hold today (invariants) and which depend on open findings (TODO, failing for the stated
// reason until the owner fixes them).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { needs, openFinding } from './support.ts';
import { A, ALL, CTX, authorizedStart, sig, strokesFor, world } from './activationHarness.ts';

describe('S6-ACC activation acceptance scenario (steps 1–12)', () => {
  test('steps 1–3: with the AI locked, a new ANSWER is never processed', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    await w.lock.pcLock();
    w.write('nb-1', 0, { text: 'Solve x^2 - 5x + 6 = 0', line: 2, kind: 'math' });
    w.write('nb-1', 0, { text: 'ANSWER', line: 3 });
    const r = await w.look('nb-1');
    assert.equal(r.status, 'locked');
    assert.equal(w.llm.calls.length, 0);
  });

  test('steps 4–8: after unlock, incomplete recognition and a missing notebook never release locked-period ANSWERs (independently verified fixed at Agent 2 3157df8; failed at 6f586fc)', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1', 'nb-2']);
    await w.lock.pcLock();
    // Both notebooks receive an ANSWER while locked; nb-2 is also a notebook the next sweep will miss.
    for (const nb of ['nb-1', 'nb-2']) { w.write(nb, 1, { text: 'Solve x^2 - 5x + 6 = 0', line: 0, kind: 'math' }); w.write(nb, 1, { text: 'ANSWER', line: 2 }); }
    await w.lock.pcUnlock();                                   // step 4: unlock begins (new epoch)
    w.failing.add('nb-1#1');                                   // step 5: the page with the ANSWER is unreadable
    await w.look('nb-1');
    await w.engine.completeBaselineSweepChecked((await w.lock.read()).epoch, ['nb-1']); // step 6: nb-2 missing
    w.failing.clear();                                         // step 7: recognition restored
    await w.look('nb-1');
    await w.look('nb-2');
    assert.equal(w.llm.calls.length, 0, 'an ANSWER written while locked was executed after unlock'); // step 8
    // Non-vacuity twin: an ANSWER written now, after complete looks, is answered.
    w.write('nb-1', 0, { text: 'Solve x + 1 = 3', line: 5, kind: 'math' }); w.write('nb-1', 0, { text: 'ANSWER', line: 6 });
    assert.equal(w.answered(await w.look('nb-1')), 1, 'twin: a new ANSWER after complete looks must be answered');
  });

  test('step 9: a genuinely new ANSWER after a complete baseline is answered exactly once', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    w.write('nb-1', 0, { text: 'Solve x^2 - 5x + 6 = 0', line: 2, kind: 'math' });
    w.write('nb-1', 0, { text: 'ANSWER', line: 3 });
    assert.equal(w.answered(await w.look('nb-1')), 1);
    assert.equal(w.answered(await w.look('nb-1')), 0);
    assert.equal(w.llm.calls.length, 1);
  });

  test('steps 10–12: a lock during generation invalidates the request; it is not delivered after a later unlock', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    w.write('nb-1', 0, { text: 'Solve x^2 - 5x + 6 = 0', line: 2, kind: 'math' });
    w.write('nb-1', 0, { text: 'ANSWER', line: 3 });
    w.setOnLlm(async () => { await w.lock.pcLock(); });    // step 10: lock while the model runs
    const r = await w.look('nb-1');
    // Counted where the call starts: a lock change may stop the call before the stub records it (#15).
    assert.equal(w.modelStarts(), 1, 'generation must have started for this step to be meaningful');
    assert.equal(w.answered(r), 0, 'a response was composed although the AI was locked during generation');
    w.setOnLlm(null);
    await w.lock.pcUnlock();                                  // step 11
    await w.delivery.deliverPending(sig());                   // step 12
    assert.deepEqual(w.uploads, []);
  });

  test('steps 10–12 (variant): a lock after composition but before delivery invalidates it across a later unlock (independently verified fixed at Agent 2 3157df8; failed at 6f586fc)', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    w.write('nb-1', 0, { text: 'Solve x^2 - 5x + 6 = 0', line: 2, kind: 'math' });
    w.write('nb-1', 0, { text: 'ANSWER', line: 3 });
    assert.equal(w.answered(await w.look('nb-1')), 1);
    await w.lock.pcLock();
    await w.lock.pcUnlock();
    await w.delivery.deliverPending(sig());
    assert.deepEqual(w.uploads, [], 'a response authorized under an earlier epoch was delivered');
  });
});

describe('S6-ACC related acceptance cases', () => {
  test('crash during lock persistence leaves the system locked (S6-D03) (independently verified fixed at Agent 2 3157df8; failed at 6f586fc)', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    const real = w.lock;
    let fail = true;
    const flaky = { ...real, read: () => real.read(), handwrittenLock: async () => { if (fail) throw new Error('synthetic crash'); return real.handwrittenLock(); } };
    const engine = A.createActivationEngine(w.store, flaky, { aiControlNotebook: null, identity: { notebookKey: async () => 'stable-key-nb-1', pageKey: async () => null } });
    w.write('nb-1', 0, { text: 'LOCK AI', line: 4 });
    const pages = [{ result: { snapshot: 's-lock', pageIndex: 0, blocks: w.pages.get('nb-1')![0]!.lines.map((l, i) => ({ kind: 'text', content: l.text, confidence: 0.98, bbox: { x: 80, y: 100 + l.line * 60, width: Math.max(20, l.text.length * 22), height: 44 } })) }, strokes: strokesFor(w.pages.get('nb-1')![0]!.lines, w.pages.get('nb-1')![0]!.seed) }];
    await engine.processBatch({ notebook: 'nb-1', pages }).catch(() => {});
    await engine.recover();
    fail = false;
    await engine.processBatch({ notebook: 'nb-1', pages }).catch(() => {});
    assert.equal((await real.read()).locked, true);
  });

  test('first-look LOCK AI after an unlock locks (S6-D04) (independently verified fixed at Agent 2 3157df8; failed at 6f586fc)', needs(...ALL), async () => {
    const w = world(['nb-1']);
    await w.lock.pcUnlock();
    w.write('nb-1', 0, { text: 'LOCK AI', line: 3 });
    await w.look('nb-1');
    assert.equal((await w.lock.read()).locked, true);
  });

  test('an answered ANSWER moved on the same page (stroke identity) is not answered again', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    w.write('nb-1', 0, { text: 'Solve x^2 - 5x + 6 = 0', line: 2, kind: 'math' });
    w.write('nb-1', 0, { text: 'ANSWER', line: 3 });
    assert.equal(w.answered(await w.look('nb-1')), 1);
    const p = w.pages.get('nb-1')![0]!;
    // Lasso-move the question and the command 5 lines down: same strokes, translated.
    w.pages.get('nb-1')![0] = { ...p, lines: p.lines.map((l) => (l.line >= 2 ? { ...l, line: l.line + 5 } : l)) };
    const moved = await w.look('nb-1');
    assert.equal(w.answered(moved), 0);
    assert.equal(w.llm.calls.length, 1);
  });

  test('an answered ANSWER copied to another page of the same notebook is not answered again', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    w.write('nb-1', 0, { text: 'Solve x^2 - 5x + 6 = 0', line: 2, kind: 'math' });
    w.write('nb-1', 0, { text: 'ANSWER', line: 3 });
    assert.equal(w.answered(await w.look('nb-1')), 1);
    const p = w.pages.get('nb-1')![0]!;
    w.pages.get('nb-1')!.push({ ...p });                     // identical strokes on a new page
    w.answered(await w.look('nb-1'));
    assert.equal(w.llm.calls.length, 1);
  });

  test('a command is never answered twice in one notebook, whatever the number of looks', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    w.write('nb-1', 0, { text: 'Solve x^2 - 5x + 6 = 0', line: 2, kind: 'math' });
    w.write('nb-1', 0, { text: 'ANSWER', line: 3 });
    for (let i = 0; i < 5; i++) w.answered(await w.look('nb-1'));
    assert.equal(w.llm.calls.length, 1);
  });
});

// S2: S6-E06 (S1: withheld hint-mode answers were written to conversation memory, by reading).
// Agent 2 6f586fc applies the study policy before the memory write; this verifies it end to end.
describe('S6-E06 withheld answers never persist (hint mode)', () => {
  const HIDDEN = JSON.stringify({ sections: [
    { role: 'hint', heading: 'Hint', text: 'Look for two numbers that multiply to 6 and add to 5.' },
    { role: 'answer', heading: 'Final answer', text: 'x = 2 or x = 3 A6WITHHELD' },
  ] });
  test('S6-E06: in hint mode the withheld answer reaches neither the response nor conversation memory', needs(...ALL, CTX), async () => {
    const w = await authorizedStart(['nb-1'], { mode: 'hint', memory: true, reply: HIDDEN });
    w.write('nb-1', 0, { text: 'Solve x^2 - 5x + 6 = 0', line: 2, kind: 'math' });
    w.write('nb-1', 0, { text: 'ANSWER', line: 3 });
    const r = await w.look('nb-1');
    assert.equal(w.answered(r), 1, JSON.stringify(r.outcomes));
    const shown = JSON.stringify(r.outcomes) + JSON.stringify(r.responses ?? '');
    assert.ok(!shown.includes('A6WITHHELD'), 'withheld answer in the composed result');
    let stored = '';
    for (const ns of ['activation', 'responses', 'study', 'learning-memory']) for (const k of await w.store.keys(ns)) stored += new TextDecoder().decode(await w.store.get(ns, k));
    assert.ok(stored.includes('Look for two numbers'), 'the shown hint should be remembered (test sanity)');
    assert.ok(!stored.includes('A6WITHHELD'), 'withheld answer persisted');
  });
});

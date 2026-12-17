// Agent 9 R9.1 §6 / §E: independent FUNCTIONAL re-verification of Agent 5's earlier activation
// findings against the CURRENT Agent 2 head (1046a27). This is not a security audit: lock-epoch
// security is Agent 6's (S6-I01). Each test states the behaviour a student would observe.
// Requires Agent 2 @ 1046a27. Synthetic data only; mock device.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { LlmMessage, LlmProvider } from '../../../src/contracts/index.ts';
import { needs } from './support.ts';
import { A2_MODULES, JSON_REPLY, Q, harness } from './harness.ts';

const NEEDS = [...A2_MODULES, 'tests/mocks/memoryStore.ts', 'tests/mocks/mockDevice.ts'];
const live = () => new AbortController().signal;

/** An LLM whose single reply is released by the test, so a lock change can happen mid-generation. */
function gatedLlm(): LlmProvider & { release(): void; readonly started: Promise<void> } {
  let release!: () => void; let started!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  const begun = new Promise<void>((r) => { started = r; });
  return {
    name: 'r9-gated', local: true, started: begun, release: () => release(),
    async complete(_m: readonly LlmMessage[], _o: unknown, signal: AbortSignal) { started(); await gate; signal.throwIfAborted(); return JSON_REPLY; },
  } as any;
}

describe('R9 activation: Agent 5 findings re-verified functionally', needs(...NEEDS), () => {
  test('a command written while locked is not answered after a PC unlock with a complete baseline', async () => {
    const h = await harness({ unlocked: false });
    h.setPage(h.nbA, 0, Q('Written while locked'));
    await h.unlockFromPc();
    const r = await h.handle(h.nbA);
    assert.equal(r.outcomes.length, 0, 'pre-existing command stays inert');
    h.setPage(h.nbA, 1, Q('Written after the unlock'));
    assert.equal((await h.handle(h.nbA)).outcomes.length, 1, 'a new command is answered');
  });

  test('A5 "partial baseline": a baseline whose recognition fails is refused, and the locked-era command stays inert once recognition recovers', async () => {
    const h = await harness({ unlocked: false });
    h.setPage(h.nbA, 0, Q('Written while locked'));
    await h.lock.pcUnlock();
    h.failRecognition(h.nbA, 0);
    const refused = await h.flow.baseline(h.nbA, await h.device.exportPages(h.nbA), live());
    assert.notEqual(refused, 'established', 'an incomplete baseline is not established');
    h.failRecognition(h.nbA, 0, false);
    // Before any complete baseline: the old command must not be treated as new.
    const early = await h.handle(h.nbA);
    assert.equal(early.outcomes.filter((o: any) => o.status !== 'suppressed-by-lock').length, 0, `no answer before a complete baseline: ${JSON.stringify(early.outcomes)}`);
    // Complete baseline now succeeds; the old command is still inert.
    for (const nb of [h.nbA, h.control]) assert.equal(await h.flow.baseline(nb, await h.device.exportPages(nb), live()), 'established');
    await h.engine.completeBaselineSweep((await h.lock.read()).epoch, [h.nbA, h.control]);
    assert.equal((await h.handle(h.nbA)).outcomes.length, 0, 'still inert after the complete baseline');
  });

  // Agent 5 (BRANCH-REVIEW, MEDIUM) and Agent 6 (S6-I01) own this finding; Agent 9 only records
  // what the student observes at the reviewed head. `stillUnlocked()` compares `locked` only.
  // R9.2 CP6: verified FIXED at A2 43cd500 / A3 d4ac3ea / A4 eedd9f5 (identical test, formerly a todo; fails on older heads).
  test('lock then unlock during generation: the earlier-epoch answer is not delivered (functional check of A5 epoch finding)', {}, async () => {
    const llm = gatedLlm();
    const h = await harness({ llm, timeoutMs: 60_000 });
    h.setPage(h.nbA, 0, Q('Asked before the lock'));
    const pending = h.handle(h.nbA);
    await llm.started;
    let r: any;
    try {
      const before = (await h.lock.read()).epoch;
      await h.lock.pcLock();
      await h.lock.pcUnlock(); // a new epoch (the baseline itself is refused as busy while the request runs)
      assert.notEqual((await h.lock.read()).epoch, before, 'the unlock started a new epoch');
    } finally { llm.release(); r = await pending; }
    const delivered = (await h.delivery.deliverPending(live())).filter((d: any) => d.status === 'delivered');
    assert.equal(delivered.length, 0, `answer from the earlier epoch delivered after lock→unlock (outcome ${JSON.stringify(r.outcomes.map((o: any) => o.status))})`);
  });

  test('a lock applied during generation (and not lifted) abandons the answer; nothing is delivered', async () => {
    const llm = gatedLlm();
    const h = await harness({ llm, timeoutMs: 60_000 });
    h.setPage(h.nbA, 0, Q('Asked before the lock'));
    const pending = h.handle(h.nbA);
    await llm.started;
    let r: any;
    try { await h.lock.pcLock(); } finally { llm.release(); r = await pending; }
    assert.ok(r.outcomes.every((o: any) => o.status !== 'composed'), JSON.stringify(r.outcomes));
    assert.equal((await h.delivery.deliverPending(live())).length, 0);
  });
});

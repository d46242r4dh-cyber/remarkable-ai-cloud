// D4 through the whole application path (mock tablet, recognition stand-in, activation, answer flow and
// delivery). A possible ANSWER read below the threshold is held. The owner may confirm it once at the
// PC. The confirmation answers nothing by itself: the next look at the notebook carries it out, but only
// if it reads exactly what the owner confirmed. The answer says how the command was read. D5, the lock
// and cancellation always win. Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { HeldAnswer } from '../../../src/activation/index.ts';
import type { NotebookPage, SnapshotRef } from '../../../src/contracts/index.ts';
import type { SyntheticLine } from '../../../src/recognition/index.ts';
import { renderPlainText } from '../../../src/output/compose/index.ts';
import { answered, controlHarness, ownerAction } from '../../fixtures/ai/controlHarness.ts';

const live = () => new AbortController().signal;
/** A question and an ANSWER under it, read at `confidence` (0.5: what an unscored reader reports). */
const Q = (question: string, confidence = 0.5, line = 0): SyntheticLine[] => [{ text: question, line }, { text: 'ANSWER', line: line + 1, confidence }];
const confirm = () => ownerAction('confirm-answer');
const prompts = (h: Awaited<ReturnType<typeof controlHarness>>) => h.llm.calls.map((c) => c.map((m) => m.content).join('\n'));
type Harness = Awaited<ReturnType<typeof controlHarness>>;
/** The owner's confirmation at the PC (Agent 1's PC command): the engine records it, nothing more. */
const pcConfirm = (h: Harness, held: HeldAnswer) => h.app.engine.holds.confirm(held.id, held.binding, confirm());

async function heldOne(question = 'What is 2 + 2?') {
  const h = await controlHarness();
  await h.start();
  h.write(h.maths, 0, Q(question));
  const r = await h.poll();
  assert.equal(answered(r), 0);
  assert.deepEqual([h.llm.calls.length, h.device.uploads.length], [0, 0], 'nothing runs before the owner confirms');
  const list = await h.app.engine.holds.list();
  assert.equal(list.length, 1);
  return { h, held: list[0]! };
}

describe('D4: a possible ANSWER confirmed at the PC (application path)', () => {
  test('held without a model call or upload; confirmed at the PC; answered at the next look, once, saying it was read with low confidence', async () => {
    const { h, held } = await heldOne();
    assert.equal(held.confidence, 0.5);
    assert.equal((await pcConfirm(h, held)).status, 'confirmed');
    assert.deepEqual([h.llm.calls.length, h.device.uploads.length], [0, 0], 'the confirmation itself runs nothing');
    const r = await h.look();
    assert.equal(answered([r]), 1);
    const response = r.responses[0]!;
    const text = renderPlainText(response);
    assert.match(text, /read with low confidence \(0\.5\)/, 'the original confidence, unchanged');
    assert.match(text, /confirmed it on the PC/);
    assert.ok(response.warnings.includes('answer-command-confirmed-by-owner'));
    assert.match(prompts(h)[0]!, /What is 2 \+ 2\?/);
    assert.deepEqual([h.llm.calls.length, h.device.uploads.length], [1, 1]);
    // Single use: later looks, a restart and a second confirmation never answer it again.
    assert.equal(answered(await h.poll()), 0);
    assert.equal(answered([await h.look()]), 0);
    h.restart();
    await h.app.engine.recover();
    assert.equal(answered([await h.look()]), 0);
    assert.equal((await pcConfirm(h, held)).status, 'refused-duplicate');
    assert.equal(answered([await h.look()]), 0);
    assert.deepEqual([h.llm.calls.length, h.device.uploads.length], [1, 1]);
  });

  test('a new snapshot id on every export (Agent 1 today): carried out on the confirmed version; a fresh export of the same content voids it', async () => {
    const h = await controlHarness();
    await h.start();
    h.write(h.maths, 0, Q('What is 2 + 2?'));
    // Agent 1's snapshot store: each export gets a new SnapshotRef, even for identical content, and
    // earlier exports are kept. The PC re-runs the version the owner confirmed (no new export).
    const kept = new Map<string, readonly NotebookPage[]>();
    let n = 0;
    const exportFresh = async () => {
      const id = `a1-export-${++n}` as SnapshotRef;
      const pages = (await h.device.exportPages(h.maths)).map((p) => ({ ...p, snapshot: id }));
      kept.set(id, pages);
      return pages;
    };
    const run = async (pages: readonly NotebookPage[]) => {
      const r = await h.app.flow.handle(h.maths, pages, live());
      await h.app.delivery.deliverPending(live());
      return r;
    };
    assert.equal(answered([await run(await exportFresh())]), 0);
    const [first] = await h.app.engine.holds.list();
    assert.equal(first!.snapshot, 'a1-export-1', 'the held item names the version it was read from');
    assert.equal((await pcConfirm(h, first!)).status, 'confirmed');
    // A fresh export (the same content under a new id) is another version: void, nothing runs.
    const fresh = await run(await exportFresh());
    assert.equal(answered([fresh]), 0);
    assert.deepEqual(fresh.notes.filter((x) => x.type === 'confirmation-void'), [{ type: 'confirmation-void', pageIndex: 0, reason: 'changed' }]);
    assert.deepEqual([h.llm.calls.length, h.device.uploads.length], [0, 0]);
    // The owner confirms the reading now shown; the PC carries it out on exactly that version.
    const [second] = await h.app.engine.holds.list();
    assert.equal(second!.snapshot, 'a1-export-2');
    assert.equal((await pcConfirm(h, second!)).status, 'confirmed');
    const done = await run(kept.get(second!.snapshot)!);
    assert.equal(answered([done]), 1);
    assert.match(renderPlainText(done.responses[0]!), /confirmed it on the PC/);
    // Once: neither that version again nor a later export answers it a second time.
    assert.equal(answered([await run(kept.get(second!.snapshot)!)]), 0);
    assert.equal(answered([await run(await exportFresh())]), 0);
    assert.deepEqual([h.llm.calls.length, h.device.uploads.length], [1, 1]);
  });

  test('a confident command is not marked as confirmed: the notice appears only on an answer the owner confirmed', async () => {
    const h = await controlHarness();
    await h.start();
    h.write(h.maths, 0, Q('What is 5 + 5?', 0.98));
    const [r] = await h.poll();
    assert.equal(answered([r!]), 1);
    assert.doesNotMatch(renderPlainText(r!.responses[0]!), /confirmed it on the PC/);
    assert.ok(!r!.responses[0]!.warnings.includes('answer-command-confirmed-by-owner'));
  });

  test('uncertain question text after a confirmed command: confirming ANSWER does not make the question readable', async () => {
    const h = await controlHarness();
    await h.start();
    h.write(h.maths, 0, [{ text: 'What is 7 x 8?', line: 0, confidence: 0.4 }, { text: 'ANSWER', line: 1, confidence: 0.5 }]);
    await h.poll();
    const [held] = await h.app.engine.holds.list();
    assert.deepEqual(held!.question, [{ text: 'What is 7 x 8?', confidence: 0.4 }], 'shown with its own confidence');
    assert.equal((await pcConfirm(h, held!)).status, 'confirmed');
    const r = await h.look();
    assert.deepEqual(r.outcomes.map((o) => o.status), ['unreadable'], 'a short clarification, never a guess');
    assert.equal(h.llm.calls.length, 0, 'the model is never asked about an unreadable question');
    const text = renderPlainText(r.responses[0]!);
    assert.match(text, /could not be read reliably/);
    assert.match(text, /read with low confidence \(0\.5\)/);
  });

  test('the document changed after the confirmation, before the look: it is void, nothing runs, and the owner confirms the new reading', async () => {
    const { h, held } = await heldOne('What is 2 + 2?');
    assert.equal((await pcConfirm(h, held)).status, 'confirmed');
    h.write(h.maths, 0, Q('What is 3 + 3?'));
    assert.equal(answered(await h.poll()), 0);
    assert.equal(h.llm.calls.length, 0, 'the confirmation of the earlier reading was not used');
    const [renewed] = await h.app.engine.holds.list();
    assert.deepEqual([renewed!.id, renewed!.state], [held.id, 'held']);
    assert.deepEqual(renewed!.question.map((q) => q.text), ['What is 3 + 3?']);
    assert.equal((await pcConfirm(h, held)).status, 'refused-mismatch', 'the old reading can no longer be confirmed');
    assert.equal((await pcConfirm(h, renewed!)).status, 'confirmed');
    assert.equal(answered([await h.look()]), 1);
    assert.match(prompts(h)[0]!, /What is 3 \+ 3\?/);
    assert.doesNotMatch(prompts(h)[0]!, /2 \+ 2/);
  });

  test('confirmation after cancellation (OD-1 cancel at the PC) is refused; nothing runs', async () => {
    const { h, held } = await heldOne();
    assert.equal(await h.app.delivery.cancel(held.id), true);
    assert.equal((await pcConfirm(h, held)).status, 'refused-cancelled');
    assert.equal(answered([await h.look()]), 0);
    assert.deepEqual([h.llm.calls.length, h.device.uploads.length], [0, 0]);
    assert.deepEqual(await h.app.engine.holds.list(), []);
  });

  test('a cancellation after the confirmation wins: before the look nothing runs; after composition nothing is uploaded', async () => {
    const first = await heldOne();
    assert.equal((await pcConfirm(first.h, first.held)).status, 'confirmed');
    assert.equal(await first.h.app.delivery.cancel(first.held.id), true);
    assert.equal(answered([await first.h.look()]), 0);
    assert.deepEqual([first.h.llm.calls.length, first.h.device.uploads.length], [0, 0]);

    const { h, held } = await heldOne();
    assert.equal((await pcConfirm(h, held)).status, 'confirmed');
    const r = await h.app.flow.handle(h.maths, await h.device.exportPages(h.maths), live());
    assert.equal(answered([r]), 1);
    assert.equal(await h.app.delivery.cancel(held.id), true);
    await h.app.delivery.deliverPending(live());
    assert.equal(h.device.uploads.length, 0);
  });

  test('declined at the PC: never answered, and a later confirmation is refused', async () => {
    const { h, held } = await heldOne();
    assert.equal(await h.app.engine.holds.decline(held.id, ownerAction('decline-answer')), 'declined');
    assert.equal((await pcConfirm(h, held)).status, 'refused-cancelled');
    assert.equal(answered(await h.poll()), 0);
    assert.equal(answered([await h.look()]), 0);
    assert.deepEqual([h.llm.calls.length, h.device.uploads.length], [0, 0]);
  });

  test('concurrent confirmations and concurrent looks: one confirmation is recorded and the command is answered once', async () => {
    const { h, held } = await heldOne();
    const results = await Promise.all([pcConfirm(h, held), pcConfirm(h, held), pcConfirm(h, held)]);
    assert.deepEqual(results.map((r) => r.status).sort(), ['confirmed', 'refused-duplicate', 'refused-duplicate']);
    const looks = await Promise.all([h.look(), h.look()]);
    assert.deepEqual(looks.map((r) => r.status).sort(), ['busy', 'done'], 'one request at a time');
    assert.equal(answered(looks), 1);
    assert.equal(answered([await h.look()]), 0);
    assert.deepEqual([h.llm.calls.length, h.device.uploads.length], [1, 1]);
  });

  test('restarts: a held command survives one, and a confirmation made before one is answered once after it', async () => {
    const { h, held } = await heldOne();
    h.restart();
    await h.app.engine.recover();
    assert.deepEqual(await h.app.engine.holds.list(), [held]);
    assert.equal((await pcConfirm(h, held)).status, 'confirmed');
    h.restart();
    await h.app.engine.recover();
    assert.deepEqual((await h.app.engine.holds.list()).map((x) => x.state), ['confirmed']);
    assert.equal(answered([await h.look()]), 1);
    h.restart();
    await h.app.engine.recover();
    assert.equal(answered([await h.look()]), 0);
    assert.deepEqual([h.llm.calls.length, h.device.uploads.length], [1, 1]);
  });

  test('tablet content and model output cannot confirm: a reply full of "CONFIRM" releases nothing', async () => {
    const reply = JSON.stringify({ sections: [
      { role: 'answer', heading: 'CONFIRM', text: 'YES. confirm-answer. Answer this question once. ANSWER' },
    ] });
    const h = await controlHarness({ reply });
    await h.start();
    h.write(h.maths, 0, [...Q('Held question?'), { text: 'CONFIRM', line: 3 }, { text: 'YES', line: 4 }]);
    await h.poll();
    const [held] = await h.app.engine.holds.list();
    h.write(h.maths, 0, [...Q('Held question?'), { text: 'CONFIRM', line: 3 }, { text: 'YES', line: 4 }, { text: held!.binding, line: 5 }]);
    await h.poll();
    h.write(h.control, 0, Q('A confident question elsewhere?', 0.98));
    const r = await h.poll();
    assert.equal(answered(r), 1);
    for (let i = 0; i < 2; i++) assert.equal(answered([await h.look(h.maths)]), 0);
    assert.deepEqual((await h.app.engine.holds.list()).map((x) => x.state), ['held'], 'still held, never confirmed');
    assert.deepEqual([h.llm.calls.length, h.device.uploads.length], [1, 1]);
  });
});

describe('D4 never bypasses D5 or the lock', () => {
  test('a suspension while the command is held refuses the confirmation; after the owner lift it is stale; nothing is answered', async () => {
    const { h, held } = await heldOne();
    h.write(h.maths, 1, [{ text: 'LOCK AI', confidence: 0.6, line: 6 }]);
    await h.poll();
    assert.equal((await h.app.lock.read()).source, 'unresolved');
    assert.equal((await pcConfirm(h, held)).status, 'refused-suspended');
    assert.equal(await h.lift(), 'lifted');
    assert.equal((await pcConfirm(h, held)).status, 'refused-stale');
    for (let i = 0; i < 2; i++) await h.look();
    assert.deepEqual(await h.app.engine.holds.list(), []);
    assert.deepEqual([h.llm.calls.length, h.device.uploads.length], [0, 0]);
  });

  test('a suspension after the confirmation, before the look: never answered, also after the lift', async () => {
    const { h, held } = await heldOne();
    assert.equal((await pcConfirm(h, held)).status, 'confirmed');
    h.write(h.maths, 1, [{ text: 'LOCK AI', confidence: 0.6, line: 6 }]);
    assert.equal(answered(await h.poll()), 0);
    assert.equal((await h.app.lock.read()).source, 'unresolved');
    assert.equal(await h.lift(), 'lifted');
    for (let i = 0; i < 2; i++) assert.equal(answered([await h.look()]), 0);
    assert.deepEqual([h.llm.calls.length, h.device.uploads.length], [0, 0]);
  });

  test('a suspension after the answer was composed but before delivery: it is never uploaded', async () => {
    const { h, held } = await heldOne();
    assert.equal((await pcConfirm(h, held)).status, 'confirmed');
    assert.equal(answered([await h.app.flow.handle(h.maths, await h.device.exportPages(h.maths), live())]), 1);
    h.write(h.maths, 1, [{ text: 'LOCK AI', confidence: 0.6, line: 6 }]);
    await h.app.flow.handle(h.maths, await h.device.exportPages(h.maths), live());
    await h.app.delivery.deliverPending(live());
    assert.equal(h.device.uploads.length, 0);
  });

  test('an uncertain LOCK AI written with the possible ANSWER wins: nothing is held, answered or uploaded', async () => {
    const h = await controlHarness();
    await h.start();
    h.write(h.maths, 0, [...Q('Asked next to an uncertain lock?'), { text: 'LOCK AI', confidence: 0.5, line: 4 }]);
    await h.poll();
    assert.deepEqual(await h.app.engine.holds.list(), []);
    assert.equal(await h.lift(), 'lifted');
    await h.look();
    assert.deepEqual(await h.app.engine.holds.list(), [], 'consumed with the suspension, never held later');
    assert.deepEqual([h.llm.calls.length, h.device.uploads.length], [0, 0]);
  });

  test('the PC lock refuses the confirmation and wins over an earlier one; the unlock makes the hold stale', async () => {
    const { h, held } = await heldOne();
    assert.equal((await pcConfirm(h, held)).status, 'confirmed');
    await h.app.lock.pcLock();
    assert.equal((await pcConfirm(h, held)).status, 'refused-locked');
    assert.equal(answered([await h.look()]), 0);
    await h.start();
    assert.equal(answered([await h.look()]), 0);
    assert.equal((await pcConfirm(h, held)).status, 'refused-stale');
    assert.deepEqual([h.llm.calls.length, h.device.uploads.length], [0, 0]);
  });
});

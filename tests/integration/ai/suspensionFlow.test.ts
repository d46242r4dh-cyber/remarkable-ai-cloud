// D5 through the whole application path (mock tablet, real recognition stand-in, activation, answer
// flow and delivery): an uncertain or crossed-out LOCK AI suspends answering until the owner lifts it
// at the PC. Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { SyntheticLine } from '../../../src/recognition/index.ts';
import { answered, controlHarness, ownerAction } from '../../fixtures/ai/controlHarness.ts';

const Q = (n: number, line = 0): SyntheticLine[] => [{ text: `What is ${n} + ${n}?`, line }, { text: 'ANSWER', line: line + 1 }];

describe('D5: an unresolved LOCK AI suspends answering (application path)', () => {
  for (const [name, lockLine] of [
    ['an uncertain LOCK AI (0.5)', { text: 'LOCK AI', confidence: 0.5, line: 6 }],
    ['a crossed-out LOCK AI', { text: '~~LOCK AI~~', confidence: 0.98, line: 6 }],
  ] as const) {
    test(`${name}, then a confident ANSWER: nothing is answered, sent to the model or uploaded`, async () => {
      const h = await controlHarness();
      await h.start();
      h.write(h.maths, 0, [lockLine]);
      await h.poll();
      h.write(h.maths, 0, [lockLine, ...Q(2, 8)]);
      const r = await h.poll();
      assert.equal(answered(r), 0);
      assert.deepEqual([h.llm.calls.length, h.device.uploads.length], [0, 0]);
      assert.equal(r[0]!.status, 'locked', 'nothing is read while suspended');
      assert.equal((await h.app.lock.read()).source, 'unresolved');
    });
  }

  test('a restart, erasing the line, a handwritten UNLOCK AI in AI Control and a plain PC unlock do not lift it', async () => {
    const h = await controlHarness();
    await h.start();
    h.write(h.maths, 0, [{ text: 'LOCK AI', confidence: 0.6, line: 6 }]);
    await h.poll();
    h.restart();
    h.write(h.maths, 0, [{ text: 'erased', line: 6 }]);
    h.write(h.control, 0, [{ text: 'UNLOCK AI', line: 0 }]);
    await h.poll();
    assert.equal(await h.app.lock.pcUnlock(), 'refused-suspended');
    h.write(h.maths, 0, Q(3));
    const r = await h.poll();
    assert.equal(answered(r), 0);
    assert.deepEqual([h.llm.calls.length, h.device.uploads.length], [0, 0]);
    assert.equal((await h.app.lock.read()).source, 'unresolved');
  });

  test('a corrupt lock record during the suspension: still nothing answered, and a plain PC unlock is still refused', async () => {
    const h = await controlHarness();
    await h.start();
    h.write(h.maths, 0, [{ text: 'LOCK AI', confidence: 0.5, line: 6 }]);
    await h.poll();
    await h.store.put('lock', 'state', new TextEncoder().encode('{"v":2'));
    h.restart();
    assert.equal(await h.app.lock.pcUnlock(), 'refused-suspended');
    h.write(h.maths, 0, Q(4));
    assert.equal(answered(await h.poll()), 0);
    assert.equal(h.llm.calls.length, 0);
  });

  test('only the owner\'s lift at the PC ends it: answers written during it stay inert, a new ANSWER is answered once', async () => {
    const h = await controlHarness();
    await h.start();
    h.write(h.maths, 0, [{ text: 'LOCK AI', confidence: 0.5, line: 6 }]);
    await h.poll();
    h.write(h.maths, 0, [{ text: 'LOCK AI', confidence: 0.5, line: 6 }, ...Q(5, 8)]);
    await h.poll();
    const forged = { ...ownerAction('lift-suspension') };
    assert.equal(await h.lift(forged), 'refused-not-owner');
    assert.equal(await h.lift(), 'lifted');
    assert.equal(answered([await h.look()]), 0, 'the ANSWER written during the suspension never fires');
    h.write(h.maths, 0, [{ text: 'LOCK AI', confidence: 0.5, line: 6 }, ...Q(5, 8), ...Q(6, 11)]);
    const r = await h.poll();
    assert.equal(answered(r), 1);
    assert.equal(h.device.uploads.length, 1);
    assert.equal((await h.app.lock.read()).locked, false, 'the old uncertain LOCK AI does not suspend again');
  });

  test('the owner is told once, not on every pass', async () => {
    const h = await controlHarness();
    await h.start();
    h.write(h.maths, 0, [{ text: 'LOCK AI', confidence: 0.5, line: 6 }]);
    const notes = [];
    notes.push(...(await h.poll()).flatMap((r) => r.notes));
    for (let i = 0; i < 4; i++) notes.push(...(await h.look()).notes, ...(await h.look(h.control)).notes);
    assert.equal(notes.filter((n) => n.type === 'lock-unresolved').length, 1);
  });
});

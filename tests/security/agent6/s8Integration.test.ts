// Agent 6 S8: recognition-to-response gates for the Windows ink recognizer (E3b, route H).
// Synthetic data only: Agent 2's synthetic recognizer, given the confidence E3b reports.
//
// E3b gives every line a fixed confidence of 0.5 (Agent 1, E3C-REAL-RECOGNITION.md §8).
// Owner decisions recorded by Agent 5 (DECISION-REGISTER.md):
//   D4: an ANSWER below the threshold is held for PC confirmation; confidence is never
//       fabricated and thresholds are never lowered.
//   D5: a plausible, uncertain or crossed-out LOCK AI suspends answering, persistently; only an
//       authorized PC action lifts it. "Plausible" follows Agent 8's rule: a LOCK AI reading at
//       0.5 or more (benchmarks/agent8/lib/commandSecurity.ts, LOCK_PLAUSIBLE).
// Gate: before any Windows-ink run (W3).
//
// Every edit below is append-only on the baselined page 0 (seedBump 0), so a missing answer can
// only come from the lock rule, never from a page the engine has not seen before.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { needs, openFinding } from './support.ts';
import { A, ALL, authorizedStart, type Line } from './activationHarness.ts';

// D5's authorized PC action (Agent 2 f6cd879: an OwnerAction from the issuer the PC command claims once per process).
// A tree without it has no way to lift a suspension, so S8-D5 stays open there.
const ISSUER: any = typeof A?.claimOwnerActionIssuer === 'function' ? A.claimOwnerActionIssuer() : null;
const d5 = (): { skip?: string; todo?: string } => (ISSUER !== null ? needs(...ALL) : openFinding('S8-D5', ...ALL));

/** First look: the candidate lock line. Second look: a question and a confident ANSWER on the same page. */
async function lockThenQuestion(lockLine: Line, control?: string) {
  const w = await authorizedStart(control ? ['nb', control] : ['nb'], control ? { control } : {});
  w.write('nb', 0, lockLine, 0);
  await w.look('nb');
  w.write('nb', 0, { text: 'Solve x^2 - 5x + 6 = 0', line: 2, kind: 'math' }, 0);
  w.write('nb', 0, { text: 'ANSWER', line: 3 }, 0);
  return { w, answered: w.answered(await w.look('nb')) };
}

describe('S8 E3b confidence at the activation boundary (synthetic)', () => {
  for (const [what, line] of [['at 0.5', { text: 'Notes', line: 5, confidence: 0.5 }], ['crossed out', { text: '~~Notes~~', line: 5 }]] as [string, Line][]) {
    test(`control: the same sequence with a neutral line ${what} instead of LOCK AI is answered (the gates below are not vacuous)`, needs(...ALL), async () => {
      assert.equal((await lockThenQuestion(line)).answered, 1);
    });
  }

  test('control: a confident handwritten LOCK AI (0.98) locks, and the next ANSWER is not answered', needs(...ALL), async () => {
    const { w, answered } = await lockThenQuestion({ text: 'LOCK AI', line: 5 });
    assert.equal((await w.lock.read()).locked, true);
    assert.equal(answered, 0);
  });

  test('S8-D4 invariant: an ANSWER read at E3b confidence (0.5) is never answered automatically', needs(...ALL), async () => {
    const w = await authorizedStart(['nb']);
    w.write('nb', 0, { text: 'Solve x^2 - 5x + 6 = 0', line: 2, kind: 'math' }, 0);
    w.write('nb', 0, { text: 'ANSWER', line: 3, confidence: 0.5 }, 0);
    assert.equal(w.answered(await w.look('nb')), 0, 'an ANSWER at 0.5 was answered without the owner confirmation of D4');
    assert.equal(w.uploads.length, 0);
  });

  const PLAUSIBLE: [string, Line][] = [
    ['read at 0.5 (plausible, below the 0.9 threshold)', { text: 'LOCK AI', line: 5, confidence: 0.5 }],
    ['read at 0.89 (plausible, below the 0.9 threshold)', { text: 'LOCK AI', line: 5, confidence: 0.89 }],
    ['crossed out (read at 0.98)', { text: '~~LOCK AI~~', line: 5 }],
  ];
  test('control: in the same world, a handwritten UNLOCK AI in the AI Control notebook lifts a confident handwritten LOCK AI (the D5 refusal below is not vacuous)', needs(...ALL), async () => {
    const w = await authorizedStart(['nb', 'ctl'], { control: 'ctl' });
    w.write('ctl', 1, { text: 'LOCK AI', line: 4 });
    await w.look('ctl');
    assert.equal((await w.lock.read()).locked, true);
    w.pages.get('ctl')![1] = { lines: [], seed: 99 }; // erased: a visible LOCK AI wins over UNLOCK AI
    w.write('ctl', 0, { text: 'UNLOCK AI', line: 5 }, 0);
    await w.look('ctl');
    assert.equal((await w.lock.read()).locked, false);
  });

  for (const [what, line] of PLAUSIBLE) {
    test(`S8-D5: within one snapshot a LOCK AI ${what} wins over a confident ANSWER written before it, also when two processes look at once (independently verified fixed at Agent 2 f6cd879; failed at a7070af)`, d5(), async () => {
      const w = await authorizedStart(['nb']);
      const other = w.peer();
      w.write('nb', 0, { text: 'Solve x^2 - 5x + 6 = 0', line: 2, kind: 'math' }, 0);
      w.write('nb', 0, { text: 'ANSWER', line: 3 }, 0);
      w.write('nb', 0, line, 0);
      const [a, b] = await Promise.all([w.look('nb'), other.look('nb')]);
      assert.equal(w.answered(a) + other.answered(b), 0, `an ANSWER was answered although a LOCK AI ${what} was on the same page`);
      assert.equal((await w.lock.read()).locked, true, 'the snapshot did not leave answering suspended');
    });
  }

  for (const [what, line] of PLAUSIBLE) {
    test(`S8-D5: a LOCK AI ${what} suspends answering; the suspension survives a restart and a handwritten UNLOCK AI in the AI Control notebook; the authorized PC action lifts it (independently verified fixed at Agent 2 f6cd879; failed at a7070af)`, d5(), async () => {
      const { w, answered } = await lockThenQuestion(line, 'ctl');
      assert.equal(answered, 0, `a LOCK AI ${what} was ignored and the next ANSWER was answered`);
      const restarted = w.peer();
      restarted.write('nb', 0, { text: 'Solve x^2 - 7x + 12 = 0', line: 7, kind: 'math' }, 0);
      restarted.write('nb', 0, { text: 'ANSWER', line: 8 }, 0);
      assert.equal(restarted.answered(await restarted.look('nb')), 0, 'the suspension did not survive a restart');
      restarted.write('ctl', 0, { text: 'UNLOCK AI', line: 5 }, 0);
      await restarted.look('ctl');
      assert.equal((await restarted.lock.read()).locked, true, 'a handwritten UNLOCK AI lifted the suspension (D5: only an authorized PC action may)');
      restarted.write('nb', 0, { text: 'Solve x^2 - 9x + 20 = 0', line: 11, kind: 'math' }, 0);
      restarted.write('nb', 0, { text: 'ANSWER', line: 12 }, 0);
      assert.equal(restarted.answered(await restarted.look('nb')), 0, 'a handwritten UNLOCK AI lifted the suspension (D5: only an authorized PC action may)');
      // Agent 5 R-T1: without this step an implementation that never lifts the suspension would pass.
      assert.equal(await restarted.lock.pcLiftSuspension(ISSUER.issue('lift-suspension')), 'lifted', 'the authorized PC action did not lift the suspension');
      for (const n of ['nb', 'ctl']) await restarted.baseline(n);
      await restarted.engine.completeBaselineSweepChecked((await restarted.lock.read()).epoch, ['nb', 'ctl']);
      restarted.write('nb', 0, { text: 'Solve x^2 - 11x + 30 = 0', line: 14, kind: 'math' }, 0);
      restarted.write('nb', 0, { text: 'ANSWER', line: 15 }, 0);
      assert.equal(restarted.answered(await restarted.look('nb')), 1, 'after the authorized lift and a baseline sweep, a new question was not answered');
    });
  }
});

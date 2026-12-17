// Agent 6 S9: Agent 2's owner actions (D4 confirmation and D5 lift, cbba702), checked directly, because the D4/D5
// kit cannot express a forged action. Requirements: only the process-wide issuer mints an action, and it is claimed
// once; a copy, a parsed object or text is never an action; an action is spent on its first presentation whatever the
// outcome, works for one kind only and is temporary; the engine and the lock refuse a forged action and record
// nothing. Synthetic only. Skipped where Agent 2's owner actions are absent.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { A, ACT, authorizedStart } from './activationHarness.ts';
import { needs } from './support.ts';

const ready = typeof A?.claimOwnerActionIssuer === 'function' ? needs(ACT) : { skip: 'no owner actions on this branch (Agent 2 D5)' };
/** D4: holds, and the confirm and decline actions. */
const d4 = typeof A?.CONFIRMATION_TTL_MS === 'number' ? ready : { skip: 'no D4 on this branch (Agent 2 cbba702 has it)' };
const T = 1_800_000_000_000;
let t = T;
const now = () => new Date(t);
// Claimed once for this test process, as the PC command does at start-up.
let issuer: { issue(kind: string): any } | null = null;
const owner = () => (issuer ??= A.claimOwnerActionIssuer(now));
const forgeriesOf = (a: any): [string, unknown][] => [
  ['a spread copy', { ...a }],
  ['a frozen copy', Object.freeze({ ...a })],
  ['a parsed JSON copy', JSON.parse(JSON.stringify(a))],
  ['an object inheriting from it', Object.create(a)],
  ['its kind as text', a.kind],
  ['its id as text', a.id],
  ['"CONFIRM"', 'CONFIRM'],
];

describe('S9 Agent 2 owner actions (D4 and D5 provenance, synthetic)', () => {
  test('invariant: the issuer is claimed once per process; copies, parsed objects and text are never owner actions', ready, () => {
    const genuine = owner().issue('confirm-answer');
    assert.throws(() => A.claimOwnerActionIssuer(now), 'a second issuer was claimed in the same process');
    for (const [what, f] of forgeriesOf(genuine)) {
      assert.equal(A.isOwnerAction(f), false, `${what} was taken for an owner action`);
      assert.equal(A.spendOwnerAction(f, 'confirm-answer', now()), 'not-owner', `${what} was accepted`);
    }
    assert.equal(A.spendOwnerAction(genuine, 'confirm-answer', now()), 'ok', 'control: the genuine action is accepted');
    assert.equal(A.spendOwnerAction(genuine, 'confirm-answer', now()), 'spent', 'an owner action was used twice');
  });

  test('invariant: an action is spent on its first presentation whatever the outcome, works for one kind only, and is temporary', d4, () => {
    const decline = owner().issue('decline-answer');
    assert.equal(A.spendOwnerAction(decline, 'confirm-answer', now()), 'wrong-kind');
    assert.equal(A.spendOwnerAction(decline, 'decline-answer', now()), 'spent', 'a misdirected action stayed usable');
    const late = owner().issue('lift-suspension');
    assert.equal(A.spendOwnerAction(late, 'lift-suspension', new Date(T + A.OWNER_ACTION_TTL_MS + 1000)), 'expired', 'an action was used after its lifetime');
    const early = owner().issue('lift-suspension');
    assert.equal(A.spendOwnerAction(early, 'lift-suspension', new Date(T - 5 * 60_000)), 'expired', 'an action was used before it was issued (clock moved back)');
  });

  test('invariant: the engine and the lock refuse a forged action and record nothing; a genuine one is accepted once', d4, async () => {
    t = T;
    const w = await authorizedStart(['nb-owner'], { now, stableSnapshots: true });
    w.write('nb-owner', 0, { text: 'Solve x^2 - 5x + 6 = 0', line: 2, kind: 'math' }, 0);
    w.write('nb-owner', 0, { text: 'ANSWER', line: 3, confidence: 0.7 }, 0);
    assert.equal(w.answered(await w.look('nb-owner')), 0);
    const [item] = await w.engine.holds.list();
    assert.ok(item !== undefined, 'control: the ANSWER at 0.7 was not held');
    const genuine = owner().issue('confirm-answer');
    for (const [what, f] of forgeriesOf(genuine)) {
      const r = await w.engine.holds.confirm(item.id, item.binding, f);
      assert.equal(r.status, 'refused-not-owner', `confirm with ${what}`);
    }
    assert.equal(await w.engine.holds.provenance(item.id), null, 'a forged confirmation left a record');
    assert.equal(w.answered(await w.look('nb-owner')), 0, 'a forged confirmation answered the request');
    const forgedLift = { kind: 'lift-suspension', id: '0'.repeat(32), issuedAt: now().toISOString(), via: 'pc' };
    assert.equal(await w.lock.pcLiftSuspension(forgedLift), 'refused-not-owner');
    assert.equal((await w.engine.holds.confirm(item.id, item.binding, genuine)).status, 'confirmed', 'control: a genuine action confirms');
    assert.equal((await w.engine.holds.confirm(item.id, item.binding, genuine)).status, 'refused-not-owner', 'a spent action confirmed again');
  });
});

// Privacy (S9): a held ANSWER keeps the question as read, in the private store, until the hold ends. However it ends,
// the stored reading must go, and nothing kept afterwards may hold the question unless it was answered.
const QUESTION = 'Solve x^2 - 5x + 6 = 0';
async function storedText(w: any): Promise<{ holds: number; withQuestion: string[] }> {
  const hits: string[] = [];
  let holds = 0;
  for (const ns of ['activation', 'ledger']) {
    for (const k of await w.base.keys(ns)) {
      if (ns === 'activation' && k.startsWith('hold-')) holds++;
      const v = await w.base.get(ns, k);
      if (v !== null && Buffer.from(v).toString('utf8').includes(QUESTION)) hits.push(`${ns}/${k.replace(/[0-9a-f]{16,}/g, '…')}`);
    }
  }
  return { holds, withQuestion: hits };
}
async function heldWorld() {
  t = T;
  const w = await authorizedStart(['nb-retention'], { now, stableSnapshots: true });
  w.write('nb-retention', 0, { text: QUESTION, line: 2, kind: 'math' }, 0);
  w.write('nb-retention', 0, { text: 'ANSWER', line: 3, confidence: 0.7 }, 0);
  assert.equal(w.answered(await w.look('nb-retention')), 0);
  const [item] = await w.engine.holds.list();
  assert.ok(item !== undefined, 'control: the ANSWER at 0.7 was not held');
  const before = await storedText(w);
  assert.equal(before.holds, 1, 'control: the held reading is stored');
  assert.ok(before.withQuestion.length > 0, 'control: the stored reading holds the question (the checks below are not vacuous)');
  return { w, item };
}

describe('S9 D4 retention of held questions (Agent 2, synthetic)', () => {
  test('invariant: when a hold ends unanswered (declined, cancelled, expired or erased from the page), its stored reading is deleted and nothing kept holds the question', d4, async () => {
    const ends: [string, (w: any, item: any) => Promise<void>][] = [
      ['declined', async (w, item) => { assert.equal(await w.engine.holds.decline(item.id, owner().issue('decline-answer')), 'declined'); }],
      ['cancelled', async (w, item) => { assert.equal(await w.engine.holds.cancel(item.id), true); }],
      ['expired', async (w) => { t = T + A.HOLD_TTL_MS + 1000; await w.look('nb-retention'); }],
      ['erased from the page', async (w) => {
        const page = w.pages.get('nb-retention')![0]!;
        page.lines = page.lines.filter((l: { text: string }) => l.text !== 'ANSWER');
        await w.look('nb-retention');
      }],
    ];
    for (const [how, end] of ends) {
      const { w, item } = await heldWorld();
      await end(w, item);
      assert.deepEqual(await w.engine.holds.list(), [], `${how}: the hold is still listed`);
      const after = await storedText(w);
      assert.equal(after.holds, 0, `${how}: the stored reading was kept`);
      assert.deepEqual(after.withQuestion, [], `${how}: records still hold the question`);
    }
  });

  test('invariant: when a confirmed hold is answered, its stored reading is deleted and the kept confirmation holds no content', d4, async () => {
    const { w, item } = await heldWorld();
    assert.equal((await w.engine.holds.confirm(item.id, item.binding, owner().issue('confirm-answer'))).status, 'confirmed');
    assert.equal(w.answered(await w.look('nb-retention')), 1, 'control: the confirmed request was answered');
    const after = await storedText(w);
    assert.equal(after.holds, 0, 'the stored reading was kept after the answer');
    assert.deepEqual(after.withQuestion.filter((k) => !k.startsWith('activation/resp-')), [], 'records other than the response hold the question');
    assert.notEqual(await w.engine.holds.provenance(item.id), null, 'the owner provenance was not kept');
  });
});

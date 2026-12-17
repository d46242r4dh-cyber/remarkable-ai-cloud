// D4/D5 owner actions (Agent 2): proof that the owner performed an explicit step at the PC.
// Only the issuer, claimed once per process by the PC command, can mint one; each is spent once.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { OwnerAction } from '../../../src/activation/index.ts';
import { OWNER_ACTION_TTL_MS, claimOwnerActionIssuer, spendOwnerAction } from '../../../src/activation/index.ts';

let clock = new Date('2026-12-15T10:00:00Z');
const owner = claimOwnerActionIssuer(() => clock);

describe('owner actions (D4, D5)', () => {
  test('the issuer can be claimed only once per process', () => {
    assert.throws(() => claimOwnerActionIssuer(), /already claimed/);
  });

  test('an issued action is spent exactly once', () => {
    const a = owner.issue('lift-suspension');
    assert.equal(spendOwnerAction(a, 'lift-suspension', clock), 'ok');
    assert.equal(spendOwnerAction(a, 'lift-suspension', clock), 'spent');
  });

  test('copies, look-alikes and tablet text are never owner actions, and do not use up the real one', () => {
    const a = owner.issue('confirm-answer');
    const fakes: unknown[] = [
      { ...a }, JSON.parse(JSON.stringify(a)), Object.freeze({ ...a }), { kind: 'confirm-answer', id: a.id, issuedAt: a.issuedAt, via: 'pc' },
      'CONFIRM', 'YES', 'confirm-answer', a.id, null, undefined, 1, [a],
    ];
    for (const f of fakes) assert.equal(spendOwnerAction(f, 'confirm-answer', clock), 'not-owner', JSON.stringify(f));
    assert.equal(spendOwnerAction(a, 'confirm-answer', clock), 'ok');
  });

  test('an action presented for another kind is refused and used up', () => {
    const a = owner.issue('confirm-answer');
    assert.equal(spendOwnerAction(a, 'lift-suspension', clock), 'wrong-kind');
    assert.equal(spendOwnerAction(a, 'confirm-answer', clock), 'spent');
  });

  test('an action is temporary: after its lifetime it is refused', () => {
    const a = owner.issue('lift-suspension');
    const b = owner.issue('lift-suspension');
    const issued = clock;
    clock = new Date(issued.getTime() + OWNER_ACTION_TTL_MS - 1);
    assert.equal(spendOwnerAction(a, 'lift-suspension', clock), 'ok');
    clock = new Date(issued.getTime() + OWNER_ACTION_TTL_MS + 1);
    assert.equal(spendOwnerAction(b, 'lift-suspension', clock), 'expired');
    clock = new Date('2026-12-15T10:00:00Z');
  });

  test('an action cannot be altered, and unknown kinds are never issued', () => {
    const a = owner.issue('decline-answer');
    assert.throws(() => { (a as { kind: string }).kind = 'lift-suspension'; }, TypeError);
    assert.equal(a.kind, 'decline-answer');
    assert.throws(() => owner.issue('unlock' as OwnerAction['kind']), RangeError);
  });

  test('action ids are distinct', () => {
    const ids = new Set(Array.from({ length: 200 }, () => owner.issue('confirm-answer').id));
    assert.equal(ids.size, 200);
    for (const id of ids) assert.match(id, /^[0-9a-f]{32}$/);
  });
});

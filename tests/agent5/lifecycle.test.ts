// Agent 5 (I2): K-3/K-4 unified response lifecycle and K-5/K-6 response identity and
// upload safety, executable specification against a NON-idempotent mock tablet.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  NonIdempotentTablet, STATES, TERMINAL, TRANSITIONS, TransitionError, complete, deliver, move, ownerDecision,
  reconcile, recover, replacementRequest, reserve, responseIdFor, sha, storeComposed,
} from './models/lifecycle.ts';

const pdf = (s: string) => new TextEncoder().encode(`%PDF-1.4\n${s}\n%%EOF`);
const UNLOCKED = { locked: false, epoch: 'e1' };

function composedEntry(key = 'act-v2-synthetic-1') {
  const e = reserve(key, 'e1');
  move(e, 'processing');
  storeComposed(e, pdf('answer 5'));
  return e;
}

describe('K-3/K-4 state machine', () => {
  test('every state has an explicit edge list; terminal states have none', () => {
    for (const s of STATES) assert.ok(Array.isArray(TRANSITIONS[s]), s);
    for (const s of TERMINAL) assert.deepEqual(TRANSITIONS[s], [], s);
    assert.ok(!TERMINAL.includes('delivery-unknown') && !TERMINAL.includes('needs-owner'));
  });

  test('forbidden transitions are refused', () => {
    const e = reserve('k', 'e1');
    assert.throws(() => move(e, 'delivered'), TransitionError);
    const done = composedEntry();
    deliver(done, new NonIdempotentTablet(), UNLOCKED);
    complete(done);
    for (const s of STATES) assert.throws(() => move(done, s), TransitionError);
  });

  test('happy path: reserved → processing → composed → delivery-pending → delivered → completed', () => {
    const t = new NonIdempotentTablet();
    const e = composedEntry();
    deliver(e, t, UNLOCKED);
    complete(e);
    assert.deepEqual(e.history, ['reserved', 'processing', 'composed', 'delivery-pending', 'delivered', 'completed']);
    assert.equal(t.documents.length, 1);
  });

  test('crash recovery: in-flight generation is abandoned, never regenerated; in-flight delivery becomes unknown', () => {
    const a = reserve('k1', 'e1'); move(a, 'processing'); recover(a);
    assert.equal(a.state, 'abandoned');
    const b = composedEntry('k2'); move(b, 'delivery-pending'); recover(b);
    assert.equal(b.state, 'delivery-unknown');
    const c = composedEntry('k3'); recover(c);
    assert.equal(c.state, 'composed', 'a composed response survives with its stored bytes');
  });

  test('cancellation before sending abandons; nothing is uploaded', () => {
    const t = new NonIdempotentTablet();
    const e = composedEntry();
    const ac = new AbortController(); ac.abort();
    deliver(e, t, UNLOCKED, undefined, ac.signal);
    assert.equal(e.state, 'abandoned');
    assert.equal(t.sent.length, 0);
  });
});

describe('I5 D-23 cancelled delivery (proposed owner decision)', () => {
  test('cancelled mid-upload with a definite not-sent outcome: abandoned, never resumed by a later pass', () => {
    const t = new NonIdempotentTablet();
    const e = composedEntry();
    const ac = new AbortController();
    t.beforeUpload = () => ac.abort();
    t.next = ['not-sent'];
    deliver(e, t, UNLOCKED, undefined, ac.signal);
    assert.equal(e.state, 'abandoned');
    assert.equal(e.reason, 'cancelled-not-sent');
    assert.throws(() => deliver(e, t, UNLOCKED), TransitionError, 'a later pass cannot deliver it');
    assert.equal(t.sent.length, 0);
  });
  test('cancelled mid-upload with an ambiguous outcome: the unknown record is preserved, no retry', () => {
    const t = new NonIdempotentTablet();
    const e = composedEntry();
    const ac = new AbortController();
    t.beforeUpload = () => ac.abort();
    t.next = ['lost-confirmation'];
    deliver(e, t, UNLOCKED, undefined, ac.signal);
    assert.equal(e.state, 'delivery-unknown');
    assert.equal(e.cancelled, true);
    assert.throws(() => ownerDecision(e, 'retry-original-bytes'), TransitionError);
    assert.equal(e.state, 'delivery-unknown', 'the refused retry leaves the record for reconciliation');
    assert.equal(t.sent.length, 1);
  });
  test('a replacement needs a new owner-authorized request, and is refused while delivery may have occurred', () => {
    const t = new NonIdempotentTablet();
    const unknown = composedEntry('act-v2-synthetic-u');
    t.next = ['lost-confirmation'];
    deliver(unknown, t, UNLOCKED);
    assert.throws(() => replacementRequest(unknown, 'owner-auth-0001', 'e1'), TransitionError, 'unknown → refused');
    const cancelled = composedEntry('act-v2-synthetic-c');
    const ac = new AbortController(); ac.abort();
    deliver(cancelled, t, UNLOCKED, undefined, ac.signal);
    assert.throws(() => replacementRequest(cancelled, '', 'e1'), TransitionError, 'no owner authorization → refused');
    const r1 = replacementRequest(cancelled, 'owner-auth-0001', 'e1');
    const r2 = replacementRequest(cancelled, 'owner-auth-0001', 'e1');
    assert.equal(r1.ledgerKey, r2.ledgerKey, 'one authorization → one replacement key (duplicate prevention)');
    assert.notEqual(r1.ledgerKey, cancelled.ledgerKey);
    assert.notEqual(r1.responseId, cancelled.responseId);
    assert.equal(r1.replaces, cancelled.ledgerKey);
    assert.equal(r1.state, 'reserved');
  });
  test('a delivered response is never replaced', () => {
    const t = new NonIdempotentTablet();
    const e = composedEntry();
    deliver(e, t, UNLOCKED);
    assert.throws(() => replacementRequest(e, 'owner-auth-0001', 'e1'), TransitionError);
  });
});

describe('K-3 lock invalidation and epoch binding', () => {
  test('a lock applied after composition abandons delivery', () => {
    const t = new NonIdempotentTablet();
    const e = composedEntry();
    deliver(e, t, { locked: true, epoch: 'e1' });
    assert.equal(e.state, 'abandoned');
    assert.equal(e.reason, 'lock-invalidated');
    assert.equal(t.sent.length, 0);
  });

  test('lock then unlock (new epoch) before delivery still abandons the earlier answer', () => {
    const t = new NonIdempotentTablet();
    const e = composedEntry();
    deliver(e, t, { locked: false, epoch: 'e2' });
    assert.equal(e.state, 'abandoned');
    assert.equal(t.sent.length, 0);
  });
});

describe('K-4 unknown outcomes and reconciliation', () => {
  test('lost confirmation + immediate listing that does not show it: stays unknown, no second upload', () => {
    const t = new NonIdempotentTablet();
    t.next = ['lost-confirmation'];
    t.listingDelay = 2;
    const e = composedEntry();
    deliver(e, t, UNLOCKED);
    assert.equal(e.state, 'delivery-unknown');
    const seen = t.list();
    assert.equal(seen.length, 0, 'the immediate listing does not show the uploaded document');
    reconcile(e, 'absent-immediate-listing');
    assert.equal(e.state, 'delivery-unknown');
    assert.throws(() => deliver(e, t, UNLOCKED), TransitionError, 'no automatic retry from unknown');
    assert.equal(t.documents.length, 1);
  });

  test('why: a naive retry on a non-idempotent tablet duplicates the response', () => {
    const t = new NonIdempotentTablet();
    t.next = ['lost-confirmation', 'ok'];
    const bytes = pdf('answer 5');
    try { t.upload('AI response x', bytes); } catch { /* ambiguous */ }
    t.upload('AI response x', bytes);              // the retry this specification forbids
    assert.equal(t.documents.length, 2);
  });

  test('verified absence does not retry automatically, even once established; it asks the owner', () => {
    const e = composedEntry();
    const t = new NonIdempotentTablet();
    t.next = ['ambiguous-not-stored'];
    deliver(e, t, UNLOCKED);
    reconcile(e, 'absent-verified');               // policy default: verified absence not yet established
    assert.equal(e.state, 'delivery-unknown');
    reconcile(e, 'absent-verified', { verifiedAbsenceEstablished: true, maxNotSentAttempts: 3 });
    assert.equal(e.state, 'needs-owner');
    assert.equal(t.sent.length, 1);
  });

  test('reconcile present → delivered → completed', () => {
    const t = new NonIdempotentTablet();
    t.next = ['lost-confirmation'];
    const e = composedEntry();
    deliver(e, t, UNLOCKED);
    reconcile(e, 'present');
    complete(e);
    assert.equal(e.state, 'completed');
    assert.equal(t.documents.length, 1);
  });

  test('a definite not-sent failure may be retried automatically, with a bounded count', () => {
    const t = new NonIdempotentTablet();
    t.next = ['not-sent', 'not-sent', 'not-sent'];
    const e = composedEntry();
    for (let i = 0; i < 3 && e.state === 'composed'; i++) deliver(e, t, UNLOCKED);
    assert.equal(e.state, 'failed');
    assert.equal(t.sent.length, 0);
  });
});

describe('K-5/K-6 response identity and bytes', () => {
  test('the logical identity depends on the ledger key only, not on the rendered bytes', () => {
    const a = reserve('act-v2-same', 'e1');
    const b = reserve('act-v2-same', 'e1');
    move(a, 'processing'); storeComposed(a, pdf('render 1'));
    move(b, 'processing'); storeComposed(b, pdf('render 2, different bytes'));
    assert.equal(a.responseId, b.responseId);
    assert.notEqual(a.contentHash, b.contentHash);
    assert.equal(a.responseId, responseIdFor('act-v2-same'));
    assert.notEqual(responseIdFor('act-v2-other'), a.responseId);
  });

  test('response bytes are stored once', () => {
    const e = composedEntry();
    assert.throws(() => storeComposed(e, pdf('again')), TransitionError);
  });

  test('every retry sends the original verified bytes', () => {
    const t = new NonIdempotentTablet();
    t.next = ['ambiguous-not-stored', 'ok'];
    const e = composedEntry();
    const original = e.pdf!.slice();
    deliver(e, t, UNLOCKED);
    ownerDecision(e, 'retry-original-bytes');
    deliver(e, t, UNLOCKED);
    assert.equal(e.state, 'delivered');
    assert.equal(t.sent.length, 2);
    for (const sent of t.sent) assert.equal(sha(sent), sha(original));
  });

  test('corrupt stored bytes after an unknown outcome: no re-render, no upload, owner decides', () => {
    const t = new NonIdempotentTablet();
    t.next = ['ambiguous-not-stored'];
    const e = composedEntry();
    deliver(e, t, UNLOCKED);
    e.pdf![20] ^= 0xff;                             // stored bytes damaged on disk
    assert.throws(() => ownerDecision(e, 'retry-original-bytes'), TransitionError);
    assert.equal(e.state, 'needs-owner');
    assert.equal(t.sent.length, 1);
  });

  test('corrupt stored bytes before any attempt: fails without uploading', () => {
    const t = new NonIdempotentTablet();
    const e = composedEntry();
    e.pdf![20] ^= 0xff;
    deliver(e, t, UNLOCKED);
    assert.equal(e.state, 'failed');
    assert.equal(t.sent.length, 0);
  });
});

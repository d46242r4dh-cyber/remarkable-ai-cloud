// Agent 10 · the Agent 2 adapter's D4 and R9-F01 rules with stand-in objects (no application code): which binding is sent, and when
// nothing is sent at all. The same rules against Agent 2's real engine are in app-a2.integration.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createA2Bridge } from '../app/adapters/a2.mjs';
import { createCompanionModel } from '../app/companion-model.mjs';

function fakeApp() {
  let list = [];
  const sent = [];
  const hold = (o) => ({ id: 'ledger-key-1', binding: 'B1', notebook: 'nb', snapshot: 's1', pageIndex: 0, question: [{ text: 'What is a vector?', confidence: 0.95 }],
    confidence: 0.5, readAt: '2026-12-16T09:00:00Z', expiresAt: '2099-01-01T00:00:00Z', state: 'held', ...o });
  const bridge = createA2Bridge({
    lock: { read: async () => ({ locked: false, source: 'pc', epoch: 'e1' }) },
    ledger: { list: async () => [], get: async () => null },
    delivery: { cancel: async () => false },
    actions: { pcLock: async () => {}, pcUnlock: async () => {},
      confirmHeld: async (id, binding) => { sent.push(['confirm', id, binding]); return { status: binding === list[0]?.binding ? 'confirmed' : 'refused-mismatch' }; },
      declineHeld: async (id) => { sent.push(['decline', id]); return 'declined'; } },
    holds: { list: async () => list },
    minQuestionConfidence: 0.6,
  });
  return { bridge, sent, set: (...xs) => { list = xs.map(hold); } };
}

test('confirm sends the binding the owner saw, never one fetched later (Agent 6 S9 D4-12)', async () => {
  const app = fakeApp();
  app.set({});
  const [shown] = await app.bridge.held();
  app.set({ binding: 'B2' });                       // re-bound by the application; the owner has not seen it
  const r = await app.bridge.confirm(shown.ref, shown.version);
  assert.deepEqual(app.sent, [['confirm', 'ledger-key-1', 'B1']], 'the shown binding, so Agent 2 refuses it');
  assert.equal(r.outcome, 'changed');
});

test('a version that is no longer the listed one is refused locally, without a call', async () => {
  const app = fakeApp();
  app.set({});
  const [old] = await app.bridge.held();
  app.set({ binding: 'B2' });
  const [now] = await app.bridge.held();
  assert.notEqual(now.version, old.version);
  assert.equal((await app.bridge.confirm(old.ref, old.version)).outcome, 'changed');
  assert.equal((await app.bridge.confirm(old.ref, 'v-forged')).outcome, 'changed');
  assert.equal(app.sent.length, 0);
  assert.equal((await app.bridge.confirm(now.ref, now.version)).outcome, 'confirmed');
  assert.deepEqual(app.sent, [['confirm', 'ledger-key-1', 'B2']]);
});

test('ids and bindings never leave the adapter; the shown confidence is never higher than recognized', async () => {
  const app = fakeApp();
  app.set({ confidence: 0.899999 });
  const items = await app.bridge.held();
  const json = JSON.stringify(items);
  for (const secret of ['ledger-key-1', 'B1', 's1']) assert.ok(!json.includes(secret), secret);
  assert.equal(items[0].confidence, 0.89);
  assert.equal(items[0].questionUncertain, false);
  app.set({ question: [{ text: 'x = 3?5', confidence: 0.4 }] });
  assert.equal((await app.bridge.held())[0].questionUncertain, true);
});

// ---- R9-F01 (#22): a request whose ledger record cannot be read (Agent 2 02e8896 ledger.unreadable()) -------------
function ledgerApp({ open = [], bad = [], fail = {} } = {}) {
  const calls = [];
  const entry = (key, state) => ({ key, entry: { kind: 'ANSWER', state, at: '2026-12-17T09:05:00Z' } });
  const ledger = {
    list: async (states) => { calls.push(['list', states.length]); if (fail.list) throw new Error('synthetic I/O failure'); return open.map(([k, s]) => entry(k, s)); },
    get: async (key) => { calls.push(['get', key]); return null; },
    ...(fail.noUnreadable ? {} : { unreadable: async () => { calls.push(['unreadable']); if (fail.unreadable) throw new Error('synthetic I/O failure'); return fail.notArray ? 'k-bad' : bad; } }),
  };
  const bridge = createA2Bridge({ lock: { read: async () => ({ locked: false, source: 'pc', epoch: 'e1' }) }, ledger,
    delivery: { cancel: async (key) => { calls.push(['cancel', key]); return true; } }, actions: { pcLock: async () => {}, pcUnlock: async () => {} } });
  return { bridge, calls };
}

test('R9-F01: an unreadable record is listed first as needs-owner, with no key or content; the others are unchanged', async () => {
  const app = ledgerApp({ open: [['k-good', 'composed'], ['k-sent', 'delivery-pending']], bad: ['k-bad'] });
  const items = await app.bridge.requests();
  assert.deepEqual(items.map(({ ref, ...x }) => x), [
    { kind: null, state: 'needs-owner', reason: 'unreadable-record', at: null, page: null },
    { kind: 'ANSWER', state: 'composed', at: '09:05', page: null },
    { kind: 'ANSWER', state: 'delivery-pending', at: '09:05', page: null },
  ]);
  assert.ok(items.every((r) => /^r\d+$/.test(r.ref)));
  assert.ok(!JSON.stringify(items).includes('k-'), 'no ledger key leaves the adapter');
  assert.deepEqual(app.calls.map((c) => c[0]), ['list', 'unreadable'], 'unreadable() is read after list(), as Agent 2 defines it');
});

test('R9-F01: cancelling an unreadable record is refused without calling the application; a readable one still cancels', async () => {
  const app = ledgerApp({ open: [['k-good', 'composed']], bad: ['k-bad'] });
  const [bad, good] = await app.bridge.requests();
  assert.deepEqual(await app.bridge.cancel(bad.ref), { cancelled: false, state: 'needs-owner', refused: 'unreadable-record' });
  assert.ok(!app.calls.some((c) => c[0] === 'cancel' || (c[0] === 'get' && c[1] === 'k-bad')), 'nothing was asked of Agent 2 about it');
  await app.bridge.cancel(good.ref);
  assert.deepEqual(app.calls.filter((c) => c[0] === 'cancel'), [['cancel', 'k-good']]);
});

test('R9-F01: a failed ledger read is never shown as "nothing unreadable" (fail closed)', async () => {
  for (const fail of [{ list: true }, { unreadable: true }, { notArray: true }]) {
    const app = ledgerApp({ open: [['k-good', 'composed']], bad: ['k-bad'], fail });
    await assert.rejects(app.bridge.requests(), undefined, JSON.stringify(fail));
  }
  // A ledger without unreadable() (Agent 2 before 02e8896): the list is as before.
  const old = ledgerApp({ open: [['k-good', 'composed']], fail: { noUnreadable: true } });
  assert.deepEqual((await old.bridge.requests()).map((r) => r.state), ['composed']);
});

test('R9-F01 in the companion: needs attention, says only what is known, offers no action; a failed read is "not reachable"', async () => {
  const fail = { unreadable: false };
  const app = ledgerApp({ open: [['k-good', 'composed']], bad: ['k-bad'], fail });
  const model = createCompanionModel({ port: app.bridge });
  assert.equal(await model.refresh(), 'ok');
  const [bad, good] = model.snapshot().requests;
  assert.equal(bad.reason, 'unreadable-record');
  assert.equal(bad.view.cls, 'Needs your attention');
  assert.equal(bad.view.id, 'request:needs-owner:unreadable-record');
  assert.deepEqual(bad.view.actions, [], 'no cancel, send, repair or retry');
  assert.match(bad.view.lines.join(' '), /could not be read, so nothing was sent/);
  assert.ok(!/Make it again|Abandon/.test(bad.view.lines.join(' ')), 'no action is described that is not offered');
  assert.equal(good.view.actions[0]?.effect, 'cancel', 'the readable request keeps its cancel');
  assert.equal(await model.perform('cancel', { ref: bad.ref }), 'ignored');
  assert.ok(!app.calls.some((c) => c[0] === 'cancel'));
  fail.unreadable = true;
  assert.equal(await model.refresh(), 'unreachable');
  const s = model.snapshot();
  assert.equal(s.connection, 'unreachable');
  assert.equal(s.banner.title, 'Bridge not reachable');
  assert.equal(s.requests[0].reason, 'unreadable-record', 'the last known unreadable record is not dropped by a failed read');
});

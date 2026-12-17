// Agent 10 · PC companion model against the synthetic bridge (everything simulated). No timers, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCompanionModel } from '../app/companion-model.mjs';
import { createSyntheticBridge } from '../app/adapters/synthetic.mjs';

const T0 = Date.UTC(2026, 11, 15, 14, 32);
function setup(opts = {}) {
  let t = T0;
  const clock = { now: () => t, advance: (ms) => { t += ms; } };
  const sim = createSyntheticBridge({ clock, ttlMs: 10 * 60_000, ...opts });
  const model = createCompanionModel({ port: sim.port, clock });
  return { sim, model, clock };
}
const count = (sim, m) => sim.calls.filter((c) => c.method === m).length;
const heldOk = (snap) => snap.held.find((h) => !h.view.id.includes('question-uncertain'));
const action = (view, effect) => view.actions.find((a) => a.effect === effect);
const flush = () => new Promise((r) => setImmediate(r));

test('first read: every section shown, every control marked simulated, nothing permissive while loading', async () => {
  const { model } = setup();
  const before = model.snapshot();
  assert.equal(before.lock.status, 'loading');
  assert.equal(before.lock.view, null, 'no lock state is shown before the bridge answers');
  await model.refresh();
  const s = model.snapshot();
  assert.equal(s.connection, 'ok');
  assert.equal(s.simulatedOnly, true);
  assert.equal(s.lock.view.id, 'lock:unlocked');
  assert.equal(s.held.length, 2);
  assert.equal(s.requests.length, 3);
  for (const v of [s.lock.view, ...s.held.map((h) => h.view), ...s.requests.map((r) => r.view)]) {
    for (const a of v.actions) assert.ok(['simulated', 'read', 'local'].includes(a.kind), `${v.id} ${a.label}: ${a.kind}`);
  }
});

test('D4: success only after the acknowledgement; controls disabled while waiting; one click, one call', async () => {
  const { sim, model } = setup();
  await model.refresh();
  const h = heldOk(model.snapshot());
  const release = sim.hold('confirm');
  const first = model.perform('d4-confirm', { ref: h.ref, version: h.version });
  await flush();
  let s = heldOk(model.snapshot());
  assert.equal(s.status, 'busy');
  assert.equal(s.view.id, 'd4:held', 'still the question, never "confirmed" before the answer');
  assert.ok(s.view.actions.every((a) => a.disabled), 'both actions disabled while waiting');
  assert.equal(await model.perform('d4-confirm', { ref: h.ref, version: h.version }), 'ignored-duplicate');
  assert.equal(await model.perform('d4-decline', { ref: h.ref, version: h.version }), 'ignored-duplicate');
  release();
  assert.equal(await first, 'confirmed');
  assert.equal(count(sim, 'confirm'), 1);
  assert.equal(count(sim, 'decline'), 0);
  assert.equal(model.snapshot().held.find((x) => x.ref === h.ref).view.id, 'd4:confirmed');
});

test('D4: only the reference and the version shown are sent; the confidence is never sent or raised', async () => {
  const { sim, model } = setup();
  await model.refresh();
  const h = heldOk(model.snapshot());
  assert.match(h.view.lines.join(' '), /low confidence \(0\.5\)/);
  sim.state.held.get(h.ref).confidence = 0.95;                // a later read reporting a higher confidence
  await model.refresh();
  const s = model.snapshot().held.find((x) => x.ref === h.ref);
  assert.equal(s.status, 'stale', 'a changed reading is never shown in place: the owner must look again');
  assert.equal(await model.perform('d4-confirm', { ref: h.ref, version: h.version }), 'ignored');
  assert.equal(count(sim, 'confirm'), 0);
  await model.perform('d4-review', { ref: h.ref });
  const again = model.snapshot().held.find((x) => x.ref === h.ref);
  await model.perform('d4-confirm', { ref: h.ref, version: again.version });
  const c = sim.calls.find((x) => x.method === 'confirm');
  assert.deepEqual(c.args, [h.ref, again.version], 'reference and version only');
});

test('D4: a question read with low confidence cannot be confirmed from the PC', async () => {
  const { sim, model } = setup();
  await model.refresh();
  const q = model.snapshot().held.find((h) => h.view.id === 'd4:held-question-uncertain');
  assert.equal(action(q.view, 'd4-confirm'), undefined, 'no confirm control is offered');
  assert.ok(action(q.view, 'd4-decline'));
  assert.equal(await model.perform('d4-confirm', { ref: q.ref, version: q.version }), 'refused-question-uncertain');
  assert.equal(count(sim, 'confirm'), 0);
  // Even if a caller bypasses the model, the bridge refuses (the synthetic bridge follows D4 itself).
  assert.deepEqual(await sim.port.confirm(q.ref, q.version), { outcome: 'refused' });
});

test('D4: a view that changed under the owner is stale and acts on nothing; source changes void the confirmation', async () => {
  const { sim, model } = setup();
  await model.refresh();
  const h = heldOk(model.snapshot());
  // A control rendered with another version than the one now known (an old page or a race with a re-read).
  assert.equal(await model.perform('d4-confirm', { ref: h.ref, version: h.version + 1 }), 'stale', 'refused locally');
  assert.equal(count(sim, 'confirm'), 0);
  await model.perform('d4-review', { ref: h.ref });
  // The question is edited, moved or another page changed; the re-read shows the change as stale.
  sim.changeSource(h.ref);
  await model.refresh();
  assert.equal(model.snapshot().held.find((x) => x.ref === h.ref).view.id, 'd4:stale');
  assert.equal(await model.perform('d4-confirm', { ref: h.ref, version: h.version }), 'ignored');
  assert.equal(count(sim, 'confirm'), 0);
  // Not re-read yet: the bridge itself refuses the old version.
  const { sim: s3, model: m3 } = setup();
  await m3.refresh();
  const h3 = heldOk(m3.snapshot());
  s3.changeSource(h3.ref);
  assert.equal(await m3.perform('d4-confirm', { ref: h3.ref, version: h3.version }), 'void-changed');
  // The same change while the confirmation is in flight: the bridge decides, the interface shows its answer.
  const { sim: sim2, model: m2 } = setup();
  await m2.refresh();
  const h2 = heldOk(m2.snapshot());
  const release = sim2.hold('confirm');
  const p = m2.perform('d4-confirm', { ref: h2.ref, version: h2.version });
  sim2.changeSource(h2.ref);
  release();
  assert.equal(await p, 'void-changed');
  assert.equal(m2.snapshot().held.find((x) => x.ref === h2.ref).view.id, 'd4:void');
});

test('D4: expiry by the clock disables the decision without a call; expiry at the bridge is reported as such', async () => {
  const { sim, model, clock } = setup();
  await model.refresh();
  const h = heldOk(model.snapshot());
  clock.advance(10 * 60_000);
  model.tick();
  assert.equal(model.snapshot().held.find((x) => x.ref === h.ref).view.id, 'd4:expired');
  assert.equal(await model.perform('d4-confirm', { ref: h.ref, version: h.version }), 'ignored');
  assert.equal(count(sim, 'confirm'), 0);
  const { sim: s2, model: m2 } = setup();
  await m2.refresh();
  const h2 = heldOk(m2.snapshot());
  s2.expire(h2.ref);
  assert.equal(await m2.perform('d4-confirm', { ref: h2.ref, version: h2.version }), 'expired');
});

test('D4: a used, unknown or forged reference never shows success', async () => {
  const { sim, model } = setup();
  await model.refresh();
  const h = heldOk(model.snapshot());
  await model.perform('d4-confirm', { ref: h.ref, version: h.version });
  assert.deepEqual(await sim.port.confirm(h.ref, h.version), { outcome: 'used' }, 'single use at the bridge');
  assert.equal(await model.perform('d4-confirm', { ref: h.ref, version: h.version }), 'ignored', 'the model does not resend');
  assert.equal(await model.perform('d4-confirm', { ref: 'forged', version: 1 }), 'ignored');
  assert.equal(count(sim, 'confirm'), 2);   // the model's one, plus the direct bridge call above
});

test('D4: an unrecognised or mismatched acknowledgement is "not known", never success', async () => {
  for (const ack of [{ outcome: 'ok' }, {}, undefined, { outcome: 'declined' }]) {
    const { sim, model } = setup();
    await model.refresh();
    const h = heldOk(model.snapshot());
    sim.port.confirm = async () => ack;
    assert.equal(await model.perform('d4-confirm', { ref: h.ref, version: h.version }), 'unknown', JSON.stringify(ack));
    assert.equal(model.snapshot().held.find((x) => x.ref === h.ref).view.id, 'd4:unknown');
  }
});

test('backend failure: the outcome is "not known", nothing is resent, and only the owner re-reads', async () => {
  const { sim, model } = setup();
  await model.refresh();
  const h = heldOk(model.snapshot());
  sim.failNext('confirm');
  assert.equal(await model.perform('d4-confirm', { ref: h.ref, version: h.version }), 'unknown');
  const reads = sim.calls.length;
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(sim.calls.length, reads, 'no call happens by itself: no retry, no polling');
  const u = model.snapshot().held.find((x) => x.ref === h.ref);
  assert.deepEqual(u.view.actions.map((a) => a.effect), ['refresh'], 'the only offer is to check, never to resend');
  await model.perform('refresh');
  assert.equal(model.snapshot().held.find((x) => x.ref === h.ref).status, 'held', 'still held at the bridge: nothing was recorded');
  assert.equal(count(sim, 'confirm'), 1);
});

test('disconnection: fail-closed views, every changing control disabled, nothing sent', async () => {
  const { sim, model } = setup();
  await model.refresh();
  sim.disconnect();
  assert.equal(await model.refresh(), 'unreachable');
  const s = model.snapshot();
  assert.equal(s.banner.id, 'connection:unreachable');
  assert.equal(s.lock.view.id, 'lock:unknown', 'never Ready while the state cannot be read');
  assert.equal(s.suspension.view.id, 'd5:unknown', 'suspension treated as in place');
  assert.notEqual(s.lock.view.cls, 'Ready');
  for (const v of [s.lock.view, ...s.held.map((h) => h.view), ...s.requests.map((r) => r.view)]) {
    for (const a of v.actions) if (a.kind !== 'read' && a.kind !== 'local') assert.equal(a.disabled, true, `${v.id} ${a.label}`);
  }
  const before = sim.calls.length;
  assert.equal(await model.perform('pc-lock'), 'ignored');
  assert.equal(await model.perform('cancel', { ref: s.requests[0].ref }), 'ignored');
  assert.equal(sim.calls.length, before);
  sim.reconnect();
  assert.equal(await model.perform('refresh'), 'ok');
  assert.equal(model.snapshot().banner, null);
});

test('D5: shown once; handwriting, a D4 confirmation and interface state never lift it; only the re-read does', async () => {
  const { sim, model } = setup();
  sim.suspend('crossed-out', 5);
  await model.refresh();
  await model.refresh();
  assert.equal(model.snapshot().notices.filter((n) => n.id.startsWith('d5:')).length, 1, 'one notice, not repeated');
  assert.equal(model.snapshot().suspension.view.id, 'd5:suspended');
  assert.equal(model.snapshot().lock.view.id, 'lock:unlocked-suspended', 'the lock card never says Ready while suspended');
  await model.perform('dismiss', { notice: model.snapshot().suspension.noticeId });
  assert.equal(model.snapshot().notices.length, 0, '"Keep answering suspended" dismisses the one notice');
  await model.refresh();
  assert.equal(model.snapshot().notices.length, 0, 'and it does not come back');
  assert.equal(model.snapshot().suspension.view.id, 'd5:suspended', 'the suspension itself stays');
  assert.equal(sim.handwrittenUnlock(), 'refused');
  await model.refresh();
  assert.equal(model.snapshot().suspension.view.id, 'd5:suspended');
  const h = heldOk(model.snapshot());
  assert.equal(await model.perform('d4-confirm', { ref: h.ref, version: h.version }), 'refused-suspended');
  assert.equal(model.snapshot().suspension.view.id, 'd5:suspended', 'a confirmation does not lift it');
  sim.ignoreNext('pcLiftSuspension');                         // acknowledged but not applied
  assert.equal(await model.perform('pc-unlock-authorized'), 'not-lifted');
  assert.equal(model.snapshot().suspension.view.id, 'd5:not-lifted');
  sim.failNext('pcLiftSuspension');
  assert.equal(await model.perform('pc-unlock-authorized'), 'lift-unknown');
  assert.equal(model.snapshot().suspension.view.cls, 'Locked');
  const release = sim.hold('suspension');
  const p = model.perform('pc-unlock-authorized');
  await flush(); await flush();
  assert.equal(model.snapshot().suspension.view.cls, 'Locked', 'not lifted while the re-read is pending');
  assert.equal(await model.perform('pc-unlock-authorized'), 'ignored-duplicate');
  release();
  assert.equal(await p, 'lifted');
  assert.equal(model.snapshot().suspension.view.id, 'd5:lifted');
  assert.equal(count(sim, 'pcLiftSuspension'), 3);
});

test('lock: the shown state is the re-read one, not the acknowledgement; exam lock offers the strong action', async () => {
  const { sim, model } = setup();
  await model.refresh();
  assert.equal(await model.perform('pc-lock'), 'applied');
  assert.equal(model.snapshot().lock.view.id, 'lock:pc');
  sim.ignoreNext('pcUnlock');
  assert.equal(await model.perform('pc-unlock'), 'not-applied');
  assert.equal(model.snapshot().lock.view.cls, 'Locked');
  sim.examLock();
  await model.refresh();
  assert.equal(action(model.snapshot().lock.view, 'pc-unlock').style, 'danger');
  sim.failNext('pcUnlock');
  assert.equal(await model.perform('pc-unlock'), 'unknown');
  assert.equal(model.snapshot().lock.view.cls, 'Locked');
});

test('cancellation: one call per click, wording from the state at cancelling, no cancel offered once delivered', async () => {
  const { sim, model } = setup();
  await model.refresh();
  const s = model.snapshot();
  const byState = (st) => s.requests.find((r) => r.state === st);
  assert.equal(action(byState('delivered').view, 'cancel'), undefined);
  const release = sim.hold('cancel');
  const p = model.perform('cancel', { ref: byState('processing').ref });
  assert.equal(await model.perform('cancel', { ref: byState('processing').ref }), 'ignored-duplicate');
  release();
  assert.equal(await p, 'cancel:not-sent');
  assert.equal(await model.perform('cancel', { ref: byState('delivery-unknown').ref }), 'cancel:maybe-sent');
  assert.equal(count(sim, 'cancel'), 2);
  const { sim: s2, model: m2 } = setup();
  await m2.refresh();
  s2.failNext('cancel');
  const r = m2.snapshot().requests.find((x) => x.state === 'processing');
  assert.equal(await m2.perform('cancel', { ref: r.ref }), 'cancel:unknown');
  assert.match(m2.snapshot().requests.find((x) => x.ref === r.ref).result.lines.join(' '), /not known whether this was cancelled/);
});

test('resource limits: one notice, restart only on the owner\'s action, never by itself', async () => {
  const { sim, model } = setup();
  sim.resourceStop('below-owner-floor');
  await model.refresh();
  await model.refresh();
  const s = model.snapshot();
  assert.equal(s.resource.view.id, 'resource:below-owner-floor');
  assert.equal(s.notices.filter((n) => n.id.startsWith('resource:')).length, 1);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(count(sim, 'ownerRestart'), 0);
  await model.perform('owner-restart');
  assert.equal(count(sim, 'ownerRestart'), 1);
  assert.equal(model.snapshot().resource.view, null);
  sim.refuseStart();
  await model.refresh();
  assert.equal(model.snapshot().resource.view.id, 'resource:refused');
});

test('capabilities: an unavailable section offers no control; application controls are marked as such', async () => {
  const { sim } = setup();
  const port = { ...sim.port, capabilities: { lock: 'application', cancel: 'application', requests: 'application', d4: 'unavailable', d5: 'unavailable', resource: 'unavailable' } };
  const model = createCompanionModel({ port });
  await model.refresh();
  const s = model.snapshot();
  assert.equal(s.held, null);
  assert.equal(s.suspension, null);
  assert.equal(s.simulatedOnly, false);
  assert.equal(action(s.lock.view, 'pc-lock').kind, 'application');
  assert.equal(count(sim, 'held'), 0, 'an unavailable section is not even read');
  assert.equal(await model.perform('d4-confirm', { ref: 'x', version: 1 }), 'ignored');
});

test('rapid changes: refresh is single-flight and a slow refresh never overwrites an acknowledged outcome', async () => {
  const { sim, model } = setup();
  await model.refresh();
  const h = heldOk(model.snapshot());
  const release = sim.hold('held');
  const r1 = model.refresh();
  assert.equal(await model.refresh(), 'ignored-duplicate');
  await model.perform('d4-decline', { ref: h.ref, version: h.version });   // not blocked by the read
  release();
  await r1;
  assert.equal(model.snapshot().held.find((x) => x.ref === h.ref).view.id, 'd4:declined');
  assert.equal(count(sim, 'held'), 2);
});

test('D5: a second suspension after a lift is notified again, even with no page or time to tell them apart', async () => {
  const { sim, model } = setup();
  sim.suspend(null, null, null);
  await model.refresh();
  assert.equal(model.snapshot().notices.filter((n) => n.id.startsWith('d5:')).length, 1);
  assert.equal(await model.perform('pc-unlock-authorized'), 'lifted');
  sim.suspend(null, null, null);
  await model.refresh();
  assert.equal(model.snapshot().notices.filter((n) => n.id.startsWith('d5:')).length, 1, 'notified again');
});

// A port whose holds carry the application's own state, as Agent 2's do (cbba702: 'held' | 'confirmed' | 'void-changed').
function appStatePort() {
  let items = [];
  const calls = [];
  const port = {
    capabilities: { lock: 'application', requests: 'unavailable', cancel: 'unavailable', d4: 'application', d5: 'unavailable', resource: 'unavailable' },
    readLock: async () => ({ locked: false, source: 'pc', epoch: 'e1' }), pcLock: async () => {}, pcUnlock: async () => {},
    held: async () => items.map((h) => ({ ...h, question: [...h.question] })),
    confirm: async (ref, version) => { calls.push(['confirm', ref, version]); return { outcome: 'confirmed' }; },
    decline: async (ref, version) => { calls.push(['decline', ref, version]); return { outcome: 'declined' }; },
  };
  const item = (o) => ({ ref: 'h1', version: 'v1', state: 'held', page: 2, question: ['What is a vector?'], questionUncertain: false, confidence: 0.5, readAt: '09:00', expiresAt: null, ...o });
  return { port, calls, set: (...xs) => { items = xs.map(item); } };
}

test('D4 application states: a hold the application already reports as confirmed is shown as confirmed, never re-offered', async () => {
  const p = appStatePort();
  p.set({ state: 'confirmed' });
  const model = createCompanionModel({ port: p.port });
  await model.refresh();
  const it = model.snapshot().held[0];
  assert.equal(it.view.id, 'd4:confirmed');
  assert.ok(!it.view.actions.some((a) => a.effect === 'd4-confirm'));
  assert.equal(await model.perform('d4-confirm', { ref: 'h1', version: 'v1' }), 'ignored');
  assert.equal(p.calls.length, 0);
});

test('D4 application states: "void-changed" waits for the re-read; the new reading is shown as stale and decided afresh', async () => {
  const p = appStatePort();
  p.set({});
  const model = createCompanionModel({ port: p.port });
  await model.refresh();
  p.set({ state: 'void-changed', version: null });
  await model.refresh();
  let it = model.snapshot().held[0];
  assert.equal(it.view.id, 'd4:rereading');
  assert.equal(it.view.actions.length, 0, 'nothing can be decided until the page is read again');
  assert.equal(await model.perform('d4-confirm', { ref: 'h1', version: 'v1' }), 'ignored');
  p.set({ version: 'v2', question: ['What is a scalar?'] });
  await model.refresh();
  it = model.snapshot().held[0];
  assert.equal(it.view.id, 'd4:stale', 'a new reading is looked at before deciding');
  await model.perform('d4-review', { ref: 'h1' });
  it = model.snapshot().held[0];
  assert.ok(it.view.lines.includes('“What is a scalar?”'));
  assert.equal(await model.perform('d4-confirm', { ref: 'h1', version: it.version }), 'confirmed');
  assert.deepEqual(p.calls, [['confirm', 'h1', 'v2']]);
});

test('D4 application states: a recorded confirmation that comes back as held was void; the owner may decide again', async () => {
  const p = appStatePort();
  p.set({});
  const model = createCompanionModel({ port: p.port });
  await model.refresh();
  assert.equal(await model.perform('d4-confirm', { ref: 'h1', version: 'v1' }), 'confirmed');
  p.set({ state: 'confirmed' });
  await model.refresh();
  assert.equal(model.snapshot().held[0].view.id, 'd4:confirmed');
  p.set({ state: 'held', version: 'v3' });           // Agent 2 'confirmation-void': the hold stays, re-bound
  await model.refresh();
  assert.equal(model.snapshot().held[0].view.id, 'd4:confirmation-void');
  assert.match(model.snapshot().held[0].view.lines.join(' '), /was not carried out\. Nothing was answered/);
  assert.equal(await model.perform('d4-review', { ref: 'h1' }), 'held');
  assert.equal(await model.perform('d4-confirm', { ref: 'h1', version: 'v3' }), 'confirmed');
  assert.equal(p.calls.length, 2, 'one call per owner click, none by itself');
});

test('D4 application states: a confirmed hold that leaves the list stays as the owner\'s record; an open one becomes "gone"', async () => {
  const p = appStatePort();
  p.set({ state: 'confirmed' }, { ref: 'h2', version: 'v9', page: 5 });
  const model = createCompanionModel({ port: p.port });
  await model.refresh();
  p.set();
  await model.refresh();
  const byRef = Object.fromEntries(model.snapshot().held.map((x) => [x.ref, x.view.id]));
  assert.deepEqual(byRef, { h1: 'd4:confirmed', h2: 'd4:gone' });
});

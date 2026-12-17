// Agent 10 · the companion model over Agent 2's REAL lock controller, activation ledger and delivery coordinator
// (through Agent 9's harness: synthetic notebooks, mock device, stub model). Skips unless AGENT10_TREE names a tree
// holding Agent 2's src/ and Agent 9's tests/reliability/agent9/harness.ts.
//   AGENT10_TREE=<tree> node --test prototypes/agent10/tests/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createCompanionModel } from '../app/companion-model.mjs';
import { createA2Bridge } from '../app/adapters/a2.mjs';
import { createSyntheticBridge } from '../app/adapters/synthetic.mjs';
import { checkPort } from '../app/port.mjs';
import { noteView } from '../interface/states.mjs';

const TREE = process.env.AGENT10_TREE;
const skip = TREE && existsSync(join(TREE, 'tests/reliability/agent9/harness.ts')) ? false : 'set AGENT10_TREE to a tree with Agent 2 and Agent 9 harness';
const load = (rel) => import(pathToFileURL(join(TREE, rel)).href);

async function world() {
  const H = await load('tests/reliability/agent9/harness.ts');
  const F = await load('tests/reliability/agent9/faults.ts');
  const port = F.scriptedUploadPort(['ok', 'ok', 'ok']);
  const h = await H.harness({ port });
  const bridgeFor = () => createA2Bridge({ lock: h.lock, ledger: h.engine.ledger, delivery: h.delivery,
    actions: { pcLock: () => h.lock.pcLock(), pcUnlock: () => h.unlockFromPc() } });
  return { h, H, port, bridgeFor };
}

test('both adapters satisfy the port description', { skip }, async () => {
  const { bridgeFor } = await world();
  assert.deepEqual(checkPort(bridgeFor()), []);
  assert.deepEqual(checkPort(createSyntheticBridge().port), []);
});

test('real lock: the companion locks and unlocks through the application, and shows only what the lock reads back', { skip }, async () => {
  const { h, bridgeFor } = await world();
  const model = createCompanionModel({ port: bridgeFor() });
  await model.refresh();
  const s = model.snapshot();
  assert.equal(s.lock.view.id, 'lock:unlocked');
  assert.equal(s.lock.view.actions[0].kind, 'application');
  assert.equal(s.held, null, 'without the engine\'s holds and the application\'s D4 actions, no confirmation control is offered');
  assert.equal(s.suspension, null, 'without the application\'s lift action, no suspension view is claimed');
  assert.equal(await model.perform('pc-lock'), 'applied');
  assert.equal((await h.lock.read()).locked, true);
  h.restart();                                                   // the lock survives a restart of the application objects
  const after = createCompanionModel({ port: bridgeFor() });
  await after.refresh();
  assert.equal(after.snapshot().lock.view.id, 'lock:pc');
  assert.equal(await after.perform('pc-unlock'), 'applied');
  assert.equal((await h.lock.read()).locked, false);
});

test('real ledger and delivery: a composed answer is listed without its key, and cancelling it stops delivery', { skip }, async () => {
  const { h, H, port, bridgeFor } = await world();
  h.setPage(h.nbA, 0, H.Q('Why is the sky blue?'));
  await h.handle(h.nbA);
  const keys = (await h.ledger(['composed'])).map((e) => e.key);
  assert.equal(keys.length, 1);
  const model = createCompanionModel({ port: bridgeFor() });
  await model.refresh();
  const s = model.snapshot();
  assert.equal(s.requests.length, 1);
  assert.equal(s.requests[0].state, 'composed');
  assert.equal(s.requests[0].view.lines[0], 'Ready to send. Sending waits until the tablet is connected.');
  assert.ok(!JSON.stringify(s).includes(keys[0]), 'the ledger key never reaches the interface');
  assert.equal(await model.perform('cancel', { ref: s.requests[0].ref }), 'cancel:not-sent');
  assert.equal((await h.engine.ledger.get(keys[0])).state, 'abandoned');
  await h.delivery.deliverPending(new AbortController().signal);
  assert.equal(port.onDevice.length, 0, 'nothing was uploaded after the cancel');
  assert.equal(model.snapshot().requests.find((r) => r.ref === s.requests[0].ref).result.id, 'cancel:not-sent');
  await model.refresh();
  assert.equal(model.snapshot().requests.length, 0, 'the abandoned record leaves the open list');
});

test('real delivery: a sent answer offers no cancel; cancelling a finished record says there was nothing to cancel', { skip }, async () => {
  const { h, H, port, bridgeFor } = await world();
  h.setPage(h.nbA, 0, H.Q('What is a vector?'));
  await h.handle(h.nbA);
  const bridge = bridgeFor();
  const model = createCompanionModel({ port: bridge });
  await model.refresh();
  const ref = model.snapshot().requests[0].ref;
  await h.delivery.deliverPending(new AbortController().signal);
  assert.equal(port.onDevice.length, 1);
  assert.deepEqual(await bridge.cancel(ref), { cancelled: false, state: 'delivered' });
  await model.refresh();
  assert.equal(model.snapshot().requests.length, 0, 'finished records leave the open list');
});

// D5 at Agent 2 f6cd879 or later: the lock controller has pcLiftSuspension and the engine reports 'lock-unresolved'.
const d5skip = skip || (existsSync(join(TREE, 'src/activation/ownerAction.ts')) ? false : 'Agent 2 D5 (ownerAction.ts) not in the tree');
let issuer;   // the test plays Agent 1's PC command: it claims the process-wide owner-action issuer once

async function d5World() {
  const w = await world();
  const ACT = await load('src/activation/index.ts');
  issuer ??= ACT.claimOwnerActionIssuer();
  let last = null;
  const bridgeFor = (mint = () => issuer.issue('lift-suspension')) => createA2Bridge({
    lock: w.h.lock, ledger: w.h.engine.ledger, delivery: w.h.delivery,
    actions: { pcLock: () => w.h.lock.pcLock(), pcUnlock: () => w.h.unlockFromPc(), pcLiftSuspension: () => w.h.liftSuspensionFromPc(mint()) },
    lastUnresolved: () => last,
  });
  const writeUnclearLock = async () => {
    w.h.setPage(w.h.control, 0, [{ text: 'lock ai', line: 0 }]);   // not upper case: a plausible LOCK AI (Agent 2 D5)
    const r = await w.h.handle(w.h.control);
    const n = r.notes.find((x) => x.type === 'lock-unresolved');
    if (n) last = { pageIndex: n.pageIndex, why: n.why, at: '2026-12-14T10:00:00Z' };
    return n;
  };
  return { ...w, ACT, bridgeFor, writeUnclearLock };
}

test('real D5: an unclear LOCK AI suspends answering; handwriting, a plain unlock and a forged action do not lift it; the owner\'s action does', { skip: d5skip }, async () => {
  const { h, bridgeFor, writeUnclearLock } = await d5World();
  const port = bridgeFor();
  assert.equal(port.capabilities.d5, 'application');
  assert.deepEqual(checkPort(port), []);
  const model = createCompanionModel({ port });
  await model.refresh();
  assert.equal(model.snapshot().suspension.status, 'none');
  assert.equal(model.snapshot().lock.view.id, 'lock:unlocked');

  const note = await writeUnclearLock();
  assert.ok(note, 'Agent 2 reports lock-unresolved');
  await model.refresh();
  let s = model.snapshot();
  assert.equal(s.suspension.view.id, 'd5:suspended');
  assert.match(s.suspension.view.lines[0], /^A LOCK AI on page 1 was not written as a clear command \(seen at 10:00\)/);
  assert.equal(s.lock.view.id, 'lock:unresolved');
  assert.ok(!s.lock.view.actions.some((a) => a.effect === 'pc-unlock'), 'no plain unlock while suspended (Agent 2 refuses it)');
  assert.equal(s.notices.filter((n) => n.id.startsWith('d5:')).length, 1);

  // Neither handwriting nor a plain PC unlock lifts it, and it survives a restart of the application objects.
  assert.equal(await h.lock.handwrittenUnlock(), 'refused-suspended');
  assert.equal(await h.lock.pcUnlock(), 'refused-suspended');
  h.restart();
  const after = createCompanionModel({ port: bridgeFor() });
  await after.refresh();
  assert.equal(after.snapshot().suspension.view.id, 'd5:suspended');

  // A forged action (not minted by the issuer) is refused by Agent 2: the interface shows "not lifted".
  const forged = createCompanionModel({ port: bridgeFor(() => ({ kind: 'lift-suspension', id: 'x', issuedAt: new Date().toISOString(), via: 'pc' })) });
  await forged.refresh();
  assert.equal(await forged.perform('pc-unlock-authorized'), 'not-lifted');
  assert.equal(forged.snapshot().suspension.view.id, 'd5:not-lifted');
  assert.equal((await h.lock.read()).source, 'unresolved');

  // The owner's authorized action lifts it; "Ready" only after the re-read.
  assert.equal(await after.perform('pc-unlock-authorized'), 'lifted');
  s = after.snapshot();
  assert.equal(s.suspension.view.id, 'd5:lifted');
  assert.equal((await h.lock.read()).locked, false);
  await after.refresh();
  assert.equal(after.snapshot().lock.view.id, 'lock:unlocked');
});

test('real D5 without the application\'s lift action: no suspension control is offered (capability unavailable)', { skip: d5skip }, async () => {
  const { bridgeFor } = await world();
  assert.equal(bridgeFor().capabilities.d5, 'unavailable');
});

// D4 at Agent 2 cbba702 or later: engine.holds (list, confirm, decline). The test plays Agent 1's PC command: it holds
// the issuer, mints 'confirm-answer' / 'decline-answer' only for the owner's click, and carries a confirmation out at
// once on the same document version (Agent 2 D4-D5-IMPLEMENTATION.md R5).
const d4skip = skip || (existsSync(join(TREE, 'src/activation/holds.ts')) ? false : 'Agent 2 D4 (holds.ts) not in the tree');
const POSSIBLE = (q, qConfidence) => [{ text: q, line: 0, ...(qConfidence === undefined ? {} : { confidence: qConfidence }) }, { text: 'ANSWER', line: 1, confidence: 0.5 }];

async function d4World() {
  const w = await d5World();
  const CTX = await load('src/context/index.ts');
  const signal = () => new AbortController().signal;
  const calls = { confirm: 0, decline: 0 };
  let mint = (kind) => issuer.issue(kind);
  const actions = {
    pcLock: () => w.h.lock.pcLock(), pcUnlock: () => w.h.unlockFromPc(),
    async confirmHeld(id, binding) {
      calls.confirm++;
      const item = (await w.h.engine.holds.list()).find((x) => x.id === id);
      const r = await w.h.engine.holds.confirm(id, binding, mint('confirm-answer'));
      if (r.status === 'confirmed' && item) { await w.h.handle(item.notebook); await w.h.delivery.deliverPending(signal()); }
      return r;
    },
    async declineHeld(id) { calls.decline++; return w.h.engine.holds.decline(id, mint('decline-answer')); },
  };
  const bridgeFor = () => createA2Bridge({ lock: w.h.lock, ledger: w.h.engine.ledger, delivery: w.h.delivery, actions,
    holds: w.h.engine.holds, minQuestionConfidence: CTX.MIN_QUESTION_CONFIDENCE });
  const notes = [];
  const pass = async (nb = w.h.nbA) => { const r = await w.h.handle(nb); notes.push(...r.notes); return r; };
  return { ...w, llm: w.h.llm, CTX, bridgeFor, pass, notes, calls, forge: () => { mint = (kind) => ({ kind, id: 'forged', issuedAt: new Date().toISOString(), via: 'pc' }); } };
}

test('real D4: a possible ANSWER is listed without its id or binding; confirmed once through the application, then answered once', { skip: d4skip }, async () => {
  const { h, port, llm, bridgeFor, pass, notes, calls } = await d4World();
  h.setPage(h.nbA, 0, POSSIBLE('What is a synthetic vector?'));
  await pass();
  const held = await h.engine.holds.list();
  assert.equal(held.length, 1, 'Agent 2 holds the possible ANSWER');
  const bridge = bridgeFor();
  assert.equal(bridge.capabilities.d4, 'application');
  assert.deepEqual(checkPort(bridge), []);
  const model = createCompanionModel({ port: bridge });
  await model.refresh();
  let s = model.snapshot();
  assert.equal(s.held.length, 1);
  const item = s.held[0];
  assert.equal(item.view.id, 'd4:held');
  assert.match(item.view.lines[0], /^ANSWER on page 1 was read with low confidence \(0\.5\)/);
  assert.ok(item.view.lines.includes('“What is a synthetic vector?”'));
  assert.ok(item.view.actions.every((a) => a.kind === 'application'), 'the controls reach the application, not a simulation');
  for (const secret of [held[0].id, held[0].binding]) assert.ok(!JSON.stringify(s).includes(secret), 'no ledger key or binding reaches the interface');
  assert.equal(llm.calls.length, 0, 'nothing runs before the owner decides');

  // Double click: one confirmation, recorded once by Agent 2, answered once.
  const [a, b] = await Promise.all([model.perform('d4-confirm', { ref: item.ref, version: item.version }), model.perform('d4-confirm', { ref: item.ref, version: item.version })]);
  assert.deepEqual([a, b].sort(), ['confirmed', 'ignored-duplicate']);
  assert.equal(calls.confirm, 1);
  assert.equal(port.onDevice.length, 1, 'answered and delivered once');
  assert.equal((await h.engine.holds.provenance(held[0].id)).confidence, held[0].confidence, 'the reading\'s confidence is unchanged');
  await model.refresh();
  s = model.snapshot();
  assert.equal(s.held[0].view.id, 'd4:confirmed', 'carried out: the hold is gone, the confirmation stays as the owner\'s record');
  assert.equal(await model.perform('d4-confirm', { ref: item.ref, version: item.version }), 'ignored');
  assert.equal(calls.confirm, 1);
  // Every note Agent 2 produced on the way has wording (Agent 5 finding: noteView threw on the D4 notes).
  await pass();
  assert.ok(notes.some((n) => n.type === 'answer-held'));
  for (const n of notes) assert.doesNotThrow(() => noteView(n, { batch: notes }), JSON.stringify(n));
});

test('real D4: a reading that changed after it was shown is refused by Agent 2 and shown again; never answered from the old view', { skip: d4skip }, async () => {
  const { h, port, llm, bridgeFor, pass } = await d4World();
  h.setPage(h.nbA, 0, POSSIBLE('What is a vector?'));
  await pass();
  const model = createCompanionModel({ port: bridgeFor() });
  await model.refresh();
  const old = model.snapshot().held[0];
  // The question is edited on the tablet and read again before the owner clicks: Agent 2 re-binds the hold.
  h.setPage(h.nbA, 0, POSSIBLE('What is a scalar?'));
  await pass();
  const out = await model.perform('d4-confirm', { ref: old.ref, version: old.version });
  assert.equal(out, 'void-changed', 'Agent 2 refuses the old binding (refused-mismatch); nothing is confirmed');
  assert.equal(port.onDevice.length, 0);
  assert.equal(llm.calls.length, 0);
  await model.refresh();
  const now = model.snapshot().held.find((x) => x.view.id === 'd4:held' || x.view.id === 'd4:stale');
  assert.ok(now, 'the current reading is offered for a fresh decision');
  if (now.view.id === 'd4:stale') await model.perform('d4-review', { ref: now.ref });
  const cur = model.snapshot().held.find((x) => x.ref === now.ref);
  assert.ok(cur.view.lines.includes('“What is a scalar?”'), 'the owner decides on the reading as it is now');
  assert.equal(await model.perform('d4-confirm', { ref: cur.ref, version: cur.version }), 'confirmed');
  assert.equal(port.onDevice.length, 1);
});

test('real D4: an uncertain question offers only "Do not answer"; declining ends the hold unanswered through the application', { skip: d4skip }, async () => {
  const { h, port, llm, bridgeFor, pass, calls } = await d4World();
  h.setPage(h.nbA, 0, POSSIBLE('Find x if x^2 = 3?5', 0.4));
  await pass();
  const held = await h.engine.holds.list();
  assert.equal(held.length, 1);
  const model = createCompanionModel({ port: bridgeFor() });
  await model.refresh();
  const it = model.snapshot().held[0];
  assert.equal(it.view.id, 'd4:held-question-uncertain');
  assert.deepEqual(it.view.actions.map((a) => a.effect), ['d4-decline']);
  assert.equal(await model.perform('d4-confirm', { ref: it.ref, version: it.version }), 'refused-question-uncertain');
  assert.equal(calls.confirm, 0, 'a confirmation never reaches the application for an uncertain question');
  assert.equal(await model.perform('d4-decline', { ref: it.ref, version: it.version }), 'declined');
  assert.equal((await h.engine.ledger.get(held[0].id)).state, 'abandoned');
  await pass();
  assert.deepEqual([port.onDevice.length, llm.calls.length], [0, 0]);
});

test('real D4: a forged owner action is refused by Agent 2 and shown as refused; a suspension empties the list', { skip: d4skip }, async () => {
  const { h, port, bridgeFor, pass, forge, writeUnclearLock } = await d4World();
  h.setPage(h.nbA, 0, POSSIBLE('What is a matrix?'));
  await pass();
  forge();
  const model = createCompanionModel({ port: bridgeFor() });
  await model.refresh();
  const it = model.snapshot().held[0];
  assert.equal(await model.perform('d4-confirm', { ref: it.ref, version: it.version }), 'refused');
  assert.equal(model.snapshot().held[0].view.id, 'd4:refused');
  assert.equal(port.onDevice.length, 0);
  // D5 wins over every hold: while suspended Agent 2 lists none, and the interface offers no decision.
  const second = createCompanionModel({ port: bridgeFor() });
  await second.refresh();
  assert.equal(second.snapshot().held[0].view.id, 'd4:held');
  assert.ok(await writeUnclearLock(), 'suspended');
  await second.refresh();
  assert.ok(second.snapshot().held.every((x) => x.view.actions.every((a) => a.effect !== 'd4-confirm')), 'no confirmation offered while suspended');
  assert.equal(port.onDevice.length, 0);
});

// R9-F01 (#22; reproduces #9 7791046687): Agent 2's ledger skips a record that cannot be read in list(), and names it
// in unreadable() (02e8896). The companion lists it for the owner, sends nothing and changes nothing.
test('real ledger, R9-F01: an unreadable record is shown as needing attention, untouched; the other answer is still delivered', { skip }, async (t) => {
  const { h, H, port, bridgeFor } = await world();
  if (typeof h.engine.ledger.unreadable !== 'function') { t.skip('Agent 2 before 02e8896: the ledger has no unreadable()'); return; }
  h.setPage(h.nbA, 0, H.Q('Why is the sky blue?'));
  h.setPage(h.nbA, 1, H.Q('What is a vector?'));
  await h.handle(h.nbA);
  const keys = (await h.ledger(['composed'])).map((e) => e.key);
  assert.equal(keys.length, 2);
  const [bad, good] = keys;
  const original = await h.store.get('ledger', bad);
  const damaged = new TextEncoder().encode('{"v":2,"state":"??');
  await h.store.put('ledger', bad, damaged);
  const reports = await h.delivery.deliverPending(new AbortController().signal);
  assert.deepEqual(reports.map((r) => [r.requestKey === bad ? 'bad' : 'good', r.status]), [['bad', 'needs-owner'], ['good', 'delivered']]);
  const model = createCompanionModel({ port: bridgeFor() });
  assert.equal(await model.refresh(), 'ok');
  const s = model.snapshot();
  assert.equal(s.requests.length, 1, JSON.stringify(s.requests));
  assert.equal(s.requests[0].reason, 'unreadable-record');
  assert.equal(s.requests[0].view.cls, 'Needs your attention');
  assert.deepEqual(s.requests[0].view.actions, []);
  for (const k of keys) assert.ok(!JSON.stringify(s).includes(k), 'no ledger key reaches the interface');
  assert.equal(await model.perform('cancel', { ref: s.requests[0].ref }), 'ignored');
  assert.deepEqual(await bridgeFor().cancel('r1'), { cancelled: false, state: null }, 'a fresh adapter knows no reference');
  assert.deepEqual(await h.store.get('ledger', bad), damaged, 'the record was rewritten');
  assert.equal(port.onDevice.length, 1, 'only the readable answer was sent');
  // The owner restores the record from a backup: it leaves the list, and is delivered once by the next pass.
  await h.store.put('ledger', bad, original);
  await h.engine.ledger.list(['delivered']);       // a full scan, as the next pass runs it
  await model.refresh();
  assert.deepEqual(model.snapshot().requests.map((r) => [r.state, r.reason]), [['composed', null]]);
  await h.delivery.deliverPending(new AbortController().signal);
  assert.equal(port.onDevice.length, 2);
});

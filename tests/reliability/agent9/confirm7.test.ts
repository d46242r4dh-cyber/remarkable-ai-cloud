// R9.7 item 2: D4 confirmation acceptance tests (owner decision D4; Agent 2 cbba702,
// docs/agent2/D4-D5-IMPLEMENTATION.md). An uncertain ANSWER (0.3 <= confidence < 0.9) is HELD; only an
// explicit owner confirmation at the PC (an OwnerAction of kind 'confirm-answer') lets it run, and only
// once, for exactly the reading the owner saw. Written against the published HeldAnswers API and observable
// behaviour (flow results, ledger, uploads, model calls), never against internals.
// Own file: the owner-action issuer can be claimed once per process, and node --test runs each file in its
// own process. One shared, settable clock drives the issuer and the engine (owner action TTL, confirmation
// TTL and hold TTL).
// REAL: A2 activation (holds, lock, ledger), flow, delivery, compose. MOCK: synthetic recognizer (scripted
// text and confidence; it never reads ink), device, model, upload port, in-memory store. Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { live, needs } from './support.ts';
import { scriptedLlm, scriptedUploadPort } from './faults.ts';
import { A2_MODULES, JSON_REPLY, a2, harness } from './harness.ts';

const NEEDS = [...A2_MODULES, 'tests/mocks/memoryStore.ts', 'tests/mocks/mockDevice.ts'];
const HAS_D4 = typeof a2.ACT.CONFIRMATION_TTL_MS === 'number' && typeof a2.ACT.HOLD_TTL_MS === 'number';
const CONFIRM_TTL: number = a2.ACT.CONFIRMATION_TTL_MS ?? 10 * 60_000;
const HOLD_TTL: number = a2.ACT.HOLD_TTL_MS ?? 24 * 3_600_000;
const OPEN = ['reserved', 'processing', 'composed', 'delivery-pending', 'delivery-unknown', 'needs-owner', 'held', 'awaiting-confirmation'];
const WARNING = 'answer-command-confirmed-by-owner';
const MIN = 60_000;

let t = Date.parse('2026-12-14T10:00:00Z');
const clock = () => new Date(t);
const advance = (ms: number) => { t += ms; };
let issuer: any;
const owner = () => (issuer ??= a2.ACT.claimOwnerActionIssuer(clock));

/** A possible ANSWER (read at 0.5): held, never answered without the owner. */
const POSSIBLE = (q: string, qConfidence?: number) => [
  { text: q, line: 0, ...(qConfidence === undefined ? {} : { confidence: qConfidence }) },
  { text: 'ANSWER', line: 1, confidence: 0.5 },
];

async function rig() {
  const port = scriptedUploadPort(['ok', 'ok', 'ok', 'ok']);
  const llm = scriptedLlm([JSON_REPLY, JSON_REPLY, JSON_REPLY, JSON_REPLY]);
  const h = await harness({ port, llm, engineClock: clock });
  return { h, port, llm };
}
/** One application pass over the CURRENT export, then delivery. */
async function pass(h: any) {
  const r = await h.handle(h.nbA);
  await h.delivery.deliverPending(live());
  return r;
}
/** The PC carrying out a confirmation: handle the same document version again, then deliver. */
async function carryOut(h: any, pages: readonly any[]) {
  const r = await h.handle(h.nbA, new AbortController().signal, pages);
  await h.delivery.deliverPending(live());
  return r;
}
/** Writes the possible ANSWER, runs one pass, returns the single held item and the export it came from. */
async function held(h: any, q = 'Held question?', qConfidence?: number, salt = 'p') {
  h.setPage(h.nbA, 0, POSSIBLE(q, qConfidence) as any, salt);
  const pages = await h.device.exportPages(h.nbA);
  await carryOut(h, pages);
  const list = await h.engine.holds.list();
  assert.equal(list.length, 1, `expected exactly one held item: ${JSON.stringify(list)}`);
  assert.equal(list[0].state, 'held');
  return { item: list[0], pages };
}
const noteTypes = (r: any) => r.notes.map((n: any) => n.type);
/** Stored readings of held commands (documented record name `hold-<key>`, D4-D5-IMPLEMENTATION.md): deleted when a hold ends. */
const holdRecords = async (h: any) => (await h.store.keys('activation')).filter((k: string) => k.startsWith('hold-'));
const counts = (port: any, llm: any) => [port.onDevice.length, llm.calls.length];

describe('R9.7: D4 — an uncertain ANSWER runs only on an explicit owner confirmation, once', needs(...NEEDS), () => {
  test('(A) a held item is listed with its reading and is never answered without the owner: passes, re-exports and a restart', { skip: !HAS_D4 && 'D4 not implemented' }, async () => {
    const { h, port, llm } = await rig();
    const { item } = await held(h);
    assert.equal(item.confidence, 0.5);
    assert.deepEqual(item.question.map((q: any) => q.text), ['Held question?']);
    assert.ok(item.binding.length > 0);
    for (let i = 0; i < 3; i++) await pass(h);
    h.restart();
    await pass(h);
    advance(30 * MIN);
    await pass(h);
    assert.deepEqual(counts(port, llm), [0, 0], 'answered before the owner confirmed');
    assert.equal((await h.engine.holds.list()).length, 1);
    assert.equal(await h.engine.holds.provenance(item.id), null);
  });

  test('(B) confirm only records: nothing runs until the PC handles the same version; then answered and delivered once, marked owner-confirmed', { skip: !HAS_D4 && 'D4 not implemented' }, async () => {
    const { h, port, llm } = await rig();
    const { item, pages } = await held(h);
    const action = owner().issue('confirm-answer');
    const r = await h.engine.holds.confirm(item.id, item.binding, action);
    assert.equal(r.status, 'confirmed');
    assert.deepEqual(counts(port, llm), [0, 0], 'confirm itself answered');
    assert.equal((await h.engine.holds.list())[0].state, 'confirmed');
    const p = await h.engine.holds.provenance(item.id);
    assert.equal(p?.by, 'owner-pc');
    assert.equal(p?.action, action.id);
    assert.equal(p?.binding, item.binding);
    assert.equal(p?.confidence, 0.5, 'the reading confidence must be kept, not raised by the confirmation');
    const out = await carryOut(h, pages);
    assert.ok(noteTypes(out).includes('answer-confirmed'), JSON.stringify(out.notes));
    assert.deepEqual(counts(port, llm), [1, 1]);
    assert.ok(JSON.stringify(out.responses).includes(WARNING), 'the released response must carry the owner-confirmed warning');
    // Replays of the pass, a re-export of the same version and a restart answer nothing more.
    await carryOut(h, pages);
    await pass(h);
    h.restart();
    await carryOut(h, pages);
    await pass(h);
    assert.deepEqual(counts(port, llm), [1, 1], 'answered or delivered twice');
    assert.equal((await h.ledger(OPEN)).length, 0);
    assert.equal((await h.engine.holds.list()).length, 0);
    assert.notEqual(await h.engine.holds.provenance(item.id), null, 'the provenance of a carried-out confirmation must stay recorded');
    assert.deepEqual(await holdRecords(h), [], 'the stored reading must be deleted once the hold is released (bounded storage)');
  });

  test('(C) replay: a second confirmation, a spent, copied, wrong-kind or forged action is refused and changes nothing', { skip: !HAS_D4 && 'D4 not implemented' }, async () => {
    const { h, port, llm } = await rig();
    const { item, pages } = await held(h);
    const bogus: Array<[string, unknown]> = [
      ['JSON copy of a genuine action', JSON.parse(JSON.stringify(owner().issue('confirm-answer')))],
      ['spread copy of a genuine action', { ...owner().issue('confirm-answer') }],
      ['wrong kind (lift-suspension)', owner().issue('lift-suspension')],
      ['wrong kind (decline-answer)', owner().issue('decline-answer')],
      ['tablet-shaped text', 'confirm-answer'],
      ['null', null],
    ];
    for (const [name, a] of bogus) {
      const r = await h.engine.holds.confirm(item.id, item.binding, a);
      assert.equal(r.status, 'refused-not-owner', name);
    }
    assert.equal(await h.engine.holds.provenance(item.id), null, 'a refused action recorded a confirmation');
    await carryOut(h, pages);
    assert.deepEqual(counts(port, llm), [0, 0], 'a refused action released the hold');

    const action = owner().issue('confirm-answer');
    assert.equal((await h.engine.holds.confirm(item.id, item.binding, action)).status, 'confirmed');
    assert.equal((await h.engine.holds.confirm(item.id, item.binding, action)).status, 'refused-not-owner', 'a spent action was accepted');
    assert.equal((await h.engine.holds.confirm(item.id, item.binding, owner().issue('confirm-answer'))).status, 'refused-duplicate');
    await carryOut(h, pages);
    assert.deepEqual(counts(port, llm), [1, 1]);
    // After release: a fresh genuine confirmation of the same item is refused; nothing runs again.
    const again = await h.engine.holds.confirm(item.id, item.binding, owner().issue('confirm-answer'));
    assert.notEqual(again.status, 'confirmed');
    await carryOut(h, pages);
    assert.deepEqual(counts(port, llm), [1, 1], 'replayed after release');
  });

  test('(C2) concurrent passes after one confirmation release it once', { skip: !HAS_D4 && 'D4 not implemented' }, async () => {
    const { h, port, llm } = await rig();
    const { item, pages } = await held(h);
    assert.equal((await h.engine.holds.confirm(item.id, item.binding, owner().issue('confirm-answer'))).status, 'confirmed');
    const rs = await Promise.all([0, 1, 2].map(() => h.handle(h.nbA, new AbortController().signal, pages)));
    await h.delivery.deliverPending(live());
    assert.equal(rs.reduce((n: number, r: any) => n + r.responses.length, 0), 1);
    assert.deepEqual(counts(port, llm), [1, 1]);
  });

  test('(C3) two application instances over one store (no shared mutex) race after one confirmation: released once', { skip: !HAS_D4 && 'D4 not implemented' }, async () => {
    const { h, port, llm } = await rig();
    const { item, pages } = await held(h);
    assert.equal((await h.engine.holds.confirm(item.id, item.binding, owner().issue('confirm-answer'))).status, 'confirmed');
    const first = h.flow;
    h.restart();
    const second = h.flow;
    assert.notEqual(first, second);
    const rs = await Promise.all([first, second, first, second].map((f: any) => f.handle(h.nbA, pages, new AbortController().signal)));
    await h.delivery.deliverPending(live());
    assert.equal(rs.reduce((n: number, r: any) => n + r.responses.length, 0), 1, JSON.stringify(rs.map((r: any) => r.notes)));
    assert.deepEqual(counts(port, llm), [1, 1]);
  });

  test('(D) binding: a wrong or another item\'s binding is refused; a changed reading after listing is refused or voided', { skip: !HAS_D4 && 'D4 not implemented' }, async () => {
    const { h, port, llm } = await rig();
    const { item } = await held(h, 'First question?');
    assert.equal((await h.engine.holds.confirm(item.id, item.binding + 'x', owner().issue('confirm-answer'))).status, 'refused-mismatch');
    assert.equal((await h.engine.holds.confirm(item.id, '', owner().issue('confirm-answer'))).status, 'refused-mismatch');
    assert.equal((await h.engine.holds.confirm('not-a-key', item.binding, owner().issue('confirm-answer'))).status, 'refused-unknown');
    // The question is rewritten (same command, new version) after the owner looked: the old binding no longer names it.
    h.setPage(h.nbA, 0, POSSIBLE('Second question?') as any, 'p');
    const pages2 = await h.device.exportPages(h.nbA);
    await carryOut(h, pages2);
    const r = await h.engine.holds.confirm(item.id, item.binding, owner().issue('confirm-answer'));
    assert.ok(['refused-mismatch', 'refused-stale', 'refused-unknown'].includes(r.status), `stale binding accepted: ${r.status}`);
    await carryOut(h, pages2);
    assert.deepEqual(counts(port, llm), [0, 0]);
  });

  test('(D2) the reading changes between confirm and the carrying-out pass: the confirmation is void, nothing answered', { skip: !HAS_D4 && 'D4 not implemented' }, async () => {
    const { h, port, llm } = await rig();
    const { item } = await held(h, 'First question?');
    assert.equal((await h.engine.holds.confirm(item.id, item.binding, owner().issue('confirm-answer'))).status, 'confirmed');
    h.setPage(h.nbA, 0, POSSIBLE('Changed question?') as any, 'p');
    const r = await pass(h);
    assert.ok(!noteTypes(r).includes('answer-confirmed'), JSON.stringify(r.notes));
    assert.deepEqual(counts(port, llm), [0, 0], 'a confirmation was carried out for a reading the owner never saw');
    for (let i = 0; i < 2; i++) await pass(h);
    assert.deepEqual(counts(port, llm), [0, 0]);
    // Still held for the NEW reading, unconfirmed, under a new binding: the owner must look again.
    const list = await h.engine.holds.list();
    assert.deepEqual(list.map((x: any) => [x.id, x.state]), [[item.id, 'held']]);
    assert.notEqual(list[0].binding, item.binding);
    assert.deepEqual(list[0].question.map((q: any) => q.text), ['Changed question?']);
  });

  test('(E) a new export of the same content (new version) after confirm voids the confirmation', { skip: !HAS_D4 && 'D4 not implemented' }, async () => {
    const { h, port, llm } = await rig();
    const { item } = await held(h);
    assert.equal((await h.engine.holds.confirm(item.id, item.binding, owner().issue('confirm-answer'))).status, 'confirmed');
    h.setPage(h.nbA, 0, POSSIBLE('Held question?') as any, 'p'); // identical strokes, rewritten: version++
    const pages2 = await h.device.exportPages(h.nbA);
    assert.notEqual(pages2[0].snapshot, item.snapshot, 'precondition: the rewrite must be a new version');
    const r = await carryOut(h, pages2);
    assert.ok(noteTypes(r).includes('confirmation-void'), JSON.stringify(r.notes));
    assert.deepEqual(counts(port, llm), [0, 0]);
  });

  test('(F) a confirmation not carried out within 10 minutes expires; an owner action past its lifetime is refused', { skip: !HAS_D4 && 'D4 not implemented' }, async () => {
    const { h, port, llm } = await rig();
    const { item, pages } = await held(h);
    assert.equal((await h.engine.holds.confirm(item.id, item.binding, owner().issue('confirm-answer'))).status, 'confirmed');
    advance(CONFIRM_TTL + 1_000);
    const r = await carryOut(h, pages);
    assert.ok(r.notes.some((n: any) => n.type === 'confirmation-void' && n.reason === 'expired'), JSON.stringify(r.notes));
    assert.deepEqual(counts(port, llm), [0, 0], 'an expired confirmation was carried out');
    // An action minted long ago is refused at the PC step.
    const old = owner().issue('confirm-answer');
    advance((a2.ACT.OWNER_ACTION_TTL_MS ?? 10 * MIN) + 1_000);
    const [cur] = await h.engine.holds.list();
    assert.equal((await h.engine.holds.confirm(cur.id, cur.binding, old)).status, 'refused-not-owner');
    // Recovery: the hold is still there; a fresh confirmation carried out right away answers once.
    assert.equal((await h.engine.holds.confirm(cur.id, cur.binding, owner().issue('confirm-answer'))).status, 'confirmed');
    await carryOut(h, pages);
    assert.deepEqual(counts(port, llm), [1, 1]);
  });

  test('(F2) a hold past its 24-hour lifetime cannot be confirmed', { skip: !HAS_D4 && 'D4 not implemented' }, async () => {
    const { h, port, llm } = await rig();
    const { item, pages } = await held(h);
    advance(HOLD_TTL + MIN);
    const r = await h.engine.holds.confirm(item.id, item.binding, owner().issue('confirm-answer'));
    assert.notEqual(r.status, 'confirmed');
    await carryOut(h, pages);
    assert.deepEqual(counts(port, llm), [0, 0]);
    assert.equal((await h.engine.holds.list()).length, 0);
  });

  test('(G) one hold\'s binding cannot confirm another hold', { skip: !HAS_D4 && 'D4 not implemented' }, async () => {
    const { h, port, llm } = await rig();
    h.setPage(h.nbA, 0, POSSIBLE('Question A?') as any, 'a');
    h.setPage(h.nbA, 1, POSSIBLE('Question B?') as any, 'b');
    const pages = await h.device.exportPages(h.nbA);
    await carryOut(h, pages);
    const list = await h.engine.holds.list();
    assert.equal(list.length, 2, JSON.stringify(list));
    const [a, b] = list;
    assert.equal((await h.engine.holds.confirm(a.id, b.binding, owner().issue('confirm-answer'))).status, 'refused-mismatch');
    assert.equal((await h.engine.holds.confirm(b.id, a.binding, owner().issue('confirm-answer'))).status, 'refused-mismatch');
    await carryOut(h, pages);
    assert.deepEqual(counts(port, llm), [0, 0]);
    // Confirming A answers A only.
    assert.equal((await h.engine.holds.confirm(a.id, a.binding, owner().issue('confirm-answer'))).status, 'confirmed');
    const r = await carryOut(h, pages);
    assert.deepEqual(counts(port, llm), [1, 1]);
    assert.equal(r.notes.filter((n: any) => n.type === 'answer-confirmed').length, 1);
    assert.deepEqual((await h.engine.holds.list()).map((x: any) => x.id), [b.id]);
  });

  test('(H) a lock after the confirmation wins: nothing answered while locked, and the confirmation does not survive the unlock', { skip: !HAS_D4 && 'D4 not implemented' }, async () => {
    const { h, port, llm } = await rig();
    const { item, pages } = await held(h);
    assert.equal((await h.engine.holds.confirm(item.id, item.binding, owner().issue('confirm-answer'))).status, 'confirmed');
    await h.lock.pcLock();
    const r = await carryOut(h, pages);
    assert.equal(r.status, 'locked');
    assert.deepEqual(await h.engine.holds.list(), [], 'holds listed while locked');
    assert.equal((await h.engine.holds.confirm(item.id, item.binding, owner().issue('confirm-answer'))).status, 'refused-locked');
    await h.unlockFromPc();
    await carryOut(h, pages);
    await pass(h);
    assert.deepEqual(counts(port, llm), [0, 0], 'a confirmation from before the lock was carried out after the unlock');
  });

  test('(H2) an unresolved LOCK AI written after the confirmation suspends: nothing answered, confirmation refused', { skip: !HAS_D4 && 'D4 not implemented' }, async () => {
    const { h, port, llm } = await rig();
    const { item } = await held(h);
    assert.equal((await h.engine.holds.confirm(item.id, item.binding, owner().issue('confirm-answer'))).status, 'confirmed');
    h.setPage(h.nbA, 1, [{ text: 'Lock AI', confidence: 0.98, line: 3 }] as any, 'lock');
    await pass(h);
    assert.equal((await h.lock.read()).locked, true);
    await pass(h);
    assert.equal((await h.engine.holds.confirm(item.id, item.binding, owner().issue('confirm-answer'))).status, 'refused-suspended');
    assert.deepEqual(counts(port, llm), [0, 0]);
  });

  test('(I) a confirmed command over an uncertain question (< 0.6) still never reaches the model', { skip: !HAS_D4 && 'D4 not implemented' }, async () => {
    const { h, port, llm } = await rig();
    const { item, pages } = await held(h, 'Blurry question?', 0.4);
    assert.equal((await h.engine.holds.confirm(item.id, item.binding, owner().issue('confirm-answer'))).status, 'confirmed');
    const r = await carryOut(h, pages);
    assert.equal(llm.calls.length, 0, 'the question check was bypassed by the owner confirmation');
    // Whatever is delivered (a clarification) is at most one document.
    assert.ok(port.onDevice.length <= 1);
    await carryOut(h, pages);
    assert.ok(port.onDevice.length <= 1);
    assert.equal(llm.calls.length, 0);
    void r;
  });

  test('(J) decline ends the hold for good and withdraws a pending confirmation', { skip: !HAS_D4 && 'D4 not implemented' }, async () => {
    const { h, port, llm } = await rig();
    const { item, pages } = await held(h);
    assert.equal((await h.engine.holds.confirm(item.id, item.binding, owner().issue('confirm-answer'))).status, 'confirmed');
    assert.equal(await h.engine.holds.decline(item.id, owner().issue('confirm-answer')), 'refused-not-owner');
    assert.equal(await h.engine.holds.decline(item.id, owner().issue('decline-answer')), 'declined');
    await carryOut(h, pages);
    h.restart();
    await carryOut(h, pages);
    assert.deepEqual(counts(port, llm), [0, 0]);
    assert.notEqual((await h.engine.holds.confirm(item.id, item.binding, owner().issue('confirm-answer'))).status, 'confirmed');
    assert.deepEqual(await holdRecords(h), []);
  });
  test('(K) OD-1 cancellation after a confirmation: the confirmed command is never carried out', { skip: !HAS_D4 && 'D4 not implemented' }, async () => {
    const { h, port, llm } = await rig();
    const { item, pages } = await held(h);
    assert.equal((await h.engine.holds.confirm(item.id, item.binding, owner().issue('confirm-answer'))).status, 'confirmed');
    assert.equal(await h.engine.holds.cancel(item.id), true);
    assert.equal(await h.engine.holds.cancel(item.id), false);
    await carryOut(h, pages);
    h.restart();
    await carryOut(h, pages);
    assert.deepEqual(counts(port, llm), [0, 0]);
    assert.equal((await h.engine.holds.confirm(item.id, item.binding, owner().issue('confirm-answer'))).status, 'refused-cancelled');
    assert.deepEqual(await holdRecords(h), []);
  });
});

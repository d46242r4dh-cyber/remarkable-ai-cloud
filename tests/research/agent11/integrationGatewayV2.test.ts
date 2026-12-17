// Agent 11 F11.2 PART H — external application integration envelopes v2 (synthetic; no transport, all disabled).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { IntegrationGatewayV2, INTEGRATIONS_ENABLED, GATEWAY2_LIMITS, negotiateVersion, validateEnvelopeV2, type BridgeState2, type Transport } from '../../../prototypes/agent11/integrationGatewayV2.ts';

const ON = { experimentalEnabled: true, ownerApprovedScope: true } as const;
const S = (over: Partial<BridgeState2> = {}): BridgeState2 => ({ now: 1_000_000, locked: false, examMode: false, ...over });
const DAY = 24 * 3600_000;
const ready = (): IntegrationGatewayV2 => {
  const gw = new IntegrationGatewayV2(ON);
  assert.ok(gw.grant('second-brain', ['notes.summary.export'], ['0.1-experimental', '0.2-experimental'], S(), 7 * DAY).ok);
  assert.ok(gw.grant('command-centre', ['study.task.propose', 'study.goal.reference'], ['0.1-experimental'], S(), 7 * DAY).ok);
  assert.ok(gw.grant('jarvis', ['assist.request'], ['0.2-experimental'], S(), 7 * DAY).ok);
  return gw;
};
const summaryDraft = (gw: IntegrationGatewayV2) => {
  const d = gw.draft('second-brain', 'notes.summary.export', [
    { kind: 'text', text: 'Synthetic summary: Newton second law', source: 'pg_syn_p1' },
    { kind: 'text', text: 'Synthetic summary: friction', source: 'pg_syn_p2' },
    { kind: 'text', text: 'Synthetic summary: private reflection', source: 'pg_syn_p3' },
  ], S());
  assert.ok(d.ok);
  return d.value;
};
const inbound = (over: Record<string, unknown> = {}) => ({
  contract: 'rmab.integration', version: '0.2-experimental', app: 'jarvis', capability: 'assist.request', direction: 'inbound',
  idempotencyKey: 'in-syn-1', issuedAt: 999_000, expiresAt: 2_000_000, payload: { topicId: 'topic_syn_1', mode: 'hint' }, ...over,
});

describe('External integrations v2 (PART H)', () => {
  test('disabled by default: every operation refuses without explicit experimental enablement and owner scope', () => {
    assert.equal(INTEGRATIONS_ENABLED, false);
    for (const gw of [new IntegrationGatewayV2(), new IntegrationGatewayV2({ experimentalEnabled: true, ownerApprovedScope: false })]) {
      assert.deepEqual(gw.grant('jarvis', ['assist.request'], ['0.2-experimental'], S(), DAY), { ok: false, code: 'DISABLED' });
      assert.deepEqual(gw.receive(inbound(), S()), { ok: false, code: 'DISABLED' });
      assert.deepEqual(gw.flush(() => 'delivered', S()), { delivered: 0, held: 0, dropped: 0 });
    }
  });

  test('per-item approval: only approved items leave, in minimal form, with a deterministic idempotency key', () => {
    const gw = ready();
    const d = summaryDraft(gw);
    assert.deepEqual(gw.release(d.draftId, S()), { ok: false, code: 'NOTHING_APPROVED' });
    assert.deepEqual(gw.approveItem(d.draftId, d.itemIds[0]!, false), { ok: false, code: 'NOT_CONFIRMED' });
    assert.ok(gw.approveItem(d.draftId, d.itemIds[0]!, true).ok);
    assert.ok(gw.approveItem(d.draftId, d.itemIds[1]!, true).ok);
    const r = gw.release(d.draftId, S());
    assert.ok(r.ok);
    const items = (r.value.envelope.payload as { items: Record<string, unknown>[] }).items;
    assert.equal(items.length, 2, 'partial envelope');
    assert.ok(!JSON.stringify(r.value.envelope).includes('private reflection'), 'unapproved item never leaves');
    for (const it of items) assert.deepEqual(Object.keys(it).sort(), ['approvedByUser', 'source', 'text']);
    assert.equal(r.value.envelope.version, '0.2-experimental', 'negotiated version');
    assert.deepEqual(gw.release(d.draftId, S()), { ok: false, code: 'UNKNOWN_DRAFT' }, 'a draft is released once');
    assert.ok(!gw.audit.some((a) => JSON.stringify(a).includes('Synthetic summary')), 'content-free audit');
  });

  test('capability restrictions and minimal data are enforced', () => {
    const gw = ready();
    assert.deepEqual(gw.grant('command-centre', ['notes.summary.export'], ['0.1-experimental'], S(), DAY), { ok: false, code: 'CAPABILITY_NOT_DECLARED' });
    assert.deepEqual(gw.draft('jarvis', 'notes.summary.export', [{ kind: 'text', text: 'x', source: 'pg_syn_1' }], S()), { ok: false, code: 'NO_GRANT' });
    assert.deepEqual(gw.draft('command-centre', 'study.task.propose', [{ kind: 'text', text: 'raw page text', source: 'pg_syn_1' }], S()), { ok: false, code: 'ITEM_KIND_NOT_ALLOWED' });
    const t = gw.draft('command-centre', 'study.task.propose', [{ kind: 'task', title: 'Revise kinematics', due: '2026-12-20', topicId: 'topic_syn_k' }], S());
    assert.ok(t.ok);
    gw.approveItem(t.value.draftId, t.value.itemIds[0]!, true);
    const r = gw.release(t.value.draftId, S());
    assert.ok(r.ok);
    assert.equal(r.value.envelope.version, '0.1-experimental');
    assert.throws(() => validateEnvelopeV2({ ...inbound(), payload: { topicId: 'topic_syn_1', mode: 'hint', rawText: 'x' } }));
    assert.throws(() => validateEnvelopeV2({ ...inbound(), version: '9.9' }));
  });

  test('version negotiation picks the highest common version or refuses', () => {
    assert.equal(negotiateVersion(['0.1-experimental', '0.2-experimental']), '0.2-experimental');
    assert.equal(negotiateVersion(['0.1-experimental']), '0.1-experimental');
    assert.equal(negotiateVersion(['1.0']), null);
    const gw = new IntegrationGatewayV2(ON);
    assert.deepEqual(gw.grant('jarvis', ['assist.request'], ['1.0'], S(), DAY), { ok: false, code: 'VERSION_INCOMPATIBLE' });
    const g = ready();
    assert.deepEqual(g.receive(inbound({ version: '0.1-experimental' }), S()), { ok: false, code: 'VERSION_MISMATCH' });
  });

  test('inbound: validation, duplicates, lock and an assist request that never activates the AI', () => {
    const gw = ready();
    assert.deepEqual(gw.receive(inbound(), S()), { ok: true, value: { action: 'queued-for-owner' } });
    assert.deepEqual(gw.receive(inbound(), S()), { ok: false, code: 'DUPLICATE' });
    assert.deepEqual(gw.receive(inbound({ idempotencyKey: 'in-syn-2' }), S({ locked: true })), { ok: false, code: 'LOCKED' });
    assert.deepEqual(gw.receive(inbound({ idempotencyKey: 'in-syn-3' }), S({ examMode: true })), { ok: false, code: 'EXAM_MODE' });
    assert.deepEqual(gw.receive(inbound({ idempotencyKey: 'in-syn-4', expiresAt: 1_000_000 }), S()), { ok: false, code: 'EXPIRED' });
    assert.equal((gw.receive({ ...inbound({ idempotencyKey: 'in-syn-5' }), extra: 1 }, S()) as { code: string }).code, 'INVALID_ENVELOPE');
    assert.equal((gw.receive(inbound({ idempotencyKey: 'in-syn-6', payload: { topicId: 'topic_syn_1', mode: 'answer-now' } }), S()) as { code: string }).code, 'INVALID_PAYLOAD');
  });

  test('offline behaviour: retries with backoff, lock holds, expiry and give-up; revocation purges', () => {
    const gw = ready();
    const d = summaryDraft(gw);
    gw.approveItem(d.draftId, d.itemIds[0]!, true);
    assert.deepEqual(gw.release(d.draftId, S({ locked: true })), { ok: false, code: 'LOCKED' });
    assert.ok(gw.release(d.draftId, S()).ok);
    const offline: Transport = () => 'offline';
    assert.deepEqual(gw.flush(offline, S()), { delivered: 0, held: 1, dropped: 0 });
    assert.deepEqual(gw.flush(offline, S({ now: 1_000_000 + 1_000 })), { delivered: 0, held: 1, dropped: 0 }, 'backoff: not retried yet');
    assert.deepEqual(gw.flush(() => 'delivered', S({ now: 1_000_000 + 60_000, locked: true })), { delivered: 0, held: 1, dropped: 0 }, 'lock holds outbound traffic');
    assert.deepEqual(gw.flush(() => 'delivered', S({ now: 1_000_000 + 60_000 })), { delivered: 1, held: 0, dropped: 0 });
    // Give-up after max attempts, expiry, and purge on revocation.
    const gw2 = ready();
    const d2 = summaryDraft(gw2); gw2.approveItem(d2.draftId, d2.itemIds[0]!, true); gw2.release(d2.draftId, S());
    let now = 1_000_000, last = { delivered: 0, held: 1, dropped: 0 };
    for (let i = 0; i < GATEWAY2_LIMITS.maxAttempts; i++) { last = gw2.flush(offline, S({ now })); now += GATEWAY2_LIMITS.baseBackoffMs * 2 ** i + 1; }
    assert.equal(last.dropped, 1);
    const gw3 = ready();
    const d3 = summaryDraft(gw3); gw3.approveItem(d3.draftId, d3.itemIds[0]!, true); gw3.release(d3.draftId, S());
    assert.equal(gw3.flush(offline, S({ now: 1_000_000 + GATEWAY2_LIMITS.envelopeTtlMs })).dropped, 1, 'expired envelopes are dropped');
    const gw4 = ready();
    const d4 = summaryDraft(gw4); gw4.approveItem(d4.draftId, d4.itemIds[0]!, true); gw4.release(d4.draftId, S());
    assert.equal(gw4.revoke('second-brain', 1_000_100), 1);
    assert.equal(gw4.outboxSize(), 0);
    assert.deepEqual(gw4.draft('second-brain', 'notes.summary.export', [{ kind: 'text', text: 'x', source: 'pg_syn_1' }], S()), { ok: false, code: 'NO_GRANT' });
  });

  test('failure recovery: crash after delivery re-sends the same key; snapshots restore or fail closed', () => {
    const gw = ready();
    const d = summaryDraft(gw); gw.approveItem(d.draftId, d.itemIds[0]!, true);
    const key = (gw.release(d.draftId, S()) as { value: { key: string } }).value.key;
    const snap = gw.snapshot();
    assert.ok(!snap.includes('private reflection'), 'unapproved drafts are not persisted');
    // Receiver dedupes by idempotency key: at-least-once delivery is safe.
    const receiverSeen = new Set<string>();
    const crashing: Transport = (e) => { receiverSeen.add(e.idempotencyKey as string); throw new Error('crash after delivery'); };
    gw.flush(crashing, S());
    const { gateway: restored, restored: okRestore } = IntegrationGatewayV2.restore(snap, ON);
    assert.equal(okRestore, true);
    const keys: string[] = [];
    assert.deepEqual(restored.flush((e) => { keys.push(e.idempotencyKey as string); return 'delivered'; }, S()), { delivered: 1, held: 0, dropped: 0 });
    assert.deepEqual(keys, [key]);
    assert.ok(receiverSeen.has(key), 'the receiver recognizes the repeat');
    for (const bad of ['', '{', JSON.stringify({ body: '{}', digest: 'wrong' }), snap.replace('second-brain', 'second-brainX')]) {
      const r = IntegrationGatewayV2.restore(bad, ON);
      assert.equal(r.restored, false);
      assert.equal(r.gateway.outboxSize(), 0);
      assert.deepEqual(r.gateway.draft('second-brain', 'notes.summary.export', [{ kind: 'text', text: 'x', source: 'pg_syn_1' }], S()), { ok: false, code: 'NO_GRANT' }, 'fails closed: no grants');
    }
  });
});

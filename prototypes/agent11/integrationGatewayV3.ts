// EXPERIMENTAL — Agent 11 isolated research prototype for F09–F11 v3 (F11.3 PART J): external-integration delivery
// semantics. NOT production code. NO transport, NO network, NO real application, NO access to other repositories:
// the AI Command Centre, JARVIS and AI Second Brain exist here only as app ids; transports and status probes are
// injected functions supplied by tests. DISABLED by default (`INTEGRATIONS_ENABLED = false` in v2, preserved).
//
// v3 adds what v2 left open:
//   * AMBIGUOUS DELIVERY: a send whose outcome is unknown (timeout, connection lost after write, crash mid-send)
//     is never blindly re-sent. It is re-sent only if the receiver declared idempotent receipt at grant time
//     (same idempotency key), or after a content-free status probe says "not received"; otherwise it is held for
//     an explicit owner decision (resend / discard). Agent 5 owns the final delivery semantics.
//   * INTERRUPTED REVOCATION: revocation is write-ahead — the intent is persisted before anything else; if it cannot
//     be persisted the gateway enters LOCKDOWN (no outbound, no inbound) until it can. On restore, intents are
//     re-applied first. After revocation nothing more is sent to that app — not even a status probe; uncertain
//     entries become `uncertain-after-revocation` for the owner.
//   * CANCELLATION of queued items (removed) and in-flight/uncertain items (cannot be unsent: marked and surfaced).
//   * CRASH RECOVERY: entries in flight at a crash restore as `unknown` (ambiguous), never as "not sent".
// Preserved from v2: explicit capability grants, per-item approval, minimal payloads, version negotiation,
// idempotency keys, expiry, offline backoff, lock/exam hold, content-free audit, fail-closed restore.

import { fnv1a, isOpaqueId, isRecord } from './common.ts';
import { type AppId, type Capability, APP_CAPABILITIES } from './integrationEnvelope.ts';
import { INTEGRATIONS_ENABLED, negotiateVersion, validateEnvelopeV2, type BridgeState2 } from './integrationGatewayV2.ts';

export const GATEWAY3_LIMITS = Object.freeze({ maxOutbox: 100, maxAttempts: 5, baseBackoffMs: 30_000, envelopeTtlMs: 24 * 3600_000, maxProbes: 3, maxGrantTtlMs: 30 * 24 * 3600_000, maxDraftItems: 50 });

export type EntryState = 'queued' | 'in-flight' | 'unknown' | 'delivered' | 'owner-decision' | 'uncertain-after-revocation' | 'cancelled' | 'expired' | 'dropped';
export interface Entry3 { readonly key: string; readonly app: AppId; readonly capability: Capability; readonly envelope: Readonly<Record<string, unknown>>; state: EntryState; attempts: number; probes: number; nextAttemptAt: number; readonly expiresAt: number; cancelRequested: boolean }
export interface Grant3 { readonly app: AppId; readonly capabilities: readonly Capability[]; readonly version: string; readonly receiverDedupes: boolean; readonly grantedAt: number; readonly expiresAt: number; revoked: boolean }
export type Send = (envelope: Readonly<Record<string, unknown>>) => 'delivered' | 'offline' | 'rejected' | 'unknown';
/** Content-free status query by idempotency key (no payload is re-sent). */
export type Probe = (app: AppId, key: string) => 'received' | 'not-received' | 'unknown';
export type Persist = (snapshot: string) => boolean;
export type Out<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly code: string };
export interface AuditEntry3 { readonly at: number; readonly app: string; readonly key: string; readonly outcome: string }

type Item = { readonly itemId: string; readonly kind: 'text'; readonly text: string; readonly source: string } | { readonly itemId: string; readonly kind: 'task'; readonly title: string };
const ok = <T>(value: T): Out<T> => ({ ok: true, value });
const no = <T>(code: string): Out<T> => ({ ok: false, code });

export class IntegrationGatewayV3 {
  private readonly enabled: boolean;
  private grants = new Map<AppId, Grant3>();
  private readonly drafts = new Map<string, { app: AppId; capability: Capability; items: Item[]; approved: Set<string>; released: boolean }>();
  private entries: Entry3[] = [];
  private readonly sent = new Set<string>();
  private revocationIntents: { app: AppId; at: number }[] = [];
  private lockdown = false;
  private seq = 0;
  readonly audit: AuditEntry3[] = [];

  constructor(opts: { readonly experimentalEnabled: boolean; readonly ownerApprovedScope: boolean } = { experimentalEnabled: INTEGRATIONS_ENABLED, ownerApprovedScope: false }) {
    this.enabled = opts.experimentalEnabled === true && opts.ownerApprovedScope === true;
  }
  private log(at: number, app: string, key: string, outcome: string): void { this.audit.push({ at, app, key, outcome }); }
  private live(app: AppId, cap: Capability, now: number): Grant3 | null { const g = this.grants.get(app); return g && !g.revoked && now < g.expiresAt && g.capabilities.includes(cap) ? g : null; }
  isLockedDown(): boolean { return this.lockdown; }
  entry(key: string): Entry3 | null { return this.entries.find((e) => e.key === key) ?? null; }

  /** `receiverDedupes` is the app's declaration at handshake that it drops repeated idempotency keys (unverified claim). */
  grant(app: AppId, caps: readonly Capability[], versions: readonly string[], receiverDedupes: boolean, s: BridgeState2, ttlMs: number): Out<Grant3> {
    if (!this.enabled) return no('DISABLED');
    if (this.lockdown) return no('LOCKDOWN');
    if (!Object.hasOwn(APP_CAPABILITIES, app) || caps.length === 0 || !caps.every((c) => APP_CAPABILITIES[app].includes(c))) return no('CAPABILITY_NOT_DECLARED');
    if (!(Number.isInteger(ttlMs) && ttlMs > 0 && ttlMs <= GATEWAY3_LIMITS.maxGrantTtlMs)) return no('INVALID_GRANT');
    const version = negotiateVersion(versions);
    if (version === null) return no('VERSION_INCOMPATIBLE');
    const g: Grant3 = { app, capabilities: [...caps], version, receiverDedupes: receiverDedupes === true, grantedAt: s.now, expiresAt: s.now + ttlMs, revoked: false };
    this.grants.set(app, g);
    this.log(s.now, app, '-', `granted:${version}`);
    return ok(g);
  }

  draft(app: AppId, capability: Capability, items: readonly (Omit<Item, 'itemId'>)[], s: BridgeState2): Out<{ draftId: string; itemIds: string[] }> {
    if (!this.enabled) return no('DISABLED');
    if (this.lockdown) return no('LOCKDOWN');
    if (this.live(app, capability, s.now) === null) return no('NO_GRANT');
    if (items.length === 0 || items.length > GATEWAY3_LIMITS.maxDraftItems) return no('INVALID_ITEMS');
    const textCap = capability === 'notes.summary.export' || capability === 'notes.formula.export';
    for (const it of items) {
      if (!isRecord(it) || textCap !== (it.kind === 'text')) return no('ITEM_KIND_NOT_ALLOWED');
      if (it.kind === 'text' && (typeof it.text !== 'string' || it.text.length > 2_000 || !isOpaqueId(it.source))) return no('INVALID_ITEMS');
      if (it.kind === 'task' && (typeof it.title !== 'string' || it.title.length > 120)) return no('INVALID_ITEMS');
    }
    const draftId = `draft3-${fnv1a(`${++this.seq}|${app}|${capability}|${s.now}`)}`;
    const withIds = items.map((it) => ({ ...it, itemId: `item-${fnv1a(JSON.stringify(it))}` }) as Item);
    if (new Set(withIds.map((i) => i.itemId)).size !== withIds.length) return no('DUPLICATE_ITEMS');
    this.drafts.set(draftId, { app, capability, items: withIds, approved: new Set(), released: false });
    return ok({ draftId, itemIds: withIds.map((i) => i.itemId) });
  }
  approveItem(draftId: string, itemId: string, ownerConfirmed: boolean): Out<number> {
    const d = this.drafts.get(draftId);
    if (!this.enabled || d === undefined || d.released) return no('UNKNOWN_DRAFT');
    if (ownerConfirmed !== true) return no('NOT_CONFIRMED');
    if (!d.items.some((i) => i.itemId === itemId)) return no('UNKNOWN_ITEM');
    d.approved.add(itemId);
    return ok(d.approved.size);
  }
  release(draftId: string, s: BridgeState2): Out<Entry3> {
    if (!this.enabled) return no('DISABLED');
    if (this.lockdown) return no('LOCKDOWN');
    if (s.locked || s.examMode) return no(s.locked ? 'LOCKED' : 'EXAM_MODE');
    const d = this.drafts.get(draftId);
    if (d === undefined || d.released) return no('UNKNOWN_DRAFT');
    const g = this.live(d.app, d.capability, s.now);
    if (g === null) return no('NO_GRANT');
    const approved = d.items.filter((i) => d.approved.has(i.itemId));
    if (approved.length === 0) return no('NOTHING_APPROVED');
    if (this.entries.filter((e) => e.state === 'queued' || e.state === 'unknown' || e.state === 'in-flight').length >= GATEWAY3_LIMITS.maxOutbox) return no('OUTBOX_FULL');
    const key = `idem-${fnv1a(`${draftId}|${approved.map((i) => i.itemId).sort().join(',')}`)}`;
    const minimal = approved.map((i) => (i.kind === 'text' ? { text: i.text, source: i.source, approvedByUser: true } : { title: i.title }));
    const envelope = { contract: 'rmab.integration', version: g.version, app: d.app, capability: d.capability, direction: 'outbound', idempotencyKey: key, issuedAt: s.now, expiresAt: s.now + GATEWAY3_LIMITS.envelopeTtlMs,
      payload: d.capability === 'study.task.propose' ? { tasks: minimal } : { items: minimal } };
    validateEnvelopeV2(envelope);
    d.released = true;
    if (this.sent.has(key) || this.entries.some((e) => e.key === key)) return no('DUPLICATE');
    const e: Entry3 = { key, app: d.app, capability: d.capability, envelope, state: 'queued', attempts: 0, probes: 0, nextAttemptAt: s.now, expiresAt: s.now + GATEWAY3_LIMITS.envelopeTtlMs, cancelRequested: false };
    this.entries.push(e);
    this.log(s.now, d.app, key, `released:${approved.length}/${d.items.length}`);
    return ok(e);
  }

  /** Owner cancellation: a queued entry is removed; an entry that may already have left cannot be unsent (surfaced). */
  cancel(key: string, now: number): Out<EntryState> {
    const e = this.entry(key);
    if (e === null) return no('UNKNOWN');
    if (e.state === 'queued') { e.state = 'cancelled'; this.log(now, e.app, key, 'cancelled'); return ok(e.state); }
    if (e.state === 'unknown' || e.state === 'in-flight' || e.state === 'owner-decision') { e.cancelRequested = true; e.state = 'owner-decision'; this.log(now, e.app, key, 'cancel-requested:may-have-arrived'); return ok(e.state); }
    return no(`STATE_${e.state.toUpperCase()}`);
  }

  /** Delivery pass. `persist` is called after each state change that matters for recovery (in-flight marking). */
  flush(send: Send, probe: Probe | null, s: BridgeState2, persist: Persist = () => true): { delivered: number; held: number; uncertain: number } {
    let delivered = 0, held = 0, uncertain = 0;
    if (!this.enabled || this.lockdown) return { delivered, held: this.entries.filter((e) => e.state === 'queued' || e.state === 'unknown').length, uncertain };
    if (s.locked || s.examMode) { this.log(s.now, '*', '-', s.locked ? 'held:locked' : 'held:exam'); return { delivered, held: this.entries.filter((e) => e.state === 'queued' || e.state === 'unknown').length, uncertain }; }
    for (const e of this.entries) {
      if (e.state !== 'queued' && e.state !== 'unknown') continue;
      if (s.now >= e.expiresAt) { e.state = e.state === 'unknown' ? 'owner-decision' : 'expired'; this.log(s.now, e.app, e.key, e.state === 'expired' ? 'expired' : 'expired-while-uncertain'); continue; }
      const g = this.live(e.app, e.capability, s.now);
      if (g === null) { e.state = e.state === 'unknown' ? 'uncertain-after-revocation' : 'dropped'; this.log(s.now, e.app, e.key, `no-grant:${e.state}`); continue; }
      if (s.now < e.nextAttemptAt) { held++; continue; }
      if (e.state === 'unknown') {
        // ambiguous: re-send only when safe; otherwise ask (content-free) or hold for the owner
        if (!g.receiverDedupes) {
          const r = probe === null ? 'unknown' : probe(e.app, e.key);
          e.probes++;
          if (r === 'received') { e.state = 'delivered'; this.sent.add(e.key); delivered++; this.log(s.now, e.app, e.key, 'confirmed-by-probe'); continue; }
          if (r === 'unknown') { if (e.probes >= GATEWAY3_LIMITS.maxProbes) { e.state = 'owner-decision'; this.log(s.now, e.app, e.key, 'owner-decision:uncertain'); } else { held++; uncertain++; } continue; }
          // 'not-received' → safe to send again
        }
      }
      e.state = 'in-flight'; e.attempts++;
      if (!persist(this.snapshot())) { e.state = e.attempts === 1 ? 'queued' : 'unknown'; e.attempts--; held++; this.log(s.now, e.app, e.key, 'persist-failed:not-sent'); continue; }
      let r: ReturnType<Send>;
      try { r = send(e.envelope); } catch { r = 'unknown'; }
      if (r === 'delivered') { e.state = 'delivered'; this.sent.add(e.key); delivered++; this.log(s.now, e.app, e.key, 'delivered'); continue; }
      if (r === 'rejected') { e.state = 'dropped'; this.log(s.now, e.app, e.key, 'rejected'); continue; }
      if (e.attempts >= GATEWAY3_LIMITS.maxAttempts) { e.state = r === 'unknown' ? 'owner-decision' : 'dropped'; this.log(s.now, e.app, e.key, 'gave-up'); continue; }
      e.state = r === 'unknown' ? 'unknown' : 'queued';
      e.nextAttemptAt = s.now + GATEWAY3_LIMITS.baseBackoffMs * 2 ** (e.attempts - 1);
      if (r === 'unknown') uncertain++; else held++;
      this.log(s.now, e.app, e.key, r === 'unknown' ? 'outcome-unknown' : 'offline-retry');
    }
    return { delivered, held, uncertain };
  }

  /** Owner decision for an uncertain entry. `resend` uses the same idempotency key; `discard` gives up. */
  ownerResolve(key: string, decision: 'resend' | 'discard', now: number): Out<EntryState> {
    const e = this.entry(key);
    if (e === null || e.state !== 'owner-decision') return no('NOT_AWAITING_OWNER');
    if (decision === 'discard' || e.cancelRequested) { e.state = 'cancelled'; this.log(now, e.app, key, 'owner-discarded'); return ok(e.state); }
    if (now >= e.expiresAt || this.live(e.app, e.capability, now) === null) return no('NOT_RESENDABLE');
    e.state = 'queued'; e.nextAttemptAt = now; this.log(now, e.app, key, 'owner-resend');
    return ok(e.state);
  }

  /**
   * Write-ahead revocation: persist the intent FIRST. If that fails → LOCKDOWN (no outbound, no inbound) until
   * `retryPersist` succeeds; the in-memory revocation still applies at once. After revocation nothing — not even a
   * status probe — goes to that app; uncertain entries are surfaced to the owner.
   */
  revoke(app: AppId, now: number, persist: Persist): 'revoked' | 'revoked-lockdown' {
    this.revocationIntents.push({ app, at: now });
    const durable = (() => { try { return persist(this.snapshot()) === true; } catch { return false; } })();
    this.applyRevocation(app, now);
    this.lockdown = !durable;
    if (durable) { try { persist(this.snapshot()); } catch { /* intent already durable; re-applied on restore */ } }
    this.log(now, app, '-', durable ? 'revoked' : 'revoked:lockdown');
    return durable ? 'revoked' : 'revoked-lockdown';
  }
  retryPersist(persist: Persist): boolean { let okk = false; try { okk = persist(this.snapshot()) === true; } catch { okk = false; } this.lockdown = !okk; return okk; }
  /** Applies a revocation made at `at` (grants issued later — an explicit re-grant — are not affected). */
  private applyRevocation(app: AppId, now: number, at = now): void {
    const g = this.grants.get(app); if (g !== undefined && g.grantedAt <= at) g.revoked = true;
    for (const d of this.drafts.values()) if (d.app === app) d.released = true;
    for (const e of this.entries) if (e.app === app && (e.envelope.issuedAt as number) <= at) {
      if (e.state === 'queued') { e.state = 'dropped'; this.log(now, app, e.key, 'dropped:revoked'); }
      else if (e.state === 'unknown' || e.state === 'in-flight') { e.state = 'uncertain-after-revocation'; this.log(now, app, e.key, 'uncertain-after-revocation'); }
    }
  }

  snapshot(): string {
    const body = JSON.stringify({ v: 3, grants: [...this.grants.values()], entries: this.entries, sent: [...this.sent].sort(), intents: this.revocationIntents });
    return `${fnv1a(body)} ${body}`;
  }
  /** Restore: revocation intents re-applied FIRST; in-flight → unknown (ambiguous); corruption fails closed (nothing). */
  static restore(snapshot: string, opts: { readonly experimentalEnabled: boolean; readonly ownerApprovedScope: boolean }, now: number): { readonly gateway: IntegrationGatewayV3; readonly intact: boolean } {
    const gw = new IntegrationGatewayV3(opts);
    try {
      const i = snapshot.indexOf(' ');
      if (i <= 0 || fnv1a(snapshot.slice(i + 1)) !== snapshot.slice(0, i)) throw new Error('digest');
      const b = JSON.parse(snapshot.slice(i + 1)) as { v: number; grants: Grant3[]; entries: Entry3[]; sent: string[]; intents: { app: AppId; at: number }[] };
      if (b.v !== 3 || !Array.isArray(b.grants) || !Array.isArray(b.entries) || !Array.isArray(b.intents)) throw new Error('shape');
      for (const g of b.grants) { if (!Object.hasOwn(APP_CAPABILITIES, g.app)) throw new Error('grant'); gw.grants.set(g.app, { ...g }); }
      for (const e of b.entries) { validateEnvelopeV2(e.envelope); gw.entries.push({ ...e, state: e.state === 'in-flight' ? 'unknown' : e.state }); }
      for (const k of b.sent) gw.sent.add(k);
      gw.revocationIntents = [...b.intents];
      for (const it of b.intents) gw.applyRevocation(it.app, now, it.at);
      return { gateway: gw, intact: true };
    } catch {
      gw.lockdown = true;   // unknown grants, revocations and deliveries: nothing moves until the owner re-establishes
      return { gateway: gw, intact: false };
    }
  }
}

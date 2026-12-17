// EXPERIMENTAL — Agent 11 isolated research prototype for F09–F11 v2 (external application integration, F11.2 PART H).
// NOT production code. NO transport, NO network, NO real application, NO access to other repositories.
// The AI Command Centre, JARVIS and AI Second Brain are represented only by app ids and synthetic envelopes.
// Extends F11.1 `integrationEnvelope.ts` (preserved; its payload rules are reused) with:
//   * DISABLED by default — every operation refuses unless constructed with explicit experimental enablement;
//   * per-item owner approval: drafts list candidate items; only individually approved items are released;
//   * minimal data: payload allowlists from v1 + per-item field stripping;
//   * revocable, capability-restricted grants; revocation purges unsent outbox entries for that app;
//   * version negotiation (highest common experimental version, else refuse);
//   * offline outbox with bounded retries, exponential backoff, expiry; lock/exam holds all outbound traffic;
//   * duplicate prevention: deterministic idempotency keys (outbound) and a bounded seen-set (inbound);
//   * failure recovery: JSON snapshot/restore that fails CLOSED on corruption;
//   * content-free audit (ids, counts and outcome codes only).

import { fail, fnv1a, isOpaqueId, isRecord } from './common.ts';
import { type AppId, type Capability, APP_CAPABILITIES, ENVELOPE_VERSION, validateEnvelope } from './integrationEnvelope.ts';

export const INTEGRATIONS_ENABLED = false;   // project state: all integrations disabled
export const SUPPORTED_VERSIONS = Object.freeze(['0.1-experimental', '0.2-experimental'] as const);
export const GATEWAY2_LIMITS = Object.freeze({ maxDraftItems: 50, maxOutbox: 100, maxAttempts: 5, baseBackoffMs: 30_000, envelopeTtlMs: 24 * 3600_000, maxSeen: 10_000, maxGrantTtlMs: 30 * 24 * 3600_000 });

export interface GatewayOptions { readonly experimentalEnabled: boolean; readonly ownerApprovedScope: boolean }
export interface BridgeState2 { readonly now: number; readonly locked: boolean; readonly examMode: boolean }
export interface AppGrant { readonly app: AppId; readonly capabilities: readonly Capability[]; readonly version: string; readonly grantedAt: number; readonly expiresAt: number; revoked: boolean }

export type DraftItem =
  | { readonly kind: 'text'; readonly text: string; readonly source: string }                                   // summaries / formulas
  | { readonly kind: 'task'; readonly title: string; readonly due?: string; readonly topicId?: string }        // study tasks
  | { readonly kind: 'plan'; readonly topicId: string; readonly date: string };                                 // plan entries
interface Draft { readonly id: string; readonly app: AppId; readonly capability: Capability; readonly items: readonly (DraftItem & { readonly itemId: string })[]; approved: Set<string>; released: boolean }

export interface OutboxEntry { readonly key: string; readonly app: AppId; readonly capability: Capability; readonly envelope: Record<string, unknown>; attempts: number; nextAttemptAt: number; readonly expiresAt: number }
export interface Audit2 { readonly at: number; readonly app: AppId | 'unknown'; readonly capability: string; readonly key: string; readonly outcome: string; readonly items: number }
export type Transport = (envelope: Readonly<Record<string, unknown>>) => 'delivered' | 'offline' | 'rejected';
export type Outcome<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly code: string };

const ok = <T>(value: T): Outcome<T> => ({ ok: true, value });
const no = <T>(code: string): Outcome<T> => ({ ok: false, code });

/** Highest version both sides support; null means incompatible (no fallback to an unknown format). */
export function negotiateVersion(offered: readonly string[]): string | null {
  for (const v of [...SUPPORTED_VERSIONS].reverse()) if (offered.includes(v)) return v;
  return null;
}

/** Strict validation for any supported version; payload rules are v1's (data minimization, approval flags). */
export function validateEnvelopeV2(v: unknown): Readonly<Record<string, unknown>> {
  if (!isRecord(v)) fail('INVALID_ENVELOPE', 'envelope must be an object');
  if (typeof v.version !== 'string' || !(SUPPORTED_VERSIONS as readonly string[]).includes(v.version)) fail('UNSUPPORTED_VERSION', 'unsupported envelope version');
  validateEnvelope({ ...v, version: ENVELOPE_VERSION });
  return v;
}

export class IntegrationGatewayV2 {
  private readonly enabled: boolean;
  private readonly grants = new Map<AppId, AppGrant>();
  private readonly drafts = new Map<string, Draft>();
  private outbox: OutboxEntry[] = [];
  private readonly seenInbound: string[] = [];
  private readonly sentKeys = new Set<string>();
  readonly audit: Audit2[] = [];
  private seq = 0;

  constructor(opts: GatewayOptions = { experimentalEnabled: INTEGRATIONS_ENABLED, ownerApprovedScope: false }) {
    this.enabled = opts.experimentalEnabled === true && opts.ownerApprovedScope === true;
  }
  private log(at: number, app: AppId | 'unknown', capability: string, key: string, outcome: string, items = 0): void { this.audit.push({ at, app, capability, key, outcome, items }); }
  private grantFor(app: AppId, cap: Capability, now: number): AppGrant | null {
    const g = this.grants.get(app);
    return g !== undefined && !g.revoked && now < g.expiresAt && g.capabilities.includes(cap) ? g : null;
  }

  grant(app: AppId, capabilities: readonly Capability[], appVersions: readonly string[], s: BridgeState2, ttlMs: number): Outcome<AppGrant> {
    if (!this.enabled) return no('DISABLED');
    if (!Object.hasOwn(APP_CAPABILITIES, app)) return no('UNKNOWN_APP');
    if (capabilities.length === 0 || !capabilities.every((c) => APP_CAPABILITIES[app].includes(c))) return no('CAPABILITY_NOT_DECLARED');
    if (!(Number.isInteger(ttlMs) && ttlMs > 0 && ttlMs <= GATEWAY2_LIMITS.maxGrantTtlMs)) return no('INVALID_GRANT');
    const version = negotiateVersion(appVersions);
    if (version === null) return no('VERSION_INCOMPATIBLE');
    const g: AppGrant = { app, capabilities: [...capabilities], version, grantedAt: s.now, expiresAt: s.now + ttlMs, revoked: false };
    this.grants.set(app, g);
    this.log(s.now, app, '*', '-', `granted:${version}`);
    return ok(g);
  }

  /** Revocation is immediate and also drops anything not yet delivered to that app. */
  revoke(app: AppId, now: number): number {
    const g = this.grants.get(app);
    if (g !== undefined) g.revoked = true;
    const before = this.outbox.length;
    this.outbox = this.outbox.filter((e) => e.app !== app);
    for (const d of this.drafts.values()) if (d.app === app) d.released = true;
    this.log(now, app, '*', '-', 'revoked', before - this.outbox.length);
    return before - this.outbox.length;
  }

  /** Step 1: a draft of candidate items. Nothing leaves the bridge. */
  draft(app: AppId, capability: Capability, items: readonly DraftItem[], s: BridgeState2): Outcome<{ readonly draftId: string; readonly itemIds: readonly string[] }> {
    if (!this.enabled) return no('DISABLED');
    if (this.grantFor(app, capability, s.now) === null) return no('NO_GRANT');
    if (items.length === 0 || items.length > GATEWAY2_LIMITS.maxDraftItems) return no('INVALID_ITEMS');
    const carriesText = capability === 'notes.summary.export' || capability === 'notes.formula.export';
    for (const it of items) {
      if (!isRecord(it)) return no('INVALID_ITEMS');
      if (carriesText !== (it.kind === 'text')) return no('ITEM_KIND_NOT_ALLOWED');
      if (it.kind === 'text' && (typeof it.text !== 'string' || it.text.length > 2_000 || !isOpaqueId(it.source))) return no('INVALID_ITEMS');
      if (it.kind === 'task' && (typeof it.title !== 'string' || it.title.length > 120)) return no('INVALID_ITEMS');
      if (it.kind === 'plan' && (!isOpaqueId(it.topicId) || !/^\d{4}-\d{2}-\d{2}$/.test(it.date))) return no('INVALID_ITEMS');
    }
    const draftId = `draft-${fnv1a(`${++this.seq}|${app}|${capability}|${s.now}`)}`;
    const withIds = items.map((it) => ({ ...it, itemId: `item-${fnv1a(JSON.stringify(it))}` }));
    if (new Set(withIds.map((i) => i.itemId)).size !== withIds.length) return no('DUPLICATE_ITEMS');
    this.drafts.set(draftId, { id: draftId, app, capability, items: withIds, approved: new Set(), released: false });
    this.log(s.now, app, capability, draftId, 'drafted', items.length);
    return ok({ draftId, itemIds: withIds.map((i) => i.itemId) });
  }

  /** Step 2: the owner approves (or not) each item individually. */
  approveItem(draftId: string, itemId: string, ownerConfirmed: boolean): Outcome<number> {
    if (!this.enabled) return no('DISABLED');
    const d = this.drafts.get(draftId);
    if (d === undefined || d.released) return no('UNKNOWN_DRAFT');
    if (ownerConfirmed !== true) return no('NOT_CONFIRMED');
    if (!d.items.some((i) => i.itemId === itemId)) return no('UNKNOWN_ITEM');
    d.approved.add(itemId);
    return ok(d.approved.size);
  }

  /** Step 3: build a (partial) envelope with ONLY approved items and queue it. Lock/exam refuse. */
  release(draftId: string, s: BridgeState2): Outcome<OutboxEntry> {
    if (!this.enabled) return no('DISABLED');
    if (s.locked || s.examMode) return no(s.locked ? 'LOCKED' : 'EXAM_MODE');
    const d = this.drafts.get(draftId);
    if (d === undefined || d.released) return no('UNKNOWN_DRAFT');
    const g = this.grantFor(d.app, d.capability, s.now);
    if (g === null) return no('NO_GRANT');
    const approved = d.items.filter((i) => d.approved.has(i.itemId));
    if (approved.length === 0) return no('NOTHING_APPROVED');
    if (this.outbox.length >= GATEWAY2_LIMITS.maxOutbox) return no('OUTBOX_FULL');
    const minimal = approved.map((i) => i.kind === 'text' ? { text: i.text, source: i.source, approvedByUser: true }
      : i.kind === 'task' ? { title: i.title, ...(i.due ? { due: i.due } : {}), ...(i.topicId ? { topicId: i.topicId } : {}) }
        : { topicId: i.topicId, date: i.date });
    const field = d.capability === 'study.task.propose' ? 'tasks' : 'items';
    const key = `idem-${fnv1a(`${d.id}|${approved.map((i) => i.itemId).sort().join(',')}`)}`;
    const envelope: Record<string, unknown> = {
      contract: 'rmab.integration', version: g.version, app: d.app, capability: d.capability, direction: 'outbound',
      idempotencyKey: key, issuedAt: s.now, expiresAt: s.now + GATEWAY2_LIMITS.envelopeTtlMs,
      payload: d.capability === 'study.plan.summary' ? { planId: d.id.replace('draft-', 'plan-'), items: minimal } : { [field]: minimal },
    };
    validateEnvelopeV2(envelope);
    d.released = true;
    const entry: OutboxEntry = { key, app: d.app, capability: d.capability, envelope, attempts: 0, nextAttemptAt: s.now, expiresAt: s.now + GATEWAY2_LIMITS.envelopeTtlMs };
    if (!this.sentKeys.has(key) && !this.outbox.some((e) => e.key === key)) this.outbox.push(entry);
    this.log(s.now, d.app, d.capability, key, `released:${approved.length}/${d.items.length}`, approved.length);
    return ok(entry);
  }

  /**
   * Delivery attempt through an injected transport (none exists in this repository). Offline -> backoff;
   * rejected -> dropped; expired -> dropped; lock/exam -> everything held. Delivery is at-least-once and
   * the idempotency key lets the receiver drop repeats after a crash between delivery and bookkeeping.
   */
  flush(transport: Transport, s: BridgeState2): { readonly delivered: number; readonly held: number; readonly dropped: number } {
    if (!this.enabled) return { delivered: 0, held: this.outbox.length, dropped: 0 };
    if (s.locked || s.examMode) { this.log(s.now, 'unknown', '*', '-', s.locked ? 'held:locked' : 'held:exam', this.outbox.length); return { delivered: 0, held: this.outbox.length, dropped: 0 }; }
    let delivered = 0, dropped = 0;
    const keep: OutboxEntry[] = [];
    for (const e of this.outbox) {
      if (s.now >= e.expiresAt) { dropped++; this.log(s.now, e.app, e.capability, e.key, 'expired'); continue; }
      if (this.grantFor(e.app, e.capability, s.now) === null) { dropped++; this.log(s.now, e.app, e.capability, e.key, 'dropped:no-grant'); continue; }
      if (s.now < e.nextAttemptAt) { keep.push(e); continue; }
      e.attempts++;
      let r: ReturnType<Transport>;
      try { r = transport(e.envelope); } catch { r = 'offline'; }
      if (r === 'delivered') { delivered++; this.sentKeys.add(e.key); this.log(s.now, e.app, e.capability, e.key, 'delivered'); continue; }
      if (r === 'rejected' || e.attempts >= GATEWAY2_LIMITS.maxAttempts) { dropped++; this.log(s.now, e.app, e.capability, e.key, r === 'rejected' ? 'rejected' : 'gave-up'); continue; }
      e.nextAttemptAt = s.now + GATEWAY2_LIMITS.baseBackoffMs * 2 ** (e.attempts - 1);
      keep.push(e); this.log(s.now, e.app, e.capability, e.key, 'offline-retry');
    }
    this.outbox = keep;
    return { delivered, held: keep.length, dropped };
  }

  /** Inbound: validated, deduplicated, capability-checked; an assist request never activates the AI. */
  receive(raw: unknown, s: BridgeState2): Outcome<{ readonly action: 'queued-for-owner' | 'recorded' }> {
    if (!this.enabled) return no('DISABLED');
    let env: Readonly<Record<string, unknown>>;
    try { env = validateEnvelopeV2(raw); } catch (e) { this.log(s.now, 'unknown', '?', '-', 'invalid'); return no(e instanceof Error && 'code' in e ? String((e as { code: string }).code) : 'INVALID_ENVELOPE'); }
    const app = env.app as AppId, cap = env.capability as Capability, key = env.idempotencyKey as string;
    const g = this.grantFor(app, cap, s.now);
    if (g === null) { this.log(s.now, app, cap, key, 'no-grant'); return no('NO_GRANT'); }
    if (env.version !== g.version) { this.log(s.now, app, cap, key, 'version-mismatch'); return no('VERSION_MISMATCH'); }
    if ((env.expiresAt as number) <= s.now) { this.log(s.now, app, cap, key, 'expired'); return no('EXPIRED'); }
    const dedupe = `${app}|${key}`;
    if (this.seenInbound.includes(dedupe)) { this.log(s.now, app, cap, key, 'duplicate'); return no('DUPLICATE'); }
    if (s.locked || s.examMode) { this.log(s.now, app, cap, key, 'refused:locked'); return no(s.locked ? 'LOCKED' : 'EXAM_MODE'); }
    this.seenInbound.push(dedupe);
    if (this.seenInbound.length > GATEWAY2_LIMITS.maxSeen) this.seenInbound.shift();
    this.log(s.now, app, cap, key, 'accepted');
    return ok({ action: cap === 'assist.request' ? 'queued-for-owner' : 'recorded' });
  }

  outboxSize(): number { return this.outbox.length; }

  /** Persistable state (private store). Drafts are NOT persisted: unapproved candidates never outlive the session. */
  snapshot(): string {
    const body = { v: 1, grants: [...this.grants.values()], outbox: this.outbox, seen: this.seenInbound, sent: [...this.sentKeys] };
    const json = JSON.stringify(body);
    return JSON.stringify({ body: json, digest: fnv1a(json) });
  }

  /** Restores a snapshot; any corruption fails CLOSED (no grants, empty outbox) and is reported. */
  static restore(snapshot: string, opts: GatewayOptions): { readonly gateway: IntegrationGatewayV2; readonly restored: boolean } {
    const gw = new IntegrationGatewayV2(opts);
    try {
      const outer = JSON.parse(snapshot) as { body: string; digest: string };
      if (typeof outer.body !== 'string' || fnv1a(outer.body) !== outer.digest) throw new Error('digest');
      const b = JSON.parse(outer.body) as { v: number; grants: AppGrant[]; outbox: OutboxEntry[]; seen: string[]; sent: string[] };
      if (b.v !== 1 || !Array.isArray(b.grants) || !Array.isArray(b.outbox) || !Array.isArray(b.seen) || !Array.isArray(b.sent)) throw new Error('shape');
      for (const g of b.grants) { if (!Object.hasOwn(APP_CAPABILITIES, g.app) || !(SUPPORTED_VERSIONS as readonly string[]).includes(g.version)) throw new Error('grant'); gw.grants.set(g.app, { ...g }); }
      for (const e of b.outbox) { validateEnvelopeV2(e.envelope); gw.outbox.push({ ...e }); }
      gw.seenInbound.push(...b.seen.slice(-GATEWAY2_LIMITS.maxSeen));
      for (const k of b.sent) gw.sentKeys.add(k);
      return { gateway: gw, restored: true };
    } catch {
      return { gateway: new IntegrationGatewayV2(opts), restored: false };
    }
  }
}

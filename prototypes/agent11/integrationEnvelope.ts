// EXPERIMENTAL — Agent 11 isolated research prototype for F09 / F10 / F11 (PART J–M).
// NOT production code. NO transport, NO network, NO real application. Synthetic interface
// definitions only, to make the proposed integration contract testable on paper.
//
// Demonstrates (PART P item 12):
//   * a versioned envelope with capability declarations and strict validation;
//   * revocable, expiring, scoped grants per external application;
//   * the bridge's own lock / exam state always wins (no external bypass);
//   * data minimization: payload fields are allowlisted per capability; raw notebook text is
//     never accepted or emitted unless the capability explicitly carries user-approved text;
//   * idempotency keys for duplicate prevention; bounded sizes; content-free audit records;
//   * every outbound proposal requires explicit user approval before it is released.

import { fail, isOpaqueId, isRecord } from './common.ts';

export const ENVELOPE_VERSION = '0.1-experimental';
export const INTEGRATION_LIMITS = Object.freeze({ maxPayloadChars: 8_000, maxItems: 50, maxGrantTtlMs: 30 * 24 * 3600 * 1000, maxSeenKeys: 10_000 });

export type AppId = 'command-centre' | 'jarvis' | 'second-brain';

/** Capability = one narrowly defined operation, with direction and data class. */
export type Capability =
  | 'study.task.propose'          // bridge -> command centre: proposed study tasks (no notebook text)
  | 'study.plan.summary'          // bridge -> command centre / jarvis: revision plan summary (topic ids, dates)
  | 'study.goal.reference'        // command centre -> bridge: goal ids the user linked (no content)
  | 'notes.summary.export'        // bridge -> second brain / jarvis: user-approved summary text of selected pages
  | 'notes.formula.export'        // bridge -> second brain: user-approved formulas (LaTeX) with attribution
  | 'assist.request';             // jarvis -> bridge: ask for an authorized academic answer (still needs bridge activation rules)

export const APP_CAPABILITIES: Readonly<Record<AppId, readonly Capability[]>> = Object.freeze({
  'command-centre': ['study.task.propose', 'study.plan.summary', 'study.goal.reference'],
  'jarvis': ['study.plan.summary', 'notes.summary.export', 'assist.request'],
  'second-brain': ['notes.summary.export', 'notes.formula.export'],
});

/** Allowed payload fields per capability (data minimization). */
const PAYLOAD_FIELDS: Readonly<Record<Capability, readonly string[]>> = Object.freeze({
  'study.task.propose': ['tasks'],
  'study.plan.summary': ['planId', 'items'],
  'study.goal.reference': ['goalIds'],
  'notes.summary.export': ['items'],
  'notes.formula.export': ['items'],
  'assist.request': ['topicId', 'mode'],
});

/** Capabilities whose payload may carry user-approved derived text (never raw page content). */
const CARRIES_APPROVED_TEXT = new Set<Capability>(['notes.summary.export', 'notes.formula.export']);

export interface Envelope {
  readonly contract: 'rmab.integration';
  readonly version: string;
  readonly app: AppId;
  readonly capability: Capability;
  readonly direction: 'outbound' | 'inbound';
  readonly idempotencyKey: string;     // opaque; same key never processed twice
  readonly issuedAt: number;           // ms, synthetic clock
  readonly expiresAt: number;
  readonly payload: Readonly<Record<string, unknown>>;
}

export interface Grant {
  readonly app: AppId;
  readonly capabilities: readonly Capability[];
  readonly notebooks: readonly string[];   // opaque keys the app may receive derived data about
  readonly grantedAt: number;
  readonly expiresAt: number;
  revoked: boolean;
}

export interface BridgeState { readonly locked: boolean; readonly examMode: boolean }

export interface AuditRecord {
  readonly at: number;
  readonly app: AppId;
  readonly capability: Capability;
  readonly idempotencyKey: string;
  readonly outcome: string;           // never payload content
}

const DIRECTION: Readonly<Record<Capability, 'outbound' | 'inbound'>> = Object.freeze({
  'study.task.propose': 'outbound', 'study.plan.summary': 'outbound', 'study.goal.reference': 'inbound',
  'notes.summary.export': 'outbound', 'notes.formula.export': 'outbound', 'assist.request': 'inbound',
});

export function validateEnvelope(v: unknown): Envelope {
  if (!isRecord(v)) fail('INVALID_ENVELOPE', 'envelope must be an object');
  const keys = ['contract', 'version', 'app', 'capability', 'direction', 'idempotencyKey', 'issuedAt', 'expiresAt', 'payload'];
  for (const k of Object.keys(v)) if (!keys.includes(k)) fail('INVALID_ENVELOPE', `unknown field ${k}`);
  if (v.contract !== 'rmab.integration') fail('INVALID_ENVELOPE', 'wrong contract');
  if (v.version !== ENVELOPE_VERSION) fail('UNSUPPORTED_VERSION', 'unsupported envelope version');
  if (typeof v.app !== 'string' || !Object.hasOwn(APP_CAPABILITIES, v.app)) fail('INVALID_ENVELOPE', 'unknown app');
  const app = v.app as AppId;
  const cap = v.capability as Capability;
  if (typeof v.capability !== 'string' || !APP_CAPABILITIES[app].includes(cap)) fail('CAPABILITY_NOT_DECLARED', 'capability not declared for this app');
  if (v.direction !== DIRECTION[cap]) fail('INVALID_ENVELOPE', 'direction does not match capability');
  if (!isOpaqueId(v.idempotencyKey, 64)) fail('INVALID_ENVELOPE', 'idempotencyKey must be opaque');
  if (!Number.isSafeInteger(v.issuedAt) || !Number.isSafeInteger(v.expiresAt) || (v.expiresAt as number) <= (v.issuedAt as number)) fail('INVALID_ENVELOPE', 'invalid validity window');
  if (!isRecord(v.payload)) fail('INVALID_ENVELOPE', 'payload must be an object');
  if (JSON.stringify(v.payload).length > INTEGRATION_LIMITS.maxPayloadChars) fail('LIMIT_EXCEEDED', 'payload too large');
  for (const k of Object.keys(v.payload)) if (!PAYLOAD_FIELDS[cap].includes(k)) fail('DATA_MINIMIZATION', `field ${k} not allowed for ${cap}`);
  validatePayload(cap, v.payload);
  return v as unknown as Envelope;
}

function validatePayload(cap: Capability, p: Record<string, unknown>): void {
  const items = (p.items ?? p.tasks ?? p.goalIds) as unknown;
  if (items !== undefined) {
    if (!Array.isArray(items) || items.length > INTEGRATION_LIMITS.maxItems) fail('INVALID_PAYLOAD', 'items must be a bounded array');
    for (const it of items) {
      if (cap === 'study.goal.reference') { if (!isOpaqueId(it, 64)) fail('INVALID_PAYLOAD', 'goal ids must be opaque'); continue; }
      if (!isRecord(it)) fail('INVALID_PAYLOAD', 'item must be an object');
      if ('rawText' in it || 'pageImage' in it || 'strokes' in it) fail('DATA_MINIMIZATION', 'raw notebook content is never exchanged');
      if (CARRIES_APPROVED_TEXT.has(cap)) {
        if (it.approvedByUser !== true) fail('APPROVAL_REQUIRED', 'exported text must be individually approved by the user');
        if (typeof it.text !== 'string' || it.text.length > 2_000) fail('INVALID_PAYLOAD', 'text must be ≤ 2000 characters');
        if (typeof it.source !== 'string' || !isOpaqueId(it.source)) fail('INVALID_PAYLOAD', 'source attribution (opaque) is required');
      } else if ('text' in it) {
        fail('DATA_MINIMIZATION', `${cap} carries identifiers and titles only`);
      }
    }
  }
  if (cap === 'assist.request' && !['hint', 'explanation'].includes(p.mode as string)) fail('INVALID_PAYLOAD', 'assist mode must be hint or explanation');
}

export class IntegrationGateway {
  private readonly grants = new Map<AppId, Grant>();
  private readonly seen = new Set<string>();
  readonly audit: AuditRecord[] = [];

  grant(g: Omit<Grant, 'revoked'>): void {
    if (g.expiresAt - g.grantedAt > INTEGRATION_LIMITS.maxGrantTtlMs || g.expiresAt <= g.grantedAt) fail('INVALID_GRANT', 'grant lifetime must be positive and ≤ 30 days');
    for (const c of g.capabilities) if (!APP_CAPABILITIES[g.app].includes(c)) fail('INVALID_GRANT', 'capability not declared for app');
    if (!g.notebooks.every((n) => isOpaqueId(n))) fail('INVALID_GRANT', 'notebooks must be opaque');
    this.grants.set(g.app, { ...g, revoked: false });
  }

  revoke(app: AppId): void { const g = this.grants.get(app); if (g !== undefined) g.revoked = true; }

  /**
   * Decide whether an envelope may be processed (inbound) or released (outbound).
   * `userApproved` is the explicit, per-item user approval for outbound releases.
   */
  process(raw: unknown, now: number, state: BridgeState, userApproved: boolean): { readonly ok: boolean; readonly outcome: string } {
    let env: Envelope;
    try { env = validateEnvelope(raw); } catch (e) { return { ok: false, outcome: e instanceof Error ? `rejected: ${e.message}` : 'rejected' }; }
    const record = (outcome: string, ok: boolean): { ok: boolean; outcome: string } => {
      this.audit.push({ at: now, app: env.app, capability: env.capability, idempotencyKey: env.idempotencyKey, outcome });
      return { ok, outcome };
    };
    const dedupeKey = `${env.app}|${env.idempotencyKey}`;
    if (this.seen.has(dedupeKey)) return record('duplicate: ignored', false);
    if (now < env.issuedAt || now >= env.expiresAt) return record('expired or not yet valid', false);
    const g = this.grants.get(env.app);
    if (g === undefined || g.revoked) return record('no active grant', false);
    if (now >= g.expiresAt) return record('grant expired', false);
    if (!g.capabilities.includes(env.capability)) return record('capability not granted', false);
    if (state.locked) return record('bridge locked: refused', false);
    if (state.examMode && env.capability !== 'study.goal.reference') return record('exam restrictions: refused', false);
    const sources = Array.isArray(env.payload.items) ? (env.payload.items as Record<string, unknown>[]).map((i) => i.source).filter((s) => typeof s === 'string') as string[] : [];
    if (sources.some((s) => !g.notebooks.includes(s))) return record('source notebook outside grant', false);
    if (env.direction === 'outbound' && !userApproved) return record('awaiting user approval', false);
    if (this.seen.size >= INTEGRATION_LIMITS.maxSeenKeys) return record('idempotency store full: refused (fail closed)', false);
    this.seen.add(dedupeKey);
    if (env.capability === 'assist.request') return record('accepted as a request only: bridge activation rules still apply', true);
    return record(env.direction === 'outbound' ? 'released' : 'accepted', true);
  }
}

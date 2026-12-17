// EXPERIMENTAL — Agent 11 isolated research prototype for F16 v2 (recalculation workflow, F11.2 PART E).
// NOT production code. Synthetic data only. Wraps F11.1 `proposeRecalculation` (preserved) in an
// owner-controlled state machine:
//
//   detect -> proposed -> preview -> previewed -> approve(owner, bound) -> approved -> deliver -> delivered
//                \___________ cancel / expire / supersede / refuse (terminal) ___________/
//
// Invariants:
//   * there is NO path to `delivered` without `approve()` carrying an approval bound to the proposal id,
//     the graph digest and the lock epoch (automatic recalculation remains disabled);
//   * the original notebook is never modified: delivery is a plan for a NEW annotated copy;
//   * a lock, exam mode, a lock-epoch change or a newer page snapshot stops the workflow;
//   * each proposal identity can be delivered at most once (ledger reservation);
//   * the audit log is content-free (ids, events and reason codes only).

import { compareStrings, fail, fnv1a, isOpaqueId } from './common.ts';
import { type SymbolTable } from './variables.ts';
import { type RecalculationProposal, proposeRecalculation } from './dependencyGraph.ts';
import { formatDim } from './expression.ts';

export const RECALC_WORKFLOW_LIMITS = Object.freeze({ maxOpenProposals: 32, proposalTtlMs: 15 * 60_000, maxAudit: 1_000 });

export type RecalcState = 'proposed' | 'previewed' | 'approved' | 'delivered' | 'cancelled' | 'expired' | 'superseded' | 'refused';
const TERMINAL: ReadonlySet<RecalcState> = new Set(['delivered', 'cancelled', 'expired', 'superseded', 'refused']);

export interface PageContext {
  readonly notebook: string;      // opaque
  readonly pageKey: string;       // opaque (Agent 5 P3 pageId in production)
  readonly snapshot: string;      // opaque content digest of the page version the proposal is based on
}
export interface GuardContext {
  readonly locked: boolean;
  readonly examMode: boolean;
  readonly lockEpoch: number;
  readonly currentSnapshot: string; // latest known snapshot of the page
  readonly now: number;             // ms, injected (no clock access)
}
export interface CancelToken { cancelled: boolean }

export interface ProposalRecord {
  readonly id: string;
  readonly page: PageContext;
  readonly graphDigest: string;
  readonly lockEpoch: number;
  readonly createdAt: number;
  readonly expiresAt: number;
  readonly ledgerKey: string;
  readonly proposal: RecalculationProposal;
  state: RecalcState;
}

export interface PreviewLine {
  readonly symbol: string;
  readonly status: string;
  readonly newValue: string | null;
  readonly writtenValue: string | null;
  readonly staleness: 'stale' | 'consistent' | 'unit-mismatch' | 'unknown' | 'not-written';
}
export interface Preview {
  readonly proposalId: string;
  readonly graphDigest: string;
  readonly lockEpoch: number;
  readonly lines: readonly PreviewLine[];
  readonly warnings: readonly string[];
  readonly modifiesOriginal: false;
  readonly notice: string;
}

export interface OwnerApproval {
  readonly proposalId: string;
  readonly graphDigest: string;
  readonly lockEpoch: number;
  readonly approvedBy: 'owner';
  readonly channel: 'bridge-ui' | 'handwritten-command';
  readonly at: number;
}

export interface DeliveryPlan {
  readonly proposalId: string;
  readonly form: 'annotated-v1';
  readonly requestKey: string;           // derived from the ledger key and form (Agent 5 I5 responseId pattern)
  readonly target: 'new-document';
  readonly modifiesOriginal: false;
}

export type WorkflowResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly code: string; readonly reasons: readonly string[] };
export interface AuditEntry { readonly at: number; readonly proposalId: string; readonly event: string; readonly code: string }

const ok = <T>(value: T): WorkflowResult<T> => ({ ok: true, value });
const no = <T>(code: string, ...reasons: string[]): WorkflowResult<T> => ({ ok: false, code, reasons });

function graphDigest(p: RecalculationProposal): string {
  return fnv1a(JSON.stringify({ c: p.changed, r: p.results.map((x) => [x.symbol, x.status, x.value?.value ?? null]), s: p.staleResults.map((x) => [x.symbol, x.status]) }));
}

export class RecalculationWorkflow {
  private readonly records = new Map<string, ProposalRecord>();
  private readonly ledger = new Set<string>();       // delivered or reserved ledger keys (duplicate prevention)
  readonly audit: AuditEntry[] = [];

  private log(at: number, proposalId: string, event: string, code = 'ok'): void {
    this.audit.push({ at, proposalId, event, code });
    if (this.audit.length > RECALC_WORKFLOW_LIMITS.maxAudit) this.audit.shift();
  }

  private guard(r: ProposalRecord, g: GuardContext): string[] {
    const reasons: string[] = [];
    if (g.locked) reasons.push('LOCKED');
    if (g.examMode) reasons.push('EXAM_MODE');
    if (g.lockEpoch !== r.lockEpoch) reasons.push('LOCK_EPOCH_CHANGED');
    if (g.currentSnapshot !== r.page.snapshot) reasons.push('PAGE_CHANGED');
    if (g.now >= r.expiresAt) reasons.push('EXPIRED');
    return reasons;
  }

  /** Detects changes and stores a proposal. Nothing is shown or delivered. */
  detect(before: SymbolTable, after: SymbolTable, pageIndex: number, page: PageContext, g: GuardContext, cancel: CancelToken = { cancelled: false }): WorkflowResult<ProposalRecord> {
    if (!isOpaqueId(page.notebook) || !isOpaqueId(page.pageKey) || !isOpaqueId(page.snapshot)) fail('INVALID_INPUT', 'page identifiers must be opaque ids');
    if (before.notebook !== page.notebook || after.notebook !== page.notebook) fail('SCOPE_VIOLATION', 'symbol tables belong to another notebook');
    if (g.locked || g.examMode) return no('REFUSED', g.locked ? 'LOCKED' : 'EXAM_MODE');
    if (g.currentSnapshot !== page.snapshot) return no('REFUSED', 'PAGE_CHANGED');
    if (cancel.cancelled) return no('CANCELLED', 'CANCELLED_BEFORE_ANALYSIS');
    const proposal = proposeRecalculation(before, after, pageIndex);
    if (cancel.cancelled) return no('CANCELLED', 'CANCELLED_DURING_ANALYSIS');
    if (proposal.changed.length === 0) return no('NOTHING_CHANGED', 'NO_CHANGED_SYMBOLS');
    const digest = graphDigest(proposal);
    const id = `rc-${fnv1a(`${page.notebook}|${page.pageKey}|${page.snapshot}|${digest}`)}`;
    const existing = this.records.get(id);
    if (existing !== undefined) {
      this.log(g.now, id, 'detect', TERMINAL.has(existing.state) ? 'DUPLICATE_TERMINAL' : 'DUPLICATE_OPEN');
      return TERMINAL.has(existing.state) ? no('DUPLICATE', `ALREADY_${existing.state.toUpperCase()}`) : ok(existing);
    }
    // A newer snapshot of the same page supersedes older open proposals.
    for (const r of this.records.values()) if (r.page.notebook === page.notebook && r.page.pageKey === page.pageKey && !TERMINAL.has(r.state)) { r.state = 'superseded'; this.log(g.now, r.id, 'supersede', 'NEWER_PROPOSAL'); }
    const open = [...this.records.values()].filter((r) => !TERMINAL.has(r.state)).length;
    if (open >= RECALC_WORKFLOW_LIMITS.maxOpenProposals) return no('LIMIT', 'TOO_MANY_OPEN_PROPOSALS');
    const rec: ProposalRecord = { id, page, graphDigest: digest, lockEpoch: g.lockEpoch, createdAt: g.now, expiresAt: g.now + RECALC_WORKFLOW_LIMITS.proposalTtlMs, ledgerKey: `recalc-${id}`, proposal, state: 'proposed' };
    this.records.set(id, rec);
    this.log(g.now, id, 'detect');
    return ok(rec);
  }

  /** Builds an owner-facing preview. It changes nothing on any notebook. */
  preview(id: string, g: GuardContext): WorkflowResult<Preview> {
    const r = this.records.get(id);
    if (r === undefined) return no('UNKNOWN', 'UNKNOWN_PROPOSAL');
    if (r.state !== 'proposed' && r.state !== 'previewed') return no('INVALID_STATE', `STATE_${r.state.toUpperCase()}`);
    const blocked = this.guard(r, g);
    if (blocked.length > 0) { this.terminate(r, blocked, g.now); return no('BLOCKED', ...blocked); }
    const fmt = (q: { value: number; dim: readonly number[] } | null): string | null => q === null ? null : `${q.value}${formatDim(q.dim as never) === '1' ? '' : ' ' + formatDim(q.dim as never)}`;
    const stale = new Map(r.proposal.staleResults.map((s) => [s.symbol, s]));
    const lines: PreviewLine[] = r.proposal.results.map((res) => ({
      symbol: res.symbol, status: res.status, newValue: res.status === 'ok' ? fmt(res.value) : null,
      writtenValue: fmt(stale.get(res.symbol)?.written ?? null), staleness: stale.get(res.symbol)?.status ?? 'not-written',
    })).sort((a, b) => compareStrings(a.symbol, b.symbol));
    const warnings: string[] = [];
    if (r.proposal.budgetExhausted) warnings.push('Only part of the page was recalculated (budget).');
    if (lines.some((l) => l.status.startsWith('blocked'))) warnings.push('Some values need clarification (uncertain, conflicting or circular).');
    if (lines.some((l) => l.staleness === 'stale')) warnings.push('Written results on the page are out of date.');
    r.state = 'previewed';
    this.log(g.now, id, 'preview');
    return ok({ proposalId: id, graphDigest: r.graphDigest, lockEpoch: r.lockEpoch, lines, warnings, modifiesOriginal: false, notice: 'Preview only. Your notebook is not changed. Approve to receive a separate annotated copy.' });
  }

  /** Explicit owner approval, bound to the exact preview the owner saw. */
  approve(a: OwnerApproval, g: GuardContext): WorkflowResult<ProposalRecord> {
    const r = this.records.get(a.proposalId);
    if (r === undefined) return no('UNKNOWN', 'UNKNOWN_PROPOSAL');
    if (r.state !== 'previewed') return no('INVALID_STATE', r.state === 'proposed' ? 'PREVIEW_REQUIRED' : `STATE_${r.state.toUpperCase()}`);
    if (a.approvedBy !== 'owner') return no('REFUSED', 'NOT_OWNER');
    if (a.graphDigest !== r.graphDigest) return no('REFUSED', 'APPROVAL_FOR_DIFFERENT_PREVIEW');
    if (a.lockEpoch !== r.lockEpoch) return no('REFUSED', 'APPROVAL_LOCK_EPOCH_MISMATCH');
    const blocked = this.guard(r, g);
    if (blocked.length > 0) { this.terminate(r, blocked, g.now); return no('BLOCKED', ...blocked); }
    if (this.ledger.has(r.ledgerKey)) return no('DUPLICATE', 'LEDGER_KEY_TAKEN');
    this.ledger.add(r.ledgerKey);
    r.state = 'approved';
    this.log(g.now, r.id, 'approve', a.channel);
    return ok(r);
  }

  /** Produces the delivery plan for a NEW annotated copy. Guards are re-checked at the last moment. */
  deliver(id: string, g: GuardContext): WorkflowResult<DeliveryPlan> {
    const r = this.records.get(id);
    if (r === undefined) return no('UNKNOWN', 'UNKNOWN_PROPOSAL');
    if (r.state === 'delivered') return no('DUPLICATE', 'ALREADY_DELIVERED');
    if (r.state !== 'approved') return no('INVALID_STATE', 'APPROVAL_REQUIRED');
    const blocked = this.guard(r, { ...g, now: Math.min(g.now, r.expiresAt - 1) }); // approval already happened in time
    if (blocked.length > 0) { this.terminate(r, blocked, g.now); return no('BLOCKED', ...blocked); }
    r.state = 'delivered';
    this.log(g.now, id, 'deliver');
    return ok({ proposalId: id, form: 'annotated-v1', requestKey: `resp-${fnv1a(`${r.ledgerKey}|form:annotated-v1`)}`, target: 'new-document', modifiesOriginal: false });
  }

  cancel(id: string, now: number): WorkflowResult<ProposalRecord> {
    const r = this.records.get(id);
    if (r === undefined) return no('UNKNOWN', 'UNKNOWN_PROPOSAL');
    if (TERMINAL.has(r.state)) return no('INVALID_STATE', `STATE_${r.state.toUpperCase()}`);
    if (r.state === 'approved') this.ledger.delete(r.ledgerKey); // nothing was delivered; release the reservation
    r.state = 'cancelled';
    this.log(now, id, 'cancel');
    return ok(r);
  }

  /** A lock or exam mode stops every open proposal immediately. */
  onLock(now: number): number {
    let n = 0;
    for (const r of this.records.values()) if (!TERMINAL.has(r.state)) { if (r.state === 'approved') this.ledger.delete(r.ledgerKey); r.state = 'refused'; n++; this.log(now, r.id, 'lock', 'LOCKED'); }
    return n;
  }

  state(id: string): RecalcState | null { return this.records.get(id)?.state ?? null; }

  private terminate(r: ProposalRecord, reasons: readonly string[], now: number): void {
    if (r.state === 'approved') this.ledger.delete(r.ledgerKey);
    r.state = reasons.includes('PAGE_CHANGED') ? 'superseded' : reasons.includes('EXPIRED') ? 'expired' : 'refused';
    this.log(now, r.id, 'terminate', reasons[0] ?? 'BLOCKED');
  }
}

// EXPERIMENTAL — Agent 11 isolated research prototype for F16 v3 (F11.3 PART G): recalculation proposals bound to
// the exact proposal, the RELEVANT source revision and the activation epoch. NOT production code; synthetic only.
// Builds on `analyzeVariablesV3` (Part E); the F11.2 `RecalculationWorkflow` is preserved unchanged.
//
// Differences from v2 (which bound approval to the whole page snapshot):
//   * the source revision covers exactly the lines the proposal depends on, across pages and notebooks in scope:
//     an edit to an unrelated line does NOT invalidate an approval; an edit to any relevant line DOES;
//   * change kinds: value, unit, corrected definition, changed assumption (domain), formula, added, removed;
//   * every affected dependent is recomputed or BLOCKED with its clarification (missing, conflict, circular,
//     material uncertainty, ambiguous token, vector) — blocked items are never delivered;
//   * written results that became stale are listed (invalidated), never overwritten;
//   * restart recovery: approvals do not survive a restart (re-approval), delivered keys do (no duplicates);
//     a corrupt snapshot fails closed: nothing can be delivered until the authoritative ledger confirms.
// Invariants: no automatic recalculation, no automatic delivery, originals never modified (delivery is a plan for a
// NEW annotated copy, form `annotated-v1`), content-free audit, lock / exam lock stop everything.

import { compareStrings, fail, fnv1a, isOpaqueId } from './common.ts';
import { type VarLine } from './variableIntelligence.ts';
import { type Clarification, type VariableAnalysisV3, analyzeVariablesV3, lineDigest } from './mathIntelligenceV3.ts';

export const RECALC3_LIMITS = Object.freeze({ maxOpen: 32, ttlMs: 15 * 60_000, maxAudit: 1_000, maxLines: 400 });

export type Recalc3State = 'proposed' | 'previewed' | 'approved' | 'delivered' | 'cancelled' | 'expired' | 'superseded' | 'refused';
const TERMINAL: ReadonlySet<Recalc3State> = new Set(['delivered', 'cancelled', 'expired', 'superseded', 'refused']);

export type ChangeKind = 'value-changed' | 'unit-changed' | 'definition-corrected' | 'assumption-changed' | 'formula-changed' | 'definition-added' | 'definition-removed';
export interface Change { readonly symbol: string; readonly kind: ChangeKind; readonly before: string | null; readonly after: string | null }
export interface AffectedItem {
  readonly symbol: string; readonly status: 'recomputed' | 'blocked';
  readonly before: number | null; readonly after: number | null; readonly unit: string | null;
  readonly blockedBy: readonly string[]; readonly disclosures: readonly string[];
}
export interface InvalidatedResult { readonly symbol: string; readonly lineId: string }
export interface RelevantSource { readonly lineId: string; readonly digest: string }

export interface Proposal3 {
  readonly id: string; readonly notebooks: readonly string[];
  readonly changes: readonly Change[]; readonly affected: readonly AffectedItem[];
  readonly invalidated: readonly InvalidatedResult[]; readonly clarifications: readonly Clarification[];
  readonly relevantSources: readonly RelevantSource[]; readonly sourceRevision: string;
  readonly activationEpoch: number; readonly createdAt: number; readonly expiresAt: number; readonly ledgerKey: string;
  state: Recalc3State;
}
export interface Context3 { readonly locked: boolean; readonly examMode: boolean; readonly activationEpoch: number; readonly now: number; readonly liveLines: readonly VarLine[] }
export interface Approval3 { readonly proposalId: string; readonly sourceRevision: string; readonly activationEpoch: number; readonly approvedBy: 'owner'; readonly channel: 'bridge-ui' | 'handwritten-command' }
export interface DeliveryPlan3 {
  readonly proposalId: string; readonly form: 'annotated-v1'; readonly target: 'new-document'; readonly modifiesOriginal: false;
  readonly requestKey: string; readonly items: readonly string[]; readonly excluded: readonly string[]; readonly sourceRevision: string;
}
export type Result3<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly code: string; readonly reasons: readonly string[] };
export interface Audit3 { readonly at: number; readonly proposalId: string; readonly event: string; readonly code: string }

const ok = <T>(value: T): Result3<T> => ({ ok: true, value });
const no = <T>(code: string, ...reasons: string[]): Result3<T> => ({ ok: false, code, reasons });

function revisionOf(sources: readonly RelevantSource[]): string { return fnv1a(sources.map((s) => `${s.lineId}:${s.digest}`).join('|')); }

/** Current digests of the given line ids in the live lines; a missing line gets the digest "deleted". */
function liveSources(ids: readonly string[], live: readonly VarLine[]): RelevantSource[] {
  const byId = new Map(live.map((l) => [l.id, l]));
  return ids.map((id) => { const l = byId.get(id); return { lineId: id, digest: l === undefined ? 'deleted' : lineDigest(l) }; });
}

function closure(a: VariableAnalysisV3, start: Iterable<string>, dir: 'dependents' | 'dependsOn'): Set<string> {
  const out = new Set<string>(); const stack = [...start];
  while (stack.length > 0) { const s = stack.pop()!; if (out.has(s)) continue; out.add(s); for (const n of a.base.entries.find((e) => e.symbol === s)?.[dir] ?? []) stack.push(n); }
  return out;
}

function definingContent(a: VariableAnalysisV3, sym: string): { text: string | null; corrected: boolean } {
  const e = a.base.entries.find((x) => x.symbol === sym);
  if (e === undefined) return { text: null, corrected: false };
  const d = e.provenance.filter((p) => p.role === 'definition' || p.role === 'correction');
  return { text: d.map((p) => p.content).join(' ; ') || null, corrected: d.some((p) => p.role === 'correction') };
}

export class RecalculationWorkflowV3 {
  private readonly records = new Map<string, Proposal3>();
  private readonly ledger = new Set<string>();       // reserved (approved) or delivered ledger keys
  private readonly delivered = new Set<string>();
  private ledgerVerified = true;                     // false after a corrupt restore until the authoritative ledger confirms
  readonly audit: Audit3[] = [];

  private log(at: number, id: string, event: string, code = 'ok'): void { this.audit.push({ at, proposalId: id, event, code }); if (this.audit.length > RECALC3_LIMITS.maxAudit) this.audit.shift(); }

  private guard(r: Proposal3, c: Context3): string[] {
    const reasons: string[] = [];
    if (c.locked) reasons.push('LOCKED');
    if (c.examMode) reasons.push('EXAM_MODE');
    if (c.activationEpoch !== r.activationEpoch) reasons.push('ACTIVATION_EPOCH_CHANGED');
    if (c.now >= r.expiresAt) reasons.push('EXPIRED');
    if (revisionOf(liveSources(r.relevantSources.map((s) => s.lineId), c.liveLines)) !== r.sourceRevision) reasons.push('SOURCE_CHANGED');
    return reasons;
  }

  /** Compares two versions of the in-scope lines and stores a proposal. Nothing is shown, computed for delivery or written. */
  propose(before: readonly VarLine[], after: readonly VarLine[], c: Context3): Result3<Proposal3> {
    if (before.length > RECALC3_LIMITS.maxLines || after.length > RECALC3_LIMITS.maxLines) fail('LIMIT_EXCEEDED', 'too many lines');
    for (const l of [...before, ...after]) if (!isOpaqueId(l.id) || !isOpaqueId(l.notebook)) fail('INVALID_INPUT', 'line and notebook ids must be opaque');
    if (c.locked || c.examMode) return no('REFUSED', c.locked ? 'LOCKED' : 'EXAM_MODE');
    const notebooks = [...new Set(after.map((l) => l.notebook))].sort(compareStrings);
    const nb = notebooks[0] ?? 'nb_none';
    const A = analyzeVariablesV3(nb, before), B = analyzeVariablesV3(nb, after);

    // ---- source changes (defining lines and assumptions) ----
    const changes: Change[] = [];
    const syms = new Set([...A.base.entries.map((e) => e.symbol), ...B.base.entries.map((e) => e.symbol)]);
    for (const s of [...syms].sort(compareStrings)) {
      const a = definingContent(A, s), b = definingContent(B, s);
      if (a.text === b.text) continue;
      const ea = A.base.entries.find((e) => e.symbol === s), eb = B.base.entries.find((e) => e.symbol === s);
      let kind: ChangeKind;
      if (a.text === null) kind = 'definition-added';
      else if (b.text === null) kind = 'definition-removed';
      else if (b.corrected && !a.corrected) kind = 'definition-corrected';
      else if (eb?.status === 'derived' || ea?.status === 'derived') kind = 'formula-changed';
      else if ((ea?.dimension ?? null) !== (eb?.dimension ?? null) || /[a-zA-Z]+\s*$/.exec(a.text)?.[0] !== /[a-zA-Z]+\s*$/.exec(b.text)?.[0]) kind = 'unit-changed';
      else kind = 'value-changed';
      changes.push({ symbol: s, kind, before: a.text, after: b.text });
    }
    const domKey = (x: VariableAnalysisV3): Map<string, string> => new Map(x.domains.map((d) => [d.symbol, JSON.stringify([d.lower, d.upper, d.not])]));
    const da = domKey(A), dbm = domKey(B);
    for (const s of new Set([...da.keys(), ...dbm.keys()])) if (da.get(s) !== dbm.get(s)) changes.push({ symbol: s, kind: 'assumption-changed', before: da.get(s) ?? null, after: dbm.get(s) ?? null });
    if (changes.length === 0) return no('NOTHING_CHANGED', 'NO_RELEVANT_CHANGE');

    // ---- affected dependents: recomputed or blocked, never guessed ----
    const changed = changes.map((x) => x.symbol);
    const affectedSyms = [...closure(B, changed, 'dependents')].filter((s) => !changes.some((x) => x.symbol === s && x.kind !== 'assumption-changed') || B.base.entries.find((e) => e.symbol === s)?.status === 'derived').sort(compareStrings);
    const affected: AffectedItem[] = [];
    const clar: Clarification[] = [];
    for (const s of affectedSyms) {
      if (B.base.entries.find((e) => e.symbol === s) === undefined && A.base.entries.find((e) => e.symbol === s) === undefined) continue;
      const t = analyzeVariablesV3(nb, after, { target: s }).target!;
      const prev = analyzeVariablesV3(nb, before, { target: s }).target!;
      const eb = B.base.entries.find((e) => e.symbol === s);
      const dom = B.domainViolations.includes(s) || [...closure(B, [s], 'dependsOn')].some((d) => B.domainViolations.includes(d));
      const blockedBy = [...t.blockedBy, ...(dom ? [`domain-violation:${s}`] : [])];
      affected.push({ symbol: s, status: blockedBy.length === 0 && t.usable ? 'recomputed' : 'blocked', before: prev.usable ? prev.value : null, after: blockedBy.length === 0 ? t.value : null, unit: eb?.dimension ?? null, blockedBy, disclosures: t.disclosures });
    }
    for (const q of B.clarifications) if (q.symbol === null || affectedSyms.includes(q.symbol) || changed.includes(q.symbol)) clar.push(q);
    const invalidated: InvalidatedResult[] = [];
    for (const e of B.base.entries) if (affectedSyms.includes(e.symbol) && e.statedResultCheck === 'stale') for (const p of e.provenance) if (p.role === 'stated-result') invalidated.push({ symbol: e.symbol, lineId: p.lineId });

    // ---- relevant sources: every line any changed/affected item (or its inputs) rests on ----
    const scope = closure(B, [...changed, ...affectedSyms], 'dependsOn');
    const ids = new Set<string>();
    for (const e of B.base.entries) if (scope.has(e.symbol)) for (const p of e.provenance) ids.add(p.lineId);
    for (const e of A.base.entries) if (scope.has(e.symbol)) for (const p of e.provenance) ids.add(p.lineId);   // removed lines too
    for (const d of B.domains) if (scope.has(d.symbol)) ids.add(d.lineId);
    for (const q of clar) for (const id of q.lineIds) ids.add(id);
    for (const a of B.accounting) if (a.disposition === 'ambiguous-token' || a.disposition === 'unsupported-notation') ids.add(a.lineId);
    const relevantSources = liveSources([...ids].filter((id) => !id.startsWith('builtin_')).sort(compareStrings), c.liveLines);
    const sourceRevision = revisionOf(relevantSources);
    const id = `rc3-${fnv1a(`${notebooks.join(',')}|${sourceRevision}|${JSON.stringify(changes)}`)}`;

    const existing = this.records.get(id);
    if (existing !== undefined) { this.log(c.now, id, 'propose', TERMINAL.has(existing.state) ? 'DUPLICATE_TERMINAL' : 'DUPLICATE_OPEN'); return TERMINAL.has(existing.state) ? no('DUPLICATE', `ALREADY_${existing.state.toUpperCase()}`) : ok(existing); }
    // a newer proposal over overlapping sources supersedes older open ones
    for (const r of this.records.values()) if (!TERMINAL.has(r.state) && r.relevantSources.some((s) => ids.has(s.lineId))) this.end(r, 'superseded', 'NEWER_PROPOSAL', c.now);
    if ([...this.records.values()].filter((r) => !TERMINAL.has(r.state)).length >= RECALC3_LIMITS.maxOpen) return no('LIMIT', 'TOO_MANY_OPEN_PROPOSALS');
    const rec: Proposal3 = { id, notebooks, changes, affected, invalidated, clarifications: clar, relevantSources, sourceRevision, activationEpoch: c.activationEpoch, createdAt: c.now, expiresAt: c.now + RECALC3_LIMITS.ttlMs, ledgerKey: `recalc-${id}`, state: 'proposed' };
    this.records.set(id, rec);
    this.log(c.now, id, 'propose');
    return ok(rec);
  }

  preview(id: string, c: Context3): Result3<Proposal3> {
    const r = this.records.get(id);
    if (r === undefined) return no('UNKNOWN', 'UNKNOWN_PROPOSAL');
    if (r.state !== 'proposed' && r.state !== 'previewed') return no('INVALID_STATE', `STATE_${r.state.toUpperCase()}`);
    const g = this.guard(r, c);
    if (g.length > 0) { this.terminate(r, g, c.now); return no('BLOCKED', ...g); }
    r.state = 'previewed';
    this.log(c.now, id, 'preview');
    return ok(r);
  }

  /** Owner approval bound to proposal id + relevant source revision + activation epoch. */
  approve(a: Approval3, c: Context3): Result3<Proposal3> {
    const r = this.records.get(a.proposalId);
    if (r === undefined) return no('UNKNOWN', 'UNKNOWN_PROPOSAL');
    if (r.state !== 'previewed') return no('INVALID_STATE', r.state === 'proposed' ? 'PREVIEW_REQUIRED' : `STATE_${r.state.toUpperCase()}`);
    if (a.approvedBy !== 'owner') return no('REFUSED', 'NOT_OWNER');
    if (a.sourceRevision !== r.sourceRevision) return no('REFUSED', 'APPROVAL_FOR_DIFFERENT_REVISION');
    if (a.activationEpoch !== r.activationEpoch) return no('REFUSED', 'APPROVAL_EPOCH_MISMATCH');
    const g = this.guard(r, c);
    if (g.length > 0) { this.terminate(r, g, c.now); return no('BLOCKED', ...g); }
    if (this.ledger.has(r.ledgerKey)) return no('DUPLICATE', 'LEDGER_KEY_TAKEN');
    if (r.affected.every((x) => x.status === 'blocked')) return no('NOTHING_DELIVERABLE', 'ALL_ITEMS_NEED_CLARIFICATION');
    this.ledger.add(r.ledgerKey);
    r.state = 'approved';
    this.log(c.now, r.id, 'approve', a.channel);
    return ok(r);
  }

  /** Plan for a NEW annotated copy containing only recomputed items. Every guard is re-checked here. */
  deliver(id: string, c: Context3): Result3<DeliveryPlan3> {
    const r = this.records.get(id);
    if (r === undefined) return no('UNKNOWN', 'UNKNOWN_PROPOSAL');
    if (r.state === 'delivered' || this.delivered.has(r.ledgerKey)) return no('DUPLICATE', 'ALREADY_DELIVERED');
    if (r.state !== 'approved') return no('INVALID_STATE', 'APPROVAL_REQUIRED');
    if (!this.ledgerVerified) return no('REFUSED', 'LEDGER_UNVERIFIED');
    const g = this.guard(r, { ...c, now: Math.min(c.now, r.expiresAt - 1) });
    if (g.length > 0) { this.terminate(r, g, c.now); return no('BLOCKED', ...g); }
    r.state = 'delivered';
    this.delivered.add(r.ledgerKey);
    this.log(c.now, id, 'deliver');
    return ok({ proposalId: id, form: 'annotated-v1', target: 'new-document', modifiesOriginal: false, requestKey: `resp-${fnv1a(`${r.ledgerKey}|form:annotated-v1`)}`,
      items: r.affected.filter((x) => x.status === 'recomputed').map((x) => x.symbol), excluded: r.affected.filter((x) => x.status === 'blocked').map((x) => x.symbol), sourceRevision: r.sourceRevision });
  }

  cancel(id: string, now: number): Result3<Proposal3> {
    const r = this.records.get(id);
    if (r === undefined) return no('UNKNOWN', 'UNKNOWN_PROPOSAL');
    if (TERMINAL.has(r.state)) return no('INVALID_STATE', `STATE_${r.state.toUpperCase()}`);
    this.end(r, 'cancelled', 'CANCELLED', now);
    return ok(r);
  }
  /** LOCK AI, exam lock, or unlock (a new activation epoch): every open proposal ends; nothing revives later. */
  onEpochChange(now: number, reason: 'LOCKED' | 'EXAM_MODE' | 'UNLOCKED'): number {
    let n = 0;
    for (const r of this.records.values()) if (!TERMINAL.has(r.state)) { this.end(r, 'refused', reason, now); n++; }
    return n;
  }
  get(id: string): Proposal3 | null { return this.records.get(id) ?? null; }

  // ---- restart recovery ----
  snapshot(): string {
    const body = JSON.stringify({ v: 1, records: [...this.records.values()], delivered: [...this.delivered].sort() });
    return `${fnv1a(body)} ${body}`;
  }
  /**
   * After a restart: approvals do NOT survive (approved → previewed, reservation released: the owner re-approves);
   * delivered ledger keys DO survive (no duplicate delivery). A corrupt snapshot fails closed: no proposals, and
   * delivery is refused until `confirmLedger` is given the authoritative delivered keys (Agent 5's ledger).
   */
  static restore(snapshot: string): { readonly workflow: RecalculationWorkflowV3; readonly intact: boolean } {
    const w = new RecalculationWorkflowV3();
    try {
      const i = snapshot.indexOf(' ');
      if (i <= 0 || fnv1a(snapshot.slice(i + 1)) !== snapshot.slice(0, i)) throw new Error('digest');
      const b = JSON.parse(snapshot.slice(i + 1)) as { v: number; records: Proposal3[]; delivered: string[] };
      if (b.v !== 1 || !Array.isArray(b.records) || !Array.isArray(b.delivered)) throw new Error('shape');
      for (const k of b.delivered) { w.delivered.add(k); w.ledger.add(k); }
      for (const r of b.records) { const rec = { ...r }; if (rec.state === 'approved') rec.state = 'previewed'; w.records.set(rec.id, rec); }
      return { workflow: w, intact: true };
    } catch {
      w.ledgerVerified = false;
      return { workflow: w, intact: false };
    }
  }
  confirmLedger(deliveredKeys: readonly string[]): void { for (const k of deliveredKeys) { this.delivered.add(k); this.ledger.add(k); } this.ledgerVerified = true; }

  private end(r: Proposal3, state: Recalc3State, code: string, now: number): void {
    if (r.state === 'approved' && !this.delivered.has(r.ledgerKey)) this.ledger.delete(r.ledgerKey);
    r.state = state;
    this.log(now, r.id, state, code);
  }
  private terminate(r: Proposal3, reasons: readonly string[], now: number): void {
    this.end(r, reasons.includes('SOURCE_CHANGED') ? 'superseded' : reasons.includes('EXPIRED') ? 'expired' : 'refused', reasons[0] ?? 'BLOCKED', now);
  }
}

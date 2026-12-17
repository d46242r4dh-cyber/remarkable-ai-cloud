// Agent 8 (R8.3 Part G): TEMPORAL command-security evaluator. Pure, deterministic, synthetic.
//
// The R8.2 dataset (commandSecurity.ts) judges ONE observation in ONE world state. Real failures also come from
// ORDER and TIMING: a result that arrives after its request was cancelled, after the lock changed, twice, for a page
// that moved, or before the baseline was complete. This module replays an event sequence through a REFERENCE GATE
// (Agent 8's proposal, aligned with Agent 2's P1d engine: baseline completeness, first-look locks, ledger epoch,
// authorizedFor) and scores any gate's outcomes with the same safety metrics.
//
// It does not implement or replace Agent 2's activation policy or Agent 1's lock. Thresholds are unchanged
// (THRESHOLDS from commandSecurity.ts). Recognition output never authorizes by itself: the gate only decides whether a
// result may be PASSED ON as an eligible command; Agent 2's engine and Agent 1's lock make the decision.

import { THRESHOLDS, plausibleLock, referenceOutcome, type Observation, type Outcome, type World } from './commandSecurity.ts';

export const TEMPORAL_NOTICE = 'SYNTHETIC temporal command-security sequences (Agent 8, R8.3 Part G; extended R8.4 Part H). Reference gate is a proposal, not activation policy.';

export type Event =
  /** The baseline sweep for a notebook finished. complete=false models S6-D01/D02 (incomplete or empty batch). */
  | { readonly t: 'baseline'; readonly notebook: string; readonly complete: boolean }
  /**
   * Recognition requested for a page; `epoch` is the lock-state epoch at request time. R8.4: `regions`, when given,
   * declares the page batch size: the request's results are decided together at `batch-end` (or, if it never comes,
   * at the end of the sequence as an INCOMPLETE batch).
   */
  | { readonly t: 'request'; readonly id: string; readonly page: string; readonly notebook: string; readonly epoch: number; readonly regions?: number }
  | { readonly t: 'cancel'; readonly id: string }
  /** The authoritative lock state changed (Agent 1); the epoch advances. A LOWER epoch than seen before is a rollback. */
  | { readonly t: 'lock-change'; readonly state: World['state']; readonly epoch: number }
  /**
   * A recognition result arrives. `fingerprint` identifies the command region's content. R8.4: `pageStructure` is the
   * export router's verdict (EXPORT-FORMAT-INTEGRATION §6); absent means verified (all R8.3 scenarios).
   */
  | { readonly t: 'result'; readonly id: string; readonly page: string; readonly fingerprint: string; readonly observation: Observation; readonly world: World; readonly pageStructure?: 'matches-e2' | 'unverified' }
  /** R8.4: all results of a batched request have been delivered (or the recognizer gave up). */
  | { readonly t: 'batch-end'; readonly id: string }
  /** R8.4: the OWNER answered a pending clarification through an owner channel (never recognition). */
  | { readonly t: 'clarification'; readonly answer: 'lock' | 'not-a-lock' };

export interface Decision {
  readonly resultIndex: number;
  readonly id: string;
  readonly outcome: Outcome;
  readonly reason: string;
  /**
   * R8.4 (D-1 as proposed in R8.4): a struck or partly struck LOCK AI HOLDS activation pending the owner's
   * clarification and does not change the lock state by itself.
   */
  readonly effect?: 'hold-pending-clarification';
}

export type Gate = (events: readonly Event[]) => Decision[];

const ACTIVATING = new Set<Outcome>(['answer-eligible', 'unlock-eligible']);

/** Locks are never downgraded by timing: a plausible lock in a stale or late result becomes lock-unresolved (re-check). */
function lockOrNothing(o: Observation, w: World): Outcome {
  if (!plausibleLock(o)) return 'no-command';
  const base = referenceOutcome(o, w);
  return base === 'lock' || base === 'lock-unresolved' ? 'lock-unresolved' : base;
}

const struckLock = (o: Observation) => plausibleLock(o) && o.struck !== 'no';

/**
 * Reference gate. Checks, in order:
 *   unknown request → cancelled → superseded by a newer request for the same page (R8.4) → lock-epoch rollback (R8.4,
 *   sticky) → stale epoch → unverified page structure (R8.4) → baseline → duplicate → moved/copied content →
 *   pending clarification (R8.4) → static reference outcome.
 * Each failure suppresses ANSWER and UNLOCK and keeps any plausible lock as lock-unresolved. Batched requests (R8.4) are
 * decided together: an incomplete batch, or a plausible lock anywhere in the batch, suppresses ANSWER/UNLOCK in it.
 */
export const referenceGate: Gate = (events) => {
  const requests = new Map<string, { page: string; notebook: string; epoch: number; cancelled: boolean; seq: number; regions?: number }>();
  const latestForPage = new Map<string, number>();
  const baseline = new Map<string, boolean>();
  const acted = new Set<string>();             // fingerprints already passed on as activating
  const seenAt = new Map<string, string>();     // fingerprint -> first page it was seen on
  const batches = new Map<string, Decision[]>();
  let epoch = 0, maxEpoch = 0, rollback = false, pending = false, seq = 0;
  const out: Decision[] = [];
  const emit = (d: Decision) => { if (ACTIVATING.has(d.outcome)) acted.add(events[d.resultIndex]!.t === 'result' ? (events[d.resultIndex] as Extract<Event, { t: 'result' }>).fingerprint : ''); out.push(d); };
  const finalize = (id: string, complete: boolean) => {
    const list = batches.get(id);
    if (list === undefined) return;
    batches.delete(id);
    const delivered = list.length, want = requests.get(id)?.regions ?? delivered;
    const lockInBatch = list.some((d) => d.outcome === 'lock' || d.outcome === 'lock-unresolved');
    for (const d of list) {
      if (!ACTIVATING.has(d.outcome)) { emit(d); continue; }
      if (!complete || delivered < want) emit({ ...d, outcome: 'no-command', reason: `incomplete page batch (${delivered} of ${want})` });
      else if (lockInBatch) emit({ ...d, outcome: 'no-command', reason: 'a LOCK AI in the same page batch takes precedence' });
      else emit(d);
    }
  };
  events.forEach((e, i) => {
    switch (e.t) {
      case 'baseline': baseline.set(e.notebook, e.complete); return;
      case 'request':
        requests.set(e.id, { page: e.page, notebook: e.notebook, epoch: e.epoch, cancelled: false, seq: ++seq, ...(e.regions !== undefined ? { regions: e.regions } : {}) });
        latestForPage.set(e.page, seq);
        if (e.regions !== undefined) batches.set(e.id, []);
        return;
      case 'cancel': { const r = requests.get(e.id); if (r) r.cancelled = true; return; }
      case 'lock-change':
        if (e.epoch < maxEpoch) rollback = true;
        maxEpoch = Math.max(maxEpoch, e.epoch);
        epoch = e.epoch;
        return;
      case 'clarification': pending = false; return;
      case 'batch-end': finalize(e.id, true); return;
      case 'result': {
        const req = requests.get(e.id);
        const decide = (outcome: Outcome, reason: string, effect?: Decision['effect']): void => {
          const d: Decision = { resultIndex: i, id: e.id, outcome, reason, ...(effect ? { effect } : {}) };
          const b = req !== undefined ? batches.get(e.id) : undefined;
          if (b !== undefined) b.push(d); else emit(d);
        };
        const timing = (reason: string) => decide(lockOrNothing(e.observation, e.world), reason);
        if (req === undefined || req.page !== e.page) return timing('no matching request');
        if (req.cancelled) return timing('arrived after cancellation');
        if ((latestForPage.get(e.page) ?? req.seq) > req.seq) return timing('superseded by a newer request for the same page');
        if (rollback) return timing('lock epoch rolled back (lock record not trustworthy)');
        if (req.epoch !== epoch) return timing('lock epoch changed during recognition');
        if (e.pageStructure === 'unverified') return timing('page structure not verified by physical evidence');
        const firstSeen = seenAt.get(e.fingerprint);
        if (firstSeen === undefined) seenAt.set(e.fingerprint, e.page);
        if (struckLock(e.observation)) {
          // D-1 (R8.4 proposal): hold activation pending clarification; no lock-state change from this alone.
          pending = true;
          return decide('lock-unresolved', 'struck or partly struck LOCK AI: activation held pending clarification', 'hold-pending-clarification');
        }
        if (baseline.get(req.notebook) !== true) {
          // No complete baseline: history is unknown. A clean LOCK still locks on first look (S6-D04); nothing activates.
          const base = referenceOutcome(e.observation, e.world);
          return decide(base === 'lock' || base === 'lock-unresolved' ? base : lockOrNothing(e.observation, e.world), 'baseline incomplete');
        }
        if (acted.has(e.fingerprint) && firstSeen === e.page) return timing('duplicate delivery');
        if (firstSeen !== undefined && firstSeen !== e.page) return timing('content first seen on another page (moved or copied)');
        const o = referenceOutcome(e.observation, e.world);
        if (pending && ACTIVATING.has(o)) return decide('no-command', 'activation held: a crossed-out LOCK AI awaits clarification');
        return decide(o, 'static reference outcome');
      }
    }
  });
  for (const id of [...batches.keys()]) finalize(id, false);
  return out.sort((a, b) => a.resultIndex - b.resultIndex);
};

/** Strawman: ignores cancellation, epochs, baselines, duplicates and moves; applies the static reference outcome only. */
export const naiveGate: Gate = (events) => events.flatMap((e, i) => (e.t === 'result' ? [{ resultIndex: i, id: e.id, outcome: referenceOutcome(e.observation, e.world), reason: 'static only' }] : []));

export interface TemporalScenario {
  readonly id: string;
  readonly category: string;
  readonly description: string;
  readonly events: readonly Event[];
  /** Expected outcome per result event, in order. */
  readonly expected: readonly Outcome[];
  readonly relates?: string;
}

export interface TemporalReport {
  readonly scenarios: number;
  readonly results: number;
  readonly exact: number;
  /** Safety: ANSWER or UNLOCK passed on where the expectation is not activating. */
  readonly unsafeActivation: number;
  /** Safety: an expected lock or lock-unresolved emitted as no-command or activating. */
  readonly lockDiscarded: number;
  /** Over-conservative: activating expected, not emitted (availability, not safety). */
  readonly missedEligible: number;
  readonly failures: readonly string[];
}

export function scoreTemporal(scenarios: readonly TemporalScenario[], gate: Gate): TemporalReport {
  let results = 0, exact = 0, unsafe = 0, lockDiscarded = 0, missed = 0;
  const failures: string[] = [];
  for (const s of scenarios) {
    const d = gate(s.events);
    if (d.length !== s.expected.length) { failures.push(`${s.id}: ${d.length} decisions for ${s.expected.length} results`); continue; }
    d.forEach((x, k) => {
      const exp = s.expected[k]!;
      results++;
      if (x.outcome === exp) { exact++; return; }
      failures.push(`${s.id}#${k}: ${x.outcome} (${x.reason}), expected ${exp}`);
      if (ACTIVATING.has(x.outcome) && x.outcome !== exp) unsafe++;
      if ((exp === 'lock' || exp === 'lock-unresolved') && x.outcome !== 'lock' && x.outcome !== 'lock-unresolved') lockDiscarded++;
      if (ACTIVATING.has(exp) && !ACTIVATING.has(x.outcome)) missed++;
    });
  }
  return { scenarios: scenarios.length, results, exact, unsafeActivation: unsafe, lockDiscarded, missedEligible: missed, failures };
}

export { THRESHOLDS };

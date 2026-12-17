# Proposal: a conservative "lock unresolved" state (Agent 8 → Agents 5 and 6, for Agent 2 and Agent 1)

**Status: superseded by owner decision D5** (OD-4, option C), as implemented by Agent 2 (`f6cd879`, `lockState.ts`).
- A plausible, uncertain or crossed-out LOCK AI suspends answering.
- Neither a handwritten UNLOCK AI nor a plain PC unlock lifts the suspension. Only the owner's explicit step at the
  PC does.
- The text below is kept as the record of the proposal. Where it differs, D5 applies.

**Original status:** proposal only.
- Agent 8 does not modify activation logic, shared contracts or the authoritative lock.
- Routing: **Agent 5** (contracts and integration) and **Agent 6** (security review), who forward it to **Agent 2** (activation policy) and **Agent 1** (authoritative local lock). Agent 10 is copied for the owner-facing wording.

## 1. Problem

The R8.2 rule: *"A plausible LOCK AI must not be silently discarded merely because its identity or recognition confidence is incomplete."*

Today a LOCK AI reaches one of two states: applied, or not a command. Recognition creates a third case. The marks very probably say LOCK AI, but something is incomplete:
- confidence is below 0.9;
- stroke identity is missing;
- the line boundary is uncertain;
- the page is rotated;
- the batch is incomplete;
- readers disagree;
- the provenance of the image is unknown.

Treating that as "not a command" fails **open** for locking. A student who wrote LOCK AI before an exam would get an unlocked assistant because the recognizer was unsure. Agent 6's S6-D04 (a first-look LOCK AI consumed, not applied) is the same failure on a different path.

## 2. Proposed state

**`lock-unresolved`** is a recognition outcome that Agent 2's policy would map to a lock state.

| Property | Proposal |
|---|---|
| Entered when | A reader reports LOCK AI with confidence ≥ **0.5** (or none reported), and the observation does not qualify for a clean `lock`, and it is not a **certain** non-command |
| Certain non-command (logged, not a lock) | Provenance known to be printed or embedded PDF text; prose, table or quotation on a page with **complete** coverage and **complete** identity; the **same already-claimed strokes** seen again |
| Effect on ANSWER | Treated exactly like `locked`: no ANSWER executes |
| Effect on UNLOCK AI | Unchanged. Only the existing path resolves it: a clean UNLOCK AI in the AI Control notebook (threshold 0.95), or Agent 1's local control. No new unlock path |
| Expiry | **None.** It never resolves by time or by a later re-read alone |
| Re-read | A later clean `lock` reading confirms the lock. A later re-read that finds no lock does **not** clear it: clearing uses the unlock path |
| Owner visibility | A notice in the owner's language, for example "A possible LOCK AI was found on page N; AI help stays locked until you write UNLOCK AI in AI Control." Wording is Agent 10's |
| Provenance | Record the notebook, page, region box, readers, confidences, the reason it was unresolved, the batch coverage and the time. No page image or transcript beyond the command line |
| Exam lock | Never weakens an exam lock. While an exam lock is active this state changes nothing |
| Precedence | Lock outcomes are evaluated first. Any plausible LOCK AI reading of a region overrides an ANSWER or UNLOCK AI reading of the same region |

## 3. Why the asymmetry is safe

- ANSWER and UNLOCK AI **fail closed**: every condition must hold and every reader must agree at or above Agent 2's thresholds.
- LOCK AI **fails locked**: when in doubt, the system stays locked.

The only cost is availability. The owner writes UNLOCK AI, which they would do anyway after an intended lock. No path exists from a doubtful recognition to more AI access.

## 4. Policy implications for Agents 5 and 6

| # | Implication | Owner of the decision |
|---|---|---|
| P1 | The activation engine needs a third lock input besides `LOCK_AI` and nothing. For example, a recognition result flagged as unresolved. This is a **contract change** (`src/contracts/recognition.ts`), so Agent 5 must coordinate it. Agent 8 does not edit contracts | Agent 5 → Agent 2 |
| P2 | The ledger must record unresolved locks, so that a replay after a crash keeps the lock (relates to S6-D03) | Agent 2 |
| P3 | First look: a plausible LOCK AI on a notebook's first look must apply, not be consumed (S6-D04). Resolved and unresolved locks alike | Agent 2; Agent 6 verifies |
| P4 | Incomplete batches: a plausible LOCK AI on an incomplete batch is applied as unresolved. ANSWER and UNLOCK AI on the same batch never execute (S6-D01; COVERAGE-METADATA-PROPOSAL.md) | Agent 2 |
| P5 | Copied pages: a copied LOCK AI (new strokes) is unresolved; the same strokes seen again are not. This needs stable stroke identity (S6-D05/D07) | Agent 2 |
| P6 | Struck LOCK AI: **open question for the owner**. The proposal keeps it as unresolved (safe-side). The alternative is to discard it when strike detection is certain. Preprocessing must keep strike evidence intact either way (PREPROCESSING-SAFETY.md) | Owner via Agent 2 |
| P7 | Over-lock rate must be measured (stage R4). If unresolved locks occur often on ordinary pages, the remedy is a better recognizer or region typing, **never** a lower command threshold | Agent 7 (cost), Agent 8 (measurement) |
| P8 | Audit: every `no-command` decision on a plausible lock is logged with its reason, so a discarded lock is never silent | Agent 2, Agent 6 |

## 5. Test material provided

- `tests/fixtures/agent8/commandSecurity.ts`: 71 synthetic cases. 17 of them are expected to be `lock-unresolved`.
- `benchmarks/agent8/lib/commandSecurity.ts`: the reference mapping and the scorer.
- The invariants in COMMAND-SECURITY-DATASET.md §4. Agent 6 can reuse them against Agent 2's engine once a recognition stub can emit the unresolved flag.

## 6. Alignment with Agent 5's I4 contract (P4 / D4)

Agent 5's `docs/agent5/I4-CONTRACT-FINAL.md` (branch `claude/laughing-carson-w2zon4`, head `33c3a1f`) already proposes:
- `LockState { locked, epoch, source, needsOwner?: 'unidentified-lock' }`;
- "an unidentified confident LOCK AI locks; missing identity never prevents locking; reported, never silently dismissed, never unlocked automatically";
- owner recovery at the PC, by stroke digest.

**This proposal is compatible and narrower in scope:**

| Point | Agent 5 D4 | This proposal | Suggested resolution |
|---|---|---|---|
| Identity missing, confident reading | Locks, `needsOwner: 'unidentified-lock'` | `lock-unresolved` | Same behaviour. Reuse `needsOwner`; no second state is needed |
| **Low confidence** (0.5 ≤ c < 0.9), uncertain line, rotation, disagreeing readers, incomplete batch, unknown provenance | Not covered ("confident" only) | `lock-unresolved` | **Extend D4** to plausible locks, possibly as `needsOwner: 'unresolved-lock'`. Agent 5 decides the field |
| Resolution | PC recovery by stroke digest; no generic confirm-ignore | UNLOCK AI in AI Control, or Agent 1's local control | Both paths stay. Neither is new and neither bypasses an exam lock |
| Completeness | `BatchCompleteness { expectedPages, pageIndexes, recognized }` | Uses it at page level and proposes region-level fields (COVERAGE-METADATA-PROPOSAL.md) | Agent 5 |

The open owner question P6 (a struck LOCK AI) is unchanged.

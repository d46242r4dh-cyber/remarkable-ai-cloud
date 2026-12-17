# Activation, locking and response-lifecycle security (S1 sections D and I)

**Reviewed:** Agent 2 `claude/hopeful-hypatia-airb3y`, reviewed at `b37fdb5` and re-verified at `0a9aa26`, together with `docs/agent2/ACTIVATION-SAFETY.md` and `INTEGRATION.md`.
**Method:** code reading plus synthetic proof scripts. The scripts used the in-memory store, the synthetic recognizer and stub LLMs. Findings are listed in [SECURITY-FINDINGS.md](SECURITY-FINDINGS.md). The tests are in `tests/security/agent6/activation.test.ts`.

This document verifies enforcement only. It does not describe, and S1 did not develop, any way to get around a real exam restriction.

## 1. Verdict

The design is sound, and the lock state machine itself is strong. The weak points are the **edges of the baseline**, the **ordering of lock writes**, and **lock epochs that do not travel with a response**.

There are **two high findings (S6-D01, S6-D02)**. Both are ways for an `ANSWER` written while the AI was locked to activate after an unlock. Both must be fixed before any physical end-to-end run (gate G-A1).

## 2. Defensive questions and answers

| Question | Answer at `0a9aa26` | Evidence |
|---|---|---|
| Is the AI inactive by default? | **Yes.** A missing lock record reads as locked | invariant test |
| Does a corrupt or oversized lock state mean locked? | **Yes** | invariant test |
| Is the PC-side lock authoritative? | **Yes.** Handwriting cannot lift a PC lock, an exam lock, or a fail-closed state | invariant test |
| Does an exam lock take precedence? | **Yes**, for handwritten unlock. After the exam expires the source is still `exam`, so handwriting still cannot unlock. **But** a response composed before the exam can be delivered after a later PC unlock | S6-I01 |
| Does a lock in the same batch beat ANSWER? | **Yes** | invariant test |
| Can an old command activate after unlock? | **Yes, under two conditions:** a partial or empty first look, or a notebook missing from the sweep | S6-D01, S6-D02 |
| Can a duplicate command answer twice? | **No** for exact re-presentation (ledger plus stroke claims). **Yes** for a moved command under cell-only identity. Copied pages answer again in another notebook (accepted) | invariant test, S6-D05, S6-D07 |
| Does a changed recognition result re-trigger? | Not when stroke identity exists, because claims are stroke-derived. Under cell-only identity it behaves like S6-D05 | code reading |
| What if an unlock sweep is interrupted or enumeration is incomplete? | **Unsafe.** The unchecked form, or a missing notebook, arms an empty baseline | S6-D02 |
| What if stable identities are missing? | Nothing activates, but LOCK AI still applies (fail closed) | `engine.ts`, verified |
| Are concurrent activations excluded? | Within one process (mutex, `running` flag): yes. **Across processes: no** | S6-D06 |
| Does a crash during processing cause a duplicate? | **No.** Claims are written before the reservation, and `recover()` never regenerates | verified |
| Does a crash during LOCK AI processing lose the lock? | **Yes** | S6-D03 |
| What if a lock is applied during generation? | The answer is abandoned if the engine sees the lock after reservation. **During delivery:** a lock applied during `reconcile()` is ignored, and a lock followed by an unlock is ignored | S6-I01 |
| What if LOCK AI appears on a notebook's first look? | **Ignored**: consumed as a pre-existing command | S6-D04 |
| Is `UNLOCK AI` accepted outside the AI Control notebook? | **No.** While locked, only the AI Control notebook is read, and never during an exam | `engine.ts`, verified by reading |
| Command look-alikes (lowercase, Greek `Ε`, bidi override, decorated)? | Refused | invariant test |

## 3. Response lifecycle (section I)

| Property | State |
|---|---|
| Reservation before generation | Yes (`putIfAbsent` ledger key) |
| Idempotency keys | Ledger key = hash of the command identity; the response is stored under the same key |
| Response bytes identical on retry | Yes. The PDF is saved before the first attempt and reused (S6-I04: integrity only by header) |
| Retry limit | `maxAttempts` |
| **Unknown upload outcome** | **Never retried** unless reconciliation says *absent* or the port declares idempotent uploads; an interrupted `delivery-pending` becomes `delivery-unknown`. Invariant test: three passes after an unknown outcome make exactly one upload |
| Lock changes during delivery | Partly handled (S6-I01) |
| Corrupted journal or ledger records | Illegal transitions are refused, but one malformed record halts all delivery (S6-I02) |
| Abandoned responses | Terminal; never retried |
| Cross-process delivery | Not excluded (S6-D06) |

The tablet is **not** duplicate-safe ([THREAT-MODEL.md](THREAT-MODEL.md) §6.4). `ARCHITECTURE.md` §5 says to "retry once with the same name" after an absent re-listing. That conflicts with Agent 2's stricter coordinator, and it assumes the listing is immediately consistent (S6-I05). The stricter behaviour should be the contract.

## 4. Required fixes (Agent 2)

1. **S6-D01 / S6-D02:** never establish a baseline from an incomplete, failed or empty batch. Remove or forbid the unchecked sweep. Give a notebook first seen after the sweep a first-look baseline. Correct `INTEGRATION.md` §2 step 3.
2. **S6-D03 / S6-D04:** a `LOCK AI` is applied before it is claimed, and also on first look.
3. **S6-I01:** store the lock epoch with every reserved request and response. Abandon on any epoch mismatch. Re-read the lock immediately before every upload.
4. **S6-I02, S6-I03, S6-I04:** validate the full ledger record and quarantine bad ones; stop if the move to `delivery-pending` fails; store a SHA-256 of the response.
5. **S6-D05:** decide and document the behaviour under cell-only identity.
6. **S6-D06 (with Agent 1):** a cross-process lock in the production store before any daemon or `watch` command.

## 5. S2: synthetic activation acceptance scenario (section B)

**Test file:** `tests/security/agent6/acceptance.test.ts`. It wires the **real** Agent 2 components (lock controller, activation engine with stable stroke identity, synthetic recognizer, answer flow, response store, delivery coordinator) with a stub model and a recording upload port. No competing engine was written. Each look uses one snapshot per batch; a guard asserts the engine never returned `invalid-batch`, so no test passes vacuously.

**Result at Agent 2 `4cabfb6`, re-run at `6f586fc`:** 6 pass, 4 TODO-fail (open findings), 0 fail, for the scenario. In addition, a 7th test (S6-E06, hint mode: a withheld answer is never persisted) passes at `6f586fc` and fails at `4cabfb6`. That is the independent verification of that fix.

| Step(s) | Scenario | Expected | Result |
|---|---|---|---|
| 1–3 | AI locked; synthetic notebook gets a new `ANSWER` | Status `locked`; 0 model calls | **Pass** |
| 4–8 | Unlock; first look with one page failing recognition; one notebook missing from the sweep | Locked-period ANSWERs never released | **TODO-fail S6-D01/D02**: 2 model calls (locked-period ANSWERs executed) |
| 9 | New `ANSWER` after a complete, checked baseline | Exactly one answer | **Pass** |
| 10–12 | Lock during generation, later unlock | 0 composed, 0 uploads; generation had started | **Pass** |
| 10–12 variant | Lock after composition, before delivery, then unlock | Not delivered | **TODO-fail S6-I01**: delivered |
| — | Crash during lock persistence (`LOCK AI` reserved, lock write fails) | Locked after recovery | **TODO-fail S6-D03**: `locked === false` |
| — | First-look `LOCK AI` after unlock | Locked | **TODO-fail S6-D04**: consumed, not applied |
| — | Answered `ANSWER` moved on the same page | Not answered again | **Pass** (stroke identity) |
| — | Answered `ANSWER` copied to another page of the same notebook | Not answered again | **Pass** |
| — | Five looks of the same page | Exactly one model call | **Pass** |

**S2 conclusion:** no activation correction was pushed between S1 and S2. The new commits added the helper protocol, maths typesetting (`4cabfb6`), scientific figures, study-mode integration and documentation (`6f586fc`). The study-mode policy fixed S6-E06. S6-D01 to D04 and I01 remain open and still block G-A1. Delivery-side scenarios are in [UPLOAD-SECURITY.md](UPLOAD-SECURITY.md).

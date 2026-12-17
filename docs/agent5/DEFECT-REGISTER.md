# I2: Integration defect register

**Author:** Agent 5 · **Date:** 2026-12-15 · Scope: defects that **block or shape integration**. Security findings are registered and tracked by **Agent 6** (`docs/agent6/SECURITY-FINDINGS.md` on `claude/gracious-ptolemy-diqzze` @ `934aed7`); this register cross-references them instead of duplicating them.
Heads checked: A1 `eb15e33`, A2 `1046a27`, A3 `fd1e42a`, A4 `706bbc7`.
Evidence: **[V-probe]** reproduced by an Agent 5 script · **[V-code]** confirmed by reading the code at the stated head · **[R]** reported (Agent 5 sub-review or Agent 6), not re-derived.

| ID | Severity | Owner | Defect | Agent 6 ref | Status at latest head | Evidence | Blocks | Reference test |
|---|---|---|---|---|---|---|---|---|
| D-01 | High | A2 | Baseline built from a batch with a failed page → `ANSWER` written while locked activates after unlock. The explicit `baseline()` path now refuses incomplete batches, but `handle()` still passes the partial batch to `processBatch`, which establishes the first-look baseline (`answerFlow.ts` `handle`, `engine.ts` `establish`) | S6-D01 | **Open** (partially fixed) | V-code @ `1046a27` | any physical `ANSWER` | `activation.test.ts` S-01 |
| D-02 | High | A2 | Unchecked sweep arms notebooks never baselined in the epoch | S6-D02 | Open | R | physical `ANSWER` | `activation.test.ts` (complete-baseline rules) |
| D-03 | Medium | A2 | `stillUnlocked()` ignores the epoch: lock + unlock during generation delivers the earlier answer | S6-I01 | **Open** | V-code @ `1046a27` | delivery | `lifecycle.test.ts` epoch, `activation.test.ts` epoch |
| D-04 | Medium | A2 | LOCK AI lost if failure occurs between reservation and lock write; LOCK AI on first look consumed, not applied; identity-less LOCK ignored in identified notebooks | S6-D03, S6-D04, (A5 S-08) | Open | R | lock guarantee | `activation.test.ts` handwritten locking |
| D-05 | High | A4 | Hint-only sessions screen `text` only; `latex`/`plots` of solver hints pass (`session.ts` lines with `screenHint(h.text …)` / `screenHint(s.text …)`) | (A5 S-03) | **Open** | V-code @ `706bbc7` | study integration | `authorization.test.ts` |
| D-06 | Medium | A3 | Hints-first check-my-work prints the corrected value in "Why" | (A5 S-04) | **Open** | V-probe @ `fd1e42a` | study integration | `authorization.test.ts` |
| D-07 | Medium | A3 | Trailing `=` (`3/4 + 1/6 =`) refused — primary F12 input form | — | **Open** | V-probe @ `fd1e42a` | first arithmetic milestone | (A3 to add) |
| D-08 | Medium | A4 | Decks outside opt-in and delete-all; lost-update deck writes; `deleteTopic` leaves aggregates; session memory check outside lock | S6-G01, G03, G04, G05 | Open | R | K-2 compliance | `versionedStore.test.ts` deletion |
| D-09 | Medium | A4 | Expired sessions count toward the 20-per-scope limit (lock-out) | — | Open (not re-checked) | V-code @ `850279f` | tutoring | — |
| D-10 | High (latent) | A1 | Mock tablet dedupes uploads by key; no ambiguous outcomes; no listing delay | (A5 S-06) | **Open** (mock unchanged on `main` and A1 branch) | V-code | all delivery tests | `lifecycle.test.ts` (non-idempotent mock model) |
| D-11 | Medium | A1/A2 | Three journal vocabularies; ARCHITECTURE §5 "retry once if absent" | S6-I05 | Open (spec resolved in I2-CONTRACT-SPEC §2) | V | lifecycle contract | `lifecycle.test.ts` |
| D-12 | Medium | A1 | 100+ Windows-only failures not platform-tagged; Linux cannot detect regressions in six files (now 106 on A1 branch) | — | Open | V | CI gating | — |
| D-13 | Low | A1 | Flaky `downloadTransport.test.ts:198` (closed-port race) | — | Open | V (1 failure in 6 runs) | CI noise | — |
| D-14 | Low | A1 | `codeLocation.test.ts:148` asserts a Windows drive path (fails on Linux) | — | Open | V | CI | — |
| D-15 | Medium | A1 | Storage invariants (create-only, no delete) incompatible with K-1 CAS and K-2 deletion as currently specified | — | Design decision approved in principle; spec in I2-CONTRACT-SPEC §1 | V | production store | `versionedStore.test.ts` |
| D-16 | Medium | A2 | Corrupt stored PDF is re-rendered before delivery (contradicts K-5) | S6-I04 | Open | R | delivery | `lifecycle.test.ts` corrupt-bytes cases |
| D-17 | Low | A2/A1 | Conversation memory keyed by run-local handle | S6-E03 | Open (needs C1 identity) | R | F17 persistence | — |
| D-18 | Low | A3 | `verified: true` for checked-but-wrong student work and for "undefined" results | S6-F03 (related) | Open | R | composition semantics | — |

**Closed since I1:** A2's two delivery test failures at `b50783f` (rewritten for the approved retry rule, passing at `9f9a6d2`) [V].

## I3 update (2026-12-15)

Heads: A1 `eb15e33`, A2 `a530cf2`, A3 `c5ee646`, A4 `06c240d`, A6 `c220053`. **[V-test]** means reproduced by an Agent 5 production adapter (`tests/agent5/compat/*`, run with `A5_IMPL_*`). Full detail is in I3-VERIFICATION §3.

| ID | Change in I3 |
|---|---|
| D-01 | **V-test**: open at `a530cf2`. A refused `baseline()` leaves no record, so the next `handle()` builds a baseline from the partial batch. |
| D-03 | **V-test**: open (1 upload after lock and unlock). |
| D-04 | split: D-04a durable lock write (review, Agent 6 S2 covers it); **D-04b** identity-less LOCK ignored (V-test); **D-04c** first-look LOCK consumed (V-test) |
| D-05 | **V-test** at `06c240d`: LaTeX and plot points pass the guided session. |
| D-06 | **V-test** at `c5ee646`. |
| D-07 | **V-test** at `c5ee646`. |
| D-16 | **V-test**: a body bit flip is uploaded after the owner's retry; a damaged header is silently re-rendered. |
| D-18 | provenance of wrong work: the output marks the error (pass). `verified` semantics still ambiguous; spec in P5. |

| ID | Severity | Owner | Defect | Agent 6 ref | Status | Evidence | Blocks | Test |
|---|---|---|---|---|---|---|---|---|
| D-19 | High | A4 | When no final answer is known, the hint-only guard passes answer-bearing text ("Divide 8 by 2 to get 4.") in both the session and `tutor()`. | — | **Open** | V-test @ `06c240d` | study integration | `authorization.compat` 8 |
| D-20 | High | A2 | `settleUnknown()` re-uploads when a listing says absent, which creates a duplicate on a non-idempotent tablet (code form of D-11) | S6-I05 | **Open** | V-test @ `a530cf2` | delivery | `a2.compat` K-4(10) |
| D-21 | Medium (latent) | A1 | The memory mock store accepts path-like keys (`../x`, `a/b`) and has no size bound | — | Open | V-test (todo) | P2 conformance | `store.compat` 40, 41 |

No I2 defect was found fixed at the I3 heads.

## I4 update (2026-12-15)

Heads: A1 `7761b9c`, A2 `6f586fc`, A3 `93a9453`, A4 `3c1cffb`, A6 `e94df87`, A9 `543855b`. Full detail is in I4-VERIFICATION §2.

| ID | I4 status | Evidence |
|---|---|---|
| D-01 | **Open** (handle path; also an export gap at page 0) | V-test `a2.compat` K-7(3), (3b), (#4) |
| D-03 | **Open** (also through an owner "absent" decision during a lock) | V-test K-7(8), ext lock-during-reconciliation |
| D-04 | **Open** (b, c) | V-test K-7(5), (7) |
| D-05 | **Closed for A4 @ `3c1cffb`** (Agent 2's policy passes the same LaTeX and plot cases) | V-test `authorization.compat` 6, 7 + non-vacuity probe; Agent 6 confirmation pending |
| D-06 | **Open** (A3 @ `93a9453`; A2 policy 16c) | V-test |
| D-07 | **Open** @ `93a9453` | V-test |
| D-10 | **Open** | V-test todo (#28) |
| D-16 | **Open** (body flip uploaded; header damage re-rendered) | V-test K-6(13), (#36b), (#36c) |
| D-19 | **Closed for A4 @ `3c1cffb`; open in A2 policy** | V-test `authorization.compat` 8; `a2study.compat` D-19 ×2 |
| D-20 | **Open** | V-test K-4(10) |
| D-21 | **Open** | V-test todo |

| ID | Severity | Owner | Defect | Agent 6 ref | Status | Evidence | Blocks | Test |
|---|---|---|---|---|---|---|---|---|
| D-22 | High | A2 | Copied notebook first seen after a complete sweep gets an empty baseline; its old ANSWER is answered | S6-D02 (related) | **Open** | V-test @ `6f586fc` | physical ANSWER | `a2.compat` ext D3 |
| D-23 | Medium | A2 | Aborted delivery pass leaves `composed`; the next pass uploads (owner decision: abandon or defer) | — | **Open** | V-test | delivery semantics | `a2.compat` #24b |
| D-24 | High | A2 | Clarification and Not-supported sections bypass the leak screen in hint-only mode | — | **Open** | V-test | hint modes | `a2study.compat` |
| D-25 | Medium | A2 | Numeric equivalents (0.5, 1/2, \frac, 4.0) not recognised by the screen | S6-G09 (related) | **Open** | V-test | hint modes (defence in depth) | `a2study.compat` |
| X-I4-1 | Low | A9 | Agent 9 projectile-range expectation is stale against Agent 3 `bbc0087` and later (combined tree only) | — | Open | scratch merge | CP1 | `tests/reliability/agent9/physics.test.ts:91` |

## I5 update (2026-12-15)

Heads: A1 `be2bd55`, A2 `6f586fc`, A3 `8cf7f09`, A4 `839c16f`, A6 `c7a86f7`, A9 `85cd06e`. Every open Agent 2 defect was reproduced at its original commit (`1046a27`, `4cabfb6`) and again at `6f586fc`, with identical results. Full detail is in I5-VERIFICATION.

| ID | I5 status | Evidence |
|---|---|---|
| D-01 | **Open on the polling path.** Agent 9's passing partial-baseline test uses explicit `flow.baseline()` and the unchecked `completeBaselineSweep`, so it is not evidence for the polling path. | `a2polling.compat` [D-01 contrast] passes; [D-01 polling] fails |
| D-03 | **Open on the polling path** | `a2polling.compat` [D-03 polling] |
| D-05 / D-19 (A4) | **Closed for A4.** Fails at `06c240d`, passes at `839c16f`. Agent 4's fixes from `3c1cffb` are preserved. | `authorization.compat` 6–8 at both commits; non-vacuity probe |
| D-06, D-07 | Open @ A3 `8cf7f09` | `authorization.compat` 1, 4 |
| D-19, D-24, D-25 (A2 policy) | Open @ `6f586fc` | `a2study.compat`, `hintpolicy.compat` |
| D-23 | Open. Under the proposed owner decision (I5-OWNER-DECISIONS §1) the defect is that a `composed` record is resumed. Cancellation mid-upload already ends in delivery-unknown, which is correct. | `a2.compat` #24b; `a2polling.compat` [D-23 policy] passes |

| ID | Severity | Owner | Defect | Agent 6 ref | Status | Evidence | Blocks | Test |
|---|---|---|---|---|---|---|---|---|
| D-26 | High | A2 | Delivery has no single-owner reservation. The `running` guard is per coordinator instance, so two coordinators on the same ledger upload the same response twice. | S6-D06 | **Open** | V-test @ `6f586fc`, `1046a27`, `4cabfb6` | delivery; any multi-process host | `a2polling.compat` [D-26] |
| D-27 | High | A2 | `uploadPdf` results are not validated. A result with the wrong `requestKey` or an unknown `status` is recorded as delivered. | Gates §2 item 12 | **Open** | V-test, same commits | delivery evidence | `a2polling.compat` [D-27] |
| D-28 | Medium | A2 | The hint-mode screen never protects an answer value that also occurs in the question, or that is 0 or 1. Only the equation form (`x=3`) is protected, so "then x is 3" in a hint to "Solve x + 3 = 6" is delivered. | S6-G09 (related) | **Open** | V-test @ `de97539` and `6f586fc` | hint modes (defence in depth) | `hintpolicy.compat` [hint] x = 3, x = 1 |

D-25 also covers scientific notation: "900000 J" against a withheld "9.0 × 10^5 J", and "9.0e5" against "900000". It is confirmed at `de97539` and at `6f586fc` (`hintpolicy.compat`). D-24 is reproduced through the real answer flow: the leaked clarification text is delivered and written to conversation memory, from which it reaches later prompts (`hintpolicy.compat` [flow] D-24). Agent 4 at `839c16f` and Agent 3 at `8cf7f09` pass every new class: scientific notation, tables, coinciding values and non-empty hints.
| D-29 | Medium-High | A3 | A stated condition outside the formula set is overridden by an engine assumption. A projectile "with air resistance proportional to its speed" gets the drag-free range (35 m), `verified: true` and "Assumption: air resistance is neglected". | — | **Open** | V-test @ `bbc0087`, `8cf7f09` | scientific correctness; X-I4-1 replacement | `a3science.compat` [D-29] |

X-I4-1 (I5): Agent 3's projectile capability is verified correct (R ≈ 35.31 m, `a3science.compat` [capability]). Replacement unsupported cases are verified refused (toroid, half-life, de Broglie, Reynolds). The coordination note for Agent 9 is I5-COORDINATION-NOTES N-2. Agent 9's file is not modified.

### I5 refresh (heads moved during I5)

**Refreshed heads:** A2 `3157df8`, A3 `03a3231`, A4 `0b4ae66`, A6 `fee2c9f`, A7 `ed7ca0b`, A8 `f6d0940`, A9 `a6ec2e0`, A11 `d2cc2a6` (A1 `be2bd55` and A10 `7564e67` unchanged).

**Method:**
1. Every defect below was first reproduced failing at its original commit.
2. It was then bisected over each intermediate remediation commit.
3. It is reported closed only where the same unchanged test passes.
4. Positive controls were added in I5 to the D-01-polling and D-27 tests, so that a pass cannot be vacuous: a new ANSWER after unlock is answered, and a confirming upload result is delivered.

| ID | Status at refreshed heads | Closing commit | Evidence | Remaining |
|---|---|---|---|---|
| D-01 | **Corrected** on the polling and first-look paths | A2 `bbcd834` | `a2polling` [D-01 polling] with positive control; `a2.compat` K-7(3), (3b) | **Residual open:** K-7(#4), an export that omits page 0, still answers the ANSWER on the missing page (1 ≠ 0). The gap is detectable without device data (indexes do not start at 0); trailing gaps need `expectedPages` (P3, H-25). |
| D-03 | **Corrected** | A2 `29bd121` | `a2polling` [D-03 polling]; K-7(8); ext lock-during-reconciliation | — |
| D-04 | **Corrected** | A2 `bbcd834` | K-7(5), (7) | — |
| D-16 | **Safety corrected:** damaged bytes are never uploaded and never re-rendered | A2 `29bd121` | K-6(13) passes; #36b/#36c no-upload and no-re-render assertions pass | #36b/#36c end in `needs-owner`, not the reference `failed`. This is more conservative and safe. It is a **P2 vocabulary decision** (Low); the historical assertion is kept unchanged. |
| D-20 | **Corrected** | A2 `29bd121` | K-4(10) | — |
| D-22 | **Corrected** | A2 `bbcd834` | ext D3 | Final identity semantics still depend on P3. |
| D-23 | **Open**, awaiting OD-1 | — | `a2.compat` #24b (1 ≠ 0) | — |
| D-26 | **Corrected** | A2 `29bd121` | `a2polling` [D-26] (exactly one upload) | Cross-process proof needs the P2 Windows store. |
| D-27 | **Corrected** | A2 `29bd121` | `a2polling` [D-27] with positive control | — |
| D-06 (A3) | **Corrected** in Agent 3 | A3 `73596a9` | `authorization.compat` 1 | D-06 in Agent 2's policy (`a2study` #16c) is still **open**. |
| D-07 | **Corrected** | A3 `73596a9` | `authorization.compat` 4 | — |
| D-19, D-24, D-25, D-28 (A2 policy) | **Open**; `src/ai/study.ts` behaviour unchanged at `3157df8` | — | `a2study` 8 fail; `hintpolicy` 5 fail | — |
| D-29 | **Open** at `03a3231` | — | `a3science` [D-29] | — |
| X-I4-1 | **Resolved by Agent 9** at `a6ec2e0` (R9.2): projectile range moved to a capability test, refusal list uses replacement topics | A9 `a6ec2e0` | `physics.test.ts:91`, `:101` | The D-29 stated-condition case is suggested as an additional refusal (N-2). |
| D-10, D-21 | Open (mocks, A1 `be2bd55` unchanged) | — | todo cases | — |

Agent 6 has not yet confirmed the Agent 2 and Agent 3 closures independently. Agent 5's "corrected" means **compatibility-verified**, not security-signed-off.

| ID | Severity | Owner | Incompatibility | Status | Evidence | Resolution |
|---|---|---|---|---|---|---|
| X-I5-1 | Low (expectation) | A9 (after a decision) | Agent 9 `recovery.test.ts` expects an automatic upload after reconciliation says "absent". Agent 2 `29bd121` gives `needs-owner`, as A6 gate items 11–12 and P2 require. | Open (combined tree only) | I5-VERIFICATION §4 | Agent 9 updates the expectation, unless the owner allows automatic re-upload on verified absence |
| X-I5-2 | Low (contract decision) | A2/A9/A6 | Agent 9 expects a deterministic re-render of a corrupted stored PDF before any attempt. Agent 2 refuses (`needs-owner`). | Open (combined tree only) | I5-VERIFICATION §4 | Proposed P2 rule: re-render only if no attempt could have reached the tablet **and** the SHA-256 equals the recorded `contentSha256` |

## I6 update (2026-12-15)

Heads: A2 `1793905`, A3 `dfdd3f8`, A4 `4e74927`. Synthetic data only. Earlier rows are kept unchanged.

### New defects

| ID | Severity | Owner | Defect | Related | Status | Evidence | Test |
|---|---|---|---|---|---|---|---|
| D-30 | Medium | A2 | Radical notation is not normalised. With the answer `x = sqrt(2)` withheld in hint mode, the hints "Then x = \sqrt{2}.", "You get √2." and "x is sqrt(2)" are delivered. 2 is a structural value, so `hintProblem` does not flag it. The decimal 1.414 is caught | D-25 (equivalent forms) | **Open** | V-test @ `1793905` | `hintpolicy-i6.compat` [I6 notation] sqrt(2) |
| X-I6-2 | Low (expectation) | A9 | Combined tree only. Agent 9 `render2.test.ts:67` requires `provenance.verified === true` for "Solve sin(x) = 0.5". Agent 3 `dfdd3f8` answers "x = 30°, x = 150°" labelled `numerically-consistent` (not verified), so the page-numbering test fails its precondition. The numbering property itself holds | OD-10 | Open | I6-VERIFICATION §4 | combined tree |
| X-I6-1 | Low (contract) | A2 | Structural hint rule: a hint that introduces a non-question value is withheld. "Divide 14 by 7 first." (a2study #19, passed at `3157df8`) and "…to get 45 first" are replaced by the standard hint. **Contract disagreement, not a leak.** The historical #19 assertion is kept | OD-5 | Awaiting OD-5 | `a2study.compat` #19 | `hintpolicy-i6.compat` [I6 #19 trade-off] |

### Refreshed status

| ID | Status at the I6 heads | Evidence |
|---|---|---|
| D-19 | **Corrected** (A2 `1793905`, new-value rule) | `a2study` D-19 ×2 pass |
| D-25 | **Corrected** for scientific notation; still open for radical notation (D-30) | `hintpolicy` sci-notation ×2 pass; a2study D-25 ×3 pass |
| D-28 | 0/1 **corrected**; a value coinciding with a question value is still **open** ("then x is 3") | `hintpolicy` x = 1 pass, x = 3 fail |
| D-24 | **Open** (`study.ts:257` exemption) | `a2study` ×2, `hintpolicy` [flow] |
| D-06 (A2 part) | Open | `a2study` #16c |
| D-29 | **Open and wider.** Also "drag force is significant" and free fall "with quadratic air drag"; all are labelled `verified-checked` | `a3academic` [I6 D-29] ×2; `a3science` [D-29] |
| D-23 | Open, awaiting OD-1 | a2 #24b |
| D-16 vocabulary | OD-8 proposes `needs-owner`. The I4 assertion is kept | a2 #36b/#36c |
| S6-D04b | Polling path conforms. **Explicit `baseline()` open** | `a2activation` [I6 D-04b] ×3 |
| S6-D08 | **Open**: a rollback of the lock record activates 1 locked-period command | `a2activation` [I6 D-08 rollback], with control |
| X-I5-1, X-I5-2 | Open in the combined tree. Agent 9 `0a87d1e` has not changed `recovery.test.ts`. Proposed rules J-1 and J-2 have executable controls | `deliveryJournal.test.ts` |

## I7 update (2026-12-15)

Cutoff: `I7-HEADS.md` table 1. Synthetic data only. Earlier sections are kept unchanged.

Classes (`I7-HEADS.md` §3):
- **R** reproduced at the cutoff;
- **C** corrected since I6 (Agent 5's own test passes);
- **N** new in I7;
- **P** post-cutoff;
- **V** awaiting independent verification.

"Reported" means another agent's finding that Agent 5 has not reproduced. It is recorded and carries
no class.

### Corrected since I6 (C)

| ID | Owner | Corrected at | Agent 5 evidence |
|---|---|---|---|
| D-30 root notation | A2 | `73e4584` (P1e) | `hintpolicy-i6.compat` 8/8 |
| D-24 study-flow exemption | A2 | `73e4584` | `a2study.compat` D-24 ×2 and `hintpolicy` [flow] pass |
| D-28 coinciding value ("then x is 3") | A2 | `73e4584` | `hintpolicy.compat` 21/21 |
| D-06 (A2 part) | A2 | `73e4584` | `a2study.compat` #16c passes |
| X-I6-1 #19 trade-off | A2 | `73e4584` | `a2study.compat` #19 passes (22/22) |
| a2 #4 page-0 gap | A2 | `73e4584` | `a2.compat` #4 passes |
| S6-D04b explicit baseline | A2 | `73e4584` | `a2activation.compat` [I6 D-04b] ×3 pass; Agent 6 marks it IV |
| X-I5-1 restart during upload | A9 | `1bb8b66` (f3019c7) | Combined tree: the identity passes; expectation now OD-7-compatible (H9-2) |
| X-I5-2 corrupted stored PDF | A9 | `1bb8b66` | Combined tree: the identity passes; compatible with OD-7/OD-8 (H9-3) |
| X-I6-2 page-numbering precondition | A9 | `1bb8b66` | Combined tree: the identity passes; numbering assertions unconditional (H9-1) |

### Reproduced at the cutoff (R)

| ID | Severity | Owner | State at the cutoff | Agent 5 evidence |
|---|---|---|---|---|
| D-29 ignored drag | High (academic correctness) | A3 | Stated drag ("air resistance", "drag force is significant", "quadratic air drag") solved drag-free and labelled `verified-checked`. No source change aimed at it | `a3science.compat` [D-29]; `a3academic.compat` [I6 D-29] ×2 |
| S6-D08 lock-record rollback | Medium (security) | A2 | Restoring an older unlocked record activates a command written while locked. Epochs are random strings | `a2activation.compat` test 6 |
| D-23 cancellation scope | Medium | A2 | Durable marker implemented subject to OD-1. A cancelled pass cancels only what it claimed, so #24b fails. **Awaiting the OD-1 scope decision** | `a2.compat` #24b |
| D-16 vocabulary | Low (contract) | A2 | `needs-owner` vs the I4 `failed`. OD-8 proposes `needs-owner`; the historical assertion is kept | `a2.compat` #36b/#36c |
| D-10 mock deduplication | Low (mock) | A1 (`tests/mocks`) | `mockDevice.uploadPdf` deduplicates by request key, which hides duplicates | `a2.compat` #28 (TODO) |
| Mock store keys and size | Low (mock) | A1 | `memoryStore` accepts `../x` and has no size limit | `store.compat` refs 40/41 (TODO) |

### New in I7 (N)

| ID | Severity | Owner | Finding | Evidence |
|---|---|---|---|---|
| N7-1 | Low (documentation) | A2 | `SECURITY-REMEDIATION.md:63` and `CONTRACT-COMPATIBILITY.md:57` still call D-23 unchanged and deferred. The code and the P1e banner implement it | Source read at `73e4584` |
| N7-2 | Blocker (gate) | A1 | No VersionedStore exists at `31604ef`: no `compareAndSet`, `putIfAbsent` or generations in `src/storage/*`. Production storage activated (2dcd6e1) is the **snapshot** store. `storeConformance` skips | `store.compat`: 9 skipped; grep |
| N7-3 | Medium (resource safety) | A8 | The resource guard at the cutoff allows one retry with a smaller configuration (S6-H02). This conflicts with the owner's "no automatic retries after resource failures". Post-cutoff `9295b15` may address it (not reviewed) | `RESOURCE-EVALUATION-PROTOCOL.md:106` at `c305a6a` |
| N7-4 | Medium (privacy) | A4 | Automatic deck persistence while memory is on (`service.ts:489`, unchanged) conflicts with the proposed OD-9 policy. Same root as A6 G13 | Source read at `47ec426` |
| N7-5 | Low (contract) | A2 | `ReconcileRequest` has no byte length (S6-I08). OD-7 identity needs key, SHA-256 and length | Source read; proposal H2-5 |
| N7-6 | Info | A1 | 117 test identities fail on Linux in A1's own suite (platform refusals: "unsupported platform", "root is not a drive path"). Agent 1 reports 842/842 on Windows. **Windows-dependent, unverified by Agent 5. Not harmless** | `cp7/solo_A1`; `I7-VERIFICATION.md` §3 |

### Agent 5's own models (V)

| ID | Finding (Agent 6, S5) | I7 answer | Awaiting |
|---|---|---|---|
| S6-D08e | `storeContract` model: a missing lock record with no markers reads "never-locked" | `effectiveLockStrict` and `durableFs.lockDecision`: absent always locks | Agent 6 re-verification (H6-6) |
| S6-I04c | `deliveryJournal` model: `storeRendered` binds the first bytes unchecked | `storeRenderedVerified`: first bytes bind only if they equal a deterministic re-render; otherwise `needs-owner`, `pdf-not-derived` | Agent 6 re-verification (H6-6) |

### Reported by other agents, not reproduced by Agent 5

| ID | Severity | Owner | Source |
|---|---|---|---|
| R9-M10 degree–radian conversion answered unconverted, labelled verified | High | A3 | A9 `d1e168e` |
| R9-M11 wrong student answer read as extra equations; "no solution" labelled verified | High | A3 | A9 `d1e168e` |
| R9-P01 / P01h / P01i momentum and energy "change" phrasings | High | A3 | A9 |
| R9-L02 physics hints reveal the withheld result (unit-converted) | High | A2 | A9 |
| S6-E10 self-declared `local: true` | Medium, release blocker | A2/A1 | A6 S5 |
| S6-D01d missing last page undetectable without an expected count | Medium | A1/A2 | A6 S5 (modelled: `recognitionCoverage` RC-3) |
| S6-H02 guard retries after OOM | Low-Medium | A8 | A6 S5 (= N7-3) |
| G13 automatic flashcard persistence | open | A4 | A6 (= N7-4) |
| C05d Agent 4 key pattern allows upper case and dots | open | A4 | A6 |

### Awaiting independent verification (V), other agents

| Claim | By | Verifier needed |
|---|---|---|
| Agent 1 suite 842/842 on Windows | A1 | Windows acceptance (stage 13) |
| E2 physical results | A1, owner | Owner-verified; recorded as such |
| A2 P1e OD-1 implementation | A2 | A6 (H6-2) and the owner's OD-1 decision |

### Post-cutoff (P)

See `I7-HEADS.md` §2. Not reviewed. No register entry depends on them.

## I8 update (2026-12-15)

Cutoff: `I8-CORE-INTEGRATION.md` §1. Classes as in I7. The consolidated owner table for the first
working version is `I8-CORE-INTEGRATION.md` §4; this section records Agent 5's own evidence only.

### Corrected since I7 (C)

| ID | Owner | Corrected at | Agent 5 evidence |
|---|---|---|---|
| S6-D08 lock-record rollback | A2 | `89e9d53` (P1f: integer epochs, high-water mark) | `a2activation.compat` `[I6 D-08 rollback]` passes (8/8; 7/8 at I7) |
| S6-D01e out-of-range page indexes | A5 | I8 (`models/activation.ts`) | `activation.test.ts` `[I8 S6-D01e]`; the mutant without the range check fails it |

### Reproduced at the cutoff (R)

| ID | Severity | Owner | Agent 5 evidence |
|---|---|---|---|
| D-29 ignored drag | High | A3 | `a3science` 5/6, `a3academic` 10/12 at `33a1f32` |
| R9-M10 unconverted angle | High | A3 | Probe at `33a1f32`: "Convert 180 degrees to radians" gives 180, `verified-exact` (was "reported" in I7) |
| R9-P01j change quantities | High | A3 | Probe at `33a1f32`: momentum change 20 (correct 12); kinetic energy change 49 (correct 40); both `verified-checked` |
| R9-G02 / F-R1 glyphs | Medium (A9), P1 (A10) | A2 | The first-workflow PDF prints "? Substitution into the original equation" |
| D-23 #24b, D-16 #36b/#36c | Medium, Low | A2 | `a2.compat` 32/35; accepted as the integration baseline (`I8-CORE-INTEGRATION.md` §9) |

### New in I8 (N)

| ID | Severity | Owner | Finding | Evidence |
|---|---|---|---|---|
| I8-F1 | Medium (functional; fail-safe) | A3, A2 informed | "solve 3x - 5 = 7" read as one math block is answered "Not supported"; as text, or `3x - 5 = 7` as maths, it is solved and verified | `firstWorkflow.test.ts` todo |
| I8-F2 | Low (labelling) | A2 | The fixed "could not read" reply is labelled AI-generated although no model was called (`composeClarification`, source `general-knowledge`) | `firstWorkflow.test.ts` todo |
| I8-O1 | Observation | A2, A8 | On A1-reconstructed ink, A2 classifies the command line as a math region; ANSWER fires only if the helper returns kind `text` | Region probe; `firstWorkflow.test.ts` |
| I8-X1 | Info (cross-head) | A2, then A9 | 9 Agent 9 endurance failures: 4 + 4n `activation` keys, the never-removed CAS tokens moved there by P1f | Combined tree |
| I8-X2 | Info (cross-head) | A6 (A4 informed) | 6 `s4CasStorage` failures: A4 `660d551` encodes keys (`meta.epoch` stored as `meta-pepoch`), so injected faults hit nothing | Combined tree; key probe |
| I8-X3 | Info (cross-head) | A6 (A8 informed) | 2 resource tests read `RAM.AGENT7_STOP`, moved to `SUPERSEDED_R83` under the corrected owner policy | Combined tree |

### Post-cutoff (P)

See `I8-CORE-INTEGRATION.md` §10. No entry above changes class because of these commits.
- At A3 `1c2da8d`, Agent 5's probes give correct results for R9-M10 and R9-P01h/i/j. Agent 9 to
  verify.
- At A2 `7d1a2c1`, #36a ends `needs-owner`. Nothing is rendered or uploaded (D-16, OD-8).
- I8-F1, I8-F2, D-29 and R9-G02 are still open there.
- At A6 `4af06b7`, I8-X2 and I8-X3 are resolved: the 8 Agent 6 tests pass over the post-cutoff
  heads (`I8-CORE-INTEGRATION.md` §11).
- Agent 6 S7 R4 (S6-I04c in Agent 5's I7 journal model): fixed in I8 CP4 (§4.5 there).
- Agent 6 S7 (info): Agent 5's lock models returned `locked: undefined` for a record of the wrong
  shape. Fixed in I8 CP5 (`I8-CORE-INTEGRATION.md` §11.1).
- I8-L1 = Agent 6 S7-D09 (Medium, A2; a first-version condition, not a blocker): interleaved lock
  operations can lose a PC lock and read unlocked. This happens with two controllers, and with one
  controller whose calls overlap (A2 `79275a6`, `66595ac`). It cannot occur with one lock operation
  at a time, in call order (§3 item 9). **Fixed at A2 `109d12a` within one process**, verified by
  Agent 6 (`9fa979a`) and by `a2lockrace.compat.test.ts`, a plain test from CP7. A second writer
  process still needs compare-and-set (OD-P1f-7).

### Approval package (cutoff P, `I8-APPROVAL-PACKAGE.md` §1)

- **Fixed at A3 `bdbf998`:** I8-F1 (the §7 todo now passes; it stays a todo until the package is
  accepted) and D-29 (`a3academic` 12/12, `a3science` 6/6).
- **Still open:** I8-F2 and F-R1/R9-G02 (renderer probe at A2 `109d12a`).
- **I8-K1** (new; Low; A4): Agent 4's plain `PrivateStore` path writes dotted keys (`deck.<scope>`,
  `session.<scope>.<id>` and similar) outside the CC-2 caller rule: 7,957 calls in 25 test files.
  Its compare-and-set path conforms. It is not on the first-version path. Before study persistence
  uses the production store, Agent 4 routes these keys through `encodeStoreKey`.
- **I8-R1** (new; blocks the first version on E3b; A2 with A1, owner decision OD-I8-2): E3b's fixed
  confidence of 0.5 makes every question `uncertain`, so the flow answers "Could not read the
  question". Commands never activate either. Thresholds are not lowered. Route H, the plausible-lock
  hold and owner confirmation on the PC are recommended (package §5.2).
- **Order audit:** no tested behaviour depends on the order of `keys()`.
- **Combined suite at P:** 126 failures, none new (117 Windows-only, 9 I8-X1).

## I9 update (2026-12-15)

Cutoff Q: `I9-CRITICAL-INTEGRATION.md` §1. The single prioritized blocker list is §6 there; this
section records Agent 5's own evidence only.

### Status changes at Q

| ID | Change | Evidence |
|---|---|---|
| I8-F1 | Closed (fixed at A3 `bdbf998`) | `firstWorkflow.test.ts`: the todo is now a plain test and passes |
| D-23 #24b, D-16 #36a–#36c | Not defects: the test expected the reference model; D9 (OD-1, OD-8) is now approved | `a2.compat` aligned: 35 pass, 0 fail, 1 skip, 1 todo |
| D-01 (polling) | Safety holds. Liveness for a page first seen after an unlock needs trusted page-count evidence (D8). Agent 2's fail-safe behaves as documented | `a2polling.compat`: 11/11, including both page-count cases |
| `store.compat` refs 40, 41 | Aligned with CC-2 (D2). Tests run against the production store through `A5_STORE_ADAPTER` | Scratch store meeting CC-2: 14 pass, 0 fail. A broken one fails 4 |
| I8-R1 | Replaced by D4 and D5 (blocker #6 in the I9 list) | `firstWorkflow.test.ts` `[I9] … 0.5`: nothing activates on its own |
| I8-O1 | Resolved on route H by Agent 8 H2 | — |

### New in I9 (N)

| ID | Severity | Owner | Finding | Evidence |
|---|---|---|---|---|
| I9-R1 | High | A2 | Route H sorts a line's strokes by left edge (`regions.ts`), so the helper loses writing order (`[0,6,1,2,3,4,5]`) | `a2strokeorder.compat` todo; the control passes |
| I9-R2 | Critical | A1, owner | PDF exports do not give recognizable handwriting: 3.7%, 44.4% at best, against 90% | A1 E3c and E3c-R (local, owner-verified) |
| I9-R3 | Medium | A1 (text), A2 | Device contract silent on stroke order, native coordinates and tall pages | CC-1b proposal |
| I9-R4 | Low (latent) | A1 | Adapter emits PDF-point boxes and its own commands (against D1, D3) | `inkRecognition.ts` at `8c838ea` |
| I9-R5 | Low (latent) | A1 | E3a correction detection takes drawing order as writing order | A1 E3c-R §10.5 |
| I9-R6 | Medium | A7 verifies; A1 runtime | Helper (187 MB) and Node (79 MB) against 0.7–1.7 GB available; model footprint unmeasured | A1 E3c §5, §9 |

### Post-cutoff (P)

See `I9-CRITICAL-INTEGRATION.md` §10. No entry above changes class because of these commits.
- A2 `4fa4b2a` adds a reading path, `createReadingProvider`. Agent 1's real adapter output, mapped
  as Agent 2 documents, runs through it end to end (`readingPath.test.ts`, 3/3).
  - On that path, I9-R4 is resolved by the mapping's frame, and I9-R1 does not apply.
- **I9-P1** (new; Low; A2): `readingToBlocks` scales each axis separately, within a 2% aspect
  tolerance. D1 prescribes one factor for both axes. The difference measured here is 0.43 units.
- A3 `1d53908` addresses Agent 7's F-1 (caller time limit). Agent 7 to verify.
- Agent 7 RH reports a PDF composition slowdown at A2 `109d12a` (+65–80%; the S6-E07g/h read-back).
- **I9-P2** (new; First, a functional regression but fail-safe; A2): `unclosedBracket` (A2
  `4fa4b2a`) removes a ")" after a one- or two-digit number, taking it for a part label. "Solve
  2(x + 3) = 10" and similar complete questions are refused as incomplete. Evidence: Agent 9
  `render2`; `a2context.compat` (3 todos, production-fail).
- **I9-P3** (new; Low; A6, A3 informed): a test seam. Agent 3's budget now reads
  `performance.now()`, while Agent 6's S6-F12 test fakes `Date.now()`. Agent 5's probe shows the
  2 s bound still holds.
- Full suite after the cutoff: 128 failures. These are the 126 at Q plus I9-P2 and I9-P3.
- **I9-P3 resolved at Agent 6 `226cd8a`.** The test fakes both clocks. Agent 5 re-ran it against
  the tree after the cutoff: 23 tests, 0 fail.
- **D5 relay needed:** Agent 2's `RECOGNITION-INTEGRATION.md` §3 (`4fa4b2a`) still lists
  `lock-unresolved` as pending, although the owner approved it as D5 (reported by Agent 6, checked
  by Agent 5).
- **Agent 4 `7fb906c`** (reported by Agent 4, checked by Agent 5):
  - no new store calls in `src/study` since `29175a8` (Agent 5's search of the diff);
  - Agent 5's compatibility suites, with Agent 4 at `7fb906c` and Agents 1–3 at the tree after the
    cutoff: 161 tests, 0 fail, 10 skipped, 7 todo;
  - still required before study persistence uses the production store, unchanged (blockers #16
    and #18): I8-K1, R-K1-1 to R-K1-8, OD-2, S6-G11/G11b, OD-9/G13 and H6-2.

## Cutoff R (continuous integration, 2026-12-15)

Heads, combined results and evidence: [CONTINUOUS-INTEGRATION.md](CONTINUOUS-INTEGRATION.md).
Full suite at R: 126 failures, none new. I9-P2 and I9-P3 are fixed; the rest are the 117 that need
Windows plus I8-X1.

### Status changes at R

- **I9-P2 resolved** at A2 `a7070af`. `a2context` now holds the three cases as plain tests, and
  they fail at `4fa4b2a`.
- **D5 relay resolved.** Agent 2's documents record D4 and D5 as decided, W3, not implemented.
- **I8-X1 explained.** A delivered request leaves four ledger transition tokens in `activation`;
  nothing else is left.
  - A retention rule (TR-1..TR-3) fixes all 9 endurance failures in a scratch tree, with nothing
    new failing.
  - It awaits owner decision OD-R1. Owner Agent 2; review Agent 6; re-baseline Agent 9.
  - Acceptance: `a2ledgerRetention.compat` (§3.2).
- **Still open, unchanged at `a7070af`:** I9-R1 (`a2strokeorder` todo fails), I9-P1, I8-F2, D-10/K-4
  and I9-R2.

### New at R

- **R-C1** (Low; Agent 2, Agent 4 informed). In exam-preparation mode, a topic missing from Agent
  4's question bank gives a practice paper with no questions, and Agent 2 delivers it.
  Evidence: `compositionRoot` `[root, R-C1]` (todo).
- **R-T1** (test gap; Agent 6 informed). No acceptance test checked that the authorized PC action
  lifts a D5 suspension. Added `[D5]` (todo) and `[D5 control]` (passes; a mutant without the
  unlock fails it) in `a2activation.compat`.
- **R-D1** (documentation; Agents 2 and 8). The `struck` flag is called "P-6" in four places, but
  it is part of P-10 (§3.6). Agent 8's lock-unresolved proposal carries no superseded-by-D5 note.

### Messages sent at R

Recommendations to the agents' own sessions. None is an instruction from the owner.
- Agent 2: OD-R1 and its acceptance test; R-C1; the D5 test; I9-P2 verified; I9-R1, I9-P1 and
  I8-F2 still open; R-D1.
- Agent 9: the cause of I8-X1, and the scratch result with the retention rule.
- Agent 6: the restore trade-off under OD-R1; R-T1; D10 means the PC actions run in the bridge
  process.
- Agent 3: the §9 recommendations (CONTINUOUS-INTEGRATION.md §4.2).
- Agent 4: R-C1; guided sessions are not reachable through the `StudyService` contract (P-12, after
  the first version).
- Agent 8: R-D1.
- Agent 1: nothing direct. The composition-root plan (§5) is an advisory handoff for the owner to
  relay.

## Cutoff S (the commits after R, 2026-12-15 22:56 UTC)

Heads and evidence: [CONTINUOUS-INTEGRATION.md](CONTINUOUS-INTEGRATION.md) §9. Full suite at S:
124 failures, none an integration failure: the 117 that need Windows, plus 7 new tests of Agent 1 of
the same kind, which also fail on Agent 1's branch alone on Linux.

### Status changes at S

- **R-T1 closed.** D5 is implemented at A2 `f6cd879`. `a2activation` `[D5]` is now a plain test: it
  passes there and fails at `a7070af`. The authorized PC action is `pcLiftSuspension` with an owner
  action; a plain `pcUnlock` is refused while suspended, by design.
- **I8-X1: the endurance failures are re-baselined, and OD-R1 is verified independently.**
  - Agent 9's tests are now exact under either token policy.
  - Agent 9 confirmed TR-1..TR-3, including that TR-2 is necessary.
  - Agent 5 adds that deleting the tokens of open entries fails Agent 2's restore-resistance test
    even with TR-2. So the I8 §9.2 example rule is withdrawn.
  - Still awaiting the owner's decision (OD-R1) and Agent 6's review.
- **Still open at `f6cd879`:**
  - I9-R1 (Agent 8 also reports regions listed out of drawing order);
  - I9-P1, I8-F2, R-C1, D-10/K-4 and I9-R2;
  - R9-X01, Agent 9's finding.

### New at S

- **S-G1** (guard; Agent 2 for the R9-X01 fix, Agent 9 informed).
  - Agent 3 alone reads "Use the graph above to find x when y = 3" as "analyse y = 3" and verifies
    it.
  - Agent 2's diagram-reference rule catches it today. A too-broad R9-X01 fix would deliver the
    unrelated verified answer.
  - Guard: `compositionRoot` `[root, R9-X01 guard]`. It passes at S and fails under that fix (scratch).
- **S-O1** (observation; Agent 3, Low). The same input shows that the engine answers a question that
  points at a graph which is not there. Defence in depth only: the integrated flow asks for
  clarification.
- **S-I1** (integration requirement; Agent 1, through the owner). Owner actions exist only inside
  the process that claimed the issuer. The D4 and D5 PC actions must run in the bridge process, and
  the start-up unlock must handle `refused-suspended` (§9.2, §9.6).

### Messages sent at S

Recommendations to the agents' own sessions. None is an instruction from the owner.
- **Agent 2:** the D5 seam passes; the composition-root consequences of the owner-action design;
  the S-G1 guard for R9-X01; OD-R1 verified by Agent 9 (Agent 2's tests are ready for it); still
  open: I9-R1, I9-P1, R-C1 and I8-F2.
- **Agent 9:** agreement with its TR verification, plus the open-entry restore result (§9.3); its
  RR-1..RR-4 are adopted into the composition-root plan; the S-G1 guard complements R9-X01.
- **Agent 6:**
  - review the two static-safety pins changed for E3e (A1 `507b6ed`);
  - review OD-T1, Agent 3's thread host module;
  - Agent 5 will write the S9 kit's adapter when D4 lands;
  - the OD-R1 restore trade-off is still pending.
- **Agent 3:** isolated solving verified through Agent 2's real flow (§9.4); S-O1.
- **Agent 1:** nothing direct. §9.6 is an advisory handoff for the owner to relay.


## Cutoff T (the commits after S, 2026-12-15 23:11 UTC)

Heads and evidence: [CONTINUOUS-INTEGRATION.md](CONTINUOUS-INTEGRATION.md) §10.
- **Full suite at T:** the same 124 failures as at S, compared leaf by leaf (the Windows-only set).
- **Every agent's own suite passes.**
- **The new findings are integration failures between two agents' code.** The reference root finds
  them; each has a `todo` test that names its owner.

### New at T

| ID | Severity | Owner | Finding | Test (`compositionRoot`) | Minimal fix (checked in scratch) |
|---|---|---|---|---|---|
| T-A10-1 | Medium | Agent 10 | With Agent 2's D5, the companion's `snapshot()` throws `no wording for LockSource 'unresolved'`. Its lock card offers the plain PC unlock, which Agent 2 refuses. | `[root, PC companion, D5, T-A10-1]` | `lockView` handles `unresolved` without a plain unlock |
| T-A10-2 | Low (latent) | Agent 10 | `noteView` throws for `lock-unresolved`, for `lock-applied` (needs a page and time that the note lacks) and for the unlock result `refused-suspended`. Notes are not on the port yet. | `[root, PC companion, T-A10-2]` | the D5 view for `lock-unresolved`; optional clauses for the rest |
| T-A10-3 | Low | Agent 10 (Agent 1 informed) | After a restart the D5 view reads "page null undefined (seen at null)". Agent 2 keeps only the suspension; its note is given once. | `[root, PC companion, D5, T-A10-3]` | `d5View` leaves out unknown details |
| T-G1 | **High** once the governor is wired | Agents 2 and 7 (Agent 1 informed) | A governed render refused at a restart, in the 30 s window, permanently fails the composed answer. Agent 2 treats any render error as terminal. | `[root, governed, T-G1]` | Agent 7 marks refusals `uploadOutcome: 'not-sent'`; Agent 2 drops the attempt token and reports `retry-later` (both render calls) |
| T-G2 | Medium once the governor is wired | Agent 7 (Agent 2 informed) | A governed upload refused at a restart is recorded as ambiguous (`needs-reconciliation`), although nothing was sent. | `[root, governed, T-G2]` | the same marker on the refusal |
| T-O1 | Observation | Agent 6 (OD-T1 review) | Agent 3's thread returns `e.message.slice(0, 200)` across the boundary, the pattern of S9-WK1. The text is the same as in-process. | none | Agent 6 decides whether fixed codes are required |

### Status changes at T

- Still open at the unchanged A2 `f6cd879`: I9-R1, I9-P1, I8-F2, R-C1, D-10/K-4, I9-R2 and R9-X01.
- S9-X1 is still open at A4 `4b26809`: Agent 4's tutor authorization does not fail closed (Agent 6's
  TODO).
- Agent 11's O-N1 and O-N2 for Agent 1's `507b6ed` are recorded as conditions before native ink
  feeds activation (DECISION-REGISTER §8.4).

### Messages planned at T

**Correction (cutoff U):** these were recorded at T but not sent then. The heads moved within
minutes, so the findings were checked again on the U tree and sent at U, updated (below).
- **Agent 10:** T-A10-1..3, with the minimal fix, and the port mapping of §10.8.
- **Agent 7:** T-G1 and T-G2 (its side), the start-up order and the placement question (OD-T2).
- **Agent 2:** T-G1 (its side: both render calls in `bytesFor`), and the D5 port mapping as the bridge
  composes it.
- **Agent 6:** T-O1 for the OD-T1 review; OD-T2 review once placed.
- **Agent 1:** nothing direct. §10.8 is an advisory handoff for the owner to relay.

## Cutoff U (the commits after T, 2026-12-15 23:43 UTC)

Heads and evidence: [CONTINUOUS-INTEGRATION.md](CONTINUOUS-INTEGRATION.md) §11.

### New at U

| ID | Severity | Owner | Finding | Evidence | Minimal fix |
|---|---|---|---|---|---|
| U-A7a | Low (test gap; it hides T-G1) | Agent 7 | Agent 7's C-6 passes vacuously: the delivery report is `failed`, `deliverPending` later returns `[]`, 0 uploads. C-1 checks only "not delivered". Both titles promise a kept answer, which Agent 2 deletes. | probe in the scratch tree (§11.2) | assert `retry-later`, then `delivered` and 1 upload. It fails until T-G1 is fixed, and passes with the fix. |
| U-H1 | Low (fails closed; blocks W-A4 on Node 24) | Agent 7 | `heapLimitProbe` reports `enforced: false` on Node 24 without the heap flag, although the limit holds: 160 to 192 MB of young space against 64 MB of slack | probes (§11.3.1) | tell the cases apart by allocating, or use a slack per Node version |
| U-O1 | Observation (all agents) | — | This cloud environment sets `NODE_OPTIONS=--max-old-space-size=8192`, so no cloud run exercises a solver thread's heap limit | probes (§11.3.1) | a test of the limit clears the flag in a child process, or says that it is not exercised |

### Status changes at U

- **T-A10-1 and T-A10-3: fixed** by Agent 10 at `4ba9621`. They are now regression tests, through
  Agent 10's own D5 adapter.
- **T-A10-2: narrowed** at `c4cbc50` to `lock-applied`, which needs a page and time that Agent 2's
  note does not carry.
- **T-G1: wider than a restart.** A render refused in any delivery pass deletes the composed answer,
  because `finish()` removes the stored response. New case: `[root, governed, T-G1]` for a later
  delivery pass. T-G2 is still open at `418c42d`.
- **R-C1: changed shape.** Agent 4 refuses an empty paper (`5bbe1e6`). Agent 2's flow then reports
  `failed` and the student gets nothing. The remaining owner is Agent 2.
- **S9-X1: fixed** at Agent 4 `5bbe1e6`.
- **R-D1:** Agent 8's part is fixed at `30360cb`; Agent 2's four places remain.
- **OD-R1:** Agent 6's RT2 fails for OD-R1 as proposed. It needs a terminal fact per request
  (S9-RT2), DECISION-REGISTER §8.5.
- **Recorded from Agent 6 (owner Agent 1):** S9-NR2 blocks E3e (§11.4).
- **Still open at the unchanged A2 `f6cd879`:** I9-R1, I9-P1, I8-F2, D-10/K-4, I9-R2 and R9-X01.

### Messages sent at U

Sent to the agents' own sessions after this checkpoint was pushed. They are recommendations, not
instructions from the owner.
- **Agent 7:**
  - T-G1 and T-G2 at `418c42d`, with Agent 7's side of the fix checked in scratch;
  - U-A7a (the C-6 and C-1 assertions), U-H1 and U-O1;
  - I-1, I-2 and I-6 done;
  - OD-T2 still open.
- **Agent 2:**
  - T-G1 on Agent 2's side: both render calls, the attempt token, and the two decision points;
  - R-C1 now needs only the clarification;
  - OD-R1 needs S9-RT2;
  - I-1 in the root;
  - R-D1's four places;
  - still open: I9-R1, I9-P1, I8-F2 and R9-X01.
- **Agent 10:** T-A10-1 and T-A10-3 are fixed and kept as regression tests through Agent 10's own D5
  adapter. T-A10-2 is narrowed to `lock-applied`.
- **Agent 6:**
  - the OD-R1 correction is accepted (S9-RT2 is now part of the recommendation);
  - S9-NR2 is on the critical path;
  - T-O1 for the OD-T1 review;
  - U-O1 for any test that relies on a worker's heap limit.
- **Agent 3:** U-O1 (its heap-exhaustion test passes through the time limit in this environment) and
  the Node 24 heap figures.
- **Agent 9:** OD-R1's recommended variant now keeps a terminal fact per request (3 keys per request in
  Agent 6's scratch), for its retention measurements.
- **Agent 1:** nothing direct. §11.7 is an advisory handoff for the owner to relay.

## Cutoff V (the commits after U, 2026-12-16 00:16 UTC)

Heads and evidence: [CONTINUOUS-INTEGRATION.md](CONTINUOUS-INTEGRATION.md) §12. Commits after V
(A3 `88fdadc`, A7 `380963b`, A10 `602ff4f`) were checked once (§12.9) and are reported separately
below.

### New at V

| ID | Severity | Owner | Finding | Evidence | Minimal fix | After V |
|---|---|---|---|---|---|---|
| V-A7-1 | High for a Node 24 or later laptop (fails closed: no solver thread; with `RT-INTEGRATION.md`'s start-up order the bridge does not start) | Agent 7, with Agent 1 (spawn) and Agent 3 (§10 limits) | U-H1 made a refusal by OD-T1-L (`6a93661`). The probe reads `heap_size_limit`, which includes the young generation (192 MB by default on Node 24, 48 MB on Node 22). So on Node 24 `requireSolverLimits()` refuses a limit that holds. The project requires Node 26 or later. | §12.3: probes; `[root, OD-T1-L]` todo on Node 24 | decide by allocation, or set the young generation in the probe and in the spawn | **Fixed** at `380963b` (allocation probe), verified on Node 22 and 24. The young-generation limit stays in the plan (Agent 6's OD-T1 condition 3). |
| V-A10-1 | Low (latent: the port carries no notes yet) | Agent 10 | The companion has no view for Agent 2's D4 notes (`answer-held`, `answer-confirmed`, `confirmation-void`, `hold-ended`, `hold-not-created`) | `[root, PC companion, D4 notes]` todo | word each note | **Fixed** at `602ff4f`, verified |

### Status changes at V

- **D4: implemented and verified.** Agent 2 `cbba702`; Agent 6 with its own adapter; Agent 9; Agent 5
  through the reference root, including R5 over Agent 1's exports (§12.2).
- **U-H1** became V-A7-1 (above).
- **T-G1, T-G2 and T-A10-2:** unchanged at V. See "After V".
- **OD-R1:** Agent 9 confirms S9-RT2 and withdraws its "no objection" to TR-1..TR-3 as proposed. Agent
  5's recommendation (with S9-RT2) is unchanged.
- **Still open at A2 `cbba702`** (D4 changed none of them): T-G1 (Agent 2's side), R-C1, R-D1's four
  places, I9-R1, I9-P1, I8-F2, D-10/K-4, I9-R2 and R9-X01.

### After V (checked once, reported separately)

- **T-G2: fixed** by Agent 7 at `380963b`. A refused upload is marked `not-sent`, so Agent 2 retries
  it and delivers it once.
- **T-A10-2: fixed** by Agent 10 at `602ff4f` (`lock-applied` has a view).
- **U-A7a:** Agent 7 reports stricter C-1 and C-6 at `380963b`. Its benchmarks pass (144). Not
  re-reviewed.
- **T-G1: narrowed, still open; owner Agent 2.**
  - Agent 7's delivery-pass guard (`380963b`) starts no pass while the governor would refuse. The
    restart and later-pass cases keep their answer when the root uses it.
  - The guard admits a pass on the last reading, but each upload samples afresh. When memory falls
    inside an admitted pass, the next answer's render is refused on that reading, and Agent 2 deletes
    the answer: `[["retry-later",1],["failed",0]]`.
  - New todo `[root, governed, T-G1 guard]`. Agent 2's half of the §11.2 fix closes it.

### Messages sent at V

Sent to the agents' own sessions after this checkpoint was pushed. They are recommendations, not
instructions from the owner.
- **Agent 2:** D4 verified through the root, including R5 over Agent 1's exports. T-G1 still needs
  Agent 2's half, with the new residual case under Agent 7's guard. R-C1, R-D1 and the other open
  items are unchanged. `recordExam` has no caller yet; a local structural port needs no contract
  change.
- **Agent 7:** V-A7-1 at `6a93661` and its fix at `380963b`, verified on Node 22 and 24. T-G2 is fixed.
  The pass guard narrows T-G1 but cannot close it. The young-generation limit is still recommended.
- **Agent 10:** V-A10-1 and T-A10-2 are fixed at `602ff4f`. The root binds Agent 10's D4 controls
  through its R5 job, and no hold id or binding reaches the interface. Positions on INT-03, INT-09,
  PI-3/PI-4, defect IDs and `createPresentedRender` (§12.6).
- **Agent 6:** the OD-T1 conditions are in the plan; the young-generation value is measured (§12.3).
  D4-R5 is confirmed by an executable root test.
- **Agent 3:** the §10 spawn snippet should add `maxYoungGenerationSizeMb` and `stackSizeMb` (Agent 6's
  condition 3), with the measured figures.
- **Agent 9:** the OD-R1 position is unchanged (S9-RT2). The new T-G1 residual case is noted for its
  governor scenarios.
- **Agent 1:** nothing direct. §12.7 is an advisory handoff for the owner to relay.


### After V, second check (00:46 UTC; reported separately)

Evidence: [CONTINUOUS-INTEGRATION.md](CONTINUOUS-INTEGRATION.md) §12.10 and §12.11. No new defect was found in the
six moved branches.

| Item | Owner | Status |
|---|---|---|
| OD-T1-L in the roots (Agent 6 S9 §12.2: the root must call the check before `createIsolatedSolvers`) | Agent 5 (reference root), Agent 1 (production) | **Reference root: done.** `startSolvers()` runs Agent 7's `startupChecks({ solverLimits })` and then `requireSolverLimits()`. It is tested with and without the heap flag, on Node 22 and 24. The governed root adds `spawnGate`. **Production: open** (Agent 1, handoff H1-V1 and H1-V3). |
| V-A7-1, young-generation limit | Agent 7 | Adopted at `5c399ba`: `SOLVER_RESOURCE_LIMITS` equals the root's limits (tested), and the check refuses limits without an explicit young generation |
| OD-T1-P, start-up probe allocates up to 160 MB when the limit is off | Agent 7 (Agent 6's finding, Low) | Observed here, unchanged |
| T-G2, T-A10-2, V-A10-1 | Agents 7 and 10 | Fixed (after V); the root's todo tests for them pass at these heads |
| T-G1 (three todo tests) and R-C1 | Agent 2 | Still fail at A2 `cbba702` |
| D4-12, the companion confirms only the reading it showed | Agent 10 | Fixed at `ac6f033` (Agent 6's finding). The root's companion D4 test passes. |

### Messages sent after V (second check)

Sent to the agents' own sessions after `d8b68eb` was pushed. They are recommendations, not instructions from the owner.
- **Agent 6:** S9 §12.2 is done in the reference root, with the three tests and the runs. OD-T1-P was observed. S9-RT2 evidence from the scratch variant, including the restore case that now goes to the owner. Agent 1's production root is still open.
- **Agent 7:** `5c399ba` verified. The root follows the RT-INTEGRATION order with `spawnGate`. On OD-T1-P: when the heap flag is already detected, skipping the probe would avoid its 160 MB allocation in exactly the refused case (Agent 7's call). T-G1 still fails on Agent 2's side.
- **Agent 2:** the OD-R1 variant evidence for its ledger: its 562 tests pass, outcomes are unchanged, and storage is 3 keys per request. Two costs: the first full scan (stream it), and the restore case that goes to the owner, which could restore the recorded terminal state instead. T-G1 and R-C1 still fail at `cbba702`.
- **Agent 9:** the variant passes its safety scenarios and `growth6`. Every failure is accounting: the `tokens.ts` policy and the cleanup bound counting the facts. A third policy would be needed if the owner adopts OD-R1 in this form.
- **Agent 3:** §10 step 3 should name the start-up check and Agent 7's `SOLVER_RESOURCE_LIMITS` (Agent 6 S9 §12.2). A follow-up corrected one sentence: the reference root's isolated-solving tests run through the check, not Agent 3's own suite. That suite passes on the tree (1,080 tests).
- **Agent 1:** nothing direct. The handoff §9 "After V" note is advisory, for the owner to relay.

### After V, third check (01:09 UTC; reported separately)

Evidence: [CONTINUOUS-INTEGRATION.md](CONTINUOUS-INTEGRATION.md) §12.12. No new defect.
- **OD-T1-P: resolved** by Agent 7 at `8dcd753`. Under the heap flag the probe is skipped. Otherwise it is an admitted governor stage. This supersedes the "observed here, unchanged" row above.
- **OD-T1-Y: resolved** by Agent 7 at `2f4a5f1` (Agent 6's finding). An overriding young-generation setting is refused.
- **Start-up order changed** by Agent 7: the check runs once the governor is ready. The reference root follows it, and the Agent 1 handoff (H1-V1) is updated.
- **Solver limits in three places** (Agent 3 `SOLVER_THREAD_LIMITS`, Agent 7 `SOLVER_RESOURCE_LIMITS`, Agent 5's root): equal, asserted by the root. Recommendation: Agent 1's host module uses Agent 3's constant for both the spawn and the check (H1-V3).

### After V, fourth check (01:20 UTC; reported separately)

Evidence: [CONTINUOUS-INTEGRATION.md](CONTINUOUS-INTEGRATION.md) §12.13. Two branches moved (A3 `565b586`, A7 `cd3aefc`), and both merge cleanly.

| Item | Owner | Status |
|---|---|---|
| The reference root's own start path ran Agent 7's check without a governor. From Agent 7 `cd3aefc` (Agent 6's requirement) a missing governor is itself a refusal, so the root failed 1 test with the heap flag and 4 without. | Agent 5 | **Fixed** in the reference root: one ready governor for the process, created before the check; the child-process test uses Agent 7's real governor. Verified on Node 22 and 24, with and without the flag, and by two mutations (§12.13). |
| H1-V1 in the production root | Agent 1 | Open, and now enforced: a root that leaves the governor out gets no solver threads |
| R-C1 | Agent 2 (Agent 4's part done) | **Split.** No empty paper since Agent 4 `5bbe1e6`: the outcome is `failed`, nothing is uploaded, and a new guard test passes. **Open:** the clarification. Agent 2 maps `StudyError` `NEEDS_CLARIFICATION` (field `topics`) to its "Please name the topics" clarification. |
| S9-X4, the study guide could ask a model with no exam state (latent) | Agent 4 (Agent 6's finding) | **Fixed** by Agent 4 at `b88e35e` with an optional `examRestriction` reader. Agent 4's 812 tests pass on this tree. Closing it is Agent 6's. The reference root binds the reader to Agent 2's lock (`[root, S9-X4]`). Production: H1-V14 (Agent 1). |
| T-G1 (three todo tests) | Agent 2 | Still fail at A2 `cbba702` |

### After V, later commits (01:32 UTC heads; reported separately)

Evidence: [CONTINUOUS-INTEGRATION.md](CONTINUOUS-INTEGRATION.md) §12.14. Five branches moved (A3 `c942509`, A4 `baae5a9`, A6 `7c75576`, A7 `100146f`, A9 `9196b1c`), and all merge cleanly.

| Item | Owner | Status |
|---|---|---|
| OD-T1-R: a failed solver-thread start was retried up to 3 times | Agent 3 (Agent 6's finding) | **Fixed** by Agent 3 at `32b8eb0` for memory failures, with `startAttempts` for the rest. The reference root passes `startAttempts: 1`, and `[root, OD-T1-R]` shows 1 start and no verified answer. Production: H1-V3 (Agent 1). |
| The solver limits had three copies | Agent 3, Agent 7, Agent 1 | The root and Agent 7's governed bridge now spawn with Agent 3's `SOLVER_THREAD_LIMITS` (one source). Production: H1-V3 (Agent 1). |
| Agent 6's two positive controls failed on Agent 7 `cd3aefc` (#8) | Agent 6 | Agent 6 reports them fixed at `58d1b9b` with a ready governor, the root's pattern. Not rerun by Agent 5. |
| R-C1's clarification, T-G1 (three todo tests) | Agent 2 | Still fail at A2 `cbba702` |

### Pilot #4 (01:55 UTC; reported separately)

Evidence: [PILOT-4-RECONCILIATION.md](PILOT-4-RECONCILIATION.md) and [CONTINUOUS-INTEGRATION.md](CONTINUOUS-INTEGRATION.md) §12.15.

| Item | Owner | Status |
|---|---|---|
| Exam-lock race (Codex 2 `0561978` §1): a lock that commits at the end of the `processing` write still lets the model be asked; at the end of the `delivery-pending` write, the upload still starts | Agent 2 (#15); independent check Agent 9 (#16) | **Open, release blocker.** Reproduced through the reference root: two failing todo tests, `[root, #15 exam race]` |
| An adapter that passes only Agent 1's `result.blocks` loses the `ANSWER` (Codex 2 §3) | Agent 1 (production adapter) | **Pinned, not a defect today.** `[#4 native handoff]`: the documented mapping of `composed.lines` keeps the command. Handoff H1-V15. |
| R9-F01: a corrupt ledger record is skipped silently, not reported to the owner (Agent 9's failing todo; Agent 6 R-DEL-6) | Agent 2 (A1: the storage behaviour) | Open. On #9, where C3 placed it at 01:15 |
| R9-X03, R9-X04: split between Agent 2 (context) and Agent 3 (engine) | Agent 2, Agent 3 | Open. Agent 9 to confirm the split |
| C7, per-call freshness of the study guide's exam check (#7) | Agent 4 | Fixed at `c4d9769`; Agent 6 reports it verified (checkpoint 13). Agent 4's 817 tests pass on the newest heads. |
| T-G1 (three root tests, including the guard) and R-C1's clarification | Agent 2 | **Fixed at A2 `7153a1f`** (posted on #9 as evidence; #9 not yet claimed). Verified independently through the reference root, and two mutations of the fix are caught (CONTINUOUS-INTEGRATION §12.16). Acceptance follows C3's claim and the reviewers. |

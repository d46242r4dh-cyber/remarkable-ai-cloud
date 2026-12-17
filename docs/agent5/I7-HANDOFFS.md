# I7: cross-agent handoffs (Part D)

These handoffs are **advisory**. Agent 5 changes no other agent's files.
- Each item names the defect, its reproduction at the I7 cutoff (`I7-HEADS.md`), the requested
  outcome and the test that will show it.
- Contract changes appear only as proposals.
- Agent 1 is managed only through the owner's separate conversation. Its items are proposals for the
  owner to forward. They are not instructions.

## 1. Agent 2 (cutoff `73e4584`)

| # | Item | State at the cutoff | Requested outcome | Shows it |
|---|---|---|---|---|
| H2-1 | **D-23 cancellation** | Implemented, subject to OD-1 approval (66f6b07): durable `cxl-<key>` marker, `cancel(requestKey)`, `abandoned-cancelled`. Divergence: a cancelled **pass** cancels only what it claimed. `a2.compat` #24b fails | (1) Keep the durable marker. (2) If the owner approves the OD-1 scope recommendation, `cancel(requestKey)` cancels the request in every process, and a shutdown signal does not write the marker. (3) **Update `SECURITY-REMEDIATION.md:63` and `CONTRACT-COMPATIBILITY.md:57`**, which still call D-23 unchanged and deferred, contradicting the code | `a2.compat` #24b; `journalStore.test.ts` cancellation |
| H2-2 | **D-30 root notation** | **Corrected.** `hintpolicy-i6.compat` 8/8 at `73e4584` | Keep it. Extend to the uncovered forms Agent 2 lists: worded relations, unit words, cumulative hints, algebraic equivalence | `hintpolicy-i6.compat` |
| H2-3 | **S6-D04b explicit baseline** | **Corrected.** `baseline()` returns `'locked'` for a historical LOCK; Agent 6 marks it IV | None. Keep the regression test | `a2activation.compat` [I6 D-04b] ×3 pass |
| H2-4 | **S6-D08 lock-record rollback** | **Open.** Restoring an older unlocked record activates a command written while locked (`a2activation.compat` test 6 fails). Epochs are random strings (S6-D08d) | Integer epochs plus a durable high-water mark written first. An absent, corrupt, lower or higher record reads as locked (OD-4b with the I7 refinement: absent always locks). Needs A1's durable store | `a2activation.compat` test 6; `durability.test.ts` lock cases |
| H2-5 | **Stable reconciliation keys** | `ReconcileRequest {responseId, contentHash}` exists; **no byte length** (S6-I08). Device titles carry `ref <10 hex>` | Proposal, not a contract change: (1) add an optional `byteLength`; (2) derive a reconciliation key from the request key and the PDF SHA-256 only, never from time or attempt number (`reconciliationKeyFor` in `journalStore.ts`); (3) "present" only when key, SHA-256 and byte length all match | `journalStore.test.ts` stable-key test; `deliveryJournal.test.ts` J-3 |
| H2-6 | **Durable activation epochs** | Not durable (random strings, in memory across restarts) | The current epoch number comes from the store (OD-4b) and survives a restart. A command's epoch is recorded with the command | Restart case in `a2activation.compat` (to be added after OD-4b approval) |
| H2-7 | OD-8 vocabulary | `needs-owner` for corrupt stored PDFs (as recommended) | None. #36b/#36c stay as recorded vocabulary differences | `a2.compat` #36b/c |
| H2-8 | R9-L02 (from Agent 9) | Physics hints reveal the withheld result | Fix in the hint guard, so that unit-converted results also count as equivalent (0.01 kN = 10 N) | A9 R9-L02 test |

## 2. Agent 3 (cutoff `81bf1bb`)

| # | Item | State | Requested outcome | Shows it |
|---|---|---|---|---|
| H3-1 | **D-29 ignored drag** | **Reproduced.** `a3science.compat` [D-29] fails, and `a3academic.compat` [I6 D-29] ×2 fail: "drag force is significant" and free fall "with quadratic air drag" are solved drag-free. No source change is aimed at it | Detect a **stated** drag, air resistance, friction or other force that the model drops. Then refuse with a clarification, or solve with that force; never drag-free. A control ("neglecting air resistance") must still be answered | `a3science` and `a3academic` D-29 |
| H3-2 | **Unsupported physical assumptions** | Assumption strings exist ("air resistance neglected", "Air resistance is negligible") but are added regardless of the question | Add an assumption only when the question allows it. An assumption that contradicts a stated condition is a refusal, not a note | Same tests, plus an A3 test per model |
| H3-3 | **Evidence-label consistency** | Physics always `verified-checked`. `isVerifiedLabel` treats it as verified (`evidence.ts:52`) | Wait for the OD-10 decision. Agent 5 recommends `rule-based` (strict P5) until D-29 is fixed | `a3academic` label cases |
| H3-4 | **Numerically consistent vs mathematically verified** | Correct: sin(x) = 0.5 gives "x = 30°, x = 150°", `numerically-consistent`, `verified: false` (probe at `81bf1bb`) | Keep the distinction. Never promote an interval scan to verified. Also see R9-M10 (degree–radian conversion labelled verified) and R9-M11 (a student answer read as extra equations, giving "no solution" labelled verified): both are wrong answers labelled verified | A9 R9-M10/M11; `a3academic` |

## 3. Agent 9 (cutoff `1bb8b66`)

| # | Item | State | Assessment |
|---|---|---|---|
| H9-1 | **X-I6-2 page-numbering precondition** (`render2.test.ts:67-69`) | Changed in f3019c7. The `verified === true` precondition is replaced by a match on the answer heading followed by either "(Verified by the calculation engine…" or "(Calculated by the engine's rules…" | **Acceptable, with one request.** (1) The revised precondition no longer hides a correctness defect: sin(x) = 0.5 → 30°, 150° is correct, and its label is honestly "not verified" (X-I6-2 was never an academic defect). (2) The page-numbering assertion stays **unconditional**. Agent 5 read `render2.test.ts` at `1bb8b66`: after the precondition, `inspectPdf`, the page-count bound and "Page i of n" on every page run for every question, whichever label matched. Nothing is skipped by a branch. (3) Request: keep a **separate** assertion that records the label, `numerically-consistent` and not verified. Then a later regression that labels an interval scan "verified" fails visibly, instead of being absorbed by the alternation in the regex |
| H9-2 | **X-I5-1** (`recovery.test.ts`) | Accepts `delivered` or `needs-owner`. On `needs-owner` it asserts nothing is on the device, then `resolveUnknown(key,'absent')`, then delivered | **Compatible with OD-7**, with one condition: the `resolveUnknown('absent')` step stands for an **owner** resolution, not an automatic one. Please name it so in the test (for example `ownerResolvesAbsent`). An absent listing alone never authorizes a re-upload |
| H9-3 | **X-I5-2** | `onDevice.length ≤ 1`; every copy is byte-identical; nothing uploaded means `['needs-owner']` | **Compatible with OD-7 and OD-8.** No further change |
| H9-4 | Combined-tree identity list | R93-BASELINE: 114 failing identities, "Windows-only A1 storage and CLI" | Agent 5's I7 combined tree (`I7-VERIFICATION.md` §3) compares by exact identity. A failure that only shows on Linux is **not** harmless until Windows runs. Please mark them "Windows-dependent, unverified on Windows", not "harmless" |

## 4. Agent 6 (cutoff `3057d02`): requests for independent security verification

Agent 6 verified Agent 5's I6 models (16 invariants, 8 of 8 mutants caught) and reported S6-D08e and
S6-I04c against them. Both are answered in I7:
- **D08e:** an absent record always reads locked: `effectiveLockStrict`.
- **I04c:** first bytes bind only if derived from the composition: `storeRenderedVerified`.
- Tests: `i7ModelFixes.test.ts`, 4 tests, mutation-checked.

| # | Verification requested | Inputs | Acceptance |
|---|---|---|---|
| H6-1 | **Lock rollback** | `durableFs.ts` `lockDecision`, `unlockNewEpoch` (two write orders); `storeContract.ts` `effectiveLockStrict` | Independent confirmation that no power-loss outcome of an interrupted unlock, and no restored backup, reads unlocked in a superseded epoch. Then the same on A2 once H2-4 lands |
| H6-2 | **Cancellation** | `journalStore.ts` (Coordinator `cancel`, `send` checks), A2 P1e `cancel()` | No upload starts after a durable cancellation, in any interleaving of two processes |
| H6-3 | **Reconciliation** | `journalStore.ts` `reconcile`, `EventualTablet` (delayed visibility, lost confirmations) | An absent listing never leads to a re-upload; identity mismatch → needs-owner |
| H6-4 | **Learning-data deletion** | `storeContract.ts` delete/redact, `durableFs.ts` unsynced deletion resurrection | Delete-all must sync directories before confirming (R-DEL-6 plus I7); decks removed (OD-9) |
| H6-5 | **Cross-process storage ownership** | `journalStore.ts` CAS claims; A1 store when it exists | Two **real** processes on Windows (W1–W10). The models are synthetic and single-process simulations: they do **not** replace this |
| H6-6 | Re-verify D08e and I04c closure | `i7ModelFixes.test.ts` | Move both to IV if accepted |

## 5. Agent 1: proposals for the owner to forward (no instructions)

Agent 1 reached E2 success and started E3a. The items below are what integration needs from the
storage and extraction layers. They are written as requirements with acceptance procedures, for the
owner and Agent 1 to schedule.

| # | Requirement | Why | Acceptance procedure (Windows, sequential, laptop rules in §6) |
|---|---|---|---|
| H1-1 | **Atomic creation**: `putIfAbsent(key, cls, observedGeneration, value)` | Claims, cancellation markers, high-water marks | Two processes race 1,000 times on one key: exactly one wins every time |
| H1-2 | **CAS storage**: `compareAndSet(key, cls, expectedRevision, value)` with revision ids | Lost-update protection (C-S3-1..3) | W2/W3 of A6's procedure; two processes, interleaved |
| H1-3 | **Deletion generations** | A deleted key can never be resurrected by a stale writer or a backup | Delete, stale CAS from an old generation → refused; restore backup → still deleted |
| H1-4 | **Durable publish**: file sync, exclusive link or rename, directory sync, then acknowledge | The power-loss model shows a missing sync loses acknowledged data (`durability.test.ts`) | Document which Windows calls give file and directory durability (FlushFileBuffers; directory semantics); fault-inject between steps |
| H1-5 | **Stable notebook identity** | OD-3 | Same notebook exported twice → same keyed id; copied notebook → different id |
| H1-6 | **Page identity**: E2 shows only page-tree order. Do not infer stable page ids | OD-3, RC-1 | Expose `(snapshotSha256, pageTreeIndex)`. Never expose page-object numbers as identity. A multi-page export (not yet authorized) shows whether reordering is detectable |
| H1-7 | **Expected page count** from a source independent of the PDF | R-PG-1, S6-D01d; E2 found an orphan page object | Recognition results carry `expectedPages` and `observedPages` (page-tree walk); a mismatch → coverage incomplete |
| H1-8 | **Recognition batch completeness** | A8 `BatchCompleteness` | A batch states each page as processed, failed or skipped, with no silent omission |
| H1-9 | **E3a extraction interfaces** | A1-002 | `RecognitionResult` adds: page-tree index, provenance (`vector-outline`, `reconstructed-stroke`, `raster`), and reconstruction confidence; see `I7-CONTRACT-RECOGNITION.md` |
| H1-10 | **Windows acceptance procedures** | Gate W | `I7-INTEGRATION-SEQUENCE.md` stage 13 |

## 6. Laptop constraints (Part I), for every agent that plans local work

The owner's rules are restated here and in `AGENT1-COORDINATION-HANDOFF.md` §8:
- at least **300 MB** of available RAM before starting;
- a **30-second stability observation** before an intensive operation;
- **stop** below 300 MB or on any instability;
- **sequential** execution only, with no parallel heavy operations;
- **no automatic retries** after a resource failure.

Where an agent's own rule is stricter, the stricter rule applies. Examples: E2-PROCEDURE and Agent 7
start at ≥ 1,000 MB and stop below 500 MB.

Agent 8's guard at the cutoff still allows "one retry with a smaller configuration" (S6-H02). That
conflicts with "no automatic retries". Agent 8's post-cutoff commit `9295b15` says it follows the
corrected rules; this is not verified here.

Cloud agents continue isolated synthetic work and add no laptop workload.

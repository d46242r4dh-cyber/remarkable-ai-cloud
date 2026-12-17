# I7 readiness report: integration readiness and cross-agent coordination

Agent 5, branch `claude/laughing-carson-w2zon4`.

Throughout I7:
- synthetic data only;
- no tablet contact, no physical experiment and no local laptop execution;
- no model calls, model downloads or new dependencies;
- no shared contract or production change;
- no integration branch, merge or pull request.

## 1. Latest reviewed agent heads

Cutoff (full hashes in `I7-HEADS.md`):

| Agent | Head |
|---|---|
| main | `ed69d20` |
| A1 | `31604ef` |
| A2 | `73e4584` |
| A3 | `81bf1bb` |
| A4 | `47ec426` |
| A6 | `3057d02` |
| A7 | `ffd5964` |
| A8 | `c305a6a` |
| A9 | `1bb8b66` |
| A10 | `54828a8` |
| A11 | `2f8deef` |

Post-cutoff commits are recorded separately and not reviewed:

| Agent | Commits |
|---|---|
| A1 | `8ba73ce`, `874e50e` |
| A2 | `a945a1b` |
| A3 | `db1d9ab` |
| A8 | `9295b15`, `c3641a2` |
| A9 | `98d3557` |
| A10 | `98b4452` |
| A11 | `3c78ea3`, `45a0e18`, `25e4a2c` |

`src/contracts/`, `tests/mocks/` and `package.json` are unchanged on every branch.

## 2. Updated owner decision package

`I7-OWNER-DECISIONS.md` covers OD-1..OD-12. Each decision has the question, alternatives,
recommendation, security, UX and implementation consequences, dependencies and acceptance tests.

**Proposed policies awaiting explicit owner approval:**

| Decision | Policy |
|---|---|
| OD-1 | Cancelled responses never resume automatically |
| OD-4b | Durable lock epochs with rollback protection; an absent record always locks |
| OD-7 | Reconciliation, never a blind re-upload |
| OD-8 | Corrupted records go to needs-owner |
| OD-9 | Flashcards saved only with permission and learning storage enabled |
| OD-10 | Labels distinguish verification strength |

OD-2, OD-3, OD-4, OD-5, OD-6, OD-11 and OD-12 are open questions, and their approval is not assumed.

Questions attached for the owner:
- **Cancellation scope** (OD-1): Agent 2's pass-level cancellation vs the request-level `#24b`.
- **OD-9:** does "learning storage enabled" mean the memory switch?
- **Physics `verified-checked`** vs the strict P5 rule (OD-10).
- **Value size** for the study classes (OD-2).
- **OD-SQL-1/2** (OD-12).
- **Expected page count** (OD-3).

**Nothing is approved.**

## 3. Updated defect register

`DEFECT-REGISTER.md` §I7.

| Class | Items |
|---|---|
| **Corrected since I6** | D-30, D-24, D-28, D-06 (A2), X-I6-1 #19, a2 #4, S6-D04b explicit, X-I5-1, X-I5-2, X-I6-2 |
| **Reproduced at the cutoff** | D-29 (High), S6-D08 (Medium), D-23 scope (awaiting OD-1), D-16 vocabulary (OD-8), D-10 mock, mock store keys and size |
| **New** | N7-1 (A2 stale D-23 docs), **N7-2 (A1 has no VersionedStore; storage conformance skips)**, N7-3 (A8 guard retry vs the no-retry rule), N7-4 (A4 automatic deck persistence vs OD-9), N7-5 (no byte length in `ReconcileRequest`), N7-6 (117 Windows-dependent identities, unverified) |
| **Agent 5's own models, awaiting Agent 6** | S6-D08e, S6-I04c (fixed in I7) |
| **Reported by other agents, not reproduced** | R9-M10, R9-M11, R9-P01 (High, A3); R9-L02 (High, A2); S6-E10 (release blocker) |

## 4. Cross-agent handoffs

`I7-HANDOFFS.md`, advisory.

| Agent | Handoffs |
|---|---|
| A2 | H2-1..H2-8: cancellation scope and stale docs, D-30 kept, D04b kept, **S6-D08 epochs**, reconciliation key and byte length, durable activation epochs, OD-8, R9-L02 |
| A3 | H3-1..H3-4: **D-29**, unsupported assumptions, label consistency, numerically consistent vs mathematically verified |
| A9 | H9-1..H9-4: X-I6-2 accepted; the numbering assertions are unconditional (read at `1bb8b66`). Request: a separate label assertion. X-I5-1 accepted, with the absent resolution named as the owner's. X-I5-2 accepted. Windows failures labelled unverified, not harmless |
| A6 | H6-1..H6-6: lock rollback, cancellation, reconciliation, learning-data deletion, cross-process storage on Windows, re-verification of D08e and I04c |
| A1 | H1-1..H1-10, proposals for the owner to forward: atomic creation, CAS, deletion generations, durable publish, notebook identity, page identity (do not infer), expected page count, batch completeness, E3a interfaces, Windows procedures |

## 5. Storage and delivery model results

`I7-STORAGE-DELIVERY-MODELS.md`.

**New models:** `durableFs` (power loss), `journalStore` (journal on the CAS store, two processes)
and `recognitionCoverage`. **I6 additions:** `effectiveLockStrict` and `storeRenderedVerified`.

Every item in the Part E list is covered. Results:

- The durable publish reads the old or the new revision in every power-loss outcome, and never
  corrupt.
  - Without a file sync, some outcome reads corrupt.
  - Without a directory sync, an acknowledged write can be lost.
- An interrupted unlock never reads unlocked in the old epoch.
  - A torn lock record reads locked.
  - An empty store reads locked until an unlocked baseline is durably written.
- An unsynced deletion can resurrect data, so delete-all must sync directories.
- The journal over 400 two-process schedules gives:
  - no duplicate;
  - no delivered-without-document;
  - no upload after cancellation.
- **An absent listing is never treated as proof of non-delivery.** The negative control that trusts
  it produces duplicates, and so does the blind-claim control.
- All mutants are killed. Two mutants survived at first and needed new direct tests.

## 6. Recognition contract proposals

`I7-CONTRACT-RECOGNITION.md`, RC-1..RC-9, a proposal:

| Rule | Proposal |
|---|---|
| RC-1 | Per-snapshot page identity `(snapshotSha256, pageTreeIndex)`. Original page ids are not inferred |
| RC-2 | Page-tree counting; the orphan page object is excluded |
| RC-3 | Expected page count from an independent source; missing, duplicated, out-of-order and partial pages are named |
| RC-4 | Ordering in real exports is unverified |
| RC-5 | Original vs reconstructed provenance. **Order, timing and pressure are never original from a PDF** |
| RC-6 | Incomplete coverage blocks ANSWER and UNLOCK, never LOCK; UNLOCK needs a calibrated confidence |
| RC-7 | LaTeX for math (proposed) |
| RC-8 | Context provenance and permissions |
| RC-9 | Unsupported content and resource limits reported |

The A1-002 mapping and answers to its four questions are included. An executable reference model
backs RC-1..RC-6 and RC-9: 11 tests, 5 mutants killed.

## 7. Combined-tree compatibility results

`I7-VERIFICATION.md` §3.

- Combined tree of all eleven heads on `main`: **3,774 tests, 3,440 pass, 117 fail**, 132 skipped,
  85 todo. No merge conflicts.
- **All 117 failures also fail on the owning branch alone**, by exact identity.
- **0 combination-induced** failures, and 0 failures that disappear in combination.
- The three I6 cross-agent failures (X-I5-1, X-I5-2, X-I6-2) **now pass**.
- No new cross-agent failure.
- The 117 failures are platform refusals on Linux: 89 in A1 files and 28 in main's
  `exportPdf.test.ts`. They are **Windows-dependent and unverified. They are not called harmless.**

Compatibility harness:

| Suite | Result |
|---|---|
| a2 | 32/37 |
| a2activation | 7 pass, 1 fail, 2 todo |
| a2polling | 9/9 |
| a2study | 22/22 |
| hintpolicy | 21/21 |
| hintpolicy-i6 | 8/8 |
| authorization | 10/10 |
| a3science | 5/6 |
| a3academic | 10/12 |
| store | 2 pass, 9 skipped (no A1 VersionedStore) |

## 8. Security dependencies

| Dependency | Who | State |
|---|---|---|
| S6-D08, D08b, D08e: lock rollback; integer epochs; absent locks | A2, A1 → A6 | Open at A2. Agent 5's model fixed (awaiting A6) |
| S6-E10: self-declared local transport (release blocker) | A2/A1 → A6 | Open (reported) |
| Cancellation (H6-2), reconciliation (H6-3) | A2 → A6 | Implementation subject to OD-1/OD-7; verification requested |
| Learning-data deletion (H6-4), G13 decks | A4, A1 → A6 | Open (N7-4) |
| Cross-process storage on Windows (H6-5, W1–W10) | A1 → A6 | Blocked: no VersionedStore (N7-2) |
| S6-I05c: self-declared idempotency | A1 (physical) | Open, waiting on device evidence |
| RC-5 provenance (no false "original") | A1, A2 | Proposal |

## 9. Reliability dependencies

| Dependency | Who | State |
|---|---|---|
| Combined tree without induced failures | A9, A5 | **Met at the I7 cutoff** |
| R9-M10, R9-M11, R9-P01, R9-L02 | A3, A2 → A9 | Open (reported, High) |
| Expected page count (S6-D01d, R-PG-1) | A1 | Open (H1-7) |
| Durable publish on Windows (H1-4) | A1 | Open |
| Resource guard without automatic retry (N7-3) | A8 | Open at the cutoff; post-cutoff change not reviewed |
| Endurance and recovery on the integrated head | A9 | Stage 12 |

## 10. Updated readiness gates

`readiness-gates.json`: **85 gates. 15 passed, 43 pending, 26 blocked, 1 not applicable.**

Newly passed, each on the gate's own acceptance with Agent 5 evidence at the cutoff:
- K-A2-activation;
- K-A2-study-policy;
- S-baseline-lock;
- S-hint-radical;
- R-combined-tree;
- R-journal-model (model level only);
- E2-export (owner-verified Agent 1 report).

The structural test now requires that a passed physical or Windows gate cite an owner-verified
Agent 1 report at the reviewed A1 head. **Only E2-export qualifies.** W-suite, W-storage, W-publish,
H-identity, H-upload, H-multipage, H-recognition and H-first-answer stay unpassed (tested).

17 gates were added. W-laptop-memory is now blocked by N7-3.

## 11. Proposed integration sequence

`I7-INTEGRATION-SEQUENCE.md`: 15 stages.

1. Owner decision approval
2. Shared contract approval
3. Storage and identity foundation
4. Activation and lock safety
5. Recognition and context
6. Academic reasoning
7. Tutoring and learning
8. PDF composition
9. Delivery and reconciliation
10. Advanced features
11. Independent security verification
12. Independent reliability verification
13. Windows acceptance
14. Physical acceptance
15. Final release readiness

Each stage has entry and exit gates and a rollback (revert the stage merge; the safe fallback is
named). All 30 features are placed. **No stage can be entered today**, because stage 1 needs the
owner's decisions.

## 12. Windows acceptance requirements

These are stage 13, on the owner's PC under the laptop rules, run by Agent 1:
- full suite on Windows with **0 failures**, including the 117 identities that fail off Windows
  today;
- the VersionedStore conformance (`store.compat` with no skips);
- two real processes for put-if-absent and CAS, 1,000 races (H1-1, H1-2, A6 W1–W10);
- deletion generations (H1-3);
- the durable publish and deletion mapped to Windows calls, with fault injection (H1-4);
- private-storage security, already passed for snapshots in E2, extended to the new store;
- the laptop rules logged:
  - ≥ 300 MB available;
  - a 30 s stability observation;
  - stop below 300 MB or on instability;
  - sequential execution;
  - no automatic retries.
- Stricter procedure thresholds apply where they exist.

## 13. Physical acceptance requirements

These are stage 14. Each experiment needs the owner's authorization and a request budget:
- multi-page export;
- page-tree order compared with the tablet order;
- deeper folders;
- an expected page count from the device listing;
- stable notebook identity across exports;
- **no inference of page identity**;
- upload with a reconciliation key, including a lost confirmation and delayed listing visibility.
  An absent listing never triggers a re-upload;
- LOCK and UNLOCK on real ink, with calibrated confidence measured by A8;
- real handwriting recognition against the E3 acceptance (ink IoU, CER).

**None is authorized today.** No firmware modification, wireless device contact or native document
write.

## 14. Test results

| Run | Result |
|---|---|
| Agent 5 suites, Node 22 | 325 tests, 215 pass, **0 fail**, 106 skipped, 4 todo |
| Agent 5 suites, Node 24 | 325 tests, 215 pass, **0 fail**, 106 skipped, 4 todo |
| Full suite on the Agent 5 branch (Node 24) | 1,068 tests, 846 pass, 100 fail, 118 skipped, 4 todo. The 100 failing identities are **identical** to `e56ebfd` and main's baseline (Windows-dependent); 0 are new |
| Readiness gates structure | 4/4 |

Mutation checks: all I7 mutants killed, including two re-checked gate mutants.

## 15. Privacy and ownership results

| Check | Result |
|---|---|
| Privacy scan before each checkpoint | 0 findings |
| Staged files | only in `docs/agent5/`, `tests/agent5/`, `tests/integration/agent5/` and `tests/fixtures/agent5/` |
| Production code, shared contracts, mocks, `package.json`, other agents' files | Untouched |
| Data | No real notebook data or personal identifiers |
| Scratch worktrees | Removed. Scratch merges were not pushed |

## 16. Checkpoint commits

| Checkpoint | Commit | Content |
|---|---|---|
| CP1 | `028746d` | Storage and delivery reference models (power loss, journal on the CAS store) |
| CP2 | `3505741` | Owner decisions, handoffs, recognition proposal, model fixes for D08e and I04c |
| CP3 | `4aec434` | Models doc, strict durable lock rule, integration sequence, verification, defect register |
| CP4 | this commit | Readiness gates, dashboard, README index, this report |

## 17. Remote branch verification

After each push, `git ls-remote origin claude/laughing-carson-w2zon4` returned the local `HEAD`
(CP1 `028746d`, CP2 `3505741`, CP3 `4aec434`). CP4 is verified the same way after its push. The
result is reported with the batch hand-over.

## 18. Remaining blockers

1. **Owner decisions.** Nothing is approved: six proposed policies and six open questions. Stage 1
   cannot start.
2. **Agent 1 VersionedStore** (N7-2). Only the snapshot store exists. Storage, learning persistence,
   the delivery journal and lock epochs all depend on it.
3. **S6-D08 lock-record rollback** at A2 (integer epochs plus a durable high-water mark).
4. **D-29 at A3** (High academic correctness), plus the reported R9-M10, R9-M11, R9-P01 and R9-L02.
5. **Expected page count** from an independent source (S6-D01d), and the RC-* interfaces in E3a.
6. **OD-9 at A4:** automatic deck persistence.
7. **N7-3:** resource guard retry vs the no-retry rule (A8).
8. **S6-E10** release blocker (A6 report).
9. **Windows verification** of the 117 platform-dependent identities and of the store on two
   processes. Not done.
10. **Physical evidence:** multi-page export, upload and ambiguous confirmation, deeper folders, real
    recognition. Not authorized.
11. **Integration branch:** not authorized and not created.

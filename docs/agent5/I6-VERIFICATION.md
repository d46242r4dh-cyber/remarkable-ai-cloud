# I6: verification (Part M)

Agent 5, 2026-12-15. Synthetic data only. Node 22 (`/opt/node22`) and Node 24 (`/opt/node24`) on
Linux. Every production checkout was imported read-only from detached scratch worktrees. The
disposable combined tree was never pushed, and it was removed after the run.

**Review cutoff (fixed):**

| Agent | Head |
|---|---|
| A1 | `be2bd55` |
| A2 | `1793905` |
| A3 | `dfdd3f8` |
| A4 | `4e74927` |
| A6 | `e00c4ad` |
| A7 | `2f9dbc7` |
| A8 | `90d80f0` |
| A9 | `0a87d1e` |
| A10 | `7564e67` |
| A11 | `59772f5` |

Later commits are in §6 only.

## 1. Rules applied

- Skips and TODOs are never counted as acceptance.
- Every new safety rule has a positive control.
- Every new reference model was mutation-checked: a rule was removed, and at least one test had to
  fail.
- Failures are compared by **exact test identity**: file plus the parent > child test-name path,
  parsed from TAP (`tapfail.py`). Counts are never compared on their own.

## 2. Compatibility adapters at the cutoff (Node 24; `A5_IMPL_A1..A4` set)

| File | Tests | Pass | Fail | Skip | Todo | Failing cases (expected production-fail markers) |
|---|---|---|---|---|---|---|
| `a2` | 37 | 31 | 4 | 1 | 1 | #4 page-0 gap; #24b D-23; #36b/#36c D-16 vocabulary |
| `a2polling` | 9 | 9 | 0 | 0 | 0 | — |
| `a2activation` (new) | 10 | 6 | 2 | 0 | 2 | S6-D04b explicit baseline; S6-D08 rollback. TODO: OD-4, generated-document interface |
| `a2study` | 22 | 18 | 4 | 0 | 0 | #16c D-06; #19 X-I6-1; ext clarification and not-supported D-24 |
| `hintpolicy` | 21 | 19 | 2 | 0 | 0 | D-28 x = 3; [flow] D-24 |
| `hintpolicy-i6` (new) | 8 | 7 | 1 | 0 | 0 | D-30 radical notation |
| `authorization` | 10 | 10 | 0 | 0 | 0 | — |
| `a3science` | 6 | 5 | 1 | 0 | 0 | D-29 |
| `a3academic` (new) | 12 | 10 | 2 | 0 | 0 | D-29 ×2 (new wordings) |
| `store` | 13 | 2 | 0 | 9 | 2 | 9 skips: interfaces absent at A1 `be2bd55`. 2 TODO: D-21 |

Without the variables, every production case skips (Node 22 and Node 24 alike).

## 3. Reference tests

| File | Tests | Node 22 | Node 24 | Mutation check |
|---|---|---|---|---|
| `storeContract.test.ts` (new) | 17 | pass | pass | 4 mutants (put-if-absent generation check, backup removal, lock-mark check, repair generation check): each killed |
| `identity.test.ts` (new) | 13 | pass | pass | 4 mutants (claim suppression, baseline, coverage, duplicate ids): each killed |
| `deliveryJournal.test.ts` (new) | 22 | pass | pass | 4 mutants. One survived at first, because the length check masked a missing checksum check; a same-length negative case was added, and it is now killed |
| `contextAssembly.test.ts` (new) | 12 | pass | pass | 4 mutants. One survived at first (definitions from budget-excluded blocks); a case was added, and it is now killed |
| earlier files: `activation`, `lifecycle`, `versionedStore`, `contracts`, `authorization`, `readinessGates` | unchanged | pass | pass | — |

All Agent 5 files, without the environment variables:

| Node | Tests | Pass | Fail | Skip | Todo |
|---|---|---|---|---|---|
| 22 | 266 | 156 | 0 | 106 | 4 |
| 24 | 266 | 156 | 0 | 106 | 4 |

## 4. Combined tree at the cutoff

The scratch merge of sources 1–11 (A5 at `e60bc5f`) had **0 conflicts**.

| Run | Tests | Pass | Fail | Skip | Todo |
|---|---|---|---|---|---|
| Combined | 3,070 | 2,761 | **117** | 122 | 70 |
| A1 alone | 812 | 686 | 114 | 12 | 0 |
| A2 alone | 1,180 | 1,068 | 100 | 12 | 0 |
| A3 alone | 1,334 | 1,222 | 100 | 12 | 0 |
| A4 alone | 1,171 | 1,059 | 100 | 12 | 0 |
| A5 alone (= main baseline plus Agent 5 files) | 1,019 | 797 | 100 | 118 | 4 |
| A6 alone | 945 | 657 | 100 | 187 | 1 |
| A7 / A8 / A10 alone | 743 | 631 | 100 | 12 | 0 |
| A9 alone | 753 | 641 | 100 | 12 | 0 |
| A11 alone | 810 | 698 | 100 | 12 | 0 |

**Identity comparison.** Of the 117 combined failures, 114 also fail on their owner's branch alone,
and 3 are caused by the combination. No test fails alone and passes combined. The 100 failures of
the A5 solo run are identical by identity to the I5 baseline.

| Class | Count | Tests |
|---|---|---|
| **Windows-only under Linux** (environmental) | 114 | A1: `storageRoot` 38, `snapshotStore` 30, `cliCommands` 5, `experimentRun` 5, `remediation1c7a` 5, `productionGate` 2, `codeLocation` 1. main: `exportPdf` 28 |
| **Cross-agent: contract disagreement** | 2 | X-I5-1 `recovery.test.ts` "restart during upload … reconciled to exactly one document". X-I5-2 `recovery.test.ts` "a corrupted stored PDF is re-rendered … SAME bytes". Both are unchanged since I5. Proposed resolution: J-1 and J-2 (I6-CONTRACT-DELIVERY) |
| **Cross-agent: expectation mismatch (new, X-I6-2)** | 1 | `render2.test.ts` "every document is a valid, bounded PDF with 'Page i of n'". The precondition `resp.provenance.verified === true` fails for "Solve sin(x) = 0.5": Agent 3 `dfdd3f8` answers "x = 30°, x = 150°" as `numerically-consistent`, `verified: false`. On main's solver the answer was verified. The page-numbering property itself is not violated. Agent 3's more conservative label is consistent with OD-10. **Proposed:** Agent 9 changes the precondition to "the engine produced an answer section", or picks a question that Agent 3 verifies exactly. No production change |

## 5. Classification of every non-passing item (cutoff)

| Category | Items |
|---|---|
| Windows-only failures under Linux | the 114 above |
| Genuine production defects | D-23 (A2); D-24 (A2); D-28 remainder (A2); D-06 #16c (A2); D-30 (A2, new); a2 #4 page-0 gap (A2); S6-D04b explicit baseline (A2); S6-D08 (A2; needs OD-4b); D-29 (A3, wider) |
| Cross-agent compatibility failures | X-I5-1, X-I5-2, X-I6-2 |
| Contract disagreements | X-I6-1 (structural hint rule vs useful hints, OD-5); D-16 vocabulary (#36b/#36c, OD-8); X-I5-1/2 (OD-7) |
| Missing interfaces | A1 store: 9 `store.compat` skips (no CAS, generations or validation); generated-document origin (`a2activation` TODO); positive-identity reconcile metadata (S6-I08, Agent 1 P-UP-5) |
| Expected skips | every production adapter without its variable; `store.compat` 9 (missing interface) |
| Open TODOs (Agent 5 files) | 5 markers: `a2` #28 (D-10 mock idempotency); `store` [ref 40] and [ref 41] (D-21); `a2activation` OD-4 proposal (observed `locked=false`); `a2activation` generated-document interface. The runner reports 4 as todo without the variables and 5 with them. None is acceptance |
| Verified passes | §2 passes, including the positive controls; §3 reference tests; combined-tree identity equality for all 114 environmental failures |

## 6. After the cutoff (reported separately)

The adapters were re-run against the newer heads. The full combined tree was **not** repeated.

| File | Cutoff | After cutoff (A2 `43cd500`, A3 `d4ac3ea`, A4 `1590b78`) |
|---|---|---|
| `a2` | 31/37 | 32/37: #4 page-0 gap fixed |
| `a2activation` | 6/8 | 6/8 (S6-D04b explicit and S6-D08 still fail) |
| `a2study` | 18/22 | **22/22**: D-24 ×2, D-06 #16c and #19 resolved |
| `hintpolicy` | 19/21 | **21/21**: D-28 x = 3 and D-24 flow fixed |
| `hintpolicy-i6` | 7/8 | 7/8 (D-30 open) |
| `a3science` / `a3academic` | 5/6 / 10/12 | unchanged (D-29 open) |
| `authorization`, `a2polling` | pass | pass |

These later results are not used for any gate or dashboard cell until the next review.

Heads also moved without review: A6 `eaf9729`, A7 `6b37729`, A8 `b785333`, A9 `6297609`,
A11 `f9ac8ab`.

# I7: verification (Parts G and J)

All runs are in the cloud container on Linux with synthetic data:
- Node 24 for the full and combined suites, and Node 22 and 24 for Agent 5's own suites;
- `--test-concurrency=1 --test-timeout=60000`;
- no tablet, no laptop, no model calls, no network beyond git.

## 1. Agent 5 tests

| Suite | Node 22 | Node 24 |
|---|---|---|
| Agent 5 suites (`tests/agent5`, `tests/integration/agent5`), without production env | 0 fail | 0 fail |
| I7 new: `durability` (11), `journalStore` (9), `i7ModelFixes` (4), `recognitionCoverage` (11), gate structure (+1) | 36/36 | 36/36 |
| All Agent 5 suites at CP4 | 325 tests, 215 pass, 0 fail, 106 skipped, 4 todo | same |

Full suite on the Agent 5 branch, Node 24, with all I7 work (final run before CP4):
- 1,068 tests: 846 pass, **100 fail**, 118 skipped, 4 todo.
- The 100 failing identities are **identical** to those at the I6 end commit `e56ebfd`, which equal
  main's baseline. 0 are new.
- These 100 are the Windows-dependent identities of `main` (see §3). They are unverified on Windows,
  not harmless.

## 2. Compatibility harness at the I7 cutoff

Production worktrees at the cutoff heads, with `A5_IMPL_A1..A4` set:

| File | Result at the cutoff | Change since I6 |
|---|---|---|
| `a2.compat` | 32 pass, 3 fail, 1 todo | #4 **corrected**. Still failing: #24b (D-23 scope), #36b/#36c (OD-8 vocabulary). #28 is TODO (D-10 mock) |
| `a2activation.compat` | 7 pass, 1 fail, 2 todo | S6-D04b explicit **corrected**. S6-D08 rollback still fails |
| `a2polling.compat` | 9/9 | — |
| `a2study.compat` | 22/22 | D-24 ×2, #16c, #19 **corrected** |
| `hintpolicy.compat` | 21/21 | D-24 flow and D-28 x = 3 **corrected** |
| `hintpolicy-i6.compat` | 8/8 | D-30 **corrected** |
| `authorization.compat` | 10/10 | — |
| `a3science.compat` | 5/6 | D-29 open |
| `a3academic.compat` | 10/12 | D-29 ×2 open |
| `store.compat` (against A1) | 2 pass, 9 skipped, 2 todo | Still skips: A1 has no VersionedStore at `31604ef` (N7-2) |

## 3. Combined tree (Part G)

Method:
- A disposable scratch worktree at `main` `ed69d20`.
- `--no-ff` merges of every cutoff head, in this order: A1, A2, A3, A4, A5 (`e56ebfd`), A6, A7, A8,
  A9, A10, A11.
- Full suite.
- Then each head alone in its own scratch worktree, with the same command.
- Each combined failure is compared by exact identity (file, suite > test name) with the owning
  branch alone. Files that no agent changed are owned by `main`, and are compared with a branch that
  adds only Agent 5's test files.
- **Nothing was pushed. No integration branch was created.** The scratch worktrees were removed.

| Tree | Tests | Pass | Fail | Skipped | Todo |
|---|---|---|---|---|---|
| **Combined (I7)** | 3,774 | 3,440 | **117** | 132 | 85 |
| Combined (I6, for reference) | 3,070 | 2,761 | 117 | 122 | 70 |
| A1 `31604ef` alone | 842 | 713 | 117 | 12 | 0 |
| A2 `73e4584` alone | 1,280 | 1,168 | 100 | 12 | 0 |
| A3 `81bf1bb` alone | 1,433 | 1,321 | 100 | 12 | 0 |
| A4 `47ec426` alone | 1,279 | 1,167 | 100 | 12 | 0 |
| A5 `e56ebfd` alone | 1,032 | 810 | 100 | 118 | 4 |
| A6 `3057d02` alone | 1,119 | 667 | 100 | 349 | 3 |
| A7 `ffd5964` alone | 743 | 631 | 100 | 12 | 0 |
| A8 `c305a6a` alone | 743 | 631 | 100 | 12 | 0 |
| A9 `1bb8b66` alone | 758 | 641 | 100 | 17 | 0 |
| A10 `54828a8` alone | 743 | 631 | 100 | 12 | 0 |
| A11 `2f8deef` alone | 885 | 773 | 100 | 12 | 0 |

Merges: no conflicts.

**Identity comparison:**
- **117 of 117** combined failures also fail on their owning branch alone.
- **0** are combination-induced.
- **0** fail alone but pass when combined.
- The 100 failures of each of A2–A11 alone are exactly main's baseline identities.

| Owner | File | Combined failures |
|---|---|---|
| A1 | `tests/integration/storageRoot.test.ts` | 38 |
| A1 | `tests/integration/snapshotStore.test.ts` | 30 |
| main | `tests/integration/exportPdf.test.ts` | 28 |
| A1 | `tests/integration/cliCommands.test.ts` | 5 |
| A1 | `tests/integration/experimentRun.test.ts` | 5 |
| A1 | `tests/integration/remediation1c7a.test.ts` | 5 |
| A1 | `tests/unit/productionGate.test.ts` | 5 |
| A1 | `tests/unit/codeLocation.test.ts` | 1 |

**The three I6 cross-agent failures are gone in the combined tree.** Each is now a passing identity:

| I6 ID | Identity | Why |
|---|---|---|
| X-I5-1 | `recovery.test.ts` "restart during upload (outcome unknown): not retried blindly; reconciled to exactly one document" | A9 accepts `needs-owner` (OD-7-compatible; H9-2 asks that the absent resolution be named as the owner's) |
| X-I5-2 | `recovery.test.ts` "a corrupted stored PDF is re-rendered from the stored response to the SAME bytes" | A9 accepts ≤ 1 byte-identical copy, or `needs-owner` |
| X-I6-2 | `render2.test.ts` "every document is a valid, bounded PDF with 'Page i of n' on each page" | A9 accepts the engine's honest "not verified" label; the numbering assertions are unconditional (H9-1) |

**New cross-agent failures:** none.

**A1 solo failures grew from 114 (I6) to 117 (I7) by identity:**
- 6 new: renamed and new production-gate and storage-root tests after the 2026-12-14 activation;
- 3 removed (renamed);
- every one fails on Linux with a platform refusal ("unsupported platform", "root is not a drive
  path").

**Windows-dependent failures are not dismissed.** All 117 are platform-dependent on this Linux
runner. Agent 1 reports its suite as 842/842 on Windows. Agent 5 has **not** verified that, and
cannot without Windows. They stay "Windows-dependent, unverified" until stage 13 (Windows acceptance)
shows 0 failures on Windows.

## 4. Mutation checks

All I7 mutants were killed. The list is in `I7-STORAGE-DELIVERY-MODELS.md` §6. Two mutants survived
on their first run (the lease check in `send`, and a corrupt lock record read as unlocked). Each led
to a new direct test, after which it was killed.

## 5. Privacy and ownership (Part J, before each checkpoint)

| Check | Result |
|---|---|
| `node scripts/privacyScan.ts` | 0 findings at every checkpoint (local denylist not present in the cloud) |
| Staged paths outside `docs/agent5/`, `tests/agent5/`, `tests/integration/agent5/`, `tests/fixtures/agent5/` | none at every checkpoint |
| Production code, shared contracts, mocks, `package.json` | unchanged by Agent 5 |
| Other agents' files | unchanged (read-only scratch worktrees) |
| Real notebook data, personal identifiers, credentials | none. All fixtures are synthetic |
| Model calls, model downloads, new dependencies | none |

# I5: activation and delivery remediation coordination (Part C)

Agent 5, 2026-12-15. Coordination is with Agents 2 and 6, and covers D-01, D-03, D-04, D-16, D-20, D-22 and D-23, plus D-26 and D-27, which are new in I5.

All findings are **advisory**. Agent 2's production code was not modified, and Agent 1 is not instructed.

## 1. Expanded compatibility tests

| File | Path exercised | Tests | Result with `A5_IMPL_A2` @ `6f586fc` | Without env |
|---|---|---|---|---|
| `tests/agent5/compat/a2rig.ts` | Shared rig, extracted from `a2.compat` in I5. It adds optional `memory`, `preferences` and `reply`. | — | — | — |
| `tests/agent5/compat/a2.compat.test.ts` | `handle()`, `baseline()`, delivery coordinator, reconciliation | 37 | 22 pass, 13 fail, 1 skip, 1 todo (unchanged by the refactor) | skipped, plus 1 todo |
| `tests/agent5/compat/a2polling.compat.test.ts` (**new**) | **Normal polling path**: change, full export, `handle()`, delivery pass. No explicit `baseline()` except in the contrast test. | 9 | 5 pass, 4 fail | 9 skipped |

**Historical reproduction:** the same 5/4 result occurs at the original commits `1046a27` and `4cabfb6`.

**`a2polling.compat` tests:**

| Test | Result | Defect |
|---|---|---|
| [D-01 contrast] explicit `baseline()` refuses an incomplete batch | pass | Agent 9's observation, reproduced |
| [D-01 polling] recognition failure on the first poll after unlock; the locked-period ANSWER must never activate | **fail** (answered once) | D-01 |
| [polling] commands written during a lock between two unlocked periods are suppressed | pass | — |
| [polling] after lock and unlock, a command answered in the earlier epoch is not answered again | pass | — |
| [D-03 polling] a response from an earlier epoch is never uploaded by a later delivery pass | **fail** (uploaded once) | D-03 |
| [D-23 policy] cancellation during an upload that may have reached the tablet stays unknown and is never retried blindly | pass | OD-1 part 3 |
| [D-27] an upload result with a wrong key or unknown status is not treated as delivered | **fail** | D-27 (new) |
| [D-26] two coordinators never upload the same response twice | **fail** (2 uploads) | D-26 = S6-D06 (new) |
| [immutability] the bytes sent are the bytes stored at composition, on every attempt | pass | — |

## 2. The Agent 9 discrepancy, resolved

Agent 9 reports that the partial-baseline case passes (`tests/reliability/agent9/activation.test.ts:36`, "A5 'partial baseline' …"). Agent 5 reports D-01 as open. **Both are correct, because they test different paths.**

**Agent 9's test:**
- It calls `h.flow.baseline(nb, exportPages, signal)` explicitly (line 41). That function does refuse an incomplete batch; this file's contrast test reproduces it.
- It then uses the **unchecked** `h.engine.completeBaselineSweep(epoch, …)` (line 49), which Agent 6 asks to remove (S6-D01/D02).

**The normal product path never calls `baseline()`.** After a PC unlock, the first `handle()` on a notebook establishes the baseline implicitly.

[D-01 polling] reproduces the defect on that path:
1. First poll after unlock: page 0 fails recognition.
2. The next poll reads it.
3. The ANSWER written during the lock is answered.

**Conclusion:** a passing explicit-baseline test is **not** evidence for the polling path. D-01 stays open. Both tests are kept: the contrast test protects Agent 9's observation from regressing.

**Advisory note N-1 to Agent 9** (via the coordination conversation; no Agent 9 file was changed):
- Add a polling-path variant of the partial-baseline case.
- Switch line 49 to `completeBaselineSweepChecked` once Agent 2 removes the unchecked sweep.

## 3. Required properties: status at Agent 2 `6f586fc`

| # | Property | Status | Evidence | Defect | Fix owner |
|---|---|---|---|---|---|
| 1 | Epoch invalidation: a response from an earlier epoch is never delivered | **Fail** | `a2polling` [D-03 polling]; `a2.compat` K-7(8) | D-03 (S6-I01) | A2 |
| 2 | Locked-period commands suppressed on the polling path | **Fail** under partial recognition; passes otherwise | [D-01 polling]; [polling] lock-period | D-01, D-04 | A2 |
| 3 | Conservative copied-notebook handling | **Fail** | `a2.compat` ext D3 | D-22 | A2, with A1 for identity (P3) |
| 4 | Fail-closed incomplete baseline | Fail on `handle()`; pass on `baseline()` | §2 | D-01 | A2 |
| 5 | Cancellation prevents later automatic delivery | **Fail** when the pass aborts before transport | `a2.compat` #24b | D-23 (OD-1) | A2 |
| 6 | Immutable bytes | Pass when the stored PDF is intact; **fail** when it is missing or damaged (re-render) | [immutability]; `a2.compat` K-6(13), #36b, #36c | D-16 | A2 |
| 7 | Validated upload outcomes | **Fail** | [D-27] | D-27 | A2 (validation); A1 (transport fields) |
| 8 | Single-owner delivery reservation | **Fail** | [D-26] | D-26 (S6-D06) | A2 |
| 9 | Safe reconciliation (by `responseId`, never by title; an absent listing is not proof) | **Fail**: "absent" re-uploads | `a2.compat` K-4(10) | D-20 (S6-I05) | A2 |
| 10 | No blind retries | Fail (via D-20 and D-23) | as above | D-20, D-23 | A2 |

**Remediation order (advisory, for Agent 2):**
1. D-03 and D-01: the epoch is stored on the entry and re-read before transport; the baseline is established only from a complete, recognized batch on `handle()`.
2. D-26 and D-27: `claimDelivery` CAS, and result validation (P2 F3 and F4).
3. D-20 and D-23: reconciliation never re-uploads; cancellation follows OD-1.
4. D-16: no re-render after any attempt; `contentSha256` is checked.
5. D-22: depends on P3 identity.

**Agent 6 confirms each closure independently** (S6-D01..D06, I01, I05).

## 4. Guarantees that need Agent 1's device or storage layer

| Guarantee | Why the Agent 2 code alone cannot provide it | Agent 1 evidence needed |
|---|---|---|
| A cancelled transport call that reports `not-sent` really sent nothing (OD-1) | Only the transport knows whether bytes left the PC | B3 transport classification, `UploadError.uploadOutcome` |
| Reconciliation semantics (`absent-verified`) | A listing may lag. Verified absence needs device evidence. | B3 listing behaviour; `verifiedAbsenceEstablished` stays false until then |
| Tablet idempotency | The tablet is assumed non-idempotent | `UploadGuarantees.idempotentUploads` (proof, or stays false) |
| Lock and epoch persistence across restart and power loss | Needs flush and an exclusive-create primitive on NTFS | P-ST-4 (20 kill points), SA-04 |
| Cross-process single owner | `claimDelivery` needs a real CAS store | Windows store with two processes racing (P2 acceptance 2) |
| Stable notebook and page identity | Copied notebooks and pages | B1/B2 identity evidence (P3) |
| Complete export (`expectedPages`) | Only the device knows the page count | Export result with `expectedPages` |
| At-least-once change detection (A9 R9-A01) | The mock delivers each event once | Polling contract: re-export until a complete batch succeeds |

The PC lock commands are an Agent 1 surface (OD-4). None of these is requested by this document. They are listed for the coordination conversation that manages Agent 1, and they must not interrupt B2 preparation.

## 5. Update at the refreshed Agent 2 head `3157df8`

Agent 2 landed remediation checkpoints `bbcd834` (activation and lock lifecycle), `29bd121` (delivery and reconciliation), `66eadb1` and `3157df8`. The same unchanged tests were run at every intermediate commit.

| File | `6f586fc` | `bbcd834` | `29bd121` | `3157df8` |
|---|---|---|---|---|
| `a2polling` (9) | 5 pass / 4 fail | 6 / 3 | **9 / 0** | **9 / 0** |
| `a2.compat` (37; plus 1 skip and 1 todo in each column) | 22 / 13 | 27 / 8 | 31 / 4 | **31 / 4** |

**Positive controls** were added in I5 so the passes cannot be vacuous:
- [D-01 polling]: a new ANSWER after unlock is answered.
- [D-27]: a confirming result is delivered.

Both controls pass at `3157df8`.

**Required properties (§3) at `3157df8`:**

| # | Property | Status |
|---|---|---|
| 1 | Epoch invalidation | **Pass** |
| 2 | Locked-period suppression | **Pass** |
| 3 | Conservative copied-notebook handling | **Pass** (ext D3); final semantics depend on P3 |
| 4 | Fail-closed incomplete baseline | **Pass** for recognition failures. **Fail** for an export that omits page 0 (K-7 #4). |
| 5 | Cancellation prevents later automatic delivery | **Fail** (D-23, awaiting OD-1) |
| 6 | Immutable bytes | **Pass** for safety. The terminal state `needs-owner` vs `failed` is a P2 vocabulary decision. |
| 7 | Validated upload outcomes | **Pass** |
| 8 | Single-owner reservation | **Pass** in-process. The cross-process proof needs the P2 store. |
| 9 | Safe reconciliation | **Pass** |
| 10 | No blind retries | **Pass**, except D-23 |

**Remaining Agent 2 activation and delivery items:**
- D-23, after the owner decides OD-1.
- The page-0 export gap (D-01 residual).
- The D-16 terminal-state vocabulary (P2).

Agent 6 confirmation is still required for every closure.

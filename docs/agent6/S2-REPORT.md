# Agent 6: S2 security verification report

**Branch:** `claude/gracious-ptolemy-diqzze`. It continues from the S1 checkpoint `2334d59`; all S1 work is preserved.

**Write scope respected:**
- only `docs/agent6/` and `tests/security/agent6/` were changed;
- no production code, shared contract, configuration, hook or other agent's file;
- no merge, pull request, integration branch or force-push.

**Data and environment:** synthetic data only. No device, real notebook, owner computer, Ollama or external system was used, and no dependency was added.

## 1. Updated findings register

See [S2-FINDINGS-REGISTER.md](S2-FINDINGS-REGISTER.md). It has 66 rows: all 57 S1 IDs, plus C05, G10, I06, I07, I08, F14, F15, K05 and the sub-case I01b.

**Status:**
- 3 Fix independently verified (F01, F02, E06);
- 1 Partially resolved (G01);
- 4 Awaiting contract decision (C05, G10, I05, F15);
- 1 Awaiting physical verification (C04);
- 57 Open.

**Medium count:** the S1 report's "11" was an error. S1 listed 10 Medium findings. At S2 there are 10 distinct unresolved Medium findings: D03, D04, I01, E01, E02, G01, G02, F03, K01, C05.

## 2. Independently verified corrections

| ID | Commit | Evidence |
|---|---|---|
| S6-F01 | Agent 3 `5c2972a` | Exact results with ✓ checks: log(100)=2, log(1000)=3, log(0.01)=−2, log(1)=0, log₂(8)=3. log(0) and log(−10) undefined. log(10²⁰⁰) refused unverified. The TODO is converted to an invariant |
| S6-E06 | Agent 2 `6f586fc` | New end-to-end hint-mode test. It **fails at `4cabfb6`** ("withheld answer persisted") and **passes at `6f586fc`**: the withheld answer is in neither the response nor any store namespace, and the shown hint is kept |
| S6-G01 (partial) | Agent 4 `06c240d` | `deleteAllLearningData` removes every Agent 4 record kind, leaves memory disabled and leaves foreign keys alone (2 invariants). It is not wired to the user-facing delete-all, and decks are still collected while memory is off |
| S6-F02 | Agent 3 (S1) | Still holds |

**Not resolved:** S6-D01, D02, D03, D04, I01 and E01 are still reproduced at the latest heads. G02 is still reproduced at `06c240d` (Agent 4 did not change since). No owner reported a fix for any of them.

## 3. Remaining open findings (release-blocking)

- **High:** D01, D02.
- **Activation and delivery:** D03, D04, I01 (+ I01b), E01, I05.
- **Model input:** E02 (114/114 synthetic token forms survive neutralization; runtime effect not yet verified).
- **Learning memory:** G01 (partial), G02, G10.
- **Storage:** C05.
- **Verification missing:** J01, C04.

Everything else is in the register.

## 4. Updated regression results

**Suite:** 133 tests across 9 test files plus 1 fixture module.

- **Agent branches:** 0 failures on all nine agent heads, and no unexpected TODO pass.
- **Main:** 25 pass and 108 skip.
- **Full `npm test` on main:** 876 tests, 656 pass, 100 fail, 120 skip. The 100 failures are the pre-existing Node 22 baseline, unchanged from S1, and none are in Agent 6 files.
  - **S4 correction:** this attribution is wrong. The 100 failures are Windows-only storage safety checks refusing to run on Linux (64 of them `Storage refused: unsupported platform`, the rest Windows path forms and storage-dependent exit codes), as SECURITY-AUDIT.md §5 already found in S1 and Agents 7 and 8 report. They are not Node-version failures. Not verified on Windows or Node 26. See S4-RELEASE-GATES.md §4.

Details are in [SECURITY-REGRESSION-PLAN.md](SECURITY-REGRESSION-PLAN.md) §3a.

**Test defect corrected:** one of my own new rules fired on a prose string at Agent 3 `b8cbdf6`. The rule is fixed, and the negative control was re-run.

## 5. Activation acceptance results

`acceptance.test.ts` wires the real Agent 2 modules.

**Pass:**
- steps 1–3 (locked → nothing processed);
- step 9 (exactly one answer);
- steps 10–12 (lock during generation → nothing delivered);
- moved ANSWER not re-answered;
- ANSWER copied within a notebook not re-answered;
- five looks → one model call.

**TODO-fail:**
- steps 4–8: 2 locked-period ANSWERs executed (D01/D02);
- lock after composition → delivered (I01);
- crash during lock persistence → unlocked (D03);
- first-look LOCK AI not applied (D04).

See [ACTIVATION-SECURITY.md](ACTIVATION-SECURITY.md) §5.

## 6. Storage requirements

See [STORAGE-ACCEPTANCE.md](STORAGE-ACCEPTANCE.md).
- K-1 is sound in design.
- Two specification defects:
  - **C05:** `.`, `..`, device names and NTFS case and trailing-dot aliases are allowed as keys;
  - **G10:** retained revisions keep removed learning data.
- Requirements SA-01 to SA-14, including:
  - exclusive-create publish;
  - power-loss lock rollback mitigations;
  - a per-class fail-closed mapping for corrupt records;
  - no-follow opens;
  - ancestor ACLs;
  - per-class retention.
- 16 synthetic acceptance cases.

## 7. Ollama requirements

See [OLLAMA-SECURITY-REVIEW.md](OLLAMA-SECURITY-REVIEW.md). It has 30 checklist items, numbered by group from O-01 to O-44, covering:
- the loopback endpoint and a single path;
- a field allowlist (no `raw`, `template`, `tools` or `context`);
- no redirects, no proxy and no pulls;
- refusing rather than truncating input;
- byte caps, deadlines, cancellation and late-reply rejection;
- strict response validation and privacy-preserving diagnostics.

**Chat-template tokens:**
- **Reproduced:** the neutralization gap.
- **Not reproduced:** the runtime parsing of those tokens.
- A reference neutralizer proves the fix is achievable.
- A physical canary procedure is included.

No Ollama provider exists yet on any branch.

## 8. Upload requirements

See [UPLOAD-SECURITY.md](UPLOAD-SECURITY.md). It covers 15 adversarial scenarios on a non-idempotent simulated tablet.

**Holding:** lost confirmation, crash, cancellation, a lock while unknown, and owner abandonment.

**Reproduced failures:**
- I05: an absent listing → duplicate upload;
- I04: altered stored bytes uploaded;
- D06: two coordinators → duplicate upload;
- I01b: a lock during reconcile → uploaded anyway.

**New, by reading:** I06, I07, I08.

Requirements UP-01 to UP-10. Agent 5's K-4/K-5 model passes the same scenarios.

## 9. Learning privacy verification

See [LEARNING-PRIVACY-VERIFICATION.md](LEARNING-PRIVACY-VERIFICATION.md). L-01 to L-16 were checked at Agent 4 `06c240d`.

**New resurrection cases:**
- G04b: a racing session survives delete-all;
- G05b: a stale deck save restores deleted notes;
- G01c: new notes recreate a deck after delete-all.

No forensic-erasure claim is made.

## 10. Physical acceptance handoff

See [PHYSICAL-ACCEPTANCE-PLAN.md](PHYSICAL-ACCEPTANCE-PLAN.md). It is a **proposal only**, for Agent 1 to place into its batches with owner authorization.

It contains 30 checks in 5 areas:
- USB route and disconnection;
- Windows storage;
- activation and cancellation on synthetic notebooks;
- local AI;
- upload reconciliation.

Agent 1's request budgets, RAM thresholds, gate procedure, record rules and no-retry rule are preserved unchanged.

## 11. Updated integration gates

See [SECURITY-ACCEPTANCE-GATES.md](SECURITY-ACCEPTANCE-GATES.md).
- **New gate:** G-I1 (integration branch review).
- **Updated gates:** G-A1, G-J1, G-S1, G-U1, G-U2 and G-L1, with the S2 blocking findings.
- **Contract requirements:** six new ones (9–14).

Cloud scan limits, hooks and commit metadata are in [REPOSITORY-SECURITY.md](REPOSITORY-SECURITY.md).

## 12. Latest commit and remote verification

Recorded in the final chat report, after the push of this file.

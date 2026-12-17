# Agent 6 S4: security hardening and integration acceptance (report)

**Scope.**
- Agent 6 is the independent security, privacy and adversarial verification lead.
- Write scope is `docs/agent6/` and `tests/security/agent6/` only.
- No production code, shared contracts, other agents' files, devices, owner network, laptop or models were touched.
- No merges, pull requests or force-pushes.
- S3 (`e00c4ad`) is accepted as a verification milestone. It is **not** production security approval, and neither is this report.

**Fixed review cutoff:**

| Agent | Head |
|---|---|
| A1 | `be2bd55` |
| A2 | `1793905` |
| A3 | `40e50b3` |
| A4 | `4e74927` |
| A5 | `c69b677` |
| A7 | `2f9dbc7` |
| A8 | `90d80f0` |
| A9 | `0a87d1e` |
| A10 | `7564e67` |
| A11 | `59772f5` |
| main | `ed69d20` |

Commits after the cutoff are listed in §18 and are not reviewed.

## 1. Findings register
See `S4-FINDINGS-REGISTER.md`. It adds the categories IV, OR, PV, SY, CD, WD, PD and UN, and every finding has a category. S4 records ten new findings: D08b, D08c (boundary), G11c, G13, C05d, I08b, G14, F16, F17 and F07r.

## 2. Verified corrections (IV or PV, at the cutoff)
- **S6-I03 (IV).** If the delivery-pending journal write fails, nothing is uploaded.
  - At `6f586fc` the transport was called; at `1793905` it is not.
  - After the attempt lease expires, the entry is escalated to the owner (`needs-owner`). It is never re-sent automatically.
- **S6-F07 (PV).** Linear-algebra checks in `linalg.ts` are real at `40e50b3`. At `7526181` they were literal `passed: true` and labelled singular results "verified".
  - Residual F07r: `solve.ts` names a substitution check it never performs, for systems with no solution or infinitely many solutions.
- All S2/S3 verified fixes (D01–D03, I01, I02, I04–I07, E01, E02, H01, D06, G-series, F-series from S3) still pass at the cutoff heads.

## 3. Remaining findings by severity
- **Medium (3, unchanged):** D04b, K01 (compensated), C05 (awaiting decision and store).
- **Low-Medium:** D08/D08b, I05c, E07, G11/G11b (production store), G11c, G10/G10b, F16.
- **Low:** I04b, I08/I08b, E03, E05, D05, G13, C05d, G14, F07r, F09, F11, F12, F13, F15b, F17, C01, C02, B01–B03, B08, K02, K05, K06.
- **Info:** D08c.
- **High or Critical:** none.

## 4. Activation (`s4Activation.test.ts`, 17 tests)
**Invariants that hold at `1793905`:**
- a corrupt, truncated, wrong-version or extra-field lock record reads as locked;
- a missing lock record reads as locked, and after a PC unlock it gets a new epoch; commands written during the gap are baselined, not executed (a twin test shows a new command is answered);
- an older **locked** record restored is harmless;
- a rolled-back ledger record does not cause a second generation or a second upload;
- a recognition result arriving after cancellation is not acted on;
- a lock arriving during generation prevents delivery, including after a later unlock.

**TODOs:**
- **D08b**: rollback of the lock record alone re-authorizes a stale response;
- **D08c**: whole-store restore, a boundary marker;
- **E07**: neutralization of model text;
- carried from S3: D04b and D08.

**Threat model stated:**
- T1 (single-record rollback) and T2 (missing or corrupt record) are covered by C-S3-1.
- T3 (several records restored together) is **not**. No rollback resistance against T3 is claimed.

## 5. Delivery (`s4Delivery.test.ts`)
- I03 is verified (§2).
- An "absent" listing never authorizes another upload, however often it is repeated. Only an owner decision releases exactly one retry.
- Results naming another request, with a wrong-case status, or with a missing key are recorded as unknown. They are never recorded as delivered or as not-sent.
- **I08b (new):** identical titles within a minute. A title-only listing marks a never-delivered response as present.
- Still open from S3: I04b (composition-time binding), I05c (self-declared idempotence), I08 (reconcile identity).
- Duplicate coordinators (D06) remain verified, in memory only.
- No physical uploads were made.

## 6. Cross-process storage (`s4CasStorage.test.ts`)
**Method.**
- Agent 4's CAS protocol (`b9eef59`..`4e74927`) was tested over an **Agent 6 synthetic versioned store**, written independently of Agent 4's own fixture.
- The model's guarantees are stated in the file. Durability and file-system semantics are not modelled.

**Verified at protocol level (SY):**
- two concurrent writers are both kept, with a real CAS conflict asserted;
- a naive read-modify-write negative control does lose an update;
- creation never replaces an existing or tombstoned record;
- conflict recovery is bounded at retries + 1 attempts;
- a corrupt record is reported, not overwritten, and still removable;
- a corrupt deletion epoch fails closed;
- a stale writer finishing after delete-all leaves no live data;
- a write racing a memory-off switch is compensated without destroying earlier data;
- a crash during delete-all hides everything immediately, and recovery removes the rest.

**Open:**
- G11c: a missing or rolled-back deletion epoch resurrects records;
- C05d: dotted keys versus the proposed key rule;
- G11/G11b: production store not shipped by Agent 1;
- Agent 6 created no storage implementation.

## 7. Learning privacy
- Memory-off with deletion leaves no live content.
- Writes while memory is off store nothing.
- **G13:** intentional flashcards are blocked while memory is off, and are deleted together with automatic memory.
- G10/G10b await C-S3-3. Agent 5's P2 now proposes removing older revisions in the same operation; Agent 6 recommends approval.
- There is no per-course or per-session delete API yet (requirement R-DEL-5 in the recommendations).
- No forensic-erasure promise is made, and the recommendations give approved wording.

## 8. Local AI
- No provider adapter exists on any head at the cutoff. Agent 2's `LlmProvider.local` is a self-declared boolean.
- Exact-loopback, redirect, proxy, response-limit, deadline and late-response behaviour therefore cannot be tested against an implementation. They are written as AI-1 acceptance criteria (S4-RELEASE-GATES §2.6).
- Agent 2's bounded calls, token neutralization and structured parsing remain verified (S3 tests at `1793905`).
- **E07** is still open. Generated PDFs must be excluded from monitoring by the watcher (B4, R-A1-3); a test cannot show that until a watcher exists.
- No Ollama run and no model downloads.

## 9. Academic correctness (`s4Academic.test.ts`, `s4Evidence.test.ts`)
**Reproduction work.**
- A subagent drafted `s4Academic.test.ts` under Agent 6's direction.
- Agent 6 then independently re-ran it at `40e50b3` and at `7526181`, re-reproduced F16, F17 and F07r by direct calls, and scanned it for vacuous assertions.

**Results:**
- F07 is partially verified (PV).
- F09, F11, F12 and F13 **still reproduce at the cutoff**. S3 recorded them as "fix reported"; that is corrected.
- New: F16 (a limit target in scientific notation is misread, giving a wrong answer that carries a ✓ numerical check) and F17 (the sqrt derivative is printed wrongly).

**Evidence labels:**
- Unverified, failed, unsupported and undefined results never get the verified label.
- Approximate values are disclosed.
- Model output cannot forge curated, standard-hint or engine labels; the negative control confirms the curated label is real.
- **G14:** failed-check detection depends on free text (first line, the `✗` marker only).

## 10. Recognition (`s4Recognition.test.ts`, plus detector tests in `s4Activation`)
- An equals sign never activates, in 10 forms as both text and math.
- Decorated, multi-line, lower-case, math-block and shared-line commands never activate.
- Thresholds cannot be configured below the floor (ANSWER ≥ 0.9, UNLOCK ≥ 0.95, floor 0.75 unchanged).
- **Agent 8 dataset (71 cases):**
  - nothing struck, printed, embedded in a PDF text layer, copied, historical, incomplete or written while locked is labelled activating;
  - every plausible LOCK AI with unresolved evidence is `lock` or `lock-unresolved`;
  - UNLOCK is eligible only from clean, complete ink in the AI Control notebook while locked;
  - a mutation that flips one struck case to `answer-eligible` is caught.
- **Agent 11 equals prototype:** never assists without ANSWER under the current policy. Automatic mode needs both the preference and a separate owner approval, which does not exist.
- **Accuracy versus authorization:** sec-103 (two readers agree on a misread) is an accuracy risk the authorization layer cannot see. It is recorded as a residual risk.

## 11. Repository privacy (`s4Privacy.test.ts`, `privacyRules.ts`)
- **Research rules (not a boundary, not wired to hooks):**
  - case-insensitive Windows profile paths, Linux and macOS home paths, JWT, Bearer, private-network URLs, device-serial shapes, machine metadata, child-process errors containing paths;
  - placeholders are allowed;
  - documented false negatives FN-1..6 are asserted as still missed;
  - Agent 6's own directories are clean under these rules.
- **K06 / K06b:** the shared scan misses all of these shapes (TODO, owner Agent 1).
- **K05 / K05b (`2f9dbc7`):** exact OS release, CPU model and raw child stderr are stored in benchmark results. Today these are cloud values. They would become owner-PC values if run there.
- **Exit codes:**
  - the shared scan exits 1 on a finding and 0 when clean;
  - the S3 incident is reproduced: `| tail` masks a failing scan, and `pipefail` preserves the failure;
  - every Agent 6 checkpoint gates on the scan's own exit code.
- No real credentials or private data were committed. All samples are assembled from fragments at runtime.

## 12. Contract recommendations
See `S4-CONTRACT-RECOMMENDATIONS.md`. Summary:
- **C-S3-1:** integer epochs, and an HWM written on every transition; T3 out of scope.
- **C-S3-2:** Agent 5's key rule, plus Agent 4's key migration.
- **C-S3-3:** logical deletion, same-operation revision cleanup, a fail-closed deletion epoch, no forensic promise.
- **C-S3-4:** flashcards separated from automatic memory.
- **C-S3-5:** structured evidence classes.
- **C-S3-6:** owner-only release; idempotence only with proof; reconcile by id and hash, never by title.

Agent 5's I5 proposals were reviewed:
- the stricter delivery rules are adopted;
- "HWM in the ledger" is accepted only if it is written on every transition;
- X-I5-2 re-render is accepted only after I04b is fixed.

All of these remain **proposed until the owner approves them**.

## 13. Integration matrix
See `S4-RELEASE-GATES.md` §1.

| Milestone | Status |
|---|---|
| B2 | Isolated-ready under its own authorization |
| B3, B4, AI-1, LS | Not ready |
| Recognition | Research only |
| B5 | Not safe |
| Production | Not authorized |

## 14. Physical proposals
See `S4-RELEASE-GATES.md` §2–3. It contains:
- criteria for PDF retrieval, snapshot storage, upload, reconciliation, monitoring, local AI, learning storage and end-to-end activation;
- the owner's 300 MB rule, quoted verbatim, which supersedes the earlier planning value. PHYSICAL-ACCEPTANCE-PLAN is annotated;
- a sanitized handoff to Agent 1 (8 items, by finding ID only).

Request budgets and authorization requirements are unchanged. No physical experiment is authorized for Agent 6.

## 15. Test results
**Agent 6 suite (22 files, 282 tests) at every cutoff head: 0 failures and no unexpected passes.**

| Head | Pass | Skip | TODO |
|---|---|---|---|
| A1 `be2bd55` | 35 | 240 | 7 |
| A2 `1793905` | 140 | 126 | 16 |
| A3 `40e50b3` | 59 | 213 | 10 |
| A4 `4e74927` | 79 | 194 | 9 |
| A5 `c69b677` | 58 | 218 | 6 |
| A7 `2f9dbc7` | 34 | 243 | 5 |
| A8 `90d80f0` | 40 | 239 | 3 |
| A9 `0a87d1e` | 34 | 245 | 3 |
| A10 `7564e67` | 34 | 245 | 3 |
| A11 `59772f5` | 37 | 242 | 3 |
| main `ed69d20` | 34 | 245 | 3 |

- Every TODO was checked to fail for its stated reason. Expected failures never count as acceptance.
- **Full `npm test` on main (Node 22.23.5):** 743 tests, 631 pass, 100 fail, 12 skipped.
- **Baseline attribution corrected.** All 100 failures are Windows-only storage safety checks refusing Linux: 64 fail with `unsupported platform`, and the rest are Windows path forms and storage exit codes. They are not Node-26 failures.
  - SECURITY-AUDIT §5 (S1) had this right. The S2/S3 documents carried the wrong attribution and are now annotated.
  - Not verified on Windows or Node 26 (S4-RELEASE-GATES §4).

## 16. Non-vacuity and negative-control evidence
- Every new invariant has a positive twin or control. Examples:
  - an intact world answers;
  - a stale response is delivered when there is no rollback;
  - an uncontended write succeeds;
  - a journaled attempt is delivered once;
  - a correct system is verified;
  - the detector does find a clean ANSWER.
- Negative controls show that the harness can fail:
  - a naive read-modify-write loses an update;
  - the naive outcome function activates tainted cases;
  - the shared scan detects its documented shapes;
  - `| tail` masks a failing exit code.
- **Mutation checks:**
  - an Agent 8 label flip is caught;
  - TODOs reproduced at old heads: I03 at `6f586fc`, F07 at `7526181`.
- **Helper defects found and fixed before commit:**
  - a wrong bbox field name (`w/h` instead of `width/height`) in the detector tests, which made one shared-line test fail spuriously;
  - two G11c preconditions that were vacuous until an epoch record existed;
  - a placeholder subnet allowance (`10.11.99.x`) in the research rules.
- One weak draft test (a PDF-type assertion presented as a monitoring check) was removed rather than kept as false evidence.

## 17. Privacy and ownership
- Before each commit:
  - the staged files were checked to be only under `docs/agent6/` and `tests/security/agent6/`;
  - `node scripts/privacyScan.ts` reported 0 findings, gated on its exit code.
- **Commit metadata at the new heads:** only no-reply addresses. Human author names are not repeated here.
- **Local list:** the failing-test list contains temporary paths, so it stays in the scratch area and is not committed.
- No private data, credentials or real notebook content were used.

## 18. Checkpoints and remote verification
- S4 checkpoint 1: `22d78b9` (tests). Local and remote were verified equal after push.
- S4 checkpoint 2: docs, academic tests and baseline correction. Its hash is recorded in the chat report after push.

**Newer unreviewed commits after the cutoff (swept with the unchanged suite only, not reviewed):**

| Agent | Head |
|---|---|
| A2 | `43cd500` |
| A3 | `d4ac3ea` |
| A4 | `4dae8cf` |
| A5 | `55b42c5` |
| A7 | `6b37729` |
| A8 | `2e26322` |
| A9 | `6297609` |
| A11 | `f9ac8ab` |

- 0 failures on all of them.
- At A3 `d4ac3ea` ("S6-F09, F11, F12, F13 remediation"), the **F09, F11 and F13 TODOs pass unexpectedly**. These are candidate fixes for the next review. They are **not** independently verified and stay TODO.
- F12, F16, F17 and F07r still fail there.

## 19. Remaining production blockers
1. **Activation:**
   - D04b;
   - D08/D08b, with a C-S3-1 decision, and an explicit owner decision on T3 (D08c);
   - E07, with generated documents excluded from the watcher.
2. **Delivery:**
   - I04b (composition-time hash);
   - I05c (idempotence by proof only);
   - I08/I08b (reconcile identity), which needs P-UP-2 and P-UP-5 measurements.
3. **Storage and privacy:**
   - Agent 1's K-1 store, passing `s4CasStorage` across real processes (G11/G11b);
   - G11c, G10/G10b, G13, C05/C05d, with decisions C-S3-2/3/4.
4. **Local AI:** a provider adapter meeting the AI-1 criteria; owner-run P-AI checks.
5. **Academic:** F16, F07r, F17, F12; verification of the post-cutoff F09/F11/F13 fixes; G14 and C-S3-5 (structured evidence).
6. **Watcher:** B01–B03 and B08.
7. **Repository:** K01, K05, K06.
8. **Windows:** C01 and C02, plus the owner-run Windows storage checks; Node 26 / Windows suite evidence.
9. **Physical:** B2–B5 under the owner's authorization, the 300 MB rule and Agent 1's budgets.

**Production activation is not authorized by Agent 6.**

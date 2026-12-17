# Security acceptance gates (recommendations to Agent 5 and the owner)

Agent 6 recommends these gates. Agent 6 does **not** approve contract changes or merges. Agent 5 owns contracts and integration planning, and the owner approves merges. Agent 1's physical gates, budgets and thresholds take precedence wherever they overlap.

**Updated for S2 (2026-12-15).** Statuses come from [S2-FINDINGS-REGISTER.md](S2-FINDINGS-REGISTER.md).

## 1. Gates

| Gate | Before | Criteria | Blocking findings (open at S2) |
|---|---|---|---|
| **G-M1 Merge** | Any merge to `main` | `npm test` with no new failures against the baseline (main at S2: 876 tests, 100 pre-existing Node 22 failures in the cloud, 0 in `tests/security/agent6`). `tests/security/agent6`: 0 failures, with TODOs allowed only for listed open findings. Cloud privacy scan 0 findings **and** the owner's local denylist scan. Commit metadata check (REPOSITORY-SECURITY §4). Security diff review of any change to `src/safety/`, `src/device/`, `src/storage/`, `endpoints.ts`, gates, `boundaries.test.ts` or `productionSafety.test.ts` | Any invariant regression |
| **G-C1 Contracts** | Merging a contract change | §2 | S6-C05, G10, I05, F15 (awaiting contract decisions) |
| **G-I1 Integration review** | Agent 6 review of a separately authorized integration branch | Procedure in REPOSITORY-SECURITY §6. Every TODO either still fails for its stated reason or passes and is independently reproduced before promotion | — |
| **G-A1 Activation** | Any physical run that may generate an answer | S6-D01, D02, D03, D04 and I01 fixed, with their tests promoted to invariants. **All 10 tests in `acceptance.test.ts` pass with no TODO.** `INTEGRATION.md` sweep instructions corrected. Physical P-AC-1 to P-AC-9 | S6-D01, D02 (High); D03, D04, I01 |
| **G-J1 Local model** | First Ollama request | O-01 to O-44 ([OLLAMA-SECURITY-REVIEW.md](OLLAMA-SECURITY-REVIEW.md)); S6-E01 and E02 fixed (E02c/E02d pass); P-AI-1 to P-AI-6 run by the owner; owner approval of the new guard policy | S6-E01, E02, E05, J01 |
| **G-S1 Storage** | Enabling production storage | SA-01 to SA-14 and the 16 synthetic cases ([STORAGE-ACCEPTANCE.md](STORAGE-ACCEPTANCE.md)); S1 R-S1 to R-S6; P-ST-1 to P-ST-7 | S6-C01, C02, C04, **C05** |
| **G-U1 Upload** | The first write endpoint (B3) | UP-01 to UP-10 ([UPLOAD-SECURITY.md](UPLOAD-SECURITY.md)); every TODO in `delivery.test.ts` passes; the endpoint is added only through Agent 1's template and experiment process; P-UP-1, P-UP-3, P-UP-4 | S6-I01, **I01b**, I02, I04, **I05**, I06, I07, I08, D06 |
| **G-U2 Automatic re-delivery** | Any automatic reconciliation-based retry | P-UP-2 establishes the listing-consistency bound; owner approves an explicit policy. Until then K-4 applies (no automatic re-upload) | S6-I05 |
| **G-L1 Learning memory** | Enabling memory for the owner | L-01 to L-16 ([LEARNING-PRIVACY-VERIFICATION.md](LEARNING-PRIVACY-VERIFICATION.md)); one user-facing delete-all over C5–C7; K-1 CAS for every learning read-modify-write; `retain = 1` for C5–C7; P-ST-7 | S6-G01 (partial), G02, G03, G04, G05, **G10**, E03, E06 |
| **G-X1 Exam mode** | Practice exams under an exam lock | Answer key separated in the contract; S6-G09 addressed; S6-I01 fixed | S6-I01, G09 |
| **G-P1 Physical batch B1** | The owner runs B1 | S6-B05 doc correction (the `doctor` budget); P-RT-1 and P-RT-4 included within B1's budget | S6-B05 |
| **G-W1 Watch loop** | Any automatic polling | S6-B01, B02 and B03 fixed; single-instance lock (K-1 CAS) | S6-B01, B02, B03 |

> **S4 correction:** the G-M1 baseline attribution ("Node 22 failures") is wrong. The 100 failures are Windows-only storage safety checks refusing to run on Linux (64 of them `Storage refused: unsupported platform`, the rest Windows path forms and storage-dependent exit codes), as SECURITY-AUDIT.md §5 already found in S1 and Agents 7 and 8 report. They are not Node-version failures. Not verified on Windows or Node 26. See S4-RELEASE-GATES.md §4.

## 2. Shared-contract security requirements

S1 items 1–8 stand; items 9–14 are new in S2. They complement Agent 5's I2 specification.

1. **`PrivateStore` → K-1 VersionedStore:**
   - revisioned read and compare-and-swap;
   - per-value size limit;
   - documented key alphabet;
   - per-namespace inventory and deletion;
   - cross-process atomic create.
2. **`NotebookHandle`:** either stable, or every persistent key uses the stable notebook key (S6-E03).
3. **Recognition batches** carry completeness (S6-D01); K-7's `pages.length === expectedPages` meets this.
4. **Ledger entries and responses** carry the lock epoch (S6-I01); K-3/K-4 meet this.
5. **`LlmProvider`:**
   - `local: true`;
   - abort enforced within a bounded time;
   - output cap;
   - declared context; refuse rather than truncate (K-13, O-21).
6. **`PracticeExam`:** the answer key stays out of the student-facing object.
7. **`SolverResult`:** `verified: true` only when an independent check ran and agreed.
8. **Upload request and result:** response hash and document reference.
9. **(S2) Key alphabet** (S6-C05): lowercase, no dots or only interior dots, Windows reserved names refused, and containment re-checked by the store.
10. **(S2) Per-class retention** (S6-G10): C5/C6/C7 keep one revision; content-removing writes purge older revisions.
11. **(S2) Lifecycle:** adopt K-4. Unknown or absent after an attempt → `needs-owner`; no automatic re-upload (S6-I05). Lock and epoch re-checked before every transport call, including after reconcile (S6-I01b).
12. **(S2) `UploadResult` validated:** status in the known set, `requestKey` equal (S6-I07). Reconciliation by stable `responseId`, never by title alone (S6-I08).
13. **(S2) `SolverResult` evidence category:** a machine-readable field such as `evidence: 'checked' | 'rule' | 'curated' | 'approximate' | 'unchecked'`, alongside `verified` (S6-F15). The renderer labels any unchecked number at the point where it is shown (S6-F04b).
14. **(S2) Failure mapping for corrupt records** (SA-03): lock → locked; ledger → suppress; delivery → needs-owner; learning → disabled.

## 3. Physical acceptance criteria

Superseded by [PHYSICAL-ACCEPTANCE-PLAN.md](PHYSICAL-ACCEPTANCE-PLAN.md), a proposal that Agent 1 places into its batches. Each batch needs owner authorization.

| S1 criterion | Now |
|---|---|
| P-1 | P-RT-1, P-RT-2 |
| P-2 | P-RT-4 |
| P-3 | P-ST-1, P-ST-2, P-ST-3 |
| P-4 | P-ST-4, P-AC-6 |
| P-5 | P-AI-1 to P-AI-6 |
| P-6 | P-UP-2 |

## 4. Privacy verification

- **Cloud:** the privacy scan reports 0 findings at every checkpoint. Its limits are documented in REPOSITORY-SECURITY §2; it is necessary but not sufficient.
- **Owner:** the local denylist scan runs before every merge, plus the commit metadata check.
- **Before G-L1:** run the synthetic "delete everything" test across all namespaces on the integration branch (STORAGE-ACCEPTANCE case 9, L-06, L-07).
- **User-facing wording:** never "secure erase".

## 5. Release-blocking findings (S2)

- **High:** S6-D01, S6-D02.
- **Activation and delivery:** S6-D03, D04, I01 (with I01b), E01, I05.
- **Model input:** S6-E02.
- **Learning memory:** S6-G01 (partial), G02, G10.
- **Storage:** S6-C05.
- **Verification missing:** S6-J01, C04.

Everything else is tracked under the gates above.

## 6. Release-blocking findings and gates at S3

Per milestone, as in [S3-INTEGRATION-MATRIX.md](S3-INTEGRATION-MATRIX.md) §2. A finding blocks only the milestones whose code or data it can affect.

| Milestone | Blocking at S3 |
|---|---|
| **B2** (isolated PDF export, Agent 1) | No open Agent 2, 3 or 4 finding. Needs the owner's batch authorization, the two gate flips (separate reviewed changes), `checkStorageLocation` ok, and the P-ST checks run or deferred by the owner (C01, C02, C04) |
| **B3** (upload experiment) | C-S3-6 (I05, I05b, I05c); P-UP-1..5; R-DEL-1..3 if Agent 2 code is used |
| **B4** (watcher) | B01–B03; R-A1-3 (E07) |
| **AI-1** (first model call) | R-A1-2 validator; P-AI-1..6 (E01 and E02 fixed and verified at Agent 2 `3157df8`) |
| **LS** (learning data in production storage) | C05 (+c), G10 (+b), G11, D06 on-disk CAS; C-S3-2, -3, -4 |
| **B5** (physical end to end) | All of the above, plus D04b, D08, I03 (test), I04b, I05c, I08, E03, E07, F15b (C-S3-5) |

**Removed from the blocking list in S3** (fix independently verified):
- Agent 2 `3157df8`: D01, D01c, D02, D02b, D03, D04 (first look), I01, I01b, I01c, I01e, I02, I04, I05, I05b, I06, I07, D06, D06b (in-memory), E01, E01c, E02 (synthetic), H01.
- Agent 4: G01 in-process, G02, G03–G08, G09, G12.
- Agent 3 `03a3231`: F03, F04, F04b, F05, F06, F08, F10, F14, F15.
- The cross-process remainder of G01 is G11.

**Added in S3:**
- D08, E07, G11, K06, and the sub-cases listed in [S3-FINDINGS-REGISTER.md](S3-FINDINGS-REGISTER.md) §1.3.
- K06 blocks only committing owner-PC output.

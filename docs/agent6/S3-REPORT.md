# Agent 6 S3 report: security remediation and integration readiness

**Branch:** `claude/gracious-ptolemy-diqzze`. Write scope: `docs/agent6/` and `tests/security/agent6/` only. No production code, contracts, CI, hooks, settings or other agents' files were changed. Agent 6 did no physical testing and made no model or Ollama contact. Only synthetic data was used.

**Detailed documents:**
- [S3-FINDINGS-REGISTER.md](S3-FINDINGS-REGISTER.md): every finding with its status and commits.
- [S3-CORRECTION-REQUIREMENTS.md](S3-CORRECTION-REQUIREMENTS.md): requirements by agent, plus contract decisions C-S3-1..6.
- [S3-INTEGRATION-MATRIX.md](S3-INTEGRATION-MATRIX.md): the matrix and the minimum conditions per milestone.
- [S3-CAPABILITY-BOUNDARY.md](S3-CAPABILITY-BOUNDARY.md): privacy-scan and capability-boundary proposal for 11 agents.
- Topic updates: OLLAMA-SECURITY-REVIEW §5, STORAGE-ACCEPTANCE §6, UPLOAD-SECURITY §5, LEARNING-PRIVACY-VERIFICATION §4, SECURITY-ACCEPTANCE-GATES §6, SECURITY-REGRESSION-PLAN §3b, and PHYSICAL-ACCEPTANCE-PLAN (P-AC-10, P-UP-5).

## 1. Findings resolved and independently verified in S3

Every fix below met all four conditions:
1. the TODO test fails at the old commit;
2. the same test passes at the new commit;
3. a non-vacuity twin or negative control shows the test is not vacuous;
4. the test is now a permanent invariant.

| Owner | Old → new | Findings |
|---|---|---|
| Agent 2 | `6f586fc` → `3157df8` | D01, D01c, D02, D02b, D03, D04 (first look), I01, I01b, I01c, I01e, I02, I04, I05, I05b, I06, I07, D06, D06b (in-memory atomicity), E01, E01c, E02, E02c, E02d, E02e (synthetic), H01. That is 29 tests. Agent 2's suites: 288/288 → 335/335 |
| Agent 3 | `73596a9` → `03a3231` | F03, F04, F04b, F05, F06, F08, F10, F14, F15 (9 tests). Subject suites 437/437 |
| Agent 4 | `06c240d` → `3c1cffb`; `852abc6` → `5b12d05` | G01 (in-process), G01b, G01c, G02, G03–G08, G04b, G05b; G12, G09c; plus Agent 5's D-05 and D-19 |
| Agent 5 | `33c3a1f` → `3821dcb` | C05, C05b, C05c in the **proposal fixture** (contract approval still pending) |
| Agent 1 | `7761b9c` | B05 (documentation) |

**Result:** both High findings (D01, D02) and the S2 Medium findings D03, I01, E01, E02, G01, G02 and F03 are resolved. Unresolved Medium-or-higher findings went from 12 at S2 to 3: D04 through D04b, K01 (compensated), and C05 (approval and implementation pending).

## 2. Remaining release blockers

| Blocks | Item |
|---|---|
| B5 | **D04b**: the explicit unlock `baseline()` does not apply a never-claimed LOCK AI, while the first-look path does |
| B5 | **D08**: lock-record rollback re-opens an old epoch (C-S3-1: monotonic epoch) |
| B4, B5 | **E07**: model text can place a bare `ANSWER` or `LOCK AI` line in the response document (R-ACT-6, R-A1-3) |
| B3 (if Agent 2 code is used), B5 | **I04b** (digest not bound at composition), **I05c** (self-declared idempotency trusted), **I08** (title-only reconciliation; Agent 1, P-UP-5) |
| B5 | I03 (fix reported, test to be added); E03 |
| LS | C05 (approval and implementation), G10 and G10b (C-S3-3), G11 (cross-process; K-1 compare-and-swap), C-S3-4 (saved versus automatic artifacts) |
| AI-1 | Agent 1's provider validator (R-A1-2); P-AI-1..6 owner checks (E02 runtime effect awaits P-AI-4) |
| owner-PC output | K05 (benchmark metadata), K06 (privacy-scan gaps) |

## 3. New findings in S3

| ID | Severity | Status |
|---|---|---|
| D08 | Low-Medium | Open |
| E07 | Low-Medium (potential) | Open |
| G11 | Low-Medium | Open |
| K06 | Low | Open |
| G12 | Low | Verified fixed |
| D04b | Medium (sub-case) | Open |
| I04b, I05c | Low / Low-Medium (sub-cases) | Open |
| C05c, G10b, F15b | sub-cases | awaiting decisions |
| D01c, D06b, I01c, I01e, I05b, E01c, E02e, G09c | sub-cases | all verified fixed |

S6-E08 was withdrawn as a duplicate of E01.

## 4. Regression results

**Final run** (202 tests, 12 files): **0 failures on all 10 heads and on main**, and no unexpected TODO pass.

| Head | Pass | Skip | TODO |
|---|---|---|---|
| A1 `be2bd55` | 27 | 170 | 5 |
| A2 `3157df8` | 106 | 89 | 7 |
| A3 `03a3231` | 47 | 154 | 1 |
| A4 `0b4ae66` | 60 | 139 | 3 |
| A5 `3821dcb` | 50 | 148 | 4 |
| A7–A11 | 26 | 175 | 1 |

**`npm test` on main plus this branch** (Node 22.23): 945 tests, 657 pass, 100 fail, 187 skip, 1 TODO.
- The 100 failures are the unchanged Node-26 baseline, the same as S1 and S2.
  - **S4 correction:** this attribution is wrong. The 100 failures are Windows-only storage safety checks refusing to run on Linux (64 of them `Storage refused: unsupported platform`, the rest Windows path forms and storage-dependent exit codes), as SECURITY-AUDIT.md §5 already found in S1 and Agents 7 and 8 report. They are not Node-version failures. Not verified on Windows or Node 26. See S4-RELEASE-GATES.md §4.
- None of them are in Agent 6's suite.

**Test defects found and corrected** (SECURITY-REGRESSION-PLAN §3b):
- an S2 test with no assertion;
- a harness `write()` that re-draws the whole page;
- a reused snapshot id;
- a twin that duplicated content;
- a regex false positive;
- G10 keys outside the new alphabet.

A probe that first looked like a new activation bypass turned out to be the harness re-draw artifact. With append-only edits, the behaviour is correct at both commits, so no finding was raised.

## 5. Correction requirements by agent (summary)

| Agent | Requirements |
|---|---|
| 2 | D04b (apply LOCK AI in `baseline()`); R-ACT-5/D08; R-ACT-6/E07; R-DEL-1/I04b (digest in the ledger at composition); R-DEL-2/I05c (ignore self-declared idempotency); I03 test |
| 1 | K-1 store with the C-S3-2 key rule and atomic compare-and-swap (C05, D06 on disk, G11); identity fields for reconciliation (I08, P-UP-5); watcher excludes AI Responses (E07); Ollama adapter validator (E02); privacy-scan rules (K06); hooks procedure (K02) |
| 3 | Tests or evidence for F07, F09, F11–F13; label reconciliation (C-S3-5) |
| 4 | Cross-process deletion generation and deck CAS (G11); saved-versus-automatic policy (C-S3-4) |
| 5 | Retention and revision purge for learning namespaces (G10, C-S3-3); evidence labels (F15b, C-S3-5) |
| 7 | Coarse benchmark metadata; error codes, not messages (K05) |

## 6. Contract decisions requiring approval

| ID | Decision |
|---|---|
| C-S3-1 | Monotonic lock epochs with a separately stored high-water mark |
| C-S3-2 | Key rule `^[a-z0-9][a-z0-9_-]{0,127}$` with reserved names refused. Agent 5 has adopted it in its proposal; it needs approval |
| C-S3-3 | Deletion vocabulary: logical deletion, revision cleanup, backup retention, and **never** forensic erasure; revision purge for learning data |
| C-S3-4 | Intentionally saved flashcards versus automatic memory |
| C-S3-5 | One evidence vocabulary: independently checked, rule-based, approximate, curated, unverified AI, plus a visible check-failed state |
| C-S3-6 | K-4: an absent listing never authorizes re-upload; self-declared idempotency is not trusted |

## 7. Integration readiness

| Milestone | Status |
|---|---|
| **B2** (isolated PDF export) | Not blocked by any Agent 2, 3 or 4 finding. It needs the owner's batch authorization, the two separately reviewed gate flips, a storage-location check, and the P-ST checks (run or deferred). Agent 1's budgets and RAM thresholds are unchanged |
| **AI-1** | Agent 2's side is ready. Waiting on Agent 1's provider validator and the owner's P-AI checks |
| **B3** | C-S3-6 and P-UP-1..5; also I04b and I05c if Agent 2's coordinator is used |
| **B4** | B01–B03 and R-A1-3 |
| **LS** | C-S3-2/3/4 and K-1 compare-and-swap |
| **B5** | Not yet safe. Open: D04b, D08, E07, I04b, I05c, I08, I03 test, plus the conditions above |

Unrelated, authorized physical experiments (USB route, budgeted listing, storage query) are not held back by Agent 6.

## 8. Physical verification requirements

Physical checks are proposals only; Agent 1 places them, and the owner authorizes each batch:
- P-ST-1..7 (B2 and LS);
- P-UP-1..5 (B3; P-UP-5 is new and adds no request);
- P-AI-1..6 (AI-1);
- P-AC-1..10 (B5; P-AC-10 is new: the response document is not a command source).

## 9. Privacy and ownership

- `node scripts/privacyScan.ts` reported 0 findings at every checkpoint except one. Checkpoint `fcf95f7` was pushed with 2 synthetic placeholder hits because a pipe masked the scan's exit code. They were corrected in `fee2c9f`, and checkpoints now gate on the exit code.
- The cloud scan runs without the private local denylist. It is **not** equivalent to the owner's local scan, and regex scanning is not a security boundary (S3-CAPABILITY-BOUNDARY).
- Staged files at every commit were only under `docs/agent6/` and `tests/security/agent6/`.
- Commit metadata: no personal e-mail on any head. A human author name with a GitHub no-reply address appears on 10 commits reachable from Agent 1's branch (K02). It is not repeated here.

## 10. Latest commit and remote verification

These are recorded in the chat report at the end of S3, after the final push. The commit that adds this file cannot contain its own id.

## 11. Limitations and remaining uncertainty

- **All evidence is synthetic.** It does not cover:
  - model runtime behaviour (P-AI);
  - Windows file-system semantics (P-ST);
  - tablet listing and upload behaviour (P-UP);
  - real recognition.
- **D06 and D06b** were verified against the in-memory store's atomic `putIfAbsent`. On-disk cross-process atomicity is Agent 1's K-1 work.
- **E02** neutralization is verified on text. Whether the real tokenizer still forms special tokens is open until P-AI-4.
- **The suite tests what it names.** Agent 2's broader P1d changes (recognition ensemble and regions in `3157df8`), Agent 3's batch 3 physics work and Agent 4's batches D–K were checked only through these tests and the agents' own suites, not by full code review.
- **F07, F09 and F11–F13** are reported fixed by Agent 3 but have no Agent 6 test.
- **Moving heads:** heads moved several times during S3, and the final fetch is recorded in the register. Later commits are unreviewed.
- **The regex boundary** has two documented false negatives. Runtime capability denial (E-4) is a proposal.

**Post-final sweep (run only, not reviewed):** Agent 2 `1793905`, Agent 3 `b2346b2`, Agent 4 `b9eef59`, Agent 5 `d2d1bcf`, Agent 9 `0a87d1e` and Agent 11 `59772f5` give identical results: 0 failures, the same TODO sets, and no unexpected pass. Agent 4 `b9eef59` prepares compare-and-set storage with a cross-process protocol, but S6-G11 and G11b still fail there. These commits are otherwise unreviewed.

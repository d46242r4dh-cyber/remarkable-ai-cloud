# Security regression plan (S1 section L)

## 1. How to run

```
node --test --test-concurrency=1 "tests/security/agent6/**/*.test.ts"
```

The suite is also picked up by `npm test`, because the glob `tests/**/*.test.ts` covers it, so no shared configuration was changed. It uses:
- synthetic data only;
- the in-memory store (`tests/mocks/memoryStore.ts`);
- stub models;
- pure functions.

It sends no network request, not even on loopback, contacts no device, opens no credentials and starts no extra processes except one `git check-ignore`. On `main` it runs in about 1 s.

**Branch independence.** Most target modules exist only on agent branches. `support.ts` `loadOptional()` imports a module only if it exists in the checked-out tree. Otherwise the test is **skipped** with the missing path named. As a result, the same files run on `main`, on any agent branch and on the integration branch.

## 2. Test conventions

| Marker | Meaning | Effect on the suite |
|---|---|---|
| plain `test` | **Invariant that holds today.** A failure is a security regression | Fails the suite |
| `{ todo: 'S6-xxx open' }` | Asserts the **correct** behaviour for an **open finding**. Fails until the owner fixes it | Reported as TODO; does not fail the suite |
| `{ skip: 'not in this tree' }` | The module under test is absent | Skipped |

**When an owner fixes a finding:** the TODO test starts passing (`ok … # TODO`). The owner, or Agent 6 on review, then removes the `todo` marker, which turns it into a permanent invariant. **Never weaken an assertion to make it pass.**

## 3. Results at S1 (2026-12-15)

| Tree | Tests | Pass (invariants) | Fail | Skip | TODO (open findings) |
|---|---|---|---|---|---|
| main `ed69d20` | 78 | 20 | 0 | 58 | 0 |
| Agent 1 `84c5fc5` | 78 | 21 | 0 | 53 | 4 (B01, B02, B02b, B03) |
| Agent 2 `0a9aa26` | 78 | 33 | 0 | 35 | 10 (D01, D02, D02b, D03, D04, I01, I02, E01, E02, H01) |
| Agent 3 `fd1e42a` | 78 | 28 | 0 | 43 | 7 (F01, F03, F04, F05, F06, F08, F10) |
| Agent 4 `5f3840c` | 78 | 26 | 0 | 43 | 9 (G01, G01b, G02–G08) |

**Re-run at the newest heads before final push:** Agent 1 `eb15e33` 21 pass / 0 fail / 4 TODO; Agent 2 `1046a27` 33 / 0 / 10; Agent 4 `706bbc7` 26 / 0 / 9. Every open finding is still open, and no invariant regressed. Agent 3 is unchanged at `fd1e42a`.

Each TODO test was checked to **fail for the stated reason** (assertion message reviewed), not for a setup error. For example, S6-G07 fails with a caught `TypeError`, S6-D01 with one LLM call, and S6-I01 with one upload.

**Files:**

| File | Area | Invariants |
|---|---|---|
| `repository.test.ts` | K | Stricter capability boundary for every agent area (bare built-ins, `getBuiltinModule`, `eval`/`Function`, indirect `fetch`, `process.env`, WebSocket); privacy-scan detection and non-disclosure; forbidden files; ignore rules |
| `device.test.ts` | B, C | 32 refused URL forms; GET only; forged/frozen policy; gates closed; proxy refusal; route verification; strict IDs; root paths; containment; traversal |
| `activation.test.ts` | D, E, H, I | Fail-closed lock state; PC/exam precedence; new epochs; exact commands only; lock wins; no repeat activation; delimiter neutralization; provenance relabelling; output bounds; non-local refusal; passive escaped PDF; unknown upload never retried |
| `science.test.ts` | F | 22 hostile inputs × 3 solvers bounded and structured; refused results show no Infinity/NaN; low confidence fails closed; pre-aborted request rejected; deterministic fuzz (900 calls); F02 regression |
| `study.test.ts` | G | Memory off by default and refuses; corrupt settings mean off; strict scope ids; look-alike scope isolation; exam paper without key; hint mode withholds answers |

## 3a. Results at S2 (2026-12-15)

The suite now has 133 tests in 10 files (9 test files plus the `controlTokens.ts` fixture module). Final run: all heads after the last fetch, `--test-concurrency=1`. **0 failures** anywhere, and **no TODO passed unexpectedly** (no `ok … # TODO` line on any tree).

| Tree | Tests | Pass | Fail | Skip | TODO (open findings, each failing for its stated reason) |
|---|---|---|---|---|---|
| main `ed69d20` | 133 | 25 | 0 | 108 | 0 |
| Agent 1 `eb15e33` | 133 | 26 | 0 | 103 | 4 (B01, B02, B02b, B03) |
| Agent 2 `6f586fc` | 133 | 52 | 0 | 61 | 20: activation D01, D02, D02b, D03, D04, I01, I02, E01, E02, E02c, E02d, H01 (12); acceptance D01/D02, I01, D03, D04 (4); delivery I05, I04, D06, I01b (4) |
| Agent 3 `b8cbdf6` | 133 | 36 | 0 | 88 | 9 (F03, F04, F04b, F05, F06, F08, F10, F14, F15) |
| Agent 4 `06c240d` | 133 | 33 | 0 | 88 | 12 (G01, G01b, G02–G08, G04b, G05b, G01c) |
| Agent 5 `79499b5` | 133 | 38 | 0 | 92 | 3 (C05, C05b, G10) |
| Agents 7–10 (`c4dfe51`, `88bef2d`, `543855b`, `7564e67`) | 133 | 25 | 0 | 108 | 0 |

**Full repository suite on main with this branch's tests:** 876 tests, 656 pass, 100 fail, 120 skip.
- The 100 failures are main's existing loopback and export tests, which need Node 26. The cloud runs Node 22.23. This is the same count as the S1 baseline, and none of them are in `tests/security/agent6/`.
  - **S4 correction:** this attribution is wrong. The 100 failures are Windows-only storage safety checks refusing to run on Linux (64 of them `Storage refused: unsupported platform`, the rest Windows path forms and storage-dependent exit codes), as SECURITY-AUDIT.md §5 already found in S1 and Agents 7 and 8 report. They are not Node-version failures. Not verified on Windows or Node 26. See S4-RELEASE-GATES.md §4.
- Arithmetic: 743 + 133 = 876 tests; 631 + 25 = 656 passes; 12 + 108 = 120 skips.

**Earlier S2 runs** at Agent 2 `4cabfb6`, Agent 3 `5c2972a` and Agent 5 `35ddea7` gave the same TODO sets.

**False positive corrected:** on Agent 3 `b8cbdf6`, the new S2 "bare global process" rule fired on the prose string "…for the process." in `biology/misconceptions.ts`. That was a test defect, not a finding. The rule now ignores the contents of quoted strings; template-literal expressions are still checked. The negative control confirms that `process.argv`, `` `${process.platform}` `` and `process['env']` are still caught.

**Promoted to an invariant in S2:** S6-F01, and S6-E06 (new end-to-end test in `acceptance.test.ts`; it fails on Agent 2 `4cabfb6` with "withheld answer persisted" and passes on `6f586fc`).

For S6-F01: It was independently verified at `5c2972a` with 5 exact cases, 2 domain errors and 1 size refusal.

**New S2 files:**

| File | Area | Content |
|---|---|---|
| `acceptance.test.ts` | B | Activation acceptance steps 1–12, crash during lock persistence, first-look LOCK AI, moved and copied commands; real Agent 2 components |
| `delivery.test.ts` | E | Non-idempotent tablet; lost confirmation, ambiguous outcome, crash, cancellation, lock, owner decision; K-4/K-5 checks on Agent 5's model |
| `storage.test.ts` | D | K-1 model: CAS, torn publish, interrupted write, deletion, no resurrection, size; C05 and G10 TODOs |
| `controlTokens.ts` + `controlTokens.test.ts` | C | 38-token fixture with look-alikes; reference neutralizer proves the requirement achievable |
| `science.test.ts` (extended) | F | Verification-evidence invariants; F04b, F14, F15 |
| `study.test.ts` (extended) | G | Delete-all coverage invariants; G04b, G05b, G01c |
| `repository.test.ts` (extended) | H | Import allowlist; evasion forms; tooling network rule |

## 3b. Results at S3 (2026-12-15, final heads)

**Suite:** 202 tests in 12 test files, plus the support, `controlTokens.ts` and `activationHarness.ts` modules. All heads were run after the final fetch with `--test-concurrency=1`. **0 failures on every head. No TODO passed unexpectedly.**

| Tree | Pass | Fail | Skip | TODO (open, each failing for its stated reason) |
|---|---|---|---|---|
| main + this branch (`ed69d20` base) | 26 | 0 | 175 | 1 (K06) |
| Agent 1 `be2bd55` | 27 | 0 | 170 | 5 (B01, B02, B02b, B03, K06) |
| Agent 2 `3157df8` | 106 | 0 | 89 | 7 (D04b, D08, I04b, I05c, I08, E07, K06) |
| Agent 3 `03a3231` | 47 | 0 | 154 | 1 (K06) |
| Agent 4 `0b4ae66` | 60 | 0 | 139 | 3 (G11, G11b, K06) |
| Agent 5 `3821dcb` | 50 | 0 | 148 | 4 (G10, G10b, F15b, K06) |
| Agents 7–11 (`2f9dbc7`, `f6d0940`, `a6ec2e0`, `7564e67`, `d2cc2a6`) | 26 | 0 | 175 | 1 (K06) |

**Full repository suite on main with this branch's tests (Node 22.23):** 945 tests, 657 pass, **100 fail**, 187 skip, 1 TODO.
- The 100 failures are main's loopback and export tests, which need Node 26. This is the same count as S1 and S2, and none of them are in `tests/security/agent6/`.
  - **S4 correction:** this attribution is wrong. The 100 failures are Windows-only storage safety checks refusing to run on Linux (64 of them `Storage refused: unsupported platform`, the rest Windows path forms and storage-dependent exit codes), as SECURITY-AUDIT.md §5 already found in S1 and Agents 7 and 8 report. They are not Node-version failures. Not verified on Windows or Node 26. See S4-RELEASE-GATES.md §4.
- Arithmetic: 743 + 202 = 945 tests; 631 + 26 = 657 passes; 12 + 175 = 187 skips.

**Promoted to invariants in S3.** Each one failed at the old commit and passes at the new one, with a non-vacuity twin or negative control.
- **Agent 4 `06c240d` → `3c1cffb`:** G01, G01b, G01c, G02 (read), G03–G08, G04b, G05b (16 failures before, 0 after).
- **Agent 4 `852abc6` → `5b12d05`:** G12, G09c.
- **Agent 2 `6f586fc` → `3157df8`:** 29 tests (D01, D01c, D02, D02b, D03, D04, I01, I01b, I01c, I01e, I02, I04, I05, I05b, I06, I07, D06, D06b, E01, E01c, E02, E02c, E02d, E02e, H01, and the four acceptance steps). Agent 2's own suites: 288/288 before, 335/335 after.
- **Agent 3 `73596a9` → `03a3231`:** F03, F04, F04b, F05, F06, F08, F10, F14, F15 (9 failures before, 0 after; twins added). Agent 3's subject suites: 437/437.
- **Agent 5 `33c3a1f` → `3821dcb` (proposal fixture):** C05, C05b, C05c, with a valid-key negative control.
- **Confirmed from Agent 5's register:** D-05 and D-19 at Agent 4 `3c1cffb`.

**Test defects found and corrected in S3:**
1. The S2 I02 test had no assertion. It now asserts that the good entry is delivered.
2. The harness `write()` re-draws every line on a page by default. A twin that used it for an "unrelated edit" therefore rewrote the ANSWER strokes, making a rewritten command look like an old one. The harness now documents this, and append-only edits pass `seedBump = 0`. A probe showed that with append-only edits the locked-period ANSWER stays pre-existing at both commits, so there is no finding.
3. A twin reused a snapshot id with changed content, which the engine correctly treats as untrusted (`identity-unavailable`). It now uses a new snapshot id.
4. A twin copied the locked-period question verbatim, which the engine correctly treats as a copy. It now uses distinct content.
5. The new `eval` boundary rule fired on a regex literal at Agent 4 `852abc6`, a false positive. It is narrowed to value use.
6. The S6-E08 ID was withdrawn as a duplicate of S6-E01 and filed as E01c.
7. After Agent 5 tightened the key rule, the G10 and G10b TODOs failed with "invalid key" instead of their stated reason. Their keys were changed to the new alphabet, and both again fail because old revisions keep the removed data.

**Process slip:** checkpoint `fcf95f7` was pushed while the privacy scan reported 2 findings. Both were synthetic placeholders in a new document. The scan's exit code had been masked by a pipe. They were fixed in `fee2c9f`, and later checkpoints gate on the exit code.

**New S3 test files:**

| File | Content |
|---|---|
| `activationHarness.ts` | Shared world: real Agent 2 modules over a hooked in-memory store, peers (restart or second process), hooks for LLM, recognition, upload and persistence |
| `activationAdversarial.test.ts` | Locked-period commands under copy, move, edit, failure and lock cycles; restart; concurrency; lock at each async step; LOCK AI paths; lock rollback |
| `contractFixtures.test.ts` | Agent 5 I4 reference fixtures: recovery fuzz, cleanup verdicts, compaction, delete-all scope, evidence labels |
| `localAi.test.ts` | Hostile provider output, prompt integrity under injection, late replies, oversized input and output, model text naming actions |

## 4. Regression tests still to add (need code that does not exist yet, or an integration branch)

| ID | Test | When |
|---|---|---|
| R-01 | Ollama provider: the guard refuses every path except `/api/chat` and `/api/tags`, refuses redirects, enforces a byte cap and timeout, requires 127.0.0.1:11434, refuses `/api/pull` | When Agent 1 builds the provider (G-J1) |
| R-02 | Upload: fixed-pattern filename, `AI Responses` folder only, no overwrite, hash re-check, unknown outcome stays unresolved, lock re-read before upload | B3 (G-U1) |
| R-03 | Production `PrivateStore`: exclusive `putIfAbsent`, CAS, reparse-point and hard-link refusal, `nlink`, crash during rename | Windows, physical (G-S1) |
| R-04 | End-to-end mock run: lock → write ANSWER → unlock → first look with a failing recognizer → no answer (S6-D01 across Agent 1 + Agent 2) | **Written in S2** (`acceptance.test.ts`, Agent 2 components); re-run on the integration branch with Agent 1 components |
| R-05 | Conversation memory keyed by stable notebook key across simulated restarts (S6-E03) | Integration branch |
| R-06 | CSV/TSV export escapes `= + - @ \t \r` | When an export exists |
| R-07 | Cross-process single instance: two processes, one wins | Production store |
| R-08 | `doctor` request count equals the documented budget (S6-B05) | Agent 1 |
| R-09 | S6-I01 variant: lock applied during `reconcile()` → no upload | **Written in S2** (`delivery.test.ts`, S6-I01b TODO) |
| R-10 | S6-G09 paraphrase hints (**written in S3**, `study.test.ts`); S6-F07/F09/F11/F13 confidence and limit checks | Agent 3 fixes |
| R-14 | S6-I03: a refused move to delivery-pending uploads nothing (Agent 2 reports a fix at `3157df8`) | Next Agent 6 checkpoint |
| R-15 | S6-E07 watcher exclusion: a synthetic response document with `ANSWER` causes no activation | B4 (Agent 1 watcher), mock first |
| R-11 | Special-token behaviour of the real model runtime (S6-E02), on the PC with synthetic text | Agent 1, physical (P-AI-4); the synthetic fixture is ready (`controlTokens.ts`) |
| R-12 | Real K-1 store adapter running `storage.test.ts` and STORAGE-ACCEPTANCE cases 1–16 | When Agent 1's store exists |
| R-13 | Ollama provider loopback fixtures for O-01 to O-44 | When Agent 1 builds the provider |

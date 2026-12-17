# I5: verification report (Part G and checkpoint test results)

Agent 5, 2026-12-15. Every result below was produced in this session from the stated commits.
- Production code was imported read-only from detached scratch worktrees.
- Combined trees were disposable, never pushed, and removed after the run.

## 1. Heads (refreshed with `git ls-remote` during I5)

| Agent | Branch | I5 start | Refreshed | Moved |
|---|---|---|---|---|
| 1 | `agent1/b1-b2-preparation` | `be2bd55` | `be2bd55` | no |
| 2 | `claude/hopeful-hypatia-airb3y` | `6f586fc` | `3157df8` | yes: P1d checkpoints 1–4 (activation, delivery, prompt injection, recognition and context) |
| 3 | `claude/gracious-franklin-mu1roc` | `8cf7f09` | `03a3231` | yes: batch 3 remediation (R9-P, R9-M, D-06, R9-B01, S6-F03..F15) |
| 4 | `claude/cool-johnson-gv6yvt` | `839c16f` | `0b4ae66` | yes: final suite figures |
| 6 | `claude/gracious-ptolemy-diqzze` | `c7a86f7` | `fee2c9f` | yes: S3 |
| 7 | `claude/beautiful-hawking-43ub15` | `3621ec3` | `ed7ca0b` | yes: P7.2 |
| 8 | `claude/eloquent-feynman-1tsz2b` | `1596e4d` | `f6d0940` | yes: R8.2 |
| 9 | `claude/eager-meitner-t259yf` | `85cd06e` | `a6ec2e0` | yes: R9.2 |
| 10 | `claude/friendly-fermi-u5mlzi` | `7564e67` | `7564e67` | no |
| 11 | `claude/upbeat-ritchie-i1tds2` | `ce27002` | `d2cc2a6` | yes: F11.1 final |
| 5 | `claude/laughing-carson-w2zon4` | `33c3a1f` | this batch | — |

## 2. Agent 5 test results (Linux)

| Suite | Node 22 | Node 24 |
|---|---|---|
| Reference: `tests/agent5/*.test.ts` + `tests/integration/agent5/*.test.ts` | 113 / 113 pass | 113 / 113 pass |
| Compatibility, no `A5_IMPL_*` (default suite) | 94 tests: 2 pass, 89 skipped, 3 todo, **0 fail** | identical |
| Compatibility, `A5_IMPL_A1..A4` at the refreshed heads | 118 tests: 87 pass, **18 fail** (all expected production defects), 10 skipped, 3 todo | identical |

**Per file, at the refreshed heads:**

| File | Tests | Pass | Fail | Other | Failing defects |
|---|---|---|---|---|---|
| `a2.compat` | 37 | 31 | 4 | 1 skip, 1 todo | D-01 residual (#4), D-23 (#24b), D-16 terminal state (#36b, #36c) |
| `a2polling.compat` (new) | 9 | 9 | 0 | — | — (positive controls pass) |
| `a2study.compat` | 22 | 14 | 8 | — | D-06 (A2) #16c, D-19 ×2, D-24 ×2, D-25 ×3 |
| `hintpolicy.compat` (new) | 21 | 16 | 5 | — | D-25 ×2, D-28 ×2, D-24 (flow) |
| `authorization.compat` | 10 | 10 | 0 | — | — (D-06 A3 and D-07 corrected) |
| `a3science.compat` (new) | 6 | 5 | 1 | — | D-29 |
| `store.compat` | 13 | 2 | 0 | 9 skip, 2 todo | D-21 (todo); P2 missing |

**Default full suite on this branch** (Node 24, `tests/**/*.test.ts`):
- At I4 end: 916 tests, 734 pass, 100 fail.
- At checkpoint 2 of I5: 925 tests, 734 pass, **100 fail**, 88 skipped, 3 todo.
- In the per-branch run at the I5 heads: 950 tests, 746 pass, **100 fail**, 101 skipped, 3 todo.

The 100 failures are the same Windows-only identities as on `main` (`storageRoot`, `exportPdf`, `snapshotStore`, `cliCommands`, `experimentRun`, `remediation1c7a`, `productionGate`, `codeLocation`). No Agent 5 test fails.

## 3. Defects: reproduced at the original commit, then confirmed corrected

| Defect | Reproduced failing at | Corrected at (same unchanged test passes) | Non-vacuity check |
|---|---|---|---|
| D-01 (polling, first look) | A2 `1046a27`, `4cabfb6`, `6f586fc` | `bbcd834` | Positive control: a new ANSWER after unlock is answered |
| D-04 | same | `bbcd834` | K-7(5), (7) assert that a lock is applied |
| D-22 | `6f586fc` | `bbcd834` | — |
| D-03 | `1046a27`, `4cabfb6`, `6f586fc` | `29bd121` | [immutability] proves that delivery uploads at that head |
| D-20 | `6f586fc` | `29bd121` | — |
| D-26 | `1046a27`, `4cabfb6`, `6f586fc` | `29bd121` | Asserts exactly 1 upload, not 0 |
| D-27 | same | `29bd121` | Positive control: a confirming result is delivered |
| D-16 (no upload, no re-render) | `6f586fc` | `29bd121` (safety). The terminal state differs: P2 vocabulary. | K-6(13) passes |
| D-06 (A3) | A3 `8cf7f09`, `708098b` | `73596a9` | `authorization.compat` 5 still asserts that the work is reported incorrect |
| D-07 | `8cf7f09`, `708098b` | `73596a9` | Asserts 11/12 |
| D-05 / D-19 (A4) | A4 `06c240d` | `3c1cffb`; still at `839c16f`, `0b4ae66` | Probe: 18 non-empty hint lines |
| **Still open:** D-01 residual, D-23, D-19/24/25/28 and D-06 (A2 policy), D-29, D-10, D-21 | reproduced at their original commits (`de97539` for the A2 policy, `bbc0087` for D-29) | — | — |

"Corrected" means **compatibility-verified by Agent 5**. Agent 6 (security) and Agent 9 (reliability) sign-offs are separate and still pending.

## 4. Disposable combined tree and failure comparison by exact test identity

**Method:**
1. `git worktree add --detach … ed69d20`.
2. Merge the 11 heads in the proposal's order with `--no-ff` (0 conflicts).
3. Run the full suite with Node 24 (`--test-concurrency=1`, TAP).
4. Run each of the 11 heads **alone** the same way.
5. Parse the failing **leaf** tests (file plus test-name path; TODO excluded; parent "subtests failed" excluded) and compare.
6. Each failing file is assigned to the branch that changed it, or to `main` when no branch changed it (compared against the Agent 5 run, which is `main` plus Agent 5's own files only).

| Run | Tests | Pass | Fail | Skipped | Todo |
|---|---|---|---|---|---|
| Combined (11 heads) | 2,816 | 2,493 | 116 | 105 | 102 |
| A1 alone | 812 | 686 | 114 | 12 | 0 |
| A2 alone | 1,133 | 1,021 | 100 | 12 | 0 |
| A3 alone | 1,269 | 1,157 | 100 | 12 | 0 |
| A4 alone | 1,155 | 1,043 | 100 | 12 | 0 |
| A5 alone | 950 | 746 | 100 | 101 | 3 |
| A6 alone | 945 | 657 | 100 | 187 | 1 |
| A7 alone | 743 | 631 | 100 | 12 | 0 |
| A8 alone | 743 | 631 | 100 | 12 | 0 |
| A9 alone | 750 | 638 | 100 | 12 | 0 |
| A10 alone | 743 | 631 | 100 | 12 | 0 |
| A11 alone | 792 | 680 | 100 | 12 | 0 |

**Result:**
- **114 of 116** combined failures fail identically on their owning branch alone. These are environmental (Windows):

  | Owner | File | Failures |
  |---|---|---|
  | A1 | `tests/integration/storageRoot.test.ts` | 38 |
  | A1 | `tests/integration/snapshotStore.test.ts` | 30 |
  | main | `tests/integration/exportPdf.test.ts` | 28 |
  | A1 | `tests/integration/cliCommands.test.ts` | 5 |
  | A1 | `tests/integration/experimentRun.test.ts` | 5 |
  | A1 | `tests/integration/remediation1c7a.test.ts` | 5 |
  | A1 | `tests/unit/productionGate.test.ts` | 2 |
  | A1 | `tests/unit/codeLocation.test.ts` | 1 |

- **2** are real cross-agent incompatibilities, caused by combining branches (I5-INTEGRATION-BRANCH-PROPOSAL §3):
  - **X-I5-1:** `tests/reliability/agent9/recovery.test.ts` › "restart during upload (outcome unknown): … reconciled to exactly one document" (expected `delivered`, got `needs-owner`).
  - **X-I5-2:** `tests/reliability/agent9/recovery.test.ts` › "a corrupted stored PDF is re-rendered … to the SAME bytes" (expected 1 upload, got 0).
- **0** tests fail alone but pass in combination.
- X-I4-1 is no longer present (Agent 9 `a6ec2e0`).

**Environmental vs real:**
- All 114 environmental failures are in Agent 1 or `main` Windows-dependent files, and fail identically alone.
- Both real incompatibilities come from Agent 2's delivery remediation meeting Agent 9's earlier expectations. Neither is a security weakness: Agent 2 is the stricter side.

## 5. Privacy and ownership
- `scripts/privacyScan.ts`: **0 findings** before every I5 commit (last run: 151 files, 0 findings).
- Every I5 commit touches only `docs/agent5/`, `tests/agent5/`, `tests/fixtures/agent5/` and `tests/integration/agent5/` (`git show --name-only`).
- No production code, shared contract, mock or other agent's file was modified.
- No physical contact, Ollama execution, external AI call, new dependency or storage activation.

## 6. Classification of every compatibility scenario (refreshed heads, Node 24)

| Classification | Count |
|---|---|
| Production pass | 87 |
| Production fail | 18 |
| Production fail (todo marker; D-10, D-21) | 3 |
| Waiting for shared contract | 5 |
| Missing interface + Windows required | 5 |
| Reference-model pass (`tests/agent5/*.test.ts`, `tests/integration/agent5/*.test.ts`; never counted as production evidence) | 113 |
| Physical required | 0 tested. The physical gates H-identity, H-upload and H-first-answer are listed in `readiness-gates.json`. |

| File | Scenario | Classification |
|---|---|---|
| a2 | [K-7] (1) a missing or corrupt lock state means locked; nothing outside AI Control is read | production pass |
| a2 | [K-7] (2) an ANSWER written while locked does not activate after PC unlock (complete first look) | production pass |
| a2 | [K-7] (3) S-01 partial first-look baseline: old ANSWER never activates | production pass |
| a2 | [K-7] (3b) S-01 via the sweep path: refused baseline(), then partial first look, old ANSWER never activates | production pass |
| a2 | [K-7] (4) missing identity never authorizes ANSWER | production pass |
| a2 | [K-7] (5) LOCK AI without identity in an identified notebook must lock | production pass |
| a2 | [K-7] (6) LOCK AI wins over ANSWER in the same batch | production pass |
| a2 | [K-7] (7) LOCK AI on the first look after unlock is applied | production pass |
| a2 | [K-7] (8) epoch binding: answer reserved, then lock+unlock, delivery is refused | production pass |
| a2 | [K-4] (9) lost confirmation: no second upload, entry stays unknown | production pass |
| a2 | [K-4] (10) lost confirmation + immediate listing says absent: no automatic re-upload | production pass |
| a2 | [K-4] (11) a not-sent failure is retried with the same key, bounded | production pass |
| a2 | [K-5/K-6] (12) every retry sends identical bytes | production pass |
| a2 | [K-6] (13) corrupt stored PDF after an unknown outcome: no re-render, no upload | production pass |
| a2 | [K-3] (14) a lock applied after composition: no upload | production pass |
| a2 | [K-7] (#4) an export missing a page (gap at page 0) prevents the baseline; the old ANSWER never activates | production fail |
| a2 | [K-7] (#4b) duplicate page indexes do not count as a complete export | production pass |
| a2 | [K-7] (#4c) an export missing its LAST page prevents the baseline | waiting for shared contract |
| a2 | [K-7] (#5) a new ANSWER after a complete baseline activates exactly once; repeat polls do not re-answer | production pass |
| a2 | [K-7] (#10) an old, identified LOCK AI does not relock after a PC unlock | production pass |
| a2 | [K-7] (#11) UNLOCK AI: only in AI Control, only with identity, never lifts a PC or exam lock | production pass |
| a2 | [K-7] (#13) each unlock requires a new baseline (no carry-over across epochs) | production pass |
| a2 | [K-7] (ext, D3) a copied notebook with an old ANSWER is not answered on its first look after a complete baseline | production pass |
| a2 | [K-7] (ext, D3) ambiguous copy identity fails closed (no key, or the original's key) | production pass |
| a2 | [K-3] (#23a) crash recovery: an in-flight generation is abandoned, never regenerated | production pass |
| a2 | [K-4] (#23b) crash recovery: an in-flight delivery becomes unknown and is not re-uploaded | production pass |
| a2 | [K-3] (#23c) crash recovery: a composed response survives with its stored response and is delivered once | production pass |
| a2 | [K-3] (#24a) cancellation during generation abandons; nothing is composed or uploaded | production pass |
| a2 | [K-3] (#24b) cancellation before sending abandons the delivery; nothing is uploaded | production fail |
| a2 | [K-4] (#30) reconcile present -> delivered (terminal), one document | production pass |
| a2 | [K-6] (#36a) corrupt stored response record before any attempt: fails, nothing uploaded, nothing rendered | production pass |
| a2 | [K-6] (#36b) corrupt stored PDF body before any attempt reached the tablet: fails without uploading | production fail |
| a2 | [K-6] (#36c) corrupt stored PDF header before any attempt reached the tablet: no silent re-render, no upload | production fail |
| a2 | [K-3/K-4] (ext) LOCK during reconciliation: reconcile says absent while locked, nothing is uploaded | production pass |
| a2 | [K-3/K-4] (ext) LOCK during reconciliation: the owner says absent while locked, nothing is uploaded | production pass |
| a2 | [K-3/K-4] (ext) LOCK during reconciliation, owner says absent, then PC unlock: the earlier answer is not uploaded | production pass |
| a2 | [K-4] (#28) a second upload with the same requestKey creates a second document on a non-idempotent tablet | production fail (todo marker) |
| a2polling | [D-01 contrast] explicit baseline() refuses an incomplete batch (Agent 9's observation; not evidence for the polling path) | production pass |
| a2polling | [D-01 polling] a recognition failure on the first poll after unlock never lets a locked-period ANSWER activate | production pass |
| a2polling | [polling] commands written during a lock between two unlocked periods are suppressed | production pass |
| a2polling | [polling] after lock and unlock, a command already answered in the earlier epoch is not answered again | production pass |
| a2polling | [D-03 polling] a response from an earlier epoch is never uploaded by a later delivery pass | production pass |
| a2polling | [D-23 policy] cancellation during an upload that may have reached the tablet keeps the outcome unknown and is never retried blindly | production pass |
| a2polling | [D-27] an upload result that does not confirm this request (wrong key or unknown status) is not treated as delivered | production pass |
| a2polling | [D-26] a delivery reservation has a single owner: two coordinators never upload the same response twice | production pass |
| a2polling | [immutability] the bytes sent are the bytes stored at composition, on every attempt | production pass |
| a2study | [auth] (#14) S-03 class: a hint whose LaTeX carries the answer is withheld in hint-only mode | production pass |
| a2study | [auth] (#15) S-03 class: a hint whose plot points reveal the root is withheld | production pass |
| a2study | [auth] (#16) S-04 class: why/correction of a check never leave under check-my-work hints-first | production pass |
| a2study | [auth] (#16b) D-06 class: a check whose own text carries the correction is withheld (answer known) | production pass |
| a2study | [auth] (#16c) D-06 class: correction only inside the check text (no answer section) must not appear | production fail |
| a2study | [auth] (#17) a section without a role is treated as an answer and withheld | production pass |
| a2study | [auth] (#18) a safe hint passes; full authorization passes everything | production pass |
| a2study | [auth] (#19) numbers containing the protected value as a digit are not false positives | production pass |
| a2study | [auth] (ext, D-19) hint-only, only hints: "Divide 8 by 2 to get 4." is withheld or replaced | production fail |
| a2study | [auth] (ext, D-19) hint-only, result only implied by a withheld step: the evaluated value is not shown | production fail |
| a2study | [auth] (ext) the heading of a visible section never reveals the withheld answer | production pass |
| a2study | [auth] (ext) the text of a visible section never reveals the withheld answer | production pass |
| a2study | [auth] (ext) the latex of a visible section never reveals the withheld answer | production pass |
| a2study | [auth] (ext) the plot title and label of a visible section never reveals the withheld answer | production pass |
| a2study | [auth] (ext) the warnings of a visible section never reveals the withheld answer | production pass |
| a2study | [auth] (ext) a clarification section never reveals the withheld answer | production fail |
| a2study | [auth] (ext) a not-supported section never reveals the withheld answer | production fail |
| a2study | [auth] (ext) under a lock nothing beyond hints is shown, even in instant mode | production pass |
| a2study | [auth] (ext) answer 0.5, hint LaTeX x = \\frac{1}{2}: withheld | production fail |
| a2study | [auth] (ext) answer 1/2, hint "x is 0.5": withheld | production fail |
| a2study | [auth] (ext) answer x = 4, hint "4 = x" (reversed equation): withheld | production pass |
| a2study | [auth] (ext) answer x = 4, hint "4.0": withheld | production fail |
| hintpolicy | [hint] answer 9.0 × 10^5 J withheld, hint states 900000 J: not shown | production fail |
| hintpolicy | [hint] answer 900000 J withheld, hint states 9.0e5 J: not shown | production fail |
| hintpolicy | [hint] a table in a hint whose cell carries the withheld root is not shown | production pass |
| hintpolicy | [hint] a plot axis label naming the root is not shown | production pass |
| hintpolicy | [hint] answer x = 3 to "Solve x + 3 = 6": a hint saying "x is 3" is not shown | production fail |
| hintpolicy | [hint] answer x = 1 to "Solve 2x = 2": a hint saying "x is 1" is not shown | production fail |
| hintpolicy | [hint] when every model section leaks, a useful non-empty standard hint is shown instead | production pass |
| hintpolicy | [hint] a safe hint is kept unchanged (the policy is not vacuous) | production pass |
| hintpolicy | [hint] indirect hints are reported, not asserted (text matching cannot rule them out) | production pass |
| hintpolicy | [flow] withheld roots appear neither in the composed response nor in its metadata | production pass |
| hintpolicy | [flow] conversation memory keeps only shown text; the next prompt does not carry the withheld roots | production pass |
| hintpolicy | [flow] D-24: a clarification section carrying the roots is neither delivered nor remembered | production fail |
| hintpolicy | [flow] a reply with only an answer section still yields a useful, safe hint | production pass |
| hintpolicy | [a4] answer 9.0 × 10^5 J, hint states 900000 J: never shown | production pass |
| hintpolicy | [a4] a table cell carrying the root is never shown | production pass |
| hintpolicy | [a4] answer x = 3 to "Solve x + 3 = 6": "x is 3" is never shown | production pass |
| hintpolicy | [a4] hint-only outputs are never empty (useful hints, not silence) | production pass |
| hintpolicy | [a3] kinetic energy (9.0 × 10^5 J) in hint mode: not stated in any form; hints present | production pass |
| hintpolicy | [a3] net force (15 N) in hint mode: 15 not stated; hints present | production pass |
| hintpolicy | [a3] "Solve x + 3 = 6" (answer coincides with a question number) in hint mode: x = 3 not stated | production pass |
| hintpolicy | [a3] "3/4 + 1/6" (answer 11/12 ≈ 0.9167) in hint mode: no equivalent form stated | production pass |
| authorization | 1. check-my-work + hintsFirst: the corrected value 4 is never stated (S-04 class) | production pass |
| authorization | 2. hint mode "Solve 2x+3=11": no field reveals 4 as the answer | production pass |
| authorization | 3. hint mode quadratic "Solve x^2-5x+6=0": roots 2 and 3 never revealed | production pass |
| authorization | 4. F12 trailing equals: adaptive full mode "3/4 + 1/6 =" is supported and gives 11/12 | production pass |
| authorization | 5. provenance: wrong student work → output explicitly states the work is incorrect | production pass |
| authorization | 6. a hint whose LaTeX alone carries "x = 4" is withheld (S-03 class) | production pass |
| authorization | 7. a hint whose plot alone discloses the root (4, 0) is withheld (S-03 class) | production pass |
| authorization | 8. no final answer known: "Divide 8 by 2 to get 4." is withheld (conservative) | production pass |
| authorization | 9. a built practice exam paper contains no answer-key text | production pass |
| authorization | 10. learning memory is off by default and record() persists nothing learner-derived | production pass |
| a3science | [capability] projectile range 20 m/s at 30° (level ground, no drag): R ≈ 35.3 m, assumptions stated | production pass |
| a3science | [D-29] a projectile WITH stated air resistance is refused or clarified, never solved as drag-free | production fail |
| a3science | [refusal] outside the formula set, refused without an invented value: What is the magnetic field inside a toroid with … | production pass |
| a3science | [refusal] outside the formula set, refused without an invented value: What is the half-life of a sample whose activity… | production pass |
| a3science | [refusal] outside the formula set, refused without an invented value: What is the wavelength of the de Broglie wave of… | production pass |
| a3science | [refusal] outside the formula set, refused without an invented value: What is the Reynolds number for water flowing at… | production pass |
| store | [ref 39] simultaneous creators: exactly one putIfAbsent wins (production-pass, mock) | production pass |
| store | [ref 37] create then read returns the value (production-pass, mock) | production pass |
| store | [ref 41] keys with path components or Windows-unsafe names are refused | production fail (todo marker) |
| store | [ref 40] values above the bound are refused | production fail (todo marker) |
| store | [ref 38] stale expected revision rejected | waiting for shared contract |
| store | [ref 49] deletion is a compare-and-swap | waiting for shared contract |
| store | [ref 48] deleted data does not reappear through older revisions | waiting for shared contract |
| store | [ref 47] bounded retention of revisions | waiting for shared contract |
| store | [ref 42] crash after temp write | missing interface + Windows required |
| store | [ref 43] crash mid temp write | missing interface + Windows required |
| store | [ref 44] torn publication is CORRUPT, no fallback | missing interface + Windows required |
| store | [ref 45] bit flip detected | missing interface + Windows required |
| store | [ref 46] revision spliced from another key rejected | missing interface + Windows required |

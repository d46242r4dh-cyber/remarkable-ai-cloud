# Security findings register: S3 status (Agent 6)

**Supersedes the status column of [S2-FINDINGS-REGISTER.md](S2-FINDINGS-REGISTER.md).** S1 and S2 detail stays in [SECURITY-FINDINGS.md](SECURITY-FINDINGS.md) and the S2 register. IDs are unchanged. Requirements (R-…) and contract decisions (C-S3-…) are in [S3-CORRECTION-REQUIREMENTS.md](S3-CORRECTION-REQUIREMENTS.md).

## Heads reviewed (final S3 fetch, 2026-12-15)

| Branch | Head | Notes |
|---|---|---|
| main | `ed69d20` | unchanged |
| Agent 1 `agent1/b1-b2-preparation` | `be2bd55` | B2 preparation; both gates still closed |
| Agent 2 `claude/hopeful-hypatia-airb3y` | **`3157df8`** | P1d remediation: `bbcd834` activation, `29bd121` delivery, `66eadb1` injection, `3157df8` recognition |
| Agent 3 `claude/gracious-franklin-mu1roc` | **`03a3231`** | `03a3231`: S6-F03..F15 remediation and structured evidence |
| Agent 4 `claude/cool-johnson-gv6yvt` | **`0b4ae66`** | `3c1cffb` authorization and privacy; `5b12d05` retention purge and Roman numerals |
| Agent 5 `claude/laughing-carson-w2zon4` | **`3821dcb`** | I5: key-rule proposal adopts C-S3-2 |
| Agents 7–11 (repository checks) | `2f9dbc7`, `f6d0940`, `a6ec2e0`, `7564e67`, `d2cc2a6` | — |

**Post-final sweep (run only, not reviewed):** Agent 2 `1793905`, Agent 3 `b2346b2`, Agent 4 `b9eef59`, Agent 5 `d2d1bcf`, Agent 9 `0a87d1e` and Agent 11 `59772f5` give identical results: 0 failures, the same TODO sets, and no unexpected pass. Agent 4 `b9eef59` prepares compare-and-set storage with a cross-process protocol, but S6-G11 and G11b still fail there. These commits are otherwise unreviewed.

## Status vocabulary and rule

The statuses are the authorized ones: **Open**, **Fix reported**, **Fix independently verified**, **Partially resolved**, **Awaiting physical verification** and **Awaiting contract decision**.

"Fix independently verified" means all four of the following hold:
1. the original TODO test fails at the old commit;
2. it passes at the new commit;
3. a non-vacuity check or positive twin shows that something did happen;
4. the test is now a permanent invariant, with the commit pair in its title.

An agent's claim alone is "Fix reported".

## 1. Changes in S3

### 1.1 Fixes independently verified in S3

**Agent 2: old `6f586fc` (29 failures) → new `3157df8` (0 failures).**
- Agent 2's own suites ran 288/288 at `6f586fc` and 335/335 at `3157df8`.
- The non-vacuity twins check that, in the same world, a new ANSWER is still answered and a current-epoch response is still delivered exactly once.

| ID | What the invariant now proves | File |
|---|---|---|
| S6-D01, D01c | A locked-period ANSWER is never executed: not after an incomplete first look, not after recovery, not after an append-only edit. A new ANSWER afterwards is answered | `activation`, `acceptance`, `activationAdversarial` |
| S6-D02, D02b | A notebook missing from the sweep is first-looked, not armed. The unchecked sweep form is refused | `activation`, `acceptance` |
| S6-D03 | A LOCK AI whose lock write failed is applied on recovery (fail closed) | `activation`, `acceptance` |
| S6-D04 (first look) | LOCK AI on a notebook's first look after unlock locks | `activation`, `acceptance` |
| S6-I01, I01b, I01c, I01e | Responses are bound to the reservation epoch (`authorizedFor`). Lock-then-unlock abandons them, whether the lock came during generation, persistence, reconciliation or after composition. An owner-released retry does not cross an epoch change | `activation`, `acceptance`, `activationAdversarial`, `delivery` |
| S6-I02 | One malformed ledger record does not stop delivery of a well-formed one. The S2 test had no assertion; one was added | `activation` |
| S6-E01, E01c | The model call is bounded even when the provider ignores the signal; the late reply is not used | `activation`, `localAi` |
| S6-E02, E02c, E02d, E02e | All 38 listed tokens and their look-alikes are neutralized, surrounding text is kept, and no token reaches the provider messages | `activation`, `localAi` |
| S6-H01 | Extreme plot values: no NaN or Infinity in the PDF, and a PDF is still produced | `activation` |
| S6-I04 | Stored bytes that no longer match their hash are not uploaded | `delivery` |
| S6-I05, I05b | An absent listing, immediate or delayed, never re-uploads. Only the owner's `resolveUnknown(…,'absent')` releases one retry (twin: exactly one copy) | `delivery` |
| S6-I06 | Bytes missing after an attempt are never re-rendered | `delivery` |
| S6-I07 | Malformed upload results are never recorded as delivered (twin: a valid result is) | `delivery` |
| S6-D06, D06b | Two coordinators deliver once. **Scope:** verified with the in-memory store's atomic `putIfAbsent`. Cross-process atomicity on disk depends on K-1 (Agent 1) | `delivery`, `activationAdversarial` |

**Agent 4: `852abc6` → `5b12d05` / `0b4ae66`**

| ID | Proof |
|---|---|
| S6-G12 (and therefore S6-G02) | Expired events are purged from storage on read. Negative control: an event inside retention is kept. Non-vacuity: the event was stored first |
| S6-G09c | The Roman-numeral answer is withheld for solver and provider text. Negative control: an unrelated "V" is released |

**Agent 3: `73596a9` (9 failures) → `03a3231` (0 failures).** Agent 3's subject suites ran 437/437.

| ID | Proof (with twin) |
|---|---|
| S6-F03 | `x^2 + 5000` reports "x-intercepts none", not "no real values"; the vertex is still analysed |
| S6-F04, F04b | Divergent integral refused (`category: unsupported`), not verified. Twin: the convergent integral still gets ≈ 0.462. Answers with a failed check are labelled |
| S6-F05, F06 | Correct derivative and `-2.0` accepted. Twins: a wrong derivative and `-3` are flagged as mistakes |
| S6-F08 | Bare "25 C" refused as ambiguous. Twin: an explicit charge gives `t = 13 s`, verified |
| S6-F10 | Large kinematics answer shown (`10^12 m/s`) |
| S6-F14 | Approximations show values |
| S6-F15 | Machine-readable `evidence.category`; `1/0` (`domain-undefined`), `log(2)` (`approximate`) and `2+3` (`exact`) are distinct |

**Agent 5: `33c3a1f` → `3821dcb` (contract proposal fixture).** S6-C05, C05b and C05c now pass against the reference model. The pattern is `^[a-z0-9][a-z0-9_-]{0,127}$`, and reserved names are refused. The negative control accepts ordinary keys and non-reserved look-alikes (`console`, `com10`). The status is **proposal fixture verified; contract approval pending** (C-S3-2).

**Earlier in S3**
- **Agent 4 `3c1cffb`:** G01 in-process, G03–G08, G04b and G05b; Agent 5's D-05 and D-19.
- **Agent 1 `7761b9c`:** B05 (documentation).

### 1.2 Partially resolved

| ID | Fixed | Remaining |
|---|---|---|
| S6-D04 | First look (`processBatch`) applies a new LOCK AI | **S6-D04b:** the explicit `baseline()` call at unlock records a never-claimed LOCK AI as pre-existing and does not lock. The two paths are inconsistent |
| S6-G01 | in-process (`3c1cffb`) | cross-process → S6-G11 |
| S6-G09 | all 16 synthetic paraphrases withheld (`0b4ae66`) | Agent 4 documents that no screen can prove the absence of every paraphrase. This is an accepted limitation, not blocking |
| S6-E02 | synthetic neutralization verified | the runtime tokenizer effect still needs P-AI-4 (**Awaiting physical verification**) |
| S6-F15 | Agent 3 `03a3231`: machine-readable category with a distinct `domain-undefined` (rule-based) value, verified | Agent 5's fixture still labels domain-only checks `unverified` (F15b). Agent 3's `label` for the same case is also `unverified`, and only `category` distinguishes it. Reconcile in C-S3-5 |
| S6-K05 | stderr not stored | CPU model, OS release and RAM recorded; `error.message` stored (`ed7ca0b` unchanged) |

### 1.3 New findings and sub-cases found in S3

| ID | Severity | Owner | Status at final heads | Finding |
|---|---|---|---|---|
| S6-D01c | High (sub) | 2 | **Fix independently verified** `3157df8` | failed page, later edited, executed |
| S6-D04b | Medium (sub) | 2 | **Open** `3157df8` | LOCK AI first seen in the explicit unlock baseline does not lock |
| S6-D06b | Low (sub) | 2 / 1 | **Fix independently verified** (in-memory CAS) | two processes deliver twice |
| **S6-D08** | Low-Medium | 2 / 1 / 5 | **Open; Awaiting contract decision C-S3-1** | Restoring an older lock record re-opens the old epoch (epochs are random, not monotonic) |
| S6-I01c, I01e | Medium (sub) | 2 | **Fix independently verified** | stale epoch; lock during persistence |
| S6-I04b | Low | 2 | **Open** | A different valid PDF saved into the response store before the first attempt becomes the recorded bytes and is uploaded. The hash is taken at first save, not bound to the composed response or recorded in the ledger at composition (R-DEL-1) |
| S6-I05b | Low-Medium (sub) | 2 | **Fix independently verified** | delayed listing |
| S6-I05c | Low-Medium (sub) | 2 / 1 | **Open** | `guarantees.idempotentUploads` declared by a port is still trusted |
| S6-E01c, E02e | Medium (variant) | 2 | **Fix independently verified** | chatbot-level timeout; tokens reach the provider |
| **S6-E07** | Low-Medium (potential) | 2 / 1 | **Open** | model text can place a bare `ANSWER` or `LOCK AI` line in the response document |
| S6-C05c | Medium (sub) | 5 → 1 | Proposal fixture verified at `3821dcb`; contract approval pending | reserved device names with suffixes; trailing dots |
| S6-G09c | Low | 4 | **Fix independently verified** `5b12d05` | Roman numeral |
| S6-G10b | Low-Medium (sub) | 5 → 1 / 4 | Awaiting contract decision C-S3-3 | removed value in older revisions |
| **S6-G11** | Low-Medium | 4 / 1 | **Open** (needs K-1 CAS) | cross-process deletion and concurrent additions |
| **S6-G12** | Low | 4 | **Fix independently verified** `5b12d05` | expired events stored |
| S6-F15b | Low | 5 / 3 | Awaiting contract decision C-S3-5 | domain-only check labelled `unverified` |
| **S6-K06** | Low | 1 | **Open** | privacy scan misses lower-case Windows profile paths, `/home/` and `/Users/` paths, JWT and Bearer tokens |

### 1.4 Reviewed with no new finding

- **Agent 1** `4be3aae` (export recovery) and `fccec5a`..`be2bd55` (B2 preparation).
  - Download is enabled only for the sequence-bound `pdf-download` experiment with `PHYSICAL_EXPERIMENTS_ENABLED` (currently `false`).
  - Production storage requires `PRODUCTION_STORAGE_ENABLED` (currently `false`) plus a single-use, real-query verification at most 60 s old.
  - The storage check script prints tokens only.
- **Agent 3** `9c582d8` hint-leak guard: no answer fragment in `hint` or `tutor` modes across 6 cross-subject cases. This is now an invariant.
- **Agents 7–11:** no network, no shell, no new dynamic code facility in tooling.

### 1.5 Fix reported but not independently verified

| ID | Claim (Agent 2 `3157df8` header) | Why not verified |
|---|---|---|
| S6-I03 | "If the move to delivery-pending is refused, nothing is uploaded" | No Agent 6 test exercises this transition. A test is still to be added |
| S6-I08 | Listed by Agent 2 as needing Agent 1 | Still open (reconcile receives `requestKey` and `title` only) |

## 2. Full status at the final heads

| ID | Severity | Owner | Head | Status | Blocks |
|---|---|---|---|---|---|
| D01 (+c) | High | 2 | `3157df8` | Fix independently verified | — |
| D02 (+b) | High | 2 | `3157df8` | Fix independently verified | — |
| D03 | Medium | 2 | `3157df8` | Fix independently verified | — |
| D04 / D04b | Medium | 2 | `3157df8` | Partially resolved / Open | B5 |
| D08 | Low-Medium | 2 / 1 / 5 | `3157df8` | Open; Awaiting contract decision | B5 |
| I01 (+b, c, e) | Medium | 2 | `3157df8` | Fix independently verified | — |
| I02 | Low-Medium | 2 | `3157df8` | Fix independently verified | — |
| I03 | Low | 2 | `3157df8` | Fix reported | B5 (test to be added) |
| I04 / I04b | Low | 2 | `3157df8` | Fix independently verified / Open | B3 (if A2 code), B5 |
| I05 (+b) / I05c | Low-Medium | 2 / 1 | `3157df8` | Fix independently verified / Open (C-S3-6) | B3, B5 |
| I06, I07 | Low | 2 | `3157df8` | Fix independently verified | — |
| I08 | Low | 2 / 1 | `3157df8` | Open | B3 design, B5 |
| D06 (+b) | Low | 2 / 1 | `3157df8` | Fix independently verified (in-memory); disk depends on K-1 | LS / B5 (K-1) |
| E01 (+c) | Medium | 2 | `3157df8` | Fix independently verified | — |
| E02 (+c, d, e) | Medium | 2 | `3157df8` | Fix independently verified (synthetic); Awaiting physical verification (P-AI-4) | AI-1 (P-AI-4 only) |
| E07 | Low-Medium | 2 / 1 | `3157df8` | Open | B4 design, B5 |
| H01 | Low | 2 | `3157df8` | Fix independently verified | — |
| E03, E05, D05 | Low | 2 | `3157df8` | Open (no S3 test change) | B5 (E03) |
| E06 | Low | 2 | — | Fix independently verified (S2) | — |
| G01 / G11 | Medium / Low-Medium | 4 / 1 | `0b4ae66` | Fix independently verified (in-process) / Open | LS |
| G02, G12 | Medium, Low | 4 | `0b4ae66` | Fix independently verified | — |
| G03–G08 | Low–Low-Medium | 4 | `0b4ae66` | Fix independently verified | — |
| G09 (+c) | Low | 4 | `0b4ae66` | Fix independently verified for all tested cases; inherent limitation accepted | — |
| G10 (+b) | Low-Medium | 5 → 1 / 4 | `3821dcb` | Awaiting contract decision (C-S3-3) | LS |
| C05 (+b, c) | Medium | 5 → 1 | `3821dcb` | Proposal fixture verified; Awaiting contract decision (approval) and Agent 1 store implementation | LS |
| C01, C02 | Low | 1 | `be2bd55` | Open (Windows reading) | B2 storage checks |
| C04, J01 | Info | 1 | `be2bd55` | Awaiting physical verification | B2 / B1 |
| B01–B03, B08 | Low | 1 | `be2bd55` | Open | B4 |
| B05 | Low | 1 | `7761b9c` | Fix independently verified | — |
| F01, F02 | — | 3 | `03a3231` | Fix independently verified | — |
| F03, F04 (+b), F05, F06, F08, F10, F14 | Low–Medium | 3 | `03a3231` | Fix independently verified | — |
| F07, F09, F11, F12, F13 | Low | 3 | `03a3231` | Fix reported (Agent 3 claims F03..F15); no Agent 6 test covers these reading findings yet | — |
| F15 / F15b | Low | 3 / 5 | `03a3231` / `3821dcb` | F15 fix independently verified; F15b Awaiting contract decision (C-S3-5) | B5 (label reconciliation) |
| K01 | Medium | 1 | `ed69d20` | Open (compensated; rules extended in S3) | — |
| K02 | Low | 1 / owner | all | Open. Metadata: a human author name with a GitHub no-reply address on 10 commits reachable from Agent 1; no personal e-mail on any head | — |
| K05 | Low | 7 | `ed7ca0b` | Open (partly mitigated) | committing owner-PC results |
| K06 | Low | 1 | `ed69d20` | Open | committing owner-PC output |
| B04, B06, B07, B09, C03, D07, E04 | Info | — | — | unchanged (accepted limitations or informational) | — |

**Unresolved Medium-or-higher at the end of S3: 3.**
- D04, through D04b;
- K01, compensated;
- C05, where the proposal is corrected and approval and implementation are pending.

At S2 there were 12 (2 High, 10 Medium). Both High findings, D01 and D02, are independently verified as fixed, and so is F03.

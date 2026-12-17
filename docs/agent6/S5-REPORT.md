# Agent 6 S5 — independent security verification and integration acceptance: report

Scope: synthetic verification only, in `tests/security/agent6/` and `docs/agent6/`. No production code, shared contracts or other agents' files were modified. No tablet, no model call or download, no physical experiment, no production activation. Companion documents:
- `S5-FINDINGS-REGISTER.md`
- `S5-CONTRACT-RECOMMENDATIONS.md`
- `S5-RELEASE-GATES.md`

## 1. Cutoff heads

| | A1 | A2 | A3 | A4 | A5 | A7 | A8 | A9 | A10 | A11 | main |
|---|---|---|---|---|---|---|---|---|---|---|---|
| First S5 cutoff | `be2bd55` | `43cd500` | `d4ac3ea` | `fa4f4d1` | `e56ebfd` | `5283820` | `c305a6a` | `f3019c7` | `7564e67` | `8ed6093` | `ed69d20` |
| **Final S5 cutoff** | `909ab35` | `66f6b07` | `a93d30a` | `47ec426` | `e56ebfd` | `ffd5964` | `c305a6a` | `2fc9247` | `adefa2b` | `1909e84` | `ed69d20` |

The cutoff was refreshed **once**, because Agent 2 and Agent 3 pushed fixes for Agent 6 findings during S5. Every conclusion in this report is at the final cutoff unless stated otherwise.

## 2. Independently verified corrections

There are **13 IDs**: 7 for Agent 2, 1 for Batch 3 and 5 for Batch 4. In addition, the narrow F09 and F13 cases were verified at `d4ac3ea`; their residuals are in §3. Each failed at the previous head and passes at the new one; the fix was reviewed in the diff; and, for Agent 3, each claim was reproduced directly with a separate script.

| Agent | IDs | Verified against |
|---|---|---|
| Agent 2 `66f6b07` | **D04b** (Medium, now closed), E07 (Latin forms), I04b, I08 (bridge side), I08b, G14, G14b | `43cd500` |
| Agent 3 `d4ac3ea` | F11 | `40e50b3` |
| Agent 3 `a93d30a` | F07r (2×2 and 3×3), F16, F17, F21; F12 pre-start window | `d4ac3ea` |

17 TODO tests were converted to permanent invariants, with titles of the form "(independently verified fixed at …; failed at …)". They are spread over 8 test files.

## 3. Candidate and partial fixes

- **F09 (partial).** "Too large" is reported for real overflow. Still open: ∞−∞ and ∞÷∞ are called "undefined". The fix also introduced a regression, S6-F18.
- **F12 (partial).** There is a 2 s wall-time bound, and an abort issued right after the call is honoured. An abort during a running computation still cannot pre-empt it.
- **F13 (partial).** The magnitude limit now applies to definite integrals. Derivative values and limits remain unbounded.
- **E07 (partial).** Latin command lines are defused. Look-alike letters are not (E07c), and the conformance kit does not check for command lines (E07b).
- **I08 (partial).** The bridge now passes the response id and hash. Matching on them at the port is Agent 1's work and depends on the contract.
- **Owner-reported, not verified by Agent 6:** Agent 1's E2 physical retrieval and its production snapshot storage. These are physical-dependent, and Agent 6 does not verify physical results.

## 4. New findings by severity

| Severity | Findings |
|---|---|
| **Medium** | **S6-D01d**: a missing *last* page lets a locked-period ANSWER run later. Depends on an expected page count. |
| **Medium** | **S6-E10**: local AI locality is self-declared and no guarded AI transport exists. A release blocker; documented as a boundary. |
| Low-Medium | S6-D08e (Agent 5 model: absent lock record plus no markers reads as unlocked) |
| Low-Medium | S6-H02 (resource guard retries automatically after an out-of-memory error, against the owner rule) |
| Low-Medium | S6-F19 (wrong check-my-work answer labelled `verified-exact`) |
| Low | S6-D08d, S6-I04c, S6-B09, S6-H03, S6-E07b, S6-E07c, S6-F18, S6-F20, S6-F22, S6-F23 |

Two Agent 6 assumptions were corrected in S5:
- The shared scan *does* detect UUIDs that are not on its synthetic list, so notebook-shaped ids are caught.
- A scientific-notation assertion checked number formatting that legitimately changed. The values are unchanged and correct.

## 5. Activation and rollback

| Area | Result |
|---|---|
| Missing and corrupt lock records | Fail closed (S4 invariants still pass) |
| Interrupted lock persistence | A failed `put` of a handwritten LOCK AI is not consumed, and a later look locks. A failed `put` of a PC unlock leaves the AI locked. |
| Restart during generation | No LLM call, no upload, and no `processing` or `reserved` ledger entries after recovery. The flag that confirms the generation step was actually reached is asserted. |
| D04b | Fixed: a baseline LOCK AI locks unless Agent 1 proves it predates the unlock. |
| Still open | D08, D08b (single-record rollback); D08d (epochs are random strings) |
| New: D01d | A trailing page gap is undetectable without an expected page count |
| Restoration policy (S5 §B) | Supported, with the refinement *absent ⇒ locked, even on an empty store* |
| Rollback limit | T3, a whole-store restore, is **not** detectable from inside the store; tested as a boundary. No rollback-resistance claim is made beyond T1 and T2. |

## 6. Delivery

| Area | Result |
|---|---|
| Owner-authorized retry | Single-use: a second "absent" releases nothing. Decisions on a delivered entry are refused. "present" and "abandon" never upload. Repeated owner releases are bounded (≥ 2 and ≤ 5 copies, ending `failed`). |
| Cancellation | Before delivery: nothing is uploaded, the record is not marked unknown, and the next pass delivers once. After lock, unlock and an owner "absent": nothing is uploaded. |
| Fixed and verified | I04b, I08 (bridge side), I08b |
| Still open | I05c (contract-dependent) |
| Agent 5's journal model | Absent listing → needs-owner; declared idempotence ignored; identity required; expired lease → uncertain. **I04c**: the first bytes are not bound to the composition. |
| Title-only reconciliation | Never accepted, by any test or recommendation |

## 7. Versioned storage

No production VersionedStore exists at the cutoff; Agent 1's new storage is the snapshot store. Agent 5's store-contract model passes these checks:
- the Windows-safe key rule, with no case collisions;
- containment of traversal and separator characters;
- detection of a single-key restore;
- refusal of a stale generation;
- a single winner in a compare-and-set race;
- a torn publish reported as `corrupt`;
- repair only with owner authorization.

Mutation testing: 8 behavioural mutants were all caught. A Windows acceptance procedure for Agent 1 (W1–W10) is in S5-RELEASE-GATES §2. C05, C05d, G11 and G11b stay open.

## 8. Learning privacy

| Area | Result |
|---|---|
| New tests (`s4CasStorage`, S5-E) | A token issued before delete-all is refused (`stale`) after memory is re-enabled. After restart, deleted data stays gone even when an item with the same id is created. Concurrent delete-all leaves no live content within bounded writes. A mutation that removes the token-epoch check is caught. |
| G11c, G13 | Still open (`casStorage.ts` unchanged) |
| Proposal level | One learning revision; `delete` and `redact` purge backups. **R-DEL-6**: an ordinary compare-and-set keeps backups, so a removal must use `redact`. |
| Memory vs study materials | Separating automatic memory from explicitly created flashcards, guides and exams is recommended, with per-course and per-session deletion (S5-CONTRACT-RECOMMENDATIONS §5) |
| Erasure | No forensic-erasure claim |

## 9. Academic

**Batch 3 (`d4ac3ea`):** F11 is verified. F09, F12 and F13 are partial.

**Batch 4 (`a93d30a`):** F07r, F16, F17 and F21 are verified, and the F12 pre-start window is verified.

**New findings:** F18 (a regression), F19, F20, F22 and F23.

**Invariants that hold:**
- scientific notation outside limits is refused, never misread;
- limits are answered correctly or refused, and are never verified;
- divergent integrals are refused;
- undefined expressions are `domain-undefined`;
- a singular inverse is refused;
- identities are `numerically-consistent` ("not a proof");
- curated biology is never verified.

**Structured-evidence property** (over 32 inputs): `verified` ⇔ a verified label ⇔ a passed non-numerical check. Numerical-only evidence is never verified, except where F22 and F23 break it. Numerical agreement is never presented as a symbolic proof, except for F22's mislabelled check kind.

## 10. Local AI readiness

**Not ready.**

| Area | Result |
|---|---|
| Connector | None exists. Locality is self-declared (S6-E10). |
| Network policy | The production policy has no AI route: loopback is refused in 6 spellings, for both GET and POST. |
| Conformance kit | Discriminates good from bad stubs: an echoed canary, a leaked system prompt, template tokens and non-JSON all fail, while clean replies pass. A deaf model times out, a late reply is discarded, a pre-cancelled run never calls the provider, and diagnostics carry no reply text. |
| Gap | The kit does not reject echoed command lines (E07b) |
| Earlier coverage (S2–S4) | Hostile output, size limits, control tokens, timeout, cancellation and model-text commands |
| Canary procedure | Sequential, for Agent 1 (M1–M8, S5-RELEASE-GATES §3). No model was called or downloaded. |

## 11. Recognition

| Area | Result |
|---|---|
| Equals sign | Never activates under the current policy: 69 combinations of line × confidence, every other gate open, plus a mutation check. Classification always returns `activates: false`, including for injected and command-like lines. |
| Explicit ANSWER | Still refused when locked, in exam mode, after an epoch change, with incomplete coverage, without a reservation, or on struck lines |
| Recalculation | Needs a preview and an owner approval bound to the preview digest and epoch. A lock refuses all open proposals. Mutation-checked. |
| Resource guard | Keeps the 300 MB floor and the stricter 500/1000 MB rules, never drops a LOCK candidate, and enforces sequential loading. **H02** (automatic retry) and **H03** (sampling gaps) conflict with the owner rule. |
| Accuracy vs authorization | Recognition accuracy is distinguished from authorization security (S5-RELEASE-GATES §1.1). Thresholds are unchanged: ANSWER 0.9, LOCK AI 0.9, UNLOCK AI 0.95, floor 0.75. Handwritten unlock is limited to the AI Control notebook. |

## 12. Repository privacy

The shared scanner and the Agent 7 runners are unchanged, so K01, K05 and K06 are open as in S4.

New control: a notebook-shaped UUID is detected, and the documented synthetic UUIDs are allowed. The S4 exit-code and pipefail tests still pass.

Blind spots FN-1…6 remain documented. **No claim of comprehensive secret detection is made.**

## 13. Watcher

Holds:
- out-of-order timestamps and a decreasing version count as modified;
- a coarse clock with a changed version counts as modified;
- unknown metadata is checked;
- moved and copied notebooks are checked as added;
- a deleted notebook is reported but never exported;
- malformed listings are refused;
- a missing previous export marks every page changed;
- page insertion re-checks the following pages;
- polling stops after 5 failures and stays stopped;
- detection imports only contract types, so it cannot reach activation, export or upload.

New: **S6-B09**. B01–B03 stay open.

## 14. Contract recommendations

C-S3-1 to C-S3-6 stay **proposed**. Agent 6 recommends approval with these S5 refinements:
- absent ⇒ locked;
- R-J-1 (bind rendered bytes to the composition);
- R-DEL-6 (removal must use `redact`);
- R-EV-1..3 (labels derived from structured checks).

New requirements:
- R-PG-1 (expected page count);
- R-AI-1 (guard-bound AI transport);
- R-CMD-1 and R-CMD-2 (shared command normalization; conformance check for command lines);
- R-EQ-1 (owner-signed equals flags);
- R-RG-1 (no automatic retries in trials);
- R-WD-1 (compare by image when strokes are empty).

Compatibility, migration and acceptance for each are in S5-CONTRACT-RECOMMENDATIONS §4.

## 15. Release-gate matrix

S5-RELEASE-GATES §1 gives each milestone's readiness and the exact evidence needed to clear each blocker:

| Milestone | Status |
|---|---|
| B2 | Owner-reported; physical results not verified by Agent 6 |
| B3, B4, Local AI, Learning storage, B5 | Not ready |
| Recognition | Research only |
| Academic | Labelled study help only |
| Production | Not authorized |

## 16. Windows and physical proposals

The following are proposals only; **none is authorized by this report**:
- Windows store acceptance W1–W10;
- the sequential local-model canary M1–M8;
- the sanitized Agent 1 handoff (8 items).

The owner rule is quoted verbatim and unchanged: "Minimum available RAM before testing: 300 MB. Stop immediately below 300 MB. Stop immediately on instability. Sequential tests only. No automatic retries."

## 17. Test results and negative controls

**Suite size.** The Agent 6 suite grew from 282 to **376** tests (+94):

| File | Tests |
|---|---|
| `s5Activation` | 8 |
| `s5Delivery` | 6 |
| `s5Proposals` | 18 |
| `s5Watcher` | 16 |
| `s5Recognition` | 11 |
| `s5Academic` | 23 |
| `s5LocalAi` | 6 |
| additions to `s4CasStorage`, `s4Privacy` and `localAi` | 6 |

**Results at the final cutoff:** 0 failures and 0 unexpected passes on all 11 heads. Expected TODO failures are not counted as acceptance.

| Head | Pass | Skip | TODO |
|---|---|---|---|
| A1 | 52 | 316 | 8 |
| A2 | 168 | 197 | 11 |
| A3 | 84 | 282 | 10 |
| A4 | 84 | 283 | 9 |
| A5 | 76 | 292 | 8 |
| A7 | 36 | 335 | 5 |
| A8 | 45 | 326 | 5 |
| A9 | 36 | 337 | 3 |
| A10 | 36 | 337 | 3 |
| A11 | 45 | 328 | 3 |
| main | 36 | 337 | 3 |

**Negative controls.** Each mutation was applied only in a scratch worktree, and every scratch file was restored and checked with `cmp` or `git status`.

| Target | Caught | Equivalent | TODO flips to pass when fixed |
|---|---|---|---|
| Agent 5 models | 8 | 1 | 2 |
| change detection | 5 | 1 | 1 (B09) |
| `casStorage` | 1 | — | — |
| equals and recalculation | 2 | — | — |
| chatbot and conformance | 2 | — | — |

The 17 converted tests all fail at their previous heads. Every new TODO was confirmed to fail for its stated reason.

**Main baseline.** main is unchanged at `ed69d20`. Its 100 failures remain attributed to Windows-only storage checks (64 report `unsupported platform`), not to Node 26.

## 18. Privacy and ownership

Before each commit:
- the shared privacy scan reported 0 findings, gated on its exit code and never piped;
- the staged paths were limited to the two Agent 6 directories;
- the diff was checked for personal details and model identifiers.

All test data is synthetic, including look-alike letters, UUIDs built at runtime and synthetic markers. Human author names from commit metadata are not repeated.

A subagent drafted `s5Academic.test.ts` under the same restrictions. Its results were re-run and its defects reproduced before acceptance.

## 19. Checkpoints and remote verification

Branch `claude/gracious-ptolemy-diqzze` was pushed after each checkpoint, and `HEAD` was verified equal to `origin` each time:

| Checkpoint | Commit | Content |
|---|---|---|
| 1 | `1a3defd` | activation, delivery and proposal-model tests |
| 2 | `b0e520e` | watcher, learning privacy, recognition, academic |
| 3 | `4938df9` | cutoff refresh, 17 verified conversions, local AI |
| 4 | this commit | the four S5 documents |

No merges, no pull requests, no force pushes.

## 20. Remaining production blockers

1. **S6-D01d:** expected page count (Agent 1, then Agent 2).
2. **S6-E10:** guard-bound local AI transport, then the M1–M8 canary.
3. D08, D08b, D08d, D08e: integer epochs, HWM, and absent ⇒ locked.
4. T3 whole-store restore: an owner decision (external anchor or documented limitation).
5. Production VersionedStore plus W1–W10 on Windows: G11, G11b, G11c, C05, C05d, G13, R-DEL-6.
6. I05c and port-side reconciliation by id and hash. The B3 listing measurements.
7. Watcher: B01–B03, B09; generated-document exclusion.
8. E07b and E07c: command normalization shared by detector, defuser and conformance kit.
9. Academic labels F19, F22, F23 and correctness F09r, F13r, F18, F20 before any "verified" label is shown to students.
10. Resource-guard alignment with the owner rule (H02, H03) before any recognizer trial.
11. K01, K05, K06 (repository privacy).

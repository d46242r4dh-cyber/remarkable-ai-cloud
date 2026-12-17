# Agent 6 S6 report — security remediation verification and production readiness

Started from Agent 6 `3057d02` (S5 accepted as an independent verification milestone, not a production sign-off). All earlier findings, regression tests, evidence, mutation controls, gates and checkpoints are preserved.

**Restrictions observed throughout:**
- synthetic data only;
- no tablet contact, no laptop execution, no real notebook data;
- no model download or execution, no network connector execution;
- no new dependencies, no shared contract changes, no production changes;
- no integration branch, no merges or pull requests;
- no safeguard weakened.

Agent 6 did not request or access the private physical PDF, its identifiers or its contents.

Detail is in:
- `S6-FINDINGS-REGISTER.md` (findings);
- `S6-CONTRACT-RECOMMENDATIONS.md` (recovery, storage, delivery, transport, contracts);
- `S6-RELEASE-GATES.md` (15-gate matrix).

## 1. Latest heads (S6 cutoff, fixed)

| Agent | Head |
|---|---|
| A1 | `874e50e` |
| A2 | `a945a1b` |
| A3 | `db1d9ab` |
| A4 | `47ec426` |
| A5 | `028746d` |
| A7 | `ffd5964` |
| A8 | `c305a6a` |
| A9 | `98d3557` |
| A10 | `98b4452` |
| A11 | `45a0e18` |
| main | `ed69d20` |

Old/new pairs: A2 `66f6b07` → `a945a1b`; A3 `a93d30a` → `db1d9ab`.

## 2. Verified fixes

**No Agent 6 finding closed in S6.** No TODO passed unexpectedly at any of the 11 heads, and no closure was based on a completion report. S6 verified new invariants (register §2):
- first-page and duplicate-index completeness;
- fresh unlock recognition;
- moved and copied notebooks;
- restart recovery;
- exact-only command detection;
- look-alike rendering as `?`;
- Batch 4 D wrong-step handling;
- hint-guard blocking of numeric and symbolic forms;
- Agent 1 E3a page-tree, limit and malformed-input behaviour.

## 3. Partial fixes

| ID | Residual |
|---|---|
| E07 | E07b, E07c, **E07d (new)** |
| F09 | ∞−∞, ∞÷∞ |
| F12 | Mid-run abort is bounded only by 2 s |
| F13 | Derivatives and limits beyond 1e12 |
| I08 | Port side |

All are unchanged at the S6 heads.

## 4. Remaining findings

- **Medium:** K01, C05, **S6-D01d**, **S6-E10**, **S6-I09**.
- **Low-Medium:** D08/D08b, D08e, I05c, G11/G11b, G11c, G10/G10b, H02, F19, E07d, G15, H04.
- **Low:** the rest (register §7).

## 5. New findings (S6)

| ID | Severity | Owner | Summary |
|---|---|---|---|
| **S6-I09 / I09b** | **Medium** | A2 | Stored response records have no integrity check. 146 of 275 single-bit flips load as a different valid response. A response corrupted before first delivery is rendered, uploaded and reported `delivered`. This reproduces Agent 7's finding against Agent 2's code. |
| S6-E07d | Low-Medium | A2 | LaTeX `\mathrm{ANSWER}` and `\text{LOCK AI}` become a standalone command line in the response PDF |
| S6-G15 / G15b | Low-Medium | A2 | "x = four", full-width digits, "roots are two and three" and radicals in words leak in hint mode |
| S6-H04 | Low-Medium | A8 | No 30 s stability observation before intensive work (new owner policy) |
| S6-D01e | Low | A5 | The Agent 5 model accepts out-of-range page indexes as a complete batch |
| S6-F24 | Low | A3 | "Your work is correct" for a simplification that drops an excluded value |
| S6-K07 | Low | A1 | A duplicate object definition silently shadows page content |
| S6-H03b | Low | A8 | Out-of-order or stale readings accepted |
| S6-H05 | Low | A8 | The lock-candidate queue grows without bound; it should fail closed to LOCK |

**Re-classified and cross-agent:**
- E07c drops to Low/Info, because the renderer prints non-WinAnsi characters as `?`.
- R9-L02 (A9, High) was reproduced at the S6 heads.
- S8-O1 and S8-O2 (A8) were reproduced independently.

**ID correction:** checkpoint 1 called the integrity finding S6-I08. That ID belongs to an S5 finding, so it was renamed S6-I09 in checkpoint 2.

## 6. Activation (§B)

**Verified at A2 `a945a1b` and `66f6b07`:**
- a missing **first** page leads to 0 model calls;
- duplicate indexes are incomplete;
- the unlock baseline recognizes all pages afresh;
- there is no recognition cache, and a recognizer cannot inject a stale snapshot id;
- a moved or copied notebook first seen after unlock has its old ANSWER baselined, and a new ANSWER is answered;
- interrupted lock persistence and restart during generation still hold (S5 tests). The restart test was corrected for Agent 2's new ledger CAS tokens, which are not entries; production `ledger.list` filters them. It is mutation-checked.

**Open:**
- **D01d (Medium):** a missing last page. It needs an expected count from a source independent of the PDF. Agent 1's `/Count` is not independent.
- D08 to D08e: epochs, high-water mark, absent-means-locked in the model.
- **D01e** in Agent 5's model.

**Commands written while locked:**
- they are baselined at unlock;
- first-look locks and the `LOCK AI` baseline behave as in S5;
- cancellation is durable (OD-1).

Requirements prepared without contract changes: R-PG-1 (indexes exactly 0…n−1, independent count) and R-REC-1 (any future cache is keyed by content digest and recognizer version).

## 7. Backup and rollback (§C)

Recovery policy P1–P8 (contracts §2):
- starts locked after a known restore;
- needs an explicit owner unlock with a new integer epoch;
- needs a complete baseline;
- cancellations stay cancelled;
- nothing resumes automatically;
- ambiguous deliveries are reconciled, never resent;
- deletion generations stop silent restoration of learning records;
- missing or uncertain authorization state is locked.

**Detection limits.** HWMs and protected markers inside the data directory detect:
- single-record rollback;
- missing or corrupt records;
- partial-directory restores, only when another record carries a newer epoch.

They **cannot detect a whole-directory restore (T3)**. That needs an anchor outside the restorable unit (owner decision R2).

Phases:
- **R0**: models (now);
- **R1**: Agent 1's store, with the HWM as a separate CAS key, on Windows;
- **R2**: production, either a T3 anchor or a documented limitation.

## 8. Storage and deletion (§D)

**Agent 4 at `47ec426`** is unchanged:
- G11/G11b, G11c, G13 and C05 remain open;
- Agent 7's comparison shows a stale writer after `deleteScope` restores 11 events.

**Agent 7's measured sizes** (synthetic):
- whole-scope record: 18.9 KB, 78.8 KB and 299.5 KB written per event at 100, 500 and 2,000 events;
- segmented model: 5.4 KB to 15.7 KB, with stale-writer CONFLICT, ABA refusal and 0 silent bit flips.

These are models, not production storage.

**Agent 5 I7** (`durableFs`): unsynced deletions can resurrect after power loss. Deletion must be synced (file and directory) before it is acknowledged (R-ST-3).

Requirements R-ST-1 to R-ST-6: checksums, exclusive create and CAS, synced deletion generations, manifest digests, typed size refusal that never drops deletion state, and no writes with memory off. **No deletion guarantee is weakened to fit size limits.**

## 9. Delivery and integrity (§E)

**S6-I09 reproduced at A2 `a945a1b`:**
- `load` checks shape only;
- the PDF is rendered from the stored response at first delivery;
- the I04b substitution check cannot see a response corrupted before rendering;
- a one-bit change ("x − 2" to "x − 3") is uploaded and reported `delivered`.

Controls:
- an untampered response uploads exactly the bytes rendered at composition, so rendering is deterministic;
- truncated or non-JSON records are refused.

Fix direction (R-DL-1, R-DL-2): bind the composition digest at composition, in the same CAS step as `composed`, and verify it on load and before upload.

**Already verified:** I04b, I07 (untrusted upload result), OD-1 cancellation, lock and epoch checks before dispatch, stable request ids, title-independent reconciliation request.

**Open:** I04c, which also applies to Agent 5's new I7 journal (`create` binds whatever bytes are given), I05c and the I08 port side.

No physical upload was performed; the actual transport is unavailable at every head.

## 10. Local AI transport (§F)

**S6-E10 remains open.** No connector exists at any head, and `local: true` is still accepted by declaration.

`s6LocalAiAcceptance` has 14 acceptance checks, run with an injected fake `fetch` (no socket, no model). They cover:
- canonical loopback only (25 refused endpoint spellings, including name resolution, decimal, hex and octal addresses, mapped IPv6, userinfo, `/api/pull`, `/api/create`, `/api/delete`, dot segments);
- refusal before any request; POST only; no redirects;
- unapproved and swapped model ids; no pull after "model not found";
- request and response byte limits; shape validation;
- cancellation and late results; the timeout;
- no prompt or body in diagnostics.

Validation:
- a test-only reference oracle passes all checks;
- **6 mutants are all detected**: loose loopback, following redirects, no response cap, trusting the reply model id, no signal, echoing the body.

Proxy bypass and the Windows firewall need a code review and Windows testing. E07b remains open; it was not fixed by the `a945a1b` conformance-kit update.

## 11. Command injection and recognition (§G)

| Item | Status |
|---|---|
| Plain command lines | Defused (control) |
| Look-alike, full-width, zero-width and bidi variants | Never render as a command, because WinAnsi prints `?` |
| Soft hyphen | Removed by the defuser |
| **E07d (new)** | LaTeX-wrapped command words survive into the PDF as a command line |

Detection:
- only an exact standalone upper-case text line activates;
- invisible, bidi, look-alike, full-width, split, negated ("NO ANSWER", "DON'T ANSWER"), `ANSWER?`, maths, multi-line, shared-line and lower-case variants never activate;
- thresholds are not lowered (0.89 and 0.94 do not activate), and `validateThresholds` refuses 0.5.

**S8-O1 and S8-O2 reproduced:** 5 grouping pairs and 2 polarity pairs merge, and confidence rises from 0.80 to 0.85. Agreement must not raise confidence when readings change meaning (R-REC-2).

Normalization or filtering alone is not a complete boundary. The detector's exact-match rule plus the owner's thresholds are what hold today.

Not yet tested at the recognizer level: crossed-out commands, partial erasure and diagram overclaims. They depend on a real recognizer (gate 3).

## 12. Academic (§H)

At A3 `db1d9ab`, F09r, F12r, F13r, F18, F19, F20, F22 and F23 are all still open; no TODO passes.

**Batch 4 D** (independent, hand-derived controls): six wrong steps are reported as mistakes with a failed check and are never labelled verified; correct steps are accepted. At `a93d30a` the same steps were "could not be verified". Neither head labelled them verified, so no closure is claimed.

**F24 (new):** an unqualified "correct" for a simplification that drops an excluded value.

Outcome categories:
- **exact:** exact arithmetic, certificates;
- **numerical:** F22 shows the mislabelling;
- **curated:** biology;
- **approximation:** marked;
- **unsupported:** refused honestly;
- **failed-check:** withdraws "verified", except F19.

**Timeouts (F12r):** a timeout bounds the caller at 2 s, but the computation is not pre-empted mid-run. It is stopped at the next budget check (every 256 operations). Actual termination needs Agent 7's measurement, which is not executed here.

## 13. Tutoring and learning privacy (§I)

**Blocked in hint mode at A2 `a945a1b`:**
- digits, fractions, decimals, sums, powers;
- radicals in any symbol form and their decimal values;
- "x is four" and "x equals four".

The number-word check is mutation-verified.

**Open:**
- **S6-G15** ("x = four", full-width digits, listed number words);
- **G15b** (radicals in words);
- **R9-L02** (A9, High): physics results leak when the unknown's letter is absent from the question. Reproduced 9 of 9 on a scratch tree (A2 `a945a1b` + A3 `db1d9ab`).

**Documented semantic limits:** descriptions, bracketing, substitution checks, factorizations, Roman numerals, unevaluated forms, partial disclosure of question values, and multi-turn disclosure (untested). **No universal leak-prevention claim is made.**

Exam restrictions, marking-guide release, flashcard authorization, memory opt-out, retention, deletion, stale writers and cross-course privacy are unchanged since S5 (A4 unchanged). G10, G11 and G13 remain open.

## 14. Resource security (§J)

The owner's S6 policy is recorded verbatim, and the old general 1,000/500 MB thresholds are marked superseded. Agent 8's 1,000/500 MB stay acceptable as **workload-specific** stricter thresholds, pending owner confirmation.

At A8 `c305a6a`:
- **open:** H02 (automatic retry after OOM, skip on timeout), H03 (sampling gap), **H03b** (out-of-order or stale readings), **H04** (no 30 s stability window), **H05** (unbounded lock-candidate queue under malformed input);
- **controls hold:** 300 MB floor, paging stop, never dropping a lock candidate, no retry without a smaller configuration.

No laptop execution. OOM recovery and real cancellation are not measurable in the cloud.

## 15. Agent 1 handoffs (§K)

**E2** (owner-reported, physical; not verified by Agent 6) and **E3a** (synthetic; reviewed). Findings for each point in the brief:

| Point | Finding |
|---|---|
| Page-tree traversal | Correct: orphans counted, never pages |
| Expected page count | `/Count` is untrusted and cannot close D01d |
| Missing pages | Last-page gap open (D01d) |
| Vector limits | No timing or pressure; reconstruction status must propagate to confidence |
| Page identity | None exposed; none assumed |
| Empty stroke arrays | Linked to B09 |
| Image-change detection | B09 open |
| Malformed PDFs | Fail closed; 5 mutations killed |
| Duplicate objects | S6-K07 |

## 16. Consolidated contracts (§L)

See `S6-CONTRACT-RECOMMENDATIONS.md` §6. Approved owner policies are separated from proposals (§1). For each of C-S3-1 to C-S3-6 it gives exact security requirements:
- missing lock fails closed, including an empty store;
- monotonic integer epochs;
- complete baseline;
- storage integrity and atomic updates;
- deletion generations;
- composition integrity and delivery reconciliation;
- recognition provenance;
- explicit authorization.

No contract was changed.

## 17. Release gates (§M)

See `S6-RELEASE-GATES.md`: 15 gates, each with required and current evidence, blockers, owner, reviewed commits, independent-verification status and Windows/physical need. **No gate is cleared for production.** Synthetic results are never counted as physical evidence.

## 18. Test and mutation results

**Suite:** 439 tests (376 at the S5 close, plus 63 new S6 tests in 8 files).

| Head | Pass | Skip | TODO | Fail |
|---|---|---|---|---|
| A1 `874e50e` | 81 | 349 | 9 | 0 |
| A2 `a945a1b` | 204 | 217 | 18 | 0 |
| A3 `db1d9ab` | 107 | 321 | 11 | 0 |
| A4 `47ec426` | 105 | 325 | 9 | 0 |
| A5 `028746d` | 98 | 332 | 9 | 0 |
| A7 `ffd5964` | 57 | 377 | 5 | 0 |
| A8 `c305a6a` | 69 | 362 | 8 | 0 |
| A9 `98d3557` | 57 | 379 | 3 | 0 |
| A10 `98b4452` | 57 | 379 | 3 | 0 |
| A11 `45a0e18` | 66 | 370 | 3 | 0 |
| main `ed69d20` | 57 | 379 | 3 | 0 |

- **0 failures and 0 unexpected passes** at every head.
- The S6 files at the old A2 `66f6b07`: 71 tests, 42 pass, 9 TODO, 0 fail.
- New TODOs: 13, each confirmed to fail for its stated reason. The integrity TODOs were checked at the byte level; the out-of-range TODO fails with `1 !== 0`; and so on.

**S6 mutations: 16, all killed.**
- `engine.recover` abandon (1);
- answerFlow contiguity (1), and contiguity plus `validBatch` (1);
- the defuser (1; both controls fail);
- E3a: duplicate-kid check, `/Count` warning, orphan count, depth limit, encryption refusal (5);
- the study number-word conversion (1);
- connector-kit mutants (6).

All mutations were made in scratch worktrees and restored, with `git status` clean afterwards.

**Vacuity and identity checks:**
- every TODO and invariant carries non-vacuity assertions: records stored, uploads observed, failed checks recorded, ink extracted;
- failure identities are preserved (S5 TODO names unchanged);
- one artifact was corrected: the restart test read CAS tokens as ledger entries.

## 19. Privacy, ownership and checkpoints

Every checkpoint went through the same gate:
- the shared privacy scan ran with its exit code gated, never piped;
- only `tests/security/agent6/` and `docs/agent6/` were staged;
- no personal or model identifiers appeared in the staged lines;
- the push was verified on the remote.

**The gate worked twice in S6:**
- Agent 6's own hygiene test flagged literal private-network URLs in the new connector kit.
- The shared scan flagged a userinfo URL shaped like an e-mail address.

Both were fixed by using documentation-reserved addresses (`192.0.2.0/24`, `198.51.100.0/24`, `2001:db8::/32`), not by obfuscation. Neither had been pushed.

| Checkpoint | Commit | Content |
|---|---|---|
| S6-1 | `cf3df18` | Activation, injection, response integrity, PDF extraction |
| S6-2 | `767e79e` | Academic, tutoring, local AI kit, resource, register, contracts |
| S6-3 | (this commit) | Release gates, report |

Agent 9's tests were run only in a disposable scratch tree and were not copied into Agent 6's directories.

## 20. Remaining blockers and exact owner decisions

**Production blockers:**
- Medium: S6-I09, S6-D01d, S6-E10, C05, K01;
- every gate in `S6-RELEASE-GATES.md`;
- a T3 decision;
- Windows two-process storage verification;
- physical acceptance through Agent 1's procedures only.

**Owner decisions requested:**
1. Approve R-DL-1 and R-DL-2 (bind the composition digest at composition) for S6-I09.
2. Approve an **independent** expected page-count source (R-PG-1), and accept that the PDF's `/Count` does not suffice.
3. Approve recovery policy P1–P8, and choose either a T3 anchor or the documented limitation.
4. Confirm that Agent 8's 1,000/500 MB thresholds remain workload-specific, and that the 30 s stability window (S6-H04) applies to every trial.
5. Approve the E10 acceptance kit plus R-AI-1 as the clearing evidence for Local AI.
6. The S5 decisions remain open: C-S3-1 to C-S3-6 with refinements, R-AI-1, R-RG-1 (now updated in contracts §6).

All 30 original project features and long-term ambitions are preserved. Nothing in S6 removes or narrows a feature; every requirement here is a precondition for enabling a feature safely.

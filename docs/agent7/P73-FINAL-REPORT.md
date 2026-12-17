# P7.3 final report: performance remediation and low-memory architecture validation

Agent 7, P7.3 checkpoint 7.
- **Scope:** synthetic data only. Nothing ran on the tablet or the owner's laptop. No model was downloaded or executed, and no Windows API was called.
- **Ownership:** no production code, shared contract or other agent's files were changed. No integration branch, merge or pull request was created.
- **Evidence:** all measurements are from a Linux cloud container (Node v22.23.5, 4 vCPU, 16 GB). They are labelled [M] and are **not** laptop evidence. Labels: see [README.md](README.md).

## 1. Latest heads

**Review cutoff:** 2026-12-15T05:40:54Z. Every verdict below refers to these heads.

| Agent | 1 | 2 | 3 | 4 | 5 | 6 | 8 | 9 | 10 | 11 | main |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Cutoff | `874e50e` | `a945a1b` | `db1d9ab` | `47ec426` | `e56ebfd` | `3057d02` | `c305a6a` | `98d3557` | `98b4452` | `45a0e18` | `ed69d20` |
| Fetched 06:59:03Z | `34d64f4` | `ddfc903` | `1922ffb` | `29175a8` | `bed19a9` | `0430430` | `726cbcc` | `7cc0c49` | `ab0592f` | `3c8ee28` | — |

The post-cutoff heads were measured separately ([P73-POST-CUTOFF.md](P73-POST-CUTOFF.md)).

**Agent 7 checkpoints:**

| Checkpoint | Commit |
|---|---|
| start | `ffd5964` |
| CP1 | `799f5c1` |
| CP2 | `f130023` |
| CP3 | `0279486` |
| CP4 | `753aa55` |
| CP5 | `2fc7c57` |
| CP6 | `a154b5d` |
| CP7 | this commit |

## 2. Defects corrected

**At the cutoff:** none of the P7.2 performance defects was corrected in production ([P73-REFRESH-AND-POLICY.md](P73-REFRESH-AND-POLICY.md) §2.2).
- A2 S-4 (abandoned generation) was corrected by `callBounded` (`29bd121`): it returns 0.3–1.5 ms after an abort and discards the late result. The provider itself is not terminated.
- A4 S-2/S-3 stay closed.

**After the cutoff, production verified [M]:**
- **A4 G-2** checksum: 11.1 → 0.89 ms, identical on 2,005/2,005 samples.
- **A4 G-1** consolidation: 8,958 → 976 ms at 2,000 cards, identical merges.
- **A2 S-1** list reads: entries + 5 → 5. 7.7 ms at 10k answers.
- **A2 H-1** base64: 318 → 20.7 ms, identical bytes.
- **A2 S-3** response-record corruption: 23/50 garbled → 0/50; every corrupt record refused.

## 3. Remaining defects

**Agent 1**
- C-1/C-2: the device-export path runs out of memory at 60 dense pages.
- E-1: ink analysis takes 3 s per dense page.
- E-2: dense diagram, mixed and extra-dense pages are refused.
- No cancellation signal in E3a.

**Agent 2**
- C-3: 103 ms per 20 pages after the cutoff; the target is 10 ms.
- **S-5:** tokens are never removed.
- U-1: unchanged pages are re-recognized.
- R-2: the regex runs before the length check.

**Agent 3**
- F-1: engines ignore abort, so a call returns about 2 s after a 100 ms abort.
- F-2: the factor and rational-roots routines run for 192–257 ms without yielding.
- sqrt graph: 2 s.

**Agent 4**
- C-8: build and review-due take 538–568 ms.
- C-9: cost proportional to history.
- The stale writer restores deleted events after `deleteScope`.

**Agent 11 (prototype)**
- A11-1: budget overshoot.
- A11-2: journal not bounded in bytes.
- Whole-index rewrite on every save.

## 4. New regressions

- **S-5 (Agent 2):** compare-and-swap tokens are kept forever. That is 5 keys per answer, 0.97 KB at the cutoff and **1.19 KB after the cutoff** (tokens moved to `activation`). The tokens are correct for safety and must not be removed for speed; Part D gives a compaction rule that is proven safe.
- **S-1** was worse at the cutoff (8.0 ms last decile) and has been corrected after the cutoff.
- **No other regressions.** Possible PDF-render drift after the cutoff is within noise over three interleaved reruns.

## 5. Dense results (Part C, [P73-DENSE-NOTEBOOK.md](P73-DENSE-NOTEBOOK.md))

**PDF path (E3a):**

| Measure | Result |
|---|---|
| Dense text page | open 3.5 ms, extract 71 ms, **ink 3,045 ms**, render 68 ms |
| 60 pages | 5.65 s |
| 200 pages | refused by `maxFileBytes` |

- The exact variant (P-1…P-3) is identical on 48/48 pages. It is Reference-model only.
- E-6: 60,000 tiny shapes are refused only after 251.6 s and +311 MB. The proposal is an early count limit.

**Post-cutoff (`34d64f4`):** unchanged. Dense text ink analysis takes 2,892 ms; E-2 and E-6 remain open; the exact variant is still 48/48 identical ([P73-POST-CUTOFF.md](P73-POST-CUTOFF.md) §5).

## 6. Agent 2 results (Part D, [P73-AGENT2-REMEDIATION.md](P73-AGENT2-REMEDIATION.md))

**Ledger at the cutoff:**
- race safe;
- fuzz with per-step delivery and recovery passes;
- 30 exhaustive crash points.

**Compaction:**
- The naive collector re-opens a delivered entry, so it is **rejected**.
- Floor compaction keeps 2.0 keys and 272 B per answer and is safe. Both mutants are caught.

**Remediation at the cutoff:**
- H-1: 318 ms vs `Buffer` 2.3 ms.
- S-4: corrected.
- U-1: 5 of 5 unchanged pages re-recognized.

**Post-cutoff (`ddfc903`):**
- the integrity suite passes (0/30 crash points missed);
- S-1 and H-1 corrected;
- S-5 larger;
- U-1 open.

## 7. Scientific deadline results (Part E, [P73-SCIENCE-LEARNING.md](P73-SCIENCE-LEARNING.md))

- **F-1:** `AbortSignal.timeout(100)` settles after 2,015 ms.
  - `Promise.race` returns only when the solve finishes, so it is **not evidence of termination**.
  - The caller-deadline poll returns at 100.2 ms; it is Reference-model only.
- **F-2:** the factor gap is 257 ms; the rational-roots gap is 239 ms.
- **F-3:** a worker terminates in 3–12 ms. CPU after settle is ≤ 3 ms.
- Eight new cases were added; all are deterministic and identical.
- **Post-cutoff (`1922ffb`):** unchanged (2,006 ms; gaps 242 and 192 ms).

## 8. Learning results (Part F)

**At the cutoff:**

| Item | Current | Agent 7 reference |
|---|---|---|
| G-2 checksum | 11.1 ms | fused 0.9 ms |
| G-1 consolidation | 8,958 ms | prefix filter 496 ms, identical merges |
| C-9 per record | 10.4 ms | segmented model 0.69 ms |

- Memory off: 0 writes.
- The stale writer after `deleteScope` restores 11 events.

**Post-cutoff (`29175a8`):**
- G-1 and G-2 are production verified.
- C-8 and C-9 still fail.
- The deletion finding is open.
- Opt-in, deletion and retention are preserved: no Agent 7 change touches them.

## 9. Storage recommendations (Part G, [P73-STORAGE-DECISION.md](P73-STORAGE-DECISION.md))

**Recommended limits:**

| Namespace | Limit |
|---|---|
| C4 | 64 KiB, retain 4 |
| `response` | 4 MiB |
| `study` / `learning-memory` | interim 1 MiB, retain 1; then segmented, 128 items per 64 KiB segment |
| search | chunked, with a journal byte cap |

**Evidence:**
- A 64 KiB value refuses monolithic records at 428 events or 180 cards.
- At 1 MiB, a monolithic update writes 306–726 KB, against 21–48 KB segmented.
- Retain 4 multiplies disk use by 4.
- Puts cost 0.44–2.27 ms.
- Crash matrices pass 6/6 and 8/8; CAS and deletion semantics pass; mutants are caught.

**Decisions:** G-D1…G-D5. No contract change was made.

## 10. Segmented evaluation

**Segmented learning memory** (model) against Agent 4's whole-scope record:

| | At 2,000 events |
|---|---|
| Model | 0.69 ms, 15.7 KB written |
| Agent 4 whole-scope record | 8.7–10.4 ms, 299 KB written |

- **Equivalence:** the same events are read back.
- **Corruption:** 0 bit flips silently accepted. The run also records the known blind spot: a flip that renames a field to an equal JSON value can pass, as it does in Agent 4's own envelope control.

**Segmented store:**
- 8 crash points, including "between segment and manifest", where it leaves no orphan.
- About 1× disk use.

**This is Reference-model only.** Implementing it requires G-D2/G-D3.

## 11. Advanced budgets (Part H, [P73-ADVANCED-A11.md](P73-ADVANCED-A11.md))

- 412 dense pages fit the 50 MiB search budget: heap 60.4 MB, of which the index alone is 56.3 MB (135 B per posting).
- **Findings:**
  - A11-1: budget overshoot.
  - A11-2: the journal reaches 93 MB after 9k edits; projected 499 MB.
  - A11-3: deleted text stays until `snapshot()`.
- Limits refuse early, and excess query terms are truncated to 16.
- The prototype `searchStore.ts` after the cutoff addresses A11-3 at save time and rewrites the whole index on every save.
- Opt-in indexing, deletion and privacy are preserved.

## 12. Recognition readiness (Part I, [P73-RECOGNITION-READINESS.md](P73-RECOGNITION-READINESS.md))

- About 17.5 MiB in flight per page at 200 dpi.
- **R-1:** 300 and 400 dpi exceed the helper limits (2,048 per side, 4.19 M px).
- **Rules:**
  - one raster at a time;
  - `Buffer` encoding;
  - length check before the regex.
- A sequential recognizer protocol is defined.
- **No recognizer or model was run.** The model memory is unknown [U] and dominates. Passing the 300 MB floor does not establish that a recognizer fits.

## 13. Laptop procedures (Part J, [P73-LAPTOP-PROCEDURES.md](P73-LAPTOP-PROCEDURES.md))

| Step | Required available |
|---|---|
| L0 | 300 MB |
| L1 (`--child-heap=192`) | **642 MB** |
| L1-S | 500 MB |
| L4 | ≈ 1,200 MB |
| L5 | ≈ 1,542 MB |

- At typical availability (0.6–0.9 GB), **L4 and L5 cannot start**. This is an owner decision.
- The offline analyzer applies the 300 MB start and stop thresholds and an optional `requiredMB`.
- Nothing was executed.

## 14. Low-memory fallback (Part K, [P73-LEVEL3-FALLBACK.md](P73-LEVEL3-FALLBACK.md))

- A deterministic Level 3 rule set was **checked exhaustively** over 62,720 contexts:

| Outcome | Contexts |
|---|---:|
| deliver | 114 |
| refuse | 54,880 |
| defer | 3,806 |
| not applicable | 3,920 |

- Results: **0 violations**; 7/7 mutants caught.
- The proposal awaits owner approval (K-D1…K-D5). Until then the ladder goes from rung 2 straight to deferral.

## 15. Adversarial results (Part L, [P73-ADVERSARIAL.md](P73-ADVERSARIAL.md))

**Helper at 10×:** every case refused, all in ≤ 3.4 ms except **R-2** (57 ms and 53 MB, because the regex runs before the length check).

**Deck at 10×:** refused in 0.22 ms with 0 store operations.

**Activation, cancellation and restart:**

| Measure | Result |
|---|---|
| Asks | 300 |
| Answered (= uploads) | 200 |
| Cancelled | 100 |
| Duplicates after 6 restarts | 0 |
| Store use | 2.8 KB and 5.3 keys per ask |

## 16. Stability and recovery

**Stability (C-13):** retained memory ≤ 2.46 MB per 1,000 events; handle change 0. The status is now **Partial**, because S-5 is an unbounded store structure. In P7.2 the same criterion was Pass on memory alone.

**Recovery (C-14):**
- Resources recover in 11/11 classes.
- At the cutoff, A2 records were garbled in 23/50 cycles. After the cutoff that is corrected (0/50).
- The status stays **Partial** until the whole r01–r11 suite is rerun on settled heads. **Memory recovery is not reported as functional recovery.**

## 17. Integration plan (Part M, [P73-INTEGRATION-PLAN.md](P73-INTEGRATION-PLAN.md))

The plan covers all stages, from USB discovery to search indexing:
- per-stage metrics: time, CPU, heap, RSS of each child, bytes, output digest, store operations, outcome;
- runs: baseline, cancellation, fault injection, repetition, low memory;
- owner-policy gates;
- a laptop phase as L7.

**No integration branch was created.**

## 18. Cloud dashboard ([P73-DASHBOARD.md](P73-DASHBOARD.md) §1)

At the cutoff:

| Status | Count | Criteria |
|---|---:|---|
| Passed | 3 | C-4, C-7, C-11 |
| Failed | 7 | C-1, C-2, C-3, C-5, C-6, C-8, C-9 |
| Partial | 4 | C-10, C-13, C-14, C-15 |
| Reference-model only | 1 | C-12 |

## 19. Laptop dashboard ([P73-DASHBOARD.md](P73-DASHBOARD.md) §2)

| Status | Count |
|---|---:|
| Not measured | 12 |
| Windows verification pending | 7 |
| Passed | 0 |

**No cloud result passes a W criterion.**
- W-3 and W-4 cannot pass at typical availability.
- W-11 already fails its cloud proxy (worst case 2.0 s).

## 20. Handoffs

| To | Items |
|---|---|
| Agent 1 | E-1/E-2: exact variant P-1…P-3 and a pair-budget design for diagrams; an early count limit for E-6; P1/P2 digests for the device-export path; a cancellation signal in E3a; L0/L1/L1-S execution when the owner authorizes it |
| Agent 2 | S-5 floor compaction (Part D rules); U-1 skip of unchanged pages (cached recognition never satisfies a new unlock baseline); R-2 length check first; C-3 remaining cost |
| Agent 3 | F-1 deadline poll inside `Budget`; F-2 yield points in factor and rational roots; sqrt graph cost |
| Agent 4 | C-8 index for build and review-due; C-9 segmentation after G-D2/G-D3; stale writer after `deleteScope` |
| Agent 5 | G-D1 limits; K-D5 "no model" field; OD-12 search namespace |
| Agent 6 | G-D2 interim limits; K-D4 learning from deterministic answers |
| Agent 8 | Part I protocol; 200 dpi maximum given R-1 |
| Agent 9 | 10× regression cases ([P73-ADVERSARIAL.md](P73-ADVERSARIAL.md) §4); per-method memory-off write counts (C-10) |
| Agent 10 | K-D2 notice wording |
| Agent 11 | journal byte cap (A11-2); incremental segments instead of a whole-index rewrite; G-D4 |

## 21. Test results

- `node --test --test-concurrency=1 "benchmarks/agent7/test/*.test.ts"`: **62 pass, 0 fail** at checkpoint 7; **64 pass, 0 fail** at checkpoint 8 (addendum).
- Mutation checks, each caught:
  - ledger variant (2 mutants);
  - storage model: `rename` instead of no-replace `link` without the revision check; orphan sweep removed (caught at 4/8 crash points);
  - Level 3 (7/7).
- Equivalence checks:
  - ink variant 48/48;
  - fingerprint 2,005/2,005;
  - dedupe merges identical;
  - base64 identical;
  - probe output digests identical wherever the code was unchanged.
- **Agent 1 failing tests by exact identity:**
  - 117 of 873 at `874e50e`, all of them Windows-only gate suites;
  - none in E3a;
  - no Node 22 regression.

## 22. Privacy and ownership

- `node scripts/privacyScan.ts`: **0 findings.**
- Changed files are only under `docs/agent7/` and `benchmarks/agent7/`.
- Results contain no local paths.
- No real content was used and no credentials appear.
- No model identifiers appear in repository artifacts.

## 23. Checkpoints and remote verification

- CP1–CP6 were pushed and verified equal to `origin/claude/beautiful-hawking-43ub15` after each push.
- CP7 is verified the same way at commit time.
- Historical results are kept under their original tags. The post-cutoff results use separate `post-cutoff-<commit>` tags.

## 24. Blockers and owner decisions

1. **Laptop memory.** L4, L5 and L7 cannot start at typical availability. Free memory first, or accept that model measurements wait. W-3 and W-4 cannot pass as written.
2. **Authorization** for L0, L1 and L1-S (no model, synthetic data).
3. **G-D1…G-D5:** storage limits and segmentation; search persistence.
4. **K-D1…K-D5:** whether to adopt Level 3.
5. **A recognizer choice** (Agent 8, owner), needed before W-6.
6. **An integration branch**, created by the owners when they decide; needed for C-12 and W-13.
7. **Diagram-heavy pages** (E-2): accept refusal for now, or fund a new pair-budget design.

## Addendum: checkpoint 8 (Agent 6 resource-policy findings)

Agent 6 reviewed `benchmarks/agent7/lib/resourcePolicy.ts` (tests `tests/security/agent6/s6Resource.test.ts`, section "S6-J"). Its review confirmed:
- the 300 MB floor;
- the 30 s default observation;
- 1 s sampling;
- refusal below the floor plus the declared peak;
- zero automatic retries.

It reported three Low findings, all in Agent 7's own code. All three are corrected:

| Finding | Problem | Correction | Test |
|---|---|---|---|
| S6-H06 | `--settle=0..29` could shorten the owner's 30 s observation | `--settle` accepts integers 30–600 only; anything else is refused before the run starts | `test/resourcePolicy.test.ts` "S6-H06" |
| S6-H07 | With no paging counters (off Linux) the run was accepted as settled | Unmeasured paging is **not settled**: the preflight refuses. The only way past it is `--paging-unobserved-ack`, which needs the owner's approval and is recorded in the result (`pagingUnobservedAck`). It never overrides measured paging or a low reading | "S6-H07" |
| S6-K05 / K05b | Results recorded the exact OS release and CPU model; child stderr could be copied into results | Results carry only `envLabel()`: Node version, platform, arch, logical CPUs and memory in GB. Child stderr is no longer recorded (a heap-limit error is still classified). The 27 committed result files had their OS release and CPU model strings replaced by "redacted (S6-K05)". No measurement changed. Earlier commits still contain the strings | "S6-K05" |

Other changes:
- The superseded "≥ 1,000 MB to start" comment in `advanced/a11.ts` is gone.
- The laptop commands in [P73-LAPTOP-PROCEDURES.md](P73-LAPTOP-PROCEDURES.md) now include `--paging-unobserved-ack`. The approval for each L step therefore includes this flag. Paging cannot be measured on Windows, so the operator watches it by hand.

**Not changed: there is no monitoring during a step.** Memory is checked between steps, and each child process has a heap cap. Agent 6 lists this as information, not a defect. A continuous in-step monitor would be a new design, and is left for an owner decision.

**Effect on cloud results:**
- The cloud runs in checkpoints 1–7 used `--settle=5`. Those runs measured paging (Linux) and stayed far above the floor.
- Their results stay valid as cloud measurements. Each records the settle value it used.
- From checkpoint 8 on, cloud runs also observe for at least 30 s.

## Acceptance and outstanding production integration requirements

**The owner accepted P7.3 at checkpoint `1447ae0`.** That checkpoint and every independently verified fix stay as they are, including Agent 6's closure of S6-H06, S6-H07 and S6-K05/K05b (Agent 6 checkpoint `4e8b3bd`). No history is rewritten.

The following are **outstanding production integration requirements**. Neither is met today. Neither may be worked around by bypassing a resource safeguard: `--paging-unobserved-ack` is only for runs the owner approves one by one, and is never a default.

| ID | Requirement | Why | Current state | Owner |
|---|---|---|---|---|
| PIR-1 | **Windows paging measurement.** The admission gate must measure paging on Windows (for example `\Memory\Pages Input/sec` or an equivalent counter) and refuse to start unless paging is measured and settled | Owner policy: "Preserve settled paging requirements" | Agent 7 runners refuse unmeasured paging. On Windows a run can start only with the recorded manual-watch acknowledgement. Agent 8's guard refuses unmeasured paging (`ee909b9`) | production runtime (A1), with A8's guard |
| PIR-2 | **Continuous memory monitoring during a step**: stop immediately when available memory falls below 300 MB, or on instability, within a step and not only between steps | Owner policy: "Stop below 300 MB or upon instability" | Agent 7 checks between steps, plus a heap cap on each child process; nothing samples during a step | production runtime (A1); A7 to verify |

Both are added to the blocking items of the integration plan ([P73-INTEGRATION-PLAN.md](P73-INTEGRATION-PLAN.md) §5).

**Status:** Agent 7 is in standby. P7.4 has not started. Work resumes only when integration work is explicitly assigned.

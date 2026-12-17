# P7.2 final report: performance hardening, regression verification and resource architecture

Agent 7, P7.2 checkpoint 6, 2026-12-15.

**Evidence labels:** see [README.md](README.md).

**Environment:** every [M] figure comes from the Linux cloud container (Node v22.23.5, Xeon 2.1 GHz, 4 vCPU, 16 GB). **No figure here is laptop evidence.**

**Scope:**
- No physical measurement was taken or authorized.
- No production module, shared contract, threshold or other agent's file was changed.
- Every recommendation is a proposal to the owning agent.

## 1. Latest commit and remote verification

| Checkpoint | Commit | Content |
|---|---|---|
| CP1 | `3621ec3` | Part A: benchmark verification, baseline-failure analysis |
| CP2 | `ed7ca0b` | Parts B and C: stability and recovery suites |
| CP3 | `2f9dbc7` | Parts D, E and H: dense notebook, staged recognition, recognizer protocol |
| CP4 | `6b37729` | Parts F and G: scientific and learning verification |
| CP5 | `5283820` | Parts I and J: LLM plan, advanced-feature resources |
| CP6 | this commit | Parts K, L, M and N, the final snapshot, this report |

- Each checkpoint was pushed to `origin/claude/beautiful-hawking-43ub15`.
- After each push, the local head was verified equal to the remote head.
- The CP6 hash and its remote verification are given in the hand-back message, because a commit cannot contain its own hash.

## 2. Reviewed commits

| Agent | At P7.1 | At CP1 (Part A) | **Final snapshot (CP6)** |
|---|---|---|---|
| 1 | `84c5fc5` | `eb15e33` | **`be2bd55`** |
| 2 | `0a9aa26` | `6f586fc` | **`43cd500`** |
| 3 | `fd1e42a` | `b8cbdf6` | **`d4ac3ea`** (engine code identical to `dfdd3f8`) |
| 4 | `5f3840c` | `06c240d` | **`1590b78`** (storage, memory, deck and text code identical to `4e74927`) |
| 5 | `cbdf033` | `79499b5` | read: I2 storage specification (`maxValueBytes` proposal) |
| 6 | `63e8613` | `342a82d` | read only, for invariants |
| 8, 9, 10 | — | `88bef2d`, `543855b`, `7564e67` | read only |
| 11 | — | no branch at CP1 | **`b8e97e1`** measured; `8ed6093` (documentation only) after it |

All other agents' code was used read-only, from detached checkouts outside the repository.

## 3. Benchmark inventory (all under `benchmarks/agent7/`)

| Directory | What it measures | New in P7.2 |
|---|---|---|
| `scenarios/`, `probes/`, `run.ts`, `compare.ts` | P7.1 model scenarios; probes of Agents 1–4 | output digests, OS record, helper-protocol probes |
| `resilience/` | C-13 stability (8 workloads plus 2 controls); C-14 recovery (r01–r11); integrity | yes |
| `dense/` | dense-notebook alternatives d01–d08; equivalence against the real `diffPages` | yes |
| `a2/sha256.ts` | exact pure-JS SHA-256, checked against `node:crypto` as oracle | yes (CP6) |
| `a3/` | cancellation, deadline poll, worker termination | yes |
| `learning/` | exact dedupe filter, fused fingerprint, segmented-storage model | yes |
| `advanced/a11.ts` | search, graph, template and context limits of Agent 11 | yes |
| `llm/analyze.ts` | offline analyzer for the I-plan JSON lines (no model is run) | yes |

**Framework tests:** 37 (`benchmarks/agent7/test/`), all passing on Node 22.

## 4. P7.1 vs P7.2

### Same probe code, P7.1 heads vs CP1 heads

- 54 pairs: 51 the same with identical output; 1 the same with a changed output (A3 biology text); 1 judged noise; 1 still failing (A1, 60 pages).
- `compare-p71-p72.*`

### CP1 heads vs final heads

`compare-p72-cp1-final.*`; 43 pairs the same.

| Probe | CP1 | Final | Cause |
|---|---:|---:|---|
| A2 activation batch, 20 pages | 3.9 ms | **170 ms** | baseline establishment hashes every stroke with pure-JS SHA-256 |
| A2 activation batch, 60 pages | 3.5 ms | **537 ms** | same |
| A4 memory record, 2,000 events | 176 ms / 50 | **605 ms / 50** | checksum `fingerprint` (the S-3 fix) |
| A4 deck persist, 2,000 cards | 13 ms | **56 ms** | same checksum |
| A2 PDF, 400 | 37 ms | 51 ms | within budget |
| A3 sqrt graph | 2,209 ms | 2,009 ms | new 2 s `maxMillis` cap |
| A1 60 dense pages | OOM | OOM | `changeDetection.ts` unchanged |

## 5. Verified closures

A defect is called closed only when its acceptance check passes.

| Finding | Evidence |
|---|---|
| **S-2** (A4): expired sessions blocked new ones | 0 refused over 1,000 events; 19 persisted sessions retained; `resilience-stability-p72-final.*` |
| **S-3 for A4**: deck and scope bit flips | 0 of 6,381 deck flips and 0 of 3,159 scope flips accepted; `resilience-integrity-p72-final.json` |
| **C-13** stability | all 8 real workloads pass; both controls behave |
| **C-14** recovery (resources) | 11 of 11 classes pass |

**Not closed:** every P7.1 performance defect (C-1, C-2, C-5, C-6, C-8, C-9).
- A3's cap improved C-5 and C-6 but did not bring either within its target.

## 6. Remaining defects

**Blockers:**
- **C-1/C-2:** A1 dense OOM.
- **C-6:** A3 caller deadline not honoured, so it returns after 2,003 ms instead of ≤ 150 ms.

**High:**
- **C-3 regression** (A2).
- **C-8:** dedupe takes 7.3 s at 2,000 cards (A4).
- **Staged recognition:** all pages are recognized per request (A2).
- **Cross-process stale write** restores deleted learning events (A4/A1, documented by A4 as S6-G11).
- **S-3 for A2:** response records accept 186 of 310 bit flips silently.

**Medium:**
- **C-9:** 12.1 ms per record.
- **S-1:** ledger read per delivery pass.
- **H-1:** base64 encoding.
- **J-1:** search index at 464 MB.

**Low:** S-4 (timer kept after an abandoned generation).

**Decision needed:** `maxValueBytes`.

Full register: [P72-DASHBOARD.md](P72-DASHBOARD.md) §3.

## 7. Stability (Part B, C-13)

- **Threshold:** ≤ 10 MB retained growth per 1,000 events, and no unbounded structure.
- **Final heads:** every workload retains ≤ 1.01 MB (excluding the store), with handle Δ 0.
- **Controls:** the no-op control passes (0.21 MB); the 16 KB leak control fails as intended (16.0 MB).
- **Latency:** S-1 is the only growth.
  - At 1,000 answers, the answer pipeline's last-decile latency is 4.6 ms (from 1.7 ms).
  - At 5,000 answers it is 22 ms, from `ledger.list()` in `delivery.ts:302`.
  - This is time, not memory, so C-13 still passes.
- **Details:** [P72-STABILITY-RECOVERY.md](P72-STABILITY-RECOVERY.md); `resilience-stability-p72-final*.md`.

## 8. Recovery (Part C, C-14)

11 of 11 failure classes pass on resources: retained memory ≤ 0.25 MB, 0 handles, 0 mismatches in later valid requests.
- **r09:** all abandoned work was collected (110/110).
- **r10, corrupted records:**
  - Agent 4 detects every corrupt deck (`STORAGE_CORRUPT`); recovery is explicit deletion.
  - **Agent 2's response record comes back garbled in 23 of 50 cycles.** This is behaviour finding S-3, not a resource failure.
- **Workload change:** the r10 workload was updated in CP6 to use A4's revision-checked save path (`adoptRevision`) and its documented recovery (`deleteDeck`). The new A4 correctly refuses corrupt records and stale revisions.

## 9. Dense notebook (Part D)

**Root cause:** string fingerprints, and two exports held as objects at once.

**Measured alternatives** (`P72-DENSE-NOTEBOOK.md`):
- incremental 128-bit digest: 5× faster;
- packed points: 4.6–7.7× smaller;
- page-at-a-time streaming: flat 144 MB RSS from 5 to 200 pages;
- metadata-first: constant time, but only when trustworthy markers exist.

**Correctness:** all were checked against the real `diffPages` under edits, reordering, copies, deletions and missing metadata.

**Proposal to Agent 1:** P1 and P2 now, with no contract change; P3 as the structural fix, through Agent 5; P5 only after physical proof that markers change with the content.

## 10. Staged recognition (Part E)

**Five processing modes.** **Cached recognition is never used for a new unlock baseline**, and the P7.1 suggestion that it could be is withdrawn.

**Coverage:** complete coverage is unchanged. The mandatory full recognition after an unlock costs the same time but holds about one page in memory.

**Estimated gain [E]:** an `ANSWER` on an unchanged notebook in the same epoch drops from 20 × r to about 1–3 × r.

**Contract proposals:** C7-E1 to C7-E4, through Agent 5. Agent 6 review is required.

## 11. Scientific (Part F)

**Measured at A3 `dfdd3f8`; engine code unchanged at `d4ac3ea`.**

**Cooperative cancellation vs real termination:**
- A 100 ms `AbortSignal.timeout` does not stop the engine. The run settles at 2,018 ms, and a complete answer can arrive at 678 ms.
- A deadline read at each existing poll point stops it at **100.2 ms**.
- `worker.terminate()` is the only hard stop: ≤ 6.7 ms, with no CPU use afterwards. Startup costs 69–136 ms.
- **A `Promise.race` timeout is not evidence that computation stopped.**

**Proposals:**
- **F-1:** caller deadline in `Budget`.
- **F-2:** charge the 182 ms factor-candidate gap to the budget.
- **F-3:** an optional worker as a safety net.
- **Tests F-T1 to F-T7.**

No competing solver was built. Details: [P72-SCIENTIFIC-VERIFICATION.md](P72-SCIENTIFIC-VERIFICATION.md).

## 12. Adaptive learning (Part G)

**Closed:** S-2 and S-3 for A4.

**Regressions from the checksum:**
- memory record: 3.5 → 12.1 ms;
- deck persist: 13 → 56 ms.

**Exact fixes (identical output):**
- **G-2:** fused fingerprint, 10× faster (8.73 → 0.83 ms at 300 KB).
- **G-1:** dedupe at 2,000 cards: 7,956 ms → 910 ms with cached token sets, → 459 ms with the prefix filter. The merges are identical.

**Storage:**
- **Measured sizes:** scopes up to 299 KB, decks up to 722 KB.
- **`maxValueBytes`:** **64 KiB is too small.** Interim 1 MiB, or segmentation.
- **Segmentation model:**
  - immutable manifest revisions through `putIfAbsent`; epoch for `deleteAll`; tombstone for `deleteScope`; retention also on read;
  - 0 mismatches against A4 over 1,500 fuzz steps; every fault scenario passes;
  - 15.7 KB per write instead of 299 KB;
  - compatible with A4's `casStorage.ts`.
- **Memory off:** still 0 writes.
- **Stale writes:** without a K-1 compare-and-swap store, a stale writer in another process restores deleted events today (11 in the model). No recommendation here relies on avoiding that.

Details: [P72-LEARNING-VERIFICATION.md](P72-LEARNING-VERIFICATION.md).

## 13. Recognition readiness (Part H)

**Not ready to measure on the laptop:** no recognizer has been chosen yet (Agent 8).

**Cloud measurements of the helper protocol:**
- stroke requests: 32 ms at the 200,000-point maximum;
- `parseResponse`: 0.07 ms;
- **H-1:** a 2048² bitmap request takes 670 ms with a 308 MB peak. The cause is pure-JS base64. `Buffer` encodes it in 2.5 ms with identical output.

**Laptop protocol:** written for Agent 8 and Agent 1 (L6). The key acceptance is **0 false activations**.

Details: [P72-RECOGNITION-RESOURCE-PROTOCOL.md](P72-RECOGNITION-RESOURCE-PROTOCOL.md).

## 14. LLM measurement plan (Part I)

- **Cells:** I-1 to I-12 (load, generation, context, output, structured compliance, unloading, idle, VRAM, CPU fallback).
- **Analyzer:** `llm/analyze.ts` reads Ollama's own JSON fields offline.
- **Context:** **4,096 stays provisional.** A larger window needs I-4 evidence that useful prompts are truncated, plus VRAM headroom (§5 of the plan).
- **Not done:** no model was downloaded or run.

Details: [P72-LLM-MEASUREMENT-PLAN.md](P72-LLM-MEASUREMENT-PLAN.md).

## 15. Advanced features (Part J, with Agent 11 `b8e97e1`)

**Search index at its cap:**
- 6.0 M postings; 464 MB settled, 675 MB RSS (about 2× Agent 11's estimate);
- refused correctly (`INDEX_FULL`); query 66 ms.

**Other features pass at their limits:**
- index churn: +0.26 MB;
- graph: 200 symbols, 6 ms;
- templates: ≤ 2.3 ms;
- context selection: 500 candidates in 6 ms.

**Proposals:**
- **J-1:** ≤ 50 MB index budget, about 620 k postings.
- **J-2:** an on-disk index beyond about 3,700 pages.

The prototype is not delayed by either. Details: [P72-ADVANCED-FEATURES-RESOURCES.md](P72-ADVANCED-FEATURES-RESOURCES.md).

## 16. Memory budgets

**Unchanged** (Agent 1's rules and P7.1):
- start a run only with ≥ 1,000 MB available; stop below 500 MB; paging settled;
- W-2 idle ≤ 120 MB; W-3 ≥ 3.0 GB with the model resident; W-5 VRAM ≤ 3.2 GB.

**New targets [T], from P7.2 measurements:**
- page digests: 16 B per page persisted;
- streaming: about one page in flight, about 10 MB [E];
- search index in the bridge process: ≤ 50 MB;
- encoding at the 2048² maximum adds ≤ 32 MB peak;
- per-namespace store value limits sized to measured records.

Details: [P72-RUNTIME-ARCHITECTURE.md](P72-RUNTIME-ARCHITECTURE.md) §7.

## 17. Latency targets

**Unchanged:** all W targets (LATENCY-BUDGET; best 15 s, typical 30 s, difficult 90 s; abandon at 180 s) and all C targets.

**New regression targets [T]:**
- engine returns ≤ 150 ms after a 100 ms deadline (F-1);
- bitmap encoding ≤ 20 ms at 2048²;
- background indexing ≤ 20 ms CPU per page, yielding to requests;
- activation batch back to ≤ 10 ms per 20 pages for already-known pages, with baseline establishment budgeted separately once the faster hash is in.

**Pure-JS SHA-256 variant:**
- exact, 302 cases, 0 mismatches;
- 15,000 strokes: 358 ms → 74 ms (`node:crypto`: 21 ms).

## 18. Cloud dashboard (C-1 … C-15)

**7 pass, 7 fail, 1 partly:**

| Result | Criteria |
|---|---|
| Pass | C-4, C-7, C-11, C-13, C-14 (resources), C-10 (`record` path), C-12 (model only) |
| Fail | C-1, C-2, C-3, C-5, C-6, C-8, C-9 |
| Partly | C-15 |

Each row has commit, method, target, observed, uncertainty, owner and next action: [P72-DASHBOARD.md](P72-DASHBOARD.md) §1.

## 19. Laptop dashboard (W-1 … W-19)

**0 of 19 measured.** Each row carries its cloud proxy or estimate, labelled as such, and the L-step that would measure it ([P72-DASHBOARD.md](P72-DASHBOARD.md) §2). **No cloud figure is used to pass a W criterion.**

## 20. Agent 1 handoff (Part L)

**Supervision profiles:**
- **D0** minimal supervision, the default;
- **D1** normal development, recorded for W-19;
- **D2** unattended, not available yet.

Development tools cannot all be closed while Agent 1 supervises. Application consumption (the measured processes' working sets) is therefore reported separately from supervision overhead.

**Steps L0–L7:**
- refined with profile, prerequisite, duration, tablet need and outputs;
- **L0 → L1 → L4 → L5** need no tablet and are the cheapest evidence;
- memory and paging thresholds are unchanged;
- every step needs owner approval through ChatGPT.

Details: [P72-AGENT1-INSTRUCTIONS.md](P72-AGENT1-INSTRUCTIONS.md).

**Urgent items for Agent 1:**
- P1/P2 digests;
- a K-1 compare-and-swap store;
- per-put latency figures for the value-limit decision.

## 21. Other handoffs (Part N)

**Urgent:**
- **A2:** exact SHA-256 fix; staged recognition.
- **A3:** F-1, F-2.
- **A4:** G-2.
- **A5:** `maxValueBytes`, caller deadline, C7-E contract.
- **A8:** recognizer trial.

**Decisions** (owner with A2 and A10):
- the level 3 deterministic answer;
- the storage limit.

Full list: [P72-HANDOFFS.md](P72-HANDOFFS.md).

**Runtime ladder (Part M):**
- levels 0–5: normal, unload, owner-configured tier, deterministic answer, defer, stop;
- **level 3 is a proposal only.** It is never silent, and it never bypasses security, activation, exam lock or explicit authorization.

## 22. Privacy and ownership

- **Data:**
  - only synthetic, seeded data; no real notebook content;
  - no model download or run; no device or laptop access; no paid or remote API;
  - no new dependency.
- **Files written:** only `docs/agent7/` and `benchmarks/agent7/`. This is checked before each checkpoint with `git diff --name-only origin/main`, filtered to those paths: empty.
- **Privacy scan:** `scripts/privacyScan.ts` reports 0 findings before each checkpoint.
- **No machine paths** in results or documents. Checkout paths are recorded as commit hashes only.
- **Git:** no merge, pull request, force-push or change to `main`.

## 23. Uncertainties

1. **Cloud vs laptop.** Absolute times and memory figures will differ on Windows and the i5-11400H. Defender, NTFS and paging are not represented. L1 gives the calibration factor.
2. **Node version.** The container has Node 22; the repository requires Node 26. Probes run under Node 22 type stripping.
   - The 114 A1 baseline failures are all Windows-only gates.
   - Node 26 cannot be ruled out as a factor for other timings.
3. **Model figures.** Results labelled model ([M-model]), such as the segmented store and the dense alternatives, come from Agent 7's reference code, not from agent code. Their gains depend on how the owner implements them.
4. **Recognition and LLM** costs remain [E] until L4 and L6.
5. **Moving code.** Agents' code is still changing. Every figure is tied to the commit named in its row.
6. **Hash variant.** The A2 SHA-256 speed-up assumes the boundary rules allow a different pure-JS implementation. `node:crypto` (17× faster) is A2's and A6's choice.
7. **Ad hoc figure.** The 32 MB heap observation in the learning document is a one-off reading, labelled as such.

## 24. Proposed next assignment (P7.3, for the architect to decide)

1. **Re-verify** each urgent fix once the owners land it: C-3, C-6, C-8, C-9, C-1/C-2, S-3 for A2. Use the same probe code back to back, and close a finding only when its criterion passes.
2. **Integrated pipeline (C-12 on real code).** Measure it once an integration branch is authorized.
3. **Laptop evidence.** Analyze Agent 1's L0/L1/L4/L5 results (W-2, W-3, W-5, W-8 to W-10, W-19) and recalibrate every [E] budget.
4. **Recognizer trial** with Agent 8 (L6): W-6, W-7, bulk-indexing throughput.
5. **Value-limit decision support** with Agents 5, 1, 4 and 6, using the laptop per-put latencies.
6. **C-15 limits suite** at 10×, with Agent 9, once Agent 5's limits are final.

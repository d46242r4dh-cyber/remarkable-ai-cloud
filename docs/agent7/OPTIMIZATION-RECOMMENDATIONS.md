# Optimization recommendations by agent (N)

**Proposals only.** Agent 7 approves nothing on behalf of another agent and changes no file outside `docs/agent7/` and `benchmarks/agent7/`. Each item has:
- **Priority** (P1 = high user impact or a resource-exhaustion risk);
- **evidence** ([M] measured in the cloud, [R] code read, [E] estimate);
- **the acceptance criterion** it serves (PERFORMANCE-ACCEPTANCE-CRITERIA.md).

## Agent 1: local runtime and physical resource measurements

| ID | P | Recommendation | Evidence | Criterion |
|---|---|---|---|---|
| R-A1-1 | P1 | Streaming SHA-256 page fingerprints instead of concatenated point strings | [M] 1.09 s and 431 MB at 20 dense pages; OOM at 60 | C-1, C-2 |
| R-A1-2 | P1 | Memory admission and stop checks in code, using the existing thresholds unchanged | [R] none in code today | W-4 |
| R-A1-3 | P2 | Packed typed-array strokes and page-at-a-time iteration (additive contract method) | [M] ≈ 106 B/point → 12 B/point | C-1, W-14 |
| R-A1-4 | P2 | Ollama residency policy: one model, `NUM_PARALLEL=1`, explicit `num_ctx` 4096, bounded `keep_alive` (owner approval) | [E] | W-3, W-8, W-9 |
| R-A1-5 | P2 | Run the physical sequence L0–L7 when batches allow | — | W-* |
| R-A1-6 | P3 | Production `PrivateStore` with indexed `keys()`; large-buffer hashing via `node:crypto` | [R], [M] F7 | C-9 |

## Agent 2: recognition, context and PDF efficiency

| ID | P | Recommendation | Evidence | Criterion |
|---|---|---|---|---|
| R-A2-1 | P1 | **Staged recognition**: command candidates on changed pages first (lock checked before), then the question region, then bounded context; never all pages per event | [R] `answerFlow` recognizes all pages; [E] 10–30 s saved | W-6, W-13 |
| R-A2-2 | P1 | Recognition cache keyed by stable page key, page digest, recognizer version and configuration; private namespace; never used while locked; deleted with delete-all. Preserve batch completeness (C1) | [E] | W-13 |
| R-A2-3 | P2 | Per-page activation baseline keyed by A1 page digest, to avoid re-hashing every stroke in pure JS and re-reading a ≈ 5 MB baseline record per batch | [R]; [M] pure-JS SHA-256 ≈ 24–28 MB/s | C-3, W-16 |
| R-A2-4 | P2 | Rasterize regions, not pages, with a reused buffer | [M] 0.3 ms vs 7.5–20 ms per page | W-6 |
| R-A2-5 | P2 | JSON-schema constrained decoding (needs `LlmOptions.format?`, additive) to avoid repair round-trips; byte-stable system prompt first, for prefix reuse | [E] | W-9 |
| R-A2-6 | P3 | PDF: check the 40-page and 4 MB caps progressively during layout rather than after the full build | [R] (review); [M] 32 ms at 864 KB, so low priority | C-7 |
| R-A2-7 | P3 | Release the recognizer before inference (orchestration) | [E] | W-4 |

## Agent 3: scientific computation efficiency

| ID | P | Recommendation | Evidence | Criterion |
|---|---|---|---|---|
| R-A3-1 | P1 | **Deadline inside `Budget.spend`** (`performance.now()` against a per-request deadline). A timer-based `AbortSignal` cannot fire during synchronous work | [M] 100 ms abort → 2.10 s, normal return | C-6, W-15 |
| R-A3-2 | P1 | Charge exact `sqrt` simplification to the budget (per trial divisor) or cap the digits of n·d; sample graphs in floating point; validate graph labels before sampling | [M] 2.15 s hostile graph | C-5 |
| R-A3-3 | P2 | Charge and cap rational-root candidates (`ps × qs`) | [M] 189 ms | C-5 |
| R-A3-4 | P2 | Re-throw `maxOperations` limit errors instead of swallowing them; validate size before `canHandle` | [R] | C-5, C-15 |
| R-A3-5 | P2 | Compile biology alias patterns once, or use a token index, before the curated KB grows | [M] model 980 ms at 30k entries vs 0.015 ms indexed | C-4 |
| R-A3-6 | P3 | Correctness notes surfaced by the review (not performance): `log(exact)` hits the safety limit; one integral returns a decimal; a check hard-codes `passed: true` | [R]/[M] | — |

## Agent 4: learning-data and study-algorithm efficiency

| ID | P | Recommendation | Evidence | Criterion |
|---|---|---|---|---|
| R-A4-1 | P1 | Duplicate consolidation below O(n²): cached tokens, kind and token-prefix buckets (or MinHash), abort checks in the inner loop | [M] 7.1 s at 2,000 cards (exponent 2.05) | C-8 |
| R-A4-2 | P1 | Learning memory as segmented append (≈ 200 events per segment) with sorted insert and a per-process parsed cache; drop the double `store.keys()` per write | [M] 3.9 ms per record rewriting 316 KB; model 80–120× gain | C-9 |
| R-A4-3 | P2 | Decks through `withStoreLock` and `writeRecord` (revision, checksum, size cap), sharded; incremental review persistence | [R] lost-update risk; [M] 670 KB per 2,000-card deck | C-9 |
| R-A4-4 | P2 | Token-set index for near-duplicate checks in `deck.add` | [M] 0.40 s to build 2,000 cards (exponent 1.7) | C-8 |
| R-A4-5 | P2 | Purge expired sessions on `start()`/`list()`; global key quota per namespace | [R] | C-13 |
| R-A4-6 | P3 | Inverted keyword index for curriculum matching; `push` instead of spread-append in loops; group events by topic once | [R] | C-11 |
| R-A4-7 | — | Keep the memory-disabled behaviour (0 writes, confirmed [M]); privacy exceptions (A5 S-10) are Agent 4's and Agent 6's decision | [M] | C-10 |

## Agent 5: shared performance contracts and integration budgets

| ID | P | Recommendation |
|---|---|---|
| R-A5-1 | P1 | Adopt the stage budget (LATENCY-BUDGET §1) and the resource budget (RESOURCE-BUDGETS §3) as **integration budgets** in the integration plan, labelled provisional until L-measurements exist |
| R-A5-2 | P2 | Coordinate additive contract proposals: (a) a page-at-a-time export iterator (or `exportPage`); (b) an optional page digest in `NotebookPage`/`ChangeEvent`; (c) `LlmOptions.format?` for constrained decoding; (d) an optional `deadlineMs` on solver calls (or document that `AbortSignal` must be paired with a deadline for synchronous engines). Each one optional, so nothing breaks |
| R-A5-3 | P2 | Add the cloud criteria C-1 to C-15 to the test strategy as non-blocking performance checks first; promote them to blocking once stable |
| R-A5-4 | P3 | Size limits in contract validators (the existing proposal: ≤ 64 question blocks, ≤ 200 context blocks, document total size) also serve as performance limits. Support them |

## Agent 6: resource-exhaustion risks and security implications

| ID | Risk | Evidence | Note for Agent 6 |
|---|---|---|---|
| R-A6-1 | Hostile handwriting (T2) can pin the CPU for seconds in A3 (`sqrt` graph, composite factoring), and cancellation does not interrupt it | [M] 2.15 s; abort ineffective | Availability issue (local DoS on one request). Mitigated by R-A3-1 and R-A3-2 |
| R-A6-2 | A large or dense notebook can exhaust the Node heap in change detection | [M] OOM at 60 dense pages under 512 MB | Availability; possible crash mid-request. The journal must recover cleanly (W-18) |
| R-A6-3 | Unbounded growth of the A2 ledger, claims and baselines, and of A4 sessions, profiles and decks | [R] (A5 S-13 plus this review) | Retention and quotas also limit privacy exposure |
| R-A6-4 | A recognition cache stores private recognized text | Proposal R-A2-2 | Needs threat-model review: lock semantics, deletion, retention, data root only |
| R-A6-5 | Low-memory degradation (level 3, engine-only answer) changes what the user receives under pressure | LOW-MEMORY-STRATEGY §3 | It must never become a path around activation, lock or ledger checks. Agent 6 should verify that |
| R-A6-6 | Repeated `ANSWER` floods | [M] ledger `putIfAbsent` ≈ 2 µs per event (memory mock) | Rate limiting is unnecessary for cost reasons; keep exactly-one semantics |

## Conflicts and unresolved dependencies

| ID | Conflict / dependency | Parties | Proposed resolution path |
|---|---|---|---|
| **C1** | **Staged recognition vs full-batch completeness.** A2 requires every page of the export in each batch, so that a partial batch cannot mark a baseline complete (A5 S-01). Agent 7 recommends recognizing only changed pages and context | A2, A6, A5, A7 | Cached, digest-validated results for unchanged pages count as "present"; any miss or failure means fail closed. A2 designs it, A6 reviews it, A5 records it. **Not adopted until approved** |
| C2 | Warm model residency (latency) vs development coexistence (memory) | A1, owner | Residency only during active sessions; unload on admission failure; acceptance runs without development tools |
| C3 | Engine deadline (A3) vs determinism: a wall-clock deadline makes results machine-dependent near the limit | A3, A5 | Keep the operation budget as the primary deterministic limit; use the deadline only as a safety stop that yields "safety limit" (deterministic message), never a partial answer |
| C4 | Contract additions (export iterator, digest, `format`, deadline) touch A1-owned contracts and every consumer | A1, A2, A3, A4, A5 | Additive and optional only; one contract cycle; A1 reviews, owner approves |
| C5 | Recognition cache (performance) vs minimal data collection (privacy) | A2, A6, owner | Bounded retention, delete-all coverage, no use while locked; owner decides whether the cache is enabled by default |
| C6 | Ollama configuration (`NUM_PARALLEL`, `MAX_LOADED_MODELS`, KV type) is outside the repository and is owner configuration | A1, owner | Document in Agent 1's runbook; no automatic change by the tool |
| D1 | All latency targets depend on unmeasured physical stages: export, recognition, LLM, upload | A1 | L-sequence |
| D2 | Recognition choice is pending owner approval of the Python helper | A2, owner | RECOGNITION-FEASIBILITY §5 protocol |
| D3 | Node 26 vs the cloud's Node 22: the main suite shows 100 failures in the cloud container on clean `main` | A1, A5 | Out of Agent 7's scope; flagged for awareness |

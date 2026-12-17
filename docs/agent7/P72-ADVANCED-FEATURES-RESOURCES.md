# P7.2 Part J: resource feasibility of Agent 11's advanced features

Agent 7, P7.2 checkpoint 5. Evidence labels: **[M]** measured here (cloud Linux, Node v22.23.5; not laptop evidence), **[A11-M]** Agent 11's cloud measurement, **[R]** code read, **[E]** estimate, **[T]** target, **[U]** unknown.

Agent 11 owns the features and prototypes. This review measures the prototypes **at their own declared limits** and answers Agent 11's three requests to Agent 7 (`docs/agent11/RESOURCE-FEASIBILITY.md` §5). It is not meant to delay the prototype work: nothing here blocks Agent 11's next checkpoint.

Reviewed: `claude/upbeat-ritchie-i1tds2` at **`b8e97e1`** (F11.2 checkpoint B). Tool: `benchmarks/agent7/advanced/a11.ts`. Results: `benchmarks/agent7/results/a11-prototypes.json`. It runs one child process per experiment, sequentially, with Agent 1's free-memory preflight, on Agent 11's own seeded synthetic corpus (seed 11).

## 1. Summary

| Feature | What was measured [M] | Verdict |
|---|---|---|
| Notebook search: memory at the posting cap | `maxPostings` 6,000,000 reached at 12,061 dense records. **464 MB settled heap**, 675 MB RSS peak; `INDEX_FULL` refused cleanly | **Bounded, but the bound is too large** for the bridge process (§2) |
| Search memory model | measured ≈ 78–81 B per posting vs `estimateBytes()` ≈ 40 B | **The estimate is about 2× low.** Recalibrate before using it as a budget |
| Search query at the cap | keyword 66 ms (cloud) | acceptable (≤ 100 ms interactive [T]) |
| Incremental indexing churn | 1,000 pages; 10 rounds of edit-all, remove/re-add 10 %, opt-out/opt-in a notebook. Heap 20.02 → 20.28 MB (+0.26 MB over 9 rounds); postings constant; terms +1 | **Pass.** No accumulation (C-13 style) |
| Dependency graph and recalculation | 200 symbols: table 6.5 ms, evaluate 3.8 ms, proposal 6.0 ms; more than 64 affected nodes → `budgetExhausted`; over 200 symbols → `LIMIT_EXCEEDED`; 500 repeated proposals retained 0.24 MB | **Pass.** Bounded and cheap |
| Templates (12 kinds, densest and sparsest valid parameters) | worst 28 KB content (20-page flashcards), ≤ 2.3 ms; dot grids below 5 mm refused by design (`INVALID_PARAM`, primitive budget) | **Pass.** Far below the 4 MB PDF cap |
| Context selection | 500 candidates × 1,500 characters: 6.0 ms median, 6.7 ms p95; 501 → `LIMIT_EXCEEDED`; output capped at 6,000 characters | **Pass** |
| Handwritten variables | covered by the graph run (`SymbolTable.build`, 200 lines ≤ 6.5 ms) | **Pass** |
| Cross-notebook context | resource cost is the same as context selection. The risk is privacy, not resources (Agents 6 and 11) | resources: pass |
| External integrations | no prototype with resource behaviour (an envelope only) | not measured [U] |

## 2. Search memory: the cap does not fit the bridge's memory budget

**Measured** (dense records, 480 words; settled heap after forced GC):

| Records | Postings | Settled MB | `estimateBytes` MB | Bytes per posting |
|---:|---:|---:|---:|---:|
| 2,000 | 994,243 | 74.3 | 39.6 | 78.4 |
| 6,000 | 2,985,063 | 225.4 | 118.6 | 79.2 |
| 10,000 | 4,973,571 | 379.2 | 197.6 | 80.0 |
| 12,061 (cap) | 5,999,943 | **463.6** | 238.4 | 81.0 |

Agent 11's own benchmark gives the same ratio: 164.8 MB measured vs 88.1 MB estimated at 10,000 normal pages [A11-M].

**Why this matters:**
- **W-2** limits the idle bridge process to **≤ 120 MB working set**, and **W-3** requires ≥ 3.0 GB available with the model resident. At the cap, the index alone is about 4× W-2 and takes about 0.5 GB from the 8 GB laptop that also hosts the LLM.
- At Agent 11's normal page density (≈ 168 postings per page [A11-M]), a **50 MB** index holds about 620,000 postings, or about **3,700 pages** [E from M].

**Recommendations (Agent 11 decides; contract items via Agent 5):**

| # | Recommendation | Detail |
|---|---|---|
| J-1 | Derive `maxPostings` from a memory budget, not a fixed count | Proposal: ≤ 50 MB for the in-memory index [T] (≈ 620 k postings at the measured ≈ 80 B per posting). Recalibrate `estimateBytes` with the measured factor (≈ 2×) and enforce on the estimate |
| J-2 | Beyond the budget, the index must live on disk | Agent 11's SQLite FTS5 proposal, or persisted per-notebook shards loaded per query. A new dependency (SQLite) needs separate approval; the shard option needs none |
| J-3 | Keep the index out of the request path | Index updates are background work that yields to answering (Part M), runs only after the page has been recognized by the normal pipeline, and never triggers extra exports. Agent 11's §3 already says this |
| J-4 | Measure on the laptop | Agent 11's request 1. Pages per second and working set at 1,000 / 3,700 / 10,000 pages, with W-2 sampling. **Proposed, not executed**; submit through ChatGPT for Agent 1 |

## 3. Background work budgets (Agent 11's request 2)

These become part of the runtime architecture (Part M). All of them are targets [T]:

| Background job | Runs when | Bound | Yields |
|---|---|---|---|
| Index update for one page | after a page has been recognized and answered; idle only | ≤ 20 ms CPU per page (cloud ≈ 0.6–1 ms [A11-M]); ≤ 50 MB index (J-1) | immediately when a request arrives; never during lock or exam mode (no new indexing of exam work) |
| Full rebuild | owner action, or after an index format change | 1,000 pages per batch; check memory between batches (Agent 1 rules: stop below 500 MB) | between batches |
| Recalculation proposal | only when the owner has enabled the feature (`CURRENT_POLICY_DEFAULTS.autoRecalculateEnabled: false`) | ≤ 64 nodes, ≤ 20,000 operations (Agent 11 limits [R]); measured 6 ms at 200 symbols | runs as part of a request, never as a background answer |
| Re-recognition for recalculation | never in the background; only as part of a normal `ANSWER` request | the normal request budget | — |

**Rule:** no background job may create a response, unlock, change exam state, or send content off the machine. Background jobs consume only content the normal, authorized pipeline has already processed.

## 4. Bulk recognition throughput for indexing (Agent 11's request 3)

No recognizer is chosen yet (Agent 8's trial is pending), so these are estimates only [E], derived from `RECOGNITION-FEASIBILITY.md`:

| Recognizer class | Per page [E] | Pages per hour [E] | Co-residence |
|---|---|---|---|
| Line OCR, small, CPU | 20–30 lines × 0.1–0.4 s ≈ 2–12 s | ≈ 300–1,800 | can stay loaded next to the LLM if memory allows (W-3) |
| Line OCR, base, CPU | 20–30 lines × 0.4–1.5 s ≈ 8–45 s | ≈ 80–450 | as above |
| VLM 3B class, GPU | 3–5 regions × 2–6 s ≈ 6–30 s | ≈ 120–600 | **never co-resident** with the LLM (VRAM) |

**Implication:** bulk indexing of an existing 1,000-page library takes about 1–12 hours of background time [E]. It must be an explicit, opt-in, interruptible batch, one page at a time, with Agent 1's memory rules and the request mutex. Agent 8's protocol (`P72-RECOGNITION-RESOURCE-PROTOCOL.md`) gives the measurement that will replace these estimates.

## 5. Features that do not fit today, or need evidence first

| Feature | Constraint | Status |
|---|---|---|
| Semantic search with local embeddings | needs a model download (not authorized) and is not co-resident with recognition | **Out of scope** until authorized and measured |
| Search over more than ≈ 3,700 pages in memory | exceeds W-2 (§2) | needs J-2 |
| A 3B LLM for conceptual-error detection | VRAM-bound, not authorized | needs the I-plan results first (Part I) |

## 6. Regression requirements to hand to Agent 11

1. The index stays within its configured memory budget: settled heap ≤ budget + 10 % at `maxPostings` (the `search-cap` experiment shape).
2. Churn: 10 rounds of edit, remove and opt-out/in on 1,000 pages keep settled heap growth ≤ 1 MB and postings constant (measured: 0.26 MB, constant).
3. Rebuild semantics: `rebuild(source)` replaces the **whole** index. It is not a per-notebook operation. Agent 7's first churn draft misused it, and a test or a clearer name would prevent the same mistake in integration code [R].
4. Recalculation: a proposal at 200 symbols is ≤ 20 ms on cloud; `budgetExhausted` when more than 64 nodes are affected.
5. Templates: every kind at its densest valid parameters is ≤ 100 KB of content and ≤ 10 ms.

## 7. Handoffs

- **Agent 11:** J-1 budget-derived `maxPostings` and recalibrated `estimateBytes`; J-2 on-disk path beyond about 3,700 pages; §6 regression requirements. Nothing here blocks the prototype.
- **Agent 1:** J-4 laptop search measurement (proposed, through ChatGPT); background-job yielding in the runtime (Part M).
- **Agent 5:** if the index persists, its records follow the §4 storage-limit decision in `P72-LEARNING-VERIFICATION.md` (shards ≤ the value limit).
- **Agent 6:** cross-notebook context and search remain opt-in per notebook (Agent 11 already requires this). No resource reason to relax it.
- **Agent 8:** the throughput numbers in §4 are placeholders until the recognizer trial reports pages per hour.

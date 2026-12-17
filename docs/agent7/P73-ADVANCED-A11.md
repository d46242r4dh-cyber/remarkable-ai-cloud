# P7.3 Part H: Agent 11 advanced features with dense content

Agent 7, P7.3 checkpoint 5. **Agent 11 head:** `45a0e187214d9155bd9e24aecb2e897bc927fa44` (F11.3 checkpoint H).

These are research prototypes, imported read-only. The content is synthetic dense class notes. Results are cloud [M], not laptop evidence. **Opt-in indexing, permissions, deletion and privacy are not weakened by anything proposed here.**

**Results:**
- `results/a11-dense-p73.json`: v3 search with dense pages (new).
- `results/a11-prototypes-p73.json`: the P7.2 experiments rerun at `45a0e18` (P7.2: `a11-prototypes.json`).

**Commands:**
```
node --expose-gc benchmarks/agent7/advanced/a11dense.ts --a11=<A11 checkout> --write --tag=p73
node benchmarks/agent7/advanced/a11.ts --a11=<A11 checkout> --write --tag=p73
```

Both run under the owner resource policy: preflight with a declared peak, checks between steps, no retries.

## 1. P7.2 experiments at the new head (regression check)

`searchV2.ts` changed (`extraMathTerms` option). Everything else measured in P7.2 is unchanged. Results equal P7.2 within noise:

| Experiment | P7.2 | P7.3 |
|---|---|---|
| Postings cap (A11 corpus) | 78.4 B per posting, 74.3 MB at 2,000 records | 78.4 B, 74.3 MB |
| Index churn, after round 1 | settles at 20.0 MB (no accumulation) | 20.0–20.1 MB |
| Variable graph at limits | 4.1 ms table build at 50 symbols; budget stops at 100 | 4.4 ms; same stop |
| Templates (dense, sparse) | 2.2 / 2.8 ms | 2.2 / 2.8 ms |
| Context selection, 500 candidates | 5.8 ms median | 5.8 ms; over-limit refused |

**Not re-measured by Agent 7:** `recalcV3.ts`, `templatesV3.ts`, `variableIntelligence.ts`, `annotatedCopyV3.ts` and `mathIntelligenceV3.ts`. They are new F11.3 prototypes with their own bounded tests. **Labelled "Not measured (Agent 7)".**

## 2. Search v3 with dense class notes

A dense page has 32 text blocks of 22–30 words (about 800 words) and 12 maths blocks. Words follow a Zipf-like distribution over a 6,000-word synthetic vocabulary. That is about **1,058 postings per page**, against about 173 in Agent 11's corpus.

### 2.1 Capacity under the default 50 MiB budget

| Metric | Value |
|---|---|
| Pages accepted before `INDEX_FULL` | **412** (A11 corpus: 2,524) |
| Refusal | atomic, 1.3 ms; the refused page is not searchable (0 hits) |
| Heap after GC | **60.4 MB** (budget 50 MiB) |
| Of which the journal | 4.3 MB of strings |
| Index alone | 56.3 MB, **135 B per posting** (A11 calibrated 120 B) |
| Build | 819 ms |
| Queries, dense index | common word 1.2 ms (50 results, capped at `maxResults`); rare 0.09 ms; phrase 0.6 ms; formula 0.4 ms |

**Finding A11-1: the budget is not an upper bound for dense notes.**
- It overshoots by 21 %, or 13 % for the index alone.
- The cause: 120 B per posting was calibrated on lighter pages, and the journal is not counted.

Remedy:
- account the journal bytes inside the budget;
- calibrate on dense pages, or check `heapUsed` once per batch.

### 2.2 Churn: 300 dense pages, each edited 30 times (9,000 edits, one block changed per edit)

| After | Journal entries | Journal | Heap |
|---|---|---|---|
| 10 rounds | 3,320 | 33 MB | 83 MB |
| 20 rounds | 6,320 | 63 MB | 114 MB |
| 30 rounds | 9,320 | 93 MB | 144 MB |
| `snapshot()` (compaction) | 0 | snapshot 3.0 MB | **53 MB** |

**Finding A11-2: the journal is bounded by entries (50,000), not bytes.**
- Each upsert journals the whole page, about 10 KB for a dense page.
- At the entry limit, the journal would hold about **499 MB**, roughly 10× the index budget, before `JOURNAL_FULL` forces compaction.

Remedy:
- a byte cap, for example 8 MiB, that triggers automatic `snapshot()`;
- or journal only the changed blocks.

### 2.3 Deletion and privacy

| Check | Result |
|---|---|
| Hits after `deleteNotebook` | 0 (correct) |
| Recovery replay of the journal | 0 hits (correct: the opt-out entry is replayed after the upserts) |
| Snapshot after deletion | contains no deleted text (correct) |
| **Journal after deletion, before `snapshot()`** | **still holds the deleted page's full text** (1 of 1 marker pages) |

**Finding A11-3 (privacy; Agent 6 to classify).** Deleted notebook text stays in the in-memory journal, and in any persisted journal, until the next `snapshot()`.

Remedy: `deleteNotebook` compacts immediately; that is, it snapshots and then truncates the journal. The persisted journal is replaced, not appended. Opt-in, permissions and the result itself are already correct.

### 2.4 Limits at 10× (early refusal)

| Input | Result | Time |
|---|---|---|
| Query of 2,560 characters | refused `INVALID_QUERY` | 0.08 ms |
| Record of 2,000,000 characters | refused `LIMIT_EXCEEDED` | 0.47 ms |
| Record of 5,000 blocks | refused `LIMIT_EXCEEDED` | 0.66 ms |
| Budget of 6,000 MiB | refused `INVALID_INPUT` | 0.05 ms |
| Query of 52 terms | accepted, **truncated to 16 terms by design** (bounded, not refused) | 0.08 ms |

## 3. The 50 MB target with realistic dense content

**At about 1,058 postings per page, 50 MiB holds about 400 dense pages,** roughly two 200-page notebooks.

A year of dense class notes over several courses (1,000–3,000 pages, [E]) does not fit in memory within W-2's idle ceiling. Unbudgeted v3 grows about 19 MiB per 1,000 light pages (A11 [M]). With dense pages it is about 6× the postings per page.

**Agent 7's recommendation (decision: Agent 11 with Agents 1, 6 and the owner):**
1. **Keep the 50 MiB in-memory budget as the ceiling.** Count the journal in it (A11-1). Add a journal byte cap with automatic compaction (A11-2).
2. **Above about 400 dense pages,** use Agent 11's disk-backed design (`node:sqlite`, built into Node; no new dependency, but an architecture decision).
   - Agent 11 measured [R]: JS heap 0.4 MB and an RSS increase of 48–70 MB at 10,000–20,000 light pages, keyword 17–30 ms, identical result digests.
   - **Dense content on SQLite is not measured.** Agent 11 should rerun `sqliteComparison.ts` with dense pages before the decision.
3. **Compact on deletion** (A11-3). This is a privacy requirement, not only a performance one.
4. Notebook search remains **opt-in per notebook**, with results limited to permitted notebooks (verified: scope-violation defence, permission in the cache key).

## 4. Handoff to Agent 11 (prioritized)

| Priority | Item |
|---|---|
| High | A11-3: compact the journal on `deleteNotebook` and on opt-out |
| High | A11-2: journal byte cap with automatic snapshot; or journal changed blocks only |
| Medium | A11-1: budget includes the journal; per-batch `heapUsed` check, or recalibrate with dense pages (measured 135 B per posting) |
| Medium | Dense-content run of the SQLite comparison (keyword, update and delete costs; database size per 1,000 dense pages) |
| Low | Document that excess query terms are truncated to 16 (as now), so callers do not assume they are all searched |

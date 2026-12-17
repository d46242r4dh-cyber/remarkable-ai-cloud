# Search benchmark v3 and disk-backed comparison — 2026-12-15 (F11.3 Part B)

**Evidence label: [M-cloud] [S].** Linux cloud container, 4 vCPU, Node 24.22.3 (cross-checked on Node 22.23.5). Synthetic
corpus `syntheticCorpus({ seed: 11 })`. **Not Windows measurements, not owner-laptop measurements, not tablet measurements.**
The F11.2 record (`search-benchmark-2026-12-15.md`) is preserved unchanged; this file adds to it.

Commands (one size per process):

```
node --expose-gc research/agent11/bench/searchBenchmarkV3.ts <pages> <budgetMiB>
node --expose-gc research/agent11/bench/sqliteComparison.ts <pages> [<scratch>/x.db]
```

## 1. In-memory `SearchServiceV3` (budgeted, formula signatures, permissions, cache, journal)

Times in ms (median / p95 of 40 uncached runs), heap in MiB after forced GC.

| pages | budget MiB | accepted | refused (INDEX_FULL) | build | heap | postings | pressure | keyword | phrase | formula≡ | permitted-2 | cached query | snapshot (size) | recover | rebuild (records, steps) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 100 | 50 | 100 | 0 | 36 | 2.6 | 16,897 | 0.032 | 0.23 / 1.40 | 0.02 / 0.06 | 0.03 / 0.39 | 0.21 / 0.45 | 2.8 µs | 1.9 (0.2 MB) | 31 | 27 (100, 1) |
| 1,000 | 50 | 1,000 | 0 | 278 | 19.9 | 173,039 | 0.396 | 1.58 / 2.47 | 0.16 / 0.78 | 0.09 / 0.24 | 0.34 / 0.62 | 5.1 µs | 8.6 (1.8 MB) | 230 | 223 (1,000, 4) |
| 10,000 | 16 | 812 | 9,188 | 1,600 | 16.4 | 139,810 | 1 | 0.85 / 2.50 | 0.13 / 0.87 | 0.19 / 0.39 | 0.14 / 0.41 | 10.3 µs | 8.5 (1.5 MB) | 196 | 190 (812, 4) |
| 10,000 | 50 | 2,524 | 7,476 | 1,860 | 49.0 | 436,855 | 1 | 2.90 / 5.96 | 0.43 / 2.27 | 0.16 / 1.05 | 0.35 / 0.44 | 14.9 µs | 34 (4.7 MB) | 573 | 542 (2,524, 11) |
| 5,000 | 600 | 5,000 | 0 | 1,216 | 96.0 | 865,953 | 0.144 | 5.37 / 9.90 | 0.95 / 2.64 | 0.44 / 1.40 | 0.87 / 1.51 | 16.5 µs | 49 (9.2 MB) | 1,113 | 1,184 (5,000, 20) |
| 10,000 | 600 | 10,000 | 0 | 2,726 | 191.3 | 1,730,848 | 0.288 | 9.92 / 24 | 1.75 / 3.42 | 1.02 / 2.09 | 1.80 / 3.87 | 26.0 µs | 108 (18.5 MB) | 2,308 | 2,407 (10,000, 40) |
| 20,000 | 600 | 20,000 | 0 | 5,230 | 381.0 | 3,450,902 | 0.575 | 30 / 46 | 3.53 / 7.07 | 2.86 / 4.50 | 4.85 / 6.62 | 48.5 µs | 236 (36.9 MB) | 4,818 | 4,842 (20,000, 80) |

Rows at 5,000/50 and 10,000/50 measured **before** recalibration (100 B/posting) overshot the budget (59.1 MiB heap at
524,216 postings); they are kept here as the evidence for the change: `BYTES_PER_POSTING_MEASURED` is now **120 B**
(measured 113–118 B with formula-signature terms; Agent 7 measured ≈ 80 B without them; F11.2 ≈ 98 B). After the
change the budget holds as an upper bound (49.0 MiB at 50; 16.4 MiB at 16).

| pages | budget | accepted | build | heap (pre-recalibration) |
|---|---|---|---|---|
| 5,000 | 50 | 3,027 | 1,128 | 59.1 |
| 10,000 | 50 | 3,027 | 1,785 | 59.1 |

Determinism digests (identical on Node 22.23.5 and 24.22.3 where both were run): `1000@50 4d64fca0d65fe6b7`,
`10000@50 e6d83fc982fcd8d0`, `10000@16 efdca818839ed3f5`, `10000@600 1dd271479c445750`, `20000@600 1735d21f65612a6c`.

**Findings**
1. **Budget mode works and is honest.** With the default 50 MiB budget (Agent 7 J-1) the in-memory index holds ≈ 2,500 of
   these synthetic pages, not the ≈ 3,700 Agent 7 estimated (formula signatures cost postings). Beyond that, pages are
   refused atomically (`INDEX_FULL`), never half-indexed; `pressure` reaches 1.
2. **Formula-equivalence search is the cheapest query** (≤ 3 ms p95 at 20,000 pages) because it is a single opaque term.
3. **The cache is effective** (2.8–48.5 µs per hit) and cannot cross permission scopes (the scoped notebook list is part of
   the key; mutations bump the generation).
4. **Restart recovery is linear** in records: 2.3 s at 10,000 pages, 4.8 s at 20,000 (snapshot parse + re-index). The
   snapshot is 1.85 KB/page. For a 50 MiB-budget index: 0.6 s, 4.7 MB.
5. **Unbudgeted memory grows ≈ 19 MiB per 1,000 pages** (381 MiB at 20,000) — above Agent 7's W-2 idle ceiling (≤ 120 MB)
   at ≈ 6,000 pages. In-memory is only suitable under a budget.

## 2. Disk-backed proposal measured with `node:sqlite` (built into Node; nothing installed)

File databases were created only in the session scratch directory and deleted afterwards (`ls *.db` in scratch → 0).
The committed script has no filesystem import. Nothing is committed. `cache_size = 8 MiB`; transactions of 500 pages.

### 2.1 Schema v1 (the design in `docs/agent11/SQLITE-ARCHITECTURE-F11.3.md` §3) — current

Block text in a rowid table; FTS5 **external content** (`content='block'`, `content_rowid='block_id'`) kept in step by
triggers; FK cascade notebook → page → block (→ FTS delete trigger) and → `formula_term` (with a `page_id` child index).

| pages | mode | build ms | JS heap MiB | RSS Δ MiB | DB MiB | keyword | phrase | formula≡ | permitted-2 | filtered | page update | notebook delete | integrity |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1,000 | memory | 314 | 0.4 | 8.8 | 2.6 | 1.57 / 1.69 | 0.13 / 0.19 | 0.06 / 0.09 | 0.95 / 1.04 | 0.59 / 0.93 | 0.32 | 5.37 | 23 ok |
| 1,000 (Node 22) | memory | 319 | 0.4 | 8.2 | 2.6 | 1.66 / 1.86 | 0.13 / 0.17 | 0.06 / 0.08 | 0.96 / 1.00 | 0.61 / 0.93 | 0.22 | 5.39 | 20 ok |
| 5,000 | memory | 1,662 | 0.4 | 28.7 | 12.7 | 6.72 / 6.91 | 0.33 / 0.41 | 0.17 / 0.23 | 2.92 / 3.00 | 2.48 / 2.78 | 0.29 | 9.20 | 115 ok |
| 10,000 | memory | 3,873 | 0.4 | 69.5 | 25.5 | 17 / 22 | 0.66 / 0.98 | 0.33 / 0.43 | 5.85 / 6.97 | 4.75 / 5.79 | 0.26 | 18 | 225 ok |
| 10,000 | file (WAL) | 3,141 | 0.4 | 47.6 | 25.5 | 17 / 18 | 0.63 / 0.68 | 0.33 / 0.55 | 9.40 / 11 | 7.74 / 8.66 | 0.76 | 38 | 227 ok |
| 20,000 | memory | 6,539 | 0.4 | 70.0 | 50.6 | 30 / 34 | 1.25 / 1.37 | 0.79 / 1.00 | 21 / 22 | 13 / 15 | 0.34 | 40 | 511 ok |

Digests are **identical to schema v0** at every size (`1000 6be629487152b8db`, `5000 ac2de5b9393e28aa`,
`10000 1536a1bddbdef9e2`, `20000 293da963a0147dc6`), on Node 22 and 24, memory and file: the schema change altered cost,
not results.

### 2.2 Schema v0 (FTS5 with UNINDEXED page columns) — superseded, kept as evidence

| pages | mode | build ms | JS heap MiB | RSS Δ MiB | DB MiB | keyword | phrase | formula≡ | permitted-2 | filtered | page update | notebook delete | integrity |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 100 | memory | 41 | 0.3 | 4.1 | 0.3 | 0.29 / 0.37 | 0.03 / 0.04 | 0.02 / 0.04 | 0.35 / 0.44 | 0.25 / 0.29 | 0.55 | 2.24 | 4.6 ok |
| 1,000 | memory | 203 | 0.4 | 7.8 | 2.7 | 2.69 / 4.02 | 0.14 / 0.20 | 0.06 / 0.09 | 1.74 / 1.83 | 0.95 / 1.03 | 1.84 | 24 | 37 ok |
| 1,000 | file | 206 | 0.4 | 7.5 | 2.7 | 2.66 / 2.78 | 0.14 / 0.21 | 0.06 / 0.09 | 1.72 / 1.82 | 0.93 / 0.98 | 1.86 | 32 | 38 ok |
| 1,000 (Node 22) | memory | 197 | 0.4 | 8.6 | 2.7 | 2.95 / 3.19 | 0.14 / 0.19 | 0.06 / 0.08 | 1.86 / 2.00 | 1.01 / 1.07 | 1.75 | 26 | 35 ok |
| 5,000 | memory | 1,004 | 0.4 | 30.5 | 12.8 | 14 / 16 | 0.39 / 0.45 | 0.18 / 0.24 | 5.84 / 6.13 | 5.06 / 5.30 | 7.65 | 127 | 180 ok |
| 10,000 | memory | 1,944 | 0.4 | 67.3 | 25.7 | 25 / 26 | 0.71 / 0.80 | 0.33 / 0.37 | 13 / 14 | 10 / 11 | 14 | 493 | 347 ok |
| 10,000 | file (WAL) | 2,097 | 0.4 | 46.5 | 25.7 | 29 / 41 | 0.87 / 1.31 | 0.52 / 0.58 | 18 / 21 | 14 / 16 | 20 | 569 | 411 ok |
| 20,000 | memory | 4,311 | 0.4 | 67.9 | 51.0 | 52 / 69 | 1.41 / 1.96 | 0.77 / 1.14 | 26 / 30 | 23 / 27 | 29 | 2,092 | 720 ok |


Diagnosis of v0 → v1: notebook deletion was dominated by (a) locating FTS rows through an UNINDEXED column (scan) and
(b) the FK cascade into `formula_term`, whose primary key does not lead with `page_id` (scan per page). An intermediate
v1 run without the `formula_term(page_id)` index still took 501 ms (10,000, memory) and 568 ms (file); adding the index
gave 18 ms / 38 ms.

### 2.3 Comparison (10,000 synthetic pages, [M-cloud])

| | in-memory v3 (unbudgeted) | in-memory v3 (50 MiB) | SQLite v1 file (proposed) |
|---|---|---|---|
| pages served | 10,000 | ≈ 2,500 | 10,000 |
| resident memory | 191 MiB heap | 49 MiB heap | **47.6 MiB RSS Δ** (8 MiB page cache + process), 25.5 MiB on disk |
| cold start | 2.3 s re-index from snapshot | 0.6 s | **≈ 0** (open file) |
| build | 2.7 s | 1.9 s (refusing 7,476) | 3.1 s (triggers; background job) |
| keyword (common terms) | 9.9 / 24 ms | 2.9 / 6.0 ms | 17 / 18 ms |
| phrase | 1.75 / 3.4 ms | 0.43 / 2.3 ms | 0.63 / 0.68 ms |
| formula≡ | 1.0 / 2.1 ms | 0.16 / 1.1 ms | 0.33 / 0.55 ms |
| page update | sub-ms | sub-ms | 0.76 ms |
| notebook deletion | ms | ms | 38 ms |
| crash safety | snapshot + journal (prototype) | same | SQLite transactions + WAL; `integrity_check` 0.23 s |

**Findings**
1. Disk-backed storage removes the page ceiling at a **flat memory cost**: RSS Δ was ≈ 70 MiB for both the 10,000 and the
   20,000-page in-memory databases and 47.6 MiB for the 10,000-page file; cold-start re-indexing disappears.
2. Broad keyword queries are ≈ 1.7× slower than the unbudgeted in-memory index (every matching block row is ranked before
   the notebook filter); permission-scoped queries pay the same cost. Mitigation in design §6 (scope pushed into FTS).
3. Notebook deletion, page update and integrity checking are all acceptable once every FK child has an index leading
   with the parent key — this is now a **schema rule** (design §3, rule S-4).
4. Results differ slightly from the in-memory engine (FTS5 `unicode61` has no stemming and ranks blocks, not pages); both
   honour the same opt-in and permission scope. Ranking equivalence is not a goal; scope equivalence is.
5. `node:sqlite` printed an ExperimentalWarning on Node 22.23.5, none on 24.22.3. **Windows and Node 26 are unverified.**

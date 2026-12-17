# P7.3: post-cutoff developments (measured separately; not verdicts at the cutoff)

Agent 7, P7.3 checkpoint 7.
- The P7.3 review cutoff is **2026-12-15T05:40:54Z** ([P73-REFRESH-AND-POLICY.md](P73-REFRESH-AND-POLICY.md) §1). Every P7.3 verdict refers to the heads at that cutoff.
- Branches were fetched again at **2026-12-15T06:59:03Z**. The newer heads are listed below and measured with the same code, synthetic data and container as the cutoff runs.
- **Rule.** A post-cutoff result changes a status only to "Production verified (post-cutoff)" or "Improved, still failing (post-cutoff)". It never rewrites the cutoff result, which stays in the results files. A defect is closed only by the owner's production code, never by an Agent 7 reference implementation.
- Labels: see [README.md](README.md). All results are cloud [M]; none is laptop evidence.

## 1. Heads

| Agent | Cutoff head | Post-cutoff head | Commits | What changed (relevant to performance) |
|---|---|---|---:|---|
| 1 | `874e50e` | `34d64f4` | 2 | E3a CP4–5: structural segmentation of vector handwriting, end-to-end extraction. `strokes.ts` adds contacts; the `maxPairChecks` budget is unchanged |
| 2 | `a945a1b` | `ddfc903` | 7 | open-entry markers; CAS tokens moved to `activation` and bound to a sha256 of the entry; `Buffer`-class base64; record integrity; faster sha256 |
| 3 | `db1d9ab` | `1922ffb` | 9 | closures (hint ladder, biology, evidence). `Budget` and the engine abort path are unchanged |
| 4 | `47ec426` | `29175a8` | 12 | fused checksum; cached token sets for consolidation |
| 5 | `e56ebfd` | `bed19a9` | 8 | I8 integration sequence, journal binding fix (not measured by Agent 7) |
| 6 | `3057d02` | `0430430` | 5 | S6/S7 verification (no runtime code measured) |
| 8 | `c305a6a` | `726cbcc` | 13 | R8.5 recognition integration support, resource guard fixes (not measured: no recognizer run) |
| 9 | `98d3557` | `7cc0c49` | 4 | R9.4 tests and handoffs |
| 10 | `98b4452` | `ab0592f` | 7 | UX10.3 (not runtime) |
| 11 | `45a0e18` | `3c8ee28` | 4 | prototype `searchStore.ts` (search persistence), adapters, context grants v3 |

## 2. Agent 4 `29175a8`: production verified (post-cutoff)

| Item | Cutoff `47ec426` | **Post-cutoff `29175a8`** | Equality | Status |
|---|---|---|---|---|
| G-2 checksum, 300 KB scope | 11.1 ms | **0.89 ms** (fused 0.87) | 2,005/2,005 samples identical | **Production verified (post-cutoff)** |
| G-1 consolidate, 2,000 cards | 8,958 ms | **976 ms** | identical merges | **Production verified (post-cutoff)**; C-8 still fails (≤ 250 ms) |
| Probe `p-a4-dedupe` 2,000 | 7,236 ms | **459 ms** | output digest identical | improved, C-8 fails |
| Deck build / review-due 2,000 | 432 / 453 ms | 568 / 538 ms | identical | unchanged code path; difference within this container's noise band; **C-8 fails** |
| C-9 `record`, 2,000-event history | 10.4 ms; 299 KB written | **8.7 ms; 299 KB written** | identical | **Improved, still failing**: cost remains proportional to history (whole-scope rewrite). Needs segmentation (Part G, G-D2) |
| Stale writer after `deleteScope` | restores 11 deleted events | **restores 11 deleted events** | — | **Open** (single-process assumption documented by Agent 4) |
| Memory off (`p-a4-memory-disabled`) | 0 writes | **0 writes** | — | Holds |

Results: `results/a4-{dedupe,fingerprint,segmented}-post-cutoff-29175a8.*`, `results/cloud-probe-post-cutoff-a4-29175a8.*`.

## 3. Agent 2 `ddfc903`

**Integrity first** (Part D test set, run unchanged against the new head; `results/a2-ledger-post-cutoff-ddfc903.json`):
- race: safe; fuzz: 0 violations in 3 seeds; crash points: **0 of 30 missed**.
- The Agent 7 compaction variant no longer applies (its anchors changed); the runner records this as `variantUnavailable` instead of failing.

| Item | Cutoff `a945a1b` | **Post-cutoff `ddfc903`** | Equality | Status |
|---|---|---|---|---|
| S-1 `list()` at 1k / 5k / 10k answers | 40–52 ms at 10k; reads = entries + 5 | **0.70 / 4.2 / 7.7 ms; 5 entry reads** | integrity suite passes | **Production verified (post-cutoff)** for the read count. The time still grows with key count (key enumeration) |
| S-5 growth per answer | 5.0 keys, 966 B | **5.0 keys, 1,187 B** | — | **Open, larger in bytes.** Tokens now live in `activation`; nothing is ever removed. 10,000 answers ≈ 11.9 MB, 50,025 keys |
| H-1 base64, 2048² bitmap | 318 ms (probe 641 ms) | **20.7 ms (probe 48 ms)** | identical bytes | **Production verified (post-cutoff)**. `Buffer` would still be 0.95 ms |
| S-3 response record garbled (r10) | 23 of 50 cycles garbled | **0 of 50; all 50 refused as corrupt** | — | **Production verified (post-cutoff)** |
| C-3 activation batch 5 / 20 / 60 pages | 40 / 157 / 480 ms | **21 / 103 / 274 ms** | digest differs: expected, the stored token layout changed | **Improved, still failing** (C-3 target ≤ 10 ms for 20 pages) |
| sha256 probe 64 KiB / 1 MiB / 4 MiB | 2.4 / 40 / 175 ms | **0.45 / 14 / 31 ms** | identical digest | improved |
| S-4 abandoned generation | corrected (`29bd121`) | unchanged | — | holds |
| U-1 unchanged pages re-recognized | 5 of 5 | **5 of 5** | — | **Open** |
| PDF render 400 items | 33 ms (median of runs 37.5–48.5) | 42–52 ms over three interleaved runs | identical output | **within noise, watch**. Interleaved reruns overlap; not a confirmed regression. C-7 passes either way |
| Rasterize 0.5 / 1 MP | 17.6–22.4 ms | 17.6–26.2 ms | identical | no change |

Results:
- `results/a2-{ledger,remediation}-post-cutoff-ddfc903.json`;
- `results/cloud-probe-post-cutoff-a2-ddfc903.*`;
- `results/resilience-recovery-{r10-cutoff-a945a1b,post-cutoff-r10-ddfc903}.*`.

## 4. Agent 3 `1922ffb`

`a3/cancellation.ts` against the new head (`results/a3-cancellation-post-cutoff-1922ffb.*`):

| Case | Timer 100 ms (abort signal) | Worker terminate |
|---|---|---|
| sqrt graph, 19 terms | **2,006 ms**, returns the result | 9.6 ms |
| factor composite constant | 240 ms; max uninterrupted gap **242 ms** | 7.3 ms |
| rational roots, degree 8 composite | 241 ms; gap **192 ms** | 4.1 ms |

**F-1 and F-2 remain open.** No engine change touched `Budget`, the factor routine or the rational-roots loop. F-3 (worker termination) holds.

## 5. Agent 1 `34d64f4`

The Part C suite was rerun unchanged (`results/e3a-extraction-post-cutoff-34d64f4.json`):

| Item | Cutoff `874e50e` | **Post-cutoff `34d64f4`** | Status |
|---|---|---|---|
| Ink analysis, dense text page | 3,045 ms | 2,892 ms | unchanged (within noise) |
| Ink analysis, dense maths / light text | 1,278 / 320 ms | 1,291 / 331 ms | unchanged |
| Extra-dense text, diagram, mixed | refused (`ink-pair-checks`) | **still refused** | E-2 open |
| 60 pages, sequential | 5.65 s, +113 MB heap | 6.17 s, +113 MB heap | unchanged |
| 200 pages | refused by `maxFileBytes` | refused | unchanged |
| Agent 7 exact variant vs Agent 1 | 48/48 identical | **48/48 identical** (the variant patches still apply) | Reference-model only |
| 60,000 tiny shapes (E-6) | refused after 251.6 s, +311 MB heap | refused after 256.0 s, +300 MB heap | **open** |
| Cancellation signal in the API | none | **none** | open |
| Adversarial PDFs (truncated, no header, random) | refused in < 1 ms | refused in < 1 ms | holds |

The new segmentation stage (E3a CP4) is not exercised by this suite; it runs after ink analysis and cannot reduce the cost measured here. Measuring it is a follow-up once Agent 1 declares its limits.

## 6. Agent 11 `3c8ee28` (prototype; reviewed, not production)

`prototypes/agent11/searchStore.ts` persists the search index:
- `snapshot()` (which compacts the journal) → parts of 60,000 bytes under a new generation → manifest put → old parts removed.
- Load fails closed to "rebuild required" on any missing, extra or altered part.

**Findings [R]:**
- **A11-3 is addressed at save time** (deleted text leaves the journal when a snapshot is taken). Between saves it still holds deleted text in memory.
- **Every save rewrites the whole index.** At the 50 MiB cap that is about 875 parts and 50 MiB written per save. The storage package ([P73-STORAGE-DECISION.md](P73-STORAGE-DECISION.md)) recommends chunked, incremental segments and a journal byte cap; the prototype is chunked but not incremental.
- The generation tag is a 32-bit FNV-1a. It is enough to detect accidental damage of a derived index; it is not a defence against deliberate tampering. Because the index is derivable, the fail-closed rebuild keeps this safe.
- The `search` namespace is proposed (OD-12) and not in the shared contract. Nothing here changes the contract.
- **A11-2 (journal bounded by entries, not bytes) is unchanged**: not measured again, code path unchanged.

## 7. Summary of post-cutoff status changes

| Production verified (post-cutoff) | Improved, still failing | Unchanged / open |
|---|---|---|
| A4 G-2 (checksum), A4 G-1 (consolidation algorithm), A2 S-1 (reads), A2 H-1, **A2 S-3** | C-3 (A2), C-8 (A4), C-9 (A4) | A2 S-5 (larger), A2 U-1, A3 F-1/F-2, A1 C-1/C-2 device-export path, A1 E-1/E-2/E-6 and no cancellation signal, A4 stale-writer deletion, A11-2 |

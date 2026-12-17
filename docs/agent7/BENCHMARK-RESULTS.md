# Benchmark results (I): cloud container, synthetic data

**All numbers in this document are [M] cloud measurements:** Linux container, Node 22.23.5, Intel Xeon 2.1 GHz, 4 vCPU, 16 GB RAM, one child process per scenario with a 512 MB heap cap. **They are not Windows laptop measurements.** The i5-11400H has a higher single-thread clock (turbo up to about 4.5 GHz), so CPU-bound medians on the laptop may well be lower [E]. Windows memory accounting differs (working set vs RSS).

Raw data:
- `benchmarks/agent7/results/cloud-model.{json,md}`: 51 runs, 0 failures.
- `benchmarks/agent7/results/cloud-probe.{json,md}`: 54 runs. One run deliberately reported the heap limit; see F1.

Probed commits: a1 `84c5fc5`, a2 `0a9aa26`, a3 `fd1e42a`, a4 `5f3840c`.

## 1. Headline findings (ranked by user impact)

| # | Finding | Evidence | Owner |
|---|---|---|---|
| **F1** | **Change detection by concatenated point strings.** It does not scale to large notebooks. `diffPages` over 20 dense pages takes **1.09 s** (2.0 s CPU) and peaks at **430 MB RSS**. At **60 dense pages it exceeded a 512 MB V8 heap (OOM)**. The model of the same approach: 2.07 s for 60 pages, 54.7 MB of fingerprint strings. A streaming SHA-256 digest of the same points takes **0.147 s** (14× faster) and allocates almost nothing beyond the input | p-a1-diff-pages, m05 vs m05b | A1 |
| **F2** | **In-memory stroke representation dominates memory.** The synthetic 60-dense-page notebook (3.8 M points as `{x,y,pressure}` objects) holds **≈400 MB of V8 heap, about 106 B per point**. A packed `Float32Array` (x, y, pressure) needs 12 B per point, roughly 9× less [E, arithmetic]. The current contract `exportPages(): Promise<NotebookPage[]>` returns a whole notebook at once | m05/m05b `afterSetup` | A1 (contract), A5 |
| **F3** | **A3 cancellation is ineffective for synchronous engine work.** A hostile 19-term `sqrt` graph runs **2.15 s**, and with `AbortSignal.timeout(100)` it still runs **2.10 s** and returns normally. Composite-constant factoring: **189 ms**. All other hostile inputs (huge powers, 400-deep nesting, 3,000-term sums, `100000!`, `(x+1)^400`) are refused in **≤ 1.5 ms** | p-a3-hostile-*, p-a3-cancel-100ms | A3 |
| **F4** | **A4 duplicate consolidation is quadratic.** 100 cards: 15 ms; 500: 363 ms; **2,000 (the deck limit): 7.1 s** (exponent 2.05), blocking the event loop. Building a deck of 2,000 cards card by card: 0.40 s (exponent 1.7) | p-a4-dedupe, p-a4-deck-build | A4 |
| **F5** | **Whole-blob read-modify-write of learning history.** Model: 50 updates on a 10k-record blob take 300 ms (about 6 ms per update), on 50k records 1.77 s. Segmented append: 3.6 ms and 14.5 ms (80–120× less). A4 real code: 50 `record` calls on a full 2,000-event scope take **193 ms (about 3.9 ms per record)** and rewrite a **316 KB** record each time | m11 vs m11b, p-a4-memory-record | A4 |
| **F6** | **Linear regex scanning of a knowledge base** grows superlinearly once the KB is large. 3k entries: 2.6 ms median (p95 93 ms, from regex compilation); 30k entries: **980 ms**. An index lookup stays at **0.015 ms**. The A3 biology solver today takes 0.8 ms (median) because its KB is small (about 100 KB source); the curated KB will grow | m04 vs m04b, p-a3-biology | A3 |
| **F7** | **The pure-JS SHA-256 in agent areas runs at about 24–28 MB/s** (4 MB in 164 ms). That is fine for keys and short strings, but too slow for hashing page images or PDFs inside agent areas (forbidden from `node:crypto`). Large-buffer hashing belongs to A1, using `node:crypto` | p-a2-sha256 | A2 / A1 |
| F8 | **Exact rational growth is superlinear.** The harmonic sum H(1600) takes 147 ms (exponent 2.2). A3's `maxDigits = 120` already caps this; the model confirms why that cap matters | m02 | A3 (already bounded) |
| F9 | **PDF generation is cheap.** Reference writer: 20 pages in 0.53 ms (217 KB). A2 renderer: 400 paragraphs → 864 KB in 32 ms. PDF composition is not a latency concern | m08, p-a2-render-pdf | — |
| F10 | **Rasterization is cheap but allocates.** A dense full page at scale 1 takes 7.5 ms and needs a 2.6 MB buffer; at scale 2, 11.9 ms and 10.5 MB; A2's `rasterize`, 19.9 ms. A **cropped question region** with a reused buffer: **0.30 ms** | m05c, m05d, p-a2-rasterize | A2 |
| F11 | **Synthetic end-to-end CPU path** (detect → fingerprint → crop raster → activation → context → math → prompt → PDF), inference excluded: **9.3 ms** for a 10-page notebook, **27 ms** for 40 pages. The CPU path around the models is negligible next to inference and USB/export times [E], so optimization effort belongs to model residency, staged recognition and avoiding re-recognition | m13 | all |
| F12 | **Memory-disabled path does no work.** 50 A4 `record` calls with memory off: 0.12 ms total, **0 keys written** (asserted) | p-a4-memory-disabled | A4 (confirms privacy behaviour) |

## 2. Per-scenario summary (medians)

### Model scenarios [M]

| Scenario | Sizes → median ms | Exponent | Peak RSS (MB) at largest | Output at largest |
|---|---|---:|---:|---:|
| m01 small question | 1 event: 0.055 · 100 events: 1.03 | 0.64 | 76 | — |
| m02 math (harmonic exact) | 100: 0.31 · 400: 6.2 · 1600: 147 | 2.23 | 78 | 692 digits |
| m03 physics units | 10: 0.061 · 1000: 0.72 | 0.54 | 78 | — |
| m04 biology linear scan | 300: 0.33 · 3k: 2.6 · 30k: 980 | 1.74 | 210 | — |
| m04b biology index | 300: 0.012 · 3k: 0.014 · 30k: 0.015 | 0.05 | 115 | — |
| m05 fingerprint strings | 5p: 88 · 20p: 355 · 60p: 2068 | 1.27 | 556 | 54.7 MB string |
| m05b fingerprint digest | 5p: 12 · 20p: 54 · 60p: 147 | 1.01 | 508 (fixture ≈ 500) | 32 B per page |
| m05c raster dense page | ×0.25: 4.0 · ×0.5: 6.3 · ×1: 7.5 · ×2: 11.9 | 0.53 | 108 | 10.5 MB at ×2 |
| m05d crop and reuse | ×1: 0.30 | — | 79 | 1.1 MB |
| m06 graph spec | 200: 0.14 · 2k: 1.08 · 20k: 3.98 | 0.73 | 92 | 160 KB |
| m07 diagram spec | 4: 0.017 · 32: 0.034 | 0.33 | 76 | 2.3 KB |
| m08 PDF | 1p: 0.067 · 5p: 0.16 · 20p: 0.53 | 0.69 | 76 | 217 KB |
| m09 SM-2 + sort | 500: 0.10 · 5k: 0.60 · 50k: 4.3 | 0.83 | 85 | — |
| m09b SM-2 heap | 500: 0.13 · 5k: 0.20 · 50k: 0.76 | 0.39 | 87 | — |
| m10 revision plan (60 days) | 20 topics: 0.14 · 200: 0.96 | 0.83 | 77 | — |
| m11 history whole blob (50 updates) | 1k: 26 · 10k: 300 · 50k: 1768 | 1.07 | 178 | 3.9 MB |
| m11b history segmented | 1k: 1.1 · 10k: 3.6 · 50k: 14.5 | 0.65 | 106 | 3.9 MB |
| m12 repeated activation (ledger) | 100: 0.27 · 1k: 1.9 · 5k: 10.9 | 0.95 | 97 | — |
| m13 end-to-end CPU path | 10p: 9.3 · 40p: 27 | 0.77 | 180 | 8.7 KB PDF |

### Probe scenarios [M] on real agent code

| Probe | Sizes → median ms | Exponent | Notes |
|---|---|---:|---|
| p-a1-diff-pages | 5p: 239 · 20p: 1088 · 60p: **OOM at 512 MB** | ≥1.1 | Peak RSS 431 MB at 20 pages |
| p-a1-diff-listings | 100: 0.11 · 1k: 0.62 · 10k: 3.4 | 0.76 | Metadata diff is cheap |
| p-a2-sha256 | 64 KB: 2.7 · 1 MB: 37 · 4 MB: 164 | 0.99 | ≈ 24–28 MB/s |
| p-a2-segment-lines | 40 strokes: 0.12 · 250: 0.89 · 700: 2.6 | 1.09 | — |
| p-a2-rasterize | ×0.5: 16.0 · ×1: 19.9 | 0.31 | 2.7 MB bitmap at ×1 |
| p-a2-activation-batch | 5p: 2.8 · 20p: 3.0 · 60p: 3.4 | ≈0 | First batch plus repeat batch on a fresh store. The persisted-baseline path for a known notebook was not exercised |
| p-a2-render-pdf | 5 paragraphs: 1.1 · 50: 7.9 · 400: 32 | 0.77 | 15 KB / 137 KB / 864 KB |
| p-a3 normal requests | linear 0.59 · quadratic 0.84 · multi-line 0.62 · physics 0.49 · biology 0.82 | — | p95 1.8–9 ms (first-iteration JIT effects) |
| p-a3 hostile (power, expand, nesting, long, factorial) | 0.13–0.52 | — | Refused quickly by parser and limits |
| p-a3-hostile-sqrt-graph | **2,154** | — | Budget not charged for exact `sqrt` simplification (A3 review) |
| p-a3-hostile-factor-composite | **189** | — | Unbudgeted rational-root candidate list |
| p-a3-cancel-100ms | **2,104** | — | The abort did not take effect |
| p-a3-repeat-quadratic | 100 requests: 19.6 (about 0.2 each) | — | No cache needed at this cost |
| p-a4-deck-build | 100: 2.1 · 500: 27 · 2000: 399 | 1.74 | — |
| p-a4-review-due | 100: 2.4 · 500: 30 · 2000: 382 | 1.69 | Dominated by deck construction |
| p-a4-dedupe | 100: 15 · 500: 363 · 2000: **7,135** | 2.05 | — |
| p-a4-deck-persist | 100: 1.0 · 500: 4.4 · 2000: 14.6 | 0.88 | 670 KB record at 2,000 cards |
| p-a4-revision-plan | 4 topics: 2.8 · 40: 13.8 | 0.69 | 186–191 KB of plan JSON |
| p-a4-memory-record (×50) | 100 events: 26 · 1k: 116 · 2k: 193 | 0.67 | 316 KB record rewritten per call |
| p-a4-memory-disabled | 0.12 | — | 0 writes |
| p-a4-exam-build | 500 bank: 1.3 · 5000: 17.7 | 1.14 | — |

## 3. What these results do **not** show

1. Recognition-model and LLM latency or memory. These are the dominant costs and are **unmeasured** [U]. See LATENCY-BUDGET.md and the Agent 1 handoff.
2. Windows behaviour: working set, page file, Defender scanning of new files, USB stack and tablet-side PDF rendering time [U].
3. Real stroke densities and real export sizes [U].
4. Disk-backed `PrivateStore` costs. Only the in-memory mock exists. A filesystem store adds fsync and directory-listing costs per write, which make whole-blob rewrites and `keys()` scans **more** expensive than measured here [E].

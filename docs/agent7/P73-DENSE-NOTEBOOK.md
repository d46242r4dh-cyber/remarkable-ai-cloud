# P7.3 Part C: dense-notebook processing against Agent 1's E3a extraction

Agent 7, P7.3 checkpoint 2. Agent 1 head **`874e50e`** (E3a checkpoints 1–3: bounded PDF parser, vector extraction, ink analysis and stroke reconstruction, rasterizer).

**Labels:** see [README.md](README.md).
- [M] = Linux cloud container, Node v22.23.5, 512 MB child heap, synthetic pages only.
- Pages are built with **Agent 1's own fixture builder** (`tests/fixtures/syntheticHandwriting.ts`). They have the same structure as the physically verified export: filled even-odd outline polygons, one fill group per stroke.
- **Nothing of Agent 1's was modified.** No Windows API, recognizer or model was run.

**Evidence:**

| What | Command | Result |
|---|---|---|
| E3a resource suite (10 experiments) | `node benchmarks/agent7/e3a/extraction.ts --a1=<checkout> --write --tag=p73` | `results/e3a-extraction-p73.json` |
| Exact ink-analysis variant | `benchmarks/agent7/e3a/inkVariant.ts` (runtime patch of Agent 1's `strokes.ts`, three replacements) | same file, `ink-equivalence` and `ink-variant` |

## 1. Two dense-notebook paths now exist

| Path | Code | Status at `874e50e` |
|---|---|---|
| **Device export** (strokes as point lists) → `changeDetection.ts` | B1/B2 | **C-1/C-2 still fail.** The code is unchanged: OOM at 60 dense pages; 982 ms at 20 (`cloud-probe-p73`) |
| **PDF export** (E2 verified one physical vector PDF) → `src/extraction/` | E3a | new; bounded by explicit limits; measured below |

The P7.2 proposals P1–P5 for the device-export path remain valid and open. This part evaluates the PDF path and adds PDF-level proposals.

## 2. Per-page cost by content type [M]

| Page type | Strokes | Segments | PDF | Open | Extract | **Ink analysis** | Render 200 dpi | Heap after ink |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| text, light (5 lines) | 109 | 2,528 | 19 KB | 3.7 ms | 20 ms | **320 ms** | 26 ms | 3.8 MB |
| text, dense (30 lines) | 1,232 | 31,236 | 218 KB | 3.5 ms | 71 ms | **3,045 ms** | 68 ms | 14.5 MB |
| text, extra dense (48 lines) | 2,883 | 74,616 | 507 KB | — | — | **refused: `ink-pair-checks`** | 93 ms | — |
| maths, dense (12 rows: exponents, fractions) | 517 | 13,086 | 81 KB | 2.7 ms | 32 ms | **1,278 ms** | 28 ms | 10.7 MB |
| diagram, small (4 plots, 6 circles) | 12 | 3,236 | 25 KB | 1.3 ms | 9 ms | 124 ms | 34 ms | 2.2 MB |
| diagram (40 plots × 300 points, 60 circles) | 102 | 32,108 | 236 KB | — | — | **refused: `ink-pair-checks`** | 145 ms | — |
| mixed (text + maths + small diagram) | 604 | 20,814 | 144 KB | — | — | **refused: `ink-pair-checks`** | 38 ms | — |

**Findings:**

**E-1. Ink analysis is the dominant cost.**
- It takes about 2.5 ms per ink unit: 3 s for a dense text page.
- Rendering takes 30–150 ms. Parsing and extraction take under 100 ms.

**E-2. Pages Agent 1 refuses.** Diagram-heavy pages, mixed pages and very dense text are refused by the 2 M `maxPairChecks` budget.
- This is fail-closed, not a crash.
- But such notebooks cannot be analyzed today. Complex diagrams are among the 30 features' content.
- The budget charges `points(A) × points(B)` for every touching pair, so a single pair of 300-point curves costs 90,000.
- The 12-unit small diagram already uses **968 k** of the 2 M budget.

**E-3. Where the time goes (CPU profile of a dense page).**
- **56 %:** the dynamic-time-warping (DTW) alignment in `fitOpen`. Its closure `d` uses `Math.hypot`; there are 45 candidate end pairs × 24² cells, plus a final alignment of up to 160².
- The rest: coverage (IoU), resampling, arc lengths.

## 3. Exact variant of the pairwise phase (reference, not production) [M]

`inkVariant.ts` patches three places in Agent 1's `strokes.ts` at run time. Each skips only work that cannot change the result:

| Patch | Change | Why the output cannot change |
|---|---|---|
| P-1 | In a touching pair: test only the points of A within the touch tolerance of B's geometry box, and only the segment pairs whose boxes meet. Original loop order kept | A point farther than the tolerance from B's box is farther from B. Segments with disjoint boxes cannot intersect. The first crossing found is the same |
| P-2 | Region clustering through a grid of boxes expanded by gap/2, instead of all O(n²) component pairs | Every pair with `boxGap ≤ gap` shares a cell. Regions are still sorted by first member |
| P-3 | Early abandoning of a candidate end-pair alignment once the row minimum ÷ (n + m − 1) ≥ the best score | The accumulated cost never decreases along a warping path. IEEE addition and division are monotone |

**Equivalence check.** The analysis outputs are serialized (all units, centrelines, widths, crossings, components, regions; only `stats.pairChecks` is excluded).
- Result: **identical on 48 of 48 seeded pages** (text, dense text, dense maths, small diagrams), covering **4,851 crossings**.
- On 3 more dense pages, identical too.

| Page type (12 seeds each) | A1 time | A1 pair work | Variant time | Variant pair work | A1 refused | Variant refused |
|---|---:|---:|---:|---:|---:|---:|
| text, light | 293 ms | 26 k | 275 ms | 2.5 k | 0 | 0 |
| text, dense | 2,995 ms | 667 k | 2,875 ms | 27 k | 0 | 0 |
| maths, dense | 1,181 ms | 153 k | 1,134 ms | 8.5 k | 0 | 0 |
| diagram, small | 77 ms | 968 k | 48 ms | 54 k | 0 | 0 |
| mixed | — | — | 1,395 ms | 219 k | **12** | **0** |
| text, extra dense (3 seeds) | — | — | 6,708 ms | 71 k | **3** | **0** |
| diagram, large (3 seeds) | — | — | — | — | 3 | 3 |

**Reading:**
- **Pair work falls 10–25×.** This is why mixed and extra-dense pages fit the same 2 M budget.
- **Time hardly changes.** The pairwise phase is not the bottleneck (E-3). P-3 is exact but gives under 5 %.
- The large-diagram page is still refused. Its overlapping curves are within each other's boxes, so the point-to-polyline test remains quadratic. A segment grid per unit would be the next exact step.
- **What the budget counts is Agent 1's decision.** The variant charges work actually done against the same `maxPairChecks`. It does not raise the limit.

**Not exact, not tested here, Agent 1's decision with accuracy evidence:**
- `Math.sqrt` instead of `Math.hypot`;
- a banded DTW;
- fewer end candidates.

These could cut the 2.5 ms per unit substantially, but they change reconstruction results and need Agent 8's accuracy evaluation.

## 4. Resolutions 96–400 dpi [M]

Render time is the median of 3. Supersample 2 is Agent 1's default.

| dpi | Image (W × H) | Bytes | Dense text ss1 / ss2 | Diagram ss1 / ss2 | PNG (dense text) |
|---:|---|---:|---:|---:|---:|
| 96 | 593 × 792 | 0.45 MB | 26 / 31 ms | 44 / 51 ms | 28 KB, 8 ms |
| 150 | 927 × 1,238 | 1.09 MB | 29 / 46 ms | 70 / 87 ms | 52 KB, 13 ms |
| 200 | 1,236 × 1,650 | 1.95 MB | 31 / 39 ms | 108 / 137 ms | 74 KB, 19 ms |
| 300 | 1,854 × 2,475 | 4.38 MB | 46 / 58 ms | 222 / 260 ms | 121 KB, 35 ms |
| 400 | 2,472 × 3,300 | 7.78 MB | 64 / 90 ms | 367 / 451 ms | 178 KB, 57 ms |

- **The image buffer** is width × height bytes (8-bit grey). It is allocated once per page, after the pixel limit (25 Mpx) is checked.
- **Peak transient heap** while rendering is up to about 45 MB at 400 dpi on the diagram page.
- **A 300-dpi page fits the owner policy easily:** about 4.4 MB of image plus tens of MB transient.
- **Which dpi recognition needs is unknown** until Agent 8's trial (W-6).

## 5. Large notebooks, sequential vs held [M]

Each notebook cycles dense text, dense maths, mixed and diagram pages. All pages are rendered at 200 dpi with `renderPagesSequentially`, without ink analysis.

| Pages | PDF size | Total | Per page (median / max) | Heap above start, peak (unsettled) | RSS peak |
|---:|---:|---:|---:|---:|---:|
| 5 | 0.9 MB | 0.58 s | 94 / 172 ms | 29 MB | 146 MB |
| 20 | 3.4 MB | 1.96 s | 81 / 180 ms | 70 MB | 207 MB |
| 60 | 10.3 MB | 5.65 s | 80 / 180 ms | 113 MB | 281 MB |
| **200** | 34.5 MB | — | — | — | **refused: `TOO_LARGE`** (file over `maxFileBytes` 16 MB) |
| 20, all pages held (no streaming) | 3.4 MB | 1.97 s | — | **123 MB** | 229 MB |

**Findings:**

**E-4. A large dense notebook is refused as a whole.**
- At about 170 KB per dense page, the 16 MB file limit is reached at roughly **95 dense pages**.
- The 32 MB total-decoded limit may bind earlier; it was not isolated here.
- This is safe (refused before parsing) but the notebook cannot be processed.
- Agent 1 decides whether per-notebook limits should become per-page, through Agent 5 if a contract changes.

**E-5. "Sequential" is only partly streaming.**
- `openPdf` decodes **every page's content stream at open** (`PdfPage.content`) and keeps the input bytes. Retained memory therefore grows with the page count even when pages are rendered one at a time.
- Holding all pages adds about 2.6 MB per page; sequential rendering adds about 1.9 MB per page (unsettled). Both scale with page count.
- **Proposal P6:** decode a page's content lazily, inside `extractPageVectors`, and let it go after the page. The same limits apply per page, and the total-decoded limit still holds because it is charged as pages are processed. Expected: memory flat beyond the input bytes, as with `d05` in P7.2.

## 6. Change detection at the PDF layer [M]

**What was compared** (20 dense pages):
- a per-page SHA-256 of the **decoded content stream plus the page's MediaBox, CropBox and Rotate**;
- against the same detection through full extraction (a digest of every extracted subpath).

| Method | Time | Edit page 7 | Swap pages 3 and 4 | Copy page 2 to the end | Delete page 11 |
|---|---:|---|---|---|---|
| Extraction digest | 738 ms | page 7 only | pages 3 and 4 | new page 20 equals page 2 | 19 pages; the deleted digest is absent |
| **Content digest** | **49 ms (15×)** | page 7 only | pages 3 and 4 | — | — |

The two methods agree on every page.

**Semantics:**
- Byte-identical decoded content means an identical drawing. **Different bytes are reported as changed even if the drawing is the same.** This is conservative: a false "changed" only costs re-processing, and **no change is ever missed** within what is digested.

**Limitation to close before adoption:**
- Resources referenced by the content, such as `ExtGState` alpha and colour spaces, also affect what is drawn. They must be included in the digest (resolved values), or a change to them alone would go undetected.
- E3a supports neither XObjects nor fonts, so the resource set is small.

**Proposal P7:**
- page-level detection from content digests, about 40 bytes per page persisted;
- full extraction only for changed pages;
- security coverage unchanged: every page is still digested in full, and nothing is skipped on metadata alone.

This also gives the PDF path the property P1/P2 give the device-export path.

## 7. Cancellation [M]

The E3a API is **synchronous and takes no `AbortSignal`**. The only stop point is the page boundary: a throw from `renderPagesSequentially`'s callback.

| Stage | Observed cancellation latency (page boundary) |
|---|---|
| Render, 200 / 300 / 400 dpi | 185 / 279 / 451 ms (one diagram page) |
| Ink analysis | **one whole page: 3 s (dense text); 7 s (extra dense, variant); 252 s (adversarial, §8)** |

- **Nothing is left running:** heap returns to within 21–35 MB of the start after the throw, and there are no handles (synchronous code).
- **Proposal P8:** a cooperative deadline checked in `analyzeInk`'s per-unit loop, like A3's F-1. Plus page-level cancellation in the caller. Or run analysis in a worker that can be terminated (`terminate()` ≤ 7 ms, measured for A3 in P7.2).

## 8. Malformed and over-limit inputs [M]

| Input | Outcome | Time to refusal | Memory |
|---|---|---:|---:|
| truncated to 50 % / to the header / no header | `PDF_INVALID` | ≤ 0.6 ms | ≈ 0 |
| 1 MB of random bytes after a header | `PDF_INVALID` | 4.2 ms | 2 MB |
| 160 MB file (10× `maxFileBytes`) | `TOO_LARGE:file-size`, before parsing | 0.1 ms | 0 |
| Flate bomb: 64 KB → 64 MB | `TOO_LARGE:stream-decoded-size` (zlib `maxOutputLength`) | 4.6 ms | bounded |
| 5,000 pages (10× `maxPages`) | `TOO_LARGE:pages` | 64 ms | 3 MB |
| page side 144,000 pt (10×) | `TOO_LARGE:page-size` | 0.2 ms | 0 |
| 14,400 pt page at 600 dpi | `TOO_LARGE:raster-pixels`, before allocation | 0.8 ms | 0 |
| array nesting 320 (10×) | `TOO_LARGE:nesting` | 0.1 ms | 0 |
| one path of 25,000 points (1.25× `maxRingPoints`) | `TOO_LARGE:ink-ring-points` | 39 ms | — |
| one path of 200,000 points (10×) | `TOO_LARGE:ink-ring-points` | 207 ms | +17 MB |
| **60,000 tiny shapes (1.2× `maxUnits`)** | `TOO_LARGE:ink-units` | **251,592 ms** | **+311 MB heap** |
| dpi 601 | `RangeError: dpi` | < 8 ms | 0 |
| caller raises `maxPages` to 10× | clamped to the built-in limit | — | — |

**E-6 (highest priority for Agent 1): late refusal in ink analysis.**
- `analyzeInk` checks `maxUnits` while it builds units. Each unit is reconstructed first (DTW, IoU).
- A page just over the limit is therefore refused **only after about 4 minutes of CPU and 311 MB of heap**.
- Even a page **under** the limit (up to 50,000 units) costs minutes. There is no time or work budget on reconstruction.
- **Proposal P9:**
  1. Count subpaths, and the points per ring, **before** any reconstruction. Refuse at once if the count exceeds `maxUnits` or `maxRingPoints`.
  2. Add a reconstruction work budget, or the P8 deadline.

  Under the owner's policy (0.3–0.6 GB usable), a 311 MB transient on one page is a real risk.
- Every other limit refuses early and cheaply. The parser's design (refuse before allocating) is sound.

## 9. Proposals to Agent 1, in priority order

| # | Change | Kind | Evidence | Gain |
|---|---|---|---|---|
| **P9** | Count units and ring points before reconstruction; reconstruction work budget | limit enforcement, no output change for accepted pages | §8 | refusal in ms instead of 4 min and 311 MB |
| **P8** | Deadline in `analyzeInk`, or worker isolation | cancellation | §7 | stop within one unit instead of one page |
| P1/P2 (P7.2) | Digests instead of string fingerprints on the device-export path | exact | P7.2 dense | C-1/C-2 |
| **P7** | Page content digests (plus resolved resources) for PDF change detection | exact, conservative | §6 | 15× cheaper than extraction; about 40 B per page |
| **P6** | Lazy per-page content decoding | exact | §5 | memory flat in page count |
| P-1/P-2 | Exact pairwise and region variants | exact (48/48 identical) | §3 | 10–25× less pair work; mixed and extra-dense pages fit the existing budget |
| — | Per-page instead of per-document size limits for large notebooks | policy, Agent 1 (+A5) | §5 | notebooks over about 95 dense pages become processable |
| — | Faster reconstruction (non-exact options) | needs Agent 8 accuracy evidence | §2 E-3 | — |

**Not proposed:**
- skipping pages, or sampling;
- trusting metadata without digests;
- raising limits without early enforcement.

Exact change-detection semantics and security coverage are unchanged in every proposal.

## 10. Regression requirements (for Agent 1's tests; Agent 9 copied)

1. A page with `maxUnits + 1` subpaths is refused in ≤ 100 ms and ≤ 32 MB on the cloud reference.
2. `analyzeInk` output is byte-identical before and after any optimization. Use the 48-page seeded corpus in `e3a/extraction.ts` (`ink-equivalence`).
3. Content-digest change detection reports exactly the edited, reordered and copied pages, and never misses an `ExtGState` change.
4. Memory while rendering *n* pages sequentially does not grow with *n* beyond the input bytes (after P6).
5. Cancellation at a page boundary leaves no handles and returns heap to the start ± 5 MB (C-14).

## 11. Uncertainties

- Synthetic pages follow the **one** physically verified structure. Other pens, highlighters, erasure, layers and templates are unknown (Agent 1, E3 plan §1).
- Times are cloud times. Windows performance is unmeasured: the laptop's i5-11400H is likely faster per core than this 2.1 GHz Xeon. **Memory figures transfer better than times.**
- Which dpi recognition needs is unknown until the recognizer trial.

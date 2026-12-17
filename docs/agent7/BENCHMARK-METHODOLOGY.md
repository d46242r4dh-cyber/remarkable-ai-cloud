# Benchmark methodology (I)

**Framework:** `benchmarks/agent7/` (see its README for commands). Dependency-free, synthetic data only, sequential.

## 1. Principles

1. **Synthetic, deterministic inputs.**
   - A seeded PRNG (mulberry32) generates every fixture: stroke pages at three densities, recognition results, decks, learning histories, topics, a knowledge base.
   - The same seed gives the same bytes on every machine.
   - No real notebook content, names or identifiers. The privacy scan runs on every framework file in the framework's own test.
2. **One scenario per child process, run sequentially.** Peak RSS (`process.resourceUsage().maxRSS`) belongs to one scenario and one size. Nothing runs in parallel, matching the project rule of one heavy operation at a time.
3. **Explicit limits:**
   - each child: `--max-old-space-size=512`, a 120 s timeout, and a 20 s iteration budget;
   - runner preflight: start only with ≥ 1000 MB available, stop below 500 MB. These mirror Agent 1's B1/B2 procedure and are not new thresholds.
   - Hitting the heap cap is recorded as a result: `heap limit exceeded`.
4. **Models vs probes:**
   - **Model scenarios (`m…`)** run reference workload models in `lib/workloads.ts`. These isolate intrinsic Node.js costs of a stage's shape, for example "string fingerprint vs streaming digest", or "whole-blob rewrite vs segmented append". They are not the agents' implementations.
   - **Probe scenarios (`p-a1…p-a4…`)** call the agents' real code, imported read-only from detached worktrees of their branches. The results record each worktree's commit.
5. **No inference.** Recognition-model and LLM inference are excluded and labelled as such. The end-to-end scenario (m13) measures the CPU path around them.

## 2. What is measured

| Metric | How | Notes |
|---|---|---|
| Wall-clock time | `performance.now()` per iteration; min, median, p95, max, mean | Median is the headline. p95 shows GC and scheduler noise |
| CPU time | `process.cpuUsage()` delta per iteration (user + system) | CPU above wall time means V8 helper threads (GC, compilation) |
| Heap allocation pressure | `heapUsed` delta across one iteration, after a forced GC before it | Garbage produced per run |
| Retained heap | `heapUsed` after a final GC vs before the loop | Leak indicator |
| Peak process memory | `maxRSS` of the child (OS) | Includes the fixture. Subtract `afterSetup.rssMB` (in the JSON) to see the workload's own peak |
| External / ArrayBuffer memory | `process.memoryUsage()` peaks after each iteration | Buffers for rasters and PDFs |
| Input size | Scenario size parameter (pages, cards, records, …) | |
| Output size | Bytes of the returned PDF, string or buffer | |
| Throughput | size ÷ median time (derivable from the JSON) | |
| Scaling | Log-log slope of median time from the smallest to the largest size | ≈1 linear, ≈2 quadratic |

## 3. Representative workloads (assignment list → scenario)

| # | Workload | Model scenario | Probe scenario(s) |
|---|---|---|---|
| 1 | Small handwritten question (synthetic recognition) | m01 | p-a3-linear |
| 2 | Multi-line mathematics | m02 (bounded parse plus exact-rational growth) | p-a3-quadratic, p-a3-multiline, hostile set |
| 3 | Physics with units | m03 | p-a3-physics |
| 4 | Biology explanation | m04 (linear regex scan), m04b (term index) | p-a3-biology |
| 5 | Multi-page notebook | m05 (string fingerprints), m05b (streaming digest), m05c (page raster), m05d (cropped region raster) | p-a1-diff-pages, p-a2-segment-lines, p-a2-rasterize, p-a2-activation-batch |
| 6 | Graph specification | m06 | (graphing inside p-a3 hostile-sqrt-graph) |
| 7 | Scientific diagram specification | m07 | — |
| 8 | PDF generation | m08 (reference writer) | p-a2-render-pdf |
| 9 | Flashcard scheduling | m09 (sort), m09b (bounded heap) | p-a4-deck-build, p-a4-review-due, p-a4-dedupe, p-a4-deck-persist |
| 10 | Revision planning | m10 | p-a4-revision-plan |
| 11 | Large bounded learning history | m11 (whole blob), m11b (segmented) | p-a4-memory-record, p-a4-memory-disabled |
| 12 | Repeated activation events | m12 (ledger `putIfAbsent`) | p-a2-activation-batch (second batch) |
| 13 | Synthetic end-to-end | m13 (inference excluded) | — |

Additional probes:
- `p-a2-sha256` (pure-JS hashing cost);
- `p-a1-diff-listings`;
- `p-a3-cancel-100ms` (cancellation responsiveness);
- `p-a3-repeat-quadratic` (repeat-work cost);
- `p-a4-exam-build`.

## 4. Stroke density presets (theoretical, [E])

| Preset | Strokes | Points per stroke | Points per page |
|---|---:|---:|---:|
| question | 40 | 60 | 2,400 |
| typical | 250 | 70 | 17,500 |
| dense | 700 | 90 | 63,000 |

Real densities (strokes and points per page, points per second of writing) are a **required physical measurement** (Agent 1, handoff §3 step L3).

## 5. Reproducing

```
node benchmarks/agent7/run.ts --write
git worktree add --detach <outside-dir>/a2 origin/claude/hopeful-hypatia-airb3y   # likewise a1, a3, a4
node benchmarks/agent7/run.ts --suite=probe --write --a1=… --a2=… --a3=… --a4=…
node --test --test-concurrency=1 "benchmarks/agent7/test/*.test.ts"
```

Run with nothing else heavy running. Expect ±10–30 % run-to-run variation in medians for sub-millisecond scenarios. Compare medians across runs, and treat differences under 2× as noise unless they repeat.

## 6. Use on the Windows laptop (later, only through Agent 1)

The framework itself needs no device or model, so the model suite could run on the laptop to calibrate cloud-to-laptop factors (handoff §3 step L1). Whether and when is Agent 1's and the owner's decision. The runner refuses to start below 1000 MB available.

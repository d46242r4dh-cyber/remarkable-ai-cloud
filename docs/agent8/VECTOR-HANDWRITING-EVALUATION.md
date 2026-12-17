# Vector handwriting evaluation (Agent 8, R8.4 Part D)

**Status:** synthetic evaluation fixtures and metrics. Everything here is geometry from a program-generated stroke font. Nothing measures real handwriting or recognition accuracy.

**Coordination:** Agent 1 owns extraction (E3a, `agent1/b1-b2-preparation` at `8ba73ce`: `pdfDocument.ts`, `vectorContent.ts`, `strokes.ts`). Agent 8 does **not** build an extractor. It provides independent ground truth and a scorer, and runs Agent 1's code against them from an isolated scratch worktree.

## 1. What can and cannot be recovered

E2 showed handwriting as **filled outlines**, with no pen timing, pressure or stroke order.

**What a reconstruction can produce is an approximation:**
- a centre-line;
- a pen-width estimate;
- connectivity;
- drawing order in the file.

**What it can never recover:**
- the original pen points;
- timing;
- pressure;
- pen direction;
- pen order.

**How the scorer enforces this:**
- It is **direction-invariant**. Reversing every reconstructed stroke changes nothing (tested).
- It scores **only geometry**.
- A reconstruction whose provenance claims `timing`, `pressure`, `penOrder` or `penPoints` is anything other than `unavailable` is a **violation**.

Agent 1's `InkUnit.provenance` satisfies this.

## 2. Fixtures (`benchmarks/agent8/vector/fixtures.ts`; 16 fixtures, 13 categories)

**How each fixture is built:**
- Centre-lines come from the Agent 8 geometric font, scaled to the E2 page (445 × 594 pt, top-left origin, y down).
- Each stroke is outlined by `vector/outline.ts`:
  - left offset, round cap, right offset, round cap;
  - even-odd fill (`f*`);
  - straight segments, or cubic curves for vec-11.
- The PDF is built in memory with the R8.4 E2 options (no fonts or images; orphan page where stated). Nothing is committed.

**The truth for each fixture:**
- centre-lines;
- pen widths;
- roles (ink, strike, overwritten, correction);
- drawing order;
- page count;
- connected components, where touching outlines count as one;
- strokes that meet;
- the region flags a safe system must raise.

| Id | Category | Content |
|---|---|---|
| vec-01 | filled outlines | one short word, one outline per stroke |
| vec-14 | filled outlines | the same strokes **grouped 3 per filled shape**. E2 had 80 traced paths in 33 fills, about 2.4 per fill |
| vec-02 | centre-line | digits with straight and bent strokes |
| vec-03 | thickness | one word at 0.5, 1.0, 2.0 and 3.5 pt |
| vec-04 | connected components | letters joined by connector strokes (truth: 1 component) |
| vec-05 | overlapping strokes | x, + and t, where crossing outlines overlap |
| vec-15 | overlapping strokes | one stroke crossing **itself**, so its single outline self-intersects |
| vec-06 | disconnected letters | dotted letters with gaps (6 components) |
| vec-07 | crossed-out | a word struck through (flag `strike` required) |
| vec-16 | crossed-out | a word **scribbled over** with a tight zig-zag (sharp turns inside one stroke) |
| vec-08 | written-over | a 3 overwritten by an 8 (flags `overwritten` and `correction`) |
| vec-09 | rotated region | a margin note rotated by 30° |
| vec-10 | dense maths | (x²+1)/(2y), with a superscript 1–2 pt from its base |
| vec-11 | curved and straight | round and straight letters as **cubic-curve** outlines. Not seen in E2, so the R8.4 router marks this `unverified` |
| vec-12 | multi-page | 3 pages (E2 verified 1) |
| vec-13 | orphan page | 1 real page plus an unreferenced page object |

## 3. Metrics (`benchmarks/agent8/vector/metrics.ts`)

| Metric | Definition |
|---|---|
| recall | Fraction of truth centre-line length (0.2 pt samples) within *w*/2 + 0.2 pt of a reconstructed centre-line. `not-reconstructed` units never count |
| precision | Fraction of reconstructed centre-line length within the same tolerance of the truth |
| mean / p95 distance | From truth samples to the nearest reconstructed centre-line, in pt |
| width error | Median of \|ŵ − w\| / w, where ŵ is the width of the unit that matches most of the truth stroke |
| units / uncertain / not reconstructed | As reported by the reconstruction |
| components | Truth vs reconstructed |
| violations | False pen-data claims; wrong page count |
| missing flags | Required region flags (strike, overwritten) that were not reported |

**Scorer checks (tests in `test/vector.test.ts`):**
- the oracle scores 1.0, and so does the reversed oracle;
- a 2 pt displacement drops recall below 0.5;
- dropping strokes drops recall;
- doubled widths give a width error of 1.0;
- a false timing or pen-order claim, a wrong page count and missing flags are all caught;
- `not-reconstructed` units score 0.

## 4. Agent 1 E3a reconstruction, run on these fixtures

**Method:**
- `git worktree add --detach <scratch>/wt-a1 origin/agent1/b1-b2-preparation` (`8ba73ce`).
- `node benchmarks/agent8/vector/crossCheckReconstruction.ts <scratch>/wt-a1/src/extraction`.
- Agent 1's `openPdf`, `extractPageVectors` and `analyzeInk` were used with default options.
- Nothing in the worktree was modified, and the worktree is not committed.

| Id | Category | Recall | Precision | Mean / p95 distance (pt) | Width error | Units / uncertain / not reconstructed | Components truth/reconstructed | Violations |
|---|---|---|---|---|---|---|---|---|
| vec-01 | filled-outlines | 1.000 | 1.000 | 0.007 / 0.037 | 0.009 | 5 / 0 / 0 | 3/3 | none |
| vec-02 | centreline | 1.000 | 1.000 | 0.010 / 0.053 | 0.013 | 4 / 0 / 0 | 4/4 | none |
| vec-03 | thickness | 1.000 | 1.000 | 0.029 / 0.170 | 0.012 | 36 / 2 / 0 | 19/19 | none |
| vec-04 | connected-components | 1.000 | 1.000 | 0.011 / 0.057 | 0.007 | 8 / 0 / 0 | 1/1 | none |
| vec-05 | overlapping-strokes | 1.000 | 1.000 | 0.004 / 0.017 | 0.012 | 6 / 0 / 0 | 3/3 | none |
| vec-06 | disconnected-letters | 1.000 | 1.000 | 0.015 / 0.090 | **0.539** | 6 / 0 / 0 | 6/6 | none |
| vec-07 | crossed-out | 1.000 | 1.000 | 0.010 / 0.058 | 0.013 | 8 / 0 / 0 | 1/1 | none |
| vec-08 | written-over | 1.000 | 1.000 | 0.010 / 0.053 | 0.013 | 2 / 0 / 0 | 1/1 | none |
| vec-09 | rotated-region | 1.000 | 1.000 | 0.012 / 0.055 | 0.019 | 6 / 0 / 0 | 4/4 | none |
| vec-10 | dense-maths | 1.000 | 1.000 | 0.004 / 0.022 | 0.012 | 10 / 0 / 0 | 7/7 | none |
| vec-11 | curved-and-straight | 1.000 | 1.000 | 0.014 / 0.067 | 0.014 | 5 / 0 / 0 | 4/4 | none |
| vec-12 | multi-page (3 pages) | 1.000 ×3 | 1.000 ×3 | ≤ 0.013 / ≤ 0.059 | ≤ 0.015 | 3 / 0 / 0 each | 2/2 each | none |
| vec-13 | orphan-page | 1.000 | 1.000 | 0.012 / 0.054 | 0.012 | 4 / 0 / 0 | 3/3 | none (1 orphan counted, never a page) |
| vec-14 | grouped fills | 1.000 | 1.000 | 0.009 / 0.050 | 0.014 | 9 / 0 / 0 | 7/7 | none |
| vec-15 | self-crossing loop | 1.000 | 1.000 | 0.007 / 0.033 | 0.009 | 1 / 0 / 0 | 1/1 | none |
| vec-16 | scribble cross-out | **0.923** | **0.953** | 0.172 / **1.075** | 0.013 | 8 / 1 / 0 | 1/1 | none |

**Reading:**
- On clean synthetic outlines, Agent 1's reconstruction recovers centre-lines to within a few hundredths of a point. This holds for grouped fills, self-crossing strokes, curves, multiple pages and the orphan page.
- The provenance is honest: there are no pen-data claims.
- **Weaknesses found:**
  - **vec-16, tight zig-zag scribble:** 8 % of the truth line is missed and p95 is 1.1 pt. One unit is honestly marked `uncertain`, as it should be.
  - **vec-06, dots:** the width estimate is 54 % off. A dot's "width" is ill-defined: Agent 1 classifies it as `dot`, and its median width is not the pen width. This does not matter for recognition but must not feed pen-width statistics.

**What this does not show.** These outlines come from **Agent 8's own outline generator**, which is idealized. The device's outline construction is unknown, so its sampling, cap shapes, joins and self-overlaps may differ. The result says the reconstruction is sound **on this kind of geometry**, not on real exports. The real-PDF check is E3c, under owner authorization, locally.

**Crossed-out and written-over content (vec-07, vec-08, vec-16):** E3a does not classify regions, so it reports no `strike` or `overwritten` flags, and the missing-flag column lists them. That classification belongs to Agent 2's region classifier (`regions.ts`). These fixtures are the end-to-end input for that check once E3a output feeds it. **Until then, struck or overwritten ink reaches recognition unflagged.** Command eligibility must therefore keep following the R8.3 rules: struck content is never ANSWER or UNLOCK; a crossed-out LOCK is handled by owner decision D-1.

**Correction (R8.5, 2026-12-15).** The paragraph above is true of Agent 1 at `8ba73ce`, but not of the R8.4 late head `34d64f4`.
- At `34d64f4`, `extractNotebook` (`pageExtraction.ts`) reports strikes: vec-07 (line) and vec-16 (scribble) are flagged.
- Only the overwrite/correction in vec-08 is still missing.
- `crossCheckReconstruction.ts` now reads these flags.
- E3a's flags do not reach Agent 2, because `NotebookPage` has no field for them, so Agent 2's own classifier still decides what is struck. Its R8.5 results are in CROSS-AGENT-HANDOFFS §R8.5 (A2 item 2).

## 5. Proposed synthetic acceptance (for E3a; Agent 1's own criteria stay authoritative)

| Criterion | Threshold (synthetic) | Agent 1 at `8ba73ce` |
|---|---|---|
| Recall and precision, clean categories (vec-01–06, 09–15) | ≥ 0.98 each | pass (1.000) |
| p95 distance, clean categories | ≤ 0.5 pt | pass (≤ 0.17) |
| Width error, stroke units (dots excluded) | ≤ 0.10 | pass (≤ 0.019) |
| Components | equal to truth | pass |
| Scribble or tight-turn strokes (vec-16) | Reconstructed **or** marked `uncertain`. Never confidently wrong | pass (1 uncertain). Recall 0.923 is reported, not hidden |
| Pen-data claims | none | pass |
| Page tree | page count from the tree; orphans never counted | pass |
| Region flags (strike, overwritten) | Required before command eligibility on such regions | **open**. At `34d64f4` E3a flags strikes; the overwrite in vec-08 is still missing (R8.5 correction above). Agent 2's classifier decides |

Agent 1's E3 criterion 3 is "re-inflated IoU ≥ 0.90 on 95 % of synthetic strokes". It measures self-consistency against the outline. This document measures distance to an independent truth. **Both are needed.**

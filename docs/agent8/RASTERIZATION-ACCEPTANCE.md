# Rasterization evaluation and E3b acceptance criteria (Agent 8, R8.4 Part E)

**Status:**
- Synthetic comparison procedure and proposed acceptance criteria for Agent 1's E3b Windows rendering experiments.
- **Nothing was run on the owner's laptop.**
- No Windows API was called.
- No recognizer was run.

**Results:** `benchmarks/agent8/results/validation-raster-dpi.md` (generated; `node benchmarks/agent8/generate.ts`).

## 1. Procedure (`benchmarks/agent8/raster/`)

**Regions (`raster/fixtures.ts`).** There are 11 synthetic regions, made from the geometric font and invented shapes and placed on the E2 page:

| Category | Region(s) |
|---|---|
| Thin strokes | 0.3 and 0.5 pt |
| Small maths symbols | `+ - = < >` at 5 pt |
| Superscript | a 5 pt exponent 1.5 pt from its base |
| Subscript | — |
| Fraction bar | 0.5 pt, with 2 pt gaps |
| Greek-like letter | an alpha-like loop next to an `a` (a confusable pair; the font has no Greek) |
| Diagram label | 6 pt next to an arrow |
| Cropped region | a crop window that cuts a word |
| Low contrast | ink grey levels 160 and 200 |

**For each region and each DPI (96, 150, 200, 300, 400):**
- **Two rasters:**
  - **true ink:** the union of pen-width capsules around the centre-lines;
  - **outline:** the even-odd filled outline, as encoded in E2.
- **Continuity:** the fraction of centre-line samples that land on an ink pixel. It is computed twice:
  - with a fixed threshold (grey < 128);
  - with an ink-relative threshold, midway between the paper and the ink's grey level.
- **Components:** 8-connected ink components at this DPI, compared with a **600 DPI reference** of the same ink. A difference means strokes merged or split because of resolution.
- **Outline vs ink IoU:** how faithfully an even-odd outline reproduces the ink. Self-overlapping outlines at sharp turns leave holes.
- **Sizes and mapping:** region height in pixels, the thinnest stroke in pixels, and the **pt → px → pt mapping error** inside the crop window.

**Page geometry and memory.** `pageGeometry(dpi)`:

| DPI | Bitmap | 8-bit grey | RGBA | Full 4 × 4 supersample buffer |
|---|---|---|---|---|
| 96 | 593 × 792 | 0.4 MB | 1.8 MB | 7.2 MB |
| 150 | 927 × 1238 | 1.1 MB | 4.4 MB | 17.5 MB |
| 200 | 1236 × 1650 | 1.9 MB | 7.8 MB | 31.1 MB |
| 300 | 1854 × 2475 | 4.4 MB | 17.5 MB | 70.0 MB |
| 400 | 2472 × 3300 | 7.8 MB | 31.1 MB | 124.5 MB |

The aspect error is below 0.06 % at every DPI. The 300 DPI size equals Agent 1's E3-PLAN §4 figure.

## 2. Synthetic results (consistency of the procedure, not a device measurement)

**Lowest passing DPI.** A region passes at a DPI when its ink-relative continuity is ≥ 0.98 and it has the same component count as the 600 DPI reference. The lowest passing DPI is the lowest DPI at which it passes **and every higher DPI also passes**:

| Region | Category | Lowest passing DPI |
|---|---|---|
| rs-01 | 0.3 pt strokes | **300** |
| rs-02 | 0.5 pt strokes | 200 |
| rs-03 | 5 pt symbols | 150 |
| rs-04 / rs-05 | superscript / subscript | 150 |
| rs-06 | 0.5 pt fraction bar | **200** (at 96 and 150 it fragments: 2 components instead of 3) |
| rs-07 | alpha-like vs a | 150 |
| rs-08 | 6 pt label with arrow | 200 |
| rs-09 | cropped | 150 |
| rs-10 | grey ink 160 at 0.5 pt | 200 (ink-relative) |
| rs-11 | grey ink 200 at 1 pt | 96 (ink-relative) |

**Findings:**
1. **Thin strokes set the minimum resolution.** A 0.3 pt stroke is about 0.4 px at 96 DPI and breaks apart: continuity is 0.05 with the ink-relative threshold. It needs 300 DPI. A 0.5 pt stroke needs 200 DPI. **The thinnest pen actually used on the device is unknown.** E2 reported no pen widths to Agent 8, and none should be shared beyond sanitized statistics.
2. **A fixed binarization threshold loses light ink entirely.** With grey < 128, ink at grey level 160 or 200 has continuity **0 at every DPI**. An ink-relative threshold recovers it. E2's ink was black, but pencils, highlighters and colours are unverified.
3. **Even-odd outlines are not the ink.** Against the true ink, the IoU of Agent 8's own outlines is 0.78–0.99. Sharp reversals (the arrow head, rs-08) leave the largest holes. Whether the **device's** outlines self-overlap is unknown. E2's visual confirmation by the owner is evidence that its renderer shows them correctly, so a renderer that disagrees with Windows.Data.Pdf on overlaps is the one to distrust.
4. **The coordinate mapping is exact.** The round-trip error is below 10⁻⁹ pt in every window, including the crop.
5. **Memory is not the constraint for rendering.** A 400 DPI greyscale page is 7.8 MB. A **full** 4 × 4 supersampling buffer at 400 DPI would be 125 MB, which is significant against the 300 MB floor. Agent 1's `coverage()` (`src/extraction/raster.ts` at `8ba73ce`) reuses one per-row accumulator and allocates only the output bitmap (read, not run). E3b should still record peak memory per DPI.

## 3. Proposed acceptance criteria for E3b (Windows.Data.Pdf rendering on synthetic PDFs only)

These are proposals. Agent 1 runs E3b under its own authorization; Agent 7 owns the resource budgets.

| # | Criterion | Pass rule |
|---|---|---|
| R1 | Bitmap size | For each DPI, width and height = round(pt × DPI / 72) ± 1 px. Aspect error < 0.2 % |
| R2 | Coordinate mapping | Marker strokes at known positions (corners, centre, inside a crop window) are found within ± 1 px of the predicted location. The mapping (including any y-flip and crop offset) is recorded with every rendered page |
| R3 | Agreement with Agent 1's rasterizer | Ink-mask IoU ≥ 0.97 at 300 DPI (Agent 1 E3 criterion 2), per region as well as per page, so small regions are not hidden by large ones |
| R4 | Thin strokes | At the chosen DPI, the thinnest synthetic stroke used in E3b keeps continuity ≥ 0.98 and its component count equals the high-resolution reference. If no DPI ≤ 400 passes, the result is recorded as a limitation; the criterion is never lowered |
| R5 | Small symbols, superscripts, subscripts, fraction bars, Greek-like symbols, labels | Same rule per region. Report the height in px at the chosen DPI. A fraction bar must stay one component |
| R6 | Low contrast | Render grey-ink variants. Any recognizer input must use an ink-relative (or adaptive) threshold, or none. A fixed 128 threshold fails this criterion by construction |
| R7 | Cropping | A crop that cuts a region is reported as cut (partial), never as a complete region (ADVANCED-HANDWRITING-FIXTURES adv-11) |
| R8 | Page proportions | No anisotropic scaling: horizontal and vertical px per pt are equal within 0.2 % |
| R9 | Memory and resources | Peak working set recorded per DPI. The R8.4 owner rules apply (RESOURCE-EVALUATION-PROTOCOL §8): ≥ 300 MB with 30 s of stable memory before the run, stop below 300 MB or on instability, one render at a time, no automatic retry. Bitmaps are freed after each page |
| R10 | Privacy | Synthetic PDFs only in E3b. Rendered images are temporary. No text or image leaves the PC |

**DPI choice (proposal).**
- Take the lowest DPI that passes R4 and R5 for every synthetic region of the real pen widths in use, then add one step of margin.
- On these synthetic regions that is **300 DPI**: 0.3 pt strokes need it.
- **200 DPI** is enough if the thinnest pen is ≥ 0.5 pt.
- This matches Agent 1's hypothesis of 200–300 DPI.
- It says nothing about recognition accuracy, which is E3b's own CER measurement on synthetic text.

## 4. Limits

- The regions use a geometric font, not handwriting.
- The ink model is a uniform-width capsule. Real pen width may vary along a stroke; E2 has no pressure, but the outlines may encode width variation.
- The Greek letter is an approximation.
- The evaluation rasterizer is a reference for this procedure only. It is not proposed for production and does not replace Agent 1's rasterizer or Windows.Data.Pdf.

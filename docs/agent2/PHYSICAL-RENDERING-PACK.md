# Physical-rendering acceptance pack (P1d, synthetic)

**Purpose:** a fixed set of synthetic response PDFs that Agent 1 (or the owner) loads onto the tablet, to check what the cloud cannot: how the device's viewer draws the renderer's output.

Everything in the pack is synthetic. No notebook content is used, and this session never contacts the tablet.

## Contents

| Id | Area | What it exercises | Pages |
|---|---|---|---|
| `m1-structures` | Mathematics | Stacked and nested fractions, radicals and an nth root, scripts, ∫/∑/lim with limits, pmatrix, vmatrix, cases | 1 |
| `m2-alignment` | Mathematics | Aligned multi-line working; a long expression that must wrap | 1 |
| `p1-units-greek` | Physics | Δ in prose and maths, Greek letters, units with powers, vector, hat and bar accents, °, Ω | 1 |
| `p2-diagrams` | Diagrams | Free-body diagram, vector addition with a computed resultant, series and parallel circuit | 3 |
| `g1-graphs` | Graphs | Axes with units, negative ranges, four dash styles, legend, marked points; a velocity–time graph | 2 |
| `b1-biology` | Biology | Punnett square, cell-cycle process diagram, data table | 2 |
| `l1-long-answer` | Long answers | Six parts plus a 15-line derivation across page boundaries; page numbering and footer | 3 |
| `t1-typography` | Typography | Headings, source labels, notice block, transcript with an uncertain line, a very long word | 1 |
| `t2-fallbacks` | Typography | Unsupported notation shown as written; a rejected figure with its reasons | 1 |
| `m3-dense` (P1e) | Mathematics | Matrices with fractions, determinant, piecewise function, nested fractions, scientific notation in text and maths | 1 |
| `m4-long-derivation` (P1e) | Long answers | 34-line aligned derivation across a page break; no line split | 2 |
| `s1-guided-tutoring` (P1e) | Tutoring | Hint mode through the **real** study policy and composer; the answer is withheld | 1 |
| `s2-check-my-work` (P1e) | Tutoring | Check-my-work feedback; the corrected final value is withheld | 1 |
| `s3-practice-paper` (P1e) | Tutoring | Six numbered prompts; the answer key is a separate document | 1 |
| `b2-dihybrid` (P1e) | Biology | 4 × 4 dihybrid Punnett square; six-step protein-synthesis process | 2 |
| `x1-overflow` (P1e) | Stress | 300-character token, unbreakable product, wide table, 24-row table | 2 |

The definitions live in `tests/fixtures/compose/physicalPack.ts`. Each item carries its own yes/no checklist.

## Producing the pack

```bash
node tests/fixtures/compose/writePhysicalPack.ts <output-directory>
```

The script writes one PDF per item and a `CHECKLIST.md`. It refuses to overwrite existing pack files and writes nowhere else. Loading the PDFs onto the tablet is Agent 1's step, by the approved route; it is not part of this script.

## Automated evidence (cloud)

`tests/unit/compose/physicalPack.test.ts` checks the following:

- every required area is covered;
- each PDF is valid, is byte-identical on re-render, and has the expected page count and "Page 1 of N";
- every figure validates, except the one in `t2-fallbacks` that is meant to be rejected.

Every page was also rasterized with poppler (splash) at 60–90 dpi and inspected. Two problems were found and fixed:

- **Unknown commands lost their braces:** `\overbrace{a+b}` rendered as "\overbracea + b". Braced arguments of an unknown command now keep visible braces (`mathLayout.ts`, tested).
- **Derivation fixture:** the first line was missing its alignment point, so it was not aligned. Corrected in the fixture.

Minor observations, which are not defects but should be confirmed on the device:

- In `g1`, the "P (1, 1)" and "Q" mark labels sit close to the curves.
- In `l1`, a part's paragraph and its maths line can fall on different pages; headings are kept with the following lines.

### P1e: measured checks (no viewer needed)

`tests/fixtures/compose/pdfInspect.ts` reads the renderer's uncompressed content streams. It tracks the text line matrix, `cm` transforms and the renderer's own width tables. Its extents agree with poppler's `pdftotext -bbox` (for example, m2's rightmost ink is 367.6 pt in both).

For **every** pack item, `tests/unit/compose/physicalPack.test.ts` asserts:
- all ink is at least 20 pt inside the page on every side, which proves no clipping and no overflow;
- only DeviceGray operators are used;
- there are no invalid operators;
- the page count is as expected.

With `pdftotext` (skipped when absent), it also asserts:
- the tutoring pages never extract the withheld `x = 9`;
- the long derivation extracts completely across two pages;
- the practice paper extracts Questions 1–6 and the separate-answer-key notice.

### P1e: overlay primitives (Agent 11 handoff)

`src/output/compose/pdf/overlay.ts` is **experimental** and is not wired to delivery or uploads. It draws Agent 11's annotated-copy layouts:
- rect, line and single-line text in points with a top-left origin;
- per-page sizes (rM2, Paper Pro, A4);
- the proposed style token: generated content in gray 0.35 with dashed frames, handwriting placeholders in gray 0.75;
- `measureText`, using real font metrics in place of the 0.52 × size estimate.

Geometry outside the page is **refused** (RangeError), never clipped. **Not provided:** importing the original page as a background. That is an XObject or image capability and needs owner approval, as Agent 11 §3 says.

## On the device (Agent 1 / owner)

For each item, go through its checklist and record pass or fail with a photo of any failure. Also record:

1. the page count shown by the tablet, if it differs from the table above;
2. whether Δ appears everywhere as a triangle;
3. whether text selection or search finds "Δ", "α" and ordinary words. This is a record only: no copy-and-paste behaviour is claimed (see `PDF-RENDERING.md`);
4. readability of 70% scripts and 60%-scaled lines at the tablet's contrast.

Report failures to Agent 2 with the item id and checklist line.

**Not claimed:** device rendering quality, universal text extraction, or handwriting accuracy. This pack only makes the device check repeatable.

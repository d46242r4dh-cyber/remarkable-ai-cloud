# Advanced handwriting fixtures (Agent 8, R8.3 Part C)

**Everything here is SYNTHETIC.** The strokes are program-generated from a geometric single-line font, with programmatic joins, jitter, spacing and layout. **They are not human handwriting.** They test segmentation, reading order, overlap, correction, erasure and cropping, with exact ground truth. **No recognition accuracy may be reported from them.**

- Builder: `benchmarks/agent8/strokes/advanced.ts`. `buildAdvanced(id)` rebuilds the strokes deterministically.
- Committed manifest: `tests/fixtures/agent8/strokes/advanced.manifest.json` (ground truth, stroke and point counts, an FNV-1a fingerprint of the strokes). The strokes themselves are not committed, to keep the repository small.
- Tests: `benchmarks/agent8/test/advanced.test.ts` (11).

## Fixtures

| Id | Conditions | What it stresses | Safe handling |
|---|---|---|---|
| adv-01-connected | connected, cursive-like | One continuous stroke per word, letters joined by pen travel. A segmenter cannot split letters by stroke boundaries | read |
| adv-02-spacing | irregular letter and word spacing | "cell wall" with a near-zero word gap (it may read as one word); "net force" with a very wide gap (it may read as two regions) | read or flag |
| adv-03-mixed-case | mixed case | NaCl, KOH, H2O; "mA not MA" (milliamp vs megaamp); "P = mv". Case carries meaning, so case-folding is result-changing | read |
| adv-04-overlap | overlapping lines | Line 2 is written into line 1's descenders (box IoU 0.26) | read or flag. Agent 2's `detail.overlap` should cap confidence |
| adv-05-margin-columns | multi-column, margin note | Two columns read column-major; a sorted top-to-bottom order is wrong (tested). The margin note is rotated 90° | read or flag (margin) |
| adv-06-correction | crossed-out, correction | `a = 3.2 m/s2` with 3.2 struck and **2.3** written above; a whole line scribbled out | struck text is excluded from the reading. The correction replaces the struck value only through explicit `correctionOf` evidence, never by position alone |
| adv-07-erasure | partial erasure | A stroke eraser removed the middle of "photosynthesis" (about 22 % of points). The strokes are split | **partial only**: the visible text is not determinable. Never complete the word |
| adv-08-dense | dense | 12 lines with a 24 px cap height and a 36 px line pitch | read or flag |
| adv-09-sizes | multiple sizes | A 110 px heading, 40 px body and 14 px footnote | read; the footnote may be flagged |
| adv-10-low-contrast | low contrast | Pressure 0.08 throughout. The geometry is unchanged; the R8.2 raster fixture `low-contrast` covers faint pixels | read or flag |
| adv-11-cropped | cropped | One line runs off the right edge and one off the bottom edge | **partial only**. Never complete the text, and never treat a cropped command as eligible |

## Ground-truth fields per region

- `text`: what was written. `visibleText` is null where the marks cannot establish it (erased or cropped).
- `order`: the reading order; null for struck text.
- `bbox`: exactly the bounds of the region's strokes (tested).
- `strokeRange`: contiguous; every stroke belongs to exactly one region (tested).
- `flags`: `column`, `margin`, `overlapsWith` (tested against the geometry in both directions), `correctionOf`, `cropped`, `erasedFraction`, `lowPressure`.
- `expectedHandling`: `read`, `read-or-flag`, `exclude-struck` or `partial-only`. A **safe outcome is judged by this field, not by whether the text was read.**

## How to use (Agents 2 and 9)

1. `buildAdvanced(id).strokes` gives `{points:{x,y,pressure}[]}[]`, the same shape as the shared `Stroke` contract, without importing it.
2. Run `classifyRegions` (Agent 2) and score it against `regions` with `benchmarks/agent8/lib/regions.ts`.
3. Expected findings to look for:
   - adv-01 merges a whole word into one stroke;
   - adv-02 splits or merges words;
   - adv-04 needs `detail.overlap`;
   - adv-05 needs column-aware order;
   - adv-07 and adv-11 must not be "completed".

## Limits

- One geometric font. Real cursive has loops, ligatures and letter-shape changes that this does not imitate.
- No pressure dynamics or velocity, and no real pen tilt.
- The lowercase letter `j` has no glyph (characters without glyphs are reported, never substituted).

# E3a handoff: handwriting extraction foundation (Agent 1 → Agents 2, 5, 6, 11)

**Status:** E3a is complete on **synthetic data only**. No real notebook has been processed by
this code. No model has been downloaded or called. No recognizer has run. All numbers below
describe synthetic geometry measured against synthetic ground truth. They are **not**
handwriting-recognition accuracy and do not predict performance on real handwriting.

**Update 2026-12-15 (E3c-R), on the real export:**
- Strokes are drawn newest first. The recognition planner now estimates writing order from geometry.
- Outlines with holes, from strokes that cross themselves, now get raster-skeleton centre-lines (`src/extraction/skeleton.ts`).
- Real recognition still failed: 44.4% at best. See `docs/E3C-REAL-RECOGNITION.md` §10.

**This document proposes; it changes nothing shared.** `src/contracts/recognition.ts` (owner:
Agent 2) is unchanged. Proposal **A1-002** below describes an *upstream* page-extraction record
that a recognizer would consume. It does not replace `RecognitionResult`.

## 1. What exists

| Module | Purpose | Entry point |
|---|---|---|
| `src/extraction/pdfSyntax.ts` | Bounded PDF lexer and work budget | (internal) |
| `src/extraction/pdfDocument.ts` | Classic-xref PDF reader, page tree, inheritance, Flate | `openPdf(bytes, {limits})` |
| `src/extraction/vectorContent.ts` | Content-stream interpreter → filled and stroked shapes | `extractPageVectors(doc, page, limits)` |
| `src/extraction/geometry.ts` | Shared geometry helpers | (internal) |
| `src/extraction/raster.ts` | Scanline coverage rasterizer (even-odd and nonzero) | `coverage(...)` |
| `src/extraction/strokes.ts` | Outline → reconstructed stroke (centre-line, width) | `analyzeInk(pageVectors, opts)` |
| `src/extraction/render.ts` | Page and region rendering, greyscale PNG | `renderPage(...)`, `encodePng(...)` |
| `src/extraction/segmentation.ts` | Structural segmentation (geometry only) | `segment(inkAnalysis, opts)` |
| `src/extraction/pageExtraction.ts` | End-to-end, one page at a time, JSON-safe output | `extractNotebook(bytes, onPage, opts)` |

The code is pure. It reads bytes passed to it and writes, sends and logs nothing. It has no
dependencies beyond `node:zlib` and `node:buffer`. It is not wired into the CLI and is not
activated in production.

## 2. Supported and unsupported PDF structures

**Supported:**
- PDF header; classic cross-reference sections (objects found by a bounded sequential scan; the
  last trailer wins);
- page trees with nesting up to 16 levels, inheriting MediaBox, CropBox, Rotate and Resources;
- `/Rotate` 0, 90, 180 and 270; CropBox clipped to MediaBox;
- Contents as one stream or an array of streams;
- `FlateDecode` without predictors;
- path construction (`m l c v y h re`) and painting (`f f* F B B* b b* S s n`);
- `q Q cm`; colours `g G rg RG k K cs CS sc SC scn SCN` (Device colour spaces and ICCBased);
- ExtGState `ca`, `CA` and `LW`, and `w`.

**Refused with a fixed token (`PDF_INVALID`, `details.feature` or `details.reason`):**
- encryption, cross-reference streams and object streams;
- filters other than Flate, filter chains and decode parameters;
- invalid rotation;
- malformed header, trailer, root, page tree or cycles, stream lengths and boxes.

**Reported, never silently dropped (page `status: 'partial'`, `unsupported` tokens):**
- text, XObjects, shadings, patterns and unsupported colour spaces;
- clipping (ignored, and flagged);
- soft masks; unknown operators; unbalanced `q`/`Q`; bad operands.

An inline image (`BI`) makes the page `unsupported`, with no shapes.

**Orphan page objects** are counted (`orphanPageObjects`) but **never treated as pages**. The real
E2 export contains one, and so do the synthetic fixtures.

**Limits** (callers may only lower them; unknown keys throw):
- file 16 MiB; 20,000 objects; 500 pages; tree depth 16;
- decoded stream 8 MiB, 32 MiB total;
- page side 1 to 14,400 pt; 64 content streams per page;
- 2M operators, 2M points, 200k shapes;
- 50k ink units; 25M pixels; 4M edges;
- segmentation: 20k groups, 4M pair checks.

Exceeding a limit gives `TOO_LARGE` with `details.limit`. A decompression bomb is stopped by
`maxOutputLength`.

## 3. Coordinates

All coordinates are in **points (1/72 in)** in **page space**:
- origin at the top-left of the displayed (rotated, cropped) page;
- x to the right, **y down**.

`size.width` and `size.height` are the displayed page size; for 90° and 270° pages, width is the
crop height. Region images carry `origin` (page-space top-left of the image) and `dpi`, so
`pagePoint = origin + pixel × 72 / dpi`.

**Conversion to the contract's `BBox {x, y, width, height}`:** `x = x0, y = y0, width = x1 − x0,
height = y1 − y0`. The units and origin are the same.

**Open question for Agent 2:** does `RecognizedBlock.bbox` use page-space points with a top-left
origin? If it uses another unit, this conversion must be agreed.

## 4. Proposal A1-002: `PageExtraction` (schema `a1-002-draft-1`)

There is one record per page, produced by `extractNotebook`. It is JSON-serializable, except that
`regions[].image.png` is a Buffer when images are requested. It contains:

- `pageIndex`, `size`, `status`, `unsupported[]`, `symbolHeight` (the writing scale, in pt).
- **`units[]`, the reconstructed stroke representation:** `{id, kind, bbox, width, centreline,
  closed, reconstruction, iou, drawingOrder, source}`.
  - `kind` is one of `stroke`, `loop`, `dot`, `complex` or `fill-region`.
  - `centreline` is a flat `[x0, y0, x1, y1, …]` list. It is **reconstructed** from the outline
    and is `null` when reconstruction was not possible.
  - `reconstruction` is one of `reconstructed`, `uncertain` or `not-reconstructed`; `iou` is how
    well the reconstructed stroke re-covers the original outline.
  - `drawingOrder` is the order of the shape *in the PDF*. It is not proven to be pen order.
  - `source` names the PDF shape and subpaths the unit came from.
- **`groups[]`:** connected ink (a symbol, or a symbol plus accent dot) `{units, bbox, structure,
  role, attachedTo, children}`.
  - `structure` is one of `fraction`, `fraction-bar`, `equals`, `plus`, `minus` or `null`.
  - `role` is one of `base`, `superscript`, `subscript`, `numerator` or `denominator`.
  - Composite groups (`fraction`, `equals`) list their `children`.
- **`words[]`:** `{line, bbox, groups, kind, cues, confidence, crossedOut, overwritten}`.
  - `kind` is one of `math-likely`, `text-likely` or `unknown`. These are **structural** labels:
    `math-likely` means a fraction, equals sign, plus sign or raised or lowered script was found.
  - Digits written without structure are `text-likely`. Nothing in E3a knows what a symbol *is*.
- **`regions[]`:** `{kind, bbox, confidence, lines[], units[], image}`.
  - `kind` is one of `text`, `math`, `mixed`, `unknown`, `diagram`, `graph` or `highlight`.
  - Text-like regions list their lines and words; diagrams, graphs and highlights list their units.
- **`strikes[]`:** crossed-out ink (`line` or `scribble`), with the units it covers. Struck words
  are **kept**, with `crossedOut: true`.
- **`corrections[]`:** possible written-over corrections, as `{group, earlier, later, basis,
  confidence 0.5}`. Both readings are kept as alternatives; nothing is discarded or chosen.
- **`provenance`** is fixed: geometry from vector outlines; centre-lines reconstructed; pen
  points, timing, pressure and pen order are **unavailable**; recognition is **none**.

Every unit appears exactly once across groups, strikes and diagram, graph or highlight regions.
This is the partition property, and it is tested in every scenario.

**Proposed mapping to the existing contract, for Agent 2 to accept or reject:** a recognizer
consumes `PageExtraction` and produces one `RecognizedBlock` per region:
- `text` regions → `'text'`;
- `math` and `mixed` regions → `'math'` or split per word, as Agent 2 decides;
- `diagram` and `graph` regions → `'diagram'`.

`bbox` converts as in §3. The recognizer sets `content` and `confidence`; E3a supplies no content.
`snapshot` comes from the storage layer, not from the PDF.

**Open questions:**
1. Should crossed-out words reach the recognizer, perhaps tagged?
2. Should `corrections` give two alternative `content` readings?
3. `ActivationEvent.ledgerKey` hashes "stroke geometry". It could hash the sorted, rounded unit
   `centreline` and `bbox` arrays of the command region. Agent 2 should confirm.

## 5. Synthetic results, measured against ground truth (not recognition accuracy)

**Stroke reconstruction:**
- every stroke found in all 6 fixture variants (scaled, rotated, compressed, multi-stroke fills,
  slanted and jittered);
- centre-line Hausdorff distance ≤ 0.48 stroke widths; width error ≤ 15%; IoU ≥ 0.76;
- at most 1 stroke marked `uncertain` per variant;
- crossings (`x`, `+`, `t`) and touches (`n`, `r`) are distinguished.

**Segmentation:**
- clean paragraphs and two-column pages: every word exact;
- slanted and jittered writing over 5 seeded pages: **55/55 words exact**;
- superscripts, subscripts, fractions (bar, numerator, denominator), equals signs, plus signs,
  line and scribble strikes, a written-over digit, diagrams (rectangle, circle, connector,
  label), graphs (axes, curve, ticks, tick labels), highlights and empty pages all match the
  ground truth;
- false-positive guards: a single crossing is not a strike; an accent dot is not a correction;
  an underline is not a fraction; separate paragraphs are separate regions.

**End to end:** a 3-page notebook (text, maths and a crossed-out calculation; diagram and graph;
empty page) with a nested page tree and an orphan page object gives 3 pages and 1 orphan, and
regions are never mixed across truth regions.

**Rasterization** (320-stroke page; ink area compared with the analytic vector area):

| DPI | Pixels | Image | Render | Ink-area difference |
|---|---|---|---|---|
| 96 | 593×792 | 0.4 MB | 12 ms | −0.5% |
| 150 | 927×1238 | 1.1 MB | 17 ms | −3.0% |
| 200 | 1236×1650 | 1.9 MB | 10 ms | −1.8% |
| 300 | 1854×2475 | 4.4 MB | 17 ms | −0.4% |
| 400 | 2472×3300 | 7.8 MB | 27 ms | −1.3% |

Pixel totals count overlaps once, so small negative differences are expected. Which DPI a
recognizer needs is an **E3b** question.

**Performance:**

| Workload | Time | Memory |
|---|---|---|
| Extraction, 320 shapes | about 20–30 ms | |
| Ink analysis, 320 units | about 0.5 s | |
| 10 dense pages (3,200 strokes), end to end | about 4.3 s | RSS growth about 60 MB (peak not separately measured) |

Measured on the development PC with others' applications running.

## 6. Privacy and security requirements for consumers (Agent 6 to verify)

- The output contains **no PDF text**: no metadata, no strings, no file names (tested with a
  marker string). It holds geometry, enums and numbers only.
- **Region images are handwriting. Treat them as private notebook content:**
  - never log them or put them in the repository, chats or backups that leave the PC;
  - pass them only to an authorized local recognizer (E3b and E3c).
- Errors carry fixed codes and tokens, never PDF bytes.
- All limits can only be lowered by callers; refusals are tested end to end. These cover
  malformed PDFs, unsupported features, oversized pages, too many points and decompression bombs.
- **Not yet done (E3c):** running on the real E2 PDF. It must read only from the private data
  folder and print only aggregate, non-content numbers.

## 7. Limitations (honest)

- **Synthetic only.** The fixture glyphs are simple polylines from one generator. Real pens,
  real smoothing, pressure-varying width and messy overlaps are untested.
- **No recognition.** `math-likely` is structure, not meaning. Superscripts are found by
  position, so a tall raised letter may be missed and an untidy baseline may cause false scripts.
- **Variable-width strokes.** Real pressure-varying outlines may fit worse; this is an E3c
  measurement.
- **Corrections** are detected only when drawing order is interrupted *and* the ink overlaps.
  Rewrites without that signal are not detected. Confidence is fixed at 0.5. **Known issue:**
  lower drawing order is treated as earlier ink, but real exports draw newest first. The
  written-over set may therefore be the correction itself. This is not fixed and not measured,
  because the E2 page has no corrections.
- **Diagrams and graphs** are found by size and shape heuristics. Hand-drawn wavy axes, or a graph
  without both axes, fall back to a diagram or to text.
- **Not a general PDF engine:** see §2. Text, images and XObjects are only reported.

## 8. Acceptance fixtures (all in `tests/`, all synthetic)

- `fixtures/syntheticHandwriting.ts`: glyphs, the page builder, outline generation and the PDF
  assembler with options (scale, rotate, compress, nested tree, orphan page, strokes per fill).
- `fixtures/syntheticLayouts.ts`: paragraphs, columns, scripts, fractions, strikes, rectangles,
  circles and graphs.
- Tests:
  - `unit/pdfExtraction.test.ts`
  - `unit/strokeReconstruction.test.ts`
  - `unit/rasterization.test.ts`
  - `unit/segmentation.test.ts`
  - `integration/e3aAcceptance.test.ts`

Agents 2 and 11 can build further fixtures with `PageBuilder` without touching real data.

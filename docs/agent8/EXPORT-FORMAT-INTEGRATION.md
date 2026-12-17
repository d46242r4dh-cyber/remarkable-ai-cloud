# Export-format integration preparation (Agent 8, R8.3 Part I)

**Status:** synthetic design and a test harness. **Agent 8 does not know the real export format and does not assume one.** No real notebook, identifier or export was requested, received or read. Every PDF used here is built **in memory** by the tests (`benchmarks/agent8/export/syntheticPdf.ts`) and contains invented strokes, rectangles, a 2×2 grey image and the word "SYNTHETIC". No PDF is committed.

## 1. Coordination with Agent 1 (read-only, `agent1/b1-b2-preparation` at `be2bd55`)

- **E2** (docs/E2-PROCEDURE.md) is *prepared, not authorized*. It downloads one synthetic test notebook (`E2 Test` in `Bridge Test`) through the experiment path, with a 6-request budget. Results are recorded in Agent 1's private `local\` folder only.
- Agent 1's `src/export/pdfFormat.ts` checks the header, size, `%%EOF`, `startxref` and the xref target. Page counting, full parsing and rendered verification are **deferred** (C-18).
- **What Agent 8 asks of Agent 1 after E2, if the owner agrees:** run `inspectPdf` (this directory; pure, bounded, no rendering) on the E2 file **locally**, and share only the resulting `PdfObservation`. That object holds:
  - version, byte count, page count, declared count;
  - per page: class, MediaBox size in points, /Rotate, operator **counts** (text, path, paint, image, inline image) and fixed problem codes.

  The object contains **no strings from the document** (tested: the font name, resource names and text never appear in it). No identifiers, names, titles or content are needed.

## 2. Inspector (`benchmarks/agent8/export/pdfInspect.ts`)

| Property | How |
|---|---|
| Bounded | Inputs over 50 MB refused before parsing; ≤ 20,000 objects; ≤ 2,000 pages; page-tree depth ≤ 32; inflated stream ≤ 16 MB (`zlib.inflateSync` with `maxOutputLength`); ≤ 2 M operators per page |
| No rendering or execution | Images are never decoded; only the image XObject *subtype* and the `Do` operator are counted. JavaScript, forms and annotations are ignored |
| Tolerant | Malformed input returns problem codes, never an exception. A truncation sweep (every 37 bytes) is tested |
| Inheritance | `/MediaBox`, `/Rotate` and `/Resources` are inherited through the page tree |
| Cycle-safe | A visited set gives `page-tree-cycle` |
| Filters | None or FlateDecode. Anything else gives `unsupported-filter`; the page is `unreadable` |

**Page classes:** `vector-only` (path construction plus painting), `raster-only` (image XObject or inline image), `text-only` (text-showing operators only), `mixed`, `empty`, `unreadable`.

**Problem codes:** `not-a-pdf`, `too-large`, `no-catalog`, `no-page-tree`, `page-tree-cycle`, `page-tree-too-deep`, `too-many-pages`, `missing-object`, `count-mismatch`, `missing-mediabox`, `invalid-mediabox`, `invalid-rotate`, `missing-contents`, `unsupported-filter`, `inflate-failed`, `stream-truncated`, `too-many-objects`, `ops-truncated`, `encrypted`.

## 3. Routing design (`benchmarks/agent8/export/route.ts`)

| Observed page | Route | Commands eligible? | Rationale |
|---|---|---|---|
| vector-only | `strokes-from-vector`: reconstruct strokes from paths, then the stroke recognizers (Agent 2's `classifyRegions`) | yes, if the frame is known | Preferred: keeps stroke identity and order *if* the paths are pen strokes (to be confirmed by E2) |
| raster-only | `raster-ocr` | yes, if the frame is known | Image recognizers only; preprocessing rules apply (PREPROCESSING-SAFETY) |
| mixed (paths + image) | `vector-and-raster` | if the frame is known and unrotated | Each region carries its provenance |
| text-only | `blank` with `textLayer: 'present-not-ink'` | **never** | Selectable text is not ink. It maps to `source: 'embedded-pdf-text'` in the command-security dataset, which can never activate |
| any page with a text layer | text is recorded as not-ink | text never | Same rule. A template's printed "ANSWER" is not a command |
| /Rotate ≠ 0 | normal route; `undoRotate` recorded | **no** (conservative) | Content coordinates are in the MediaBox frame. How the device encodes orientation is unknown until E2 |
| unexpected aspect ratio (> 1 % from 1404:1872) | normal route; `scale: null`, flag | **no** | Coordinates cannot be mapped to the page frame with confidence |
| unreadable, missing MediaBox, invalid /Rotate, any page problem | `fail-closed` | no | Page coverage FAILED, so the document coverage is incomplete |
| page-count mismatch (expected, declared, tree) | — | no | Document coverage incomplete (`coverageAllows` blocks ANSWER and UNLOCK; LOCK is never blocked) |

## 4. Synthetic scenarios covered (tests: `benchmarks/agent8/test/export.test.ts`, 12)

- raster-only, vector, selectable-text, mixed and empty pages;
- inline images; FlateDecode;
- multi-page (120 pages);
- rotated pages (inherited, negative, invalid);
- MediaBox inherited, unexpected (US Letter), invalid or not an array;
- malformed input: not a PDF, count mismatch, broken kid reference, cycle, missing contents, unsupported filter, corrupt deflate, truncation sweep, size cap;
- document-level fail-closed.

Mutation checks: making rotated pages eligible, treating a text layer as ink, or ignoring page problems each fails a test.

## 5. Open questions that only an authorized E2 observation can answer
1. Are notebook pages exported as vector paths, raster images, or both? And with what MediaBox size?
2. Are pen strokes one path each, and in drawing order? This decides whether stroke identity can be reconstructed.
3. Does the export add a text layer (titles, templates, page numbers)?
4. How are landscape pages and rotated notebooks encoded: `/Rotate`, a transformed content stream, or a swapped MediaBox?
5. How are templates (lines, grids) drawn? As paths indistinguishable from ink would be a serious risk for vector routing. The raster equivalent is in PREPROCESSING-SAFETY.

Until these are answered, every route above stays a design. The conservative command-eligibility rules apply.

## 6. R8.4: physical export evidence from E2 (Agent 1, checkpoint `000d61e`)

### 6.1 What is verified (one synthetic one-page notebook only)

Agent 1 reported the following, and the owner confirmed the visual match. Agent 8 has **not** seen the PDF, its checksum, identifiers or contents, and has not asked for them.

| Fact | E2 value | Answers §5 question |
|---|---|---|
| Format | PDF 1.7 | — |
| Pages | 1 actual page, 445 × 594 pt | Q1 (size). The aspect ratio is 0.7492, within 0.11 % of 1404/1872, so the routing scale is 1404/445 ≈ 3.155 |
| Ink | Vector handwriting **outlines**: 80 traced paths, 1,227 straight segments, 33 filled shapes. Agent 1's E3 plan adds: even-odd fill (`f*`), `m`/`l` only, one colour group per shape | Q1 (vector). Q2 only in part: a filled shape is an outline, not a pen trajectory |
| Images | None | Q1 (no raster) |
| Fonts or selectable text | None | Q3 for this notebook: no text layer |
| Pen timing, pressure, stroke order | **Unavailable** | Q2: original pen data cannot be recovered |
| Extra objects | One orphaned page object outside the page tree (100 × 100, per E3-PLAN §1) | New: a parser must walk `/Root → /Pages → /Kids` and must never count objects by type |
| Integrity | Snapshot integrity, private storage, recovery restore passed; Agent 1 suite 812/812 | — |

**Still unanswered:**
- Q4, rotation and landscape;
- Q5, templates;
- multi-page notebooks;
- other notebook types (template backgrounds, layers, highlighters, erased strokes, other pens);
- imported PDFs and annotated documents;
- other firmware versions.

None of these is assumed to look like E2.

### 6.2 What changed in the Agent 8 inspector and router

| Change | File | Test (`export.test.ts`) |
|---|---|---|
| Per-page path detail as counts: subpaths, line segments, curves, rectangles, fills, even-odd fills, strokes | `pdfInspect.ts`, `PathShape` | "R8.4 E2 profile" |
| Document counts: orphaned `/Page` objects (never counted as pages), font objects, image objects | `pdfInspect.ts` | "R8.4 E2 profile", "stays sanitized" |
| `E2_EVIDENCE` record and `matchesE2Structure(page)`. A page matches only if it is vector-only, filled outlines with straight segments, has no curves, rectangles, stroked paths, text or images, is 445 × 594 ± 0.5 pt and has rotation 0. Path **counts** are content and are deliberately not compared | `route.ts` | "R8.4 E2 profile" |
| `PageRoute.structure`: `matches-e2` or `unverified`. **ANSWER/UNLOCK eligibility now also requires `matches-e2`.** An unverified page is still recognized, and a LOCK AI found there is still honoured by activation policy | `route.ts` | "structures NOT covered by E2" (curves, stroked paths, text layer, raster, other size, rotated) |
| `DocumentRoute.unverified`: multi-page export, another PDF version, fonts or images present, or a page structure that differs | `route.ts` | "multi-page export" |
| Builder options: E2 page size, an orphan page, no font or image objects, and `filledOutlineContent` (invented polygons) | `syntheticPdf.ts` | all of the above |

**Behaviour change from R8.3:** the earlier routing test expected stroked-vector and raster pages at the R8.3 test size to be command-eligible. They are now `unverified` and not eligible. This is deliberate: E2 verified one structure, and every other structure waits for its own physical evidence.

### 6.3 Integration requirements (for Agents 1, 2 and 5; proposals, not contract changes)

1. **Provenance on every recognized region:**
   - `geometry: 'reconstructed-from-outline'`;
   - `penPoints`, `timing`, `pressure` and `penOrder` are all `'unavailable'`.

   Agent 1's `InkUnit.provenance` already carries exactly this. No consumer may treat drawing order as pen order.
2. **The page-structure verdict travels with the page:**
   - `matches-e2` or `unverified`, and the document's `unverified` list.
   - Activation (Agent 2) should require `matches-e2` for ANSWER and UNLOCK until further structures are verified, and never for LOCK.
3. **Count the page tree, never page-typed objects.** The orphan object is expected. A difference between the `/Count` value and the page tree still fails coverage.
4. **Text layers are never ink.** E2 had none. An imported or annotated PDF that has one is routed with `textLayer: 'present-not-ink'`, and its text can never carry a command (§H tests in `commandTemporal`).
5. **Recognition input:**
   - The preferred route for E2-structure pages is `strokes-from-vector`: reconstruct centre-lines from the outlines (Agent 1's E3a), then a stroke recognizer.
   - The alternative is rasterizing the outlines for image recognizers (§E: RASTERIZATION-ACCEPTANCE).
   - Both routes are approximations of the pen. The vector-evaluation metrics (VECTOR-HANDWRITING-EVALUATION) measure how close they are on synthetic ground truth only.
6. **Nothing private leaves the PC.** Only sanitized `PdfObservation` counts may be shared, never the PDF, its checksum, identifiers or contents.

### 6.4 Avoiding a competing extractor

Agent 1 now owns a bounded PDF parser and vector extractor (`src/extraction/pdfDocument.ts`, `vectorContent.ts`, `strokes.ts` at `8ba73ce`). Agent 8's inspector stays an **evaluation tool**: it counts structure so that routes can be designed and tested. It does not extract geometry for recognition, and it is not proposed for production.

# E3: handwriting extraction and recognition feasibility plan (PLANNING ONLY)

**Owner:** Agent 1. **Status:** plan, 2026-12-14. **Update 2026-12-14:** E3a was authorized and is complete on synthetic data only; see `docs/E3A-HANDOFF.md`. **Update 2026-12-15:** E3b is complete on synthetic data only; see `docs/E3B-RECOGNITION.md`. **Update 2026-12-15 (E3c, E3c-R):** on the one real E2 page, recognition **failed** owner verification: 3.7% character accuracy, 0% words, 0 of 3 lines exact. The E3c-R investigation found the cause: the PDF export carries filled outlines, not pen strokes. After its fixes, the best result is 44.4%, far below the 90% target. See `docs/E3C-REAL-RECOGNITION.md` §10. **E3e** (native pen strokes from the tablet) is now the owner's priority. E3d remains unimplemented and unauthorized. Apart from E3a, E3b, E3c and E3c-R, nothing in this plan is implemented or authorized. E3a to E3d need **no tablet contact**: they work only on PDFs already stored locally. E3e needs tablet contact, and only with the owner's explicit approval.

Each phase below needs its own authorization. Until then:
- no dependencies are installed, no models downloaded and no recognition run;
- Ollama is not launched;
- production export stays inactive;
- no shared contract changes.

## 1. Starting point (E2 evidence; local analysis)

- The E2 PDF is PDF 1.7 with one page of 445 x 594 pt. It has no images, no fonts and **no text layer**.
- Handwriting is drawn as **filled outline polygons**:
  - even-odd fill (`f*`);
  - straight segments only (`m`/`l`, no curves);
  - one colour group per stroke (`q` / `RG` / `rg` / ... / `Q`).
- The sample had 80 subpaths, 1,227 segments and 33 filled shapes.
- There is one unreferenced 100 x 100 page object outside the page tree. Any parser must walk `/Root -> /Pages -> /Kids`.
- What is missing: stroke order is only partly implied by drawing order, and there is no timing or pressure. E3c-R measured on the real export that strokes are drawn **newest first**, and that a stroke crossing itself becomes one outline with holes. The pen's path is lost.
- Consequence: text extraction yields nothing. Recognition must work either on a **rendered image** (offline recognition) or on **strokes reconstructed from the outlines** (online-style recognition).

Physically verified so far: one small one-page notebook. Multi-page notebooks, pens other than the default, highlighters, erased strokes, layers and templates are **unknown**. Synthetic fixtures model only the structure observed.

## 2. Capabilities already on this PC (read-only inventory, 2026-12-14)

Nothing was installed or launched to collect this.

| Capability | Status | Notes |
|---|---|---|
| PDF rendering, `Windows.Data.Pdf` (WinRT) | Built in, reachable from Windows PowerShell 5.1 | Renders a page to a bitmap at a chosen size. No install. |
| Printed-text OCR, `Windows.Media.Ocr` | Built in; languages en-GB, en-US | Designed for printed text. Handwriting accuracy expected to be low (to be measured). |
| Handwriting recognition from strokes, `InkRecognizerContainer` | Built in; English (US, UK, IN, AU, CA) recognizers | Needs **strokes** (point sequences), so it depends on reconstructing strokes from the outlines (section 5). Math is not expected. |
| Ollama | Installed, **not launched** | Only model present: a 1.5B **text-only** model. No vision model. |
| Python | Not installed | Excludes Python-based recognizers without a new dependency. |
| Hardware | 6-core CPU; ~7.7 GB RAM (usually 0.6-0.9 GB available); discrete GPU with 4 GB VRAM; >300 GB free disk | RAM is the binding constraint (section 8). |

## 3. Phases and their gates

| Phase | Content | New dependencies | Data | Gate |
|---|---|---|---|---|
| **E3a** | Pure TypeScript: PDF page-tree and content parser (Flate via `node:zlib`), vector-shape analysis, own even-odd rasterizer, stroke reconstruction, synthetic fixtures and metrics | None | Synthetic only | Software authorization |
| **E3b** | Built-in Windows rendering, OCR and ink recognition through a fixed PowerShell script (the same pattern as the route and storage queries) | None (OS components) | Synthetic only | Separate authorization ("execute recognition", synthetic) |
| **E3c** | The same pipeline on the **real E2 PDF**, locally. Results stay in private local storage beside the data folder (see `docs/E3C-REAL-RECOGNITION.md`). | None | The one real snapshot | Separate authorization |
| **E3c-R** | Investigation of the E3c failure: scoring check, raster-skeleton reconstruction, writing-order estimate, image OCR comparison | None | The one real snapshot and the owner's transcription | Done (owner authorization) |
| **E3e** | Native pen strokes for the same E2 test notebook (`.rm` pages of an `.rmdoc`) through the USB web interface, then Windows ink on the true strokes | None | One native download of the E2 test notebook | Owner's explicit approval before any tablet contact. **Prepared 2026-12-15, not executed:** `docs/E3E-PROCEDURE.md` |
| **E3d** | Optional local model, for example a small vision model through Ollama, or an ONNX recognizer | **Yes** (model download, possibly a runtime) | Synthetic, then real | Separate authorization per model, after a RAM plan |

## 4. Local PDF rasterization and resolution comparison (E3a/E3b)

**Two independent renderers:**
1. **Own rasterizer (TypeScript, no dependencies):**
   - Scanline fill with the even-odd rule over the parsed polygons.
   - Applies the transformation matrix (`cm`), with a y-flip to image coordinates.
   - Output is 8-bit greyscale, with optional 4x4 supersampling for anti-aliasing.
   - Deterministic, so it can be unit-tested pixel by pixel.
2. **`Windows.Data.Pdf`:** the reference renderer, used to cross-check our parser and rasterizer. It should give the same ink coverage within a tolerance.

**Resolutions to compare:** 96, 150, 200, 300 and 400 dpi. At 300 dpi a page is ~1854 x 2475 px, about 4.6 MB in greyscale.

**Metrics for each resolution:**
- ink-pixel ratio, and agreement between the two renderers (IoU of ink masks);
- thinnest stroke width in pixels (sets the minimum usable dpi);
- recognition accuracy (CER) per recognizer (section 7);
- time and peak memory.

**Expected outcome (hypothesis to test):** 200-300 dpi is enough for OCR-style recognizers. Higher dpi mostly costs memory.

## 5. Vector-shape analysis and stroke reconstruction (E3a)

- **Parse:** for each filled shape, record its subpaths, bounding box, area (shoelace formula), perimeter, colour and drawing order.
- **Classify shapes:**
  - ink stroke: thin and elongated, area much smaller than perimeter x width;
  - dot or period;
  - large fill (highlighter or shading, by colour or opacity, still unverified);
  - template or background elements, if present.
- **Reconstruct a centre-line** for each ink outline. The outline usually runs along one side of the stroke and back along the other. Two methods:
  - (a) pair opposite boundary points by arc length from the two "end caps" (sharpest turns);
  - (b) as a fallback, a medial-axis approximation on a small local raster (thinning), then a polyline fit.
- **Quality checks:**
  - re-inflate the centre-line by the estimated width;
  - compare it with the original polygon (IoU);
  - flag shapes below the threshold as "unreconstructable" rather than guessing.
- **Output:** stroke sequences (point lists in page coordinates, in drawing order), the input that `InkRecognizerContainer` needs. This is the most promising handwriting route without new dependencies. **Feasibility is unproven**, and E3a measures it.

## 6. Segmentation (E3a)

1. **Lines:** project stroke bounding boxes on the y-axis and split at gaps; tolerate slant by working on stroke centroids.
2. **Words:** split on horizontal gaps larger than k x the median gap within each line; k is calibrated on synthetic data.
3. **Regions:** separate text lines from drawings and diagrams (large or long strokes, low density) and from mathematical expressions (section 7). Mixed regions are marked uncertain.
4. Every segment keeps the shape indices it came from, so a result can always be traced back to its vectors. This also supports later "write back near this region" features (B3).

## 7. Mathematical symbol recognition and confidence

- **Built-in options:**
  - Windows OCR handles printed symbols only.
  - The ink recognizers are language recognizers. They may return `+ - = ( ) /` and digits, but not 2-D structure such as fractions, exponents or roots.
  - The legacy Windows math input recognizer is **not assumed** to exist on Windows 11. Checking for it is a read-only E3b task.
- **Local model options (E3d only, each a new dependency):**
  - Handwritten-math models trained on CROHME, which output LaTeX. They usually need Python and PyTorch or an ONNX export.
  - Small vision-language models that can transcribe images. They need several GB of memory (section 8).
- **Structure without a model (E3a, research):** a baseline that uses symbol bounding-box geometry (superscript or subscript offset, fraction bar = long horizontal stroke with content above and below) to produce a structural skeleton. Symbol labels come from a recognizer.
- **Confidence:**
  - Every result carries a per-segment confidence in [0, 1] and a source tag (`ocr` / `ink` / `model`).
  - The Windows recognizers return alternates. Confidence can come from agreement between alternates and recognizers (for example, ink and OCR giving the same text means high confidence).
  - Below a threshold (calibrated on synthetic data, default 0.6) a segment is returned as **uncertain**, with its region, never silently as text.
  - Mathematical results are always marked "needs review" until accuracy is measured.

## 8. Memory, GPU and storage

| Component | Expected peak | Fits within the 300 MB rule? |
|---|---|---|
| Own parser and rasterizer at 300 dpi (Node) | ~60-120 MB | Yes |
| PowerShell plus WinRT rendering, OCR and ink (child process) | ~100-200 MB (to be measured) | Yes, if the start check passes |
| Small vision model (~2-4 GB weights, quantized) | 2.5-5 GB RAM and/or VRAM | **No**, with 0.6-0.9 GB usually available. It would need other applications closed (not done by Agent 1) or GPU-only offload; not assumed. |
| Storage per page | PDF ~10 KB; 300-dpi PNG ~0.2-0.5 MB; results JSON < 50 KB | Yes |

- **Rules:**
  - Start only with at least 300 MB available, and stop below 300 MB.
  - Check memory before each phase run; process sequentially, one page at a time.
  - Remove temporary bitmaps after each page.
- **GPU:** the built-in components do not need it. Its 4 GB VRAM is a possible host for a small vision model in E3d, which needs a separate measurement plan.

## 9. Privacy-preserving processing

- **Inputs:** only snapshots in the private data folder (E3c) or synthetic fixtures (E3a/E3b). Nothing is copied into the repository, the scratchpad, chats or backups that leave the PC.
- **Outputs:** written under the private data folder, next to the snapshot (planned layout: `recognition/<run>/` with `result.json`, optional `page-<n>.png` and a manifest with the SHA-256 of the input), staged and published atomically like snapshots.
- **No network:**
  - Recognition code has no network access path and is not on the network policy.
  - The PowerShell child uses only OS components that are documented as on-device. Each run records the child's TCP connections before and after, as observation only, without changing any Windows security settings.
  - E3d models run locally, and only with an explicit allowance.
- **Terminal and log output:** counts, timings and confidence only. Recognized text is shown only with an explicit `--show-text` flag in an interactive terminal (the same rule as `--show-names`).
- **Retention:** rendered images are temporary by default; keeping them needs a flag.

## 10. Integration with Agents 2 and 11 (proposal; central coordination)

The roles and interfaces of Agents 2 and 11 are coordinated centrally (Agent 5). Agent 1 does not change shared contracts. **Proposal A1-002, for coordination only:**
- `RecognitionResult` (versioned JSON):
  - `schema`, `snapshotSha256`, `page`;
  - `segments[]`, each with `kind` (text / math / drawing / uncertain), `bbox`, `shapeIndices`, `text`, `latex?`, `confidence`, `source` and `alternates[]`;
  - `metrics` (dpi, timings).
- Results are produced only locally from private snapshots. Cloud agents receive **synthetic** fixtures and schema examples only, never real results, unless the owner decides otherwise.
- **Questions for coordination:**
  - Which agent consumes recognition results?
  - Is LaTeX the agreed format for mathematics?
  - What confidence threshold is acceptable?
  - Does recognition feed the guarded Ollama transport?

## 11. Synthetic acceptance tests (E3a, no dependencies)

**Generator:** a TypeScript fixture builder that writes PDFs with the **observed structure**:
- PDF 1.7, 445 x 594 MediaBox and TrimBox, Flate content;
- `q RG rg ... f* Q` per stroke;
- straight-segment outline polygons;
- the orphan 100 x 100 page object.

Strokes come from a small built-in single-stroke glyph set (letters, digits, `+ - = ( ) / ^`, fraction bar). Each stroke is outlined by offsetting its centre-line by a width, so the **ground truth** (text, strokes, segments) is known exactly. Variants:
- slant, jitter, scale and spacing;
- pen width;
- line count and multi-page;
- a highlighter-like fill;
- a stray dot;
- edge cases: an empty page, a single stroke, 10,000 segments (performance), and malformed or hostile PDFs (bounded parser).

**Acceptance criteria (proposed; finalized after E3a measurements):**
1. Parser: exact shape count and page count from the page tree; orphan objects ignored; hostile inputs refused within size and time bounds.
2. Own rasterizer compared with `Windows.Data.Pdf` (E3b): ink-mask IoU at least 0.97 at 300 dpi.
3. Stroke reconstruction: re-inflated IoU at least 0.90 on 95% of synthetic strokes. Unreconstructable shapes are flagged, never guessed.
4. Segmentation: at least 98% of words and 100% of lines correct on clean synthetic pages.
5. Recognition (E3b, synthetic): record the CER for OCR and ink at each dpi. For text, the target is CER at most 10% with ink recognition; failure triggers an E3d decision, not threshold lowering. Met on synthetic data (E3b). **Failed on real handwriting** (E3c: 3.7% character accuracy; E3c-R best 44.4%).
6. Confidence: segments returned as `uncertain` have higher error than accepted ones (calibration check).
7. Privacy: no text in logs or default output; no network activity observed; all outputs under the private data folder (real) or temporary test roots (synthetic).
8. Memory: peak within the 300 MB start rule; per-page cleanup verified.

## 12. Proposed order and decisions requested

1. Authorize **E3a**: TypeScript only, synthetic, no dependencies.
2. Then **E3b**: built-in Windows rendering, OCR and ink on synthetic fixtures.
3. Then **E3c**: the real E2 PDF, locally.
4. **E3d** only if E3b and E3c fall short. Each model is a separate decision, with a RAM plan.
5. **Status 2026-12-15:** E3c fell short. The owner put **E3e** (native pen strokes) before E3d. E3e is prepared and tested on synthetic data only, with the gate closed and no tablet contact. The procedure is in `docs/E3E-PROCEDURE.md`.

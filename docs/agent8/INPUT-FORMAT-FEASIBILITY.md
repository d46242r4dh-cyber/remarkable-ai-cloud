# Input format feasibility (Agent 8, R8.1 §B)

**Status:** Analysis only. **No export format is confirmed for this project.** Agent 1 verifies formats physically, with the owner, under its own gates.

What is known (sources: SPECIFICATION.md §7, research/agent8/MODEL-SOURCES.md §19):
- Owner-verified: manual download over the USB web interface works, and `GET /documents/` returns metadata.
- Official reMarkable support material lists PDF, PNG and SVG as export formats (search excerpt only, not re-read).
- No official source found says whether exported PDFs keep strokes as **vectors** or as **raster images**.
- The tablet stores pages internally as `.rm` v6 stroke files. Open-source parsers such as `rmscene` (MIT) exist. Reading them would require a file route that is not approved (SSH or unofficial access needs separate owner approval, SPECIFICATION.md §7).
- The shared contract already allows `NotebookPage.image` and/or `NotebookPage.strokes`.

## 1. Comparison

| # | Format | Recognition evidence available | Preprocessing | Information lost | Expected limitations | Evaluation method | Physical verification needed |
|---|---|---|---|---|---|---|---|
| 1 | **Native stroke coordinates** (`.rm` points: x, y, pressure, order) | Pen trajectory, stroke order, timing order, pressure, pen/tool type, exact geometry; strike-through visible as a separate stroke | Parse; group strokes into lines and regions; optional rendering to images for image models | Nothing for recognition. Template and background are separate layers | Parsers are reverse-engineered and may break on firmware updates; access route not approved; few offline *open-weight* stroke recognizers (most strong online models are commercial or research-only) | Online recognizers on strokes; image recognizers on rendered strokes; same ground truth either way | Whether any **approved** route exposes strokes; firmware 3.30 format compatibility; coordinate system and units |
| 2 | **Vector PDF** (strokes as PDF path operators) | Geometry and approximate stroke order (path order); no timing; pressure usually baked into line width | Extract paths (needs a PDF parser: a dependency, or a small purpose-built reader); separate template paths from ink; render to raster for image models | Timing and pressure detail; possibly stroke order; tool metadata | Template lines and background may be mixed with ink; eraser handling unknown; layer flattening | As for strokes once paths are extracted; plus a check that path extraction recovers every stroke | Is the export vector or raster? Are template lines separate? Does erased ink disappear? Path order = writing order? |
| 3 | **Raster PDF** (each page an embedded image) | Pixels only | Extract image; deskew is unnecessary (digital), but binarize, remove template lines, segment lines and regions | Order, pressure, timing; overlapping strokes merge; strike-through must be inferred from pixels | Offline (image) recognition is generally weaker than online on the same writing; resolution matters | Image recognizers; CER/WER/ExpRate per region | Resolution (DPI); compression artefacts; template presence; colour vs greyscale |
| 4 | **Page images** (PNG export) | Pixels | As raster PDF | As raster PDF | As raster PDF | As raster PDF | Same as 3; plus whether PNG export is reachable through the approved route |
| 5 | **Mixed documents** (imported PDF with handwriting on top) | Printed text layer (embedded text) + handwriting (vector or raster) | Separate the printed layer from ink; recognize ink only; keep printed text as context | Association between handwriting and the printed line it annotates | Printed text can contain command words ("ANSWER the following") that must **never** count as activation | Separate scoring for printed-text extraction and ink recognition; command false-positive tests on printed text | Whether exported annotated PDFs keep the original text layer; whether ink is a separate layer |
| 6 | **Documents with embedded recognized text** (e.g. a text layer from on-device conversion) | A text string produced by another recognizer | Read the text layer; locate it on the page if positions exist | Confidence, alternatives and positions are usually absent | Treated as **untrusted, uncalibrated** third-party recognition; may be stale relative to the ink | Compare with independent recognition on the same page; never use alone for activation | Whether such a layer exists at all on the owner's tablet and firmware; when it is updated |

## 2. Recommendations

1. **Agent 1's first verification step should determine the export class**, not test recognition. One synthetic test page, exported through the approved route, answers: vector or raster? Template separate? Erased ink gone? Text layer present? (PHYSICAL-TRIAL-PROPOSAL.md, phase 0.)
2. **Prefer strokes or vector paths if an approved route provides them.** They give stroke order for strike-through detection and command identity. They can always be rendered to images for image models, but images cannot be turned back into reliable strokes.
3. **Design for raster as the baseline.** If only raster is available, recognition is still feasible with image models, but expect lower accuracy and weaker strike-through detection. The evaluation corpus and scorer in this branch are format-independent.
4. **Never use an embedded text layer, or printed text, for activation.** Commands must come from ink recognition with geometry (Agent 2's standalone-line and identity checks).
5. **Template removal is a required preprocessing test.** Lined and grid templates must not produce characters (for example a grid line read as a minus or a fraction bar).

## 3. Evaluation methods per format

- Score on the **same synthetic ground truth** (tests/fixtures/agent8/corpus.json) whatever the input format, so formats can be compared directly.
- For each format, also record:
  - region-detection recall (are all ink regions found?);
  - template false-ink rate (characters produced from template lines);
  - strike-through detection accuracy on the corrections page;
  - completeness (missing regions reported as missing).
- Synthetic stroke fixtures (tests/fixtures/agent8/strokes/) test the plumbing of a stroke path only. They are **not** evidence for any format's recognition accuracy.

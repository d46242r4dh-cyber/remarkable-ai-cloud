# I7: recognition and context proposal after E2 (Parts B and F)

Status: **PROPOSAL. No shared contract is changed.** This document:
- coordinates Agent 1's A1-002 (`docs/E3-PLAN.md` §10 at `31604ef`) with Agent 2 (recognition and
  context consumer) and Agent 11 (advanced context);
- builds on `I6-CONTRACT-RECOGNITION-CONTEXT.md` (R-1..R-7, C7-E1..E4), which is preserved.

Executable reference: `tests/agent5/models/recognitionCoverage.ts`, with
`tests/agent5/recognitionCoverage.test.ts` (11 tests, mutation-checked).

## 1. What E2 established, and what it did not (Part B)

Agent 1 recorded these results at `31604ef`. The owner reports them as verified:

| Fact | Consequence for integration |
|---|---|
| One synthetic one-page notebook in one top-level folder was exported | Single-page, top-level only. Nothing is known about multi-page exports or deeper folders |
| PDF 1.7, one page (445 × 594 pt); not encrypted; no scripts, actions or embedded files | The extraction input is bounded and passive (A1 `PDF_LIMITS`) |
| Handwriting is **vector outlines** only: filled even-odd polygons of straight segments. No images, fonts or selectable text | Recognition must work from geometry. There is no text layer to trust or to leak |
| **Original stroke timing, pressure and order are not available** | Any order, timing or pressure is **reconstructed** and must be labelled so (RC-5) |
| One actual page, found by walking the **page tree** | Page count = page-tree walk (RC-2) |
| An **orphaned page object** exists outside the page tree | It must never be counted. The naive count gives 2 (negative control in the tests) |
| The owner visually confirmed that the PDF matches the tablet | Fidelity is accepted for this one page only |
| Snapshot checksum and size verified; Windows private-storage security passed; recovery checkpoint restored | Storage gates for **snapshots**; see `I7-VERIFICATION.md` |
| Agent 1 regression suite 812/812 (842/842 after `31604ef`); remote checkpoint `000d61e` | Agent 1's own result on Windows. Agent 5's Linux runs show the Windows-dependent identities failing with platform refusals. **They are unverified, not harmless** |
| E3a synthetic extraction development is authorized | Interfaces in §3 are for E3a |

**Not established, and not to be inferred:**
- stable original page identifiers across exports (no claim is made, either way);
- physical upload;
- multi-page export and page ordering in a real export;
- notebooks in deeper folders;
- real handwriting recognition;
- recognizer calibration on real handwriting.

## 2. Rules RC-1..RC-9 (proposal)

| Rule | Proposal | Reference test |
|---|---|---|
| **RC-1** Page identity | A page is identified as `(snapshotSha256, pageTreeIndex)` **within one snapshot**. No cross-snapshot page identity is claimed. Page-object numbers are never identity. Any cross-export link (for LOCK history or answers) uses the notebook identity (OD-3) plus content evidence, and fails closed | `[I7 RC-1]` |
| **RC-2** Page counting | Walk the page tree from the catalog, in order. Refuse cycles, shared nodes, depth > 16 and more than 500 pages (A1 `PDF_LIMITS`). Orphan page objects are reported, never counted | `[I7 RC-2]` ×3 |
| **RC-3** Expected pages | An **expected page count from a source independent of the PDF** (device listing or metadata, A1) is required. Without it, coverage is never complete. A mismatch, a missing or duplicated record, wrong order, a record outside the tree, or a page not fully recognized each make coverage incomplete, by name (R-PG-1, S6-D01d) | `[I7 RC-3]` ×3 |
| **RC-4** Page ordering | Results follow page-tree order. Whether the tablet's page order equals the page-tree order in multi-page exports is **unverified** (physical) | ordering case in `[I7 RC-3]` |
| **RC-5** Original vs reconstructed | Every element states `geometry` (`vector-outline`, `reconstructed-stroke`, `raster-region`) and, for each of stroke order, timing and pressure, `original`, `reconstructed` or `unavailable`. From a PDF export, none may be `original`. Anything reconstructed carries a reconstruction confidence | `[I7 RC-5]` ×2 |
| **RC-6** Commands under incomplete coverage | LOCK applies whenever seen (≥ 0.5; 0.5–0.9 is `unresolved-lock`). UNLOCK and ANSWER need complete coverage and known identity. UNLOCK also needs a **calibrated** confidence ≥ 0.95 | `[I7 RC-6]` ×2 |
| **RC-7** Mathematical regions | `kind: 'math'` carries LaTeX as the interchange form (A1-002 question 2: **recommended yes**, as a proposal) plus alternatives. A result-changing alternative (decimal comma, 1 vs 7) leads to a clarification (OD-11) | I6 R-6; A8 catalogue |
| **RC-8** Context provenance and permissions | Each context block carries source, notebook key, `pageRef` (RC-1), coverage and recognition provenance. Other notebooks need `crossNotebook`; learning memory needs memory on; previous responses only as shown (I6 R-3/R-4) | `contextAssembly.test.ts` (12) |
| **RC-9** Unsupported content and resource limits | Unsupported regions and pages skipped for resource limits are reported as such (`unsupported`, `skipped-resource-limit`). They never become empty text, and a page skipped for resources makes coverage incomplete | `[I7 RC-3]` statuses |

## 3. A1-002 mapped to the proposal

Proposed additions to A1-002 are marked **+**. They are proposals for the owner and Agent 1, not
instructions.

| A1-002 field | Keep / change | Note |
|---|---|---|
| `schema` | keep | versioned |
| `snapshotSha256` | keep | the RC-1 anchor |
| `page` | **+ define** as the 0-based `pageTreeIndex` | matches `PdfPage.index` in `pdfDocument.ts` |
| — | **+ `expectedPages`, `observedPages`, `orphanPageObjects` (count only)** | RC-2, RC-3 |
| — | **+ `pageStatus`** (`recognized`, `partial`, `failed`, `unsupported`, `skipped-resource-limit`) | RC-3, RC-9 |
| `segments[].kind` (text / math / drawing / uncertain) | keep; map to I6 `kind` | `uncertain` → `unsupported` or a clarification, never empty |
| `segments[].bbox`, `shapeIndices` | keep | `shapeIndices` refer to `VectorShape.index` in this snapshot only |
| `segments[].text`, `latex?` | keep | RC-7 |
| `segments[].confidence` | keep, **+ `calibrated: boolean`** | Agent 8: synthetic data cannot establish calibration |
| `segments[].source` | **+ make structured** as RC-5 `ElementProvenance` | original vs reconstructed |
| `segments[].alternates[]` | keep (≤ 5, sorted, never silently dropped) | I6 §1 |
| `metrics` | keep | counts and timings only; no recognized text in logs (E3-PLAN §9) |

Answers proposed for A1-002's coordination questions:
1. **Who consumes the results?**
   - Agent 2: recognition, activation and context.
   - Agent 11: advanced context, through Agent 2's context assembly only.
   - Agent 8 evaluates accuracy.
2. **Is LaTeX the math format?** Yes, as the interchange form (RC-7), pending owner approval.
3. **What confidence threshold?** The I6 thresholds stay: 0.9 for LOCK and ANSWER, 0.95 for
   UNLOCK. No threshold is final until calibration on real handwriting, which is physical and not
   authorized. Until then, UNLOCK by recognized ink stays unavailable (RC-6).
4. **Does recognition feed the guarded local model transport?** Only through Agent 2's context
   assembly, under the R-1..R-7 budget and permissions. No real model calls are made in I7.

## 4. Original vs reconstructed: wording for all agents

- **Say** "reconstructed stroke order" or "estimated writing order". **Never** say "the order you
  wrote it in".
- Timing and pressure are **unavailable** from a PDF export. A feature that needs them (for example
  writing-speed analysis) is unsupported on this input. It must not be approximated silently.
- Agent 1's post-cutoff E3a checkpoint 2 (`8ba73ce`, "stroke reconstruction") is not reviewed. When
  it is reviewed, check its outputs against RC-5.

## 5. Dependencies

| Need | From | Status |
|---|---|---|
| Expected page count from an independent source | A1 | Open (H1-7) |
| Multi-page export evidence; ordering | A1, physical | Not authorized |
| `pdfDocument` page-tree walk and `orphanPageObjects` | A1 | **Present** at `31604ef` (`pdfDocument.ts`) |
| Structured provenance | A1 (E3a), A2 | Proposal |
| Calibration | A8 | Not possible on synthetic data |
| Context permissions | A2, A11 | I6 R-3; A11 v3 is post-cutoff |

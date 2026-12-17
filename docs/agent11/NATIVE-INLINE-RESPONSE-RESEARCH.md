# F15 Live Inline AI Responses — Research (Agent 11, PART E)

**Status:** Research · **Created:** 2026-12-15
**Classification:** interim response PDF 4 · companion/annotated copy 4–5 · native notebook insertion 6. **Live inline answers are not available and must not be described as available until physically verified.** Native inline answers remain a permanent goal (FEATURES F15).

## 1. Ground truth

- Verified: manual PDF import works; imported PDFs can be annotated but **are not editable like native handwriting** (main SPEC §7).
- Not verified: programmatic upload (B3), export format (raster vs vector vs strokes, Agent 8), native inline insertion.
- Documented: USB import accepts PDF, EPUB and `.rmdoc` bundles (E2, [snippet]). Native pages use `.rm` v6 (E23) without an official specification; community writers exist (E24–E25), unverified.
- Policy: originals are never overwritten or deleted; AI output goes into **new** documents (SPEC §8).

## 2. Pathways

| # | Pathway | Technical feasibility | Device access needed | Original preserved | Layout / positioning | Maths notation | Diagrams | Undo / recovery | Duplicate prevention | Sync | Lock-state authorization | Privacy / security | Class |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| P1 | **Separate response PDF** (current interim) | High; Agent 2 renderer exists | Upload of a new PDF (B3) | Yes (untouched) | Separate document; title references notebook/page (no notebook text in title, G-U1) | 2-D LaTeX subset | Agent 2 figures | Delete the response document | `responseId` from ledger key (A5 §3); tablet does not dedupe (K-6) → reconciliation | n/a (USB) | Lock epoch re-checked before upload (S6-I01) | As today | 4 |
| P2 | **Companion document** per notebook ("AI booklet" appending responses) | Medium: append = new version of a bridge-owned document; overwriting even our own document conflicts with "never overwrite" unless explicitly allowed | Upload; deleting/replacing a bridge-owned document is **not** in the endpoint allowlist | Yes | Chronological | as P1 | as P1 | Versioned new documents | As P1 + version key | — | as P1 | Cumulative private content in one place | 4 (new document per version) |
| P3 | **Annotated copy of the page**: render the exported page image (or vectors) + response in a margin column / callouts with leader lines (Agent 10 concept) | Medium: needs the exported page in a reusable form (B2 format) and composition of an image/vector page into the PDF (Agent 2 has no image embedding today) | Export (B2) + upload | Yes (a copy) | Near the question: bbox from recognition; right column 40 %; page 1404×1872 px space | as P1, smaller area | limited space | Delete the copy | Key = ledger key + "annotated-v1" | — | as P1 | Copy duplicates handwriting into a second document (C3 retention) | 4–5 |
| P4 | **Overlay on an imported PDF** (the response *is* the PDF background, the user keeps writing on it) | Same as P3 but the user's later handwriting lands on the copy, not the original notebook → split notebooks | Export + upload | Yes | Good | as P3 | as P3 | Delete | as P3 | — | as P1 | as P3 | 4–5 (UX risk: two diverging notebooks) |
| P5 | **PDF annotations** (PDF `/Annot` objects: FreeText, Ink) | Unknown how the tablet renders PDF annotation objects (no official statement, E31) | Upload | Yes | Precise | Poor in FreeText (no 2-D maths) | Ink annotations possible | Delete | as P3 | — | as P1 | Renderer must still be bounded (A6 §H) | 5 (needs X3 extension) |
| P6 | **Native notebook editing**: write a new `.rmdoc` containing the original pages + generated strokes/text, imported as a **new** notebook | Community writers exist (E24–E25) but are unverified on 3.30; format undocumented; importing `.rmdoc` over USB is documented (E2) — creating them is not | `.rmdoc` **import** only (no file-system writes), yet the content is produced with an undocumented format; also needs the source notebook in native form, which USB **export** may not provide (E27) | Yes if always a new document | Native | Text boxes or synthesized strokes; maths as strokes is hard | Strokes or embedded images | Delete the new notebook | as P3 | — | as P1 | Malformed files could crash or corrupt the reader app (untested) → strong validation needed | **6** (undocumented format; requires separate authorization even for experiments) |
| P7 | **Vector-stroke generation** into the *original* notebook | Requires file-system writes (SSH) or cloud protocol | SSH / reverse-engineered cloud | **No** — modifies the original | Native | strokes | strokes | Risky | — | Conflicts with sync | — | Violates "never overwrite" | **6** (and contrary to SPEC §8 without explicit approval) |
| P8 | **Future official integration mechanism** (vendor API, plug-ins) | None found (E13) | — | — | — | — | — | — | — | — | — | — | 5 (watch) |

## 3. Key constraints

1. **Imported PDF ≠ native notebook.** P3/P4/P5 produce PDF documents; writing on them makes annotations, not native notebook pages.
2. **Positioning** needs reliable question bounding boxes in page coordinates (1404 × 1872). The recognition contract already carries `bbox`; accuracy is unverified.
3. **Duplicate prevention** is harder for copies than for response PDFs: the same `ANSWER` must never yield both a response PDF and a copy unless the user chose "both". Use one ledger key and one `responseId` per delivery form.
4. **Lock epoch:** a copy composed before a lock must never be uploaded after (S6-I01; A5 §2).
5. **Undo/recovery** is always "delete the generated document" — never edit or delete originals.
6. **Synchronization:** if the owner uses cloud sync, generated documents sync like any other document; nothing native is changed.

## 4. Phased roadmap

| Phase | Experience | Prerequisites | Gate |
|---|---|---|---|
| **I-1** (R2) | Separate response PDF with a short transcript of the recognized question ("You asked…") and page reference | B3 upload; G-A1, G-U1, G-U2 | Physical B5 |
| **I-2** (R2–R3) | Response PDF includes a **thumbnail of the question region** (cropped from the exported page) for orientation | B2 format known (X1); Agent 2 image embedding (dependency-free, bounded) | X3 legibility |
| **I-3** (R4) | **Annotated copy**: the full page with the response in a margin column and leader lines, uploaded as a new document `AI · <notebook ref> · p<n> · annotated` | X1 + X4; duplicate policy; owner opt-in setting "delivery form: response / annotated copy / both" | X4 acceptance |
| **I-4** (R4) | PDF-annotation experiment (FreeText/Ink) to learn how the tablet renders them | X3 extension | Physical observation only |
| **I-5** (R6, research) | Desk research → owner-authorized experiment: generate a **new** `.rmdoc` (never modify an original) with response text boxes; validate against format parsers in isolation first | Separate authorization; Agent 6 review; designated test notebook; X6 | Owner + Agent 6 |
| **I-6** (R6, only if officially supported) | True native inline responses in the original notebook | An official mechanism, or explicit owner approval of device modification | Owner |

## 5. Coordination

- Agent 10: margin card and annotated-copy layouts (already sketched in FUTURE-EXPERIENCE-CONCEPTS), "delivery form" setting.
- Agent 2: response composition for I-2/I-3 (image embedding, column layout); keep the renderer bounded and deterministic.
- Agent 1: X1, X3, X4; I-5 only with separate authorization.

## 6. F11.2 update (2026-12-15)

- **Source classes for the pathways:**
  - **official** (excerpt-only): P1 separate PDF via import (E1, E2); `.rmdoc` import over USB (C2).
  - **secondary / community:** format knowledge of `.rm` v6 (E23, E24).
  - **reverse-engineered:** cloud protocol routes (E17, E18).
  - **unsupported:** native edits of original notebooks (P7); custom template installation (C4).
  - **unverified:** whether the tablet keeps or flattens PDF annotations (C9 not found); programmatic upload (Agent 1 B3); export format (Agent 1 E2 prepared, not authorized).
- **P3/P4 annotated copy is now prototyped as a layout** ([`ANNOTATED-PAGE-COPIES.md`](ANNOTATED-PAGE-COPIES.md)): free-space search over handwriting boxes, callouts, overflow, provenance and a distinct generated style. The blocker is unchanged and now precise: a page background must come from an exported page, which needs E2 authorization, plus PDF page import, which Agent 2's writer lacks (fonts only, no XObject).
- Recalculation results (F16) and equals help (F12) would use the same `annotated-v1` delivery form, with its own `responseId` (Agent 5 I5). They never edit the original.
- Classes unchanged: P1 4, P3/P4 4–5, P6 6, P7 6/7, P8 5.

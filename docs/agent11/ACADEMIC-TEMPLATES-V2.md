# F07 v2 — Academic PDF Template Prototypes (Agent 11, F11.2 PART B)

**Status:** EXPERIMENTAL synthetic prototype · **Created:** 2026-12-15
**Prototype:** [`prototypes/agent11/templatesV2.ts`](../../prototypes/agent11/templatesV2.ts) (F11.1 `templates.ts` preserved) · **Tests:** [`templatesV2.test.ts`](../../tests/research/agent11/templatesV2.test.ts) (9) · **Visual examples:** [`examples/templates/`](examples/templates/) (14 SVG files; committed SVG is checked against regenerated output by a test)
**Not done (by instruction):** no production renderer, no PDF files written or committed, nothing uploaded to the tablet, no native template installation.

## 1. What exists

| # | Required template | Kind | Main parameters | Pages (default) |
|---|---|---|---|---|
| 1 | Mathematics working pages | `math-working` | problems 1–12, per page 1–4, ground dots/grid/lined/blank, grid 5–10 mm, check/units column | 2 |
| 2 | Physics problem solving | `physics-problem` | problems 1–6; Given (with units column) / Find / Relations / Diagram / Working / Result / "Units consistent?" | 1 |
| 3 | Biology notes | `biology-notes` | diagram with 0–12 label lines, key-terms table 0–10 rows, lined notes | 1 |
| 4 | Scientific diagrams | `science-diagram` | 1/2/4 panels, label lines, 10 mm scale bar, figure captions | 1 |
| 5 | Graph paper | `graph-paper` | 2–20 mm, major every 0–10, axes none/centre/corner, lines or dots | 1 |
| 6 | Cornell notes | `cornell-notes` | cue column 40–70 mm, summary ≤ ⅓ of usable height, 7/9 mm lines | 1 |
| 7 | Exam revision | `exam-revision` | 1–40 topics: confidence 1–5 boxes, three review dates, next step; weak-spots area | 1–3 |
| 8 | Practice examinations | `practice-exam` | 1–20 questions, answer space 20–120 mm, marks box, owner-written marking key on its own page | 4 |
| 9 | Flashcards | `flashcards` | 1–80 cards, 4/6/8 per page, cut marks, duplex back pages mirrored | 4 |
| 10 | Daily study planning | `daily-planner` | start/end hour, 30/60 min slots, 1–6 priorities, goals, reflection | 1 |
| 11 | Formula sheets | `formula-sheet` | 1–3 columns, 4–30 rows, formula/units cells, subject label | 1 |
| 12 | Laboratory reports | `lab-report` | aim, hypothesis, variables, materials, 3–15 method steps, results table up to 20×6, graph grid, analysis, conclusion, evaluation | 3 |

Common engine: block flow with automatic pagination (≤ 20 pages, ≤ 2,500 primitives per page). Every page gets a header (title, `p n/N`) and a footer with the **template id** (`tpl2:<kind>:<parameter digest>`). Each page lists its **writing regions** (`write`, `diagram`, `table`, `result`), which serve recognition masking (Agent 8), annotated copies (Part F) and future "which box did the owner write in" logic.

## 2. Safety findings built into the prototype

1. **Printed command words (new finding, T-1).** A template that prints "ANSWER" (for example, an "Answer:" box) could be recognized as the owner's handwritten ANSWER trigger. All template text, including titles, is checked against `COMMAND_WORDS` (answer, lock, unlock, ai, exam mode, explain, solve, hint, ignore, instruction). Result boxes say "Result". **Recommendation to Agents 2, 6 and 8:** the activation detector should also ignore any token inside a known template's printed-text boxes, and owner-supplied template titles must pass the same check.
2. **Light template ink (Agent 8 request).** Grid and ruling ink is gray 0.8 (minor) or 0.6 (major/guide). `recognitionHints` gives the grid ink, ground style and spacing, so recognition can down-weight template strokes. This only works if the exported page keeps template ink separate or distinguishable. That is **unverified**: export format evidence is pending with Agent 1.
3. **Template id travels with the page (Agent 8 request).** The footer text identifies the template; recognition must treat it as template text, not as notes.
4. **Bounded and validated.** Unknown kinds, fields or parameters are refused, including `__proto__`. Titles must be printable ASCII. Primitive and page budgets are enforced, and content bytes are far below the 4 MB response limit: the largest default is about 33 KB of content.

## 3. Relationship to Agent 2's renderer (no competing renderer)

- Agent 2 owns `writePdf(contents, title)` and the response composer (`src/output/compose`). Its page resources hold fonts F1–F5 only and **no image embedding**. Templates fit that constraint well: they are pure vector line art plus a few labels.
- `toPdfContent()` emits page **content-stream operators only** (`m l S`, `re S`, `re f`, `BT /F1 Tf Td Tj ET`, gray `G`/`g`). It names fonts `/F1` (regular) and `/F2` (bold) and creates no objects, xref, trailer or file. Mapping it into Agent 2's writer is an Agent 2 decision. The font names must be checked against Agent 2's F1–F5 mapping.
- Page size is Agent 2's `447.3 × 596.4 pt`; numbers are rounded to 0.01 pt; y is flipped from top-left to PDF bottom-left.
- `toSvg()` exists only for synthetic visual review.

## 4. Contract fit (Agent 5)

Agent 5 I4 proposes a P1 extension `TemplateDocument`. Suggested fields from this prototype: `kind`, `version`, `templateId`, validated `params`, `pages[].regions`, `recognitionHints`. Delivery would be an ordinary generated PDF uploaded as a new document through the same consent-gated upload path as responses. **Not** native template installation, which official sources say is unsupported (see [`INTELLIGENT-TEMPLATES-RESEARCH.md`](INTELLIGENT-TEMPLATES-RESEARCH.md)). The upload endpoint itself is unverified (Agent 1).

## 5. Feasibility

F07 stays **class 3 (isolated prototype)** for generation. Delivery is class 4 (plausible, physically unverified) until Agent 1 verifies an upload path. A template-aware recognition benefit is class 5 (research) until export-format evidence exists.

## 6. Limitations

- Only synthetic layout. Not printed and not viewed on e-ink.
- Gray values and line weights have not been checked for visibility on the reMarkable display.
- No localisation; labels are ASCII only.
- Owner-supplied text is limited to the title.
- Questions are blank; no AI-generated question content is produced.

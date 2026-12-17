# Annotated Page Copies — Non-Destructive Layout Prototype (Agent 11, F11.2 PART F)

**Status:** EXPERIMENTAL synthetic prototype · **Created:** 2026-12-15
**Prototype:** [`prototypes/agent11/annotatedCopy.ts`](../../prototypes/agent11/annotatedCopy.ts) · **Fixtures:** [`annotatedPages.ts`](../../tests/fixtures/agent11/annotatedPages.ts) · **Tests:** [`annotatedCopy.test.ts`](../../tests/research/agent11/annotatedCopy.test.ts) (6) · **Visual examples:** [`examples/annotated/`](examples/annotated/) (6 SVG pages, checked against regenerated output)
**Not done:** no real notebook data, no native notebook modification, no upload, no renderer change.

## 1. Workflow (proposed)

1. The owner writes ANSWER (the only authorized trigger). Agent 2 produces the response as today.
2. Optionally, delivery form `annotated-v1`, as Agent 5 I5 proposes: `responseId(ledgerKey + '|form:annotated-v1')`, its own idempotency key.
3. The bridge lays out the generated content over a **copy** of the page. The copy is a **new document**; the original notebook is never written (`originalModified: false`).
4. Content that does not fit goes to **continuation pages** that follow the copy, marked "Continuation n of page N (generated content only)".

## 2. Evaluation of the requested aspects

| Aspect | Prototype behaviour | Evidence |
|---|---|---|
| Question placement | The question box (from recognition) is treated as handwriting; a dashed leader line joins it to the first generated box | test 1 |
| Writing space | Occupancy grid (6 pt cells) of every handwriting box plus 6 pt padding; header and footer bands and side margins reserved | all tests: zero overlap |
| Answer placement | Preference order: directly below the question, close to its left edge; then any free area (in practice the free right column); then continuation pages | tests 1–3 |
| Long explanations | Split by whole lines across free spots, re-wrapped to each spot's width; no word lost or duplicated | test 2 |
| Equations | Atomic (never split), 11 pt; an equation wider than the page is refused so Agent 2/3 can break it | tests 2, 4 |
| Graphs / diagrams | Atomic 200 × 140 pt frames with axes placeholders; the real drawing would come from Agent 3's `graphSpec`/`diagramSpec` and be drawn as vectors by Agent 2 | test 2 |
| Multi-page overflow | ≤ 8 continuation pages, then `TOO_LONG`; a marker "Generated: see p. Na" is placed near the question if 116 × 18 pt is free, otherwise `markerPlaced: false` is reported | tests 2–4 |
| Page dimensions | reMarkable 2 (447.3 × 596.4 pt), Paper Pro (509.3 × 679.0 pt, synthetic use of the documented display), A4; validated 200–1200 × 200–1600 pt | test 4 |
| Provenance | Footer on every page: "Annotated copy, original unchanged. Source p.N; request ann-…"; placements keep source notebook, page key and index | test 1 |
| Handwriting vs generated | Generated content is gray (0.35), inside dashed frames, each tagged "Generated" / "Generated (cont.)"; handwriting stays black | invariants in every test |

Measured layout time [M-cloud]: about 1.5–4 ms per page on the synthetic cases (grid prefix sums; at most 75 × 100 cells for reMarkable 2).

## 3. Key feasibility finding (blocker)

The layout can be computed today, but **producing the actual annotated copy needs the original page as a background**. Two routes exist and both are blocked:

- **Exported page PDF + overlay.** This needs (a) a programmatic export download (Agent 1 E2 is prepared but **not authorized**) and (b) a way to place an existing PDF page under new content: a Form XObject import or PDF merge. Agent 2's writer has fonts only and **no XObject/image embedding**. That would need an Agent 2 extension or a dependency (owner approval required).
- **Native layered annotation in the notebook** is unsupported and not authorized (see [`NATIVE-INLINE-RESPONSE-RESEARCH.md`](NATIVE-INLINE-RESPONSE-RESEARCH.md)).

Interim alternative (feasible today): a response PDF whose first page **reproduces the page layout schematically** (boxes where handwriting is) with the generated content in the free areas. It is less useful, but needs no new capability. Not recommended without the owner seeing an example.

Feasibility: **class 3** for layout, **class 4** for producing copies from exported pages (unverified export plus a renderer extension), and class 6/7 for native in-notebook annotation.

## 4. Handoffs

- **Agent 2:** placements and overlay primitives (rect, line, text in points, top-left origin) as the input shape. It needs a decision on page-background import and on a "generated" visual style token (gray 0.35, dashed frame).
- **Agent 5:** form `annotated-v1`, with placements listed in provenance (P1 extension).
- **Agent 10:** visual distinction tokens.
- **Agent 1:** export format and dimensions of exported pages (pt size, whether template ink is included).
- **Agent 8:** reliability of handwriting bounding boxes. If boxes are missed, generated content could cover ink. Padding is 6 pt and is not calibrated.

## 5. Limitations

- Handwriting boxes are synthetic rectangles; real ink is irregular, and a box-based grid is conservative but may waste space.
- Text widths are estimated (0.52 × font size), not measured with Agent 2's fonts.
- There is no right-to-left text, hyphenation or mathematical typesetting.
- The marker and leader line can cross handwriting. Only boxes are guaranteed not to overlap; leader lines are drawn dashed and thin.

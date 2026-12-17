# Production-renderer sample fixtures (UX10.2 · section C)

**Owner:** Agent 10 (synthetic design fixtures) · **Status:** Proposed for Agent 2. Agent 10 does **not** build a renderer: the fixtures were rendered with **Agent 2's own renderer**, from a separate read-only checkout of `claude/hopeful-hypatia-airb3y` @ `43cd500`. No file of Agent 2 was changed, and no PDF is committed (the privacy scan forbids PDFs).

## 1. Files

| Path | What |
|---|---|
| `tests/fixtures/agent10/renderer/*.json` | 16 fixtures, one per tablet prototype page set (01–15; 10 is split into questions and answers) |
| `prototypes/agent10/tools/build-renderer-fixtures.mjs` | Generates the fixtures (single source, so content stays consistent) |
| `prototypes/agent10/tools/render-fixtures.mjs` | Harness: `node prototypes/agent10/tools/render-fixtures.mjs <agent2-checkout> <output-dir>` validates figures with Agent 2's `validateFigure`, renders with `renderResponsePdf`, checks protected content and writes `report.json`. It refuses to write inside the repository |

## 2. Fixture format

```jsonc
{
  "id": "02-math-detailed-solution", "prototype": "02", "svg": ["02-…-p1.svg", "02-…-p2.svg"],
  "expect":  { "pages": 2, "designTarget": 2, "pagination": "…", "overflow": "…", "finding": "…" },
  "response": { /* ComposedResponse v1: only EXISTING block types */ },
  "design":   { /* Agent 10 proposed additions, each with a proposal id; ignored by the renderer */ },
  "protected": { "mode": "hint", "values": ["x = 2", …], "graphAllowed": false, "scopeHeading": "…" }
}
```

- **`response`** uses only blocks Agent 2 supports today [V @ 43cd500]: `heading`, `paragraph`, `latex` (2-D typeset subset), `figure` (raw `spec`; the harness converts it through `validateFigure`), `source`, `notice`, `transcript`.
- **Evidence labels** use Agent 2's implemented `EVIDENCE_LABELS` wording exactly (engine-verified, engine-verified + approximate, curated, course-material, general-knowledge, standard-hint).
- **Figures** use Agent 2's spec kinds: `graph`, `motion-graph`, `free-body`, `table`, `process`, `punnett` (also available: `vectors`, `circuit`).
- **Typography, spacing and page size** are listed under `design.page` (447.3 × 596.4 pt, 36 pt margins proposed; the renderer uses 34 pt today [V]).

## 3. Supported vs proposed

| Element | Supported by renderer @ 43cd500 [V] | Proposed (proposal id) |
|---|---|---|
| Stacked fractions, roots, scripts, matrices, `aligned` working, ∫ ∑ lim | **Yes** (UX10.1 said "linear only": corrected) | — |
| Δ and Greek | Yes (Δ as a vector glyph) | — |
| Graph, motion graph, free-body, vectors, circuit, Punnett, process, table | **Yes** (8 kinds) | — |
| Evidence labels (9 kinds, including check-failed, curated, undefined, approximate) | Yes | Visual markers ● ◇ △ ▢ (P-MARKER) |
| Title | Yes, one line | Kicker line (P-KICKER), meta line (P-META), title pattern with subject and type |
| Answer box | No | P-ANSWER-BOX (needs a section role) |
| Assumption / mistake callout bar | Notice block has a bar [V] | P-CALLOUT-BAR with a tag word |
| Protected notice box | Notice | P-PROTECTED-BOX (dotted) |
| Uncertain span box | Whole line marked `[?]` | P-UNCERTAIN-SPAN (box around the span only) |
| Step reason under an aligned row | No | P-STEP-REASON |
| Direct curve labels | Legend [V] | P-DIRECT-LABEL |
| Writing space, tick boxes, MC circles, card grid, segment bars, mini sketches | No | P-WRITING-SPACE, P-TICKBOX, P-MC-CIRCLE, P-CARD-GRID, P-SEGMENT-BAR, P-SKETCH |
| ✓ ✗ glyphs | **No: shown as "?"** | P-CHECK-GLYPH (vector glyphs, like Δ); until then use words |
| Footer variant for reference sheets | No | P-FOOTER-VARIANT |
| Minimum 8 pt | Footer 7 pt, header 7.5 pt [V] | P-MIN-8PT |

## 4. Results (cloud rendering, poppler raster at 80 dpi, inspected)

| Fixture | Pages (renderer) | Design target | Figures | Protected-content check |
|---|---|---|---|---|
| 01 chat | 1 | 1 | — | — |
| 02 maths detailed | 2 | 2 | graph ok | — |
| 03 maths hint | 1 | 1 | none (graph withheld) | **0 leaks** (9 values) |
| 04 physics worked | 2 | 2 | table ok | — |
| 05 physics diagram | 2 | 1 | free-body, graph ok | — |
| 06 biology explanation | 1 | 1 | table ok | — |
| 07 biology diagram | 2 | 1 | process, punnett ok | — |
| 08 study guide | 1 | 2 (with writing lines) | — | **0 leaks** (self-check section) |
| 09 revision plan | 1 | 1 | table ok | — |
| 10 flashcards (Q) | 1 | 1 | table ok | **0 leaks** (fronts) |
| 10 flashcards (A) | 1 | 1 | table ok | — |
| 11 practice exam | 2 | 2 | motion graph ok | **0 leaks** (8 values) |
| 12 answer key | 1 | 1 | — | — |
| 13 progress | 1 | 1 | table ok | — |
| 14 reference sheet | 1 | 1 | — | — |
| 15 clarification | 1 | 1 | — | **0 leaks** (no answer) |

All 17 figure specs passed `validateFigure` with no notes. **Limit of the leak check:** it is a string screen over the response and design text (whole-token match, Unicode-normalized). It is not semantic leak prevention.

## 5. Findings for Agent 2 (from Agent 2's own output)

| ID | Finding | Evidence | Proposal |
|---|---|---|---|
| F-R1 | ✓ in paragraph text renders as "?" ("? x = 2: 4 − 10 + 6 = 0"). A "?" reads as **doubt**, the opposite of the intended meaning (confirms Agent 9 R9-G02) | fixture 02 and 04 first render | Vector ✓/✗ glyphs like Δ (P-CHECK-GLYPH); meanwhile the wording system uses "Check passed:" / "Check failed:" words (fixtures updated) |
| F-R2 | **Orphaned heading:** a heading and its evidence label stay at the page bottom when the following figure moves to the next page | fixtures 05 and 07 | Keep-with-next must include the first figure or the first line of maths; move the heading with it |
| F-R3 | Maths transcript lines show recognizer LaTeX ("x^2 - 5x + 6 = 0", "5 = x^2 - 4 [?]") | fixtures 02, 03, 15 | Typeset math-kind transcript lines with the maths layout, or at least show ^2 as a raised 2; keep Courier for text lines |
| F-R4 | The same evidence label is repeated under consecutive headings ("Verified by the calculation engine" ×5 on one page) | fixture 02 | Show the label once per run of sections with the same evidence; repeat it on a new page |
| F-R5 | The title line carries the whole file title (`AI · Math · Solution · p3 · …`), not a readable document title | all | P-KICKER + generic title + meta line (CHATBOT-RESPONSE-DESIGN §5) |
| F-R6 | Prose minus (U+2212) has uneven spacing ("x² −5x") | fixture 02 | Use the same en-dash minus with operator spacing in prose |
| F-R7 | Footer 7 pt and running header 7.5 pt are below the 8 pt minimum | all | P-MIN-8PT |

## 6. Pagination and overflow expectations (all fixtures)

- Never split: an answer box, a table row, an aligned step block, a figure and its caption, a question and its writing space.
- Keep with next: headings and evidence labels with the first content block (F-R2).
- Overflow: shorten explanations, never the answer, the protected notice or the uncertainty notice; at the 40-page cap the existing truncation notice applies [V].

## 7. Protected tutoring content in fixtures

Fixtures 03, 08, 10-questions, 11 and 15 carry `protected.values`. The harness fails a fixture if any value appears in its scoped text, title, kicker, title text or meta line. See [VISUAL-ANSWER-PROTECTION.md](VISUAL-ANSWER-PROTECTION.md) for the full rules.

## 8. Further fixture sets (UX10.2 sections D–H)

`render-fixtures.mjs` takes a third argument: `renderer` (this document), `renderer-advanced` (29 maths, physics and biology fixtures; see ADVANCED-MATH-DESIGN.md, SMART-PHYSICS-ADVANCED-DESIGN.md and ADVANCED-BIOLOGY-DESIGN.md) or `renderer-protection` (24 paired fixtures; see VISUAL-ANSWER-PROTECTION.md). Since UX10.2 H, the harness also:
- flattens LaTeX before the text leak check;
- checks figure data (graph roots and intersections, marks, force, vector and circuit values, table cells, filled Punnett grids);
- reports a verdict per protected fixture: negative controls (`expect.leak: true`) pass only when the leak is detected.

New renderer observations from the advanced set:
- F-R2 recurs in m06 and b04 (recorded as `expect.finding`).
- An empty table column header is rejected by `validateFigure`. This is correct behaviour, and the fixtures were fixed.
- Table cells are left-aligned, including numbers (design proposal: right-align numeric columns).
- The degree sign as a graph unit gives the note "Unit was not checked", which is informational.

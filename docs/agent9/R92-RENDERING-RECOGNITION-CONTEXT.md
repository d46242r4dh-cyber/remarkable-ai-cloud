# R9.2 checkpoint 3: rendering, recognition and context

**Scope.** These are R9.2 sections G and I, tested on the combined tree E1: main, A1 `7761b9c`, A2 `6f586fc`, A3 `8cf7f09` and A4 `316bf41`. All data is synthetic and every recognizer is a mock. There was no tablet contact.

**Tests:**
- `tests/reliability/agent9/render2.test.ts`;
- `tests/reliability/agent9/recognition2.test.ts`;
- the reader `tests/reliability/agent9/pdfread.ts`.

**Findings:** see [R92-FINDINGS.md](R92-FINDINGS.md), checkpoint 3.

## 1. What each kind of check can and cannot claim

R9.2 G asks for these four to be kept separate.

| Kind | Checked here by | Claimable | Not claimable |
|---|---|---|---|
| **Structural validity** | Agent 9's own reader: xref offsets, `/Count`, stream lengths, page numbering, determinism | The file is self-consistent and bounded, and the same input gives the same bytes | That any particular viewer opens it |
| **Page bounds** | Agent 9's interpreter for `q`/`Q`/`cm`, path operators, `re`, `Td`/`Tm` | Every drawn point and text origin lies inside the MediaBox | Text *extent*: glyph widths are not modelled, so a long word's right edge is not checked |
| **Text extraction** | Agent 9's decoder (cp1252 and Adobe Symbol, from the published tables) | Which characters a straightforward extractor recovers | Accessibility-tool behaviour |
| **Visual readability and tablet compatibility** | Not checked | — | Anything about appearance on the tablet. That needs Agent 1's approved physical procedure |

**Overlap with Agent 2.** Agent 2's unit suites test each figure kind, the maths layout and the writer in isolation (63 tests). They are not duplicated here. Agent 9 checks documents produced by the **integrated** flow: recognition mock, then chatbot, then Agent 3 solvers, then composer, then PDF.

## 2. Rendering results (section G)

13 engine-verified academic documents were tested:
- arithmetic, quadratics, surds;
- a line graph and a sine equation with a graph;
- a radical equation with an extraneous root;
- an 8th-power expansion and a 17-digit product;
- projectile motion (4 pages), a parallel circuit, waves and vectors.

| Check | Result |
|---|---|
| Valid structure; "Page i of n" on every page; at most `MAX_PAGES` | **pass** (13/13) |
| Every point and text origin inside the page, after transforms | **pass**: 0 points outside |
| Every Symbol-font code decodes | **pass** |
| Two fresh runs of the whole pipeline give identical bytes | **pass** (3 inputs) |
| Every plain-text word is in the PDF text, apart from characters the fonts cannot encode | **pass** |
| No engine character becomes "?" | **fail, R9-G02**: 13/13 documents (every ✓, plus subscripts, plus ✗) |
| Graph descriptions are true to the data: generated lines (seed 401) and parabolas (seed 402), checked against an independent range and vertex oracle | **pass** |
| Model-supplied plots and figures are never drawn under an engine label | **pass** (they are dropped) |
| Diagrams the engine describes in words reach the PDF as words | **pass** (R9-G01 context) |
| Curated biology rendered through the composer: Punnett ratio, anchored comparison rows, stage order across pages | **pass** |
| Curated biology is not labelled "AI-generated" | **fail**: the R9-I01 label aspect |

**Empty answers and warnings** stay covered by the open R9-C02 and R9-C01. R9-C01 is re-confirmed end to end in `evidence.test.ts`: warnings are present in `resp.warnings` but absent from both renderings.

**Negative controls.**
- The reader's self-tests show that an off-page point is found (after `cm`, through `q`/`Q` nesting, a Bézier control point, a relative `Td`). Escapes, cp1252 and Symbol decode correctly. The parity oracle notices a dropped word.
- On the R9.1 heads (A3 `fd1e42a`) the academic tests fail at their preconditions, because graphing, radical equations and circuit diagrams did not exist. That is expected.

## 3. Recognition and context results (section I)

| Condition injected (mock) | Student-visible result | Status |
|---|---|---|
| One unreadable region in the question | Clarification; no model call | **pass** |
| Conflicting reading, capped at 0.5 | Clarification; no number | **pass** |
| Low-confidence given value (physics) | Clarification; no number | **pass** |
| Missing symbols ("2x + = 11", "x^ = 9") | Refused; nothing invented | **pass** |
| Crossed-out question | Ignored; the remaining question is answered | **pass** |
| Two values for one variable | "m has more than one value"; neither used | **pass** |
| Reference to a missing previous page or diagram | Clarification | **pass** |
| Ambiguous ("Solve it.") | No answer | **pass** |
| Ensemble: one recognizer times out on the question | The other reading is used; answered once | **pass** |
| Ensemble: every recognizer fails (timeout and error) | Clarification; no model call | **pass** |
| Ensemble: maths readings disagree on a number | Conflict, then clarification | **pass** |
| Ensemble: **text** readings disagree on a number | **Merged as agreement**; a verified answer uses one reading | **fail, R9-X05** (latent) |
| Cancellation during recognition | Nothing reserved, no model call; a later pass answers once | **pass** |
| The same conditions in hint and check-my-work modes | **The clarification is dropped**; the page is empty | **fail, R9-C05** (regression) |
| Two columns (questions side by side) | **Merged; one graded as "verified error"** | **fail, R9-X03** |
| `[diagram]` or `[table]` placeholder | **Treated as read**: "Simplify x", verified; the table goes to the model | **fail, R9-X04** |
| "Graph", "Sketch" or "Draw the graph of" | **Taken as a missing-diagram reference** | **fail, R9-X01** |
| Simultaneous equations ending in "␣y = n" | **Taken as conflicting definitions** | **fail, R9-X02** |
| "Cross Aa x Aa", "log_2(32)" | Classified `general`; model only | **fail, R9-R01** (extended) |

## 4. Limitations

- All recognizers are mocks. Region-to-line mapping uses the synthetic layout from Agent 2's `lineToBlock`. Nothing here measures real handwriting accuracy, which is Agent 2's and Agent 1's area.
- The reader models only the operators Agent 2 emits (all listed in `pdfread.ts`) and only uncompressed streams. It asserts the second point.
- Bounds are checked for points and text origins, not glyph extents.
- No visual, physical or tablet claims are made.

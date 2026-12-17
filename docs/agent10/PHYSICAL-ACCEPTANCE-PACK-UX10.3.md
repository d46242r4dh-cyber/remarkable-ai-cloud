# Consolidated physical acceptance pack (UX10.3 · section R)

Status: **prepared, not authorized.** No physical testing, tablet upload or device contact is authorized by this document. It
consolidates R-01…R-12 (UX10.1), R-13…R-24 (PHYSICAL-ACCEPTANCE-CHECKLIST-UX10.2) and UX10.3 additions R-25…R-36 into
**three sessions** so that, when Agent 1 and the owner authorize physical work, the number of requests is minimal. Coordinated
with Agent 2 (renderer output used as the test documents).

## 1. Rules for every check
- Documents: only synthetic Agent 10 fixtures rendered by Agent 2's renderer at a recorded commit (fixture ids below). No real
  notebook content. Each document is uploaded once and reused for every check that needs it.
- Viewing: reMarkable 2, default settings, document opened at "fit width", arm's length (about 40 cm), ordinary room light;
  record firmware version, renderer commit, fixture ids, date and the person observing.
- **PASS** = every listed criterion is met. **FAIL** = any criterion is clearly not met (record which, with a photograph of
  the page — synthetic content only). **INCONCLUSIVE** = the check could not be observed as specified (wrong zoom, document did
  not open, glare, the observer is unsure, firmware differs from the one recorded); an inconclusive check is repeated, never
  counted as a pass.
- No check is passed by a renderer measurement alone; measured findings (RENDERER-REMEDIATION-SPEC) say what to look at.

## 2. Session A — one upload set, reading only (about 30 minutes)
Documents: renderer fixtures 02 (2 pages), 04, 05, 07, 10, 11 (2 pages), 14; advanced m03, m07, p02, p04, p08, b03; remediation
rem01-after, rem02-after, rem05-after, rem07-after, rem08-before.
| Id | Check | PASS when | FAIL when |
|---|---|---|---|
| R-01/R-13 | Body text 10.5 pt | every body line readable without zoom; no letter misread by the observer | any word needs zoom to be read |
| R-02/R-25 | Smallest text (8 pt; footer 7 pt today, rem08) | 8 pt text readable; **7 pt footer recorded separately** (expected marginal: F-R7) | any 8 pt text unreadable |
| R-03/R-14 | Grey 0.35 / 0.60 / 0.90 and 0.5 pt lines | three greys distinguishable from each other and from black; 0.5 pt lines visible | two greys look the same, or a 0.5 pt line disappears |
| R-04/R-07 | Dash language (solid, [3 2] uncertain, [1 2] protected, [6 2] generated, [5 3] construction) | each pattern named correctly by the observer from a key | any two patterns confused |
| R-05/R-15 | Symbols α β π √ ≤ ∫ Δ θ → ≈ × − | each prints as itself | any "?" or substitute (compare F-R1 rem01-before) |
| R-12/R-17 | Superscripts, subscripts, units (m/s², v₁ written as v with subscript 1) | position and size distinguishable | a subscript reads as a full-size digit, or "?" |
| R-16/R-26 | Stacked fractions and fraction-bar alignment (m03) | numerator and denominator centred on the bar; bar aligned with the operator axis | bar misaligned by more than the bar's own thickness as judged against a ruler edge, or overlapping text |
| R-18/R-21 | Diagram labels, dense diagrams (p02, p04, p08) | every label attached to its object without overlap | any label overlaps another label or line |
| R-19 | Graphs (p02) | axes, ticks, labels and series readable | a series or label lost |
| R-22 | Tables (b03) | rows and columns followable | row lines lost |
| R-27 | Evidence labels (rem05-after) | one label per page run, readable italic 8.5 pt | label unreadable |
| R-28 | Uncertainty markers (G04-style dashed [3 2] box from fixture 15) | box visible around the symbol; "?" readable | box invisible |
| R-29 | Prose minus spacing (rem07-after) | minus signs spaced evenly | visibly uneven (compare F-R6) |

## 3. Session B — page structure and long documents (same upload set + 3 documents, about 30 minutes)
Additional documents: renderer-advanced m06 (multi-page), 11-practice-exam (2 pages) with 12-answer-key, a 6-page synthetic
study guide (fixture 08 repeated as the renderer produces it).
| Id | Check | PASS when | FAIL when |
|---|---|---|---|
| R-08/R-24 | Toolbar overlap, left- and right-handed | no essential text under the open toolbar in either setting | any text or box edge hidden |
| R-10/R-23 | Page turns, ghosting, multi-page navigation | "Page i of n" readable on every page; no ghosting that hides text after 3 page turns | page numbers missing or ghosting hides text |
| R-30 | Page breaks (m06, rem03-before) | no heading alone at a page bottom; figure with its heading | a heading orphaned (expected today: F-R2) |
| R-31 | Running header and footer | header and footer on every page, same wording | missing on any page |
| R-32 | Long documents (6 pages) | contents list present; cross references "see 3, page 2" findable | a reference points to the wrong page |
| R-33 | Practice exam vs marking guide separation | exam pages contain no answers; marking guide is a separate document with its own title | any answer on an exam page |
| R-34 | Margins | 36 pt margins visually even; nothing within 34 pt of an edge | text closer than the margin |

## 4. Session C — library, titles and writing (about 20 minutes, includes writing with the pen)
| Id | Check | PASS when | FAIL when |
|---|---|---|---|
| R-11 | Document titles in the list view | type token and page number visible; truncation (if any) cuts the "ref" part first (DOCUMENT-IDENTITY §2) | type or page truncated |
| R-09 | Writing on a response PDF near text and lines | pen writing does not obscure printed text more than on paper | — (observational; record) |
| R-20 | Template ink (T01–T12) | template lines visible but lighter than writing | template lines compete with writing |
| R-35 | Annotation styles (ink 0.35, [6 2] frames) on a synthetic annotated copy rendered **without** background import | generated frames distinguishable from black writing in a photograph converted to grayscale | frames confused with writing |
| R-36 | Command examples (G03, G04 rendered) | the observer does not read the grey labelled examples as instructions to write in the response | observer reports confusion |
**Blocked:** annotated copies with an imported original page (background import not authorized), native inline answers.

## 5. What gets reported
One table per session with id, PASS / FAIL / INCONCLUSIVE, the criterion that failed, photo reference, firmware, renderer
commit, fixture ids. Results go to Agent 1 and Agent 2 through ChatGPT and the owner; Agent 10 updates the design system
only from recorded results.

# Accessibility and readability standards (UX10.1 · section S)

**Owner:** Agent 10 · **Status:** Proposed. **No physical readability claim is made.** All tablet readability statements are [U] until Agent 1 runs the checks in §7 with the owner.

## 1. Text contrast
| Rule | Value |
|---|---|
| Content text | Black (`g 0`) only |
| Furniture text | ≥ `ink.secondary` (0.35), ≥ 8 pt |
| No text on tints | Tag backgrounds ≤ 12 pt high only; body text never on grey |
| Thin lines | Never lighter than 0.60 grey at < 0.5 pt (may vanish on e-paper [U]) |

## 2. Small text
- Absolute minimum 8 pt (current 7 pt footer → 8 pt, handoff A2-1).
- Labels on diagrams ≥ 8 pt; maths subscripts ≥ 7.5 pt effective (0.7 × 11.5 pt today [V] ≈ 8.0 pt) — keep the base display size ≥ 11.5 pt so scripts stay ≥ 8 pt.
- Flashcard fronts ≥ 11 pt; exam prompts ≥ 10.5 pt.

## 3. Mathematical symbol readability
- Distinguish: minus "−" (U+2212 / Symbol) vs hyphen; "×" vs "x"; "l" vs "1" (prefer Times-Italic variables, R+ optional); "0" vs "O".
- Spaces around binary operators in display maths.
- Exponents raised ≥ 0.38 em [V current rise], never smaller than 8 pt.
- Δ glyph rendering flagged by Agent 2 as viewer-dependent [V] → physical check R-05.

## 4. Diagram label readability
- Labels outside lines, never crossing a stroke; 2 pt white knockout behind labels near lines.
- Leader lines 0.5 pt with endpoint dot.
- ≤ 12 labels per diagram; beyond that, numbered labels + key.

## 5. Visual hierarchy and long documents
- Running header with kicker and "Page i of n" on every page.
- Numbered sections for documents > 2 pages; contents list for > 4 pages (study guides).
- Question repeated in short form at the top of page 2+ of long solutions ("continued: x² − 5x + 6 = 0").
- No in-PDF links assumed: cross-references by page number ("see page 3").

## 6. Cognitive load
- One idea per paragraph; ≤ 4 sentences per paragraph.
- ≤ 5 numbered steps per screenful; break with h2.
- Hints-first and progressive disclosure modes reduce load; every response has exactly one NEXT suggestion.
- No decorative elements, no more than two boxed callouts per page (besides the answer).

## 7. Physical readability checks for Agent 1 (proposed procedure) [P]

Synthetic test PDFs (generated later by Agent 2's renderer from the prototype content, or exported from these SVGs by Agent 2 — not by Agent 10) imported into a dedicated test folder only. Owner present; no real notebook content.

| ID | Check | Pass criterion |
|---|---|---|
| R-01 | Body text 10.5 pt Helvetica at default zoom (fit width) | Readable at normal reading distance without zoom by the owner |
| R-02 | 8 pt furniture text at 0.35 grey | Readable; not dithered into noise |
| R-03 | Grey levels 0.35 / 0.60 / 0.90 swatches and 0.5 pt lines | 0.60 hairlines visible; 0.90 tint distinguishable from white; no visible banding |
| R-04 | Dash patterns solid / dashed / dotted / dash-dot at 1.25–1.5 pt | All four distinguishable |
| R-05 | Symbol font glyphs: α β π √ ≤ ∫ Δ θ → ² ³ ≈ × − | Each displays correctly (Δ is a known risk [V]) |
| R-06 | Courier transcript 9.5 pt | Readable; character-level distinction 0/O, 1/l |
| R-07 | Answer box 1.25 pt and dashed/dotted boxes | Clearly distinct types |
| R-08 | Page edge with toolbar open (left- and right-handed settings) | No content hidden under the toolbar at 36 pt margins |
| R-09 | Writing on a response PDF with the pen near text and lines | Annotation does not obscure content; writing column usable |
| R-10 | Page-turn and ghosting on a 2-page response with a graph | No persistent ghosting that confuses the graph |
| R-11 | Document titles in the tablet list view | Type token not truncated (≤ 60 chars) |
| R-12 | Subscripts/superscripts in units (m/s²) | Legible at default zoom |

Record only pass/fail and notes, no identifiers, in the owner's private `local\` folder (per Agent 1's procedure [V]).

## 8. Consistent terminology (glossary)
| Use | Avoid |
|---|---|
| response document | reply file, output |
| AI Responses folder | inbox |
| AI Control notebook | control page |
| PC companion | app, dashboard (in user text) |
| learning memory | profile, tracking |
| saved study materials | history |
| exam lock | exam mode (ambiguous) |
| exam practice | exam mode |
| check this reading | recognition error |
| answer held back | answer hidden/locked |

## 9. Error message clarity
Pattern: **what happened** (plain) → **what was not done** → **what you can do** (paper or PC action). Example: "We could not read line 2. No answer was generated. Rewrite line 2 clearly and write ANSWER again."

## 10. Grayscale differentiation
Every distinction has at least two of: words, shape/marker, line style, weight, position. Grey level is never the only one.

## 11. Left- and right-handed use
- Symmetric margins on responses; worksheet writing column side is a PC setting.
- Guidance never requires a margin position for commands.
- R-08 checks toolbar placement for both handedness settings.
- Diagrams place labels on both sides as space requires, not consistently on one side that the writing hand would cover when annotating (labels never solely in the right margin of worksheets).

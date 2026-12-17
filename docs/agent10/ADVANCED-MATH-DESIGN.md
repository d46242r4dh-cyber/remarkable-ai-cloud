# Advanced maths response design (UX10.2 · section D)

Status: design specification with synthetic fixtures, verified against Agent 2's renderer at `43cd500`.
Capabilities quoted are what Agent 3 reported at `d4ac3ea` (Batch 3). Nothing here changes engine behaviour,
shared contracts or activation policy. It extends SMART-MATH-DESIGN.md (UX10.1), which stays unchanged as the historical record.
Corrections to UX10.1 assumptions are listed in UX10.2-BRANCH-REVIEW-AND-CORRECTIONS.md (C-4, C-5, C-8).

Fixtures: `tests/fixtures/agent10/renderer-advanced/m01…m11.json` (builder: `prototypes/agent10/tools/build-advanced-fixtures.mjs`).
Render: `node prototypes/agent10/tools/render-fixtures.mjs <agent2-checkout> <out-dir> renderer-advanced`.

## 1. Evidence label → visual marker mapping (resolves correction C-4)

Agent 2's `evidence.ts` defines 9 evidence kinds. The UX10.1 design system has 4 markers. Rendered output today shows
only the words (Agent 2's implemented wording, used as-is). A marker is a proposed addition (P-MARKER) and never
replaces the words.

| Agent 2 label (exact wording, used today) | Marker (P-MARKER) | Answer box allowed? | Box wording rule |
|---|---|---|---|
| Verified by the calculation engine | ● | Yes, solid 1.25 pt | Value only |
| Verified … · includes rounded or approximate values | ● | Yes, solid | Value with "≈" and its rounding |
| Calculated by the engine's rules; not verified | ● outline only (○) | Yes, solid | Box ends with "(not verified)" |
| The engine's check did NOT pass: this result is not confirmed | △ | **No** | No boxed result; say what failed |
| Calculation engine: no result (nothing was invented) | none | **No** | "Not supported yet" heading; no number anywhere |
| Calculation engine: undefined (no value exists) | none | Yes, words only | "Undefined: no value exists"; never a number or "∞" |
| Curated reference (not AI-generated, not your course material, not verified) | ▢ | No (reference, not an answer) | — |
| From your course material | ◇ | Only when quoting it | Quote with source line |
| General knowledge (AI-generated, not verified) | △ | Yes, solid | Box ends with "(not checked)" |
| Standard study hint (the same for every question of this kind) | none | **No** | — |

Rules:
- The words are always printed. A marker on its own carries no meaning (it fails in grayscale and for colour-blind or tired readers).
- No verb stronger than the evidence: "verified", "checked" and "correct" appear only with the first two rows.
- An unverified value is never placed in a box without "(not verified)" / "(not checked)" inside the same box (fixture m08).
- Approximate values use "≈" and keep the stated rounding ("≈ 53.1°"). They are never printed with "=".

## 2. Layout patterns for advanced maths

| Pattern | Use | Renderer today | Proposed addition |
|---|---|---|---|
| Aligned derivation | Multi-line working with `=` aligned | `aligned` environment (m01, m02, m11) | P-STEP-REASON (a short reason in the right margin per line) |
| Solution set | Several solutions | `x \in \{1, 2, 3\}` (m01) | P-ANSWER-BOX listing each value; the box says how many ("three solutions") |
| Rejected candidate | Extraneous roots | Paragraph with "rejected" and the reason (m02) | Rejected value struck through in grey **and** the word "rejected" (no strike-through alone) |
| Missing solution | Check my work found a lost root | Line-by-line "Check failed" paragraph (m03) | P-CHECK-GLYPH ✓/✗ glyphs **with** the words |
| Incorrect intermediate step | Check my work | First failing line named; later lines "not checked after the first error" (m04) | — |
| Unit / mode assumption | Degrees vs radians, g = 9.81 | Notice block directly under the result (m05) | — |
| Undefined | Division by zero, log of a negative | "undefined" label + plain sentence; no value (m09) | — |
| Unsupported | Partial derivatives, ODEs, proofs | "Not supported yet" + "what I can do" (m10) | — |
| Long explanation | > 1 page | Numbered sections that continue across pages (m11) | Running header with the kicker (P-KICKER) |

### 2.1 Notation (all supported by Agent 2's `mathLayout.ts` unless stated)

| Notation | Fixture | Observed | Note |
|---|---|---|---|
| Stacked fractions, nested | m06, m11 | Correct; nested `\frac` inside `\left( \right)` correct | — |
| Square roots with long radicands | m02, m11 | Correct | — |
| Limits with subscript `x \to 1` | m06 | Correct, limit text under "lim" | — |
| Definite integral with limits | m06 | Correct | `\Big[ \Big]` brackets render as ordinary brackets (acceptable) |
| Matrix 2×2 with `pmatrix` | m07 | Correct | Matrices up to 64 cells |
| Vectors `\vec a`, `|a|` | m07 | Correct | — |
| Scientific notation `\times 10^{-3}` | m08 | Correct layout | Recognition of "1e3" is an open Agent 6 finding (F16); always show the read-back |
| Degree sign `^\circ` | m05, m07 | Correct | Figure axis unit "°" gives the renderer note "Unit was not checked" (informational) |
| Δ (discriminant) | m11 | Correct (vector glyph) | — |
| Minus in prose and headings | m11 | Use U+2212 "−", not "-" | F-R6 spacing still applies |
| ✓ / ✗ | — | Rendered as "?" (F-R1) | Not used; words "Check passed / Check failed" |

## 3. Maths situations (D) and their design

1. **Algebra, multiple solution sets (m01).** Every solution is listed in the answer box, together with how many solutions there are. The verification section checks each one. A cubic says "none is missing" only when the engine confirms the degree bound.
2. **Extraneous solutions (m02).** Candidates are listed and then each is checked. A rejected value appears with the word "rejected" and the reason ("squaring both sides can add solutions"). It is never silently dropped.
3. **Missing solutions (m03).** In Check my work, the failed line is named and the cause given ("you divided by x"). The missing value is **protected**: hints come first, the correction is held back, and the student is told how to ask for it. The protected values in the fixture (`x = 0`, `x(x − 3)`, `0 or 3`) are leak-tested: 0 leaks.
4. **Incorrect intermediate steps (m04).** Only the first error is analysed. Later lines are marked "not checked after the first error", so the student is not drowned in carried-forward errors. The corrected line and final answer are protected (0 leaks).
5. **Functions and trigonometry (m05).** The exact value comes first. The unit assumption ("Assumed degrees, because…") sits directly under it, with the way to change it. This is a design response to Agent 9 R9-M07 (a radian result shown as verified). Graphs show amplitude and period with labelled marks.
6. **Calculus (m06).** Limits, derivatives and integrals each get a "Part (x)" heading. Indeterminate forms are named ("0/0, which is undefined") before the method. Observed: the graph heading orphaned at the page bottom (F-R2), so the fixture records 2 pages.
7. **Matrices and vectors (m07).** The determinant is shown before the inverse. The check (A × A⁻¹ = I) is stated in words. Vector diagrams use equal scale and say so in the title.
8. **Scientific notation (m08).** Agent 3 reports no dedicated capability, so this is shown as unverified AI text: the △ row in §1, a notice, and "(not checked)" inside the box. This is the deliberate counter-example to m01.
9. **Undefined results (m09).** The engine's "undefined" label is shown with a plain sentence. No number, "∞" or "error" appears. The domain is stated afterwards.
10. **Unsupported calculations (m10).** The "Not supported yet" wording comes from WORDING-SYSTEM §2.9, followed by what *is* possible. Nothing is calculated, guessed or approximated.
11. **Long multi-page explanations (m11).** Sections are numbered and the numbering continues across pages. The aligned block is kept whole. Observed: 2 pages, with a paragraph split across the page break (acceptable). Over 4 pages, the response suggests "ask about one part at a time" (new UX10.2 rule; it extends the overflow rules in RENDERER-SAMPLE-FIXTURES.md §6).

## 4. Rendered results (cloud, Agent 2 renderer `43cd500`, poppler raster at 70 dpi)

| Fixture | Pages | Figures | Leak check | Visual notes |
|---|---|---|---|---|
| m01-solution-set | 1 | — | — | aligned factorisation correct |
| m02-extraneous | 1 | — | — | — |
| m03-missing-solution | 1 | — | 0 leaks (protected) | — |
| m04-incorrect-step | 1 | — | 0 leaks (protected) | — |
| m05-functions-trig | 1 | graph ok (note: unit "°" not checked) | — | — |
| m06-calculus | 2 | graph ok | — | F-R2 orphaned "Graph for part (b)" heading |
| m07-matrices-vectors | 2 | vectors ok | — | — |
| m08-scientific-notation | 1 | — | — | — |
| m09-undefined | 1 | — | — | — |
| m10-unsupported | 1 | — | — | — |
| m11-long-derivation | 2 | — | — | aligned block whole; section numbers continue |

All 11 render at their expected page count. These are synthetic worked examples typed by Agent 10, not engine output,
so they show **layout**, not engine correctness.

## 5. Asks (through ChatGPT and the user, not directed to any agent)

- Agent 2: keep-with-next for heading + evidence label + first figure (F-R2, seen again in m06). Vector ✓/✗ glyphs (F-R1). Optional P-STEP-REASON margin column.
- Agent 3: a scientific-notation capability, or an explicit "unsupported" status, so m08 can move from △ to ●. State the degree/radian assumption in the result object (R9-M07).
- Agent 4: Check my work "first error only" behaviour, and holding back the correction (m03 and m04 protected values).

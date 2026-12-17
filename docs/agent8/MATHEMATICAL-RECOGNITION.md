# Mathematical notation recognition (Agent 8, R8.1 §G)

**Status:** Requirements and synthetic evaluation cases. No model was run. The correctness of solving belongs to Agent 3; this document covers only whether the **reading** is faithful.

## 1. Principle: never silently correct handwriting

When a mathematical reading is uncertain, the system must:
1. keep the faithful reading and its alternatives;
2. **not** pick the "more sensible" reading because it makes the maths work. Choosing the reading under which the user's equation is true hides exactly the errors F19 and F20 exist to find;
3. ask the user a short, concrete question when the ambiguity changes the result, quoting both readings. For example: "Line 3: is this `2x × 3` or `2 × × 3`?" (Agent 2 decides the wording);
4. proceed without asking only when every plausible alternative leads to the same answer. Agent 3 can check this by solving under each alternative.

## 2. Ambiguity catalogue

Each row has a synthetic case in `tests/fixtures/agent8/corpus.ts` (page p15) with alternatives and an expected `clarify` decision. Stroke-level contrast pairs are in `strokes/math.strokes.json`.

| Ambiguity | Evidence that resolves it | Case | Clarify when |
|---|---|---|---|
| Multiplication × vs variable x | Size relative to x-height, vertical centre, spacing, whether x appears as a variable elsewhere on the page | amb-01, sm-x-times | Size and position are not clearly distinct, or x is also used as a variable on the page |
| Zero vs letter O | Width-to-height ratio, context (digit run vs variable), page-wide usage | amb-02, sm-zero-vs-o | The symbol is inside an expression where both make sense |
| One vs lowercase l vs vertical bar | Serifs, height relative to digits, pairing (bars come in pairs) | amb-03, amb-09 | Single vertical stroke with no context |
| Minus vs fraction bar | Bar length vs symbols above and below, vertical stacking | amb-04, sm-frac-3-4 vs sm-minus-3-4 | Symbols only partly above or below the bar |
| Decimal point vs dot product vs stray mark | Baseline position (decimal) vs mid-height (·); dot size | amb-05 | A dot near the baseline between digits |
| Exponent vs ordinary digit | Baseline offset and relative size | amb-06, sm-x-squared vs sm-x-2-inline | Raised by less than about a third of the x-height |
| Subscript vs digit vs superscript | Offset direction and size | amb-07 | Same as above, downwards |
| Square-root extent | Where the vinculum (top bar) ends | amb-08 | The vinculum ends inside a term |
| Absolute value bars vs 1 or l vs parentheses | Pairing, height spanning the expression | amb-09, sm-abs | The pair is not obvious |
| Integral sign vs S or f | Height (spans limits), elongation, limits attached | amb-10 | No limits and normal height |
| Summation Σ vs E | Size, limits above and below | amb-11 | No limits |
| Greek vs Latin (ν/v, ρ/p, ω/w, α/a, θ/0, τ/t, μ/u) | Letter shape detail; subject context (physics frequency vs velocity) | amb-12, amb-16 | Always, if the two readings mean different quantities in the subject |
| Parentheses (unclosed, faint) | Pairing | amb-13 | A pair is incomplete |
| Inequality symbols (<, ≤, ≥) | Underline stroke under the angle; direction | amb-14 | The underline stroke is faint or detached |
| Trailing equals sign | Nothing on the right side | amb-15, alg-08 | Always treated as **recognized**, never as a command. F12 automatic assistance is disabled by default; with ANSWER, the trailing `=` marks what to evaluate |
| Degree sign vs zero or superscript 0 | Size and position (small, raised circle) | amb-16 | Size between the two |

## 3. Expected outcomes

| Situation | Outcome |
|---|---|
| Unambiguous region, high agreement between readers | `accept` |
| Ambiguous symbol whose alternatives give different results | `clarify` (quote the alternatives) |
| Ambiguous symbol whose alternatives give the same result (checked by Agent 3) | `accept`, but keep the alternatives in the transcript |
| Region read inconsistently by two readers, or unparseable LaTeX | `reprocess` once (for example at another rendering scale or with the other model), then `clarify` |
| Notation outside the supported subset (§5) | `mark-incomplete`; tell the user that this part was not read |
| Illegible region | `mark-incomplete`; never guess |

## 4. Equivalence vs faithfulness (summary)

See ACCURACY-METHODOLOGY.md §4.
- `3 + 2x` for a written `2x + 3` is **equivalent but not faithful**, and is scored as an error.
- `x = 4` for a written `x = 4` under `2x = 6` is **faithful**, even though the user's maths is wrong.

The recognizer's job is the second, never the first.

## 5. Proposed supported notation subset (R8.1)

| Supported (scored) | Not yet supported (must be reported as unsupported) |
|---|---|
| Digits, decimals, Latin letters (case-sensitive), common Greek letters | Matrices and determinants, piecewise braces |
| + − × · ÷ = ≠ ≈ < > ≤ ≥ ± and parentheses | Contour, surface and multiple integrals (∮, ∬) |
| Fractions (nested), powers, subscripts, √ and n-th roots | Bold and arrow vectors beyond `\vec`, tensor notation |
| sin, cos, tan, ln, log (with base), exp, lim, ∫ with limits, Σ with limits, ∂, primes, d/dx | Set-builder notation, logic symbols, commutative diagrams |
| Absolute value, degree sign, → (limits and reactions) | Chemistry structural formulas |

The list matches `KNOWN_COMMANDS` in `benchmarks/agent8/lib/latex.ts`. A new command entering the corpus is flagged until it is added there deliberately.

## 6. Recommendations for Agent 2 (maths regions)

1. **Keep two outputs:** the faithful LaTeX, and a separately produced normalized form for Agent 3. Never overwrite the faithful one.
2. **Use layout evidence, not only the model string.** With strokes available, baseline offset and relative size give direct evidence for scripts, fractions and the × vs x question. Report that evidence as an alternative when it disagrees with the model.
3. **Treat page-level consistency as a signal, not a correction.** If x is used as a variable on lines 1–4, a ×-shaped symbol on line 5 deserves a clarification, not a silent choice.
4. **Clarify per symbol, at most a few per answer.** If more than about three symbols in one region are ambiguous, mark the region `reprocess` and then incomplete, rather than asking many questions. (This is a proposed limit, to be tuned with the owner.)

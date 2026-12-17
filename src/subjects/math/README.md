# Scientific Intelligence — mathematics (Agent 3)

Deterministic mathematics for the `SubjectSolver` contract (`src/contracts/answer.ts`).
No `eval`, no `Function`, no dynamic import, no network, no filesystem, no subprocess.

## Entry points

| Export | File | Purpose |
|---|---|---|
| `createMathSolver()` | `solver.ts` | `SubjectSolver` for `mathematics`; also `analyze()` → structured `ScientificResult` |
| `createScienceSolvers()`, `pickSolver()` | `shared/registry.ts` | all three science solvers; route by highest `canHandle()` |
| `analyzeMath()` | `engine.ts` | engine without the contract wrapper |

`shared/` holds code used by all three subjects: limits and the cancellable `Budget`,
request extraction (`request.ts`), result types (`result.ts`), graph and diagram validation
(`graphs.ts`), rendering to `SolverResult` (`render.ts`) and the common pipeline (`run.ts`).

## Supported subset

* Exact rational arithmetic (BigInt), order of operations with one reduction per step,
  fractions, decimals, percentages (`15% of 80`), negatives, integer exponents, square roots
  and surds (`2√3`).
* Expressions in up to several variables: expand, collect, simplify (polynomials only).
* Factoring over the rationals: common factor, rational roots, difference of squares,
  two-variable homogeneous quadratics; degree ≤ 8.
* Equations: linear (balanced steps), quadratic (factoring, formula, completing the square
  as alternatives), polynomial up to degree 8 with rational roots, literal equations
  (“solve v = u + at for a”), identities and contradictions; systems up to 4×4
  (Gauss–Jordan; Cramer’s rule shown as an alternative).
* Functions: `f(x) = …` definitions and evaluation, slope and intercepts, two-point slope,
  vertex/axis/intercepts of quadratics, graph data (≤ 201 points per series).
* Trigonometry: sin/cos/tan and inverses; exact values for special angles in degrees and
  π-multiples; radians assumed only for bare numbers with an explicit notice.
* Student work: arithmetic chains, simplifications and equation-solving steps are checked
  line by line (order of operations, sign, arithmetic, one-sided operation, invalid
  division by a variable, lost roots).

### Advanced mathematics (Batch 2, `advanced/`)

Bounded capabilities tried before the core engine, in this order: limits (Batch 3), calculus, linear algebra,
functions, statistics and probability, sequences, exponentials and logarithms,
trigonometry, systems, algebra.

* **Algebra** (`algebra.ts`): rational expressions (excluded values), rational and radical
  equations (extraneous roots rejected and listed), polynomial and rational inequalities
  (sign chart, interval notation), systems of two or three equations (linear, or one
  linear and one non-linear by substitution).
* **Exponentials and logarithms** (`expo.ts`): exact logarithms, `k·bᴱ + m = c` (common base
  or logarithms, approximations labelled), logarithmic equations with a domain check.
* **Trigonometry** (`trig.ts`): equations in one trig function of a linear argument
  (including sin²/cos² substitution and a·sin + b·cos = 0) on a stated interval, exact
  special angles, every solution verified; identities checked numerically (labelled
  “evidence, not a proof”) or refuted by a counterexample.
* **Functions** (`functions.ts`): composition with its domain, inverses (verified both
  ways; restrictions required where not one-to-one), domain and range, transformations,
  piecewise evaluation and continuity, intersections, key features (intercepts, turning
  points, asymptotes, holes).
* **Sequences** (`sequences.ts`): arithmetic and geometric terms, sums, sums to infinity,
  “which term”; off-by-one student answers diagnosed.
* **Statistics and probability** (`stats.ts`), **vectors and matrices** (`linalg.ts`),
  **introductory calculus** (`calculus.ts`: derivatives by the standard rules, tangent
  lines, stationary points of polynomials, integrals from the basic table; partial
  derivatives and differential equations are not supported). Divergent definite integrals
  are refused with no number (Batch 3).
* **Limits** (`limits.ts`, Batch 3). Grammar:
  `limit of EXPR as x approaches|tends to|-> A [from the left|right]`,
  `lim x->A EXPR`, `lim_{x→A} EXPR`, one-sided marks `A^+`, `A^-`; `A` is a number or
  `±infinity`. Methods, in order: direct substitution and factor-and-cancel of (x − a) for
  rational functions (exact, removable discontinuities explained); one-sided infinite
  limits from the multiplicity of (x − a) in the denominator ("does not exist" when the
  sides differ — no number is ever given); rational functions at ±∞ by degrees; the
  standard limits sin x/x, x/sin x, tan x/x, (1 − cos x)/x, (1 − cos x)/x², (eˣ − 1)/x and
  ln(1 + x)/x at 0; any other expression only by continuity (defined at and on both sides
  of the point). Every limit is checked by approaching numerically (h = 10⁻²…10⁻⁵ or
  |x| = 10²…10⁵). Oscillating limits, L'Hôpital beyond the table and |x|/x are refused.

Exact values stay exact; approximations are labelled. Missing intervals or restrictions are
stated as assumptions or asked for, never silently invented.

### Cross-subject modules in `shared/` (Batch 2)

* `visual.ts`: renderer-independent visualization specs (labels, units, coordinates,
  relationships, assumptions, accessibility summary and description) for every graph and
  diagram. The renderer uses the text description in `Graph`/`Diagram` sections.
* `recognition.ts`: prepares recognized handwriting (Agent 2 output) — crossed-out work,
  definitions, diagram facts, related parts, confusable symbols, lost notation — and
  decides *proceed*, *clarify* or *conditional* (two labelled readings at most).
* `learning.ts`: a learning signal per result for adaptive learning (Agent 4): topic,
  difficulty estimate, prerequisites, misconceptions, reasoning errors, practice topics,
  confidence and limitations. No storage. Version 2 (Batch 3) adds the evidence category,
  errors grouped as reasoning / calculation / terminology / misconception,
  `difficultyBasis: 'rule-based'`, `learnerAbility: 'not-measured'` and a hint ladder that
  drops any hint stating a value from the final answer.
* `evidence.ts` (Batch 3): structured verification evidence on every result — category
  (exact, checked, approximate, numerical-evidence, rule-based, domain-undefined, curated,
  suspected, failed, unverified, unsupported), a label that maps to Agent 5's P5 labels, and
  the checks (what, method, passed, kind, tolerance). A failed check is shown as
  "NOT VERIFIED (the check below failed)"; an approximation is always a value, never a
  boolean.
* `recognition.ts` `resolveReadings` (Batch 3): separates uncertain readings that change the
  answer (a clarification question naming the readings, never the answers) from readings
  that do not (one result plus a notice).
* Rendered findings carry a status: *verified error*, *verified error, suspected cause*,
  or *suspected* (pattern match). Graphs and diagrams that would show a hidden answer are
  withheld in hint and tutor modes.

Outside this subset (general symbolic calculus, complex numbers, proofs, …) the solver
returns **Not supported** with the reason; see `extensions.ts` for the extension interface
(`registerCapability`).

## Batch 4: handwritten variables, recalculation proposals, hint leaks

* `variables.ts` — `analyzeVariables(lines)`: interprets recognised lines (text, line id,
  page, confidence from Agent 2) as constants with units (converted to SI with the physics
  unit table), derived formulas with dependencies, stated results, corrections and queries.
  Greek letters, subscripts (v₀, v_0, v_{0}) and Δ are read as names. Conflicting
  redefinitions, circular dependencies, missing symbols, low-confidence lines, unit errors,
  "2 m" beside a variable m, and implicit products ("ma") are reported; none is guessed and
  latest-wins is never assumed. `activation` is always `'none'`: a trailing "=" is a query
  that is never answered, and ANSWER handling is not touched.
* `recalculation.ts` — `proposeRecalculation(lines, change)`: which derived values would change,
  old → new, and through which dependencies. A proposal only (`modifiesNotebook`, `delivers`
  and `activates` are always false); blocked when the change leaves a conflict, a cycle, a
  unit error or a changed unit.
* `shared/learning.ts` — hints that state the answer in any equivalent form (decimal/fraction/
  percentage, unicode fraction, number word, rounded value, scientific notation, another unit
  of the same quantity, "the answer is 2") are dropped from the hint ladder.

## Limits (`shared/limits.ts`)

Input 2000 characters / 24 lines; expression 300 characters, 250 tokens, depth 24,
400 nodes; 200 000 operations; 120 digits per number; exponent ≤ 64; degree ≤ 8;
4 equations; graphs ≤ 201 points × 6 series; magnitude ≤ 10¹²; 6000 characters per
section; 60 steps; 2 seconds of wall time per run (checked inside the operation budget,
Batch 3). The magnitude limit also applies to definite integrals. Exceeding any limit gives a safe **Not supported (safety limit)** result.
Recognition confidence below 0.5 fails closed (**Needs clarification**); below 0.8 adds a
warning.

## Output (stable section headings)

`Interpreted question`, `Answer`, `Solution steps`, `First step`, `Verification`, `Hints`,
`Key concepts`, `Alternative method: …`, `Check of your work`, `Graph` (with `plots`),
`Diagram: …`, `Notes`, `Exam tips`, `Not supported`, `Needs clarification`, `Undefined`,
`About this answer`.

* `source` is `engine` for deterministic results and `general-knowledge` for curated
  biology text. `verified` is true only for engine results whose verification passed.
* Study modes: `instant` (answer only), `full-explanation`, `tutor` (concepts, hints,
  first step; no answer), `hint` (hints only), `check-my-work` (findings; correction
  withheld when `hintsFirst`; with no work judged, hints only, and when lines were written
  under the question a note says nothing there was checked), `exam-preparation` (adds exam
  tips), `adaptive`.
  There is no separate “step-by-step” mode in the shared contract; full explanations
  are step by step. Activation, PC locks and exam locks are not touched here.
* Each error finding has five parts: the step, what is wrong, why, a correction and a hint.

## Batch 3 documents

* `docs/BATCH3_REMEDIATION.md` — every reviewer finding, its fix commit, tests and status
  (all awaiting independent verification).
* `docs/COMPATIBILITY_MATRIX.md` — Agent 3's proposals against Agents 2, 5, 6 and 9.
* `docs/BATCH3_REPORT.md` — the Batch 3 report.

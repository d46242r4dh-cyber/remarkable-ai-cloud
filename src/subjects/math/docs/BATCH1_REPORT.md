# Agent 3 — Batch 1 completion report (Scientific Intelligence Foundation)

Branch `claude/gracious-franklin-mu1roc`, baseline `ed69d20`. Batch 1 commits: `7455d4a`
(mathematics), `b24752f` (physics), `8f90121` (biology, registry, documentation).
All data used is synthetic.

## 1. Mathematics functionality
Deterministic engine (`src/subjects/math/`): exact BigInt rational arithmetic, order of
operations with one reduction per step, fractions, decimals, percentages, negatives,
integer exponents, square roots and surds; restricted recursive-descent parser (no eval);
allowlisted LaTeX/Unicode normalisation; polynomial expansion and simplification;
factoring (common factor, rational roots, difference of squares, homogeneous quadratics,
degree ≤ 8); linear, quadratic (factoring / formula / completing the square), polynomial
and literal equations; identities and contradictions; systems up to 4×4 (Gauss–Jordan,
Cramer alternative); function definitions and evaluation; slope, intercepts, vertex;
special-angle trigonometry; graph data. Every answer is verified (substitution, sample
values, Vieta, expansion or floating cross-check). Approximations and domain restrictions
are always stated. Unsupported or ambiguous input returns a clear result.

## 2. Physics functionality
`src/subjects/physics/`: extraction of knowns/unknown from sentences or assignments,
words that state values (“from rest”, “comes to rest”, “deceleration”), collisions,
student answers and formulas; fixed unit table with SI conversion shown; significant
figures; 26-formula library (kinematics, Newton’s laws, weight, momentum, impulse,
inelastic collisions, work, energy, power, Ohm’s law, electrical power, charge, waves)
with rearrangements; bounded chaining (≤ 5 rounds); residual and dimensional
verification; scalar/vector identification; missing-variable reports that never invent a
value; constraint checks; motion graphs and force diagrams.

## 3. Biology functionality
`src/subjects/biology/`: curated reference of 71 entries over 16 Biology 11/12 topic
areas, 13 processes with ordered stages, 14 comparisons, 6 labelled structures,
11 cause-and-effect chains, 26 narrow misconception patterns, deterministic monohybrid
and dihybrid Punnett crosses. Curated content is labelled `general-knowledge` and never
marked verified; uncovered topics and medical-advice requests are refused.

## 4. Error detection
Every finding has the step, what is wrong, why, a correction and a hint, plus a
confidence (`certain` = proven by calculation; `likely` = most probable cause).
Mathematics: arithmetic, order of operations, sign, invalid algebraic transformation,
one-sided operation, division by a variable (lost roots), final-answer errors, rounding
tolerated. Physics: wrong or missing unit, conversion factor slips (1000, 3.6, 60, 3600),
missing ½, sign/direction, wrong value, dimensionally inconsistent formulas, unit/symbol
mismatch. Biology: listed misconceptions only; nothing is marked correct without proof.

## 5. Graph and diagram representations
`src/subjects/math/shared/graphs.ts`: validated, frozen, bounded `GraphData` (function,
position-, velocity-, acceleration–time; ≤ 201 points × 6 series; finite values ≤ 10¹²)
and `DiagramData` (force diagram, flowchart, cycle, labelled structure; ≤ 40 items).
Graphs are delivered through the existing `AnswerSection.plots`; diagrams as text sections.

## 6. Educational modes
instant, full-explanation (step by step), tutor (concepts + hints + first step, no answer),
hint (hints only, answer-revealing notices filtered), check-my-work (corrections withheld
when `hintsFirst`), exam-preparation (exam tips, vocabulary), adaptive. The shared
contract has no separate step-by-step mode. Activation and locks are untouched.

## 7. Files
Created only: `src/subjects/math/**` (incl. `shared/`), `src/subjects/physics/**`,
`src/subjects/biology/**`, `tests/unit/subjects/**`, `tests/integration/subjects/**`,
`tests/fixtures/subjects/requests.ts`. No other agent’s file was modified.

## 8. Test results and baseline comparison
Subject tests: 255 pass, 0 fail (unit + integration + routing), boundary test passes.
Full suite run twice: 996 tests, 884 pass, 100 fail, 12 skipped. Baseline `ed69d20`:
743 tests, 631 pass, 100 fail, 12 skipped. The failing test identities are identical
in both runs to the baseline (Windows-specific storage/export/experiment tests outside
Agent 3’s scope). The full suite therefore does **not** pass; no new failure was added.

## 9. Security and privacy
No network, filesystem, subprocess, eval, `Function` or dynamic import in subject
modules (boundary test passes). Explicit limits on input size, tokens, depth, nodes,
operations, digits, exponents, degree, system size, graph resolution, magnitude, section
size and steps; cooperative cancellation through `AbortSignal`. Recognition confidence
below 0.5 fails closed. Privacy scan: 0 findings.

## 10. Branch and commit
`claude/gracious-franklin-mu1roc` at `8f90121edaaf4fc399b9ea5f47a83c51c34fa42d`, pushed;
not merged.

## 11. Integration requirements for Agent 2
Register `createScienceSolvers()` (`src/subjects/math/shared/registry.ts`) and select by
`canHandle()` (`pickSolver`). Rely on the stable section headings documented in
`src/subjects/math/README.md`. Plots arrive in `AnswerSection.plots`; `source` separates
engine results from curated text. No Agent 2 change is required.

## 12. Required shared contract changes
None required. Proposed (approved in principle in Batch 2): provenance, structured
visualisations, structured error findings, verification results, confidence, topic
metadata, hint/solution authorisation — see `CONTRACT_PROPOSALS.md`.

## 13. Recommended future dependencies
None needed now. If broader symbolic algebra is later required, a reviewed, pinned,
pure-JS CAS could be evaluated behind the same bounded interfaces (owner approval).

## 14. Limitations
Polynomial-only symbolic algebra; no calculus, matrices, statistics or inequalities in
Batch 1; physics limited to the formula library; biology limited to curated entries.

## 15. Decisions for the owner
g = 9.81 m/s² default; trailing zeros of integers counted as significant; bare trig
arguments read as radians with a notice; `e` read as Euler’s number; teacher review of
the curated biology content.

## 16. Recommended next batch
Advanced mathematics, physics and biology subsets, visualisation specifications,
recognition and adaptive-learning adapters, contract proposals (now authorised as Batch 2).

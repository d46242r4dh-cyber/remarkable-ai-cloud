# Agent 3 — Scientific Intelligence, Batch 2 report

Branch `claude/gracious-franklin-mu1roc`. Work is in Agent 3's scope only: `src/subjects/{math,physics,biology}`
and the subject tests and fixtures. `src/contracts/` and other agents' modules are unchanged.
All data is synthetic.

## Capabilities added

| Area | Summary | Main files |
|---|---|---|
| Advanced mathematics | Rational and radical equations (extraneous roots rejected); inequalities (sign chart); systems, linear and non-linear; exponentials and logarithms; trigonometric equations and identities; composition, inverses, domain and range, transformations, piecewise functions, intersections, key features; sequences and series; statistics and probability; vectors and matrices; introductory calculus | `math/advanced/*` |
| Advanced physics | 52 formulas: friction, circular motion, gravitation, electrostatics, torque, optics, thermal, springs, efficiency. Dedicated modules for projectiles, inclines, circuits and vectors. Detection of inconsistent data and over-precise answers | `physics/formulas.ts`, `physics/advanced/*` |
| Advanced biology | Exact cross probabilities; incomplete dominance and codominance; X-linked crosses; Hardy–Weinberg; 7 terminology errors; 6 anatomy entries; 4 structures; evidence and uncertainty notes; curriculum claims removed | `biology/inheritance.ts`, `knowledge.ts`, `misconceptions.ts`, `processes.ts` |
| Visualization | Specs with labels, units, coordinates, relationships, assumptions and accessibility text | `math/shared/visual.ts` |
| Error detection | Verified and suspected labels; terminology, significant figures, inconsistent data and missing-working notes; module-specific diagnoses; diagrams that would show a hidden answer are withheld | `render.ts`, `check.ts`, modules |
| Recognition preparation | Crossed-out work, definitions, diagram facts, related parts, confusable symbols, lost notation; proceed, clarify or conditional (two labelled readings at most) | `math/shared/recognition.ts` |
| Adaptive-learning preparation | Per-result learning signal, with no storage | `math/shared/learning.ts` |
| Contract proposals | Seven proposals, design only | `math/docs/CONTRACT_PROPOSALS.md` |

## Verification

* **Subject tests:** 445 pass, 0 fail. These are the subject unit and integration tests plus
  the boundary test.
* **Full suite, run twice:** 1186 tests each time: 1074 pass, 100 fail, 12 skipped.
  * Both runs gave identical results.
  * The failing tests are exactly the pre-Batch-2 baseline set: no new failures, none fixed.
  * They are in storage, export and device-lifecycle suites, outside Agent 3's scope.
* **Privacy scan:** 0 findings.

## Limitations

* Projectiles cannot work out the launch speed or angle from a given range.
* Inclines handle no applied forces and no pulleys.
* Circuits are limited to one series group plus one parallel group, with no internal
  resistance.
* Calculus does not cover limits.
* Biology content is curated, has not been reviewed by a teacher, and is not aligned to any
  curriculum.
* Difficulty in the learning signals is a rule-based estimate.

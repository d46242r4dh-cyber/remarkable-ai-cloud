# Agent 3 — Batch 4 report (Advanced Academic Engine Development)

Branch `claude/gracious-franklin-mu1roc`, started from `d4ac3ea`. Synthetic data only. No change
to `src/contracts/`, activation, locking, storage or another agent's files. No dependencies,
downloads, external AI calls, merges, pull requests or force pushes.

## 1. Independent remediation verification

Every Batch 3 finding re-reported by Agent 9 (R9.2) and Agent 6 was fixed with a regression test
that failed first:
- Math (`97f58d7`): R9-M05, R9-M07, R9-M09 and S6-F07r, F12, F16, F17.
- Physics (`de86318`): R9-P01d, R9-P01g, R9-P07, R9-P08, R9-P09.
- Biology (`bc2a104`): R9-B02, R9-B03, R9-B04.

Reviewer suites at `f3019c7` (Agent 9) and `eaf9729` (Agent 6), with the current `src/subjects`:
all 8 suites report `# fail 0`, and every former TODO/defect test now passes. Reviewer assertions
were not edited.

**Agent 3 has not marked any finding resolved.** Independent re-verification by Agents 6 and 9 is
requested (see the compatibility matrix, §5.3). The projectile-range expectation remains as
Agent 9 updated it.

New findings in Agent 3's area, all fixed and tested:

| ID | Defect |
|---|---|
| A3-B4-01 | "kinetic energy lost" was answered with the final kinetic energy |
| A3-B4-02 | Expression-only working was shown as the answer |
| A3-B4-03 | An angled pull with friction was answered as if the force were horizontal (a = 7.0 instead of 6.6 m/s²) |
| A3-B4-04 | "antigen" was treated as a spelling variant of "antibody"; narrower terms got a broader definition without a label |
| A3-B4-05 | Relationship questions were answered with one term's definition |

Also fixed:
- floating-point substitution checks were labelled exact;
- "150000 J" was read as 6 significant figures;
- "Maximize x(10-x)" was answered as a simplification;
- "range of x^2+1" was read as a statistics question.

## 2. Math capabilities added

All in commit `5e8a5c4`:

| Capability | What it does | Independent check |
|---|---|---|
| Absolute-value equations and inequalities (`abs(…)`) | Case split, extraneous candidates named, sign table | 401-point scan |
| Polynomial optimisation (degree ≤ 6, on ℝ or [a, b]) | Exact comparison of critical points and endpoints; unbounded cases reported | 2001-point scan |
| "Domain/range/asymptotes of <expr>" | Routed to function analysis | — |

The radical, rational and absolute-value tasks now substitute every candidate exactly where
possible, and the method label says "floating point" otherwise.

Unchanged (Agent 9 invariant): the bar notation `|x−2|` is refused, with guidance to write `abs(…)`.

## 3. Physics capabilities added

In commit `db1d9ab`, with 38 tests whose values were derived by hand:
- **Atwood machine and table pulley**, frictionless or with μ, including the static check.
  Verified by Newton's second law applied to each object separately, and by energy over 1 m.
- **Force at an angle on a level surface.** The normal force is m·g ∓ F·sin θ; a force that
  would lift the object off the surface is refused.
- **Head-on collisions**: sticking together, elastic, or with one final velocity given. Momentum
  and kinetic energy are recomputed for each object. A result that would create energy, or make
  the objects pass through each other, is refused.
- **Simple pendulum** (small angles; more than 15° is refused) and **mass on a spring**.

The following are refused, never guessed:
- a pulley with mass, or several pulleys;
- unstated friction;
- an unknown direction;
- "above/below the horizontal" not stated;
- g on another planet when no value is given.

## 4. Biology capabilities added

Commits `bc2a104` and `4b55ce1`:
- **Comparisons and cause-and-effect:** breathing vs respiration; four osmosis cause-and-effect
  chains; an entry for the circulatory system.
- **18 new curated entries** (105 in total) and the topic "biological molecules".
- **20 curated relationships between concepts.** A pair not listed is refused.
- **Aliases:** each alias now belongs to exactly one entry (tested), and the spelling-variant
  rule was tightened.
- **Review checklist** extended with A13–A15 and B9–B10.

Provenance stays `curated-knowledge` and nothing is verified. No claim of teacher review,
curriculum alignment or medical expertise is made, and a test checks this.

## 5. Student work verification

Commit `81bf1bb`:
- **Single-site mistake models** (first error reported, kind, pattern): distribution,
  exponent rule, power of a sum, invalid cancellation, a term moved without changing sign,
  incorrect differentiation (product/quotient/chain rule, power not reduced), and incorrect
  integration.
- **Equivalence:** forms are compared by polynomial equality or rational cross-multiplication.
  When neither decides, the result is `null` (insufficient evidence), never "correct".
- **Expression-only working** is now checked line by line.
- **Physics checks** (Batch 4): a correctly rounded student value is accepted.

## 6. Units and significant-figure policy

Commit `a93d30a`; full policy in `physics/SIGNIFICANT_FIGURES.md`.
- **Precision classes:** explicit or unspecified.
- **Trailing zeros:** in a whole number they are ambiguous; they are not counted as certain, and
  the working precision is labelled.
- **Scientific notation:** every digit of the mantissa counts.
- **Rounding:** full precision is kept in intermediate steps.
- **Two of Agent 3's own expectations changed**, each with a comment in the test:
  efficiency 0.700 → 0.70, and 120 rpm → 13 rad/s.

## 7. Handwritten variable support

`math/variables.ts`, with 27 tests shared with section 8.

What it reads:
- constants with units (converted to SI);
- formulas, with their dependencies and evaluation order;
- stated results;
- corrections ("correction:", "I meant", "(corrected)");
- Greek letters, subscripts and Δ.

What it reports instead of guessing:
- conflicts (latest-wins is never assumed);
- circular dependencies;
- missing symbols (g is not assumed);
- low-confidence recognition;
- unit errors;
- "2 m" next to a variable m;
- implicit products such as "ma".

Recognition is input; this module only interprets it. `activation` is always `'none'`. A
trailing "=" is a query that is never answered, and ANSWER handling is untouched.

## 8. Recalculation proposals

`math/recalculation.ts` lists:
- the derived values that would change;
- old and new values;
- the dependency path to each.

`modifiesNotebook`, `delivers` and `activates` are always false. A proposal is blocked by a
conflict, a cycle, a unit error, an ambiguous unit, or a change of the edited variable's unit.

## 9. Adaptive learning integration

The hint ladder (`shared/learning.ts`) drops any hint that states the answer:
- as a decimal, fraction, percentage, unicode fraction or number word;
- rounded, or in scientific notation;
- in another unit of the same quantity;
- as an indirect statement ("the answer is 2").

Coefficients such as 2π are not treated as values. On sampled real outputs no extra hint was
lost. Difficulty stays rule-based, and ability is never inferred.

## 10. Academic diagram support

- `GraphData.guides` (additive, validated) carries vertical, horizontal and oblique asymptotes
  for rational graphs, and they are named in the accessible description.
- Free-body diagrams for the new physics modules keep units, labels and assumptions (tested).
- No renderer was added.

## 11. Contract compatibility

- `contractCategory()` maps every result onto the nine authorized categories:
  - failed checks are never verified;
  - numerical agreement is never mapped to symbolic;
  - curated content is never verified;
  - ambiguity is kept separate from unsupported.
- **Gap for Agent 5:** an answer produced without an independent check fits none of the nine. It
  is returned as the proposed tenth category `unverified`.
- Additive fields and coordination requests: `COMPATIBILITY_MATRIX.md` §5.
- No shared contract was modified.

## 12. Focused and full-suite results

| Suite | Result |
|---|---|
| Subject suite (unit + integration + boundaries) | 810 / 810 pass |
| Reviewer suites (Agent 9 ×6, Agent 6 ×2) | all `# fail 0` |
| `npm test`, run twice | 1551 tests: 1439 pass, 100 fail, 12 skipped |

The 100 `npm test` failures:
- are the same in both runs;
- are identical by test identity to the pre-existing baseline (Agent 1 storage, export and
  lifecycle suites);
- include none introduced and none fixed by Agent 3.

**The full suite therefore does not pass.**

## 13. Privacy and ownership verification

- The privacy scan ran before every commit; the latest reported 0 findings.
- Every changed file is under `src/subjects/`, `tests/unit/subjects/` or
  `tests/integration/subjects/`.
- The diff against `d4ac3ea` for `src/contracts/` is empty.

## 14. Checkpoint commits

`97f58d7`, `de86318`, `bc2a104`, `a93d30a`, `5e8a5c4`, `81bf1bb`, `db1d9ab`, `4b55ce1`,
`2f434ef`, and the final commit with this report.

## 15. Remote branch verification

Each checkpoint was pushed to `origin/claude/gracious-franklin-mu1roc`, and the remote head was
compared with the local head after each push.

## 16. Remaining unsupported capabilities and blockers

**Math:**
- trigonometric equations beyond the existing set;
- advanced limits beyond the supported forms;
- related rates;
- optimisation word problems and open intervals;
- the bar notation `|x|` (awaiting Agent 9);
- systems of inequalities.

**Physics:**
- pulleys with mass, on slopes or in combination;
- 2D collisions and the coefficient of restitution;
- explosions;
- Kirchhoff networks with several sources;
- large-angle, damped or forced oscillations;
- "at θ to the horizontal" with no above/below (refused by design).

**Biology:** anything outside the 105 entries and 20 relationships. No teacher review has taken place.

**Blockers (decisions for other agents):**
- `verified-checked` and the `unverified` category (Agent 5);
- curated survival through composition, R9-I01 and F15b (Agent 2);
- the default angle unit, R9-M08 (Agent 5);
- a dedicated pulley diagram kind (Agent 10);
- independent re-verification of every fix (Agents 6 and 9).

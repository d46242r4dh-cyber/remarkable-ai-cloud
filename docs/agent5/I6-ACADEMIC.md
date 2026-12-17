# I6: academic correctness (Part G, D-29)

Agents: 3 (science), 6 (evidence vocabulary), 9 (reliability).

Earlier work is kept: I5 `a3science.compat` (6 cases).

New file: `tests/agent5/compat/a3academic.compat.test.ts` (12 cases).

Results are against Agent 3 `dfdd3f8`, read-only, on synthetic questions.

## 1. Results

| Case | Result | Note |
|---|---|---|
| Projectile with stated air resistance (I5) | **fail** (D-29) | `verified-checked`, R = 35 m |
| "The drag force is significant" (new wording) | **fail** (D-29) | same, `verified-checked` |
| Free fall "with quadratic air drag" (new) | **fail** (D-29) | t = 3.0 s, "air resistance neglected", `verified-checked` |
| Control: free fall without drag | pass | t ≈ 3.03 s computed independently; assumption stated |
| Control: "Neglecting air resistance, …" range | pass | must stay answered after a D-29 fix |
| Incline "with friction", no coefficient | pass | clarification |
| No data ("a car accelerates") | pass | clarification |
| Contradictory units (speed in m/s²) | pass | clarification |
| 60° pendulum (small-angle not valid) | pass | clarification, not silent small-angle |
| Relativistic electron | pass | clarification |
| Every verified result has non-empty checks and a `verified-*` label | pass (4 questions) | the label is not vacuous |
| Missing-data and unsupported results are never labelled verified | pass | |
| Rounded values disclosed | pass; category `checked` without `approximate` | OD-10 |

## 2. D-29 refined

The defect is wider than the I5 wording. Agent 3 detects missing parameters (friction, units,
amplitude), but it does not detect a **stated physical condition that its formula set excludes**.

The solvers add their own assumption ("air resistance is neglected") **after** matching. The
following give a confident, checked answer to a different problem:

- "with air resistance";
- "drag force is significant";
- "quadratic air drag".

Required correction (Agent 3; proposal):

1. **Excluded-condition scan before solving.** Each solver declares the conditions its model
   excludes. For projectile and free fall that is air resistance, drag, wind and buoyancy. Inclines
   additionally exclude friction unless a coefficient is given. The list is per solver, not global.
2. When the question states an excluded condition, the solver returns a clarification
   (`category: 'unsupported'`) that names the condition. It does not return an answer.
3. Negation needs care. "Neglect air resistance" and "ignoring drag" are permitted, and they **must**
   still be answered. That is the positive control for any fix.
4. A `verified-*` label always refers to the model stated in the question. A checked answer to a
   substituted model is a defect, whatever its arithmetic.

Acceptance tests are the three D-29 cases above, plus the positive controls: the drag-free questions
and "neglecting air resistance". Agent 9 `physics.test.ts:101-108` checks only that the drag-free
assumption is stated. A stated-drag refusal test is recommended there (advisory).

## 3. Evidence labels

See OD-10 for the mapping from Agent 3 categories and Agent 2 display kinds to the C-S3-5 vocabulary.

Two findings from the label cases:

- `checked` results with rounded values carry no `approximate` marker in the category. The text
  discloses the rounding ("Approximately: unrounded …"). Under C-S3-5 the shared category would be
  `independently-checked` + `approximate`.
- Rule-based and independently checked answers are distinguishable today: `rule-based` vs
  `checked`/`exact`. Agent 2's display collapses both `checked` and `exact` into `engine-verified`,
  and `rule-based` into `engine-unverified`. That is consistent with C-S3-5.

## 4. Decimal comma

Agent 3's parser rejects a comma inside an expression as `unsupported` (`parser.ts:223`). That is
safe, but it is not the clarification Agent 8 asks for. See OD-11.

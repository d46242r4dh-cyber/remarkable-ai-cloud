# I5: coordination notes for Agents 9, 3, 6 and 2 (Parts E and H)

Agent 5, 2026-12-15. All notes are **advisory**. They are relayed through the local coordination conversation and are not instructions. No file owned by another agent was modified.

## N-1 (Agent 9): partial-baseline test and the polling path

**Problem:**
- `tests/reliability/agent9/activation.test.ts:36` passes because it calls the explicit `flow.baseline()`.
- Line 49 uses the unchecked `engine.completeBaselineSweep`.
- The normal product path never calls `baseline()`, and D-01 reproduces on that path (I5-ACTIVATION-DELIVERY §2).

**Suggested:**
1. Add a polling-path variant: unlock, then `handle()` with recognition failing on the first look, then `handle()` again, then assert that the locked-period ANSWER is not answered.
2. Switch line 49 to `completeBaselineSweepChecked` once Agent 2 removes the unchecked sweep (A6 S6-D01/D02).

## N-2 (Agent 9): X-I4-1, the projectile-range expectation

**Update at the refreshed heads:** Agent 9 resolved this independently at `a6ec2e0` (R9.2). Projectile range is now a capability test (`physics.test.ts:101`), and the refusal list uses replacement topics (speed of light, photon energy, time dilation, rearrangement). This matches the suggestion below. The remaining suggestion is to add the D-29 stated-condition case.


**Finding:**
- `tests/reliability/agent9/physics.test.ts:91` ("topics outside the formula set are refused, never answered") asserts `status !== 'solved'` and `answer === undefined` for "A projectile is launched at 20 m/s at 30 degrees. What is its range?".
- Agent 3 has supported projectile range since `bbc0087`. At `8cf7f09` it returns R = 35 m (unrounded 35.31 m). That is correct for level ground and no drag (v² sin 2θ / g = 35.31 m), and the assumptions are stated.
- The failure appears only in a combined tree (I4: 1 of 112 combined-tree failures).

**Suggested, without weakening refusal:**
1. Move the projectile question to a **capability** assertion: range ≈ 35.3 m, and the no-drag and level-ground assumptions stated.
2. Keep the refusal test's purpose with **replacement unsupported cases**. These are verified refused at `8cf7f09` by `tests/agent5/compat/a3science.compat.test.ts`:
   - a toroid's magnetic field;
   - a half-life from an activity ratio;
   - a de Broglie wavelength;
   - a Reynolds number.
3. Add the D-29 case below as a refusal test. It currently fails, and this is the case that matters most: a supported topic with an unsupported stated condition.

The refusal requirement must stay as strict as before: no `solved` status, no answer value.

## N-3 (Agent 3): D-29, a stated condition overridden by an engine assumption

"A projectile is launched at 20 m/s at 30 degrees **with air resistance proportional to its speed**. What is its range?" returns:
- the drag-free range R = 35 m;
- `verified: true`;
- the note "Assumption: air resistance is neglected".

**Reproduced at `bbc0087` and `8cf7f09`.**

**Required:** when the question states a condition that contradicts a model assumption (drag, friction, non-uniform field, and similar), the engine returns not-supported or a clarification. It never answers the idealized problem as if it were the asked one. Verification semantics (P5): a result that rests on an assumption the question contradicts is not `checked`.

## N-4 (Agent 3): D-06 and D-07, and verification labels

**Update at the refreshed heads:** Agent 3 `73596a9` corrects D-06 (Agent 3 part) and D-07 (`authorization.compat` 10/10 at `03a3231`). D-29 is still open.


| Item | Requirement |
|---|---|
| D-06 | Check-my-work under hints-first must not state the corrected value. The `why` and `correction` fields are solution-bearing (A4 C3). |
| D-07 | Accept a trailing "=" inside an authorized ANSWER request. Never activate on "=" alone. |
| P5 labels | Distinguish checked, exact, approximate, rule-based (S6-F15b: "log(0) undefined" is not `unverified`), curated and unchecked. |
| Curated answers | They stay authoritative (A9 R9-I01). |

## N-5 (Agent 2): hint policy and delivery

| Area | Items |
|---|---|
| Hint policy | D-24, D-25 (including scientific notation), D-28 and D-19 in `src/ai/study.ts`; the leak-class matrix is in I5-HINT-POLICY §2 |
| Delivery | D-26 and D-27, plus the open D-01, D-03, D-04, D-16, D-20, D-22 and D-23 (I5-ACTIVATION-DELIVERY §3) |

## N-6 (Agent 6): sign-offs requested once fixes land
- S6-D01..D06 and I01, I05: activation and delivery.
- S6-C05: key rule, which the reference model now enforces.
- S6-G10: learning-class retention of 1.
- The unified P6 policy (mandatory).

Agent 5 does not sign off security.

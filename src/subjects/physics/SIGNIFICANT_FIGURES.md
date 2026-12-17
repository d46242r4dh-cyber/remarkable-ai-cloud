# Significant-figure and precision policy (Agent 3, Batch 4)

This policy replaces the Batch 3 rule. Batch 3 treated every whole number as having at least 2
significant figures. Batch 4 stops making that claim: a whole number written without a decimal
point does not say how precise it is.

## Precision classes

| Class | How it is recognised | Significant figures | Limits the answer? |
|---|---|---|---|
| Exact (defined constants, conversion factors such as 1 km = 1000 m, 1 rpm = 2π/60 rad/s) | Built in | Unlimited | No |
| Stated exact value (for example "from rest", "comes to rest") | Words in the question | Unlimited (0 exactly) | No |
| Counted quantity (for example "3 resistors") | No unit; never parsed as a measurement | Exact | No |
| Measured, explicit precision | Has a decimal point (`2.0`, `120.`) or is in scientific notation (`1.50 × 10^3`) | Every digit written | Yes |
| Measured, unspecified precision | A whole number with no decimal point (`2`, `120`, `150000`) | Only a range is known: from the certain digits (trailing zeros excluded) up to all digits | Yes, with a label (see below) |
| Assumed constant (g = 9.81 m/s²) | Added by the engine | 3 | Stated as an assumption |

Code: `sigFigInfo(digits)` in `quantities.ts` returns `{ min, max, precision }`.
- `sigFigInfo('120')` → `{ min: 2, max: 3, precision: 'unspecified' }`.
- `sigFigInfo('2')` → `{ min: 1, max: 1, precision: 'unspecified' }`.
- `sigFigInfo('2.0')` → `{ min: 2, max: 2, precision: 'explicit' }`.

## Rounding rules

1. Intermediate steps keep full precision; the steps show values to 8 significant figures. Rounding
   happens once, at the final answer, and the unrounded value is kept in `answer.approximate`.
2. Multiplication and division: the final answer uses the fewest significant figures among the
   measured values used.
3. A value of unspecified precision contributes its certain digits. For rounding only, that count
   is raised to a working precision of 2. This is a presentation choice, not a claim about the data:
   - the notice names the values involved and says their precision is not stated, and that the
     rounding is an approximation choice;
   - the rounding step reads "a working precision" rather than "the fewest in the given data".
4. Scientific notation: the mantissa's digits are all significant (`3 × 10^3` has 1 significant
   figure).
5. Unit conversions keep the precision of the value being converted.

## Checking a student's answer

- Only digits that are certainly significant count toward over-precision. "150000 J" has 2 to 6
  significant figures, so it is accepted for an answer of 2 significant figures. "150000.0 J" has
  7 and is reported.
- Under-precision is not reported as an error; the expected rounding is shown instead.
- A value outside rounding tolerance is a value error, never a significant-figure error.

## Dimensional checks (already in place, unchanged)

- Every given unit must match the dimension of the quantity it is assigned to. A mismatch is
  reported as a unit error, and no value is invented.
- A requested unit (for example "in km/h") must have the dimension of the asked quantity:
  - if it does, the answer leads with that unit and the SI value follows in brackets;
  - if it does not, a notice explains the mismatch and the answer stays in SI.
- A student's answer in a unit of the wrong dimension is reported as a unit error.

## Changed expectations (my own earlier tests)

| Question | Before | After | Reason |
|---|---|---|---|
| "500 J input, 350 J useful, efficiency" | η = 0.700 | η = 0.70 (labelled) | 500 and 350 state no precision |
| "120 rpm, angular velocity" | ω = 12.6 rad/s | ω = 13 rad/s (labelled); "120. rpm" still gives 12.6 rad/s | Only the 2 certain digits of 120 are used |

No other agent's test expectations depend on these values (verified with the Agent 6 and Agent 9
suites at the Batch 4 head).

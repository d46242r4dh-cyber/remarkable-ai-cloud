# Calibration tools: simulated validation

> **SIMULATED reader outputs with invented error rates (benchmarks/agent8/lib/synthetic.ts). Validates the tools only. No model was run; these are not accuracy figures.**

## Per class (reader A)

| Class | Items | Missing confidence | Accuracy [95 % Wilson] | ECE | Overconfident wrong (≥ 0.9) | Underconfident right (< 0.5 or missing) |
|---|---|---|---|---|---|---|
| command | 120 | 4 | 0.967 [0.917, 0.987] | 0.095 | 0 | 4 |
| math | 180 | 9 | 0.761 [0.694, 0.818] | 0.197 | 21 | 7 |
| text | 180 | 4 | 0.822 [0.760, 0.871] | 0.102 | 12 | 4 |

## Two readers

| Subset | Items | Agreement | Both wrong | Agreed errors | P(wrong ∣ agree) [95 % upper] | Error-correlation lift | Phi |
|---|---|---|---|---|---|---|---|
| all | 480 | 0.796 | 33 | 29 | 0.076 [0.102] | 2.48 | 0.30 |
| ambiguous pairs | 57 | 0.789 | 27 | 27 | 0.600 [0.723] | 1.42 | 0.58 |

A lift above 1 means the readers fail together. Agreement then carries less information than independence would suggest.

## Held-out threshold selection

| Class | Target wrong-accept rate | Floor | Threshold (selection split) | Evaluation: accepted / wrong | Evaluation wrong rate [95 % upper] | Coverage |
|---|---|---|---|---|---|---|
| text | 0.05 | 0.5 | none: always clarify | 0 / 0 | — [—] | 0.000 |
| text | 0.1 | 0.5 | none: always clarify | 0 / 0 | — [—] | 0.000 |
| text | 0.15 | 0.5 | none: always clarify | 0 / 0 | — [—] | 0.000 |
| math | 0.05 | 0.5 | none: always clarify | 0 / 0 | — [—] | 0.000 |
| math | 0.1 | 0.5 | none: always clarify | 0 / 0 | — [—] | 0.000 |
| math | 0.15 | 0.5 | none: always clarify | 0 / 0 | — [—] | 0.000 |
| command | 0.05 | 0.9 | none: always clarify | 0 / 0 | — [—] | 0.000 |
| command | 0.1 | 0.9 | 0.9 | 27 / 0 | 0.000 [0.105] | 0.563 |
| command | 0.15 | 0.9 | 0.9 | 27 / 0 | 0.000 [0.105] | 0.563 |

## Sample size for "zero observed" claims (95 %)

| Target rate | Trials with zero events needed |
|---|---|
| 0.1 | 29 |
| 0.05 | 59 |
| 0.01 | 299 |
| 0.005 | 598 |
| 0.001 | 2995 |

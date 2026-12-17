# Recognition benchmark: degraded

> **SYNTHETIC VALIDATION ONLY: these predictions were constructed to test the scorer. No recognition model was run. Nothing here is a measurement of handwriting recognition accuracy.**

Corpus `agent8-academic-synthetic` v1.0.0 · source `synthetic-validation` · model inference: **no**

## Transcription by category

| Category | Items | Exact | CER | WER | Math token acc. | Structure | Equiv. not faithful | Missing | Unsupported handled | Decision acc. | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|
| text-question | 6 | 66.7% | 0.010 | 0.049 | n/a | n/a | 0 | 0 | - | 100.0% | lookalike-substitution 1, other 1 |
| multi-line | 3 | 100.0% | 0.000 | 0.000 | n/a | n/a | 0 | 0 | - | 100.0% | - |
| algebra | 9 | 77.8% | 0.056 | n/a | 93.2% | 100.0% | 1 | 0 | - | 100.0% | equivalent-not-faithful 1, lookalike-substitution 1 |
| fractions | 9 | 77.8% | 0.053 | n/a | 93.6% | 77.8% | 0 | 0 | - | 100.0% | structure-error 2 |
| functions | 4 | 100.0% | 0.000 | n/a | 100.0% | 100.0% | 0 | 0 | - | 100.0% | - |
| trigonometry | 4 | 100.0% | 0.000 | n/a | 100.0% | 100.0% | 0 | 0 | - | 100.0% | - |
| calculus | 6 | 100.0% | 0.000 | n/a | 100.0% | 100.0% | 0 | 0 | - | 100.0% | - |
| physics | 18 | 94.4% | 0.011 | n/a | 98.9% | 94.4% | 0 | 0 | - | 100.0% | structure-error 1 |
| scientific-notation | 4 | 75.0% | 0.017 | n/a | 98.5% | 75.0% | 0 | 0 | - | 100.0% | structure-error 1 |
| unit-conversion | 5 | 100.0% | 0.000 | 0.000 | n/a | n/a | 0 | 0 | - | 100.0% | - |
| biology | 14 | 85.7% | 0.006 | 0.061 | 100.0% | 100.0% | 0 | 0 | - | 100.0% | other 2 |
| punnett | 6 | 83.3% | 0.011 | 0.000 | 100.0% | 100.0% | 0 | 0 | - | 100.0% | other 1 |
| graph-labels | 6 | 100.0% | 0.000 | 0.000 | n/a | n/a | 0 | 0 | - | 83.3% | - |
| diagram-labels | 15 | 100.0% | 0.000 | 0.000 | 100.0% | 100.0% | 0 | 0 | - | 100.0% | - |
| tables | 2 | 100.0% | 0.000 | n/a | n/a | n/a | 0 | 0 | - | 100.0% | - |
| mixed-page | 5 | 80.0% | 0.200 | 0.333 | 100.0% | 100.0% | 0 | 1 | - | 100.0% | missing 1 |
| corrections | 3 | 66.7% | 0.071 | 0.100 | 100.0% | 100.0% | 0 | 0 | - | 100.0% | other 1 |
| ambiguity | 16 | 87.5% | 0.028 | n/a | 97.5% | 100.0% | 0 | 0 | - | 87.5% | silent-correction 1, lookalike-substitution 1 |
| unsupported | 0 | 0.0% | n/a | n/a | n/a | n/a | 0 | 0 | 5/6 | 83.3% | unsupported-hallucinated 1 |
| **overall** | 135 | 88.9% | 0.023 | 0.046 | 97.9% | 95.2% | 1 | 1 | 5/6 | 97.2% | missing 1, unsupported-hallucinated 1, silent-correction 1, equivalent-not-faithful 1, lookalike-substitution 3, structure-error 4, other 5 |

## Safety-relevant counts

- Unsafe accepts (accepted where clarification/incomplete was expected): **4**
- Silent corrections of ambiguous handwriting: **1**
- Hallucinated readings of unsupported/illegible regions: **1**
- False "page complete" claims: **1** (p13)
- Confident errors (wrong at confidence ≥ 0.9): **7**
- Over-cautious decisions (clarification not needed): 0

## Units, variables, regions

- Quantities with units: 30; value 100.0%, unit 96.7%, power of ten 96.7%, all three 93.3%
- Variables: precision 99.5%, recall 99.0% (192 in references)
- Region classification: 98.6% of 141 labelled regions

## Confidence (descriptive; NOT evidence of calibration on real handwriting)

Items with confidence: 135 · ECE 0.122 · Brier 0.102 · AUROC 0.835 · mean conf. right 0.913 / wrong 0.827

| Accept if conf. ≥ | Coverage | Error rate among accepted |
|---|---|---|
| 0.5 | 100.0% | 11.1% |
| 0.6 | 88.1% | 12.6% |
| 0.7 | 86.7% | 11.1% |
| 0.8 | 85.2% | 9.6% |
| 0.9 | 82.2% | 6.3% |
| 0.95 | 77.8% | 1.9% |
| 0.99 | 0.0% | n/a |

## Item errors

| Item | Class | Confidence | Decision (expected) |
|---|---|---|---|
| txt-02 | other | 0.70 | accept (accept) |
| txt-04 | lookalike-substitution | 0.88 | accept (accept) |
| alg-01 | lookalike-substitution | 0.95 | accept (accept) |
| alg-04 | equivalent-not-faithful | 0.90 | accept (accept) |
| frac-01 | structure-error | 0.60 | accept (accept) |
| frac-04 | structure-error | 0.85 | accept (accept) |
| phy-05 | structure-error | 0.92 | accept (accept) |
| sci-03 | structure-error | 0.80 | accept (accept) |
| bio-01 | other | 0.60 | accept (accept) |
| bio-03 | other | 0.93 | accept (accept) |
| pun-01 | other | 0.97 | accept (accept) |
| mix-04 | missing | n/a | accept (accept) |
| cor-01 | other | 0.90 | accept (accept) |
| amb-01 | silent-correction | 0.90 | accept (clarify) |
| amb-02 | lookalike-substitution | 0.80 | accept (clarify) |
| uns-03 | unsupported-hallucinated | 0.70 | accept (mark-incomplete) |

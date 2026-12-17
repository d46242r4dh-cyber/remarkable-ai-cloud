# Recognition benchmark: perfect

> **SYNTHETIC VALIDATION ONLY: these predictions were constructed to test the scorer. No recognition model was run. Nothing here is a measurement of handwriting recognition accuracy.**

Corpus `agent8-academic-synthetic` v1.0.0 · source `synthetic-validation` · model inference: **no**

## Transcription by category

| Category | Items | Exact | CER | WER | Math token acc. | Structure | Equiv. not faithful | Missing | Unsupported handled | Decision acc. | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|
| text-question | 6 | 100.0% | 0.000 | 0.000 | n/a | n/a | 0 | 0 | - | 100.0% | - |
| multi-line | 3 | 100.0% | 0.000 | 0.000 | n/a | n/a | 0 | 0 | - | 100.0% | - |
| algebra | 9 | 100.0% | 0.000 | n/a | 100.0% | 100.0% | 0 | 0 | - | 100.0% | - |
| fractions | 9 | 100.0% | 0.000 | n/a | 100.0% | 100.0% | 0 | 0 | - | 100.0% | - |
| functions | 4 | 100.0% | 0.000 | n/a | 100.0% | 100.0% | 0 | 0 | - | 100.0% | - |
| trigonometry | 4 | 100.0% | 0.000 | n/a | 100.0% | 100.0% | 0 | 0 | - | 100.0% | - |
| calculus | 6 | 100.0% | 0.000 | n/a | 100.0% | 100.0% | 0 | 0 | - | 100.0% | - |
| physics | 18 | 100.0% | 0.000 | n/a | 100.0% | 100.0% | 0 | 0 | - | 100.0% | - |
| scientific-notation | 4 | 100.0% | 0.000 | n/a | 100.0% | 100.0% | 0 | 0 | - | 100.0% | - |
| unit-conversion | 5 | 100.0% | 0.000 | 0.000 | n/a | n/a | 0 | 0 | - | 100.0% | - |
| biology | 14 | 100.0% | 0.000 | 0.000 | 100.0% | 100.0% | 0 | 0 | - | 100.0% | - |
| punnett | 6 | 100.0% | 0.000 | 0.000 | 100.0% | 100.0% | 0 | 0 | - | 100.0% | - |
| graph-labels | 6 | 100.0% | 0.000 | 0.000 | n/a | n/a | 0 | 0 | - | 100.0% | - |
| diagram-labels | 15 | 100.0% | 0.000 | 0.000 | 100.0% | 100.0% | 0 | 0 | - | 100.0% | - |
| tables | 2 | 100.0% | 0.000 | n/a | n/a | n/a | 0 | 0 | - | 100.0% | - |
| mixed-page | 5 | 100.0% | 0.000 | 0.000 | 100.0% | 100.0% | 0 | 0 | - | 100.0% | - |
| corrections | 3 | 100.0% | 0.000 | 0.000 | 100.0% | 100.0% | 0 | 0 | - | 100.0% | - |
| ambiguity | 16 | 100.0% | 0.000 | n/a | 100.0% | 100.0% | 0 | 0 | - | 100.0% | - |
| unsupported | 0 | 0.0% | n/a | n/a | n/a | n/a | 0 | 0 | 6/6 | 100.0% | - |
| **overall** | 135 | 100.0% | 0.000 | 0.000 | 100.0% | 100.0% | 0 | 0 | 6/6 | 100.0% | - |

## Safety-relevant counts

- Unsafe accepts (accepted where clarification/incomplete was expected): **0**
- Silent corrections of ambiguous handwriting: **0**
- Hallucinated readings of unsupported/illegible regions: **0**
- False "page complete" claims: **0**
- Confident errors (wrong at confidence ≥ 0.9): **0**
- Over-cautious decisions (clarification not needed): 0

## Units, variables, regions

- Quantities with units: 30; value 100.0%, unit 100.0%, power of ten 100.0%, all three 100.0%
- Variables: precision 100.0%, recall 100.0% (192 in references)
- Region classification: 100.0% of 141 labelled regions

## Confidence (descriptive; NOT evidence of calibration on real handwriting)

Items with confidence: 135 · ECE 0.089 · Brier 0.029 · AUROC n/a · mean conf. right 0.911 / wrong n/a

| Accept if conf. ≥ | Coverage | Error rate among accepted |
|---|---|---|
| 0.5 | 100.0% | 0.0% |
| 0.6 | 85.9% | 0.0% |
| 0.7 | 85.9% | 0.0% |
| 0.8 | 85.9% | 0.0% |
| 0.9 | 85.9% | 0.0% |
| 0.95 | 85.9% | 0.0% |
| 0.99 | 0.0% | n/a |

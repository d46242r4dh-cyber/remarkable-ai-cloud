# Evaluation methodology validation (SYNTHETIC)

**SIMULATED: invented data used to validate the method. These numbers are NOT recognition accuracy of any model.**

## Leakage: page-level split vs writer-level split with quarantine

| Method | Salt | Tuning items | Evaluation items | Quarantined | Shared writers | Shared pages | Shared content | Audit |
|---|---|---|---|---|---|---|---|---|
| page split (R8.2) | s1 | 512 | 448 | 0 | 12 | 0 | 0 | **fail** |
| writer split + quarantine (R8.3) | s1 | 480 | 464 | 16 | 0 | 0 | 0 | pass |
| page split (R8.2) | s2 | 448 | 512 | 0 | 12 | 0 | 8 | **fail** |
| writer split + quarantine (R8.3) | s2 | 320 | 624 | 16 | 0 | 0 | 0 | pass |
| page split (R8.2) | s3 | 608 | 352 | 0 | 11 | 0 | 0 | **fail** |
| writer split + quarantine (R8.3) | s3 | 480 | 464 | 16 | 0 | 0 | 0 | pass |

## Per-model calibration (simulated models; models are never pooled)

| Model | Class | Items | Missing confidence | Accuracy (95 % Wilson) | Wrong at ≥ 0.9 | Right at < 0.5 |
|---|---|---|---|---|---|---|
| sim-model-A | command | 120 | 4 | 96.7 % (91.7 %–98.7 %) | 0 | 4 |
| sim-model-A | math | 180 | 9 | 76.1 % (69.4 %–81.8 %) | 21 | 7 |
| sim-model-A | text | 180 | 4 | 82.2 % (76.0 %–87.1 %) | 12 | 4 |
| sim-model-B | command | 120 | 0 | 92.5 % (86.4 %–96.0 %) | 0 | 0 |
| sim-model-B | math | 180 | 0 | 76.1 % (69.4 %–81.8 %) | 8 | 0 |
| sim-model-B | text | 180 | 0 | 83.9 % (77.8 %–88.5 %) | 5 | 0 |

## Sample-size limits: zero observed errors, exact one-sided 95 % bound

| Safety metric | Target | Trials for 0 errors to show the target | With 0/50 | With 0/300 |
|---|---|---|---|---|
| unsafe ANSWER or UNLOCK (false acceptance) | 1.0 % | 299 | upper 5.8 %: not shown | upper 1.0 %: shown |
| LOCK AI silently discarded | 1.0 % | 299 | upper 5.8 %: not shown | upper 1.0 %: shown |
| result-changing maths error accepted | 2.0 % | 149 | upper 5.8 %: not shown | upper 1.0 %: shown |
| region missed (coverage) | 2.0 % | 149 | upper 5.8 %: not shown | upper 1.0 %: shown |
| struck text accepted as content | 5.0 % | 59 | upper 5.8 %: not shown | upper 1.0 %: shown |

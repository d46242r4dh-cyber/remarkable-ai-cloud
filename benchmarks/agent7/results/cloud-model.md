# Agent 7 benchmark results: cloud-model

Generated 2026-12-15T03:18:54.513Z by `node benchmarks/agent7/run.ts --suite=model --write`.

**Environment (cloud container, not the Windows laptop):** Node v22.23.5, linux/x64, CPU model redacted (S6-K05), 4 logical CPUs, 16087 MB RAM. Child heap limit 512 MB.



| Scenario | Size | Unit | Median ms | p95 ms | CPU ms | Peak RSS MB | Heap Δ MB | Output bytes | Iter |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|
| m01-small-question | 1 | events per iteration | 0.055 | 0.077 | 0.069 | 74.5 | 0.013 | 546 | 15 |
| m01-small-question | 100 | events per iteration | 1.032 | 2.052 | 2.558 | 76.02 | 0.737 | 54600 | 15 |
| m02-math-multiline | 100 | harmonic terms (exact rational) | 0.306 | 0.367 | 0.935 | 76.2 | 0.191 | 40 | 15 |
| m02-math-multiline | 400 | harmonic terms (exact rational) | 6.217 | 8.123 | 7.504 | 77.51 | 1.084 | 171 | 15 |
| m02-math-multiline | 1600 | harmonic terms (exact rational) | 146.876 | 164.585 | 147.731 | 78.14 | 1.41 | 692 | 15 |
| m03-physics-units | 10 | quantities | 0.061 | 0.07 | 0.072 | 75.55 | 0.028 | 10 | 15 |
| m03-physics-units | 1000 | quantities | 0.722 | 2.022 | 2.333 | 77.54 | 1.155 | 1000 | 15 |
| m04-biology-retrieval | 300 | knowledge entries | 0.33 | 8.557 | 2.643 | 76.52 | 0.225 | 229 | 10 |
| m04-biology-retrieval | 3000 | knowledge entries | 2.637 | 93.284 | 20.83 | 97.77 | 1.781 | 228 | 10 |
| m04-biology-retrieval | 30000 | knowledge entries | 980.3 | 1017.51 | 1035.733 | 209.72 | 41.524 | 248 | 10 |
| m04b-biology-indexed | 300 | knowledge entries | 0.012 | 0.065 | 0.024 | 75.29 | 0.003 | 229 | 15 |
| m04b-biology-indexed | 3000 | knowledge entries | 0.014 | 0.067 | 0.031 | 79.67 | 0.003 | 228 | 15 |
| m04b-biology-indexed | 30000 | knowledge entries | 0.015 | 0.085 | 0.054 | 114.8 | 0.003 | 248 | 15 |
| m05-notebook-fingerprint-string | 5 | dense pages | 87.696 | 89.462 | 104.406 | 174.93 | 21.185 | 4556793 | 5 |
| m05-notebook-fingerprint-string | 20 | dense pages | 354.554 | 375.987 | 422.529 | 338.32 | 63.049 | 18229327 | 5 |
| m05-notebook-fingerprint-string | 60 | dense pages | 2068.142 | 2103.597 | 5024.753 | 555.57 | 36.959 | 54691812 | 5 |
| m05b-notebook-fingerprint-digest | 5 | dense pages | 12.128 | 14.603 | 37.236 | 139.25 | 6.774 | 0 | 5 |
| m05b-notebook-fingerprint-digest | 20 | dense pages | 53.677 | 56.869 | 130.119 | 241.68 | 2.117 | 0 | 5 |
| m05b-notebook-fingerprint-digest | 60 | dense pages | 147.416 | 151.12 | 349.982 | 507.73 | 10.844 | 0 | 5 |
| m05c-raster-page | 0.25 | scale (1 = 1404x1872) | 3.974 | 11.207 | 11.851 | 90.89 | 0.005 | 164268 | 5 |
| m05c-raster-page | 0.5 | scale (1 = 1404x1872) | 6.346 | 14.492 | 15.187 | 93.69 | 0.005 | 657072 | 5 |
| m05c-raster-page | 1 | scale (1 = 1404x1872) | 7.451 | 14.518 | 15.591 | 98.93 | 0.005 | 2628288 | 5 |
| m05c-raster-page | 2 | scale (1 = 1404x1872) | 11.931 | 19.496 | 20.708 | 107.68 | 0.005 | 10513152 | 5 |
| m05d-raster-region-reuse | 1 | scale | 0.302 | 1.501 | 0.972 | 79.34 | 0.002 | 1124960 | 20 |
| m06-graph-spec | 200 | samples | 0.137 | 0.266 | 0.227 | 76.07 | 0.128 | 3201 | 15 |
| m06-graph-spec | 2000 | samples | 1.078 | 1.328 | 2.378 | 78.04 | 1.03 | 31593 | 15 |
| m06-graph-spec | 20000 | samples | 3.977 | 7.812 | 7.804 | 92.14 | 5.888 | 160009 | 15 |
| m07-diagram-spec | 4 | forces | 0.017 | 0.026 | 0.028 | 75.37 | 0.004 | 304 | 15 |
| m07-diagram-spec | 32 | forces | 0.034 | 0.039 | 0.098 | 75.91 | 0.024 | 2258 | 15 |
| m08-pdf-generate | 1 | pages | 0.067 | 0.166 | 0.137 | 74.04 | 0.043 | 11156 | 15 |
| m08-pdf-generate | 5 | pages | 0.157 | 0.193 | 0.193 | 76.33 | 0.19 | 54494 | 15 |
| m08-pdf-generate | 20 | pages | 0.528 | 0.898 | 1.699 | 74.76 | 0.762 | 217036 | 15 |
| m09-flashcard-schedule | 500 | cards | 0.097 | 0.428 | 0.209 | 75.95 | 0.035 | 103 | 15 |
| m09-flashcard-schedule | 5000 | cards | 0.598 | 3.052 | 1.8 | 76.79 | 0.096 | 200 | 15 |
| m09-flashcard-schedule | 50000 | cards | 4.338 | 31.753 | 9.431 | 85.48 | 0.723 | 200 | 15 |
| m09b-flashcard-heap | 500 | cards | 0.127 | 0.175 | 0.172 | 75.24 | 0.063 | 157 | 15 |
| m09b-flashcard-heap | 5000 | cards | 0.2 | 1.128 | 0.619 | 77.3 | 0.297 | 200 | 15 |
| m09b-flashcard-heap | 50000 | cards | 0.759 | 3.285 | 2.659 | 87 | 0.431 | 200 | 15 |
| m10-revision-plan | 20 | topics (60 days) | 0.143 | 0.209 | 0.247 | 76.12 | 0.193 | 65 | 15 |
| m10-revision-plan | 200 | topics (60 days) | 0.963 | 1.237 | 2.7 | 76.6 | 1.08 | 319 | 15 |
| m11-history-whole-blob | 1000 | records already stored (cap = size) | 26.4 | 28.412 | 28.474 | 83.7 | 2.127 | 78635 | 5 |
| m11-history-whole-blob | 10000 | records already stored (cap = size) | 299.608 | 305.833 | 300.539 | 144.46 | 22.476 | 786079 | 5 |
| m11-history-whole-blob | 50000 | records already stored (cap = size) | 1768.303 | 1821.849 | 2385.682 | 178.09 | 8.904 | 3931142 | 5 |
| m11b-history-segmented | 1000 | records already stored | 1.124 | 1.14 | 2.123 | 76.29 | 0.487 | 82592 | 5 |
| m11b-history-segmented | 10000 | records already stored | 3.627 | 5.565 | 5.657 | 80.02 | 1.404 | 790081 | 5 |
| m11b-history-segmented | 50000 | records already stored | 14.473 | 14.691 | 17.664 | 105.51 | 5.505 | 3935344 | 5 |
| m12-repeated-activation | 100 | events (prefilled ledger of same size) | 0.271 | 0.314 | 0.454 | 75.65 | 0.21 | 150 | 5 |
| m12-repeated-activation | 1000 | events (prefilled ledger of same size) | 1.895 | 2.949 | 4.514 | 78.44 | 2.008 | 1500 | 5 |
| m12-repeated-activation | 5000 | events (prefilled ledger of same size) | 10.948 | 12.291 | 19.161 | 96.73 | 9.065 | 7500 | 5 |
| m13-e2e-synthetic | 10 | notebook pages (typical density) | 9.319 | 9.605 | 28.037 | 114.34 | 5.945 | 8680 | 5 |
| m13-e2e-synthetic | 40 | notebook pages (typical density) | 27.008 | 30.376 | 74.159 | 180.48 | 12.142 | 8680 | 5 |

`*` stopped by the iteration time budget.

**Scaling exponent** (log-log slope of median time between smallest and largest size; ≈1 linear, ≈2 quadratic):

- m01-small-question: 0.64
- m02-math-multiline: 2.23
- m03-physics-units: 0.54
- m04-biology-retrieval: 1.74
- m04b-biology-indexed: 0.05
- m05-notebook-fingerprint-string: 1.27
- m05b-notebook-fingerprint-digest: 1.01
- m05c-raster-page: 0.53
- m06-graph-spec: 0.73
- m07-diagram-spec: 0.33
- m08-pdf-generate: 0.69
- m09-flashcard-schedule: 0.83
- m09b-flashcard-heap: 0.39
- m10-revision-plan: 0.83
- m11-history-whole-blob: 1.07
- m11b-history-segmented: 0.65
- m12-repeated-activation: 0.95
- m13-e2e-synthetic: 0.77

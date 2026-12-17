# Agent 7 benchmark results: cloud-probe-p72-a4-4e74927

Generated 2026-12-15T04:50:42.602Z by `node benchmarks/agent7/run.ts --suite=probe --write --tag=p72-a4-4e74927`.

**Environment (cloud container, not the Windows laptop):** Node v22.23.5, linux/x64, CPU model redacted (S6-K05), 4 logical CPUs, 16087 MB RAM. Child heap limit 512 MB.

**Probed checkouts (read-only):** a4 @ `4e74927ae25f`

| Scenario | Size | Unit | Median ms | p95 ms | CPU ms | Peak RSS MB | Heap Δ MB | Output bytes | Iter |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|
| p-a4-deck-build | 100 | cards added | 2.527 | 2.661 | 4.189 | 93.45 | 1.043 | 100 | 3 |
| p-a4-deck-build | 500 | cards added | 26.628 | 29.749 | 31.475 | 95.63 | 3.78 | 200 | 3 |
| p-a4-deck-build | 2000 | cards added | 327.767 | 369.483 | 364.161 | 105.7 | 4.698 | 200 | 3 |
| p-a4-review-due | 100 | cards in deck | 2.517 | 2.945 | 4.624 | 89.25 | 1.135 | 100 | 5 |
| p-a4-review-due | 500 | cards in deck | 30.364 | 34.145 | 40.879 | 97.13 | 2.547 | 200 | 5 |
| p-a4-review-due | 2000 | cards in deck | 416.392 | 438.838 | 427.16 | 113.68 | 5.55 | 200 | 5 |
| p-a4-dedupe | 100 | cards in deck | 17.398 | 17.624 | 25.306 | 96.86 | 2.185 | 29 | 3 |
| p-a4-dedupe | 500 | cards in deck | 409.738 | 423.627 | 416.947 | 96.13 | 3.518 | 29 | 3 |
| p-a4-dedupe | 2000 | cards in deck | 5928.299 | 6248.238 | 6021.576 | 97.77 | 6.661 | 30 | 3 |
| p-a4-deck-persist | 100 | cards in deck | 2.972 | 3.016 | 4.442 | 93.98 | 1.542 | 33014 | 5 |
| p-a4-deck-persist | 500 | cards in deck | 13.722 | 17.703 | 21.906 | 102.65 | 7.345 | 166471 | 5 |
| p-a4-deck-persist | 2000 | cards in deck | 53.098 | 58.05 | 64.043 | 130.52 | 6.971 | 670672 | 5 |
| p-a4-revision-plan | 4 | topics | 2.696 | 4.285 | 7.852 | 94.14 | 3.819 | 191357 | 10 |
| p-a4-revision-plan | 40 | topics | 12.908 | 15.147 | 21.148 | 96.18 | 3.383 | 185763 | 10 |
| p-a4-memory-record | 100 | events already in scope (cap 2000) | 77.776 | 79.768 | 75.809 | 90.04 | 1.46 | 39710 | 3 |
| p-a4-memory-record | 1000 | events already in scope (cap 2000) | 326.088 | 329.548 | 323.379 | 146.83 | 13.133 | 182031 | 3 |
| p-a4-memory-record | 2000 | events already in scope (cap 2000) | 539.978 | 540.702 | 534.932 | 160.92 | 16.874 | 316436 | 3 |
| p-a4-memory-disabled | 50 | record calls | 0.115 | 0.131 | 0.129 | 91.52 | 0.152 | 0 | 5 |
| p-a4-exam-build | 500 | bank questions | 1.115 | 1.238 | 2.432 | 97.05 | 2.914 | 43929 | 5 |
| p-a4-exam-build | 5000 | bank questions | 18.958 | 27.984 | 23.692 | 119.33 | 9.573 | 46810 | 5 |

`*` stopped by the iteration time budget.

**Scaling exponent** (log-log slope of median time between smallest and largest size; ≈1 linear, ≈2 quadratic):

- p-a4-deck-build: 1.62
- p-a4-review-due: 1.71
- p-a4-dedupe: 1.95
- p-a4-deck-persist: 0.96
- p-a4-revision-plan: 0.68
- p-a4-memory-record: 0.65
- p-a4-exam-build: 1.23

# Agent 7 benchmark results: cloud-probe-post-cutoff-a4-29175a8

Generated 2026-12-15T07:11:04.126Z by `node benchmarks/agent7/run.ts --suite=probe --write --tag=post-cutoff-a4-29175a8`.

**Environment (cloud container, not the Windows laptop):** Node v22.23.5, linux/x64, CPU model redacted (S6-K05), 4 logical CPUs, 16087 MB RAM. Child heap limit 512 MB.

**Probed checkouts (read-only):** a1 @ `874e50ee7f38`, a2 @ `a945a1b3f3b5`, a3 @ `db1d9ab5114d`, a4 @ `29175a869bf7`

| Scenario | Size | Unit | Median ms | p95 ms | CPU ms | Peak RSS MB | Heap Δ MB | Output bytes | Iter |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|
| p-a4-deck-build | 100 | cards added | 3.958 | 3.968 | 6.623 | 104.2 | 0.956 | 100 | 3 |
| p-a4-deck-build | 500 | cards added | 34.483 | 37.651 | 38.585 | 112.27 | 3.79 | 200 | 3 |
| p-a4-deck-build | 2000 | cards added | 567.752 | 614.92 | 609.705 | 130.38 | 15.704 | 200 | 3 |
| p-a4-review-due | 100 | cards in deck | 2.97 | 6.405 | 7.586 | 97.59 | 1.05 | 100 | 5 |
| p-a4-review-due | 500 | cards in deck | 35.949 | 53.464 | 45.927 | 112.17 | 4.521 | 200 | 5 |
| p-a4-review-due | 2000 | cards in deck | 537.576 | 612.04 | 559.122 | 130.55 | 14.848 | 200 | 5 |
| p-a4-dedupe | 100 | cards in deck | 2.513 | 2.554 | 3.812 | 104.14 | 0.309 | 29 | 3 |
| p-a4-dedupe | 500 | cards in deck | 29.165 | 31.026 | 40.53 | 107.34 | 1.522 | 29 | 3 |
| p-a4-dedupe | 2000 | cards in deck | 459.015 | 647.284 | 527.244 | 105.69 | 5.98 | 30 | 3 |
| p-a4-deck-persist | 100 | cards in deck | 4.248 | 4.359 | 6.609 | 107.29 | 1.427 | 33014 | 5 |
| p-a4-deck-persist | 500 | cards in deck | 12.184 | 13.303 | 19.704 | 111.2 | 6.804 | 166471 | 5 |
| p-a4-deck-persist | 2000 | cards in deck | 52.509 | 54.774 | 62.48 | 140.12 | 6.419 | 670672 | 5 |
| p-a4-revision-plan | 4 | topics | 4.66 | 5.925 | 10.639 | 110.69 | 3.873 | 191357 | 10 |
| p-a4-revision-plan | 40 | topics | 22.042 | 24.28 | 32.308 | 103.41 | 3.292 | 185763 | 10 |
| p-a4-memory-record | 100 | events already in scope (cap 2000) | 58.799 | 63.961 | 65.668 | 109.01 | 3.917 | 39710 | 3 |
| p-a4-memory-record | 1000 | events already in scope (cap 2000) | 342.939 | 358.137 | 332.845 | 154.56 | 9.852 | 182031 | 3 |
| p-a4-memory-record | 2000 | events already in scope (cap 2000) | 631.363 | 701.783 | 610.38 | 170.43 | 20.766 | 316436 | 3 |
| p-a4-memory-disabled | 50 | record calls | 0.178 | 0.219 | 0.217 | 103.19 | 0.152 | 0 | 5 |
| p-a4-exam-build | 500 | bank questions | 1.251 | 1.302 | 2.553 | 99.85 | 2.933 | 46767 | 5 |
| p-a4-exam-build | 5000 | bank questions | 20.895 | 27.214 | 26.352 | 128.9 | 9.598 | 45745 | 5 |

`*` stopped by the iteration time budget.

**Scaling exponent** (log-log slope of median time between smallest and largest size; ≈1 linear, ≈2 quadratic):

- p-a4-deck-build: 1.66
- p-a4-review-due: 1.74
- p-a4-dedupe: 1.74
- p-a4-deck-persist: 0.84
- p-a4-revision-plan: 0.67
- p-a4-memory-record: 0.79
- p-a4-exam-build: 1.22

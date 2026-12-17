# Agent 7 benchmark results: cloud-probe-p72-helper

Generated 2026-12-15T04:33:45.483Z by `node benchmarks/agent7/run.ts --suite=probe --write --tag=p72-helper`.

**Environment (cloud container, not the Windows laptop):** Node v22.23.5, linux/x64, CPU model redacted (S6-K05), 4 logical CPUs, 16087 MB RAM. Child heap limit 512 MB.

**Probed checkouts (read-only):** a2 @ `6f586fcc1807`

| Scenario | Size | Unit | Median ms | p95 ms | CPU ms | Peak RSS MB | Heap Δ MB | Output bytes | Iter |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|
| p-a2-helper-bitmap | 256 | px side (2048 = HELPER_LIMITS max) | 1.241 | 3.736 | 4.572 | 90.33 | 2.796 | 87651 | 5 |
| p-a2-helper-bitmap | 1024 | px side (2048 = HELPER_LIMITS max) | 110.503 | 123.502 | 137.984 | 194.31 | 44.011 | 1398373 | 5 |
| p-a2-helper-bitmap | 2048 | px side (2048 = HELPER_LIMITS max) | 669.576 | 671.868 | 794.618 | 307.93 | 163.168 | 5592677 | 5 |
| p-a2-helper-strokes | 10000 | points (200k = HELPER_LIMITS max) | 2.386 | 2.586 | 4.94 | 90.45 | 0.949 | 137217 | 5 |
| p-a2-helper-strokes | 63000 | points (200k = HELPER_LIMITS max) | 9.513 | 9.932 | 14.688 | 102.78 | 2.554 | 852353 | 5 |
| p-a2-helper-strokes | 200000 | points (200k = HELPER_LIMITS max) | 32.075 | 37.121 | 41.383 | 132.63 | 6.46 | 2714112 | 5 |
| p-a2-helper-parse | 5 | candidates of 2,000 chars | 0.071 | 0.167 | 0.114 | 89.5 | 0.028 | 10315 | 10 |

`*` stopped by the iteration time budget.

**Scaling exponent** (log-log slope of median time between smallest and largest size; ≈1 linear, ≈2 quadratic):

- p-a2-helper-bitmap: 3.03
- p-a2-helper-strokes: 0.87

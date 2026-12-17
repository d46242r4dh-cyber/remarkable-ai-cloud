# Agent 7 benchmark results: cloud-probe-post-cutoff-a2-ddfc903

Generated 2026-12-15T07:01:16.619Z by `node benchmarks/agent7/run.ts --suite=probe --write --tag=post-cutoff-a2-ddfc903`.

**Environment (cloud container, not the Windows laptop):** Node v22.23.5, linux/x64, CPU model redacted (S6-K05), 4 logical CPUs, 16087 MB RAM. Child heap limit 512 MB.

**Probed checkouts (read-only):** a1 @ `874e50ee7f38`, a2 @ `ddfc903f616a`, a3 @ `db1d9ab5114d`, a4 @ `47ec426ff5a9`

| Scenario | Size | Unit | Median ms | p95 ms | CPU ms | Peak RSS MB | Heap Δ MB | Output bytes | Iter |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|
| p-a2-sha256 | 0.0625 | MB hashed | 0.446 | 0.477 | 0.464 | 100.05 | 0.005 | 32 | 5 |
| p-a2-sha256 | 1 | MB hashed | 13.857 | 14.351 | 17.241 | 101.62 | 0.005 | 32 | 5 |
| p-a2-sha256 | 4 | MB hashed | 31.139 | 36.426 | 34.054 | 98.64 | 0.005 | 32 | 5 |
| p-a2-segment-lines | 40 | strokes | 0.151 | 1.217 | 0.482 | 105.96 | 0.065 | 2 | 10 |
| p-a2-segment-lines | 250 | strokes | 1.145 | 1.24 | 3.422 | 108.59 | 0.528 | 10 | 10 |
| p-a2-segment-lines | 700 | strokes | 3.247 | 5.389 | 10.157 | 113.57 | 1.547 | 9 | 10 |
| p-a2-rasterize | 0.5 | scale | 19.861 | 22.94 | 30.685 | 113.73 | 2.998 | 683536 | 5 |
| p-a2-rasterize | 1 | scale | 32.626 | 36.281 | 43.897 | 116.02 | 2.711 | 2680960 | 5 |
| p-a2-activation-batch | 5 | pages (typical density) | 20.793 | 23.887 | 30.146 | 131.39 | 10.215 | 2 | 3 |
| p-a2-activation-batch | 20 | pages (typical density) | 102.924 | 103.904 | 127.018 | 156.51 | 4.395 | 2 | 3 |
| p-a2-activation-batch | 60 | pages (typical density) | 274.17 | 285.754 | 329.882 | 244.37 | 9.321 | 2 | 3 |
| p-a2-helper-bitmap | 256 | px side (2048 = HELPER_LIMITS max) | 3.032 | 3.467 | 4.113 | 102.53 | 0.342 | 87651 | 5 |
| p-a2-helper-bitmap | 1024 | px side (2048 = HELPER_LIMITS max) | 14.403 | 23.071 | 22.143 | 116.6 | 4.02 | 1398373 | 5 |
| p-a2-helper-bitmap | 2048 | px side (2048 = HELPER_LIMITS max) | 48.258 | 57.734 | 52.793 | 159.56 | 16.017 | 5592677 | 5 |
| p-a2-helper-strokes | 10000 | points (200k = HELPER_LIMITS max) | 2.516 | 3.197 | 5.79 | 107.36 | 1.022 | 137217 | 5 |
| p-a2-helper-strokes | 63000 | points (200k = HELPER_LIMITS max) | 10.224 | 11.517 | 16.204 | 110.64 | 2.685 | 852353 | 5 |
| p-a2-helper-strokes | 200000 | points (200k = HELPER_LIMITS max) | 30.825 | 39.972 | 42.175 | 132.93 | 6.667 | 2714112 | 5 |
| p-a2-helper-parse | 5 | candidates of 2,000 chars | 0.073 | 0.196 | 0.096 | 101.29 | 0.028 | 10315 | 10 |
| p-a2-render-pdf | 5 | paragraphs | 1.804 | 2.036 | 3.883 | 103.98 | 1.133 | 15185 | 5 |
| p-a2-render-pdf | 50 | paragraphs | 14.485 | 16.142 | 26.129 | 112.46 | 2.02 | 136887 | 5 |
| p-a2-render-pdf | 400 | paragraphs | 52.14 | 56.366 | 76.603 | 142.91 | 17.27 | 863970 | 5 |

`*` stopped by the iteration time budget.

**Scaling exponent** (log-log slope of median time between smallest and largest size; ≈1 linear, ≈2 quadratic):

- p-a2-sha256: 1.02
- p-a2-segment-lines: 1.07
- p-a2-rasterize: 0.72
- p-a2-activation-batch: 1.04
- p-a2-helper-bitmap: 1.33
- p-a2-helper-strokes: 0.84
- p-a2-render-pdf: 0.77

# Agent 7 benchmark results: cloud-probe-quick-p73-quick-heap192

Generated 2026-12-15T06:55:20.090Z by `node benchmarks/agent7/run.ts --suite=probe --quick --write --tag=p73-quick-heap192`.

**Environment (cloud container, not the Windows laptop):** Node v22.23.5, linux/x64, CPU model redacted (S6-K05), 4 logical CPUs, 16087 MB RAM. Child heap limit 192 MB.

**Probed checkouts (read-only):** a1 @ `874e50ee7f38`, a2 @ `a945a1b3f3b5`, a3 @ `db1d9ab5114d`, a4 @ `47ec426ff5a9`

| Scenario | Size | Unit | Median ms | p95 ms | CPU ms | Peak RSS MB | Heap Δ MB | Output bytes | Iter |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|
| p-a1-diff-pages | 5 | dense pages | 270.071 | 272.093 | 421.842 | 208.6 | 46.31 | 1 | 3 |
| p-a1-diff-pages | 20 | dense pages | ERROR: heap limit exceeded (child --max-old-space-size=192) | | | | | | |
| p-a1-diff-pages | 60 | dense pages | ERROR: heap limit exceeded (child --max-old-space-size=192) | | | | | | |
| p-a1-diff-listings | 100 | notebooks | 0.113 | 0.138 | 0.129 | 99.73 | 0.077 | 855 | 3 |
| p-a1-diff-listings | 1000 | notebooks | 0.801 | 0.965 | 2.787 | 99.71 | 0.683 | 8955 | 3 |
| p-a1-diff-listings | 10000 | notebooks | 7.641 | 8.01 | 14.045 | 111.09 | 6.667 | 98955 | 3 |
| p-a2-sha256 | 0.0625 | MB hashed | 15.054 | 20.878 | 23.393 | 104.3 | 1.069 | 32 | 3 |
| p-a2-sha256 | 1 | MB hashed | 47.303 | 69.18 | 63.302 | 111.16 | 3.617 | 32 | 3 |
| p-a2-sha256 | 4 | MB hashed | 167.31 | 171.62 | 168.723 | 116.18 | 5.101 | 32 | 3 |
| p-a2-segment-lines | 40 | strokes | 0.941 | 1.167 | 3.163 | 102.98 | 1.002 | 2 | 3 |
| p-a2-segment-lines | 250 | strokes | 0.918 | 1.136 | 3.052 | 106.7 | 0.533 | 10 | 3 |
| p-a2-segment-lines | 700 | strokes | 2.738 | 2.753 | 7.386 | 116.62 | 1.586 | 9 | 3 |
| p-a2-rasterize | 0.5 | scale | 19.77 | 20.194 | 31.298 | 116.13 | 2.942 | 683536 | 3 |
| p-a2-rasterize | 1 | scale | 15.409 | 20.871 | 29.158 | 115.87 | 2.89 | 2680960 | 3 |
| p-a2-activation-batch | 5 | pages (typical density) | 46.34 | 46.866 | 56.292 | 135.92 | 9.319 | 1 | 3 |
| p-a2-activation-batch | 20 | pages (typical density) | 177.313 | 194.405 | 203.364 | 168.04 | 14.358 | 1 | 3 |
| p-a2-activation-batch | 60 | pages (typical density) | 514.794 | 528.995 | 596.993 | 243.91 | 8.038 | 1 | 3 |
| p-a2-helper-bitmap | 256 | px side (2048 = HELPER_LIMITS max) | 2.966 | 3.151 | 5.594 | 104.9 | 2.804 | 87651 | 3 |
| p-a2-helper-bitmap | 1024 | px side (2048 = HELPER_LIMITS max) | 119.296 | 121.605 | 150.201 | 168.5 | 44.029 | 1398373 | 3 |
| p-a2-helper-bitmap | 2048 | px side (2048 = HELPER_LIMITS max) | 823.08 | 846.001 | 1023.502 | 305.85 | 5.35 | 5592677 | 3 |
| p-a2-helper-strokes | 10000 | points (200k = HELPER_LIMITS max) | 2.501 | 2.992 | 5.376 | 100.39 | 1.006 | 137217 | 3 |
| p-a2-helper-strokes | 63000 | points (200k = HELPER_LIMITS max) | 9.704 | 11.013 | 13.035 | 110.79 | 2.567 | 852353 | 3 |
| p-a2-helper-strokes | 200000 | points (200k = HELPER_LIMITS max) | 29.075 | 29.097 | 36.291 | 124.95 | 6.589 | 2714112 | 3 |
| p-a2-helper-parse | 5 | candidates of 2,000 chars | 0.071 | 0.08 | 0.085 | 99.89 | 0.031 | 10315 | 3 |
| p-a2-render-pdf | 5 | paragraphs | 2.037 | 2.04 | 4.291 | 91.82 | 0.954 | 15185 | 3 |
| p-a2-render-pdf | 50 | paragraphs | 10.268 | 10.28 | 23.072 | 108.79 | 7.079 | 136887 | 3 |
| p-a2-render-pdf | 400 | paragraphs | 41.372 | 45.713 | 63.644 | 134.25 | 10.863 | 863970 | 3 |
| p-a3-linear | 1 | request | 1.949 | 3.58 | 4.187 | 102.98 | 0.218 | 1296 | 3 |
| p-a3-quadratic | 1 | request | 1.728 | 3.513 | 4.063 | 103.34 | 0.341 | 1752 | 3 |
| p-a3-multiline | 1 | request | 1.846 | 3.724 | 4.166 | 101.82 | 0.302 | 1673 | 3 |
| p-a3-physics | 1 | request | 1.9 | 6.571 | 5.008 | 101.96 | 0.392 | 3807 | 3 |
| p-a3-biology | 1 | request | 5.448 | 13.377 | 8.322 | 102.96 | 1.036 | 3545 | 3 |
| p-a3-hostile-power | 1 | request | 1.229 | 2.652 | 2.805 | 100.14 | 0.155 | 475 | 3 |
| p-a3-hostile-expand | 1 | request | 1.384 | 3.092 | 3.042 | 102.59 | 0.168 | 489 | 3 |
| p-a3-hostile-nesting | 1 | request | 1.045 | 1.959 | 2.462 | 102.45 | 0.121 | 463 | 3 |
| p-a3-hostile-long | 1 | request | 0.193 | 0.246 | 0.275 | 99.61 | 0.031 | 475 | 3 |
| p-a3-hostile-factorial | 1 | request | 0.676 | 1.482 | 2.039 | 99.58 | 0.091 | 466 | 3 |
| p-a3-hostile-sqrt-graph | 1 | request | 2014.662 | 2015.157 | 2018.577 | 108.59 | 3.391 | 482 | 3 |
| p-a3-hostile-factor-composite | 1 | request | 200.073 | 205.826 | 223.758 | 133.62 | 13.433 | 489 | 3 |
| p-a3-cancel-100ms | 100 | ms abort deadline | 2008.731 | 2012.72 | 2022.476 | 109.34 | 1.803 | 1 | 3 |
| p-a3-repeat-quadratic | 100 | requests | 28.415 | 34.57 | 59.192 | 106.26 | 5.19 | 175200 | 3 |
| p-a4-deck-build | 100 | cards added | 2.852 | 3.179 | 5.684 | 102.75 | 1.132 | 100 | 3 |
| p-a4-deck-build | 500 | cards added | 25.911 | 26.922 | 31.09 | 104.91 | 4.307 | 200 | 3 |
| p-a4-deck-build | 2000 | cards added | 386.301 | 402.566 | 407.48 | 119.16 | 3.778 | 200 | 3 |
| p-a4-review-due | 100 | cards in deck | 2.502 | 2.649 | 5.344 | 102.54 | 1.137 | 100 | 3 |
| p-a4-review-due | 500 | cards in deck | 29.292 | 39.438 | 37.991 | 99.02 | 4.549 | 200 | 3 |
| p-a4-review-due | 2000 | cards in deck | 401.158 | 436.061 | 417.464 | 119.81 | 3.487 | 200 | 3 |
| p-a4-dedupe | 100 | cards in deck | 18.446 | 18.882 | 24.335 | 108.85 | 2.165 | 29 | 3 |
| p-a4-dedupe | 500 | cards in deck | 381.992 | 385.646 | 385.386 | 109.01 | 3.51 | 29 | 3 |
| p-a4-dedupe | 2000 | cards in deck | 5857.733 | 5857.733 | 5845.752 | 127.17 | 14.507 | 30 | 1* |
| p-a4-deck-persist | 100 | cards in deck | 2.8 | 2.908 | 4.909 | 105.28 | 1.543 | 33014 | 3 |
| p-a4-deck-persist | 500 | cards in deck | 14.222 | 18.539 | 20.363 | 108.64 | 7.527 | 166471 | 3 |
| p-a4-deck-persist | 2000 | cards in deck | 51.809 | 58.848 | 68.706 | 132.32 | 6.756 | 670672 | 3 |
| p-a4-revision-plan | 4 | topics | 3.287 | 4.064 | 9.73 | 104.72 | 3.944 | 191357 | 3 |
| p-a4-revision-plan | 40 | topics | 13.713 | 16.759 | 23.067 | 111.05 | 3.364 | 185763 | 3 |
| p-a4-memory-record | 100 | events already in scope (cap 2000) | 59.955 | 77.684 | 65.76 | 108.79 | 5.117 | 31795 | 3 |
| p-a4-memory-record | 1000 | events already in scope (cap 2000) | 292.228 | 325.187 | 303.965 | 149.45 | 8.313 | 174116 | 3 |
| p-a4-memory-record | 2000 | events already in scope (cap 2000) | 582.891 | 599.25 | 576.741 | 168.48 | 16.876 | 316411 | 3 |
| p-a4-memory-disabled | 50 | record calls | 0.142 | 0.157 | 0.157 | 102.19 | 0.152 | 0 | 3 |
| p-a4-exam-build | 500 | bank questions | 1.282 | 1.481 | 3.518 | 101.14 | 2.935 | 46767 | 3 |
| p-a4-exam-build | 5000 | bank questions | 17.5 | 19.85 | 23.413 | 121.87 | 10.759 | 45745 | 3 |

`*` stopped by the iteration time budget.

**Scaling exponent** (log-log slope of median time between smallest and largest size; ≈1 linear, ≈2 quadratic):

- p-a1-diff-listings: 0.92
- p-a2-sha256: 0.58
- p-a2-segment-lines: 0.37
- p-a2-rasterize: -0.36
- p-a2-activation-batch: 0.97
- p-a2-helper-bitmap: 2.71
- p-a2-helper-strokes: 0.82
- p-a2-render-pdf: 0.69
- p-a4-deck-build: 1.64
- p-a4-review-due: 1.69
- p-a4-dedupe: 1.92
- p-a4-deck-persist: 0.97
- p-a4-revision-plan: 0.62
- p-a4-memory-record: 0.76
- p-a4-exam-build: 1.14

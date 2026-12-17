# Agent 7 benchmark results: cloud-probe-p72-final

Generated 2026-12-15T05:05:03.912Z by `node benchmarks/agent7/run.ts --suite=probe --write --tag=p72-final`.

**Environment (cloud container, not the Windows laptop):** Node v22.23.5, linux/x64, CPU model redacted (S6-K05), 4 logical CPUs, 16087 MB RAM. Child heap limit 512 MB.

**Probed checkouts (read-only):** a1 @ `be2bd555e3f5`, a2 @ `43cd500baef8`, a3 @ `d4ac3ea9275d`, a4 @ `1590b786f156`

| Scenario | Size | Unit | Median ms | p95 ms | CPU ms | Peak RSS MB | Heap Δ MB | Output bytes | Iter |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|
| p-a1-diff-pages | 5 | dense pages | 256.74 | 268.337 | 428.678 | 230.5 | 39.879 | 1 | 5 |
| p-a1-diff-pages | 20 | dense pages | 1067.686 | 1126.294 | 2006.664 | 421.7 | 68.326 | 1 | 5 |
| p-a1-diff-pages | 60 | dense pages | ERROR: heap limit exceeded (child --max-old-space-size=512) | | | | | | |
| p-a1-diff-listings | 100 | notebooks | 0.114 | 0.152 | 0.132 | 98.95 | 0.074 | 855 | 15 |
| p-a1-diff-listings | 1000 | notebooks | 0.682 | 1.511 | 1.877 | 99.48 | 0.602 | 8955 | 15 |
| p-a1-diff-listings | 10000 | notebooks | 3.715 | 12.31 | 8.271 | 114.08 | 4.689 | 98955 | 15 |
| p-a2-sha256 | 0.0625 | MB hashed | 2.681 | 22.213 | 17.494 | 106.34 | 1.069 | 32 | 5 |
| p-a2-sha256 | 1 | MB hashed | 38.819 | 72.287 | 55.807 | 104.02 | 1.291 | 32 | 5 |
| p-a2-sha256 | 4 | MB hashed | 170.651 | 187.12 | 179.508 | 119.35 | 5.101 | 32 | 5 |
| p-a2-segment-lines | 40 | strokes | 0.173 | 0.987 | 0.595 | 100.84 | 0.065 | 2 | 10 |
| p-a2-segment-lines | 250 | strokes | 0.839 | 0.864 | 1.14 | 108.87 | 0.483 | 10 | 10 |
| p-a2-segment-lines | 700 | strokes | 2.707 | 2.898 | 8.619 | 116.73 | 1.541 | 9 | 10 |
| p-a2-rasterize | 0.5 | scale | 19.491 | 22.063 | 30.755 | 105.15 | 3.709 | 683536 | 5 |
| p-a2-rasterize | 1 | scale | 20.768 | 25.685 | 33.285 | 119.27 | 2.994 | 2680960 | 5 |
| p-a2-activation-batch | 5 | pages (typical density) | 44.77 | 45.942 | 55.347 | 133.5 | 9.314 | 1 | 3 |
| p-a2-activation-batch | 20 | pages (typical density) | 170.323 | 178.914 | 203.185 | 166.28 | 14.373 | 1 | 3 |
| p-a2-activation-batch | 60 | pages (typical density) | 537.376 | 549.975 | 633.436 | 245.82 | 8.081 | 1 | 3 |
| p-a2-helper-bitmap | 256 | px side (2048 = HELPER_LIMITS max) | 3.666 | 3.762 | 5.556 | 103.08 | 2.803 | 87651 | 5 |
| p-a2-helper-bitmap | 1024 | px side (2048 = HELPER_LIMITS max) | 126.817 | 134.407 | 154.833 | 177.38 | 44.011 | 1398373 | 5 |
| p-a2-helper-bitmap | 2048 | px side (2048 = HELPER_LIMITS max) | 696.921 | 739.881 | 870.68 | 388.66 | 168.519 | 5592677 | 5 |
| p-a2-helper-strokes | 10000 | points (200k = HELPER_LIMITS max) | 2.665 | 2.968 | 6.15 | 102.3 | 1.006 | 137217 | 5 |
| p-a2-helper-strokes | 63000 | points (200k = HELPER_LIMITS max) | 10.848 | 11.211 | 16.778 | 111.68 | 2.633 | 852353 | 5 |
| p-a2-helper-strokes | 200000 | points (200k = HELPER_LIMITS max) | 33.066 | 34.768 | 43.249 | 131.04 | 6.664 | 2714112 | 5 |
| p-a2-helper-parse | 5 | candidates of 2,000 chars | 0.07 | 0.175 | 0.091 | 98.89 | 0.028 | 10315 | 10 |
| p-a2-render-pdf | 5 | paragraphs | 1.54 | 2.31 | 3.385 | 102.13 | 0.799 | 15185 | 5 |
| p-a2-render-pdf | 50 | paragraphs | 9.334 | 11.075 | 17.005 | 108.86 | 7.093 | 136887 | 5 |
| p-a2-render-pdf | 400 | paragraphs | 51.474 | 54.422 | 80.357 | 142.03 | 10.878 | 863970 | 5 |
| p-a3-linear | 1 | request | 0.703 | 2.756 | 2.105 | 100.18 | 0.123 | 1296 | 15 |
| p-a3-quadratic | 1 | request | 1.02 | 3.221 | 2.83 | 101.65 | 0.237 | 1752 | 15 |
| p-a3-multiline | 1 | request | 0.86 | 3.23 | 2.817 | 93.34 | 0.176 | 1673 | 15 |
| p-a3-physics | 1 | request | 1 | 4.702 | 2.682 | 103.68 | 0.204 | 3526 | 15 |
| p-a3-biology | 1 | request | 1.03 | 11.951 | 4.714 | 96.11 | 0.324 | 3545 | 15 |
| p-a3-hostile-power | 1 | request | 0.59 | 2.323 | 2.309 | 99.36 | 0.084 | 475 | 5 |
| p-a3-hostile-expand | 1 | request | 0.572 | 2.391 | 2.052 | 101.29 | 0.087 | 489 | 5 |
| p-a3-hostile-nesting | 1 | request | 0.324 | 1.79 | 1.592 | 98.48 | 0.045 | 463 | 5 |
| p-a3-hostile-long | 1 | request | 0.206 | 0.224 | 0.223 | 100.59 | 0.028 | 475 | 5 |
| p-a3-hostile-factorial | 1 | request | 0.328 | 1.396 | 1.528 | 100.34 | 0.045 | 466 | 5 |
| p-a3-hostile-sqrt-graph | 1 | request | 2008.614 | 2009.902 | 2003.065 | 109.07 | 6.139 | 482 | 5 |
| p-a3-hostile-factor-composite | 1 | request | 217.159 | 235.878 | 253.436 | 134.77 | 13.903 | 489 | 5 |
| p-a3-cancel-100ms | 100 | ms abort deadline | 2002.705 | 2015.167 | 2008.522 | 111.19 | 0.79 | 1 | 3 |
| p-a3-repeat-quadratic | 100 | requests | 24.177 | 24.291 | 54.901 | 112.36 | 3.555 | 175200 | 3 |
| p-a4-deck-build | 100 | cards added | 2.438 | 2.736 | 5.245 | 101.45 | 1.043 | 100 | 3 |
| p-a4-deck-build | 500 | cards added | 27.97 | 28.015 | 32.877 | 107.38 | 3.85 | 200 | 3 |
| p-a4-deck-build | 2000 | cards added | 459.931 | 497.987 | 489.074 | 129.28 | 15.552 | 200 | 3 |
| p-a4-review-due | 100 | cards in deck | 2.621 | 2.752 | 5.899 | 101.64 | 1.138 | 100 | 5 |
| p-a4-review-due | 500 | cards in deck | 29.543 | 44.566 | 44.453 | 110.16 | 4.788 | 200 | 5 |
| p-a4-review-due | 2000 | cards in deck | 451.334 | 463.19 | 467.746 | 129.68 | 15.039 | 200 | 5 |
| p-a4-dedupe | 100 | cards in deck | 21.407 | 21.812 | 31.669 | 109.17 | 2.166 | 29 | 3 |
| p-a4-dedupe | 500 | cards in deck | 466.147 | 488.642 | 479.999 | 107.9 | 3.542 | 29 | 3 |
| p-a4-dedupe | 2000 | cards in deck | 7344.541 | 7489.545 | 7358.959 | 129.07 | 6.424 | 30 | 3 |
| p-a4-deck-persist | 100 | cards in deck | 3.047 | 3.182 | 5.111 | 104.71 | 1.542 | 33014 | 5 |
| p-a4-deck-persist | 500 | cards in deck | 15.368 | 22.101 | 22.301 | 112.69 | 7.33 | 166471 | 5 |
| p-a4-deck-persist | 2000 | cards in deck | 56.312 | 58.946 | 68.2 | 143.01 | 6.744 | 670672 | 5 |
| p-a4-revision-plan | 4 | topics | 3.115 | 4.247 | 9.212 | 97.41 | 3.852 | 191357 | 10 |
| p-a4-revision-plan | 40 | topics | 14.768 | 16.044 | 23.87 | 109.67 | 3.31 | 185763 | 10 |
| p-a4-memory-record | 100 | events already in scope (cap 2000) | 75.86 | 88.07 | 80.517 | 108.42 | 5.135 | 39710 | 3 |
| p-a4-memory-record | 1000 | events already in scope (cap 2000) | 339.568 | 342.487 | 340.201 | 149.45 | 13.145 | 182031 | 3 |
| p-a4-memory-record | 2000 | events already in scope (cap 2000) | 604.781 | 615.28 | 594.817 | 164.87 | 16.876 | 316436 | 3 |
| p-a4-memory-disabled | 50 | record calls | 0.135 | 0.164 | 0.151 | 99.68 | 0.152 | 0 | 5 |
| p-a4-exam-build | 500 | bank questions | 1.252 | 1.334 | 3.423 | 96.81 | 2.933 | 46767 | 5 |
| p-a4-exam-build | 5000 | bank questions | 16.863 | 18.95 | 21.052 | 129.02 | 9.591 | 45745 | 5 |

`*` stopped by the iteration time budget.

**Scaling exponent** (log-log slope of median time between smallest and largest size; ≈1 linear, ≈2 quadratic):

- p-a1-diff-pages: 1.03
- p-a1-diff-listings: 0.76
- p-a2-sha256: 1
- p-a2-segment-lines: 0.96
- p-a2-rasterize: 0.09
- p-a2-activation-batch: 1
- p-a2-helper-bitmap: 2.52
- p-a2-helper-strokes: 0.84
- p-a2-render-pdf: 0.8
- p-a4-deck-build: 1.75
- p-a4-review-due: 1.72
- p-a4-dedupe: 1.95
- p-a4-deck-persist: 0.97
- p-a4-revision-plan: 0.68
- p-a4-memory-record: 0.69
- p-a4-exam-build: 1.13

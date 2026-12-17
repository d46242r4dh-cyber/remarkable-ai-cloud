# Agent 7 benchmark results: cloud-probe-p73

Generated 2026-12-15T05:46:59.013Z by `node benchmarks/agent7/run.ts --suite=probe --write --tag=p73`.

**Environment (cloud container, not the Windows laptop):** Node v22.23.5, linux/x64, CPU model redacted (S6-K05), 4 logical CPUs, 16087 MB RAM. Child heap limit 512 MB.

**Probed checkouts (read-only):** a1 @ `874e50ee7f38`, a2 @ `a945a1b3f3b5`, a3 @ `db1d9ab5114d`, a4 @ `47ec426ff5a9`

| Scenario | Size | Unit | Median ms | p95 ms | CPU ms | Peak RSS MB | Heap Δ MB | Output bytes | Iter |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|
| p-a1-diff-pages | 5 | dense pages | 249.137 | 278.965 | 410.92 | 233.06 | 39.873 | 1 | 5 |
| p-a1-diff-pages | 20 | dense pages | 981.516 | 1042.568 | 1896.788 | 423 | 67.929 | 1 | 5 |
| p-a1-diff-pages | 60 | dense pages | ERROR: heap limit exceeded (child --max-old-space-size=512) | | | | | | |
| p-a1-diff-listings | 100 | notebooks | 0.105 | 0.127 | 0.115 | 102.38 | 0.074 | 855 | 15 |
| p-a1-diff-listings | 1000 | notebooks | 0.645 | 0.815 | 1.436 | 94.83 | 0.602 | 8955 | 15 |
| p-a1-diff-listings | 10000 | notebooks | 3.506 | 8.728 | 8.689 | 113.48 | 4.689 | 98955 | 15 |
| p-a2-sha256 | 0.0625 | MB hashed | 2.438 | 21.704 | 15.588 | 109.08 | 1.069 | 32 | 5 |
| p-a2-sha256 | 1 | MB hashed | 39.731 | 69.896 | 55.352 | 112.86 | 1.291 | 32 | 5 |
| p-a2-sha256 | 4 | MB hashed | 175.341 | 197.994 | 185.28 | 120.54 | 5.098 | 32 | 5 |
| p-a2-segment-lines | 40 | strokes | 0.132 | 0.978 | 0.525 | 104.17 | 0.065 | 2 | 10 |
| p-a2-segment-lines | 250 | strokes | 0.776 | 0.839 | 0.884 | 107.57 | 0.428 | 10 | 10 |
| p-a2-segment-lines | 700 | strokes | 2.874 | 3.406 | 10.041 | 107.44 | 1.574 | 9 | 10 |
| p-a2-rasterize | 0.5 | scale | 16.597 | 21.019 | 28.91 | 106.58 | 3.364 | 683536 | 5 |
| p-a2-rasterize | 1 | scale | 20.639 | 22.548 | 31.051 | 115.24 | 3.157 | 2680960 | 5 |
| p-a2-activation-batch | 5 | pages (typical density) | 39.586 | 40.39 | 49.31 | 133.68 | 9.36 | 1 | 3 |
| p-a2-activation-batch | 20 | pages (typical density) | 156.686 | 166.923 | 187.414 | 166.83 | 14.351 | 1 | 3 |
| p-a2-activation-batch | 60 | pages (typical density) | 479.984 | 496.81 | 569.351 | 246.25 | 7.862 | 1 | 3 |
| p-a2-helper-bitmap | 256 | px side (2048 = HELPER_LIMITS max) | 1.955 | 3.09 | 4.315 | 106.91 | 2.8 | 87651 | 5 |
| p-a2-helper-bitmap | 1024 | px side (2048 = HELPER_LIMITS max) | 106.498 | 112.628 | 136.307 | 174.35 | 44.011 | 1398373 | 5 |
| p-a2-helper-bitmap | 2048 | px side (2048 = HELPER_LIMITS max) | 640.944 | 650.012 | 791.951 | 387.09 | 168.447 | 5592677 | 5 |
| p-a2-helper-strokes | 10000 | points (200k = HELPER_LIMITS max) | 2.489 | 2.516 | 5.363 | 103.21 | 0.986 | 137217 | 5 |
| p-a2-helper-strokes | 63000 | points (200k = HELPER_LIMITS max) | 10.187 | 11.115 | 16.071 | 109.99 | 2.626 | 852353 | 5 |
| p-a2-helper-strokes | 200000 | points (200k = HELPER_LIMITS max) | 28.7 | 31.29 | 37.8 | 132.73 | 6.571 | 2714112 | 5 |
| p-a2-helper-parse | 5 | candidates of 2,000 chars | 0.076 | 0.19 | 0.104 | 99.58 | 0.028 | 10315 | 10 |
| p-a2-render-pdf | 5 | paragraphs | 1.276 | 1.857 | 3.047 | 100.92 | 0.795 | 15185 | 5 |
| p-a2-render-pdf | 50 | paragraphs | 8.49 | 10.151 | 17.35 | 102.33 | 7.095 | 136887 | 5 |
| p-a2-render-pdf | 400 | paragraphs | 33.124 | 43.218 | 59.743 | 143.03 | 10.848 | 863970 | 5 |
| p-a3-linear | 1 | request | 0.764 | 2.748 | 2.467 | 100.08 | 0.128 | 1296 | 15 |
| p-a3-quadratic | 1 | request | 1.147 | 3.634 | 3.483 | 100.5 | 0.243 | 1752 | 15 |
| p-a3-multiline | 1 | request | 0.889 | 2.916 | 2.979 | 101.57 | 0.183 | 1673 | 15 |
| p-a3-physics | 1 | request | 0.818 | 5.71 | 3.338 | 100.62 | 0.218 | 3807 | 15 |
| p-a3-biology | 1 | request | 1.179 | 12.208 | 4.425 | 101.64 | 0.332 | 3545 | 15 |
| p-a3-hostile-power | 1 | request | 0.625 | 2.322 | 2.262 | 100.6 | 0.093 | 475 | 5 |
| p-a3-hostile-expand | 1 | request | 0.855 | 2.555 | 3.041 | 93.71 | 0.1 | 489 | 5 |
| p-a3-hostile-nesting | 1 | request | 0.364 | 2.164 | 1.577 | 100.14 | 0.054 | 463 | 5 |
| p-a3-hostile-long | 1 | request | 0.233 | 0.299 | 0.261 | 99.54 | 0.033 | 475 | 5 |
| p-a3-hostile-factorial | 1 | request | 0.354 | 1.489 | 1.499 | 102.42 | 0.051 | 466 | 5 |
| p-a3-hostile-sqrt-graph | 1 | request | 2015.162 | 2016.065 | 2012.768 | 108.73 | 5.385 | 482 | 5 |
| p-a3-hostile-factor-composite | 1 | request | 205.298 | 207.789 | 226.915 | 131.02 | 13.7 | 489 | 5 |
| p-a3-cancel-100ms | 100 | ms abort deadline | 2012.251 | 2013.806 | 2012.565 | 100.38 | 5.2 | 1 | 3 |
| p-a3-repeat-quadratic | 100 | requests | 25.64 | 25.78 | 57.049 | 106.62 | 5.119 | 175200 | 3 |
| p-a4-deck-build | 100 | cards added | 2.369 | 2.512 | 5.477 | 104.95 | 1.043 | 100 | 3 |
| p-a4-deck-build | 500 | cards added | 25.889 | 26.486 | 31.473 | 108.11 | 3.85 | 200 | 3 |
| p-a4-deck-build | 2000 | cards added | 431.788 | 436.701 | 456.771 | 122.16 | 3.186 | 200 | 3 |
| p-a4-review-due | 100 | cards in deck | 2.465 | 3.466 | 5.818 | 104.37 | 1.134 | 100 | 5 |
| p-a4-review-due | 500 | cards in deck | 27.871 | 31.636 | 37.436 | 108.93 | 4.022 | 200 | 5 |
| p-a4-review-due | 2000 | cards in deck | 453.123 | 474.216 | 474.418 | 129.02 | 4.357 | 200 | 5 |
| p-a4-dedupe | 100 | cards in deck | 20.204 | 20.667 | 28.499 | 109.51 | 2.165 | 29 | 3 |
| p-a4-dedupe | 500 | cards in deck | 377.18 | 385.501 | 386.634 | 102.96 | 3.525 | 29 | 3 |
| p-a4-dedupe | 2000 | cards in deck | 7235.882 | 7481.39 | 7285.648 | 127.65 | 6.425 | 30 | 3 |
| p-a4-deck-persist | 100 | cards in deck | 3.081 | 5.64 | 5.434 | 103.67 | 1.542 | 33014 | 5 |
| p-a4-deck-persist | 500 | cards in deck | 17.528 | 19.149 | 24.625 | 112.72 | 7.33 | 166471 | 5 |
| p-a4-deck-persist | 2000 | cards in deck | 78.046 | 86.468 | 93.081 | 144.68 | 6.719 | 670672 | 5 |
| p-a4-revision-plan | 4 | topics | 2.961 | 4.596 | 9.05 | 100.82 | 3.89 | 191357 | 10 |
| p-a4-revision-plan | 40 | topics | 14.488 | 21.094 | 24.37 | 111.83 | 3.311 | 185763 | 10 |
| p-a4-memory-record | 100 | events already in scope (cap 2000) | 72.73 | 83.247 | 76.848 | 109.13 | 5.135 | 39710 | 3 |
| p-a4-memory-record | 1000 | events already in scope (cap 2000) | 344.927 | 345.884 | 345.233 | 148.65 | 13.12 | 182031 | 3 |
| p-a4-memory-record | 2000 | events already in scope (cap 2000) | 581.159 | 590.105 | 577.786 | 168.92 | 16.876 | 316436 | 3 |
| p-a4-memory-disabled | 50 | record calls | 0.132 | 0.204 | 0.213 | 99.43 | 0.152 | 0 | 5 |
| p-a4-exam-build | 500 | bank questions | 1.197 | 3.619 | 3.436 | 104.59 | 2.934 | 46767 | 5 |
| p-a4-exam-build | 5000 | bank questions | 17.848 | 19.388 | 21.708 | 128.85 | 9.591 | 45745 | 5 |

`*` stopped by the iteration time budget.

**Scaling exponent** (log-log slope of median time between smallest and largest size; ≈1 linear, ≈2 quadratic):

- p-a1-diff-pages: 0.99
- p-a1-diff-listings: 0.76
- p-a2-sha256: 1.03
- p-a2-segment-lines: 1.08
- p-a2-rasterize: 0.31
- p-a2-activation-batch: 1
- p-a2-helper-bitmap: 2.79
- p-a2-helper-strokes: 0.82
- p-a2-render-pdf: 0.74
- p-a4-deck-build: 1.74
- p-a4-review-due: 1.74
- p-a4-dedupe: 1.96
- p-a4-deck-persist: 1.08
- p-a4-revision-plan: 0.69
- p-a4-memory-record: 0.69
- p-a4-exam-build: 1.17

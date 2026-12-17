# Agent 7 benchmark results: cloud-probe

Generated 2026-12-15T03:23:02.729Z by `node benchmarks/agent7/run.ts --suite=probe --write`.

**Environment (cloud container, not the Windows laptop):** Node v22.23.5, linux/x64, CPU model redacted (S6-K05), 4 logical CPUs, 16087 MB RAM. Child heap limit 512 MB.

**Probed checkouts (read-only):** a1 @ `84c5fc53fdbd`, a2 @ `0a9aa2661fc6`, a3 @ `fd1e42a1d6c3`, a4 @ `5f3840c7748a`

| Scenario | Size | Unit | Median ms | p95 ms | CPU ms | Peak RSS MB | Heap Δ MB | Output bytes | Iter |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|
| p-a1-diff-pages | 5 | dense pages | 238.768 | 253.284 | 392.284 | 232.66 | 40.87 | 1 | 5 |
| p-a1-diff-pages | 20 | dense pages | 1088.136 | 1145.51 | 1992.701 | 430.99 | 77.643 | 1 | 5 |
| p-a1-diff-pages | 60 | dense pages | ERROR: heap limit exceeded (child --max-old-space-size=512) | | | | | | |
| p-a1-diff-listings | 100 | notebooks | 0.105 | 0.137 | 0.117 | 93.96 | 0.074 | 855 | 15 |
| p-a1-diff-listings | 1000 | notebooks | 0.621 | 0.921 | 1.584 | 95.63 | 0.602 | 8955 | 15 |
| p-a1-diff-listings | 10000 | notebooks | 3.422 | 8.381 | 7.443 | 98.21 | 4.689 | 98955 | 15 |
| p-a2-sha256 | 0.0625 | MB hashed | 2.667 | 19.696 | 14.736 | 98.44 | 1.069 | 32 | 5 |
| p-a2-sha256 | 1 | MB hashed | 36.547 | 60.615 | 50.566 | 99.63 | 1.29 | 32 | 5 |
| p-a2-sha256 | 4 | MB hashed | 163.905 | 179.623 | 168.774 | 107.64 | 1.166 | 32 | 5 |
| p-a2-segment-lines | 40 | strokes | 0.115 | 0.178 | 0.133 | 94.99 | 0.065 | 2 | 10 |
| p-a2-segment-lines | 250 | strokes | 0.89 | 1.26 | 2.78 | 96.15 | 0.528 | 10 | 10 |
| p-a2-segment-lines | 700 | strokes | 2.61 | 3.798 | 8.803 | 111.46 | 1.544 | 9 | 10 |
| p-a2-rasterize | 0.5 | scale | 16.035 | 20.979 | 27.534 | 111.05 | 3.433 | 683536 | 5 |
| p-a2-rasterize | 1 | scale | 19.934 | 23.919 | 30.989 | 116.26 | 2.747 | 2680960 | 5 |
| p-a2-activation-batch | 5 | pages (typical density) | 2.833 | 2.941 | 9.243 | 113.78 | 2.6 | 2 | 3 |
| p-a2-activation-batch | 20 | pages (typical density) | 3.003 | 5.703 | 8.67 | 148.11 | 2.678 | 2 | 3 |
| p-a2-activation-batch | 60 | pages (typical density) | 3.391 | 3.656 | 7.766 | 224.45 | 3.013 | 2 | 3 |
| p-a2-render-pdf | 5 | paragraphs | 1.083 | 1.422 | 1.995 | 103.11 | 0.883 | 15185 | 5 |
| p-a2-render-pdf | 50 | paragraphs | 7.934 | 10.576 | 17.296 | 97.35 | 7.324 | 136887 | 5 |
| p-a2-render-pdf | 400 | paragraphs | 31.606 | 39.925 | 59.054 | 135.09 | 10.956 | 863970 | 5 |
| p-a3-linear | 1 | request | 0.588 | 2.047 | 2.046 | 93.93 | 0.115 | 966 | 15 |
| p-a3-quadratic | 1 | request | 0.842 | 2.5 | 2.582 | 85.84 | 0.228 | 1414 | 15 |
| p-a3-multiline | 1 | request | 0.623 | 2.198 | 2.146 | 93.8 | 0.156 | 1177 | 15 |
| p-a3-physics | 1 | request | 0.487 | 1.785 | 1.568 | 92.56 | 0.125 | 2709 | 15 |
| p-a3-biology | 1 | request | 0.821 | 8.994 | 3.25 | 96.72 | 0.273 | 3086 | 15 |
| p-a3-hostile-power | 1 | request | 0.452 | 1.802 | 1.962 | 94.62 | 0.072 | 328 | 5 |
| p-a3-hostile-expand | 1 | request | 0.519 | 2.027 | 2.085 | 93.81 | 0.083 | 342 | 5 |
| p-a3-hostile-nesting | 1 | request | 0.219 | 1.548 | 1.323 | 92.49 | 0.041 | 331 | 5 |
| p-a3-hostile-long | 1 | request | 0.13 | 0.179 | 0.159 | 92.45 | 0.023 | 328 | 5 |
| p-a3-hostile-factorial | 1 | request | 0.265 | 1.153 | 1.1 | 95 | 0.04 | 319 | 5 |
| p-a3-hostile-sqrt-graph | 1 | request | 2154.42 | 2249.074 | 2160.453 | 105.92 | 7.646 | 311 | 5 |
| p-a3-hostile-factor-composite | 1 | request | 188.697 | 196.171 | 213.517 | 131.83 | 13.415 | 342 | 5 |
| p-a3-cancel-100ms | 100 | ms abort deadline | 2104.398 | 2131.921 | 2111.723 | 106.96 | 7.518 | 1 | 3 |
| p-a3-repeat-quadratic | 100 | requests | 19.635 | 19.808 | 41.954 | 97.59 | 3.311 | 141400 | 3 |
| p-a4-deck-build | 100 | cards added | 2.14 | 2.447 | 4.487 | 97.11 | 1.043 | 100 | 3 |
| p-a4-deck-build | 500 | cards added | 26.502 | 27.835 | 31.025 | 91.5 | 3.85 | 200 | 3 |
| p-a4-deck-build | 2000 | cards added | 398.601 | 404.114 | 407.691 | 108.97 | 3.799 | 200 | 3 |
| p-a4-review-due | 100 | cards in deck | 2.444 | 2.577 | 4.733 | 94.12 | 1.135 | 100 | 5 |
| p-a4-review-due | 500 | cards in deck | 29.724 | 31.827 | 37.967 | 96.94 | 4.024 | 200 | 5 |
| p-a4-review-due | 2000 | cards in deck | 382.48 | 388.324 | 401.624 | 122.21 | 4.27 | 200 | 5 |
| p-a4-dedupe | 100 | cards in deck | 15.261 | 15.962 | 23.475 | 95.94 | 2.184 | 29 | 3 |
| p-a4-dedupe | 500 | cards in deck | 362.733 | 365.478 | 367.969 | 96.64 | 3.519 | 29 | 3 |
| p-a4-dedupe | 2000 | cards in deck | 7134.87 | 7827.769 | 7213.853 | 108.66 | 6.661 | 30 | 3 |
| p-a4-deck-persist | 100 | cards in deck | 1.046 | 1.088 | 2.544 | 95.82 | 0.578 | 32946 | 5 |
| p-a4-deck-persist | 500 | cards in deck | 4.404 | 4.461 | 8.462 | 96.77 | 2.822 | 166403 | 5 |
| p-a4-deck-persist | 2000 | cards in deck | 14.584 | 16.237 | 20.391 | 115.69 | 10.878 | 670604 | 5 |
| p-a4-revision-plan | 4 | topics | 2.84 | 4.416 | 8.502 | 99.47 | 3.858 | 191357 | 10 |
| p-a4-revision-plan | 40 | topics | 13.823 | 16.753 | 22.084 | 107.23 | 3.327 | 185763 | 10 |
| p-a4-memory-record | 100 | events already in scope (cap 2000) | 26.326 | 28.855 | 30.566 | 97.15 | 1.204 | 39632 | 3 |
| p-a4-memory-record | 1000 | events already in scope (cap 2000) | 115.521 | 117.874 | 122.699 | 129.26 | 13.818 | 181952 | 3 |
| p-a4-memory-record | 2000 | events already in scope (cap 2000) | 193.273 | 210.151 | 201.616 | 142.14 | 11.17 | 316357 | 3 |
| p-a4-memory-disabled | 50 | record calls | 0.122 | 0.138 | 0.259 | 94.81 | 0.125 | 0 | 5 |
| p-a4-exam-build | 500 | bank questions | 1.283 | 1.855 | 3.211 | 98.74 | 2.915 | 43929 | 5 |
| p-a4-exam-build | 5000 | bank questions | 17.688 | 28.47 | 23.485 | 123.64 | 9.579 | 46810 | 5 |

`*` stopped by the iteration time budget.

**Scaling exponent** (log-log slope of median time between smallest and largest size; ≈1 linear, ≈2 quadratic):

- p-a1-diff-pages: 1.09
- p-a1-diff-listings: 0.76
- p-a2-sha256: 0.99
- p-a2-segment-lines: 1.09
- p-a2-rasterize: 0.31
- p-a2-activation-batch: 0.07
- p-a2-render-pdf: 0.77
- p-a4-deck-build: 1.74
- p-a4-review-due: 1.69
- p-a4-dedupe: 2.05
- p-a4-deck-persist: 0.88
- p-a4-revision-plan: 0.69
- p-a4-memory-record: 0.67
- p-a4-exam-build: 1.14

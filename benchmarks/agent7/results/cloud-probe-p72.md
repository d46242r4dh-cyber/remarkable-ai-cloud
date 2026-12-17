# Agent 7 benchmark results: cloud-probe-p72

Generated 2026-12-15T03:50:40.024Z by `node benchmarks/agent7/run.ts --suite=probe --write --tag=p72`.

**Environment (cloud container, not the Windows laptop):** Node v22.23.5, linux/x64, CPU model redacted (S6-K05), 4 logical CPUs, 16087 MB RAM. Child heap limit 512 MB.

**Probed checkouts (read-only):** a1 @ `eb15e337f3b0`, a2 @ `6f586fcc1807`, a3 @ `b8cbdf68d279`, a4 @ `06c240d7385c`

| Scenario | Size | Unit | Median ms | p95 ms | CPU ms | Peak RSS MB | Heap Δ MB | Output bytes | Iter |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|
| p-a1-diff-pages | 5 | dense pages | 245.895 | 253.863 | 397.291 | 232.52 | 40.32 | 1 | 5 |
| p-a1-diff-pages | 20 | dense pages | 996.654 | 1040.541 | 1878.783 | 424.96 | 81.106 | 1 | 5 |
| p-a1-diff-pages | 60 | dense pages | ERROR: heap limit exceeded (child --max-old-space-size=512) | | | | | | |
| p-a1-diff-listings | 100 | notebooks | 0.1 | 0.129 | 0.109 | 89.96 | 0.074 | 855 | 15 |
| p-a1-diff-listings | 1000 | notebooks | 0.64 | 0.803 | 1.55 | 89.3 | 0.602 | 8955 | 15 |
| p-a1-diff-listings | 10000 | notebooks | 3.408 | 8.538 | 8.249 | 106.55 | 4.689 | 98955 | 15 |
| p-a2-sha256 | 0.0625 | MB hashed | 3.589 | 26.662 | 16.888 | 106.41 | 1.069 | 32 | 5 |
| p-a2-sha256 | 1 | MB hashed | 37.131 | 59.306 | 49.71 | 107.54 | 1.291 | 32 | 5 |
| p-a2-sha256 | 4 | MB hashed | 158.696 | 165.957 | 161.22 | 118.39 | 5.098 | 32 | 5 |
| p-a2-segment-lines | 40 | strokes | 0.123 | 0.911 | 0.652 | 95.41 | 0.065 | 2 | 10 |
| p-a2-segment-lines | 250 | strokes | 0.791 | 0.907 | 1.661 | 104.84 | 0.447 | 10 | 10 |
| p-a2-segment-lines | 700 | strokes | 2.611 | 2.748 | 7.635 | 114.62 | 1.563 | 9 | 10 |
| p-a2-rasterize | 0.5 | scale | 16.424 | 21.545 | 28.664 | 115.32 | 3.437 | 683536 | 5 |
| p-a2-rasterize | 1 | scale | 20.377 | 23.546 | 30.802 | 118.88 | 3.082 | 2680960 | 5 |
| p-a2-activation-batch | 5 | pages (typical density) | 3.117 | 3.159 | 9.761 | 117.16 | 2.549 | 2 | 3 |
| p-a2-activation-batch | 20 | pages (typical density) | 3.923 | 5.036 | 10.662 | 160.33 | 2.679 | 2 | 3 |
| p-a2-activation-batch | 60 | pages (typical density) | 3.48 | 3.521 | 10.258 | 231.98 | 3.014 | 2 | 3 |
| p-a2-render-pdf | 5 | paragraphs | 1.167 | 1.498 | 2.817 | 89.99 | 0.801 | 15185 | 5 |
| p-a2-render-pdf | 50 | paragraphs | 8.591 | 12.606 | 15.768 | 108.11 | 7.097 | 136887 | 5 |
| p-a2-render-pdf | 400 | paragraphs | 37.336 | 40.439 | 58.125 | 129.14 | 10.859 | 863970 | 5 |
| p-a3-linear | 1 | request | 0.612 | 2.411 | 1.875 | 98.13 | 0.116 | 966 | 15 |
| p-a3-quadratic | 1 | request | 0.897 | 2.817 | 2.631 | 100.25 | 0.23 | 1414 | 15 |
| p-a3-multiline | 1 | request | 0.711 | 2.534 | 2.431 | 90.82 | 0.159 | 1177 | 15 |
| p-a3-physics | 1 | request | 0.609 | 3.877 | 2.149 | 98.58 | 0.186 | 2709 | 15 |
| p-a3-biology | 1 | request | 0.879 | 10.217 | 3.431 | 89.23 | 0.291 | 3180 | 15 |
| p-a3-hostile-power | 1 | request | 0.516 | 2.133 | 2.007 | 99.64 | 0.08 | 328 | 5 |
| p-a3-hostile-expand | 1 | request | 0.496 | 2.164 | 1.928 | 97.84 | 0.082 | 342 | 5 |
| p-a3-hostile-nesting | 1 | request | 0.289 | 1.526 | 1.255 | 98.05 | 0.04 | 331 | 5 |
| p-a3-hostile-long | 1 | request | 0.132 | 0.2 | 0.302 | 97.79 | 0.024 | 328 | 5 |
| p-a3-hostile-factorial | 1 | request | 0.269 | 1.238 | 1.234 | 95.96 | 0.04 | 319 | 5 |
| p-a3-hostile-sqrt-graph | 1 | request | 2208.584 | 2241.879 | 2213.232 | 98.59 | 7.671 | 311 | 5 |
| p-a3-hostile-factor-composite | 1 | request | 204.011 | 215.969 | 230.953 | 131.42 | 13.441 | 342 | 5 |
| p-a3-cancel-100ms | 100 | ms abort deadline | 2216.047 | 2234.071 | 2228.335 | 107.64 | 7.621 | 1 | 3 |
| p-a3-repeat-quadratic | 100 | requests | 21.25 | 21.3 | 49.397 | 106.84 | 3.336 | 141400 | 3 |
| p-a4-deck-build | 100 | cards added | 2.304 | 2.473 | 4.18 | 96.08 | 1.043 | 100 | 3 |
| p-a4-deck-build | 500 | cards added | 24.996 | 25.948 | 30.054 | 102.05 | 3.85 | 200 | 3 |
| p-a4-deck-build | 2000 | cards added | 405.069 | 443.46 | 433.093 | 119.44 | 2.796 | 200 | 3 |
| p-a4-review-due | 100 | cards in deck | 2.923 | 3.135 | 5.223 | 98.42 | 1.135 | 100 | 5 |
| p-a4-review-due | 500 | cards in deck | 29.608 | 30.83 | 39.324 | 104.45 | 4.553 | 200 | 5 |
| p-a4-review-due | 2000 | cards in deck | 404.918 | 446.206 | 423.912 | 117.21 | 3.613 | 200 | 5 |
| p-a4-dedupe | 100 | cards in deck | 18.178 | 18.9 | 26.794 | 107.98 | 2.165 | 29 | 3 |
| p-a4-dedupe | 500 | cards in deck | 374.728 | 380.347 | 381.959 | 109.17 | 3.51 | 29 | 3 |
| p-a4-dedupe | 2000 | cards in deck | 6155.659 | 6690.764 | 6177.852 | 126.04 | 6.661 | 30 | 3 |
| p-a4-deck-persist | 100 | cards in deck | 0.94 | 1.032 | 2.519 | 96.73 | 0.578 | 32946 | 5 |
| p-a4-deck-persist | 500 | cards in deck | 4.008 | 4.138 | 7.691 | 100.72 | 2.823 | 166403 | 5 |
| p-a4-deck-persist | 2000 | cards in deck | 13.027 | 15.054 | 18.311 | 117.7 | 10.885 | 670604 | 5 |
| p-a4-revision-plan | 4 | topics | 2.764 | 4.066 | 8.296 | 93.59 | 3.869 | 191357 | 10 |
| p-a4-revision-plan | 40 | topics | 12.742 | 13.632 | 20.533 | 99.09 | 3.322 | 185763 | 10 |
| p-a4-memory-record | 100 | events already in scope (cap 2000) | 24.43 | 28.077 | 27.971 | 110.38 | 4.284 | 39632 | 3 |
| p-a4-memory-record | 1000 | events already in scope (cap 2000) | 108.016 | 111.206 | 114.04 | 141.06 | 13.819 | 181952 | 3 |
| p-a4-memory-record | 2000 | events already in scope (cap 2000) | 175.932 | 180.017 | 181.437 | 145.02 | 11.172 | 316357 | 3 |
| p-a4-memory-disabled | 50 | record calls | 0.105 | 0.141 | 0.122 | 99.73 | 0.126 | 0 | 5 |
| p-a4-exam-build | 500 | bank questions | 1.118 | 1.476 | 2.791 | 100.56 | 2.916 | 43929 | 5 |
| p-a4-exam-build | 5000 | bank questions | 18.276 | 21.34 | 22.23 | 126.2 | 9.579 | 46810 | 5 |

`*` stopped by the iteration time budget.

**Scaling exponent** (log-log slope of median time between smallest and largest size; ≈1 linear, ≈2 quadratic):

- p-a1-diff-pages: 1.01
- p-a1-diff-listings: 0.77
- p-a2-sha256: 0.91
- p-a2-segment-lines: 1.07
- p-a2-rasterize: 0.31
- p-a2-activation-batch: 0.04
- p-a2-render-pdf: 0.79
- p-a4-deck-build: 1.73
- p-a4-review-due: 1.65
- p-a4-dedupe: 1.94
- p-a4-deck-persist: 0.88
- p-a4-revision-plan: 0.66
- p-a4-memory-record: 0.66
- p-a4-exam-build: 1.21

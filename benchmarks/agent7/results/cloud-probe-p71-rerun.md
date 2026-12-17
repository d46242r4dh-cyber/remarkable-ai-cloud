# Agent 7 benchmark results: cloud-probe-p71-rerun

Generated 2026-12-15T03:48:43.821Z by `node benchmarks/agent7/run.ts --suite=probe --write --tag=p71-rerun`.

**Environment (cloud container, not the Windows laptop):** Node v22.23.5, linux/x64, CPU model redacted (S6-K05), 4 logical CPUs, 16087 MB RAM. Child heap limit 512 MB.

**Probed checkouts (read-only):** a1 @ `84c5fc53fdbd`, a2 @ `0a9aa2661fc6`, a3 @ `fd1e42a1d6c3`, a4 @ `5f3840c7748a`

| Scenario | Size | Unit | Median ms | p95 ms | CPU ms | Peak RSS MB | Heap Δ MB | Output bytes | Iter |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|
| p-a1-diff-pages | 5 | dense pages | 271.832 | 297.422 | 429.587 | 226.96 | 41.046 | 1 | 5 |
| p-a1-diff-pages | 20 | dense pages | 1077.357 | 1087.764 | 2005.875 | 424.15 | 68.171 | 1 | 5 |
| p-a1-diff-pages | 60 | dense pages | ERROR: heap limit exceeded (child --max-old-space-size=512) | | | | | | |
| p-a1-diff-listings | 100 | notebooks | 0.104 | 0.128 | 0.146 | 92.84 | 0.074 | 855 | 15 |
| p-a1-diff-listings | 1000 | notebooks | 0.613 | 0.798 | 1.698 | 93.54 | 0.602 | 8955 | 15 |
| p-a1-diff-listings | 10000 | notebooks | 3.915 | 8.53 | 9.156 | 105.95 | 4.689 | 98955 | 15 |
| p-a2-sha256 | 0.0625 | MB hashed | 2.553 | 20.158 | 14.797 | 95.58 | 1.069 | 32 | 5 |
| p-a2-sha256 | 1 | MB hashed | 38.275 | 59.651 | 51.613 | 99.06 | 1.288 | 32 | 5 |
| p-a2-sha256 | 4 | MB hashed | 150.353 | 182.897 | 167.73 | 108.81 | 1.169 | 32 | 5 |
| p-a2-segment-lines | 40 | strokes | 0.145 | 0.978 | 0.701 | 96.83 | 0.065 | 2 | 10 |
| p-a2-segment-lines | 250 | strokes | 0.899 | 1.101 | 2.538 | 99.56 | 0.446 | 10 | 10 |
| p-a2-segment-lines | 700 | strokes | 2.821 | 3.072 | 9.023 | 109.35 | 1.563 | 9 | 10 |
| p-a2-rasterize | 0.5 | scale | 16.742 | 20.463 | 28.241 | 113.45 | 3.443 | 683536 | 5 |
| p-a2-rasterize | 1 | scale | 20.806 | 23.824 | 32.481 | 105.73 | 3.256 | 2680960 | 5 |
| p-a2-activation-batch | 5 | pages (typical density) | 3.004 | 3.724 | 10.154 | 115.1 | 2.517 | 2 | 3 |
| p-a2-activation-batch | 20 | pages (typical density) | 4.094 | 5.447 | 15.686 | 156.57 | 2.696 | 2 | 3 |
| p-a2-activation-batch | 60 | pages (typical density) | 3.85 | 3.91 | 8.678 | 226.23 | 3.013 | 2 | 3 |
| p-a2-render-pdf | 5 | paragraphs | 1.38 | 1.702 | 3.41 | 96.44 | 0.782 | 15185 | 5 |
| p-a2-render-pdf | 50 | paragraphs | 8.031 | 10.852 | 20.616 | 106.32 | 7.326 | 136887 | 5 |
| p-a2-render-pdf | 400 | paragraphs | 42.988 | 44.056 | 67.949 | 127.82 | 10.944 | 863970 | 5 |
| p-a3-linear | 1 | request | 0.63 | 2.139 | 2.172 | 96.51 | 0.115 | 966 | 15 |
| p-a3-quadratic | 1 | request | 1 | 2.684 | 2.764 | 94.24 | 0.229 | 1414 | 15 |
| p-a3-multiline | 1 | request | 0.722 | 2.419 | 2.525 | 95.3 | 0.156 | 1177 | 15 |
| p-a3-physics | 1 | request | 0.49 | 2.355 | 1.553 | 93.59 | 0.125 | 2709 | 15 |
| p-a3-biology | 1 | request | 0.874 | 9.823 | 3.369 | 95.81 | 0.272 | 3086 | 15 |
| p-a3-hostile-power | 1 | request | 0.684 | 1.949 | 2.373 | 94.42 | 0.072 | 328 | 5 |
| p-a3-hostile-expand | 1 | request | 0.499 | 2.111 | 1.998 | 94.57 | 0.083 | 342 | 5 |
| p-a3-hostile-nesting | 1 | request | 0.403 | 1.538 | 1.76 | 92.87 | 0.041 | 331 | 5 |
| p-a3-hostile-long | 1 | request | 0.153 | 0.183 | 0.16 | 87.3 | 0.023 | 328 | 5 |
| p-a3-hostile-factorial | 1 | request | 0.315 | 1.292 | 1.195 | 94.24 | 0.04 | 319 | 5 |
| p-a3-hostile-sqrt-graph | 1 | request | 2230.083 | 2325.853 | 2264.608 | 103.39 | 7.662 | 311 | 5 |
| p-a3-hostile-factor-composite | 1 | request | 206.314 | 212.836 | 227.775 | 124.24 | 13.464 | 342 | 5 |
| p-a3-cancel-100ms | 100 | ms abort deadline | 2289.544 | 2309.839 | 2289.722 | 106.69 | 7.538 | 1 | 3 |
| p-a3-repeat-quadratic | 100 | requests | 22.762 | 23.658 | 46.928 | 91.57 | 3.338 | 141400 | 3 |
| p-a4-deck-build | 100 | cards added | 2.856 | 3.415 | 5.154 | 96.2 | 1.046 | 100 | 3 |
| p-a4-deck-build | 500 | cards added | 29.496 | 39.196 | 36.651 | 97.11 | 3.85 | 200 | 3 |
| p-a4-deck-build | 2000 | cards added | 463.437 | 466.871 | 479.46 | 115.93 | 3.643 | 200 | 3 |
| p-a4-review-due | 100 | cards in deck | 2.41 | 2.781 | 5.463 | 94.11 | 1.134 | 100 | 5 |
| p-a4-review-due | 500 | cards in deck | 27.307 | 28.488 | 35.904 | 99.99 | 4.578 | 200 | 5 |
| p-a4-review-due | 2000 | cards in deck | 403.977 | 409.619 | 411.619 | 116.93 | 15.036 | 200 | 5 |
| p-a4-dedupe | 100 | cards in deck | 16.529 | 17.138 | 25.086 | 98.68 | 2.166 | 29 | 3 |
| p-a4-dedupe | 500 | cards in deck | 373.032 | 381.526 | 383.558 | 96.18 | 3.519 | 29 | 3 |
| p-a4-dedupe | 2000 | cards in deck | 6105.882 | 6340.09 | 6159.213 | 106.02 | 6.661 | 30 | 3 |
| p-a4-deck-persist | 100 | cards in deck | 0.987 | 1.018 | 2.583 | 87.04 | 0.578 | 32946 | 5 |
| p-a4-deck-persist | 500 | cards in deck | 3.935 | 4.033 | 7.2 | 99.62 | 2.822 | 166403 | 5 |
| p-a4-deck-persist | 2000 | cards in deck | 13.047 | 15.391 | 19.248 | 106.78 | 10.885 | 670604 | 5 |
| p-a4-revision-plan | 4 | topics | 2.591 | 4.557 | 7.569 | 99.59 | 3.822 | 191357 | 10 |
| p-a4-revision-plan | 40 | topics | 12.853 | 16.301 | 21.837 | 106.06 | 3.298 | 185763 | 10 |
| p-a4-memory-record | 100 | events already in scope (cap 2000) | 25.218 | 26.722 | 28.183 | 97 | 1.203 | 39632 | 3 |
| p-a4-memory-record | 1000 | events already in scope (cap 2000) | 107.837 | 108.701 | 112.025 | 139.36 | 13.776 | 181952 | 3 |
| p-a4-memory-record | 2000 | events already in scope (cap 2000) | 181.801 | 183.773 | 184.092 | 142.43 | 11.17 | 316357 | 3 |
| p-a4-memory-disabled | 50 | record calls | 0.1 | 0.129 | 0.114 | 85.14 | 0.125 | 0 | 5 |
| p-a4-exam-build | 500 | bank questions | 1.041 | 1.272 | 2.605 | 89.97 | 2.915 | 43929 | 5 |
| p-a4-exam-build | 5000 | bank questions | 18.579 | 27.092 | 22.805 | 115.93 | 9.575 | 46810 | 5 |

`*` stopped by the iteration time budget.

**Scaling exponent** (log-log slope of median time between smallest and largest size; ≈1 linear, ≈2 quadratic):

- p-a1-diff-pages: 0.99
- p-a1-diff-listings: 0.79
- p-a2-sha256: 0.98
- p-a2-segment-lines: 1.04
- p-a2-rasterize: 0.31
- p-a2-activation-batch: 0.1
- p-a2-render-pdf: 0.78
- p-a4-deck-build: 1.7
- p-a4-review-due: 1.71
- p-a4-dedupe: 1.97
- p-a4-deck-persist: 0.86
- p-a4-revision-plan: 0.7
- p-a4-memory-record: 0.66
- p-a4-exam-build: 1.25

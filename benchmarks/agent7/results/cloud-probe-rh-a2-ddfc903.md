# Agent 7 benchmark results: cloud-probe-rh-a2-ddfc903

Generated 2026-12-15T19:13:16.716Z by `node benchmarks/agent7/run.ts --suite=probe --write --tag=rh-a2-ddfc903`.

**Environment (cloud container, not the Windows laptop):** Node v22.23.5, linux/x64, 4 logical CPUs, 16 GB RAM. Child heap limit 512 MB.

**Probed checkouts (read-only):** a1 @ `874e50ee7f38`, a2 @ `ddfc903f616a`, a3 @ `db1d9ab5114d`, a4 @ `47ec426ff5a9`

| Scenario | Size | Unit | Median ms | p95 ms | CPU ms | Peak RSS MB | Heap Δ MB | Output bytes | Iter |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|
| p-a2-render-pdf | 5 | paragraphs | 2.357 | 3.148 | 5.257 | 94.83 | 1.1 | 15185 | 5 |
| p-a2-render-pdf | 50 | paragraphs | 14.959 | 19.033 | 33.492 | 110.19 | 2.093 | 136887 | 5 |
| p-a2-render-pdf | 400 | paragraphs | 70.992 | 78.397 | 107.145 | 132.79 | 15.426 | 863970 | 5 |

`*` stopped by the iteration time budget.

**Scaling exponent** (log-log slope of median time between smallest and largest size; ≈1 linear, ≈2 quadratic):

- p-a2-render-pdf: 0.78

# Agent 7 benchmark results: cloud-probe-rh-a2-109d12a

Generated 2026-12-15T19:13:50.128Z by `node benchmarks/agent7/run.ts --suite=probe --write --tag=rh-a2-109d12a`.

**Environment (cloud container, not the Windows laptop):** Node v22.23.5, linux/x64, 4 logical CPUs, 16 GB RAM. Child heap limit 512 MB.

**Probed checkouts (read-only):** a1 @ `874e50ee7f38`, a2 @ `109d12aeb0b5`, a3 @ `db1d9ab5114d`, a4 @ `47ec426ff5a9`

| Scenario | Size | Unit | Median ms | p95 ms | CPU ms | Peak RSS MB | Heap Δ MB | Output bytes | Iter |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|
| p-a2-render-pdf | 5 | paragraphs | 4.143 | 6.468 | 10.024 | 103.09 | 1.562 | 15185 | 5 |
| p-a2-render-pdf | 50 | paragraphs | 29.561 | 31.004 | 51.338 | 116.51 | 13.734 | 136887 | 5 |
| p-a2-render-pdf | 400 | paragraphs | 128.165 | 155.52 | 174.584 | 140.82 | 20.186 | 863970 | 5 |

`*` stopped by the iteration time budget.

**Scaling exponent** (log-log slope of median time between smallest and largest size; ≈1 linear, ≈2 quadratic):

- p-a2-render-pdf: 0.78

# Agent 7 benchmark results: cloud-dense-p72

Generated 2026-12-15T04:30:21.381Z by `node benchmarks/agent7/run.ts --suite=dense --write --tag=p72`.

**Environment (cloud container, not the Windows laptop):** Node v22.23.5, linux/x64, CPU model redacted (S6-K05), 4 logical CPUs, 16087 MB RAM. Child heap limit 512 MB.



| Scenario | Size | Unit | Median ms | p95 ms | CPU ms | Peak RSS MB | Heap Δ MB | Output bytes | Iter |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|
| d01-string-objects | 5 | dense pages | 275.634 | 289.619 | 462.812 | 214.36 | 41.449 | 1 | 3 |
| d01-string-objects | 20 | dense pages | 1083.477 | 1095.911 | 1996.383 | 409.41 | 67.13 | 1 | 3 |
| d01-string-objects | 60 | dense pages | ERROR: heap limit exceeded (child --max-old-space-size=512) | | | | | | |
| d01-string-objects | 200 | dense pages | ERROR: heap limit exceeded (child --max-old-space-size=512) | | | | | | |
| d02-hash-objects | 5 | dense pages | 61.606 | 64.347 | 95.225 | 145.41 | 13.084 | 1 | 3 |
| d02-hash-objects | 20 | dense pages | 217.427 | 235.868 | 307.615 | 244.17 | 11.527 | 1 | 3 |
| d02-hash-objects | 60 | dense pages | 648.761 | 651.781 | 853.395 | 512.76 | 9.454 | 1 | 3 |
| d02-hash-objects | 200 | dense pages | ERROR: heap limit exceeded (child --max-old-space-size=512) | | | | | | |
| d03-packed-f64 | 5 | dense pages | 48.392 | 48.949 | 60.327 | 135.51 | 8.806 | 1 | 3 |
| d03-packed-f64 | 20 | dense pages | 194.338 | 201.11 | 210.351 | 157.82 | 14.241 | 1 | 3 |
| d03-packed-f64 | 60 | dense pages | 606.741 | 616.537 | 595.919 | 215.96 | 6.519 | 1 | 3 |
| d03-packed-f64 | 200 | dense pages | 1940.373 | 1963.649 | 1919.465 | 419.1 | 11.628 | 1 | 3 |
| d04-packed-f32 | 5 | dense pages | 49.803 | 50.529 | 63.042 | 141.58 | 9.412 | 1 | 3 |
| d04-packed-f32 | 20 | dense pages | 186.242 | 192.486 | 201.769 | 160.2 | 0.704 | 1 | 3 |
| d04-packed-f32 | 60 | dense pages | 618.021 | 634.539 | 616.788 | 191.77 | 13.976 | 1 | 3 |
| d04-packed-f32 | 200 | dense pages | 1963.195 | 2138.21 | 1990.164 | 295.05 | 5.256 | 1 | 3 |
| d05-stream-pages | 5 | dense pages | 95.24 | 95.946 | 136.345 | 142.11 | 20.594 | 1 | 3 |
| d05-stream-pages | 20 | dense pages | 359.476 | 365.847 | 453.779 | 140.03 | 29.158 | 1 | 3 |
| d05-stream-pages | 60 | dense pages | 1031.041 | 1088.503 | 1336.059 | 142.68 | 36.096 | 1 | 3 |
| d05-stream-pages | 200 | dense pages | 3547.515 | 3862.714 | 4559.8 | 144.38 | 34.094 | 1 | 3 |
| d06-parse-only | 5 | dense pages | 44.873 | 45.247 | 90.442 | 137.94 | 27.771 | 3500 | 3 |
| d06-parse-only | 20 | dense pages | 217.369 | 220.913 | 458.715 | 149.39 | 48.499 | 14000 | 3 |
| d06-parse-only | 60 | dense pages | 673.429 | 682.101 | 1513.069 | 148.62 | 29.05 | 42000 | 3 |
| d06-parse-only | 200 | dense pages | 2311.012 | 2400.574 | 5155.938 | 150.18 | 28.356 | 140000 | 3 |
| d07-metadata-first | 5 | dense pages | 28.172 | 31.341 | 38.386 | 124.5 | 15.316 | 1 | 5 |
| d07-metadata-first | 20 | dense pages | 25.54 | 27.164 | 35.473 | 140.73 | 13.646 | 1 | 5 |
| d07-metadata-first | 60 | dense pages | 20.256 | 20.576 | 30.221 | 138.81 | 13.906 | 1 | 5 |
| d07-metadata-first | 200 | dense pages | 27.984 | 29.667 | 37.412 | 139.77 | 13.055 | 1 | 5 |
| d08-metadata-25pct-missing | 5 | dense pages | 50.537 | 52.185 | 70.074 | 137.19 | 23.223 | 1 | 3 |
| d08-metadata-25pct-missing | 20 | dense pages | 128.253 | 131.75 | 163.515 | 138.72 | 20.065 | 1 | 3 |
| d08-metadata-25pct-missing | 60 | dense pages | 256.655 | 286.134 | 324.562 | 139.53 | 30.249 | 1 | 3 |
| d08-metadata-25pct-missing | 200 | dense pages | 883.799 | 913.062 | 1034.602 | 137.24 | 29.088 | 1 | 3 |

`*` stopped by the iteration time budget.

**Scaling exponent** (log-log slope of median time between smallest and largest size; ≈1 linear, ≈2 quadratic):

- d01-string-objects: 0.99
- d02-hash-objects: 0.95
- d03-packed-f64: 1
- d04-packed-f32: 1
- d05-stream-pages: 0.98
- d06-parse-only: 1.07
- d07-metadata-first: 0
- d08-metadata-25pct-missing: 0.78

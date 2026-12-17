# Agent 7 P7.2 Part G: record checksum cost (Agent 4 `fingerprint`) vs fused exact equivalent

Generated 2026-12-15T06:36:45.779Z by `node benchmarks/agent7/learning/fingerprint.ts --a4=<checkout> --write` (cloud). Output equality: 0 mismatches in 2005 samples (empty, NUL, surrogates, random UTF-16).

| Body KB | Current ms per call | Fused ms per call |
|---:|---:|---:|
| 20 | 0.83 | 0.058 |
| 80 | 2.767 | 0.247 |
| 300 | 11.09 | 0.898 |
| 720 | 22.484 | 2.143 |

Each learning-memory record costs one encode (1 call) and one decode (1 call, after JSON.stringify of the parsed data) per read-modify-write.

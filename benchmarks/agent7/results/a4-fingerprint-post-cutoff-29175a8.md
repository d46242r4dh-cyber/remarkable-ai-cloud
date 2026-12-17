# Agent 7 P7.2 Part G: record checksum cost (Agent 4 `fingerprint`) vs fused exact equivalent

Generated 2026-12-15T06:59:30.571Z by `node benchmarks/agent7/learning/fingerprint.ts --a4=<checkout> --write` (cloud). Output equality: 0 mismatches in 2005 samples (empty, NUL, surrogates, random UTF-16).

| Body KB | Current ms per call | Fused ms per call |
|---:|---:|---:|
| 20 | 0.062 | 0.063 |
| 80 | 0.24 | 0.229 |
| 300 | 0.893 | 0.866 |
| 720 | 2.799 | 2.081 |

Each learning-memory record costs one encode (1 call) and one decode (1 call, after JSON.stringify of the parsed data) per read-modify-write.

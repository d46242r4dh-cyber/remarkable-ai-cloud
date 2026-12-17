# Agent 7 P7.2 Part G: record checksum cost (Agent 4 `fingerprint`) vs fused exact equivalent

Generated 2026-12-15T04:51:30.724Z by `node benchmarks/agent7/learning/fingerprint.ts --a4=<checkout> --write` (cloud). Output equality: 0 mismatches in 2005 samples (empty, NUL, surrogates, random UTF-16).

| Body KB | Current ms per call | Fused ms per call |
|---:|---:|---:|
| 20 | 0.656 | 0.057 |
| 80 | 2.409 | 0.229 |
| 300 | 8.733 | 0.826 |
| 720 | 21.006 | 2.118 |

Each learning-memory record costs one encode (1 call) and one decode (1 call, after JSON.stringify of the parsed data) per read-modify-write.

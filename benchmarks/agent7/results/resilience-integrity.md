# Agent 7: single-bit-flip integrity check of persisted records (C-14 corrupted records)

Generated 2026-12-15T04:14:01.746Z by `node benchmarks/agent7/resilience/integrity.ts --write` (Node v22.23.5, synthetic records, in-memory store).

Every byte of the stored record had its lowest bit flipped once and the record was loaded through the owner's public loader. **ALTERED** = corrupted content accepted without detection.

| Record | Bytes | Refused | Identical | ALTERED (silent) |
|---|---:|---:|---:|---:|
| a2-response-record | 310 | 124 | 0 | **186** (60.0 %) |
| a4-deck-record (saveDeck) | 6313 | 4462 | 500 | **1351** (21.4 %) |
| a4-learning-memory scope record (plain JSON + schema validation) | 3082 | 2622 | 0 | **460** (14.9 %) |
| a4 writeRecord envelope (control: checksummed) | 1226 | 1226 | 0 | **0** (0.0 %) |

A record refused as corrupt is the designed recovery path (the owner reports it; nothing garbled is used). ALTERED records reach the user or the learning model silently. Whether the production PrivateStore (Agent 1, not yet implemented on its branch) adds its own integrity check is unknown.

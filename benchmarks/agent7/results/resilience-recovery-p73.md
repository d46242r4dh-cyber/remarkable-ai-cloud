# Agent 7 C-14 resource recovery after errors: resilience-recovery-p73

Generated 2026-12-15T05:49:34.442Z by `node benchmarks/agent7/resilience/run.ts --suite=recovery --write`.

**Environment (cloud container, not the Windows laptop):** Node v22.23.5, linux/x64 (OS release and CPU model redacted, S6-K05), 4 logical CPUs, 16087 MB RAM. Child heap limit 512 MB, `--expose-gc`.

**Checkouts (read-only):** a2 @ `a945a1b3f3b5`, a3 @ `db1d9ab5114d`, a4 @ `47ec426ff5a9`

Memory: *settled* = heapUsed + external after forced full GC; *peak (unsettled)* includes garbage not yet collected; *retained* = final − initial (settled); *store* = synthetic in-memory PrivateStore contents (on disk in production), reported separately. See docs/agent7/P72-STABILITY-RECOVERY.md.

| Scenario | Failure | Cycles | Fault outcomes | Fault ms median / max | Later valid: mismatches / errors | Valid latency before → after ms | Retained excl. store MB | Store Δ MB | Handles Δ | Dropped work collected | Verdict |
|---|---|---:|---|---|---|---|---:|---:|---:|---|---|
| r01-invalid-input | invalid input | 50 | result:Not supported ×50 | 0.113 / 0.575 | 0 / 0 | 0.648 → 0.322 | 0.111 | 0 | 0 | — | **pass** |
| r02-oversized-input | oversized input | 50 | result:Not supported ×50 | 0.043 / 0.601 | 0 / 0 | 1.413 → 0.322 | 0.074 | 0 | 0 | — | **pass** |
| r03-recognition-failure | recognition failure | 50 | done+recfail ×50 | 0.083 / 0.436 | 0 / 0 | 2.914 → 1.927 | 0.298 | 0.047 | 0 | — | **pass** |
| r04-calculation-failure | scientific calculation failure | 50 | result:Not supported ×50 | 0.144 / 0.619 | 0 / 0 | 0.656 → 0.361 | 0.078 | 0 | 0 | — | **pass** |
| r05-cancellation | cancellation | 50 | abandoned:cancelled ×50 | 0.608 / 4.096 | 0 / 0 | 2.342 → 2.21 | 0.356 | 0.072 | 0 | — | **pass** |
| r06-pdf-failure | PDF generation failure | 50 | failed ×50 | 1.152 / 3.621 | 0 / 0 | 2.444 → 2.415 | 0.336 | 0.079 | 0 | — | **pass** |
| r07-storage-refusal | storage refusal | 50 | threw:STORAGE_REJECTED ×50 | 0.285 / 0.648 | 0 / 0 | 2.335 → 2.239 | 0.259 | 0.047 | 0 | — | **pass** |
| r08-revision-conflict | revision conflict | 50 | threw:CONFLICT ×50 | 0.014 / 0.093 | 0 / 0 | 0.07 → 0.016 | 0.032 | 0 | 0 | — | **pass** |
| r09-interrupted-processing | interrupted processing | 50 | abandoned-and-restarted ×50 | 0.507 / 3.11 | 0 / 0 | 2.221 → 1.887 | 0.355 | 0.072 | 0 | 110/110 | **pass** |
| r10-corrupted-records | corrupted response records | 50 | deck:STORAGE_CORRUPT|resp:garbled ×23; deck:STORAGE_CORRUPT|resp:null ×27 | 2.743 / 4.605 | 0 / 0 | 4.139 → 3.087 | 0.074 | 0 | 0 | — | **pass-resources (fault outcome differs from expected: see faultOutcomes)** |
| r11-budget-exhaustion | resource-budget exhaustion | 50 | failed:timeout ×50 | 50.713 / 51.836 | 0 / 0 | 2.325 → 2.108 | 0.312 | 0.072 | 0 | — | **pass** |

**Application state at start → end:**

- r03-recognition-failure: {"storeKeys":100,"keys.lock":1,"keys.activation":3,"keys.ledger":96} → {"storeKeys":460,"keys.lock":1,"keys.activation":3,"keys.ledger":456}
- r05-cancellation: {"storeKeys":120,"keys.lock":1,"keys.activation":3,"keys.ledger":116} → {"storeKeys":680,"keys.lock":1,"keys.activation":3,"keys.ledger":676}
- r06-pdf-failure: {"storeKeys":125,"keys.lock":1,"keys.activation":3,"keys.ledger":121} → {"storeKeys":735,"keys.lock":1,"keys.activation":3,"keys.ledger":731}
- r07-storage-refusal: {"storeKeys":100,"keys.lock":1,"keys.activation":3,"keys.ledger":96} → {"storeKeys":460,"keys.lock":1,"keys.activation":3,"keys.ledger":456}
- r08-revision-conflict: {"storeKeys":1,"keys.study":1} → {"storeKeys":1,"keys.study":1}
- r09-interrupted-processing: {"storeKeys":120,"keys.lock":1,"keys.activation":3,"keys.ledger":116} → {"storeKeys":680,"keys.lock":1,"keys.activation":3,"keys.ledger":676}
- r10-corrupted-records: {"storeKeys":2,"keys.activation":1,"keys.study":1} → {"storeKeys":2,"keys.activation":1,"keys.study":1}
- r11-budget-exhaustion: {"storeKeys":120,"keys.lock":1,"keys.activation":3,"keys.ledger":116} → {"storeKeys":680,"keys.lock":1,"keys.activation":3,"keys.ledger":676}

# Agent 7 C-14 resource recovery after errors: resilience-recovery-p72-final

Generated 2026-12-15T05:09:44.036Z by `node benchmarks/agent7/resilience/run.ts --suite=recovery --write`.

**Environment (cloud container, not the Windows laptop):** Node v22.23.5, linux/x64 (OS release and CPU model redacted, S6-K05), 4 logical CPUs, 16087 MB RAM. Child heap limit 512 MB, `--expose-gc`.

**Checkouts (read-only):** a2 @ `43cd500baef8`, a3 @ `d4ac3ea9275d`, a4 @ `1590b786f156`

Memory: *settled* = heapUsed + external after forced full GC; *peak (unsettled)* includes garbage not yet collected; *retained* = final − initial (settled); *store* = synthetic in-memory PrivateStore contents (on disk in production), reported separately. See docs/agent7/P72-STABILITY-RECOVERY.md.

| Scenario | Failure | Cycles | Fault outcomes | Fault ms median / max | Later valid: mismatches / errors | Valid latency before → after ms | Retained excl. store MB | Store Δ MB | Handles Δ | Dropped work collected | Verdict |
|---|---|---:|---|---|---|---|---:|---:|---:|---|---|
| r01-invalid-input | invalid input | 50 | result:Not supported ×50 | 0.097 / 0.562 | 0 / 0 | 0.724 → 0.322 | 0.141 | 0 | 0 | — | **pass** |
| r02-oversized-input | oversized input | 50 | result:Not supported ×50 | 0.03 / 0.168 | 0 / 0 | 0.705 → 0.335 | 0.116 | 0 | 0 | — | **pass** |
| r03-recognition-failure | recognition failure | 50 | done+recfail ×50 | 0.089 / 0.452 | 0 / 0 | 2.362 → 1.802 | 0.175 | 0.012 | 0 | — | **pass** |
| r04-calculation-failure | scientific calculation failure | 50 | result:Not supported ×50 | 0.13 / 0.533 | 0 / 0 | 0.646 → 0.269 | 0.078 | 0 | 0 | — | **pass** |
| r05-cancellation | cancellation | 50 | abandoned:cancelled ×50 | 0.531 / 2.211 | 0 / 0 | 2.001 → 1.62 | 0.245 | 0.022 | 0 | — | **pass** |
| r06-pdf-failure | PDF generation failure | 50 | failed ×50 | 0.883 / 2.002 | 0 / 0 | 2.011 → 2.001 | 0.213 | 0.022 | 0 | — | **pass** |
| r07-storage-refusal | storage refusal | 50 | threw:STORAGE_REJECTED ×50 | 0.261 / 0.575 | 0 / 0 | 2.391 → 2.113 | 0.172 | 0.012 | 0 | — | **pass** |
| r08-revision-conflict | revision conflict | 50 | threw:CONFLICT ×50 | 0.014 / 0.075 | 0 / 0 | 0.075 → 0.014 | 0.032 | 0 | 0 | — | **pass** |
| r09-interrupted-processing | interrupted processing | 50 | abandoned-and-restarted ×50 | 0.435 / 1.799 | 0 / 0 | 2.139 → 1.737 | 0.242 | 0.022 | 0 | 110/110 | **pass** |
| r10-corrupted-records | corrupted response records | 50 | deck:STORAGE_CORRUPT|resp:garbled ×23; deck:STORAGE_CORRUPT|resp:null ×27 | 2.82 / 5.423 | 0 / 0 | 4.104 → 3.072 | 0.075 | 0 | 0 | — | **pass-resources (fault outcome differs from expected: see faultOutcomes)** |
| r11-budget-exhaustion | resource-budget exhaustion | 50 | failed:timeout ×50 | 51.073 / 51.881 | 0 / 0 | 2.053 → 1.768 | 0.198 | 0.022 | 0 | — | **pass** |

**Application state at start → end:**

- r03-recognition-failure: {"storeKeys":36,"keys.lock":1,"keys.activation":3,"keys.ledger":32} → {"storeKeys":156,"keys.lock":1,"keys.activation":3,"keys.ledger":152}
- r05-cancellation: {"storeKeys":46,"keys.lock":1,"keys.activation":3,"keys.ledger":42} → {"storeKeys":266,"keys.lock":1,"keys.activation":3,"keys.ledger":262}
- r06-pdf-failure: {"storeKeys":46,"keys.lock":1,"keys.activation":3,"keys.ledger":42} → {"storeKeys":266,"keys.lock":1,"keys.activation":3,"keys.ledger":262}
- r07-storage-refusal: {"storeKeys":36,"keys.lock":1,"keys.activation":3,"keys.ledger":32} → {"storeKeys":156,"keys.lock":1,"keys.activation":3,"keys.ledger":152}
- r08-revision-conflict: {"storeKeys":1,"keys.study":1} → {"storeKeys":1,"keys.study":1}
- r09-interrupted-processing: {"storeKeys":46,"keys.lock":1,"keys.activation":3,"keys.ledger":42} → {"storeKeys":266,"keys.lock":1,"keys.activation":3,"keys.ledger":262}
- r10-corrupted-records: {"storeKeys":2,"keys.activation":1,"keys.study":1} → {"storeKeys":2,"keys.activation":1,"keys.study":1}
- r11-budget-exhaustion: {"storeKeys":46,"keys.lock":1,"keys.activation":3,"keys.ledger":42} → {"storeKeys":266,"keys.lock":1,"keys.activation":3,"keys.ledger":262}

# Agent 7 C-14 resource recovery after errors: resilience-recovery-p72

Generated 2026-12-15T04:17:47.025Z by `node benchmarks/agent7/resilience/run.ts --suite=recovery --write`.

**Environment (cloud container, not the Windows laptop):** Node v22.23.5, linux/x64 (OS release and CPU model redacted, S6-K05), 4 logical CPUs, 16087 MB RAM. Child heap limit 512 MB, `--expose-gc`.

**Checkouts (read-only):** a1 @ `eb15e337f3b0`, a2 @ `6f586fcc1807`, a3 @ `b8cbdf68d279`, a4 @ `06c240d7385c`

Memory: *settled* = heapUsed + external after forced full GC; *peak (unsettled)* includes garbage not yet collected; *retained* = final − initial (settled); *store* = synthetic in-memory PrivateStore contents (on disk in production), reported separately. See docs/agent7/P72-STABILITY-RECOVERY.md.

| Scenario | Failure | Cycles | Fault outcomes | Fault ms median / max | Later valid: mismatches / errors | Valid latency before → after ms | Retained excl. store MB | Store Δ MB | Handles Δ | Dropped work collected | Verdict |
|---|---|---:|---|---|---|---|---:|---:|---:|---|---|
| r01-invalid-input | invalid input | 50 | result:Not supported ×50 | 0.115 / 0.718 | 0 / 0 | 0.782 → 0.413 | 0.142 | 0 | 0 | — | **pass** |
| r02-oversized-input | oversized input | 50 | result:Not supported ×50 | 0.031 / 0.113 | 0 / 0 | 0.578 → 0.384 | 0.107 | 0 | 0 | — | **pass** |
| r03-recognition-failure | recognition failure | 50 | done+recfail ×50 | 0.146 / 1.178 | 0 / 0 | 1.728 → 1.267 | 0.15 | 0.009 | 0 | — | **pass** |
| r04-calculation-failure | scientific calculation failure | 50 | result:Not supported ×50 | 0.17 / 0.589 | 0 / 0 | 0.822 → 0.294 | 0.069 | 0 | 0 | — | **pass** |
| r05-cancellation | cancellation | 50 | abandoned:cancelled ×50 | 0.48 / 1.193 | 0 / 0 | 2.205 → 1.14 | 0.266 | 0.017 | 0 | — | **pass** |
| r06-pdf-failure | PDF generation failure | 50 | failed ×50 | 0.774 / 1.55 | 0 / 0 | 1.669 → 1.269 | 0.194 | 0.017 | 0 | — | **pass** |
| r07-storage-refusal | storage refusal | 50 | threw:STORAGE_REJECTED ×50 | 0.271 / 0.833 | 0 / 0 | 1.808 → 1.207 | 0.149 | 0.009 | 0 | — | **pass** |
| r08-revision-conflict | revision conflict | 50 | threw:CONFLICT ×50 | 0.014 / 0.079 | 0 / 0 | 0.083 → 0.015 | 0.032 | 0 | 0 | — | **pass** |
| r09-interrupted-processing | interrupted processing | 50 | abandoned-and-restarted ×50 | 0.371 / 2.622 | 0 / 0 | 1.634 → 1.248 | 0.283 | 0.017 | 0 | 110/110 | **pass** |
| r10-corrupted-records | corrupted response records | 50 | deck:loaded|resp:garbled ×6; deck:loaded|resp:null ×10; deck:STORAGE_CORRUPT|resp:null ×17; deck:STORAGE_CORRUPT|resp:garbled ×17 | 0.274 / 1.798 | 0 / 0 | 0.96 → 0.753 | 0.061 | 0 | 0 | — | **pass-resources (fault outcome differs from expected: see faultOutcomes)** |
| r11-budget-exhaustion | resource-budget exhaustion | 50 | failed:timeout ×50 | 51.043 / 52.835 | 0 / 0 | 2.214 → 1.229 | 0.216 | 0.017 | 0 | — | **pass** |

**Application state at start → end:**

- r03-recognition-failure: {"storeKeys":36,"keys.lock":1,"keys.activation":3,"keys.ledger":32} → {"storeKeys":156,"keys.lock":1,"keys.activation":3,"keys.ledger":152}
- r05-cancellation: {"storeKeys":46,"keys.lock":1,"keys.activation":3,"keys.ledger":42} → {"storeKeys":266,"keys.lock":1,"keys.activation":3,"keys.ledger":262}
- r06-pdf-failure: {"storeKeys":46,"keys.lock":1,"keys.activation":3,"keys.ledger":42} → {"storeKeys":266,"keys.lock":1,"keys.activation":3,"keys.ledger":262}
- r07-storage-refusal: {"storeKeys":36,"keys.lock":1,"keys.activation":3,"keys.ledger":32} → {"storeKeys":156,"keys.lock":1,"keys.activation":3,"keys.ledger":152}
- r08-revision-conflict: {"storeKeys":1,"keys.study":1} → {"storeKeys":1,"keys.study":1}
- r09-interrupted-processing: {"storeKeys":46,"keys.lock":1,"keys.activation":3,"keys.ledger":42} → {"storeKeys":266,"keys.lock":1,"keys.activation":3,"keys.ledger":262}
- r10-corrupted-records: {"storeKeys":2,"keys.study":1,"keys.activation":1} → {"storeKeys":2,"keys.study":1,"keys.activation":1}
- r11-budget-exhaustion: {"storeKeys":46,"keys.lock":1,"keys.activation":3,"keys.ledger":42} → {"storeKeys":266,"keys.lock":1,"keys.activation":3,"keys.ledger":262}

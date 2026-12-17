# Agent 7 C-14 resource recovery after errors: resilience-recovery-r10-cutoff-a945a1b

Generated 2026-12-15T07:05:51.481Z by `node benchmarks/agent7/resilience/run.ts --suite=recovery --write`.

**Environment (cloud container, not the Windows laptop):** Node v22.23.5, linux/x64 (OS release and CPU model redacted, S6-K05), 4 logical CPUs, 16087 MB RAM. Child heap limit 512 MB, `--expose-gc`.

**Checkouts (read-only):** a1 @ `874e50ee7f38`, a2 @ `a945a1b3f3b5`, a3 @ `db1d9ab5114d`, a4 @ `47ec426ff5a9`

Memory: *settled* = heapUsed + external after forced full GC; *peak (unsettled)* includes garbage not yet collected; *retained* = final − initial (settled); *store* = synthetic in-memory PrivateStore contents (on disk in production), reported separately. See docs/agent7/P72-STABILITY-RECOVERY.md.

| Scenario | Failure | Cycles | Fault outcomes | Fault ms median / max | Later valid: mismatches / errors | Valid latency before → after ms | Retained excl. store MB | Store Δ MB | Handles Δ | Dropped work collected | Verdict |
|---|---|---:|---|---|---|---|---:|---:|---:|---|---|
| r10-corrupted-records | corrupted response records | 50 | deck:STORAGE_CORRUPT|resp:garbled ×23; deck:STORAGE_CORRUPT|resp:null ×27 | 2.846 / 6.063 | 0 / 0 | 3.997 → 3.696 | 0.074 | 0 | 0 | — | **pass-resources (fault outcome differs from expected: see faultOutcomes)** |

**Application state at start → end:**

- r10-corrupted-records: {"storeKeys":2,"keys.activation":1,"keys.study":1} → {"storeKeys":2,"keys.activation":1,"keys.study":1}

# Agent 7 C-13 repeated-workload stability: resilience-stability-p72

Generated 2026-12-15T04:15:00.174Z by `node benchmarks/agent7/resilience/run.ts --suite=stability --write`.

**Environment (cloud container, not the Windows laptop):** Node v22.23.5, linux/x64 (OS release and CPU model redacted, S6-K05), 4 logical CPUs, 16087 MB RAM. Child heap limit 512 MB, `--expose-gc`.

**Checkouts (read-only):** a1 @ `eb15e337f3b0`, a2 @ `6f586fcc1807`, a3 @ `b8cbdf68d279`, a4 @ `06c240d7385c`

Memory: *settled* = heapUsed + external after forced full GC; *peak (unsettled)* includes garbage not yet collected; *retained* = final − initial (settled); *store* = synthetic in-memory PrivateStore contents (on disk in production), reported separately. See docs/agent7/P72-STABILITY-RECOVERY.md.

| Workload | Events | Initial MB | Peak (unsettled) MB | Final MB | Retained MB | Store Δ MB | Retained excl. store MB | Slope MB/1000 (excl. store) | Store B/event | Latency first→last decile ms | Handles Δ | Verdict |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|---|
| c-noop (control, expect pass) | 1000 | 15.537 | 16.724 | 15.747 | 0.209 | 0 | 0.209 | 0.122 | 0 | 0.024 → 0.025 | 0 | **pass** |
| c-leak-16k (control, expect fail) | 1000 | 16.327 | 32.417 | 32.346 | 16.02 | 0 | 16.02 | 15.932 | 0 | 0.003 → 0.01 | 0 | **fail** |
| s-a1-change-detection | 1000 | 29.421 | 89.634 | 29.586 | 0.165 | 0 | 0.165 | 0.09 | 0 | 28.956 → 28.221 | 0 | **pass** |
| s-a2-recognition-fixtures | 1000 | 30.141 | 68.895 | 30.37 | 0.229 | 0 | 0.229 | 0.12 | 0 | 3.548 → 3.836 | 0 | **pass** |
| s-a2-answer-pipeline | 1000 | 18.379 | 36.085 | 19.539 | 1.16 | 0.152 | 1.008 | 0.908 | 159 | 1.103 → 3.853 | 0 | **pass** |
| s-a2-pdf | 1000 | 16.938 | 38.889 | 17.221 | 0.283 | 0 | 0.283 | 0.183 | 0 | 2.105 → 1.897 | 0 | **pass** |
| s-a3-scientific | 1000 | 20.949 | 25.725 | 21.497 | 0.549 | 0 | 0.549 | 0.387 | 0 | 0.31 → 0.254 | 0 | **pass** |
| s-a4-learning-memory | 1000 | 17.493 | 51.023 | 17.763 | 0.269 | 0.008 | 0.261 | 0.157 | 7.9 | 3.644 → 3.936 | 0 | **pass** |
| s-a4-flashcards | 1000 | 17.675 | 34.358 | 17.998 | 0.323 | 0.009 | 0.314 | 0.214 | 9 | 0.191 → 0.153 | 0 | **pass** |
| s-a4-sessions | 1000 | 17.23 | 19.48 | 17.489 | 0.259 | 0.007 | 0.252 | 0.141 | 7.1 | 0.061 → 0.027 | 0 | **pass** |

**Application state at start → end** (accumulation check):

- c-leak-16k: {"retainedArrays":50} → {"retainedArrays":1050}
- s-a2-answer-pipeline: {"storeKeys":104,"keys.lock":1,"keys.activation":3,"keys.ledger":100} → {"storeKeys":2104,"keys.lock":1,"keys.activation":3,"keys.ledger":2100}
- s-a4-learning-memory: {"events":1950,"storeKeys":2,"keys.learning-memory":2} → {"events":2000,"storeKeys":2,"keys.learning-memory":2}
- s-a4-flashcards: {"deckSize":300,"storeKeys":1,"keys.study":1} → {"deckSize":300,"storeKeys":1,"keys.study":1}
- s-a4-sessions: {"refused":0,"leftOpen":10,"persistedSessions":10,"storeKeys":11,"keys.learning-memory":11} → {"refused":954,"leftOpen":20,"persistedSessions":20,"storeKeys":21,"keys.learning-memory":21}

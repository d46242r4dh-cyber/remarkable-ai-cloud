# Agent 7 C-13 repeated-workload stability: resilience-stability-p73

Generated 2026-12-15T05:49:13.681Z by `node benchmarks/agent7/resilience/run.ts --suite=stability --write`.

**Environment (cloud container, not the Windows laptop):** Node v22.23.5, linux/x64 (OS release and CPU model redacted, S6-K05), 4 logical CPUs, 16087 MB RAM. Child heap limit 512 MB, `--expose-gc`.

**Checkouts (read-only):** a1 @ `874e50ee7f38`, a2 @ `a945a1b3f3b5`, a3 @ `db1d9ab5114d`, a4 @ `47ec426ff5a9`

Memory: *settled* = heapUsed + external after forced full GC; *peak (unsettled)* includes garbage not yet collected; *retained* = final − initial (settled); *store* = synthetic in-memory PrivateStore contents (on disk in production), reported separately. See docs/agent7/P72-STABILITY-RECOVERY.md.

| Workload | Events | Initial MB | Peak (unsettled) MB | Final MB | Retained MB | Store Δ MB | Retained excl. store MB | Slope MB/1000 (excl. store) | Store B/event | Latency first→last decile ms | Handles Δ | Verdict |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|---|
| c-noop (control, expect pass) | 1000 | 15.539 | 16.724 | 15.748 | 0.209 | 0 | 0.209 | 0.122 | 0 | 0.024 → 0.023 | 0 | **pass** |
| c-leak-16k (control, expect fail) | 1000 | 16.328 | 32.419 | 32.348 | 16.02 | 0 | 16.02 | 15.932 | 0 | 0.003 → 0.008 | 0 | **fail** |
| s-a1-change-detection | 1000 | 29.423 | 84.689 | 29.588 | 0.165 | 0 | 0.165 | 0.089 | 0 | 28.832 → 27.458 | 0 | **pass** |
| s-a2-recognition-fixtures | 1000 | 30.224 | 68.982 | 30.453 | 0.229 | 0 | 0.229 | 0.121 | 0 | 3.529 → 3.687 | 0 | **pass** |
| s-a2-answer-pipeline | 1000 | 19.293 | 39.849 | 22.544 | 3.252 | 0.79 | 2.462 | 2.255 | 828 | 2.16 → 8.003 | 0 | **pass** |
| s-a2-pdf | 1000 | 16.998 | 38.23 | 17.282 | 0.284 | 0 | 0.284 | 0.184 | 0 | 1.837 → 1.679 | 0 | **pass** |
| s-a3-scientific | 1000 | 22.176 | 29.506 | 22.701 | 0.525 | 0 | 0.525 | 0.389 | 0 | 0.405 → 0.33 | 0 | **pass** |
| s-a4-learning-memory | 1000 | 18.559 | 54.643 | 18.842 | 0.283 | 0.008 | 0.275 | 0.166 | 7.9 | 10.953 → 10.899 | 0 | **pass** |
| s-a4-flashcards | 1000 | 18.73 | 36.426 | 19.064 | 0.334 | 0.009 | 0.325 | 0.211 | 9 | 0.17 → 0.131 | 0 | **pass** |
| s-a4-sessions | 1000 | 18.314 | 22.977 | 18.668 | 0.354 | 0.006 | 0.348 | 0.233 | 6.4 | 0.484 → 0.428 | 0 | **pass** |

**Application state at start → end** (accumulation check):

- c-leak-16k: {"retainedArrays":50} → {"retainedArrays":1050}
- s-a2-answer-pipeline: {"storeKeys":304,"keys.lock":1,"keys.activation":3,"keys.ledger":300} → {"storeKeys":6304,"keys.lock":1,"keys.activation":3,"keys.ledger":6300}
- s-a4-learning-memory: {"events":1950,"storeKeys":2,"keys.learning-memory":2} → {"events":2000,"storeKeys":2,"keys.learning-memory":2}
- s-a4-flashcards: {"deckSize":300,"storeKeys":1,"keys.study":1} → {"deckSize":300,"storeKeys":1,"keys.study":1}
- s-a4-sessions: {"refused":0,"leftOpen":10,"persistedSessions":10,"storeKeys":11,"keys.learning-memory":11} → {"refused":0,"leftOpen":210,"persistedSessions":19,"storeKeys":20,"keys.learning-memory":20}

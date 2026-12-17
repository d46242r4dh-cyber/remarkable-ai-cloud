# Agent 7 C-13 repeated-workload stability: resilience-stability-p72-final

Generated 2026-12-15T05:07:24.804Z by `node benchmarks/agent7/resilience/run.ts --suite=stability --write`.

**Environment (cloud container, not the Windows laptop):** Node v22.23.5, linux/x64 (OS release and CPU model redacted, S6-K05), 4 logical CPUs, 16087 MB RAM. Child heap limit 512 MB, `--expose-gc`.

**Checkouts (read-only):** a1 @ `be2bd555e3f5`, a2 @ `43cd500baef8`, a3 @ `d4ac3ea9275d`, a4 @ `1590b786f156`

Memory: *settled* = heapUsed + external after forced full GC; *peak (unsettled)* includes garbage not yet collected; *retained* = final − initial (settled); *store* = synthetic in-memory PrivateStore contents (on disk in production), reported separately. See docs/agent7/P72-STABILITY-RECOVERY.md.

| Workload | Events | Initial MB | Peak (unsettled) MB | Final MB | Retained MB | Store Δ MB | Retained excl. store MB | Slope MB/1000 (excl. store) | Store B/event | Latency first→last decile ms | Handles Δ | Verdict |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|---|
| c-noop (control, expect pass) | 1000 | 15.537 | 16.723 | 15.747 | 0.209 | 0 | 0.209 | 0.121 | 0 | 0.024 → 0.024 | 0 | **pass** |
| c-leak-16k (control, expect fail) | 1000 | 16.327 | 32.417 | 32.346 | 16.02 | 0 | 16.02 | 15.932 | 0 | 0.003 → 0.008 | 0 | **fail** |
| s-a1-change-detection | 1000 | 29.421 | 85.419 | 29.586 | 0.165 | 0 | 0.165 | 0.09 | 0 | 28.218 → 26.857 | 0 | **pass** |
| s-a2-recognition-fixtures | 1000 | 30.172 | 68.929 | 30.401 | 0.229 | 0 | 0.229 | 0.121 | 0 | 3.637 → 3.873 | 0 | **pass** |
| s-a2-answer-pipeline | 1000 | 18.778 | 37.437 | 19.993 | 1.214 | 0.203 | 1.011 | 0.923 | 213 | 1.661 → 4.579 | 0 | **pass** |
| s-a2-pdf | 1000 | 16.964 | 38.916 | 17.248 | 0.283 | 0 | 0.283 | 0.184 | 0 | 2.051 → 1.866 | 0 | **pass** |
| s-a3-scientific | 1000 | 21.556 | 26.318 | 22.101 | 0.545 | 0 | 0.545 | 0.389 | 0 | 0.365 → 0.306 | 0 | **pass** |
| s-a4-learning-memory | 1000 | 18.433 | 54.478 | 18.716 | 0.283 | 0.008 | 0.275 | 0.167 | 7.9 | 11.412 → 11.249 | 0 | **pass** |
| s-a4-flashcards | 1000 | 18.604 | 35.869 | 18.935 | 0.331 | 0.009 | 0.322 | 0.202 | 9 | 0.196 → 0.133 | 0 | **pass** |
| s-a4-sessions | 1000 | 18.188 | 23.03 | 18.542 | 0.354 | 0.006 | 0.348 | 0.23 | 6.4 | 0.502 → 0.433 | 0 | **pass** |

**Application state at start → end** (accumulation check):

- c-leak-16k: {"retainedArrays":50} → {"retainedArrays":1050}
- s-a2-answer-pipeline: {"storeKeys":104,"keys.lock":1,"keys.activation":3,"keys.ledger":100} → {"storeKeys":2104,"keys.lock":1,"keys.activation":3,"keys.ledger":2100}
- s-a4-learning-memory: {"events":1950,"storeKeys":2,"keys.learning-memory":2} → {"events":2000,"storeKeys":2,"keys.learning-memory":2}
- s-a4-flashcards: {"deckSize":300,"storeKeys":1,"keys.study":1} → {"deckSize":300,"storeKeys":1,"keys.study":1}
- s-a4-sessions: {"refused":0,"leftOpen":10,"persistedSessions":10,"storeKeys":11,"keys.learning-memory":11} → {"refused":0,"leftOpen":210,"persistedSessions":19,"storeKeys":20,"keys.learning-memory":20}

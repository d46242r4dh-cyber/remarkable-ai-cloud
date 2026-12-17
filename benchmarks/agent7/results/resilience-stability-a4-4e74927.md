# Agent 7 C-13 repeated-workload stability: resilience-stability-a4-4e74927

Generated 2026-12-15T04:52:18.669Z by `node benchmarks/agent7/resilience/run.ts --suite=stability --write`.

**Environment (cloud container, not the Windows laptop):** Node v22.23.5, linux/x64 (OS release and CPU model redacted, S6-K05), 4 logical CPUs, 16087 MB RAM. Child heap limit 512 MB, `--expose-gc`.

**Checkouts (read-only):** a4 @ `4e74927ae25f`

Memory: *settled* = heapUsed + external after forced full GC; *peak (unsettled)* includes garbage not yet collected; *retained* = final − initial (settled); *store* = synthetic in-memory PrivateStore contents (on disk in production), reported separately. See docs/agent7/P72-STABILITY-RECOVERY.md.

| Workload | Events | Initial MB | Peak (unsettled) MB | Final MB | Retained MB | Store Δ MB | Retained excl. store MB | Slope MB/1000 (excl. store) | Store B/event | Latency first→last decile ms | Handles Δ | Verdict |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|---|
| s-a4-learning-memory | 1000 | 18.067 | 54.112 | 18.351 | 0.283 | 0.008 | 0.275 | 0.167 | 7.9 | 10.436 → 10.688 | 0 | **pass** |
| s-a4-flashcards | 1000 | 18.239 | 35.506 | 18.57 | 0.331 | 0.009 | 0.322 | 0.198 | 9 | 0.191 → 0.112 | 0 | **pass** |
| s-a4-sessions | 1000 | 17.823 | 22.659 | 18.177 | 0.354 | 0.006 | 0.348 | 0.23 | 6.4 | 0.514 → 0.425 | 0 | **pass** |

**Application state at start → end** (accumulation check):

- s-a4-learning-memory: {"events":1950,"storeKeys":2,"keys.learning-memory":2} → {"events":2000,"storeKeys":2,"keys.learning-memory":2}
- s-a4-flashcards: {"deckSize":300,"storeKeys":1,"keys.study":1} → {"deckSize":300,"storeKeys":1,"keys.study":1}
- s-a4-sessions: {"refused":0,"leftOpen":10,"persistedSessions":10,"storeKeys":11,"keys.learning-memory":11} → {"refused":0,"leftOpen":210,"persistedSessions":19,"storeKeys":20,"keys.learning-memory":20}

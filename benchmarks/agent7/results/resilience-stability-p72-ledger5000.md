# Agent 7 C-13 repeated-workload stability: resilience-stability-p72-ledger5000

Generated 2026-12-15T04:17:39.258Z by `node benchmarks/agent7/resilience/run.ts --suite=stability --write`.

**Environment (cloud container, not the Windows laptop):** Node v22.23.5, linux/x64 (OS release and CPU model redacted, S6-K05), 4 logical CPUs, 16087 MB RAM. Child heap limit 512 MB, `--expose-gc`.

**Checkouts (read-only):** a1 @ `eb15e337f3b0`, a2 @ `6f586fcc1807`, a3 @ `b8cbdf68d279`, a4 @ `06c240d7385c`

Memory: *settled* = heapUsed + external after forced full GC; *peak (unsettled)* includes garbage not yet collected; *retained* = final − initial (settled); *store* = synthetic in-memory PrivateStore contents (on disk in production), reported separately. See docs/agent7/P72-STABILITY-RECOVERY.md.

| Workload | Events | Initial MB | Peak (unsettled) MB | Final MB | Retained MB | Store Δ MB | Retained excl. store MB | Slope MB/1000 (excl. store) | Store B/event | Latency first→last decile ms | Handles Δ | Verdict |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|---|
| s-a2-answer-pipeline | 5000 | 18.353 | 42.489 | 23.2 | 4.847 | 0.758 | 4.089 | 0.807 | 159 | 1.892 → 21.797 | 0 | **pass** |

**Application state at start → end** (accumulation check):

- s-a2-answer-pipeline: {"storeKeys":104,"keys.lock":1,"keys.activation":3,"keys.ledger":100} → {"storeKeys":10104,"keys.lock":1,"keys.activation":3,"keys.ledger":10100}

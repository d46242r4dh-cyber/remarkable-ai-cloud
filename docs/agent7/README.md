# Agent 7: Performance engineering (P7.1 Performance Foundation, P7.2 Performance Hardening, P7.3 Performance Remediation)

**Owner:** Agent 7 (performance analysis, synthetic benchmarks, resource-budget proposals, optimization recommendations). **Status:** P7.1 delivered 2026-12-15. Every recommendation is a **proposal**. It changes no production module, shared contract, threshold or configuration. ChatGPT (architect) and the owner coordinate adoption with the owning agent.

**Write ownership:** `docs/agent7/` and `benchmarks/agent7/` only.

## Evidence labels (used in every Agent 7 document)

| Label | Meaning |
|---|---|
| **[M]** | Measured by Agent 7 in the **Linux cloud container** (Node 22.23, Xeon 2.1 GHz, 4 vCPU), synthetic data. **Not** a Windows laptop measurement |
| **[R]** | Verified by reading code at the cited branch commit |
| **[H]** | Historical observation reported by the owner from another project. Not verified for this project |
| **[E]** | Theoretical estimate (arithmetic from published model configurations, typical platform behaviour). Must be measured |
| **[U]** | Unknown. Needs a physical measurement or more research |
| **[T]** | Proposed acceptance target. Provisional until measured on the laptop |

## Documents

| Document | Assignment section |
|---|---|
| [PERFORMANCE-ARCHITECTURE.md](PERFORMANCE-ARCHITECTURE.md) | A (resource architecture); E (document and image processing); F (change detection and caching); G (scientific computation); H (adaptive learning) |
| [RESOURCE-BUDGETS.md](RESOURCE-BUDGETS.md) | A: RAM and VRAM budgets per operating mode |
| [LOW-MEMORY-STRATEGY.md](LOW-MEMORY-STRATEGY.md) | B |
| [LOCAL-MODEL-ANALYSIS.md](LOCAL-MODEL-ANALYSIS.md) | C |
| [RECOGNITION-FEASIBILITY.md](RECOGNITION-FEASIBILITY.md) | D |
| [BENCHMARK-METHODOLOGY.md](BENCHMARK-METHODOLOGY.md) | I: framework and method |
| [BENCHMARK-RESULTS.md](BENCHMARK-RESULTS.md) | I: measured results and findings |
| [LATENCY-BUDGET.md](LATENCY-BUDGET.md) | J |
| [HARDWARE-ANALYSIS.md](HARDWARE-ANALYSIS.md) | K |
| [PERFORMANCE-ACCEPTANCE-CRITERIA.md](PERFORMANCE-ACCEPTANCE-CRITERIA.md) | L |
| [AGENT1-PERFORMANCE-HANDOFF.md](AGENT1-PERFORMANCE-HANDOFF.md) | M (a proposal for the separate Agent 1 workstream) |
| [OPTIMIZATION-RECOMMENDATIONS.md](OPTIMIZATION-RECOMMENDATIONS.md) | N: recommendations per agent, conflicts, dependencies |

## Recognition performance and hardware feasibility (RH, after P7.3)

[RH-RECOGNITION-HARDWARE.md](RH-RECOGNITION-HARDWARE.md): which recognition architectures fit the current laptop (8 GB RAM, 700–1,200 MB available, 4 GB VRAM); file size vs peak runtime memory; the sequential pipeline; RAM upgrade comparison; the Windows validation tests V-0…V-10. Model: `benchmarks/agent7/recognition/feasibility.ts`; measurement: `benchmarks/agent7/recognition/pipeline.ts`.

## Lightweight runtime and performance implementation (RT, after RH)

- [RT-RUNTIME.md](RT-RUNTIME.md): the cancellable solver worker measured against Agent 3; the memory monitor (PIR-2) and Windows paging parser (PIR-1); the workload sequencer; model lifecycle controls (load, unload, cancellation, sequential recognition then reasoning); activation-store growth and memory; an exact fast path for the PDF command check; measured cloud results vs estimated laptop values. Code: `benchmarks/agent7/runtime/`, `benchmarks/agent7/a2/growthMemory.ts`, `renderVariant.ts`, `renderMeasure.ts`.
- [RT-INTEGRATION.md](RT-INTEGRATION.md): production runtime integration: the resource governor and governed ports for Agent 1's root, 17 failure and fallback scenarios on the real modules, endurance, Agent 3 worker verification, the Windows acceptance adapters, findings I-1…I-7. Code: `benchmarks/agent7/runtime/governor.ts`, `ports.ts`, `governedBridge.ts`, `endurance.ts`, `acceptance.ts`.
- [RT-WINDOWS-ACCEPTANCE.md](RT-WINDOWS-ACCEPTANCE.md): the Windows hardware acceptance procedure for the eventual production composition root (W-A0…W-A9), with what the root must expose to be accepted. Plan only; nothing executed.

## P7.3 documents (performance remediation and low-memory validation)

Start with [P73-FINAL-REPORT.md](P73-FINAL-REPORT.md) (24 items) and [P73-DASHBOARD.md](P73-DASHBOARD.md). Review cutoff 2026-12-15T05:40:54Z; later work is in [P73-POST-CUTOFF.md](P73-POST-CUTOFF.md).

| Document | Part |
|---|---|
| [P73-REFRESH-AND-POLICY.md](P73-REFRESH-AND-POLICY.md) | A (refresh, cutoff, defect status), B (owner resource policy) |
| [P73-DENSE-NOTEBOOK.md](P73-DENSE-NOTEBOOK.md) | C |
| [P73-AGENT2-REMEDIATION.md](P73-AGENT2-REMEDIATION.md) | D |
| [P73-SCIENCE-LEARNING.md](P73-SCIENCE-LEARNING.md) | E, F |
| [P73-STORAGE-DECISION.md](P73-STORAGE-DECISION.md) | G |
| [P73-ADVANCED-A11.md](P73-ADVANCED-A11.md) | H |
| [P73-RECOGNITION-READINESS.md](P73-RECOGNITION-READINESS.md) | I |
| [P73-LAPTOP-PROCEDURES.md](P73-LAPTOP-PROCEDURES.md) | J |
| [P73-LEVEL3-FALLBACK.md](P73-LEVEL3-FALLBACK.md) | K |
| [P73-ADVERSARIAL.md](P73-ADVERSARIAL.md) | L |
| [P73-INTEGRATION-PLAN.md](P73-INTEGRATION-PLAN.md) | M |
| [P73-DASHBOARD.md](P73-DASHBOARD.md) | N |
| [P73-POST-CUTOFF.md](P73-POST-CUTOFF.md) | A (post-cutoff developments, measured separately) |
| [P73-FINAL-REPORT.md](P73-FINAL-REPORT.md) | final report |

## P7.2 documents (performance hardening, regression verification, resource architecture)

Start with [P72-FINAL-REPORT.md](P72-FINAL-REPORT.md) (24 items) and [P72-DASHBOARD.md](P72-DASHBOARD.md).

| Document | Part |
|---|---|
| [P72-BENCHMARK-VERIFICATION.md](P72-BENCHMARK-VERIFICATION.md) | A: P7.1 vs P7.2, baseline-failure analysis |
| [P72-STABILITY-RECOVERY.md](P72-STABILITY-RECOVERY.md) | B (C-13) and C (C-14) |
| [P72-DENSE-NOTEBOOK.md](P72-DENSE-NOTEBOOK.md) | D |
| [P72-STAGED-RECOGNITION.md](P72-STAGED-RECOGNITION.md) | E |
| [P72-SCIENTIFIC-VERIFICATION.md](P72-SCIENTIFIC-VERIFICATION.md) | F |
| [P72-LEARNING-VERIFICATION.md](P72-LEARNING-VERIFICATION.md) | G |
| [P72-RECOGNITION-RESOURCE-PROTOCOL.md](P72-RECOGNITION-RESOURCE-PROTOCOL.md) | H |
| [P72-LLM-MEASUREMENT-PLAN.md](P72-LLM-MEASUREMENT-PLAN.md) | I |
| [P72-ADVANCED-FEATURES-RESOURCES.md](P72-ADVANCED-FEATURES-RESOURCES.md) | J |
| [P72-DASHBOARD.md](P72-DASHBOARD.md) | K |
| [P72-AGENT1-INSTRUCTIONS.md](P72-AGENT1-INSTRUCTIONS.md) | L |
| [P72-RUNTIME-ARCHITECTURE.md](P72-RUNTIME-ARCHITECTURE.md) | M |
| [P72-HANDOFFS.md](P72-HANDOFFS.md) | N |

The table below is the P7.1 review state. The P7.2 heads are in `P72-BENCHMARK-VERIFICATION.md` §1 (CP1) and `P72-DASHBOARD.md` (final snapshot).

## Repository state reviewed (2026-12-15)

| Branch | Head | Ahead of `main` | Notes |
|---|---|---|---|
| `main` | `ed69d20b5e7b30c51cff6b55499d39675a03b780` | 0 | Sanitized baseline, verified |
| `claude/beautiful-hawking-43ub15` (Agent 7) | based on `ed69d20` | — | This work |
| `agent1/b1-b2-preparation` | `84c5fc53fdbd5d4b21201f4b015ad613485b99ca` | 2 | **The previously reported `9b552bf` is its parent.** The remote branch has moved one commit ahead (production data-root derivation). Agent 1's local state may differ again; Agent 7 has no access to it |
| `claude/hopeful-hypatia-airb3y` (Agent 2) | `0a9aa2661fc6d8f0144d514fa142d8dc441dc082` | 6 | P1c checkpoint 3 |
| `claude/gracious-franklin-mu1roc` (Agent 3) | `fd1e42a1d6c3a36fd64bf2684d6ee1cba2e8b99d` | 6 | Batch 2 |
| `claude/cool-johnson-gv6yvt` (Agent 4) | `5f3840c7748a8ce050273a958a498a0bbc8e7f29` | 6 | Batch 2 E |
| `claude/laughing-carson-w2zon4` (Agent 5) | `cbdf033e74fed5c31e82b914aaa973fd91d2c2e4` | 3 | I1 complete |
| `claude/gracious-ptolemy-diqzze` (Agent 6) | `63e86133bc5306ccdafa03a0dcaae85b710d5397` | 2 | S1 checkpoint 2 |

Other agents' branches were read from detached worktrees **outside** the repository. Nothing was written to them.

## Known limitations of P7.1

1. **No measurement on the target laptop.** All [M] numbers come from a Linux cloud container. Expect different absolute values on Windows and on the i5-11400H; relative comparisons and scaling exponents transfer better.
2. **Node version.** The container has Node 22.23.5, while the repository requires Node 26 or later. The main suite (`npm test`) shows 100 failures out of 743 tests both on clean `main` and on this branch. The cause is the environment, not this work, and Agent 7 did not investigate further (it is Agent 1's area). The Agent 7 framework tests (17) pass on Node 22.
3. **Agents' code moves.** Probe results are tied to the branch heads above.
4. **Out of scope:** no model, recognizer, Ollama, device or USB measurement was possible or attempted. Those are the physical measurements listed in [AGENT1-PERFORMANCE-HANDOFF.md](AGENT1-PERFORMANCE-HANDOFF.md).

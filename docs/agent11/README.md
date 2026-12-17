# Agent 11 — Advanced Features and Technical Feasibility Research (index)

**Branch:** `claude/upbeat-ritchie-i1tds2` (based on `main` `ed69d20`) · **Assignments:** F11.1 (accepted), F11.2 · **Created:** 2026-12-15
Everything here is research or EXPERIMENTAL synthetic prototype code. Nothing is production code, nothing is an authorization, and nothing was tested on the physical tablet.

## Reports

| Topic | Document |
|---|---|
| Overview and headline findings | [ADVANCED-FEATURES-FEASIBILITY.md](ADVANCED-FEATURES-FEASIBILITY.md) |
| 30-feature feasibility matrix (PART A) | [FEATURE-FEASIBILITY-MATRIX.md](FEATURE-FEASIBILITY-MATRIX.md) |
| F06 notebook search (PART B) | [NOTEBOOK-SEARCH-RESEARCH.md](NOTEBOOK-SEARCH-RESEARCH.md) |
| F07 templates (PART C) | [INTELLIGENT-TEMPLATES-RESEARCH.md](INTELLIGENT-TEMPLATES-RESEARCH.md) |
| F08 wireless (PART D) | [WIRELESS-CONNECTIVITY-RESEARCH.md](WIRELESS-CONNECTIVITY-RESEARCH.md) |
| F15 native inline responses (PART E) | [NATIVE-INLINE-RESPONSE-RESEARCH.md](NATIVE-INLINE-RESPONSE-RESEARCH.md) |
| F12 equals-sign detection (PART F) | [EQUALS-DETECTION-RESEARCH.md](EQUALS-DETECTION-RESEARCH.md) |
| F14 handwritten variables (PART G) | [HANDWRITTEN-VARIABLE-INTELLIGENCE.md](HANDWRITTEN-VARIABLE-INTELLIGENCE.md) |
| F16 recalculation (PART H) | [LIVE-RECALCULATION-ARCHITECTURE.md](LIVE-RECALCULATION-ARCHITECTURE.md) |
| Advanced context (PART I) | [ADVANCED-CONTEXT-ARCHITECTURE.md](ADVANCED-CONTEXT-ARCHITECTURE.md) |
| F09 AI Command Centre, F10 JARVIS, F11 AI Second Brain, integration layer (PARTS J–M) — consolidated | [EXTERNAL-INTEGRATION-ARCHITECTURE.md](EXTERNAL-INTEGRATION-ARCHITECTURE.md) |
| Hardware and resources (PART N) | [RESOURCE-FEASIBILITY.md](RESOURCE-FEASIBILITY.md) |
| Security and privacy requirements (PART O) | [ADVANCED-SECURITY-REQUIREMENTS.md](ADVANCED-SECURITY-REQUIREMENTS.md) |
| Prototypes and test results (PART P) | [PROTOTYPE-INVENTORY.md](PROTOTYPE-INVENTORY.md) |
| Physical experiment proposals for Agent 1 (PART Q) | [PHYSICAL-EXPERIMENT-PROPOSALS.md](PHYSICAL-EXPERIMENT-PROPOSALS.md) |
| Roadmap (PART R) | [ADVANCED-FEATURES-ROADMAP.md](ADVANCED-FEATURES-ROADMAP.md) |
| Cross-agent handoffs (PART S) | [CROSS-AGENT-HANDOFFS.md](CROSS-AGENT-HANDOFFS.md) |
| Completion report | [F11.1-COMPLETION-REPORT.md](F11.1-COMPLETION-REPORT.md) |

## F11.2 reports (advanced prototyping)

| Topic | Document |
|---|---|
| A — Search v2, benchmarks, SQLite architecture proposal | [SEARCH-V2-AND-SQLITE-PROPOSAL.md](SEARCH-V2-AND-SQLITE-PROPOSAL.md) |
| B — Twelve academic PDF templates | [ACADEMIC-TEMPLATES-V2.md](ACADEMIC-TEMPLATES-V2.md) · examples in [examples/templates/](examples/templates/) |
| C–E — Variables, equals detection, recalculation workflow | [MATH-INTELLIGENCE-V2.md](MATH-INTELLIGENCE-V2.md) |
| F — Annotated page copies | [ANNOTATED-PAGE-COPIES.md](ANNOTATED-PAGE-COPIES.md) · examples in [examples/annotated/](examples/annotated/) |
| G–H — Wider context, external integrations | [CONTEXT-AND-INTEGRATIONS-V2.md](CONTEXT-AND-INTEGRATIONS-V2.md) |
| I — Wireless / native inline updates | §7 of [WIRELESS-CONNECTIVITY-RESEARCH.md](WIRELESS-CONNECTIVITY-RESEARCH.md), §6 of [NATIVE-INLINE-RESPONSE-RESEARCH.md](NATIVE-INLINE-RESPONSE-RESEARCH.md), §8 of [EXTERNAL-EVIDENCE.md](../../research/agent11/EXTERNAL-EVIDENCE.md) |
| Updated 30-feature matrix | [FEATURE-FEASIBILITY-MATRIX-F11.2.md](FEATURE-FEASIBILITY-MATRIX-F11.2.md) |
| J — Cross-agent handoffs | [CROSS-AGENT-HANDOFFS-F11.2.md](CROSS-AGENT-HANDOFFS-F11.2.md) · branch refresh [BRANCH-REFRESH-F11.2.md](../../research/agent11/BRANCH-REFRESH-F11.2.md) |
| Inventory and test results | §5 of [PROTOTYPE-INVENTORY.md](PROTOTYPE-INVENTORY.md) |
| Completion report | [F11.2-COMPLETION-REPORT.md](F11.2-COMPLETION-REPORT.md) |

## Evidence records

- [research/agent11/REVIEWED-BRANCHES.md](../../research/agent11/REVIEWED-BRANCHES.md) — repository identity, reviewed commits, per-agent digest.
- [research/agent11/EXTERNAL-EVIDENCE.md](../../research/agent11/EXTERNAL-EVIDENCE.md) — public sources (E1–E32), evidence classes, access limitations.

## Code (experimental)

- `prototypes/agent11/` — `common.ts`, `notebookSearch.ts`, `templates.ts`, `equalsClassifier.ts`, `expression.ts`, `variables.ts`, `dependencyGraph.ts`, `contextSelection.ts`, `integrationEnvelope.ts`.
- F11.2: `searchV2.ts`, `templatesV2.ts`, `variableIntelligence.ts`, `equalsClassifierV2.ts`, `recalcWorkflow.ts`, `annotatedCopy.ts`, `contextGrantsV2.ts`, `integrationGatewayV2.ts`.
- `tests/fixtures/agent11/` (`syntheticNotebooks.ts`, `syntheticCorpus.ts`, `annotatedPages.ts`); `tests/research/agent11/*.test.ts` (109 tests: 49 F11.1 + 60 F11.2).
- Benchmark: `node --expose-gc research/agent11/bench/searchBenchmark.ts <pages>`.
- Run: `node --test --test-concurrency=1 "tests/research/agent11/*.test.ts"`.

## F11.3 reports (advanced feature development and integration readiness)

| Topic | Document |
|---|---|
| A — Branch refresh and corrections C-1..C-10 | [BRANCH-REFRESH-F11.3.md](../../research/agent11/BRANCH-REFRESH-F11.3.md) |
| B — Search v3, formula equivalence, recovery, benchmarks | [search-benchmark-v3 results](../../research/agent11/results/search-benchmark-v3-2026-12-15.md) |
| C — SQLite architecture readiness | [SQLITE-ARCHITECTURE-F11.3.md](SQLITE-ARCHITECTURE-F11.3.md) |
| D — Academic templates v3 | [ACADEMIC-TEMPLATES-V3.md](ACADEMIC-TEMPLATES-V3.md) |
| E–G — Variables, equals, recalculation v3 | [MATH-INTELLIGENCE-V3.md](MATH-INTELLIGENCE-V3.md) |
| H — Annotated page copies v3, background import proposal | [ANNOTATED-PAGE-COPIES-V3.md](ANNOTATED-PAGE-COPIES-V3.md) |
| I–J — Context grants v3, integration gateway v3 | [CONTEXT-AND-INTEGRATIONS-V3.md](CONTEXT-AND-INTEGRATIONS-V3.md) |
| K — Wireless and native inline evidence | [WIRELESS-INLINE-F11.3.md](WIRELESS-INLINE-F11.3.md) · §9 of [EXTERNAL-EVIDENCE.md](../../research/agent11/EXTERNAL-EVIDENCE.md) |
| L — Independent verification requests | [VERIFICATION-REQUESTS-F11.3.md](VERIFICATION-REQUESTS-F11.3.md) |
| M — 30-feature readiness matrix | [FEATURE-FEASIBILITY-MATRIX-F11.3.md](FEATURE-FEASIBILITY-MATRIX-F11.3.md) |
| Cross-agent handoffs | [CROSS-AGENT-HANDOFFS-F11.3.md](CROSS-AGENT-HANDOFFS-F11.3.md) |
| N — Full-suite identity comparison | [full-suite-identity results](../../research/agent11/results/full-suite-identity-f11.3-2026-12-15.md) |
| Inventory | §6 of [PROTOTYPE-INVENTORY.md](PROTOTYPE-INVENTORY.md) |
| Completion report | [F11.3-COMPLETION-REPORT.md](F11.3-COMPLETION-REPORT.md) |

F11.3 code: `formulaEquivalence.ts`, `searchV3.ts`, `templatesV3.ts`, `mathIntelligenceV3.ts`, `recalcV3.ts`, `annotatedCopyV3.ts`, `contextGrantsV3.ts`, `integrationGatewayV3.ts`; benches `searchBenchmarkV3.ts`, `sqliteComparison.ts`. Agent 11 tests now total 199 (109 earlier + 90 F11.3).

## Integration readiness

[INTEGRATION-READINESS.md](INTEGRATION-READINESS.md) — adapters to Agents 1, 2, 3 and 5, combined-tree tests, shortest path.

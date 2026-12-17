# F16 Mathematical Recalculation — Architecture Research (Agent 11, PART H)

**Status:** Research + isolated prototype · **Created:** 2026-12-15
**Prototype:** [`prototypes/agent11/dependencyGraph.ts`](../../prototypes/agent11/dependencyGraph.ts) · tests in [`mathIntelligence.test.ts`](../../tests/research/agent11/mathIntelligence.test.ts)
**Classification:** calculation-engine mechanics class 3 · save-triggered recalculation (polling) class 5 · live recalculation while writing class 6–7 (no low-latency route; updating a physical page is unverified and, natively, unauthorized). **Disabled by default; nothing is recalculated or delivered automatically under the current policy.**

## 1. Two different questions

| Question | Answer today |
|---|---|
| Can we compute *what* would change when `m` changes? | Yes, in isolation (prototype): dependency graph + incremental recalculation |
| Can we *show* the new value on the tablet page? | No verified route. Only a new response document (after B3); native page updates are class 6 (see F15 research) |

## 2. Worked synthetic example

Snapshot 1: `m = 5 kg`, `a = 3 m/s²`, `F = ma`, `F = 15 N`. Snapshot 2: the user changed the first line to `m = 8 kg`.

Prototype result: `changed = [m]`, `recomputed = [m, F]`, new `F = 24 kg·m·s^-2`, the written `F = 15 N` is marked **stale** (written 15, computed 24), `delivered: false`. With no change, the written result is `consistent` and nothing is recomputed.

## 3. Mechanics (demonstrated)

| Concern | Prototype approach |
|---|---|
| Dependency graph | Nodes = active definitions in scope; edges from formula free variables |
| DAG / circular dependencies | Tarjan SCC finds cycles (and self-loops); cycle members **and everything downstream** are `blocked-cycle`; unaffected nodes still evaluate |
| Ordering | Kahn topological order, ties broken by name (deterministic) |
| Change detection | Compare two snapshots' definitions per symbol (kind, value, unit, expression) |
| Incremental recalculation | Only changed symbols and transitive dependents; prior results reused |
| Invalid expressions | Unparsed lines never enter the graph; evaluation errors are per node |
| Unit consistency | Dimension vectors; adding kg to m/s is an error, never coerced |
| Stale results | Written results compared with recomputed values (relative tolerance 1e-9) |
| Versioning | `graphVersion` / `basedOnVersion` on every proposal |
| Conflict handling | Conflicting definitions → `blocked-conflict` (clarification) |
| Bounds | ≤ 200 nodes, ≤ 1,000 edges, ≤ 64 recomputed nodes, ≤ 20,000 operations; overflow → `not-recomputed-budget`, never partial silent output |
| Engine | Pluggable `Evaluator`; a tiny floating-point demo evaluator exists only for tests. Production must use Agent 3 (exact arithmetic, units, solving) |

Agent 3 caveat: its synchronous engine cannot be interrupted by `AbortSignal` (S6-F12, Agent 7 F3); recalculation of many nodes must therefore be split into bounded per-node calls with an operation budget, as the prototype does.

## 4. Change-detection realism

The example assumes the edited line keeps its identity. In reality:
- Detection is by **polling** (≥ 15 s, A1 `POLL_MIN_INTERVAL_MS`) and requires a fresh export and **re-recognition** of the page — a cost of seconds to tens of seconds per change on the laptop [E].
- Recognition noise can create phantom changes (`5` read as `S`). A change must be confirmed by stable recognition (e.g. same reading in two consecutive snapshots, or confidence ≥ threshold) before it counts.
- Line identity across edits needs a stable region identity (A5 P3); with only page indexes, an inserted page would mismatch everything (S6-B02).

Hence "live" recalculation (sub-second while writing) is **class 7 under current constraints** (USB polling, no stroke stream). "Save-triggered" recalculation after a quiet period is the realistic ceiling (class 5).

## 5. Authorization model (prototype `decideRecalculation`)

A recalculation is a **proposal**. Showing it requires **all** of:
- explicit activation covering the page (`ANSWER`, or a future approved command such as `RECALCULATE`), **or** owner-approved automatic mode (`autoRecalculate=true` + separate approval);
- unlocked, no exam lock, same lock epoch since detection (S6-I01);
- complete recognition coverage of the batch (S6-D01);
- no uncertain inputs, conflicts or cycles in the affected set;
- within resource budget;
- ledger reservation for the recalculation identity (duplicate prevention: same graph version → never two deliveries).

Tests prove each condition independently blocks delivery and that enabling the preference alone is insufficient.

## 6. Recommended product pathway

| Step | Experience | Class |
|---|---|---|
| H-1 | Explicit request: user edits a value and writes `ANSWER` under the result line → response states the recomputed value and marks the old written result as outdated (stale marker), engine-verified | 4 (after F01/F14) |
| H-2 | "Check my page" mode (explicit): list all stale written results on the page | 4 |
| H-3 | Opt-in save-triggered proposals queued on the PC (not delivered) — the owner reviews on the PC companion | 5 |
| H-4 | Opt-in automatic delivery as a new document (only with separate approval) | 5 |
| H-5 | Live in-page updates | 6–7; depends on F15 native and a stroke-level change stream |

## 7. Handoffs

- Agent 3: dependency-aware evaluation API (`evaluate(bindings, changedSymbols, budget)`), unit-aware maths values, exact stale comparison (rationals).
- Agent 2: "stale result" section role in responses; identity for explicit recalculation requests.
- Agent 1: polling cadence and per-change export budget; never export for recalculation while locked.
- Agent 10: stale-marker presentation ("Recalculated because m changed…", never overwriting).

# I1-J: Additional agent recommendations

**Author:** Agent 5 · **Date:** 2026-12-15 · Recommendations only [I].

## Assessment
The bottleneck is not cloud coding capacity. It is (1) **physical verification** (B1–B3, only Agent 1 with the owner, one heavy local operation at a time), (2) **contract decisions**, and (3) **recognition feasibility**. More cloud agents help only where they produce evidence or tests without touching the tablet or another agent's files. More agents also add review load for an owner who works from an iPhone, so the recommendation is **at most two additional agents now**.

## Recommended now (can start immediately, no contract approval needed)

| Agent | Mission | Write ownership | Must not touch | Why it accelerates |
|---|---|---|---|---|
| **6 — Recognition feasibility research** | Evaluate free, local, dependency-light handwriting recognition options for the `ANSWER` command and short maths lines; build a **synthetic handwriting corpus** (rendered strokes, varied styles, noise, look-alikes) and an evaluation harness with accept/reject thresholds (false-activation rate first) | `docs/research/recognition/`, `tests/fixtures/research/` (synthetic only) | `src/recognition/` (A2's), the tablet, real handwriting | Largest unconfirmed dependency on the critical path; A2 is busy with activation and delivery |
| **7 — Reliability and adversarial testing** | Cross-agent adversarial corpora (prompt injection, leak matrix per mode/role/field, oversized inputs, PDF fuzz), recovery scenarios, performance budgets for 8 GB / one worker | `tests/adversarial/`, `tests/perf/`, `docs/agent7/` | production code of any agent | Turns the findings in SECURITY-REVIEW into permanent regression tests owned by one party |

## Recommended later (wait for contract approval / integration branch)

| Agent | Mission | Starts after |
|---|---|---|
| Security and privacy auditor | Independent audit of the integration branch, focused mutations, data-flow audit of every `PrivateStore` namespace, retention and deletion completeness | P3 (integration branch exists) |
| Performance engineering | Profiling on synthetic full notebooks: recognition time, solver budgets, PDF size, memory growth, poll cost | P3 |
| UX and visual design | Response PDF layout for e-ink (typography, plot styles, provenance labels, interim labelling), AI Control notebook template | C3/C4 approved (structure stable) |
| Advanced feature feasibility | F08 wireless, F15 native inline, F16 live recalculation, F06 search: research notes with approval requirements | after B3 (only desk research before) |

## Ownership rules to keep boundaries clean
- Research agents produce documents and synthetic fixtures only; implementations go to the owning agent through a proposal.
- Test agents own new test directories; a failing test against another agent's code is reported, not fixed.
- No new agent has tablet access; all physical work stays with Agent 1 and the owner.
- `AGENTS.md` must be updated by Agent 1 (owner approval) before any new agent starts.

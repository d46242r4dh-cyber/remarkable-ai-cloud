# I2: Proposed ownership matrix (K-14)

**Author:** Agent 5 · **Date:** 2026-12-15 · Proposal for the owner and ChatGPT. `docs/AGENTS.md` is **not** edited (Agent 1 owns it; any change needs owner approval).

| # | Role | Status | Write ownership (proposed) | Reads / consumes | Must not |
|---|---|---|---|---|---|
| 1 | Physical Device and Local AI | active (local) | `src/device/`, `src/safety/`, `src/storage/`, `src/export/`, `src/experiment/`, `src/cli/`, `src/pipeline/`, `src/output/upload/`, `src/ai/providers/ollama*` (new), `src/contracts/` (integrator), `tests/mocks/`, `tests/unit/productionSafety.test.ts`, `tests/unit/boundaries.test.ts`, `scripts/`, `package.json`, `.gitignore`, `docs/SECURITY.md`, `docs/AGENTS.md`, `docs/agent1/` (proposed home for B-batch docs) | all contracts | — (sole tablet and local-PC actor) |
| 2 | Handwriting and AI Chatbot | active | `src/recognition/`, `src/context/`, `src/activation/`, `src/ai/` (except providers), `src/output/compose/`, `docs/agent2/` | A1 device/store contracts, A3/A4 services | open sockets; touch the tablet |
| 3 | Scientific Intelligence | active | `src/subjects/**` incl. proposed `src/subjects/shared/`, `docs/agent3/` | answer contracts | LLM calls outside `LlmProvider` |
| 4 | Adaptive Learning | active | `src/study/`, `docs/agent4/` | answer, study, store contracts | build answer documents (returns sections) |
| 5 | Integration and QA | active | `docs/agent5/`, `tests/agent5/` (isolated reference and conformance tests), later `tests/contract/` and `tests/e2e/` (when approved) | everything (read) | production code, contracts, merges, `main` |
| 6 | Cybersecurity and Privacy | active | `docs/agent6/`, `tests/security/agent6/` | everything (read) | fix other agents' code; weaken safeguards |
| 7 | Performance Engineering | active | `docs/agent7/`, `tests/perf/` or `bench/` (synthetic only; never in the default `npm test` glob unless fast) | everything (read) | physical benchmarks (A1 runs them) |
| 8 | Handwriting Recognition Research and Accuracy | active | `docs/agent8/`, `tests/fixtures/recognition-research/` (synthetic corpus), evaluation harness under `tests/research/agent8/` | recognition contract | `src/recognition/` (A2's), real handwriting in the repository |
| 9 | Independent Reliability and Automated Testing | planned | `tests/reliability/`, CI configuration proposals | all | production code |
| 10 | User Experience and Visual Design | planned | `docs/agent10/` (layout specs), design fixtures; renderer changes go through A2 | compose contract | `src/output/compose/` directly |
| 11 | Advanced Features and Feasibility Research | planned | `docs/research/` (F06–F11, F15, F16 notes) | — | any device access; dependencies |

## Shared files and conflict rules
- `docs/ROADMAP.md`: one pre-created subsection per agent; each edits only its own.
- `tests/fixtures/<area>/` follows the area owner; cross-agent synthetic corpora live under the producing agent's path and are imported read-only.
- Security findings: Agent 6 registers, owners fix, Agent 5 tracks integration impact only (no duplicate audits).
- Performance numbers: Agent 7 proposes, Agent 1 confirms physically, owners adopt limits.
- Recognition requirements: Agent 8 defines accuracy and false-activation acceptance criteria; Agent 2 implements; Agent 5 includes them in integration gates.

## Boundary-test implications (for Agent 1, when approved)
`tests/unit/boundaries.test.ts` `AGENT_AREAS` must keep covering every non-A1 `src/` path; a new `src/ai/providers/` path owned by A1 needs an explicit carve-out so the A2 boundary rules (no network built-ins) still apply to the rest of `src/ai/` (cf. S6-K01).

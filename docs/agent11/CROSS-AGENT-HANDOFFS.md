# Cross-Agent Handoffs from Agent 11 (PART S)

**Status:** Recommendations only — **not authorization** to modify any agent's implementation, and not instructions to Agent 1 (all Agent 1 items go through ChatGPT and the owner). **Created:** 2026-12-15

## Agent 1 — Physical device and local AI (via ChatGPT and the owner only)
- **A11→A1-1** Consider experiments X1 (export format class), X5 (identity stability), X4 (annotated-copy upload), X3/X3b/X2/X7 (manual, owner-only) — [PHYSICAL-EXPERIMENT-PROPOSALS.md](PHYSICAL-EXPERIMENT-PROPOSALS.md). Proposals, not authorization.
- **A11→A1-2** Stable `pageKey` (A1-001) is a prerequisite for F06, F14 and F16; please report deleted pages (S6-B02) so indexes can be reconciled.
- **A11→A1-3** Wireless: no supported programmatic route found; lowest-risk option is an owner-mediated watched folder fed by the official desktop app (W2). Any change to the network guard remains owner-approved.
- **A11→A1-4** Storage: future namespaces for `search-index`, `symbols`, `integration` (grants, audit) — and SQLite/`node:sqlite` availability on Node 26/Windows when SQLite is considered.
- **A11→A1-5** Native-format work (`.rmdoc`) is desk-review only (X6); nothing requested.

## Agent 2 — Recognition, chatbot, composition
- **A11→A2-1** Advanced context: keep same-export default; later accept an additive `ContextGrant`; quarantine (not only neutralize) instruction-like blocks from non-question sources; attribution per item ([ADVANCED-CONTEXT-ARCHITECTURE.md](ADVANCED-CONTEXT-ARCHITECTURE.md)).
- **A11→A2-2** Response presentation: I-2 question-region thumbnail, I-3 annotated copy (image embedding, margin column), one ledger key per delivery form ([NATIVE-INLINE-RESPONSE-RESEARCH.md](NATIVE-INLINE-RESPONSE-RESEARCH.md)).
- **A11→A2-3** Equals sign: `=` never activates; treat trailing `=` above `ANSWER` as a question boundary; pass Agent 11's category to Agent 3; separate identity for any future automatic mode.
- **A11→A2-4** Templates must not print standalone command words; activation must ignore non-stroke content (T-1).
- **A11→A2-5** Pass definitions as structured data with provenance/confidence (F14).

## Agent 3 — Scientific intelligence
- **A11→A3-1** Variable environment API: bindings with units, provenance, version and scope, replacing ad-hoc `VAR_DEF` parsing ([HANDWRITTEN-VARIABLE-INTELLIGENCE.md](HANDWRITTEN-VARIABLE-INTELLIGENCE.md)).
- **A11→A3-2** Dependency-aware evaluation: `evaluate(bindings, changed, budget)` with cycle detection, per-node budgets (S6-F12) and exact stale comparison ([LIVE-RECALCULATION-ARCHITECTURE.md](LIVE-RECALCULATION-ARCHITECTURE.md)).
- **A11→A3-3** Unit-aware values in the maths engine (not only physics); reuse `units.ts`.
- **A11→A3-4** Accept `trailing-complete` expressions as "evaluate LHS" under `ANSWER` (resolves D-07).
- The Agent 11 prototypes are not a competing solver; the demo evaluator exists only for tests.

## Agent 4 — Adaptive learning
- **A11→A4-1** Search-assisted learning: index AI responses and study materials by topic id (curriculum graph) so "find my previous explanation of X" works without reading notebooks.
- **A11→A4-2** Knowledge organization: expose topic ids/mastery (never text) to context selection; keep learning memory separate from search and from integrations.
- **A11→A4-3** Cross-notebook study intelligence only under explicit grants; revision-plan summaries are the natural F09/F10 payload (topic ids + dates).

## Agent 5 — Integration and QA
- **A11→A5-1** Contract proposals (all additive): `AnswerRequest.definitions?`; context source kinds `'previous-response' | 'other-notebook' | 'learning-memory'` with attribution; search scope/hit types; recalculation proposal identity; delivery-form setting; integration envelope v0.1 ([EXTERNAL-INTEGRATION-ARCHITECTURE.md](EXTERNAL-INTEGRATION-ARCHITECTURE.md)).
- **A11→A5-2** Dependency updates: F06 depends on stable `pageKey` + recognition + storage approval; F16 on B4 + F14; F15 I-3 on B2 format (X1) + B3.
- **A11→A5-3** Ownership: Agent 11 paths are `docs/agent11/`, `research/agent11/`, `prototypes/agent11/`, `tests/fixtures/agent11/`, `tests/research/agent11/` (not `docs/research/` as in the ownership proposal). `tests/research/agent11/*.test.ts` is picked up by `npm test`'s glob.

## Agent 6 — Cybersecurity and privacy
- **A11→A6-1** Review requirements SR, CR, AR, ND, W, IR, T and proposed gates G-F06, G-F14/F16, G-CTX, G-F15, G-INT, G-W ([ADVANCED-SECURITY-REQUIREMENTS.md](ADVANCED-SECURITY-REQUIREMENTS.md)).
- **A11→A6-2** Threat-model additions: persistent index as a concentrated private-data asset; integration confused-deputy, replay, cross-app correlation; wireless LAN exposure.
- **A11→A6-3** The context quarantine pattern list is heuristic; please extend the S6-E02 fixture set to it.

## Agent 7 — Performance
- **A11→A7-1** Measure the search prototype on the laptop; add background indexing and recalculation to budgets; estimate bulk recognition throughput ([RESOURCE-FEASIBILITY.md](RESOURCE-FEASIBILITY.md)).

## Agent 8 — Recognition research
- **A11→A8-1** Add to the trial: `=` vs `-`/`≈`, trailing-ink detection, subscripts, Greek/Latin variable names, unit-vs-symbol (`2 m`), implicit products (`ma`).
- **A11→A8-2** Symbol-level confidence and alternatives (needed by F14 conflict and uncertainty rules).
- **A11→A8-3** Template-background interference test (grid ink 0.9).

## Agent 9 — Reliability
- **A11→A9-1** Scenarios: index deletion/resurrection; reconcile with unknown listings; duplicate pages; recalculation with phantom recognition changes; cycle introduced mid-edit; budget exhaustion; lock applied between proposal and delivery; integration replay/expiry/revocation; offline queue loss.

## Agent 10 — User experience
- **A11→A10-1** Interaction concepts: PC search box first; on-tablet search only via an owner-approved command; result PDF layout with attribution.
- **A11→A10-2** Template experiences: the 12-kind catalogue and parameters in [INTELLIGENT-TEMPLATES-RESEARCH.md](INTELLIGENT-TEMPLATES-RESEARCH.md); no printed command words.
- **A11→A10-3** Inline alternatives: I-2 thumbnail, I-3 annotated copy, "delivery form" setting; stale-result markers; "Your variables" with scope labels; unit-vs-symbol clarification.

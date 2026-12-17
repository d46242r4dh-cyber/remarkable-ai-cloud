# I1-E + I1-I: Cross-agent conflicts and controlled integration plan

**Author:** Agent 5 · **Date:** 2026-12-15 · No merge was performed in I1. The four-way merge was only simulated with `git merge-tree` (no ref, no push).

## Part 1 — Cross-agent conflict analysis

### 1.1 Git conflicts [V]
No two branches touch the same file; all pairwise and four-way merges are textually clean. Future hot spots: `docs/ROADMAP.md` (A2 already inserted a section after the phase table; A1/A3/A4 will add theirs), `AGENTS.md` ownership table (needs `src/subjects/shared/`, `docs/agentN/`, `docs/agent5/`), `tests/mocks/` (contract changes), `package.json` (if any dependency is approved). **Resolution:** each agent appends its ROADMAP progress in its own pre-created subsection (A1 creates the skeleton); contract-driven mock edits only in contract PRs.

### 1.2 Duplicates, incompatible interfaces and divergent behaviour

| # | Conflict | Evidence | Resolution | Owner |
|---|---|---|---|---|
| X-1 | **Two study-mode policies**: A3 `render.ts policyFor(mode)` and A4 `modes.ts planResponse` | [V/R] | A4 owns `ModePolicy` data; A3 renders by flags (item 13) | A4, A3 |
| X-2 | **Two section-role conventions**: A2 heading prefix "Hint — …", A4 `RoledSection.role`, A3 fixed headings | [R] | Contract `role` (item 8), headings become display only | A2 |
| X-3 | **Three model-output validators** (A2 `response.ts`, A4 `tutor.ts`, A4 older `llmHints`) with different limits | [R] | One contract validator (item 22); remove `llmHints` export | A2, A4 |
| X-4 | **Two provenance vocabularies** (contract `source`, A3 `Provenance`) | [V] | Item 9 | A2, A3 |
| X-5 | **Two journals**: A2's 12-state ledger vs A1-001's 9-state journal | [V] | Adopt A2's tested states in `contracts/journal.ts` (item 19) | A1 + A2 |
| X-6 | **Two identity proposals**: A1 HMAC handle vs A2 `IdentitySource` | [V] | Merge into `contracts/identity.ts` (item 1) | A1 |
| X-7 | **Two routers**: A2 subject classifier vs A3 `pickSolver` | [R] | A2 routes; A3 exposes `canHandle` only (`pickSolver` stays as a helper) | A2 |
| X-8 | **Two answer-document builders**: A2 composer vs A4 `toAnswerDocument` | [R] | A4 returns sections; only A2 builds documents | A2, A4 |
| X-9 | **Learning-memory opt-in in two places** (PREFERENCES config vs A4 `settings` record) | [R] | PC config authoritative; A4 reads it | A1, A4 |
| X-10 | **Number parsing / calculation checking** duplicated (A4 `assess.ts parseNumber`, `CalculationChecker`) vs A3 engine | [R] | A4 calls A3 through `SubjectSolver` + verification (item 12) | A4 |
| X-11 | **Visualization**: A3 `GraphData/DiagramData` richer than contract `plots`; A2 renderer draws `plots` only, diagrams arrive as text | [V] | Item 10; A2 renderer extension | A3, A2 |
| X-12 | **Error handling**: A1 `BridgeError` codes; A2 `uploadOutcome` tags; A3 status strings; A4 `STORAGE_CORRUPT` etc. | [R] | Common error-code set in contracts for cross-boundary errors only (`UNAVAILABLE`, `CANCELLED`, `NOT_SENT`, `CORRUPT`, `LIMIT`) | A1 |
| X-13 | **Retry safety**: mock dedupes uploads; A2 refuses blind retries | [V] | Mock stops over-promising (S-06) | A1 |
| X-14 | **Storage concurrency**: A2 and A4 emulate CAS differently, in-process only | [V/R] | Item 18 | A1 |
| X-15 | **Activation/locking**: partial baseline (S-01), epoch check (S-02), identity-less LOCK (S-08), sweep doc out of date | [V/R] | A2 fixes; owner decides S-08 | A2 |
| X-16 | **Naming**: `NotebookHandle` vs "notebookKey" vs "scope id"; `StudyMode` vs `TutoringMode`; `general-knowledge` vs `curated` | [V] | Contract glossary in `contracts/index.ts` header | A1 |

## Part 2 — Controlled integration plan

### 2.1 Principles
- Contracts first; one integration branch at a time; owners fix their own code; Agent 5 only writes wiring tests and reports (unless the owner widens A5's scope).
- `main` stays green **on Windows** and changes only by owner-approved PR.

### 2.2 Ordered sequence

| Phase | Content | Gate to leave the phase |
|---|---|---|
| **P0 Contract approval** | Owner approves the item list (SHARED-CONTRACT-PROPOSAL); owners confirm A3/A4/A2 local types map cleanly | written approval per PR group |
| **P1 Contract PRs** | C1 identity/journal/store/upload (A1) and C3 answer structure (A2) in parallel; then C2 activation (A2), C4 science (A3), C5 tutoring (A4), C6 llm (A2); each with mock updates and contract conformance tests | `npm test` green (Linux minus tagged Windows tests; full on Windows), privacy scan 0 |
| **P2 Branch readiness** | Each branch rebased on the contract commit and its blocking findings fixed: A2 S-01/S-02/docs; A3 S-04 + trailing `=`; A4 S-03/S-05/S-10/session purge/README; A1 test platform tags + flaky fix | readiness checklist below |
| **P3 Integration branch** | `integration/i2` from `main`; merge order: **contracts → A1 (change detection, mocks) → A2 (recognition, activation) → A3 and A4 (either order) → A2 composition follow-ups → A1 orchestrator**. One merge per checkpoint; full suite after each | synthetic E2E + cross-agent scenarios (TEST-STRATEGY §6) green |
| **P4 Privacy and security verification** | Privacy scan; boundary tests; adversarial corpus; A1 focused mutations for any changed boundary | 0 findings; no new boundary exceptions |
| **P5 Windows verification** | Owner's PC (Node 26, one worker): full suite including the 100 Windows-only tests and 12 Windows skips | 100 % pass on Windows |
| **P6 Physical acceptance** | B1 → B2 → B3 → B5 per procedure, designated test notebook and folder only | acceptance checklist §6 |
| **P7 Merge to `main`** | Owner-approved PR from `integration/i2` | conditions §7 |

### 2.3 Branch readiness gate (each branch)
1. Rebased on the latest approved contracts; no edits outside owned paths (except approved docs).
2. Own tests pass; full suite adds no failure on Linux and on Windows.
3. Every blocking finding from BRANCH-REVIEW fixed with a regression test.
4. Docs updated (README/INTEGRATION) to the code actually committed; unfinished work clearly marked.
5. Privacy scan 0; no new dependency without approval.

### 2.4 Temporary integration branch strategy
- Name `integration/<cycle>` (requires owner approval to create; Agent 5's write scope would need widening).
- Merges use `--no-ff` so each agent's contribution can be reverted as a unit.
- Conflict resolution: textual conflicts in owned files are resolved by the **owner of the file**; Agent 5 resolves only `docs/ROADMAP.md` layout if delegated.
- The integration branch is disposable: rebuilt from `main` + branches if it diverges.

### 2.5 Rollback and checkpoints
- Tag the integration branch after each successful merge step (`i2-step-N`), push, and record the commit and test counts in `docs/agent5/`.
- Rollback = reset the integration branch to the previous tag (never on `main`); on `main`, only `git revert` of the merge commit, by owner-approved PR.
- Physical rollback: no tablet document is ever modified; uploaded test PDFs are deleted manually by the owner on the tablet if needed.

### 2.6 Physical acceptance checklist (B5, first end-to-end)
1. Lock via PC → write `ANSWER` → nothing exported except AI Control, nothing answered.
2. Unlock via PC → the `ANSWER` written while locked is **not** answered.
3. New `2 + 3` / `ANSWER` → exactly one response PDF in the test folder, labelled interim, correct value, provenance "calculated".
4. Run again (and after a forced restart mid-delivery) → no second PDF.
5. `LOCK AI` + `ANSWER` in the same batch → locked, no answer.
6. Request count and data-root contents match the expected budget; privacy scan of the repository unchanged.

### 2.7 Conditions for merging into `main`
- Full suite 100 % on Windows (Node 26) and no unexplained Linux failure.
- Contract changes approved and merged first.
- Physical acceptance (at least B1–B3 for the device parts; B5 before claiming F01 end to end).
- No open High findings; Medium findings either fixed or accepted by the owner in writing.
- Owner approval of the PR.

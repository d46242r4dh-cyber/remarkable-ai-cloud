# I1-B: Independent agent branch review

**Author:** Agent 5 · **Date:** 2026-12-15 · Read-only: no reviewed branch was modified. Evidence labels: [V] verified by Agent 5 (git, code read, test run or a synthetic probe executed in scratch), [R] reported by the agent or its commit message, [I] inference.

## 0. Remote branch heads (verified with `git ls-remote` on 2026-12-15)

| Agent | Branch | Reported commit | **Verified remote head** | Commits ahead of `main` | Based on `ed69d20` |
|---|---|---|---|---|---|
| 1 | `agent1/b1-b2-preparation` | `9b552bf` (thought possibly local-only) | `9b552bfed6c84267c0907b2a935111af2baaf6fc` — **available remotely** | 1 | yes |
| 2 | `claude/hopeful-hypatia-airb3y` | checkpoint `b50783f` | **`9f9a6d290e079601389415bdeafb25be9d8712f9`** (newer: "P1c checkpoint 1: section G complete") | 4 | yes |
| 3 | `claude/gracious-franklin-mu1roc` | `8f90121` | `8f90121edaaf4fc399b9ea5f47a83c51c34fa42d` (unchanged) | 3 | yes |
| 4 | `claude/cool-johnson-gv6yvt` | checkpoint `6b21ae3` | **`850279f6e594431b4f242f6e618d1c290e1ab433`** (newer: "batch 2 A/B") | 3 | yes |

All four branches are based directly on the sanitized baseline. **No branch touches `src/contracts/`, and no two branches touch the same file**, so all pairwise and the four-way `git merge-tree` dry runs are textually conflict-free [V]. There are also **no imports between agent areas** (A2, A3, A4 consume only `src/contracts/`) [V]: the branches are not yet wired to each other, so "no conflict" does not mean "integrated".

---

## 1. Agent 1 — `agent1/b1-b2-preparation` @ `9b552bf`

**Delivered (completed, mock-tested) [V]:**
- `src/pipeline/changeDetection.ts`: pure listing diff (`added/removed/modified/unknown/unchanged`, missing metadata = unknown = check), page diff (stroke or image fingerprint; uncomparable = changed), `ChangeEvent` builder, bounded polling (15 s min, 10 min cap, stop after 5 consecutive failures).
- `src/safety/codeLocation.ts` + third fixed read-only PowerShell query: refuses real-data operations if the code folder, its ancestors or its tree are writable or replaceable by other local accounts. **Not wired** yet (planned for B2) [V, R].
- `docs/B1-B2-DEVICE-BATCH.md`: budgeted physical procedure, gates stay closed. **Nothing physical has been run** [R].
- `docs/CONTRACT-PROPOSAL-A1-001.md`: eight proposals (stable `NotebookHandle` via HMAC, `pageKey`/`pageKeySource`, `resetBaseline`, `firstSeenSnapshot`, `contracts/journal.ts` state machine, request-key derivation and `documentRef`, `journal` namespace, guarded Ollama transport) [V]. Proposal only.
- One line added to `docs/SECURITY.md` (A1 owns it) [V].

**Unfinished:** B1–B4 physical work, production `DeviceClient`, upload, production store, Ollama transport [V].

**Tests:** 27 new; on Linux 26 pass and 1 fails (`codeLocation.test.ts:148`, asserts a Windows drive path) [V]. Commit reports 770/770 on Windows [R].

**Findings:**
- [V] `diffPages` keys pages by `pageIndex`; inserting a page marks every later page changed. Safe for detection ("fail toward checking") but **unsafe for the ledger** if any ledger key depends on the page index (see A2 and the contract proposal).
- [V] `diffPages(null, pages)` (first sight of a notebook) reports **every page changed**: without a baseline rule, the first run after install or restart would surface every historical `ANSWER` (needs the baseline-completeness rule, contract item 5).
- [V] `pageFingerprint` builds an unbounded string of every stroke point rather than a digest (performance and memory on large pages; low severity). Image fingerprint is a 2×32-bit non-cryptographic hash (adequate as a change signal, not as identity).
- [V] Pre-existing flaky test `downloadTransport.test.ts:198` (closed-port race), see TEST-STRATEGY §3.3.

**Readiness:** change-detection core and code-location gate are ready to merge as isolated modules after the contract decisions on identity. Physical readiness: none yet.

---

## 2. Agent 2 — `claude/hopeful-hypatia-airb3y` @ `9f9a6d2`

**Commits [V]:** `4fa1abd` P1a (recognition interface + synthetic recognizer, command detection, lock state, ledger, mutex, activation engine, context, subject, untrusted-content handling, chatbot, answer flow, composer) · `96c1563` P1b complete (identity source, lock epochs with per-epoch baseline, response lifecycle, `recover()`, delivery coordinator, hand-built PDF renderer, prompt budgeting, LLM conformance kit) · `b50783f` P1c WIP (claims under every identity, baseline v2 with coverage flags, `delivery-unknown` state with reconcile; two tests failing) · `9f9a6d2` P1c checkpoint 1 — **tests and `ACTIVATION-SAFETY.md` only; section G complete**. P1c as a whole is **not** complete; `docs/agent2/INTEGRATION.md` and the `ROADMAP.md` progress section still describe P1b [V].

**The two known delivery failures [V]:** both came from the intentional rule change "an unclear upload outcome is never blindly retried" (mock `failNext` errors are untagged, so they now go to `delivery-unknown`; the mock has no `reconcile`). At `9f9a6d2` they were rewritten as new tests and **pass**. Full A2 suite on Node 24: 187/187 in its own files; full tree adds no failure.

**Activation design [V, code read]:**
- Commands: a text block exactly `ANSWER` / `LOCK AI` / `UNLOCK AI` on its own line; thresholds 0.90 / 0.90 / 0.95 (floor 0.75); near misses are diagnostics only.
- Ledger keys `act-v2-sha256(…)` from stroke-position hashes, plus position-independent stroke **claims** and 48-px page-cell claims; every available identity is claimed; **no identity → no activation**.
- Lock state: one record (`lock`/`state`); missing, corrupt or unreadable → locked (`fail-closed`); PC authoritative; handwritten `UNLOCK AI` lifts only a handwritten lock and only in the AI Control notebook (handle equality with `config.aiControlNotebook`); exam lock blocks everything; every unlock starts a new random epoch.
- Precedence: locked batches consume `ANSWER` as suppressed; `LOCK AI` applied before `ANSWER`; a final lock re-read abandons reserved events.
- Mutex: in-process flag; delivery has its own `running` flag.
- Delivery lifecycle: `reserved → processing → composed → delivery-pending → delivered → completed`, plus `delivery-unknown`, `failed`, `abandoned`, `suppressed-by-lock`, `no-op`, `pre-existing`; PDF rendered once and stored (`pdf-<key>`); same `requestKey` every attempt; only errors tagged `uploadOutcome: 'not-sent'` are retried (max 3); anything else → `delivery-unknown`, re-uploaded only if `reconcile()` says absent, the port declares `idempotentUploads`, or the owner resolves it.
- PDF: hand-built PDF 1.4, standard fonts, WinAnsi, all bytes outside 32–126 octal-escaped, no actions/links/embedding, ≤ 40 pages, ≤ 4 MB; validated with A1's `validatePdfFormat` in tests. No injection path found [R, consistent with A5 spot read of `pdfString`].
- Untrusted content: notebook text fenced as data, look-alike delimiters and role prefixes neutralized; model output bounded (40k raw, 12 sections, …), control/bidi characters stripped, provenance forced to `general-knowledge`; at most one repair call.

**Contract proposals (`docs/agent2/CONTRACT-PROPOSALS.md`) [V]:** P-1 `AnswerSection.role?` (accepted in principle 2026-12-14, not applied); P-2 `IdentitySource { notebookKey(); pageKey() }` (keys `^[A-Za-z0-9_-]{8,128}$`); P-3 `LlmOptions.responseFormat?: 'text'|'json'`; P-4 `ChangeEvent.reason?: 'edit'|'baseline'`. **Required of A1 but not proposed** (in `src/ai/delivery.ts:59-82`): `DeliveryPort` with `guarantees.idempotentUploads`, `reconcile(requestKey,title) → 'present'|'absent'|'unknown'`, `uploadOutcome: 'not-sent'` error tagging, `ActivationConfig.aiControlNotebook`.

**Findings:**
- **[V, code read; reproduced in memory by A5 sub-review] HIGH — retroactive activation through a partial baseline.** `answerFlow.handle` drops pages whose recognition failed (`answerFlow.ts:128`) and passes the remaining pages to `processBatch`; when no sweep has completed, `establish()` builds the epoch baseline from that partial batch and still records `cover.strokes = true` (`engine.ts:240-262`, `347-351`). An `ANSWER` written while locked on the failed page is then "new" on the next batch and is answered. Fix (A2): never establish a baseline from a batch with any recognition failure or missing page; require an explicit "complete batch" flag (contract item 5).
- **[V, code read] MEDIUM — `stillUnlocked()` ignores the lock epoch** (`engine.ts:413-415`): lock-then-unlock during generation lets an answer from the earlier epoch be delivered. Fix: compare epochs.
- [R] `INTEGRATION.md` still tells A1 to call `completeBaselineSweep(epoch)` without the notebook list; following it gives unswept notebooks an empty baseline (same retroactive risk). Doc must be updated before A1 integrates.
- [R] A `LOCK AI` without identity in an identified notebook is silently ignored, while in an unidentified notebook it is applied: inconsistent fail-safe direction for the *lock* command (lock should always win). Owner decision; recommended: always apply.
- [R] A corrupt stored PDF is re-rendered (contradicts "never re-rendered"); ledger, claims and baselines grow without bound (up to 200k stroke fingerprints per notebook).
- [V] `ledger.advance` and baseline writes are read-then-write: single-process assumption (contract item 18).
- [R] Conversation memory is keyed by the run-local `NotebookHandle`: lost on restart, wrong-notebook attach if handles are reused (contract item 1).
- [V] Shared-file edit: `docs/ROADMAP.md` (inserted section after the phase table) — the most likely textual conflict once other agents add progress sections.

**Readiness:** strongest and most safety-critical branch; ready for an integration branch **after** the partial-baseline fix, the epoch check and the documentation update.

---

## 3. Agent 3 — `claude/gracious-franklin-mu1roc` @ `8f90121`

**Delivered (Batch 1 complete) [V]:**
- **Mathematics:** recursive-descent parser with token/node/depth caps, allowlisted LaTeX/Unicode conversion, exact `bigint` rationals, exact/surd/approximate evaluation, polynomials and factoring, linear, quadratic and polynomial (degree ≤ 8) equations, literal equations, linear systems (≤ 4 unknowns), functions (slope, intercepts, vertex), work checking (`check.ts`), graphs as data. Calculus, matrices, vectors and statistics return an explicit "not supported yet".
- **Physics:** SI dimension vectors and prefixes, dimensional analysis, significant figures, ~26 formulas over 7 topics, known/unknown extraction, formula chaining (≤ 5), unit-error detection, force diagrams and motion graphs as data.
- **Biology:** curated knowledge (~71 entries), processes/comparisons/structures, monohybrid Punnett squares, 26 misconception patterns. Explicitly unsupported outside coverage; **no LLM use** anywhere.
- **Registry:** `createScienceSolvers()`, `pickSolver(…, minimum 0.3)`; each solver implements the unchanged `SubjectSolver` contract.

**Local types that extend the shared contracts** (in `src/subjects/math/shared/`) [V]: `Provenance = 'deterministic-engine' | 'curated-knowledge' | 'llm-generated'`; `ErrorFinding{kind, step, stepText, issue, why, correction, hint, confidence}` (12 `ErrorKind`s); `ScientificResult` (status, answer, steps, hints, concepts, alternatives, verification, work findings, graphs, diagrams, notices, exam tips); `GraphData` (axes with units, series, key points, kind); `DiagramData` union (force diagram, flowchart, cycle, structure); `ScienceSolver extends SubjectSolver { analyze() }`; `RenderOptions` and a per-`StudyMode` render policy. All of it is flattened to text when converted to `AnswerSection` (only `plots` survive structurally; `latex` is never filled).

**Tests:** 253 new subject tests, all pass (reported 255 — off by two) [V]; full suite adds no failure [V].

**Findings:**
- **[V, probe] Hints-first leak (medium):** check-my-work with hints-first on `2x+3=11 / 2x=8 / x=3` prints "Why: … the right side should be 4, not 3" directly above "Suggested correction: withheld for now (hints first)".
- **[V, probe] Hint mode reveals the full procedure:** `Solve 2x+3=11` in `hint` mode lists "Subtract 3 from both sides", "Divide both sides by 2" (no final value). Whether that is acceptable for hint mode is a product decision (owner + A4).
- **[V, probe] F12 gap:** `3/4 + 1/6 =` returns "Not supported (The expression ends unexpectedly)". A trailing `=` (the primary equals-sign use case) is not handled.
- [R, A5 sub-review] `verified: true` also when the engine has checked a student's **wrong** work and for status "undefined": consumers must not read `verified` as "student correct".
- [R] `v = u + at = 0 + 2*5 = 10 m` is mis-read as a known `d = 10 m` (chained equalities in physics).
- [R] Engines are synchronous; `AbortSignal` is honoured only between operations, the hard bound is the 200k-operation budget. Acceptable.
- [V] Ownership smell: physics and biology import `math/shared/*`, `math/parser.ts`, `math/latex.ts`. Inside A3's own paths, so no rule broken; recommend `src/subjects/shared/` (AGENTS.md table change by A1).
- [R] Overlap: A3 already implements per-mode rendering policy (tutor, hint, check-my-work, exam-preparation) that A4 also implements; A3 formats text that A2 also composes.

**Readiness:** high for an integration branch (contract unchanged, no built-ins, bounded). Must fix the hints-first leak and agree the section-role / provenance / visualization contract before being consumed by A4's guard.

---

## 4. Agent 4 — `claude/cool-johnson-gv6yvt` @ `850279f`

**Status:** Batch 1 (`ffd5c41`) complete; **Batch 2 is partial** — the head is titled "batch 2 A/B", `src/study/README.md` was not updated for the new modules, and `storage.ts:14` references a README section that does not exist [V].

**Delivered [V]:** all 7 contract `StudyMode`s plus a local `step-by-step`; adaptive tutor; guided tutoring sessions (state machine, limits: 10 steps, 20 turns, 12 attempts, 7-day expiry); learning memory (opt-in, **off by default**, missing or unreadable settings = off, viewable, deletable by topic/scope/all, bounded retention, per-notebook or per-course scopes); flashcards (7 kinds, SM-2 spaced repetition); practice exams with **paper and answer key as separate objects** and deterministic grading; curriculum and class-note extraction with source labels; weakness analysis and targeted practice; study guides (5 formats); deterministic summarization (no LLM). `createStudyService` implements the `StudyService` contract exactly and returns an extended `StudyEngine`.

**Local types extending contracts [V]:** `TutoringMode` (8 values vs 7), `SectionRole` and `RoledSection = AnswerSection & { role? }`, `TutorOptions{mode, solver, attempts, hintsGiven, solutionRequested, scope}`, `SessionState/SessionEvent/SessionRecord/TutorAction`, memory scope and `LearningEvent` types, `ExamPaper`/`AnswerKeySheet`, a revisioned record envelope `{v, kind, rev, sum, data}` with `writeRecord` and an in-process `withStoreLock` (CAS emulation), `Clock`, `CalculationChecker`.

**Tests:** 202 new tests; all pass; suite adds no failure [V].

**Findings:**
- **[V, code read] Hint-mode leak via `latex` and `plots` (high for academic integrity):** in sessions, level-3 solver hints are screened with `screenHint(h.text, …)` only and then copied with all fields (`{ ...candidate }`), and the final filter also screens `s.text` only (`session.ts:311`, `:349`). A solver hint carrying `latex: ['x = 4']` or plot points at the root passes in hint-only mode.
- [R] If the solver output has no "Final answer" section the guard has nothing to compare against; "Divide 8 by 2 to get 4." passes.
- [R, code read partially] `RoledSection.role` is left on outgoing sections although a comment says it is stripped (extra key would fail any strict validator).
- **[V, code read] Session limit lock-out:** `start` counts every stored session key toward the 20-per-scope limit, including expired ones (`session.ts:431`); after 20 abandoned sessions no new persisted session can start until the scope is reset.
- [R] Lost updates: deck load-modify-save without the store lock (`service.ts:317-329`, `flashcards.ts:301`); memory and profile written under separate locks in `sessionTurn`.
- [R] Privacy: flashcard decks (containing note text) are persisted even when learning memory is off and are not removed by `deleteAll`/`deleteScope`; `deleteTopic` leaves profile mastery history; `setPreferences`/`setRetention` write while memory is off.
- [R] Exam keys are protected only by being separate objects: `exam()` returns paper and key together and the contract `practiceExam` places answers inline.
- [V] `withStoreLock` is in-process only; there is no cross-process CAS in the contract (contract item 18).

**Readiness:** not ready to merge until the hint-leak fixes, deck opt-in/deletion fix and README are done; API shape is stable enough for contract design now.

---

## 5. Summary table

| Agent | Verified head | Complete | Unfinished | New tests (Linux) | Blocking findings before integration |
|---|---|---|---|---|---|
| 1 | `9b552bf` | change-detection core, code-location gate, B1/B2 procedure, A1-001 proposal | all physical batches, facade, upload, store, Ollama | 27 (26 pass, 1 Windows-only) | identity contract; baseline rule for first sight |
| 2 | `9f9a6d2` | P1a, P1b, P1c section G | rest of P1c; docs | 164 (all pass) | partial-baseline retroactive activation; epoch check; docs |
| 3 | `8f90121` | Batch 1 (math, physics, biology) | Batch 2 | 253 (all pass) | hints-first leak in "Why"; trailing `=` |
| 4 | `850279f` | Batch 1, Batch 2 A/B | rest of Batch 2, README | 202 (all pass) | hint leak via latex/plots; deck opt-in/deletion; session lock-out |

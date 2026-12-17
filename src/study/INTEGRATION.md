# Study area integration (Agent 4)

How the study engine connects to Agents 1, 2 and 3, and the contract changes it proposes. Nothing here modifies a
shared contract: every proposal below is **additive and not applied**, pending review through the process in
`docs/AGENTS.md` §3. The adapters in `integration.ts` use only `src/contracts/` and are tested with mocks
(`tests/unit/study/integration.test.ts`, `tests/integration/study/endToEnd.test.ts`). No other agent's code is imported.

## Dependencies by agent

### Agent 1: device and storage

| Agent 4 needs | Today | Adapter |
|---|---|---|
| `PrivateStore` (`study`, `learning-memory`) | Contract; in-memory mock in tests | All persistence |
| A notebook identity that is stable across runs | `NotebookHandle` is run-local | `scopeForIdentity(id)` accepts a proposed `StableNotebookId` and fingerprints it; `notebookScope(handle)` remains for run-local use |
| Atomic read-modify-write | `put` is atomic replace only; no compare-and-swap | `withStoreLock` (in-process queue) plus revision checks in `storage.ts` |
| Deleting a whole area | Key-by-key `delete` | `deleteAllLearningData(store)` removes the `learning-memory` namespace and Agent 4's `study` keys (`deck.*`, `curriculum.user`) and reports any keys left behind |

**Process-local versus cross-process.** `withStoreLock` serialises writes made through one store object in one process.
It gives no guarantee across processes or across two store objects backed by the same files. Each record carries a
revision checked before writing, so most stale writes fail with `CONFLICT`. The check and the put are separate calls,
though, so two processes can still race. Cross-process correctness needs proposal A1 below.

### Agent 2: recognition, composition and LLM

| Agent 4 needs | Adapter / entry point |
|---|---|
| Valid `RecognitionResult`s for notes | `notesFromRecognition(results)` applies the shared `isRecognitionResult` validator and counts rejects |
| Choosing a solver for an `AnswerRequest` | `selectSolver(solvers, request, minScore)`: highest `canHandle` in 0..1; ties go to the subject match, then to list order; throwing or out-of-range scorers are ignored with a warning |
| Mapping `StudyMode` to the tutor | `tutoringModeFor(mode)`: unknown → `adaptive`; `step-by-step` accepted (proposal B1) |
| Composing the answer | `engine.tutor(...)` → `toAnswerDocument(request, response)`; guided sessions via `engine.startSession` / `engine.sessionTurn` |
| `LlmProvider` (optional) | Only `local: true` providers are used for hints and assisted note extraction; output is screened, grounded and all-or-nothing |

### Agent 3: solvers

| Agent 4 needs | Adapter |
|---|---|
| A well-formed `SolverResult` | `validateSolverResult(v)` (strict; malformed → `null`, so the tutor proceeds without a solver) and `solveSafely(solver, request, signal)` (errors → `null` plus a warning; cancellation propagates) |
| Which section is the final answer | `withExplicitRoles(result)` assigns roles and reports which ones came from the heading heuristic; unknown explicit roles fail closed to `final-answer` |
| Checking non-numeric calculation answers | `checkerFromEvaluator(evaluate)` turns Agent 3's expression evaluator into a `CalculationChecker`; errors, aborts, non-finite values and unit mismatches give `unknown` (review-required), never `correct` |
| Mistake categories for learning memory | `mistakeKindFrom(code)` maps proposed error codes (`sign-error`, `unit-error`, `wrong-formula`, …) to `MistakeKind`; unknown codes → `unknown` |

Agent 4 does not evaluate expressions, convert units or solve problems: those belong to Agent 3.

## Contract proposals

Batch 1 (still open; see `README.md`): B1 `StudyMode` adds `'step-by-step'`; B2 `AnswerSection.role`; B3 solution-request
and attempt fields on `AnswerRequest`; B4 separate `PracticeExam` answer key; B5 scoped `StudyService`; B6
`CalculationChecker`.

Batch 2:

**A1. Revisioned storage (Agent 1).** Add to `PrivateStore`:
```ts
getWithRevision(ns, key): Promise<{ value: Uint8Array; revision: string } | null>;
putIfRevision(ns, key, value, expected: string | null): Promise<boolean>; // atomic compare-and-swap
deletePrefix?(ns, prefix): Promise<number>;                               // optional bulk delete
```
This replaces the in-process lock for cross-process safety and makes `deleteAllLearningData` one call per area.

**A2. Tutoring session state (Agents 2 and 4).** `AnswerRequest.session?: { id: string; expectedTurns: number }` lets
Agent 2 resume a guided session from a later ANSWER command. The session state stays in Agent 4's `learning-memory`
namespace and is resumable only while memory is enabled. Agent 2 only carries the id.

**A3. Study scope and identity (Agent 1).** `NotebookPage.identity?: StableNotebookId`: a salted, opaque fingerprint
of the tablet document that survives restarts. Never a document name or tablet id. Agent 4 fingerprints it again
(`scopeForIdentity`).

**A4. Solution-request authorisation (Agent 2).** `AnswerRequest.solutionRequested?: boolean`, set only from an
explicit learner action on the page (never from recognised note text, which is untrusted). `hint` mode never reveals,
whatever this flag says.

**A5. Structured answer section roles (Agent 3).** Same as B2, with roles `final-answer | hint | step | check |
explanation`. Solvers should mark every intermediate result as `step` so the guard can withhold it.

**A6. Protected exam answer keys.** `PracticeExam` gains `answerKey?: { entries: … }`, delivered as a separate document.
The student paper never contains keys (`paperLeaksKey` enforces this and drops leaking questions). Time limits are
advisory metadata; nothing enforces timing.

**A7. Scientific calculation verification (Agent 3).** A capability equivalent to
`check(expected: number, response: string, unit: string | undefined, signal): Promise<'correct' | 'incorrect' | 'unknown'>`,
plus optional error codes (see `MISTAKE_CODE_MAP`) for learning memory.

Batch 3 (checkpoint 1, parts A–C). These items currently block integration. Each one has an isolated workaround inside
`src/study/`:

**C1. Solution authorisation decision (Agent 5 item 14, enforced by Agent 2).** Agent 4 decides it
(`decideAuthorization`):
`{ level: 'hint-only' | 'hints-first' | 'full'; reason: 'mode' | 'explicit-request' | 'attempts' | 'exam-restriction' |
'not-yet'; grantedBy: 'policy'; mode }`. Agent 5's draft names the exam reason `'exam-lock'`. Agent 4 avoids that word
because study code must never imply that it controls the exam lock. Proposal: accept either name and map one to the
other in an adapter. Until Agent 2 enforces the decision, `releaseSections` is the only enforcement point. It cannot
see content that Agent 2 adds after it.

**C2. Section role enum alignment (Agent 3 and Agent 5 item 8).** Agent 5 proposes
`answer | hint | step | explanation | check | finding | note | source`, where a missing role means `answer`. Agent 4
uses `final-answer | hint | step | check | explanation`. Mapping: `answer` ↔ `final-answer`. Agent 4 treats `finding`
as solution-bearing and releases `note` and `source` only as screened hints.

**C3. ErrorFinding `why` and `correction` (Agent 3 / Agent 5 item 11).** Both fields are solution-bearing. Until the
contract marks them, Agent 4 keeps them out of hint-only output through role filtering and the strict screen
(`screenStrict`: provider math, assigned values, "results in…" phrasing, numbers not in the question). A dedicated
contract field is still required.

**C4. Compare-and-set storage (Agent 1, Agent 5 K-1 `VersionedStore`).** Generation counters, deck revisions and
session `expectedTurns` are process-local. A second process can still restore data after a deletion. Agent 4 does not
claim cross-process safety until `compareAndSet` exists.

**C4a. Open cross-process findings.** S6-G11 (a session written by another process survives delete-all) and S6-G11b (concurrent card additions from two processes) remain open until C4 exists. In-process behaviour is covered by the deletion generation and the deck revision checks.

**C5. Stable notebook identity (Agent 1, A3 above).** This is still required for per-notebook scopes. Until it exists,
scopes come from the caller.

**C6. Prose answers.** The screen catches numeric, algebraic and phrased results. It cannot catch every prose answer
(for example, a biology definition stated as a hint). This is defence in depth only. The contract-level role/field
separation (C2, C3) is the real control.

### Batch 3 handoffs

- **Agent 2 (composition).**
  - Render `PresentationDocument`s (`presentation.ts`). Never merge an `answer-key` document into a learner
    document; respect `authorization`.
  - Carry only `TutoringSessionRef` (`toSessionRef`).
  - Enforce the solution authorization decision (C1) when it composes extra content.
  - Size local prompts with `fitContextBudget` (K-13).
- **Agent 3 (scientific hints and checking).**
  - Mark every section with a role (C2). Mark `ErrorFinding.why` and `correction` as solution-bearing (C3).
  - Supply verified calculation checks through `checkerFromEvaluator`. `gradePracticeSet` routes them.
  - Hint text from solvers passes `screenStrict` with origin `solver`. Digits are allowed there, but values and
    expressions from the solution are not.
- **Agent 5 (contracts).**
  - Item mapping is in `CONTRACT_COMPATIBILITY`. The conformance tests in `contractAdapters.test.ts` and the A4
    authorization scenarios 6–10 pass against this branch.
  - Open item: the reason spelling for exam restriction (C1).
- **Agent 10 (output).**
  - Documents are structured data only. Answer space is described, not drawn.
  - Answer keys are separate documents. Time limits are advisory notices.
- **Agent 1 (storage and identity).**
  - Implement K-1 compare-and-set and stable identity. Study storage then switches from the in-process lock to
    `casUpdate`. Until then, Agent 4 makes no cross-process safety claim.

### Batch 4 handoffs and responses

Security fixes in part L (see README):
- A4-4 now also refuses numeric answers in paper headings, notices, captions and cells (Agents 2 and 10).
- Solver-signal `step` values must be integers from 0 to 1,000, and error kinds must be own keys (Agent 3: please
  keep `step` numeric in LearningSignal v1).


- **Agent 1 (K-1 compare-and-set).** `casStorage.ts` is a synthetic, test-only preparation against
  `ProposedVersionedStore` (`createCasLearningStore`). It covers concurrent session creation, flashcard and
  profile writes, deletion during writes (epoch bump first, then tombstones), stale writers, bounded retries,
  memory turned off mid-operation, crash and restart (`recover()` sweeps older-epoch records), and no restore of
  deleted data. It is **not** production storage and does not close S6-G11 / G11b: those stay open until the real
  shared store passes independent cross-process verification. Wanted from K-1: a `purgeOlder` (P2) and one
  CAS-guarded record that holds the deletion generation (R-A4-1 after R-A1-1).
- **Agent 2.** P-12 (`AnswerRequest.solution?: 'allowed' | 'withheld'` set by Agent 4): agreed. Agent 4 would
  fill it from `decideAuthorization`, with `withheld` whenever the level is not `full`. P-13
  (`StudyService.answerKey?(examId, signal)`): agreed only if it returns nothing while an exam restriction is in
  force or before submission. `releaseMarkingGuide` is the reference behaviour. D-24: Agent 4 maps
  `clarify` / `clarification` / `unsupported` to screened hints (`fromProposedRole`); there is no exemption.
- **Agent 3.** `evidenceFromSolverSignal` consumes a structural mirror of the proposed `LearningSignal`
  (`signalVersion: 1`); any other version throws. Only verified or `certain` reasoning errors classify an
  attempt. Misconception text is matched to the curriculum catalogue and only the id is stored. C3 is still
  wanted: `ErrorFinding.why` and `correction` are treated as solution-bearing (role `final-answer`) until they
  carry a role.
- **Agent 5.**
  - D-28 reproduced and fixed (`d8713f6`).
  - D-25 equivalents were already withheld; regression tests added.
  - I5 roles mapped (`I5_ROLES`).
  - P6 adapter: `toP6Authorization` / `fromP6Authorization`. Inbound values are a fail-closed cap only.
  - Please re-check D-08 (the cross-process part depends on K-1) and close D-09.
- **Agent 6.** G10/G10b (older revisions kept) and G11/G11b (cross-process) remain open by design; see Agent 1
  above. R-A4-4 (saved versus automatic flashcards): proposed as a `CardSource`-level flag in a later batch; not
  changed in batch 4.
- **Agent 9.** G22 (no stable learning-profile API): `analyzeMasteryProfile` + `masteryReportDocument` are the
  proposed read surface; persistence is unchanged.
- **Agent 10.**
  - A4-1: `MODE_DISPLAY_NAMES`.
  - A4-2: `masteryWord` (five words plus an uncertainty flag).
  - A4-3: `selfTestDocument`.
  - A4-4: `assertNoKeyLeak` checks title, headings, captions, column headers, figure captions and notices. It
    runs inside `examDocuments`.
  - A4-5: `deletionScopeDocument`.
  - New document kinds: `mastery-report`, `learning-pathway`, `misconception-report`, `marking-guide` (answer-key
    audience), `flashcard-plan`, `self-test-results`, `deletion-scope`, `note-insights`, `exam-feedback`.
  - Question blocks may carry `figure` and `answerSpace: 'labels'`.

### Batch 5 handoffs and responses

Reviewed commits (the review cutoff; anything later is listed separately under "Post-cutoff"):

| Agent | Branch | Reviewed |
|---|---|---|
| 1 | agent1/b1-b2-preparation | 8ba73ce |
| 2 | claude/hopeful-hypatia-airb3y | a945a1b |
| 3 | claude/gracious-franklin-mu1roc | 81bf1bb |
| 5 | claude/laughing-carson-w2zon4 | e56ebfd |
| 6 | claude/gracious-ptolemy-diqzze | 3057d02 |
| 7 | claude/beautiful-hawking-43ub15 | ffd5964 |
| 8 | claude/eloquent-feynman-1tsz2b | c305a6a |
| 9 | claude/eager-meitner-t259yf | 1bb8b66 |
| 10 | claude/friendly-fermi-u5mlzi | 54828a8 |
| 11 | claude/upbeat-ritchie-i1tds2 | 3c78ea3 |

- **Agent 1 (K-1).**
  - `K1_ADAPTER_PROPOSAL.md` lists requirements R-K1-1 to R-K1-8 and how they map to the proposed I6
    store (`storeAdapter.ts`, `versionedFromI6`). Agent 4 writes no production storage and changes no
    shared contract.
  - Still needed from K-1:
    - atomic compare-and-set and create
    - content-removing delete, redact and `purgeOlder`
    - a guarded write
    - key listing
    - ST-10 keys
    - monotonic revisions
    - a decision on record size (decks reach 722 KB against 64 KiB)
    - real cross-process verification (W1 to W10)
  - Also from Agent 1: `LOCAL_EVAL_PLAN.md` is a sequential, no-download evaluation plan to run only
    after owner approval.
- **Agent 2.** `DOCUMENT_REQUIREMENTS.md` covers every study document, the leakage rules (figure labels
  and metadata now included) and the pagination rules (MAX_PAGES 40 with a truncation notice). There is
  no Agent 4 renderer.
- **Agent 3.**
  - LearningSignal v2 is consumed with provenance. Forged ability or difficulty fields are refused.
  - A v2 success counts only with `verifiedResult` and an exact, checked or rule-based category.
  - `MistakePattern` is mapped to maths mistake kinds (`PATTERN_KIND`).
  - `classifyMathsWork` uses `MATHS_KIND_OF` for conceptual, procedural, arithmetic and notation.
  - Physics model assumptions are mirrored as `PhysicsAssumption`. `assessPhysicsSetup` never reports a
    model as verified.
- **Agent 5.**
  - OD-9 is implemented only as the proposed policy `cardSaveDecision`: preview by default, save only on
    an explicit request with storage and memory on. The engine default is unchanged until the owner
    decides.
  - OD-2/H-40: store keys are ST-10 encoded (`encodeStoreKey`; Windows reserved names refused).
  - Please re-test D-08 and D-09 against 96426ad or later.
- **Agent 6.**
  - S6-G11c (a missing or rolled-back epoch resurrects data): fixed in the protocol. `recover()`
    rebuilds the epoch above every stamp; lost meta hides everything.
  - C05d (key pattern): fixed by encoding.
  - Please update `s4CasStorage.test.ts` to encoded keys. A key-mapped copy passes every regular test,
    and the G11c and C05d todos pass.
  - G13 (an intentional card save with memory off) conflicts with the proposed OD-9 policy. Owner
    decision needed.
  - G10/G10b and G11/G11b stay open until the real K-1 store passes cross-process verification.
    Synthetic models do not close them.
- **Agent 7.**
  - G-2: `fingerprint` runs its two passes in one loop, bit-identical and about 1.8 times faster.
  - G-1: `consolidateDuplicates` and `Deck.add` reuse token sets with a conservative size filter.
    Decisions are unchanged; 1,167 ms became 50 ms on about 800 synthetic cards in this container.
  - Record size (722 KB decks) is still open with K-1.
- **Agent 8.**
  - `notebookReview` applies these rules: readings below 0.85 confidence, uncertain or flagged never
    support a mistake; struck regions are never completed; margin notes are kept apart.
  - `PageMarking` mirrors the proposed struck and margin fields. It is not a shared contract.
- **Agent 9.** G22: `learningProfile` (version 1) is the stable read API. `shareableProfile` exposes only
  topic ids and status words. `adaptiveStatesFromProfile` and `demandsFromProfile` connect it to
  practice and planning.
- **Agent 10.** V12: LaTeX answer forms are withheld. New document kinds: `learning-profile`,
  `weekly-plan`, `practice-session`, `subject-skills`, `notebook-review`.
- **Agent 11.** A11→A4-2: `shareableProfile` gives topic ids and status only, never text. F11.3: the
  variable and unit checks overlap with `noteInsights`. Proposal: Agent 11 owns page-level detection,
  and Agent 4 keeps study summaries that cite Agent 11 results when present.

Post-cutoff (heads reviewed read-only after Agent 4 checkpoint 96426ad): Agent 1 34d64f4, 2 b6073ca, 3 33a1f32, 5 0c242fb, 6 820ed35, 7 799f5c1, 8 541c6f4, 9 cda66b4, 10 3b52948, 11 5c8549e. None of them changes `src/study/` or `tests/*/study/`. Agents 5, 6, 7, 8 and 10 still assess Agent 4 at 47ec426, so their "open" status for C05d, G11c, G-1 and G-2 predates the batch 5 fixes and needs a re-test.

- Agent 1: E3a only. No VersionedStore, CAS, guarded write or key listing, and no reply to K-1. `RecognitionResult` is unchanged. The proposed A1-002 record has `strikes[]` and `crossedOut` words; `PageMarking` can map to them later.
- Agent 2: asks Agent 4 for a curated science term list for confusable words. Accepted: the extended synthetic curriculum keywords can seed it, and an owner-verified list is needed before real use. `src/ai/study.ts` is unchanged (R9-L02 is still open, owned by Agent 2).
- Agent 3: LEARNING_SIGNAL_VERSION stays 2, and ErrorKind and MistakePattern are unchanged. The stricter `hintLadder` filter (it drops hints that state the answer as a decimal, fraction, number word or other unit) suits the adaptive layer. Agent 4 still treats every hint as untrusted and re-screens it. Difficulty stays rule-based and ability is never inferred.
- Agent 5 (I7):
  - N7-4 and OD-9 ask Agent 4 to remove the automatic deck save while memory is on (`service.ts`, `save === undefined && enabled`). OD-9 is still "awaiting approval", so the engine default is unchanged.
  - `cardSaveDecision` implements the proposed policy and its tests cover "no write without permission, no write with storage off".
  - Agent 4 will switch the default only after the owner approves. The open question (is "learning storage enabled" the memory switch?) is the owner's to answer.
  - The C-P6 blockers are now C-P1, C-P5 and OD-5.
  - OD-2 depends on Agent 1's VersionedStore. The record-size question (study scope up to 299 KB against 64 KiB) is still open with K-1.
- Agent 6 (S6): G11c, G13 and C05d are recorded as open at 47ec426. G11c and C05d were fixed in 04e8bb6 and need a re-test. `s4CasStorage` still uses dotted keys. No new suite loads `src/study`.
- Agent 7 (P7.3): G-1 (7,236 ms) and G-2 (11.6 ms) were measured at 47ec426. Both were addressed in 1a5ed77 and need a re-measure.
- Agent 8 (R8.4): `needsClarification` is proposed with a 0.5 clarify floor (uncalibrated). It is compatible with `notebookReview`, which never uses an uncertain reading as evidence. There are no margin-note fields yet.
- Agent 9 (R9.4, reviewed up to e8a3c6d): `learningProfile` is not wired yet (Agent 2-owned wiring). Agent 4 is not on the critical path. A new pending spec on cross-process deletion matches Agent 6 G11/G11b and K-1 R-K1-8.
- Agent 10 (UX10.3):
  - H4-1: the V01 to V12 channels are covered by `assertNoKeyLeak` and the batch 5 security tests. The conversation-level protected set is the tutor session's protected sections.
  - H4-2: check-my-work reports the first error only and holds back the correction (`classifyMathsWork` reports kinds and steps, never corrections).
  - H4-3: LaTeX is already flattened before matching.
  - H6-2: whether delete-all also deletes saved decks is an owner decision, together with Agent 6's C-S3-4 recommendation. The current behaviour (delete-all removes every Agent 4 record) is unchanged.
- Agent 11 (F11.3): asks Agent 4 to confirm a unified store with namespaces and per-namespace limits (F21, F27). Agent 4 agrees in principle, keeping the `study` and `learning-memory` namespaces and the limits in K1_ADAPTER_PROPOSAL. Final limits depend on K-1. F03 (`buildTemplate3` fields) and F28 (revision tracker link to learning memory) are proposed for the next batch. Agent 11 now leaves variable checks to Agent 3, so the F11.3 overlap no longer involves Agent 4.

### Standby handoffs (after 6fbfcba)

Batch 5 was accepted at `6fbfcba`. Agent 4 is in standby until integration work is assigned.
- The handoffs below are documentation only.
- No behaviour, test or shared contract changed. The only code edit corrects two comments in
  `storeAdapter.ts`: the I6 sketch does list keys.
- Batch 6 has not started.

| Handoff | For | Contents |
|---|---|---|
| [HANDOFF_K1_STORAGE.md](HANDOFF_K1_STORAGE.md) | Agents 1 and 5 | Minimum K-1 requirements R-K1-1 to R-K1-8, each checked against Agent 1 at `34d64f4` and Agent 5 at `0c242fb`, plus acceptance commands. |
| [HANDOFF_AGENT6.md](HANDOFF_AGENT6.md) | Agent 6 | Encoded-key rules and examples; the exact patch for `s4CasStorage.test.ts`, with results at `820ed35`; the exact Batch 5 regression tests and commands. |
| [HANDOFF_AGENT2.md](HANDOFF_AGENT2.md) | Agent 2 | Existing learning integration interfaces; the minimum set for the first handwritten-question workflow, which does not depend on Agent 4; science terminology requirements. No term list was built. |
| [PENDING_OWNER_DECISIONS.md](PENDING_OWNER_DECISIONS.md) | Owner | OD-9, G13 and H6-2: current behaviour, options, effects and affected tests. |

### Integration batch: recognized questions and Agent 3 results (after 29175a8)

Heads reviewed: Agent 1 `8cc92cc`, Agent 2 `109d12a`, Agent 3 `bdbf998`, Agent 5 `4a39405`, Agent 6 `9fa979a`,
Agent 9 `cc382e7`. Rechecked at the end of the batch against Agent 2 `4fa4b2a`, Agent 3 `eae6ef6`, Agent 5 `2cbfa4c`
and Agent 9 `50322fa` (see "Verification at the latest heads"). No shared contract changed and no study mode was
added.

**How a caller connects the existing modes.** Pass the recognized question as the contract `AnswerRequest`. As
`solver`, pass Agent 3's full result: `solve` in `full-explanation` mode (or `check-my-work` when the question carries
student work) with `hintsFirst: false`, plus the `Hints` section of the same question solved in `hint` mode. Agent 3
never returns hints and the answer together; the engine needs the answer to screen the hints. The engine then decides,
per mode, what is shown (P-12):

| Mode | With a recorded Agent 3 result (`tests/integration/study/pipeline.test.ts`) |
|---|---|
| instant, full explanation, step-by-step | The verified answer; steps where the mode shows them. |
| hint | Agent 3's hint lines, one at a time, each screened on its own. Never the answer. |
| check-my-work | Agent 3's check of the work, line by line. Line marks use fixed wording ("Your third line has a mistake."). The echoed step and the suggested correction are withheld. Agent 3's "Verification" of its own answer is not presented as a check of the student's work. |
| tutor, adaptive, exam preparation | Guidance first; the answer only after attempts or an explicit request, as before. |
| any mode with `examRestricted: true` | Nothing solution-bearing. |
| practice exam | Contract `practiceExam` (Agent 2's only call); `splitPracticeExam` keeps answers off the paper. |
| adaptive learning | `evidenceFromSolverSignal` counts only checked student work; then `learningProfile`. |

**Recognition uncertainty** (`readQuestion` in `notes.ts`; thresholds aligned with Agent 2's question analysis and
owner decision D4):

| Reading | When | Effect |
|---|---|---|
| needs clarification | No question text. A block below 0.6 that is maths, holds digits or symbols, or is unreadable. More than a third of the blocks below 0.6. Or the question stops mid-expression. | `tutor`, `startSession` and `sessionTurn` throw `StudyError` `NEEDS_CLARIFICATION` (field `request.question`) before any solver, model or memory use. Nothing is judged or stored. |
| uncertain | Answerable, but a block is below 0.8. | Tutoring continues with a low-confidence warning. The session is temporary: nothing reaches learning memory or progress summaries. |
| clear | Every block at or above 0.8. | As before. |

- Student answers: session `attempt` and `check-answer` events take `certainty: 'confirmed' | 'uncertain'`.
  An uncertain reading is refused with `NEEDS_CLARIFICATION` (field `session event.certainty`): no feedback, no count
  and no record.
- The contract `record()` and a course's `record()` carry no certainty. Callers must record only confirmed outcomes;
  the contract `LearningRecord` is unchanged.
- Flashcards already skip blocks below 0.8. The study guide marks blocks between 0.6 and 0.8 as uncertain and leaves
  out those below 0.6. The pipeline test checks both.
- Agent 2's analysis (`src/context/analysis.ts`) decides first in its flow; this check covers every caller of the
  study engine. Agent 2 asks for clarification in more cases: a question ending in a word such as "of", an uncertain
  block naming a symbol defined in the context, and ambiguous symbols, conflicting definitions or unresolved
  references. From `4fa4b2a` it also treats an unclosed bracket, an empty fraction or root, and a trailing `^`, `(`,
  `[` or `{` as incomplete. The study check refuses in two narrow cases Agent 2 (`4fa4b2a`) accepts: a block below
  0.6 holding `<`, `>`, `≤` or `≥`, and a question ending in `÷`.

**Defects fixed in this batch** (all in `src/study`). Each has a test that fails without the fix. The per-line hint
and check handling was written before its tests; those tests were then checked to fail with it removed.
- Answer disclosure:
  - Digits of other scripts (`x = ٤`) are read as values.
  - Number words above twenty, compounds and fraction words are values ("thirty", "forty-seven", "a hundred",
    "a third", "three quarters"). An ordinal on its own ("the third line") is not.
- Misleading feedback: check-my-work no longer says "Your work is consistent with the verified result" when no work
  was checked.
- Assessment and memory:
  - Agent 3's `solved` outcome (no student work checked) and `suspected` findings (wording matches) are not evidence
    about the student. Correct work checked the same way (`curated`) was already ignored, so biology progress no longer
    shows failures only.
- Rejected genuine results:
  - Up to 50 misconceptions per signal are accepted (Agent 3 biology reports up to 24).
  - Unknown Agent 3 mistake patterns go to review instead of throwing.
- Agent 3 compatibility: a "Hints" heading is a hint section, and multi-line hint and check sections are screened per
  line.

**Agent 2 compatibility (`109d12a`)**
- Agent 2 imports nothing from `src/study` and calls only `practiceExam`. Tutoring, sessions, `record`, flashcards and
  guides are not connected, so all seven modes in its flow are still answered by Agent 2's own chatbot.
- Exam lock: `applyStudyPolicy` hard-codes `examActive: false` (answerFlow.ts:157). The lock is enforced earlier (a
  locked notebook returns before recognition). A caller of `tutor` must still pass `examRestricted` when an exam is
  active.
- R9-E01: a request with no usable topic can produce an empty paper. The contract `PracticeExam` has no warnings
  field, so Agent 2 must check `questions.length`. This is Agent 2's open item.
- The reading check uses Agent 2's 0.6 threshold and materiality rule. It refuses a question Agent 2 accepts only in
  the two narrow cases listed under recognition uncertainty.
- Name collisions if both public surfaces are imported into one module: `SolutionAuthorization`, `SectionRole` and
  `sectionRole`.

**Agent 3 compatibility (`bdbf998`)**
- What works:
  - `validateSolverResult` accepts every recorded result.
  - Sections have no roles, so the heading convention applies.
  - Signal v2 validates.
- Limitations (none is a leak):
  - "Solution steps" counts as answer text. This makes step numbers answer numbers, and is why line marks are written
    as ordinals.
  - The first maths hint ("…one side…") is withheld because "one" reads as a number missing from the question
    (over-cautious). Resolved in the production readiness batch: see "Hint screening" there.
  - `validateSolverResult` drops `plots` and the non-contract `evidence`.
- Requests to Agent 3:
  - Add `evidence.verified`, or the label, to the learning signal. Category `checked` covers both "verified-checked"
    and "numerically-consistent", so a numerically consistent result is still counted as a confirmed success.
  - Cap misconceptions at the documented 12.
  - Every misconception is `likely`, so none is recorded as a misconception. This is conservative, and the outcome
    still counts.
  - The rendered Hints section is not screened by Agent 3's G15 fixes. The study layer screens it.

**Still mocked or recorded**
- The recognized question is a synthetic `AnswerRequest`: Agent 2's extraction and Agent 1's recognizer are not run.
- Agent 3 results are recordings (`tests/fixtures/study/agent3Recorded.ts`, from `bdbf998`), not live calls.
- The store is the in-memory test store, not a production store.

**Verification at the latest heads** (disposable scratch trees; nothing merged):
- Agent 3 `eae6ef6` produces byte-identical output for the seven recorded cases.
- Agent 5's compatibility suite (`2cbfa4c`), with `A5_IMPL_A4` set to this branch and Agent 2 `4fa4b2a` and Agent 3
  `eae6ef6` as the other implementations: 156 tests, 142 pass, 0 fail, 10 skipped, 4 todo.
  - The Agent 4 groups pass: the hint-only guard on every field, the hint policy, memory off by default, and a
    practice paper without answer-key text.
  - The skips and todos are outside Agent 4: production store and contract proposals, the mock device, and Agent 2's
    stroke order.
- Agent 6's study security tests (`9fa979a`): 55 tests, 52 pass, 0 fail, 3 todo (S6-G13, S6-G11 and S6-G11b, still
  open).
- Combined tree: main `ed69d20` with Agent 1 `8cc92cc`, Agent 2 `4fa4b2a`, Agent 3 `eae6ef6`, Agent 9 `50322fa` and
  this branch. No file is changed by two of them.
  - Agent 9's study, workflow, recovery, concurrency, endurance and integration suites: 107 tests, 92 pass, 1 fail,
    9 skipped, 5 todo. Every study group passes, including practice papers through Agent 2's flow and learning
    memory through the study service.
  - The skips are Agent 2's pending integration (answer key, flashcards, record, sessions and plans from the tablet;
    W7 to W10). The todos are Agent 1 and Agent 2 items: R9-I01, R9-I02, R9-I03, R9-E01 and R9-C03.
  - The failure is R9.2 K endurance: 9,759 keys remain in the `activation` namespace after 2,000 requests, where at
    most 4 are expected. That run does not use the study engine, and the study engine never writes that namespace.
    Agent 9's own run excludes endurance. It is left to Agent 2 and Agent 9 to triage.
  - This branch's study suite in the same tree: 677 of 677 pass.

**Remaining integration blockers**
1. Agent 2's flow connects only `practiceExam`. The tutoring modes, sessions, learning record and flashcards from the
   tablet need Agent 2 to call the engine, with `examRestricted` and `certainty`.
2. Recognition: Agent 1's real recognizer failed acceptance (44.4% character accuracy at best), and E3b's fixed
   confidence (0.5 or 0.3) puts every question below 0.6, so every question needs clarification.
3. Production storage:
   - I8-K1: route plain-path keys through `encodeStoreKey`.
   - OD-2: the production store.
   - S6-G11 and G11b: wait for the production store.
4. Owner decisions OD-9, G13 and H6-2 (saving and deletion defaults).
5. Topic identification: a bare equation ("Solve 3x + 2 = 14") matches no curriculum topic, so nothing is recorded for
   it. This fails safe. Mapping Agent 3's signal topic would close it (R9-E01's optional Agent 4 part).

### Production readiness batch (after 19f7942)

**Storage (Agents 1, 5 and 6).** An opt-in production layout now exists; it is **not enabled**. Details, the R-K1
status table and known limits are in [HANDOFF_K1_STORAGE.md](HANDOFF_K1_STORAGE.md) §7.
- `createStudyEngine({ store, storeLayout: { kind: 'production', create } })`, where `create` is the integrator's
  binding of the store's create-if-absent primitive (Agent 5 CC-2). Same option on `deleteAllLearningData`.
- I8-K1 is met in that layout: every stored key is encoded and meets the CC-2 caller rule.
- Engine side of S6-G11 and G11b on simulated processes: delete-all is a new deletion epoch, so a section that read
  before it cannot write after it, and concurrent additions are all kept. Memory turned off in another process during
  a write is refused or undone.
- Still needed before it is enabled: OD-2, real cross-process verification (R-K1-8, Agent 6 W1–W10), a guarded write
  for the R-K1-3 window, rollback detection in the store (R-K1-6), and a migration decision for plain-layout records.
- `storedLogicalKeys(store, ns)` lists logical keys for either layout. Tests that filter raw keys by prefix
  (`startsWith('session.')`) match nothing in the production layout and would pass vacuously.
- Fixed in both layouts: a deck handle loaded before delete-all could overwrite the re-created deck and write the
  deleted cards back (same revision number). Handles now also compare a fingerprint of the stored bytes.

**Study-mode interface for Agent 2** (details in [HANDOFF_AGENT2.md](HANDOFF_AGENT2.md) §7):
- Agent 6 S9-X1: the exam state now fails closed. `tutor`, `startSession`, `sessionTurn`, `decideAuthorization` and
  `sessionAuthorization` release a full solution only with `examRestricted: false`.
  - Sixteen of Agent 4's own tests now state `examRestricted: false` where they test unrestricted output. Their
    assertions are unchanged.
  - Agent 9's R9.6 E-B helper (`integration6.test.ts`) omits the state, so its instant check now sees hint-only.
    Adding `examRestricted: false` to that helper makes the suite pass again (8 pass, 2 todo, checked in the scratch
    tree).
- Agent 5 R-C1, Agent 9 R9-E01, Agent 10 INT-06: `practiceExam` refuses with `NEEDS_CLARIFICATION` (field `topics`)
  when no named topic has questions. `practiceTopicCoverage` names the uncovered topics.
  - Through Agent 2's flow, the outcome is now `failed` with no paper. It becomes `clarification` when Agent 2 maps the
    code.
- Agent 9 R9-S01: a full-mode response to a result without a final answer shows the check of the work and says no
  verified answer was produced. It is never empty.
  - Recorded live in `tests/fixtures/study/agent3Live.ts` (Agent 3 `23a125d` through Agent 2 `f6cd879`).

**Hint screening: Agent 3's own hints were withheld (false positives).**
- Cause: "one" in "whatever you do to one side, do to the other", "one allele of each gene" and "put one parent's
  gametes … the other's" was read as the value 1. In Agent 3's worked solutions, 1 appears as step numbering and as a
  count ("1 AA : 2 Aa : 1 aa"), so the answer-number rule withheld those hints. The unexplained-number rule did the
  same whenever the question had no 1.
- Change (`hintNumbers` in `guard.ts`): in engine and template text, a closed list of fixed phrasings is wording, not
  a value:
  - "one … the other" with side, parent, equation or end;
  - "one … at a time";
  - "one allele, copy, chromosome or gene of each";
  - "choose, pick or select one" (variable, unknown, equation, term, side or method, or "one to …");
  - "the two sides".
- The strict reading stays in four cases:
  - The value is a result of the solution: the answer itself, or a number right of '=' in a worked step (D-28; for
    example x = 1, or a step giving x − 3 = 1).
  - The hint states the unknown or the answer ("x is …", "the unknown is …").
  - The phrase is not on the list: "one box is aa, one box is AA", "the others", "the other three", "one aa of each
    square", "the two roots", "x equals the number of fingers on one hand".
  - The text comes from a model (provider): its screening is unchanged.
- Effect on 153 literal hint strings from Agent 3's code (solver origin, four contexts): the same 10 phrasings are now
  released. Nothing else changed, for solver or provider text.
- Still withheld, deliberately:
  - "one along the slope, one perpendicular to it": a "one …, one …" pair can list counts.
  - "…so the other side is 0", when 0 is not in the question.
  - "p + q = 1": an assignment form.
- Tests: `tests/unit/study/hintIdioms.test.ts` (11 tests) and the pipeline hint test, which now expects Agent 3's
  first hint.
  - Each safeguard was removed in turn (14 mutations); every one failed at least one test.
  - Agent 6's S6-G09 paraphrase attacks, D-05, D-19 and S6-G09c, and Agent 5's hint-policy suites, pass on this
    tree.

**Curriculum topics: questions that named no topic were excluded from learning evidence.**
- Cause: a session attempt is recorded only under a curriculum topic, and the topic came from the question's keywords
  alone. Three kinds of ordinary question matched none:
  - a keyword that ends a sentence ("Find the net force."): the full stop was read as part of the word;
  - a plural ("What do enzymes do?", "Solve these linear equations");
  - a bare equation, expression or formula with no topic words ("Solve 3x + 2 = 14", "V = IR, I = 2 A").
- Changes in `identifyTopics` (`curriculum.ts`), which notes and flashcards also use:
  - Sentence punctuation is not part of a word. A decimal point between digits stays.
  - A keyword also matches its regular plural (-s, -es, -y to -ies). A keyword listed with its plural ("fraction",
    "fractions") counts once for the same word. Prefixes and other endings still do not match ("workshop",
    "cellar").
  - Instructions about the student's own work name no topic: "show your work", "show all working", "check my work",
    "work it out", "work out the …". Before, "Show your work" named Work and energy for any physics question, and
    "Work out the acceleration." did too, by winning a tie on topic-id order. "Work done …", "show that the work …"
    and the physics term still count.
- New `resolveQuestionTopic` (`questionTopics.ts`), used by `tutor`, `startSession` and the new
  `engine.questionTopic(text, subject, { solverSignal })`. It tries three sources in order:
  1. The question's words, read by `identifyTopics` as above. They win when they match.
  2. The form, read from tokens; nothing is evaluated.
     - Mathematics: a linear equation (one variable, or as many equations as variables), a quadratic, arithmetic
       (fractions included) or trigonometry.
     - Physics: F = ma, the equations of motion, Ohm's law, kinetic and potential energy, and work. When no listed
       formula matches, the units after a number are used (m/s², m/s, kg, N, J, Ω, V, A).
  3. The topic and subtopic of Agent 3's learning signal. Its practice topics name what to practise next, not what
     the question is about, and are not used.
- Fail safe: there is no topic, and nothing is recorded, in these cases:
  - the form and the signal disagree, or the signal is for another subject;
  - the form or the signal gives a tie (for example "m = 5 kg, v = 3 m/s": mass and velocity weigh the same);
  - the form only looks linear: a product of variable factors, a variable in a denominator, a root, a logarithm,
    function notation, an absolute value, a symbolic exponent, or one equation in two unknowns ("y = 2x + 3");
  - the request is General: only its words count. A General request's keywords are read in every subject, so
    Agent 3's "General / check-work" would otherwise name Work and energy through "work".
- Forms are read for mathematics and physics requests only. Biology questions take their topic from their words or
  the signal. The synthetic curriculum has no genetics topic, so a Punnett cross gets none.
- The signal only names the topic. `tutor` and `startSession` accept it as `solverSignal`, named apart from the
  AbortSignal `signal`. Starting a session records nothing. Only the student's own attempts are recorded under the
  topic, and `evidenceFromSolverSignal` still refuses `solved` and `suspected`.
- Known limits, kept visible:
  - When keywords of two topics tie, the first topic in id order still wins, as before ("the force and the
    acceleration" names Forces).
  - A single-word keyword also matches a verb with the same spelling, as before ("the values range from …"), and now
    its -s form ("how a pulley works" names Work and energy). Owner curricula can avoid this with two-word keywords
    ("work done").
- Tests: `tests/unit/study/questionTopics.test.ts` (18 tests).
  - Each safeguard was removed in turn (30 mutations); every one failed at least one test.
  - Agent 5's suites (205 tests, 189 pass, 0 fail) give the same results with this change. So do Agent 6's ten files
    that use the study layer (134 tests, 66 pass, the same environmental failure).

**Learning evidence from exams: graded exam work never reached learning memory.**
- Cause: `grade` and `gradeBlueprintExam` return marks, and nothing recorded them. So `weaknesses`, `mastery`, the
  planners and the learning profile ignored a failed practice paper, in every subject. `mastery.ts` and
  `masteryProfile.ts` already count exam work as transfer evidence, but nothing produced it.
- New `engine.recordExam(scope, exam, responses, { submittedAt, signal })` grades the student's responses itself,
  then records the result. It returns `{ result, status, recorded, pendingReview, outsideCurriculum }`.
  - `result` is exactly what `grade` (or `gradeBlueprintExam`) returns.
  - `status` is `recorded`, `already-recorded`, `disabled` (memory off) or `stale` (learning data deleted while the
    exam was graded). Except for `recorded`, nothing is written.
- What counts (`examEvidence.ts`, pure):
  - An answer marked with certainty is one `exam` event: correct, incorrect or partially correct (for example, a
    value without its unit). Incorrect and partial marks carry the mistake kind `unknown`.
  - A question not answered is `skipped`, which is never evidence.
  - A written answer, a paraphrase, an unreadable number or a different unit is not certain. It is listed in
    `pendingReview` and not recorded.
  - A topic outside the curriculum is listed in `outsideCurriculum` and not recorded.
  - A numeric mark is certain when the calculation engine checked the student's own answer. The engine solving the
    question is never a mark.
  - The result must be the grading of the same paper: another exam, a missing or repeated question, another topic,
    another maximum or marks above it are refused.
- New `memory.recordAll(scope, events, { generation, once })` writes all of a submission's events in one write, or
  none. The memory-on, generation and production-layout guards of `record` apply.
  - With `once`, a submission already stored is not stored again. It is identified by activity, submission time and
    question.
  - A later submission of the same paper is a new attempt.
  - A call made after a deletion is a new action and records again. A deletion while the exam is graded refuses the
    write.
- Exam events are ordinary learning events: "delete all learning data", `deleteTopic` and `resetScope` remove them,
  and retention applies.
- Tests: `tests/unit/study/examEvidence.test.ts` (18 tests).
  - The cases are mathematics, physics and biology from the synthetic bank.
  - Concurrency is checked in one process and across simulated processes in the production layout: a concurrent
    submission, delete-all, and memory turned off mid-write.
  - Each safeguard was removed in turn (25 mutations); every one failed at least one test. One mutation removed a
    declaration and broke the code; the meaningful version of it (generation read after grading) fails the deletion
    test.

**Course selection: memory-off and delete-all could be overtaken by a selection in flight.**
- Cause: `select` read the memory switch and looked up the course before taking the store lock, and
  `clearSelection` forgot the process-local selection before it. Found while testing memory-off, deletion and
  concurrent calls.
  - Memory switched off, or everything deleted, while a selection waited for the lock: the selection was stored
    anyway (stored while memory was off, or after the deletion).
  - A course removed before a queued selection ran could still be selected.
  - `clearSelection` called after `select` could leave the selection in place.
  - With the production layout the write ignored memory-off in another process, and a conflict surfaced as an
    error instead of a retry.
  - A selection saved while memory was on left an older unsaved one, which came back when memory was switched off.
- Fix (`courses.ts`): `select` finds the course, reads the switch and writes in one locked section, retried from
  fresh reads on a conflict with another process; `clearSelection` clears in one. Calls take effect in call order.
  A saved selection replaces the unsaved one for its scope.
- Tests: 7 in `courses.test.ts` (memory-off, three delete-all paths, clearing, removal, the superseded selection,
  the 64-scope bound, restart) and 4 in `storeLayout.test.ts` (memory off just before and just after the write in
  another process, delete-all in another process, two processes selecting at once). Eight mutations; every one
  fails at least one test.
- Every other write that depends on the memory switch already read it inside its locked section.

**OD-9 (a) prepared as an opt-in, not enabled.** `createStudyEngine({ ..., deckSaving: 'explicit-with-memory' })`
routes deck saves through `cardSaveDecision` with one setting for memory and storage. The default stays
`'automatic'` (today). Details and what adopting it changes: `PENDING_OWNER_DECISIONS.md` ("Prepared alternatives").
Tests: `deckSaving.test.ts` (6; eight mutations, all fail a test). OD-9, G13 and H6-2 stay pending.

**Agent 6 S9 requirements (checkpoint `7305c21`): no model call under an exam restriction; model output is never `solver`.**
- The tutor called the local model for hints before it decided authorization, so an exam restriction (or an omitted
  or malformed exam state) did not stop the model call. It now calls the model only when `examRestricted` is exactly
  `false`; otherwise the hints come from templates and the solver, with a warning. Three existing tests now state
  `examRestricted: false`, which they assumed; one of them (provider locality) now tests the locality guard itself
  instead of passing through the exam guard. New test in `authorization.test.ts` (six exam states); three mutations,
  each fails it.
- **Integration rule: model output must never be passed as `solver`.** The tutor labels everything that is not a
  template or a hint from the engine's own provider as `solver` (`originOf`, `tutor.ts`), and sessions label
  everything that is not a template as `solver` (`session.ts`). Solver text is screened as reasoning-engine output
  (for example, the fixed-phrasing reading of S9-X3 applies to it, never to provider text) and its provenance can be
  `calculated`. Only Agent 3's reasoning-engine result may be passed as `solver` (tutor, `startSession`,
  `sessionTurn`); model text reaches the tutor only through the engine's `llm` provider.
- **What the engine cannot enforce.** It is not told about the bridge AI lock, and the contract `studyGuide` and an
  assisted extractor get no exam state. Agent 2's lock reader decides whether those are called (Agent 6's S9 §5
  requirements); HANDOFF_AGENT2.md §3 says so. (S9-X4 below adds an optional reader for `studyGuide`.)

**Agent 6 S9-X4 (checkpoint `91589dd`): the study guide asks no model without an exam state.**
- Finding (latent): the contract `studyGuide` passed the engine's provider to `buildStudyGuide` with no exam state
  and no locality check. Term text from the notes could reach a model, local or not, during an exam. No integration
  calls it with a model-backed engine yet.
- Fix: an optional reader, `StudyDeps.examRestriction: () => boolean | Promise<boolean>`. Another type is refused
  with `INVALID_INPUT`. Anything but exactly `false`, or a throw, counts as restricted.
  - `studyGuide` asks the model only when the reader returns exactly `false`. Without a reader it asks none and says
    so in the guide's notes.
  - `buildStudyGuide` uses only a local provider, as tutor hints and the assisted extractor do, and warns otherwise.
  - The tutor reads the reader before the model call and again before release; `startSession` and `sessionTurn`
    read it before release. A restriction that starts during the model call still applies.
  - It only adds to a call's own `examRestricted`: a reader that returns `false` never relaxes a call that states
    `true`.
  - No session reveals the answer on its first turn, in any mode. There the reader changes the reported level from
    `hints-first` to `hint-only`.
- Tests: `examState.test.ts`, describe 'exam restriction reader (S9-X4)', 8 tests. Of 15 mutations, 14 fail them. The
  15th (`!== true` for `=== false` in `studyGuide`) is equivalent, because the read there returns only `true` or
  `false`.
- Agent 6 independently verified S9-X4 fixed at `b88e35e`; it failed at `acec4ba` (their checkpoint `7c75576`,
  `docs/agent6/S9-SECURITY.md` §15.1). Their S9-X4 test is now an invariant, and a new tutor invariant (Study §5.1)
  checks that a call stating no exam gets no model hints and no answer while the reader reports one. Their study
  files at `7c75576`, run here against `c6425c7` in a disposable tree: 138 tests, 60 pass, 0 fail, 75 skipped, 3 todo
  (S6-G13, G11 and G11b, still open).
- Not changed: the assisted extractor (`createAssistedExtractor`) is not wired anywhere and has no exam state.
  Whoever wires it must gate it the same way. No code outside `src/study` calls it or `buildStudyGuide` (this branch
  and Agents 2, 3, 5 and 6 in the disposable trees). `buildStudyGuide` is now guarded itself (C7 below).

**C1 on #7 (comment 7755693616), C7 per-call freshness: the guide reads the exam state before each model call.**
- Finding: `studyGuide` read the reader once per guide, and `buildStudyGuide` then asked the provider once per
  definition, up to three times. A restriction, a read error or the string `'false'` that started during the first
  call did not stop the next calls, and their explanations were released. A direct `buildStudyGuide` call with a
  local provider and no exam state asked the provider too.
- Fix:
  - `buildStudyGuide` takes an `examRestriction` option with the engine reader's shape. It reads it just before each
    provider call and again before the guide is returned; only exactly `false` allows.
  - A restriction or an unknown state at any read withholds every model explanation in that guide, and a later
    `false` does not release them.
  - Without the option the builder asks no model and says so, so a direct call stays offline.
  - The engine passes its reader through a wrapper that also restricts when no reader is set, and without a reader
    it gives the builder no model at all: two independent guards.
  - No shared contract change. The tutor already read the reader before its single model call and again before
    release.
- Tests: `examState.test.ts`, describe 'study guide: the exam state is read before each model call and before
  release (C7)', 5 tests, with C1's three states after a change (restricted, a read error, `'false'`).
  - Of 15 mutations, 12 fail them. Each of the other 3 removes one guard of a redundant pair; removing either whole
    pair fails them.
  - One existing test (`curriculumGuide.test.ts`, LLM explanations) now states the no-exam reader it assumed.

**Verification at the latest heads** (disposable trees; nothing merged):
- Agent 5 `ee8d354` compatibility and `integration/agent5` suites, with the exam-state change (`A5_IMPL_A2` and
  `A5_IMPL_A3` set to the combined tree with Agent 2 `f6cd879` and Agent 3 `23a125d`, `A5_IMPL_A4` set to this tree):
  205 tests, 189 pass, 0 fail, 10 skipped, 6 todo. The todos are Agent 2 and mock items, including R-C1 through
  Agent 2's flow.
- Agent 6 `6a06900`, study security (`study`, `s4CasStorage`, `s9ExamStudy`): 53 pass, 0 fail, 10 skipped, 4 todo.
  - S9-X1 now passes.
  - Still open: S6-G13 (OD-9), and S6-G11 and G11b, which run on the default layout.
  - `repository.test.ts` fails in the scratch copy only because that copy is not a Git repository.
- Agent 9 `4897681` `integration6` in the combined tree: as above. R9-S01 passes there.

## Synthetic end-to-end examples

`tests/integration/study/endToEnd.test.ts`:

1. Recognition → validated notes → deck, guide and curriculum coverage (a malformed result is dropped).
2. ANSWER request in `hint` mode → solver chosen by `canHandle` → guarded session through hint, attempt and solution
   request: nothing reveals the answer. The mistake is recorded only with memory enabled.
3. `tutor` mode withholds the answer until an explicit solution request (documented policy).
4. Exam graded with an evaluator-backed checker; then `deleteAllLearningData` leaves no Agent 4 record and memory is
   disabled again.

`tests/integration/study/pipeline.test.ts` (integration batch): recorded Agent 3 results through every mode, the
exam restriction, `toAnswerDocument`, recognition uncertainty, flashcards and the study guide, solver signals and the
learning profile, practice exams, learning memory (off by default, confirmed outcomes only, delete-all) and explicit
flashcard saving. Its header lists what is real, recorded and mocked.

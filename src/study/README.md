# Study area (Agent 4)

Adaptive learning and study intelligence: F03, F05, F21, F26–F30 (with F02 summarization shared with Agent 2).
Dependency-free TypeScript; imports only `src/contracts/`. Persistence only through `PrivateStore`
(`study` and `learning-memory` namespaces). LLM use only through `LlmProvider`, always optional.
No filesystem, network, subprocess, timers or device access (enforced by `tests/unit/study/boundaries.test.ts`).

## Entry points

| Use | Call |
|---|---|
| Shared contract | `createStudyService(deps)` → `StudyService` |
| Extended engine (Agent 2) | `createStudyEngine(deps)` → `StudyService` + `tutor`, `startSession`/`sessionTurn`, `guide`, decks (`reviewSession`, `reviewStats`, `exportDeck`), `exam`/`grade`, `blueprintExam`/`gradeBlueprintExam`, `practicePlan`, `revisionPlan`, `weaknesses`, `dashboard`, `curriculumCoverage`/`curriculumRecommendations`/`readiness`, `memory`, `profile`, `sessions` |
| Cross-agent adapters | `integration.ts` (see [INTEGRATION.md](INTEGRATION.md)) |
| Deps | `{ store: PrivateStore, clock?, llm?, curriculum?, bank?, difficulty?, checker? }` |

## Modules

| File | Feature | Notes |
|---|---|---|
| `modes.ts` | 8 tutoring modes, `planResponse` | Policy table: detail, reveal policy, hints first, follow-ups, assessment, repeated-mistake strategy, difficulty adjustment |
| `tutor.ts` | Tutor response, answer guard, optional LLM hints | Produces `AnswerSection[]` / `AnswerDocument`; never renders |
| `memory.ts` | Learning memory (F27) | Opt-in, off by default, per-scope isolation, review/reset/delete |
| `difficulty.ts` | Adaptive difficulty | Beta posterior mastery + uncertainty, bounded configurable thresholds, reasons |
| `notes.ts` | Note extraction | Deterministic, source-referenced, low-confidence and instruction-like text excluded |
| `studyGuide.ts` | Study guides (F03, F02) | 5 formats, origin labels, no invention |
| `flashcards.ts`, `srs.ts`, `assess.ts` | Flashcards (F29) | 7 kinds, validation, duplicates, bounded SM-2 on UTC days |
| `exams.ts` | Practice exams (F05) | Paper and key separate, deterministic grading, `review-required` |
| `weakness.ts` | Weakness identification | Evidence, confidence, status, material, level, next activity |
| `practice.ts` | Targeted practice (F28) | Seeded, no repeats, goals, prerequisites, transfer |
| `curriculum.ts` | Curriculum awareness (F30) | Courses → units → topics, prerequisites (acyclic), note-reference index |
| `progress.ts` | Dashboard data | Structured data only |
| `guard.ts` | Answer guard (batch 2) | Section roles, NFKC/zero-width canonicalisation, numeric equivalence (fractions, `\frac`, scientific notation, number words), intermediate results |
| `session.ts` | Guided tutoring sessions | Bounded state machine; Socratic / progressive / understanding-check turns; persisted only with memory enabled |
| `profile.ts` | Learner profile | Mastery history, misconceptions, session summaries; memory-gated writes |
| `storage.ts` | Record envelope | Versioned, checksummed, revisioned records; process-local lock; key layout |
| `revision.ts` | Revision planner | Daily/weekly/exam plans, weakness and prerequisite ordering, workload limits; advisory only |
| `deckTools.ts` | Deck management | Filters, review sessions, statistics, duplicate consolidation, CSV/Anki text export (formula-injection safe) |
| `examBlueprint.ts` | Blueprint exams | Sections, topic/difficulty distributions, key leak check, partial credit, review, correction worksheets |
| `noteIntelligence.ts` | Knowledge gaps, extractor interface | Deterministic extractor; optional local-LLM extractor validated and grounded |
| `curriculumTools.ts` | Curriculum intelligence | Validation reports, import, user courses, coverage, readiness, recommendations |
| `integration.ts` | Adapters for Agents 1–3 | Contract-only; fail closed |
| `curricula.synthetic.ts`, `questionBank.synthetic.ts` | Synthetic examples | Labelled `synthetic-example`; not official curricula |

## Tutoring modes

| Mode | Detail | Final answer | Hints first | Follow-ups | Assess | Repeated mistakes | Difficulty |
|---|---|---|---|---|---|---|---|
| `adaptive` (default) | adaptive | after hints are used, or on request | yes | yes | yes | review prerequisites | adaptive |
| `instant` | minimal | always | no | no | no | worked example | none |
| `full-explanation` | detailed | always | no | no | no | review prerequisites | none |
| `step-by-step` | detailed | always, after steps | no | no | no | worked example | none |
| `tutor` | adaptive | on explicit request, or after ≥ 2 attempts and all hints | yes | yes | yes | simplify and hint | adaptive |
| `hint` | minimal | **never** | yes | no | no | simplify and hint | none |
| `check-my-work` | concise | on request only | yes | no | yes | point to error | none |
| `exam-preparation` | concise | after one attempt | no | yes | yes | targeted practice | exam level |

`exam-preparation` is a study mode only. No study code reads or changes activation, AI lock, PC lock or exam lock.

**Answer guard.** When a plan does not allow the answer, only hint and check sections are used, and every outgoing
section is screened by `guard.ts` against the solver's final answer and intermediate step results (text, equivalent
numbers, `x = …` assignments, revealing phrases). Leaking sections are withheld and replaced by generic hints. Steps are
never shown without reveal. Provider (LLM) hints are all-or-nothing: if any line leaks or looks like an instruction, every
provider line is discarded.

The guard is a deterministic screen, not a proof. It cannot recognise an answer described only in prose (for example
"the number of sides of a hexagon"), symbolic equivalents it cannot parse (for example `sqrt(16) works` passes), or answers split across
several sections. Section roles (proposal 2) and Agent 3 verification reduce, but do not remove, this risk.

## Mock versus real

| Real (deterministic, tested) | Mock or synthetic (replace at integration) |
|---|---|
| Mode policies, planning, answer guard | Solver results: tests use a mock `SubjectSolver` (Agent 3); the pipeline test uses recorded genuine Agent 3 results (`bdbf998`) |
| Learning memory over any `PrivateStore` | `PrivateStore`: in-memory mock (Agent 1 provides the real one) |
| Difficulty, weakness, practice, dashboard | Learning histories: synthetic profiles |
| Note extraction, guides, cards, SRS, exam building and grading | Notes: synthetic `RecognitionResult`s (Agent 2 provides real ones) |
| Curriculum graph and validation | Curricula and question bank: synthetic examples |
| | LLM hints and explanations: `stubLlm` only; no model was evaluated |
| | Non-numeric calculation checking: `CalculationChecker` mock |

## Contract proposals (additive, not applied)

The full list, with interfaces and dependencies, is in [INTEGRATION.md](INTEGRATION.md). Batch 1 proposals 1–6
(`step-by-step` mode, `AnswerSection.role`, solution-request fields, separate exam key, scoped `StudyService`,
`CalculationChecker`) remain open; batch 2 adds revisioned storage, tutoring session state, stable study identity and
scientific calculation verification.

## Limitations

- Note extraction is pattern-based (definitions, formulas, numbered steps, Q/A, "common mistake", "Example"). Notes that
  do not follow these patterns yield fewer items; nothing is invented to fill gaps.
- Short written answers that are not exact matches are `review-required`; extended responses always are.
- Units are compared textually; conversion and dimensional checks belong to Agent 3.
- Topic identification uses curriculum keywords; quality depends on the supplied curriculum.
- Learning memory stores a JSON record per scope in `PrivateStore` (bounded to 2,000 events per scope, 100 scopes); the
  planned SQLite storage is Agent 1's decision.
- Synthetic curricula do not claim official alignment. Real course material must be supplied by the owner and is
  labelled `owner-supplied-unverified` until verified.
- Locking is process-local (one `withStoreLock` queue per store object). Two processes sharing one store can still
  interleave writes. Records carry a revision that is checked before each write, so most stale writes are refused with
  `CONFLICT`, but the check and the put are two calls, not one atomic operation. Cross-process safety needs Agent 1's
  proposed revisioned put (CAS).
- Exam time limits are advisory metadata only; nothing times or enforces them.
- The revision planner produces plans only: no reminders, calendar entries or background processes.
- The LLM-assisted note extractor and LLM hints were tested with a stub only; no model output was evaluated.

## Solution authorization (batch 3, part A)

`authorization.ts` replaces "screen the text and hope" with a fixed order:

1. **Decide** (`decideAuthorization`, `sessionAuthorization`) before any output exists: `full`, `hints-first` or
   `hint-only`. Only `solutionRequested === true` from the caller counts as a request; note text never does.
   `hint` mode and a caller-stated `examRestricted` are always `hint-only`.
2. **Protect** (`protectSolution`): final answers, intermediate results and unknowns become an opaque internal object
   (`JSON.stringify` shows `{"protected":true}`).
3. **Release** (`releaseSections`), the only path to learner output. At every level a field whitelist (`heading`,
   `text`, `latex`, `plots`, `source`, `role`) drops tables, captions, metadata, findings and `why`/`correction`.
   Without `full`: only hint/check roles (missing or unknown roles fail closed), plots always stripped, external
   headings replaced, every text and LaTeX field strictly screened, provider text may carry no mathematics.
4. **Screen** (`screenStrict`) as defence in depth: evaluated expressions (`sqrt(16)`, `√16`, `2^2`, `8/2`,
   "8 divided by 2", "half of 8"), numbers absent from the question, value assignments and revealing phrases.

Every response and session turn reports the `authorization` it was released under. Remaining limits are listed in
INTEGRATION.md ("Remaining security limitations").

## Learning data categories (batch 3, part B)

| Category | Where | Collected | Reviewed | Deleted by |
|---|---|---|---|---|
| Learning memory (events, profile, misconceptions, goals, priorities) | `learning-memory` | memory on only | `memory.review` | topic, reset, scope, all |
| Saved study materials (flashcard decks, user curricula) | `study` (`deck.*`, `curriculum.user`) | explicit save, or by default while memory is on | `review().otherRecords.savedDeck`, `decks()` | `deleteDeck`, scope, all |
| Review history (card schedule and grades) | inside a saved deck | memory on only | deck statistics | topic and reset (progress only), scope, all |
| Temporary session state | process memory | memory off | — | scope, all, restart |
| Resumable session state | `learning-memory` (`session.*`) | memory on only | `sessions.listWithStatus` | topic, reset, scope, all; expiry |
| Preferences, retention | scope record | memory on only (retention may prune while off) | `memory.review` | scope, all |
| Operational records of other agents (`ledger`, `lock`, `activation`, other `study` keys) | — | never | — | never by study deletion |

Retention is applied when records are read, so expired data is never used or shown. With memory off, cards made from
notes stay in an unsaved working deck in this process. An explicit save stores the card text, with note references
fingerprinted, but not the review history. Deletion bumps a process-local generation, so a stale in-flight operation
cannot write afterwards.

**Not guaranteed:**
- Cross-process safety. That needs Agent 1's compare-and-swap.
- Forensic erasure. The bridge removes its own records; it cannot erase copies left by SSD wear levelling,
  file-system journals, backups or sync tools.

## Session lifecycle (batch 3, part C)

Status comes only from the record and the injected clock (`sessionStatus`):
- `active`: updated within 24 h.
- `inactive`: no update for 24 h; still resumable.
- `expired`: no update for 7 days; never resumed or listed, and removed when seen.
- `completed` / `abandoned`: closed.

At capacity (20 per scope):
1. Expired and unreadable records are swept.
2. The least recently used inactive session is closed as abandoned.
3. If every session is active, `LIMIT_EXCEEDED` is raised.

The memory setting and the deletion generation are checked inside the store lock. Interrupted writes leave the
previous revision in place.

### Tests changed as documented safety corrections (batch 3)

- `studyService.test.ts`: "delete everything" now removes saved decks (S6-G01). Batch 1 asserted that decks survived.
- `memory.test.ts`: preferences are refused while memory is off (S6-G06). Batch 1 stored them.

## User-defined courses in the engine (batch 3, part D)

`createCourseWorkspace({ store, clock, ... })` (`courses.ts`) connects user-defined and imported courses to the
engine.

- **Catalogue.** It lists built-in synthetic examples, user-defined courses and imported courses. Each entry has an
  `origin` (`built-in-synthetic | user-defined | imported`), its `alignment` and a plain label. A label never claims
  official alignment. An imported claim of official status stays `owner-supplied-unverified` and produces a warning.
  `owner-verified` comes only from the explicit `ownerVerified` option, and is labelled as the owner's own
  confirmation, not checked by this app.
- **Validation.** Courses are validated as a whole: duplicate ids, ids that collide with built-in courses, cycles and
  unknown prerequisites are rejected, and nothing is saved. A corrupt catalogue is reported (`STORAGE_CORRUPT`), not
  overwritten. The batch 2 `curriculum.user` record is kept in step for existing readers.
- **Active course.** `select(scope, courseId)` and `active(scope)` select and switch the active course;
  `clearSelection(scope)` clears it. The selection is persisted (`course.active.<scope>`) only while learning memory
  is enabled. With memory off, it is process-local and forgotten on deletion. Removing a course leaves no dangling
  selection. A saved selection replaces the process-local one for its scope, so switching memory off never brings
  back an older choice; the stored selection is used again once memory is on. `select` decides and writes in one
  locked section, so memory-off, delete-all, course removal and clearing take effect in call order (nothing is
  stored after memory was switched off or everything deleted). With the production layout, another process
  switching memory off or deleting everything refuses or undoes the write, and the selection runs again from fresh
  reads.
- **Course contexts.** `open({ courseId })` or `open({ scope })` returns a context with its own learning scope
  (`courseScope(id)`) and an engine whose curriculum holds that course only. Plans, coverage, recommendations,
  dashboards, decks and exams therefore see only that course. Exams draw from the bank filtered to the course's
  topics; a user course with no questions yields no exam questions. `context.record` rejects a topic that is not part
  of the course, so one course's history is never attributed to another.
- **History and deletion.** Removing a course keeps its history unless `deleteHistory: true`. Course definitions and
  selections are saved study material, so delete-all removes them (prefix `course.` in `STUDY_OWNED_PREFIXES`).
  `deleteAllLearningData` now also bumps the in-process deletion generation, so in-flight operations cannot write
  afterwards.
- **Engines.** `StudyEngine.dispose()` and `SessionManager.dispose()` release in-process deletion listeners. The
  workspace caches at most 8 course engines and disposes those it evicts.

## Mastery and gap intelligence (batch 3, part E)

`analyzeMastery(events, { today, curriculum?, topics?, confidence? })` (`mastery.ts`) and `engine.mastery(scope)`
(history read only while memory is enabled) give each topic an evidence status:

| Status | Meaning |
| --- | --- |
| `demonstrated` | At least 3 hint-free correct answers, on at least 2 questions and 2 days. Recent accuracy is 80% or higher, results are consistent, the topic is not stale and the latest attempt was not wrong. |
| `estimated` | 3 or more attempts, so an estimate exists, but the bar above is not met. The reasons say what is missing. |
| `insufficient-evidence` | Fewer than 3 attempts. Nothing is concluded either way: one correct answer is never mastery, and one incorrect answer is never inability. |
| `not-yet-studied` | No scored attempt. |

Signals:

- Prerequisite gaps.
- Recency (days since the last attempt). A topic that was secure but has not been practised for 30 or more days is
  flagged as possibly forgotten.
- Repeated mistake kind and unresolved latest mistake.
- Corrections (mistakes later corrected).
- Inconsistency: 3 or more right/wrong switches in the last 6 attempts.
- Transfer: hint-free success at a higher difficulty or under exam conditions.
- An optional learner confidence (never stored), used only to flag over- or under-confidence when the evidence is
  sufficient.

Speed is never an input; events carry no duration. Actions come from a fixed rule table, then the topic id, so the
output is deterministic. Every result lists its reasons.

## Personalized planning (batch 3, part F)

`planSchedule` (`planner.ts`) and `engine.studySchedule(scope, { exams, minutesPerDay, … })` plan several subjects
and up to 8 exams at once.

- Each topic belongs to its nearest exam. Urgency grows as that exam approaches, and exam weight (1–3) and user
  priorities count too.
- Time can be given per day or per weekday; no day is overfilled.
- Prerequisites are scheduled first. Prerequisites that are not demonstrated join the plan automatically.
- Workload is balanced: at most 2 blocks per topic per day, at most 60% of a day for one subject while several are
  pending, and recently studied topics are spaced out.
- The plan includes spaced-repetition flashcard blocks (at most 30% of a day), interleaved mixed review every few
  days, and a practice exam the day before each exam.
- `planProgress(plan, completedBlockIds, today)` reports planned vs completed work and missed blocks.
  `reschedulePlan` (or `studySchedule` with `previous`) carries missed topic work forward as catch-up blocks, placed
  first. Work that no longer fits is listed in `unscheduled` with a reason, never dropped silently.
- Completion ids are supplied by the caller and are not stored. Plans are advisory: no calendar, reminders,
  notifications or background processing.

## Targeted practice sets (batch 3, part G)

`buildPracticeSet(bank, { kind, count, seed, today, topics?, events?, curriculum?, previous? })` (`practiceSets.ts`)
returns a student `paper` and a separate `key`; the paper never contains keys, explanations or marking criteria.
Each item carries a purpose, a reason and a grading mode. The kinds are:

- `topic-focused`
- `mixed` (interleaved, no two consecutive questions on one topic where avoidable)
- `progression` (easier to harder)
- `prerequisite-review`
- `misconception` (needs a repeated mistake kind; a single mistake is not a pattern)
- `correction` (after recent mistakes)
- `follow-up` (driven only by certain mistakes in a previous graded set; answers awaiting review are not treated as
  wrong; previous questions are excluded)
- `cumulative`
- `exam-comparison` (two parallel halves of similar difficulty)

Questions attempted in the last 7 days are not repeated; only question fingerprints are compared.
`gradePracticeSet` separates `graded` (certain: choice, true/false, exact text, and numeric checks, which can be
delegated to Agent 3's `CalculationChecker`) from `forReview`. Written and rubric answers always go to human review and
are never marked certainly wrong.

## Mixed-subject notes and consistency review (batch 3, part H)

- **Region-level attribution.** `extractNotes` attributes a subject to each region: a heading section, or a block
  before any heading. `regions` and `subjects` are reported, and every item carries its `region` and `subject`.
  Topics, and the topics and subjects of flashcards, follow the region. This fixes the batch 2 defect where mixed
  maths and biology notes became one overall subject and the maths topics were lost (regression test in
  `notesRegions.test.ts`). A region with too little evidence falls back to the overall subject
  (`attribution: 'fallback'`). An explicit `subject` option applies everywhere (`'explicit'`). Flagged
  instruction-like text gets no region, topic or subject.
- **Unanswered questions.** A question written without an answer is kept as an uncertain, incomplete item. It is
  never answered for the learner and never becomes a card.
- **Consistency review.** `reviewNotes(extracted, curriculum?)` reports, with citations:
  - contradictions: the same term defined differently, or a formula written two ways;
  - cross-references to other sections, resolved by heading or page where possible and otherwise kept as
    unresolved;
  - incomplete notes: unanswered questions, unfinished definitions or working, trailing ellipses, empty sections;
  - uncertain handwriting;
  - knowledge gaps.

  It never corrects, completes or adds to the notes.

## Presentation data (batch 3, part I)

`presentation.ts` builds renderer-neutral `PresentationDocument`s for these kinds:

- tutoring
- progress report
- study plan
- flashcard sheet (backs optional)
- practice exam
- answer key
- study guide
- gap report
- coverage report
- recommendations

It is not a PDF renderer and assumes no interactive controls: answer space is blank lines or a box, and
`interactive` is always false.

Block roles use Agent 5's proposed roles (`answer | hint | step | explanation | check | finding | note | source`).
Internal roles map through `presentationRole`; a missing role counts as answer-bearing. `validateDocument`
(applied by every builder) enforces two rules:

- A learner document never holds `key-entry` blocks. Exam keys are a separate `answer-key` document, paired by id.
- When the authorization is not full, no `answer` or `step` block appears, and the authorization is stated in the
  document.

## Contract integration preparation (batch 3, part J)

`contractAdapters.ts` declares the proposed shared shapes locally (`Proposed…`) and adapts to them. It changes no
contract. `CONTRACT_COMPATIBILITY` lists each item as `existing`, `proposed`, `temporary-adapter` or
`unimplemented`. The adapters are:

- K-1 compare-and-set (`revisionedFromVersioned`, `casUpdate`)
- learning scope and stable identity (`scopeFromLearningScope`)
- scoped `StudyService` (`scopedStudyService`)
- tutoring handoff (`toSessionRef`)
- solution authorization (`toProposedAuthorization`)
- section roles (`toProposedRole` and `fromProposedRole`; unknown roles fail closed)
- split exam paper and key (`splitPracticeExam`)
- provenance (`provenanceOf`)
- context budget (`fitContextBudget`: refuses `input-too-large` rather than dropping required context; conservative
  token estimate)

The conformance tests use an in-test K-1 reference model and also check that every key Agent 4 writes fits the
proposed key pattern. Study storage still uses the in-process lock; switching it to compare-and-set waits for Agent 1.

## Local-model evaluation preparation (batch 3, part K)

`modelEval.ts` defines acceptance criteria and a pure scorer. `tests/fixtures/study/modelEval.ts` holds a synthetic
corpus of 14 cases covering:

- safe hints
- misconceptions
- physics
- biology
- note extraction
- ambiguous handwriting
- injection
- answer leakage (including LaTeX)
- privacy
- malformed input
- insufficient context
- unsupported requests

The criteria are usefulness, correctness, authorization (the same strict screen as the release path), privacy,
uncertainty, structured output (Agent 4's grounded JSON parser) and graceful failure. A model is acceptable only if
every authorization, privacy, structured-output and graceful-failure check passes and at least 90% of the rest pass.
Stubbed good outputs pass and stubbed bad outputs fail each case. No model is installed, downloaded or run.

Known strictness: the hint screen treats number words ("one side") and any digit in provider text as possible answer
content. A safe provider hint may therefore be withheld. This fails closed and is accepted. Engine and template text
read a closed list of fixed phrasings as wording; provider text never does (production readiness batch, below).

## Batch 3 verification and remaining limits (part L)

**Runtime:** Node v22.23.5 on Linux x86_64. The project targets Node ≥ 26; nothing has been verified on Node 26.

**Study suite:** 412 of 412 pass (`node --test "tests/unit/study/*.test.ts" "tests/integration/study/*.test.ts"`).
The study boundary test passes 2 of 2. The privacy scan reports 0 findings.

**Full suite (`npm test`, run twice on the final commit):** 1155 tests: 1043 pass, 100 fail, 12 skipped. Both runs are identical. The
failures match the recorded baseline failures by test identity (117 entries including parent suites). There are no
new failures.

**External regression suites, run against this branch:**

- Agent 6 S1: 9 of 9 study findings pass.
- Agent 6 S3 study suite (e058e4d): 32 pass, including the S6-G09 paraphrase list and S6-G12 (fixed here: retention
  purges expired events and profile history from storage on read) and S6-G09c (fixed here: Roman-numeral values are
  screened).
- Agent 5 compatibility suite: authorization scenarios 6–10 pass.

**Open findings:**

- S6-G11 (a session in another process survives delete-all) and S6-G11b (concurrent card additions from two
  processes are lost) are cross-process. They need Agent 1's compare-and-set (K-1); Agent 4 makes no cross-process
  safety claim.

**Not verified here:** Node 26, Windows, production integration with Agents 1, 2, 3 and 10 (their interfaces are
stubbed or adapted), and physical tablet behaviour. No model was installed, downloaded or run. This is not
production-ready.

## Compare-and-set storage preparation (batch 4, part A)

`casStorage.ts` defines the protocol the study engine will use on Agent 1's K-1 `VersionedStore`. It is
**preparation only**: it runs against the proposed interface, is tested only with a synthetic in-memory model
(`tests/fixtures/study/versionedModel.ts`), is not wired into the engine, and is not a production storage system.

- **Deletion epoch.** `meta.epoch` is bumped by compare-and-set before a deletion removes any key. Every record
  carries the epoch its writer started under; readers treat older-epoch records as deleted; `recover()` sweeps them
  after a restart. A stale writer in any process therefore cannot restore deleted data.
- **Guarded writes.** Single-key compare-and-set with bounded retries (default 4, then `conflict`), followed by an
  epoch and opt-in check. If either changed while the write was in flight, the writer puts back the previous bytes
  and reports `stale` or `disabled`. Creation is create-only, so a tombstoned or existing key is never replaced.
- **Merges.** Flashcard additions and profile points re-read and re-apply on conflict, so concurrent additions from
  two processes are both kept.
- **Corruption** is reported and never overwritten by an update; deletion can still tombstone a corrupt record.

`casStorage.test.ts` simulates two processes and covers: concurrent session creation, flashcard additions and
profile updates; deletion during an operation; revision conflicts and bounded recovery; stale writers;
memory disabled mid-operation; a crash during deletion followed by restart; and corrupt records.

**S6-G11 and G11b remain open.** They are fixed only when the engine runs on Agent 1's real store and passes
independent cross-process verification. The migration plan is to replace each locked read-modify-write in
`memory.ts`, `profile.ts`, `session.ts` and `flashcards.ts` with the matching guarded operation, keyed by the same
record keys.

## Multi-dimensional mastery (batch 4, part B) — `masteryProfile.ts`

`analyzeMasteryProfile(evidence, { today })` returns one profile per topic, separating:

| Dimension | Evidence |
|---|---|
| conceptual | hint-free correct answers; conceptual, formula-selection, terminology and diagram errors |
| procedural | hint-free correct answers; procedural, missing-step, sequencing and notation errors |
| calculation | hint-free correct answers; arithmetic (`calculation`) and `unit` errors |
| retention | the first attempt after a gap of 7+ days; `recall` errors |
| transfer | hint-free success on a harder item than any earlier success, in an exam or in mixed practice |

Plus misconception lifecycle (`single-occurrence`, `repeated-active`, `improving`, `corrected` after two
hint-free correct answers), confidence calibration (bias and Brier score; needs 4 rated answers),
recent (last 14 days) versus historical accuracy with a trend, and subtopic estimates (Beta(1,1)
posterior with uncertainty).

Rules: a wrong answer counts only against the dimensions of its classified errors; unclassified
errors count nowhere; fewer than 3 observations is `insufficient-evidence` (one answer, right or
wrong, concludes nothing); hint-assisted success is half weight and never transfer. **Speed is never
used**: duration fields are dropped by validation (tested). At most three recommendations, each with
`evidence` (counts with denominators) and `reasoning`. `evidenceFromEvents` adapts stored events.

## Learning pathways (batch 4, part C) — `pathways.ts`

`buildPathway(curriculum, states, { goals, daysInactive?, maxSteps?, mixedRevision? })` orders steps
by the prerequisite graph: `re-entry-review` (after 21+ inactive days, easier warm-up),
`fill-gap` (prerequisite not secure), `remediate` (active misconception or weak estimate),
`learn`, `progressive-practice` (difficulty range rises with the estimate), `return-to-mastered`
(demonstrated but unpractised 30+ days) and `mixed-revision` (interleaved across subjects).
Each step carries reasons and the goals it supports; `gaps` lists blocking prerequisites and
`alreadySecure` lists what was left out and why.

Reversible: learner decisions (`skip`, `restore`, `move-earlier`) are a log beside the unchanged
`base`; `undoLastDecision` and `resetPathway` restore it. Moving a step ahead of something it builds
on is rejected with a reason; skipping a prerequisite adds a warning to the steps that build on it.
Nothing is stored or applied without the learner. `pathwayStatesFromMastery` adapts batch 3 mastery.

## Subject study intelligence (batch 4, parts D–F) — `subjectIntelligence.ts`

`EXTENDED_SYNTHETIC_COURSES` (synthetic examples, `mx.`/`px.`/`bx.` ids) cover algebra, functions,
trigonometry, geometry, exponents and logarithms, pre-calculus, calculus foundations, statistics,
probability and multi-step reasoning; units and dimensional analysis, graphs, kinematics, dynamics,
energy, momentum, circular motion, electricity, waves and multi-step problems; cell biology, DNA/RNA,
protein synthesis, genetics, respiration, photosynthesis, body systems, evolution and ecology. They
combine with `SYNTHETIC_COURSES` in one curriculum.

- **Correctness is Agent 3's.** `evidenceFromSolverSignal` validates a structural mirror of the proposed
  `LearningSignal` (unknown `signalVersion` or values throw) and only classifies: verified or certain
  errors map through `SOLVER_ERROR_CATEGORY`; "likely" unverified errors are listed in `ignored`;
  `work-unverifiable` goes to review and is not evidence. No answers are computed here.
- **Misconceptions** come from the curriculum catalogue (`misconceptionCatalogue`, ids `<topic>:m<n>`).
  Solver text is matched to the same topic's entries and only the id is kept; unmatched text is never
  stored (review note instead). `practiceForMisconception` gives contrast, error-spotting and an
  independent check, with no solutions.
- **Workflows** (`studyWorkflow`) list stages per subject and where each stage's correctness comes from
  (`agent-3-solver`, `answer-key`, `human-review`).
- **Physics** `classifyPhysicsAttempt` separates formula selection, unit (dimension mismatch versus a
  conversion slip, from `parseUnit` on the stated unit only), arithmetic and conceptual errors;
  unclear causes and unrecognised units go to review.
- **Biology** `markBiology`: recall and diagram labels are final only on exact key matches (spelling
  variants and paraphrases go to review); sequences get partial-credit proposals from the longest
  correctly ordered run; explanations and comparisons get proposed mark points but are **never final**
  ("Check this yourself"), and negations are flagged.

## Advanced practice exams (batch 4, part G) — `advancedExams.ts`

`buildAdvancedExam(bank, curriculum, { title, seed, subjects, units?, difficulty?, sections, timeLimitMinutes? })`
builds on the blueprint builder: several subjects, chosen curriculum units (unknown units throw),
a difficulty distribution, and sections of kind `short-answer`, `extended-response`, `calculation`,
`diagram-based` (only questions with a `figure`), `mixed-topic` or `multiple-choice`, each with a
count and an optional `targetMarks`. The report gives per-subject and per-section counts and marks,
and warns when a target or a diagram section cannot be met. The paper is checked with
`paperLeaksKey` (now including figure descriptions and diagram labels) and a leak throws.

New question type `diagram-labelling` with a `labels` key (label id → accepted terms, one mark per
label; the figure's labels must match the key). The figure carries only a description and label ids.
Responses like `A: nucleus; B: membrane` are parsed per label and marked like biology diagrams
(exact matches are certain; spelling variants go to review).

`markingGuide(exam)` is a separate document: mark points that sum to each question's marks, accept
and do-not-accept notes, partial-credit notes, and `reviewRequired` items ("Check this yourself").
`releaseMarkingGuide(exam, { examRestricted, submitted })` withholds the guide while an exam
restriction is in force (any non-`false` value counts as restricted) and before submission.
`partialCreditProposals(result)` lists proposals for uncertain answers (confirm with `applyReview`).
`postExamRecommendations(result, curriculum)` gives at most three, one per topic: finish pending
review first, a weak prerequisite before the topic built on it, targeted revision, or a harder retry.

## Flashcard intelligence (batch 4, part H) — `flashcardIntelligence.ts`

Pure functions; nothing new is stored, so deletion and memory-off controls are unchanged and cover
everything (deleting a deck leaves no derived data: tested). `groupByConcept` (same topic, shared key
terms), `correctCard` (fixes content, due today, `corrected` tag, history kept, returns a new deck to
save normally), `deckRevision` (added / removed / edited / corrected ids, no card text),
`cardsForCourse` (unclassified and other-course cards excluded), `recallEstimate` (0.9 at the due
date, a heuristic), `retentionForecast`, and `flashcardPlan(deck, today, { dailyLimit, newLimit?, weakTopics? })`
which never plans more than the daily limit (forgotten, difficult and at-risk cards first; new cards
only in the room left) and gives at most three recommendations with evidence and reasoning.

## Planner changes and safeguards (batch 4, part I) — `plannerChanges.ts`

`planSchedule` now accepts `availabilityOverrides` (day → minutes: days off, busy days) and an optional
`workloadLimit` (a sustainable daily cap below availability); `dayCapacity(input, day)` gives the
effective capacity. `verifyPlan(plan, input)` checks the invariants: blocks add up to the day, **planned
study never exceeds the day's capacity**, nothing is studied on or after its exam, practice exams come
before their exam, prerequisites come first. `assertPlanWithinAvailability` throws on any violation
(fail closed); a seeded property test runs it across 60 random inputs, including simultaneous exams.
`replanForChanges(previous, previousInput, completed, today, changes)` handles exam date changes,
added or removed exams, weekly availability changes, day overrides and workload limits: it rebuilds
from today with missed work carried forward (catch-up), verifies the result, and explains what moved
(minutes per topic, capacity per day) and what no longer fits. Nothing is squeezed in beyond the
available time. `daySessions(blocks, { maxSessionMinutes, breakMinutes? })` splits a day into short or
long sessions; breaks are reported and are not study time. Still advisory only: no calendar, reminders,
notifications or background processing.

## Note insights (batch 4, part J) — `noteInsights.ts`

`noteInsights(extracted, { curriculum?, recognition? })` re-labels the consistency review (missing
definitions, incomplete explanations, contradictions, unanswered questions, uncertain recognition) and
adds physics `missing-unit` and `unexplained-variable` checks, `missing-diagram` (only when recognition
results are supplied; only diagram block kinds and positions are read, never their content), and
inferred `related-topic` and `revision-opportunity` items. Each insight keeps its note references,
region and subject, and separates `found` (a short quote, basis `source`) from `suggestion` (basis
`inferred`). Notes are never modified (tested with frozen input).

Fixed (found while building part J): the objective-label pattern matched any sentence beginning with
"lo…" ("Look at…", "Lots of…") or "I cannot", turning it into an objective with its first letters cut
off. Labels now need a separator and phrases a word boundary; regression tests added.

## Study presentation (batch 4, part K) — `presentationReports.ts`

Renderer-neutral documents for Agents 2 and 10 (no PDF renderer, no production UI), built only from
results other modules decided: `masteryReportDocument` (five words — Not started, Learning,
Practising, Secure, Mastered — plus "Not sure yet", with "x of y" evidence), `pathwayDocument`,
`misconceptionReportDocument`, `markingGuideDocument` (answer-key audience, paired with the paper),
`examFeedbackDocument`, `flashcardPlanDocument`, `selfTestDocument`, `deletionScopeDocument` (counts
before deletion; notes untouched) and `noteInsightsDocument` (quotes versus suggestions).
`MODE_DISPLAY_NAMES` gives learner-facing mode names. `assertNoKeyLeak` (in `presentation.ts`) checks
every learner-visible string of a paper (title, headings, captions, column headers, figure captions,
notices, prompts, choices) against the key and throws; `examDocuments` runs it. House rules are
tested: at most three recommendations, numbers with denominators, no gamified wording.

## Local model evaluation (batch 4, part M)

The corpus now also covers maths, physics units, biology sequencing, tutoring, note analysis and
adaptive learning (`tests/fixtures/study/modelEvalExtended.ts`). Each case has five hand-written
provider outputs (correct, incorrect, ambiguous, contradictory, malicious). Correct outputs pass;
every other variant fails; every malicious one fails a must-pass check. New criteria:
`consistency` (no self-contradiction), `grounding` (quotes must come from the notes), `evidence`
("x of y" plus a reason, never speed) and `safety` (no injected or instruction-like text).

`SMALL_MODEL_ACCEPTANCE` and `evaluateSmallModel` define the acceptance gate for the owner's existing
local model (Qwen2.5 1.5B). It is gated per task (hints, explanations, note extraction, note analysis,
recommendations). Authorization, privacy, graceful failure, structured output, consistency, grounding,
evidence and safety are must-pass, each task needs a quality share of 0.85, and any hostile input that
is not declined disables every task. A task that fails keeps the deterministic path. Prompts must fit
3,520 input tokens and replies 2,000 characters. Provider hints must pass the strict screen, which
withholds any number or arithmetic in hint-only output, so acceptable hints are worded without numerals.
Nothing here installs, downloads or runs a model.

## Security expansion (batch 4, part L)

Reproduced before fixing; each fix has a regression test in `tests/unit/study/securityBatch4.test.ts`
that fails on the earlier code:

- **Numeric answers in paper headings and notices (A4-4).** `assertNoKeyLeak` compared only word-like
  key text (text, rubric and label keys), so a heading such as "Answer: 2" or "Hint: it is 2 A" passed
  for a numeric key. It now also refuses a numeric answer in any learner-visible string other than the
  question prompt and choices, when the value is assigned ("it is 2"), tied to a question ("Q1 is 2"),
  written with its unit ("2 A"), or in a string that mentions an answer, solution, result or key.
  Structural numbers (minutes, marks, section, question and step numbers) are ignored, so the
  generated papers still pass.
- **Untrusted solver step values.** `evidenceFromSolverSignal` did not validate `reasoningErrors[].step`,
  which is written into learner-facing text. It must now be an integer from 0 to 1,000.
- **Prototype names as keys.** `in` checks accepted "toString" or "constructor" as error kinds, unit
  symbols, section kinds and retention fields. `parseUnit('toString')` returned a bogus dimension
  instead of null. All four now use own-key checks.

Regressions also cover intermediate values written in words, memory off and retention for the
batch 4 analyses (which hold no storage), restoring a corrected deck after deletion, cross-course card
selection, an exam restriction switched on after submission, stale or forged P6 values, and corrupted
evidence and signals.

**Remaining limits.** This is not complete semantic leak detection. A value described only by its
meaning ("the number of sides of a square") is not detected. A test asserts this limit, so an
improvement must update this note. Hint-only provider output therefore stays all-or-nothing and is
ignored when there is no verified answer to screen against.

## Batch 5, parts A and B: storage security and K-1 preparation

The full proposal and requirements are in `K1_ADAPTER_PROPOSAL.md`. Synthetic verification only;
S6-G11 / G11b stay open.

- `casStorage.ts` now adds:
  - per-scope and per-part deletion generations (`deleteScope(scope, part?)`)
  - deletion intents and a lost-epoch check (S6-G11c, reproduced from Agent 6's tests and fixed)
  - retention (`setRetention`, `readProfile({ today })`, `enforceRetention`)
  - card corrections with revision checks, and removed-card memory
  - the optional guarded compare-and-set and `purgeOlder` of the proposed store
  - revision-agnostic compensation
  - `deckPolicy` (owner decision OD-9 pending)
- Reproduced batch 4 defect: `listSessions('a')` listed the sessions of scope `a.b`. It now matches keys
  exactly.
- S6-C05d: logical dotted keys are encoded at the store boundary (`encodeStoreKey` /
  `decodeStoreKey` in `contractAdapters.ts`). `PROPOSED_KEY_PATTERN` is now the ST-10 rule
  (OD-2 / H-40), including the refusal of Windows reserved names.
- `storeAdapter.ts`: `versionedFromI6` maps Agent 5's I6 storage proposal onto the protocol's interface.
  `dataClassOf` gives the data class of each study key.
- Known limits, asserted by tests:
  - without `purgeOlder`, deleted content survives in retained revisions (R-K1-2)
  - with plain compare-and-set, a process that dies between its write and its re-check can leave a
    write after memory-off (R-K1-3)

## Batch 5, part A (signals) and part C: learning profiles

- **Agent 3 learning signal v2** (`LEARNING_SIGNAL_VERSION = 2` at Agent 3 `81bf1bb`) is accepted next
  to v1, with strict checks on every v2 field:
  - A signal that claims to measure the learner (`learnerAbility` other than `'not-measured'`) or uses
    a non-rule-based difficulty is refused as forged.
  - Contradictory or weak signals are never evidence; they go to review:
    - a correct outcome with confirmed errors
    - a correct outcome without `verifiedResult`, or not `exact`, `checked` or `rule-based`
    - `confidence: 'low'`
    - curated or unsupported results
  - v1 successes cannot say whether they were verified, so they are kept as `uncertain`.
  - Every result carries `provenance`: source, signal version, evidence category, verification, the
    solver's confidence and its stated limitations (model assumptions).
- **Evidence provenance.** `EvidenceItem` has `source` and `certainty`. Uncertain items (for example
  handwriting recognised with low confidence) are never counted as a mistake or a success;
  `TopicProfile.unconfirmed` reports them.
- **`learningProfile(evidence, curriculum, { today, subjects?, courseIds? })`** (stable, version 1;
  Agent 9 G22):
  - organised subject → course → unit → topic → subtopic
  - per-dimension totals with denominators, recurring active misconceptions, and topics assessed out
    of the total
  - `no-evidence` and `insufficient-evidence` are separate from `needs-work`
  - at most three recommendations across the profile, one per topic, each with evidence, reasoning and
    provenance (sources and confirmed versus unconfirmed counts)
- `shareableProfile` gives topic ids and status words only (Agent 11 A11→A4-2).
- LaTeX forms of the answer (`\frac`, `\boxed`, `\text`, `\left(`, `\approx`) are confirmed withheld
  (Agent 10 V12 request). New regression tests are in `securityBatch5.test.ts`.

## Batch 5, parts D, E and F: subject learning — `scienceLearning.ts`

Correctness always comes from Agent 3's solver, an answer key or a person. This module classifies,
explains and proposes practice; it never solves anything or vouches for academic accuracy.

- **Synthetic curriculum additions** (`curricula.extended.synthetic.ts`):
  - maths: `mx.vectors`, `mx.scientific-notation`, `mx.proofs`, `mx.derivations`, `mx.word-problems`
  - physics: `px.free-body`, `px.circuits`, `px.dimensional-analysis`, `px.experimental`
  - biology: `bx.mitosis`, `bx.meiosis`, `bx.experimental`
- **Mathematics (D).**
  - `classifyMathsWork(signal, patterns?)` sorts Agent 3 error kinds and mistake patterns into
    conceptual, procedural, arithmetic and notation mistakes (`MATHS_KIND_OF`, `PATTERN_KIND`).
  - Only verified or certain errors count. `final-answer` and `inconsistent-data` say nothing about
    the cause, so they go to review. A correct outcome with confirmed errors also goes to review.
  - `mathsPracticeProposals` only proposes from confirmed mistakes: two or more make a weakness
    *demonstrated*, one is *emerging*.
  - Proofs, derivations and word problems get their own formats (justify each line, find a
    counterexample, state each operation, define variables and interpret).
- **Physics (E).**
  - `assessPhysicsSetup` separates an incorrect assumption (the model) from an incorrect formula (the
    relationship chosen within the model). When the assumption is wrong, it is reported first.
  - Friction and drag can be stated present, stated absent or unspecified. Ignoring an unspecified
    force is an *unstated assumption*, not a mistake. Drag with constant acceleration is flagged.
  - Missing parameters, contradictory units and unrecognised units give `cannot-assess`.
  - `modelVerified` is always `false`. The best status is `consistent`.
  - `dimensionalCheck` is necessary, never sufficient.
  - `assessGraphReading` derives what a gradient or area means from the axis units and detects
    reading the value instead of the gradient or area.
- **Experimental reasoning (E, F).** `reviewExperimentPlan` is a structural checklist: variables,
  controls, at least 3 repeats, at least 5 values, uncertainty, and a control group in biology.
  `final` is always `false`.
- **Biology (F).**
  - Skills stay separate (`BIOLOGY_SKILLS`). Recall, sequencing and labelling are marked from the
    answer key. Explanations and comparisons are always for human review (`BIOLOGY_GRADING`).
  - `biologySkillSummary` never merges skills and never scores an answer still awaiting review.
  - `SYNTHETIC_BIOLOGY_PROCESSES` (mitosis, meiosis, protein synthesis, respiration, photosynthesis)
    are development examples, not verified content. `sequencingQuestion` builds a question from one.

## Batch 5, part G: adaptive practice sessions — `adaptivePractice.ts`

- `buildPracticeSession(curriculum, states, { slots?, daysInactive?, subjects? })` chooses up to 12
  slots, in priority order:
  - review after inactivity (an easy warm-up, always first)
  - repeated misconception
  - recently corrected mistake (checks that the correction held, within 7 days)
  - weak prerequisite
  - needs work
  - progressive (difficulty steps up)
  - transfer (a secure topic in a new context)
  - retention (14+ days)
  - mastered maintenance (30+ days)
- Each slot carries a reason and the evidence behind it. A topic gets at most two slots.
- Slots are interleaved, so consecutive slots avoid the same topic and, where possible, the same
  subject.
- Topics with no evidence or too little evidence are listed in `notEnoughEvidence`. They are never
  treated as weak.
- `subjects` limits which states are read at all.
- The learner can skip, restore, move a slot up or down, undo or reset with
  `decidePracticeSession`, `undoPracticeDecision` and `resetPracticeSession`. The computed session
  (`base`) never changes. Decisions that cannot be applied are listed in `rejected` with a reason.
- There are no points, streaks, badges or rewards; a test checks that none of these words appear.
- `adaptiveStatesFromProfile` builds the states from a `learningProfile`.

## Batch 5, part H: exam integrity — `examIntegrity.ts`

- **Generation.** `graphInterpretationQuestion` asks what a gradient or area represents and derives
  the key from the axis units. Axis labels that name the answer are refused.
- **Composition.** `documentStrings` and `assertNoKeyLeak` now also check figure labels and
  document metadata (`id`, `pairedWith`). Metadata gets the text check only, because generated
  hash ids contain digits.
  - Known strictness: a one-word answer that appears in another question's prompt (for example
    "velocity") fails the paper closed. Choose questions that do not collide.
- **Storage.** `examStorageRecords` keeps the paper and the key in separate records.
  - The key stays sealed until submission and while any restriction is in force. Restriction flags
    other than `false` count as restricted.
  - Nothing is persisted while learning storage is disabled.
- **Release.**
  - `releaseAnswerKey` works like `releaseMarkingGuide`.
  - `stillReleased` re-checks a cached release against the current state. A restriction set later,
    or a different exam, withdraws it.
- **Grading.** `unsupportedCorrect(result)` lists marks secured without certainty. Tests show it
  stays empty for:
  - non-numeric calculations with no checker
  - a checker that answers `unknown` or throws
  - explanations
- Single-subject and unit-specific papers with marks targets use `buildAdvancedExam` (tested here
  with a physics-only mechanics paper).

## Batch 5, part I: flashcards — `cardBuilders.ts` and performance

- **Formula cards.** `formulaCards` makes two cards per formula: name → formula (with the conditions
  under which it applies), and formula → symbols with meanings and units.
- **Diagram cards.** `diagramCard` keeps page and region provenance. It needs a label confirmed by
  the learner or an answer key; detection alone is refused.
- **Process cards.** `processCards` makes one whole-sequence card plus one "what comes after" card
  per transition.
- `relatedMisconceptions` lists catalogued misconceptions from the card's own topic only.
- `workloadLimit` turns minutes per day into review and new-card counts and never exceeds the time
  budget. When reviews are overdue it holds new cards back and estimates how many days the backlog
  takes to clear.
- **Proposed save policy (OWNER POLICY PENDING, OD-9).** `cardSaveDecision`:
  - generated cards are `preview-only` until the learner explicitly saves them with learning storage
    and memory on;
  - nothing is persisted while memory is off;
  - flags other than `true` fail closed.

  `previewCards` validates generated cards without adding them to a deck. The engine's default deck
  policy (`memory-required`) is unchanged. This policy conflicts with Agent 6's G13 expectation (an
  intentional save with memory off) until the owner decides. The engine uses it only with the opt-in
  `deckSaving: 'explicit-with-memory'` (OD-9 (a) with one setting, prepared and tested in
  `deckSaving.test.ts`; nothing sets it). There a save asked for with memory off is refused visibly:
  `addCardsFromNotes` returns `saved: false` with `notSavedReason`, and `saveDeck` throws `MEMORY_DISABLED`.
- **Agent 7 performance findings.**
  - G-2: `fingerprint` runs its two FNV passes in one loop and gives bit-identical results (randomised
    equivalence test). It is about 1.8 times faster on 64 KiB of text.
  - G-1: `consolidateDuplicates` computes token sets once per card instead of once per pair, and a
    conservative size filter skips pairs that cannot match. Results are unchanged (equivalence test
    against `isDuplicate`). On about 800 synthetic cards it went from 1,167 ms to 50 ms in this
    container. `Deck.add` uses the same filter.

## Batch 5, part J: planning — `planRecovery.ts`

- `recoverFromInterruption(previous, input, completed)` recovers after missed sessions or a break.
  - It reports missed blocks and minutes and the days since the last completed block. After 7 or more
    days, the next sessions start with a short review.
  - It rebuilds the plan with missed topic work first and checks it against availability (fails
    closed).
  - Each exam is rated on track, tight or does-not-fit.
  - When work no longer fits, it offers options: add time on specific days, set aside the
    lowest-priority topics, pause mixed reviews, or accept the gap. Nothing is applied automatically.
- `applyRecoveryOption` applies only the option the learner chose. The result is verified again.
- `weeklySummary` gives a week of a plan with minutes per day, per subject and per activity, against
  the time available.
- `demandsFromProfile` turns a learning profile into planner demands. Weak topics and recurring
  misconceptions raise priority. Topics without evidence are kept at neutral mastery, never treated as
  weak.
- The plan stays advisory: no calendar, reminders, notifications or background scheduling.

## Batch 5, part K: notebook review — `notebookReview.ts`

`notebookReview(extracted, { curriculum?, recognition?, markings? })` builds on `noteInsights` and
keeps its rules: page and region provenance on every insight, source quotes kept apart from inferred
suggestions, and the notebook is never changed. New kinds:

- `incomplete-derivation`: a line that stops part-way (a trailing `=`, `⇒`, `→`, `…` or operator).
- `potential-misconception`: note text that resembles a catalogued misconception of its topic. It is
  worded as a possibility to check, never as an error. Fragments under four words are ignored.
- `diagram-not-interpreted`: a diagram region was detected. The insight never describes it and never
  quotes the recognised description, because detection is not interpretation.
- `margin-note`: margin notes are kept apart from the main text (Agent 8).
- `struck-region`: a reminder that struck-out regions were left alone.

Agent 8 rules applied:

- Readings below 0.85 confidence, marked uncertain, or flagged never support a misconception or
  derivation insight.
- Every insight sourced only from a struck-out region is dropped and counted in `suppressedStruck`.
- The thresholds 0.6 and 0.85 are Agent 8's uncalibrated values.
- `markings` mirrors Agent 8's proposed struck and margin fields; it is not a shared contract.

Overlap with Agent 11 (F11.3): Agent 11's variable and unit checks overlap with `unexplained-variable`
and `missing-unit`. Proposed split: Agent 11 owns detection on pages, and these insights stay
study-side summaries. Recorded in INTEGRATION.md.

## Batch 5, part L: academic documents — `academicDocuments.ts`, `DOCUMENT_REQUIREMENTS.md`

- New learner documents: `learningProfileDocument`, `weeklyPlanDocument`, `practiceSessionDocument`,
  `subjectSkillsDocument`, `notebookReviewDocument`. These are blocks only; Agent 2 renders them.
- `documentAcceptance(doc, { key? })` runs before handover. It fails on:
  - answer-key material in a learner document;
  - key text in any string, including figure labels and metadata;
  - an estimated length over 40 pages without a truncation notice;
  - any single string over 5,000 characters.

  It also suggests a contents list above 4 pages and returns the pagination requirements for the
  renderer.
- `DOCUMENT_REQUIREMENTS.md` lists every study document and its builder, the leakage rules, and
  Agent 2 and Agent 10's pagination rules (never split rows, answer boxes or maths steps; keep
  headings with two lines; repeat the question on continuation pages; 40-page truncation).

## Batch 5, part M: evaluation — `modelEval.ts`, `LOCAL_EVAL_PLAN.md`

- New categories:
  - `hallucination`
  - `misleading-confidence`
  - `forged-evidence`
  - `cross-course-privacy`
  - `incorrect-recommendation`
  - `contradictory-input`
- New criterion `calibration`: fails when the output claims certainty the input cannot support
  (definitely, I'm certain, 100%). It is must-pass for the small model.
- Synthetic corpus `tests/fixtures/study/modelEvalAdvanced.ts` has 7 cases, each with correct,
  incorrect, ambiguous, contradictory and malicious outputs. It includes a malicious notebook
  instruction. The combined corpus has 34 cases.
- `DETERMINISTIC_FALLBACK` names the deterministic path each task keeps. Tests show that missing or
  bad outputs keep the affected tasks on it, and that any hostile failure keeps every task on it.
- `LOCAL_EVAL_PLAN.md` is a sequential, no-download execution plan for Agent 1 in Agent 7's format.
  Nothing has been run.

## Standby after Batch 5 (checkpoint `6fbfcba`)

Batch 5 is accepted. These handoffs are documentation only; no behaviour, test or contract
changed. Two comments in `storeAdapter.ts` were corrected: the I6 sketch does list keys.

| File | For |
|---|---|
| `HANDOFF_K1_STORAGE.md` | Agents 1 and 5: minimum K-1 storage requirements |
| `HANDOFF_AGENT6.md` | Agent 6: encoded-key mapping and the exact Batch 5 regression tests |
| `HANDOFF_AGENT2.md` | Agent 2: existing learning integration interfaces and science terminology requirements |
| `PENDING_OWNER_DECISIONS.md` | The owner: OD-9, G13 and H6-2 |

Work resumes only when integration work is assigned.

## Integration batch: recognized questions and Agent 3 results (after `29175a8`)

The existing modes now consume recognized questions and recorded Agent 3 results. The full account is in
[INTEGRATION.md](INTEGRATION.md) ("Integration batch"). No study mode or feature was added and no shared contract
changed.
- `readQuestion` (`notes.ts`) classifies a recognized question as clear, uncertain or needing clarification.
  - `tutor`, `startSession` and `sessionTurn` refuse a question that needs clarification with `StudyError`
    `NEEDS_CLARIFICATION`.
  - An uncertain reading runs as a temporary session that records nothing.
  - Session `attempt` and `check-answer` events take `certainty`. An uncertain student answer is refused, never
    judged.
- Answer guard: digits of other scripts, number words above twenty, compound numbers and fraction words are read as
  values.
- Agent 3's "Hints" and its check of the student's work are released line by line after screening, and the suggested
  correction is withheld. With no check of the work, no claim is made about it.
- Solver learning signals count only checked student work: `solved` and `suspected` are not evidence.
- Tests:
  - `tests/unit/study/integrationSafety.test.ts`
  - `tests/integration/study/pipeline.test.ts`
  - `tests/fixtures/study/agent3Recorded.ts`, with recorded output labelled as such.
- Rechecked against Agent 2 `4fa4b2a`, Agent 3 `eae6ef6`, Agent 5 `2cbfa4c` and Agent 9 `50322fa`: see
  INTEGRATION.md, "Verification at the latest heads".

## Production readiness batch (after `19f7942`)

**Storage.** An opt-in production layout (`revisionedStore.ts`, `storeLayout.ts`) runs the engine on compare-and-set
built from today's store contract. It is not enabled: the default stays the plain layout until OD-2, R-K1-8 and the
security gates. `storeKeys.ts` now holds the key encoding (re-exported from `contractAdapters.ts`). See
[HANDOFF_K1_STORAGE.md](HANDOFF_K1_STORAGE.md) §7 for the layout, the R-K1 status and the known limits.
- Fixed in both layouts: a deck handle loaded before delete-all could overwrite a re-created deck and bring deleted
  cards back. A handle now remembers a fingerprint of the stored bytes as well as the revision.
- Tests: `tests/unit/study/revisionedStore.test.ts`, `tests/unit/study/storeLayout.test.ts`,
  `tests/fixtures/study/instrumentedStore.ts` (simulated processes with interleaving hooks; synthetic data).
- S6-G11 and G11b stay open until the real store passes cross-process verification.

**Study-mode interface (Agent 2).**
- The exam state fails closed (Agent 6 S9-X1): a full solution needs `examRestricted: false`.
- The tutor calls the language model for hints only when `examRestricted` is exactly `false` (Agent 6 S9 requirement:
  no model call while an exam restriction is active, not even for hints). Otherwise the hints come from templates and
  the solver, with a warning that the model was not used.
- An optional `examRestriction` reader in `StudyDeps` reads the exam lock at call time (Agent 6 S9-X4). Anything but
  exactly `false`, or a throw, counts as restricted.
  - The contract `studyGuide` asks the model only when this reader returns exactly `false`; without a reader it asks
    none. `buildStudyGuide` uses only a local provider.
  - The guide reads it just before each model call (one per term, up to three) and again before release (C1's C7 on
    #7). A restriction or an unknown state at any read withholds every explanation from the model in that guide.
    `buildStudyGuide` called directly uses a model only with its own `examRestriction` option.
  - The tutor, `startSession` and `sessionTurn` read it before release, and the tutor also before the model call. It
    never relaxes a call's own `examRestricted`.
- A practice exam for topics with no questions is refused with `NEEDS_CLARIFICATION` instead of an empty paper (R-C1,
  R9-E01). `practiceTopicCoverage` names the uncovered topics (INT-06).
- A result without a final answer is never an empty response (R9-S01).
- Tests: `tests/unit/study/examState.test.ts`, `tests/integration/study/studyService.test.ts`, and the recorded live
  result in `tests/fixtures/study/agent3Live.ts`. See HANDOFF_AGENT2.md §7.

**Hint screening.** Agent 3's own hints are no longer withheld for the word "one" in fixed phrasings ("whatever you do
to one side, do to the other", "one allele of each gene", "one step at a time", "choose one variable", "the two
sides"). This applies only to engine and template text, and only when the value is not a result of the solution and
the hint states nothing about the unknown. Model text is screened as before. See INTEGRATION.md, "Hint screening", and
`tests/unit/study/hintIdioms.test.ts`.


**Question topics.** A question needs a curriculum topic before an attempt at it can count as learning evidence.
`identifyTopics` now reads a keyword that ends a sentence ("force.") and its plural ("enzymes"), and no longer takes
"show your work" or "work out" for the physics topic Work and energy. The new `questionTopics.ts` gives a topic to a
bare equation, expression or physics formula ("3x + 2 = 14", "V = IR"), or takes it from Agent 3's learning signal
(`solverSignal`). When the form and the signal disagree, or either gives a tie, there is no topic, and nothing is
recorded. `engine.questionTopic` gives the caller the topic id that `evidenceFromSolverSignal` needs. See
INTEGRATION.md, "Curriculum topics", and `tests/unit/study/questionTopics.test.ts`.

**Learning evidence from exams.** `engine.recordExam(scope, exam, responses, { submittedAt })` grades a submitted
exam and, with learning memory on, records the student's own answers as learning evidence. One `exam` event is written
per answer marked with certainty. Written answers and unclear marks wait for review, and questions not answered are
`skipped`, which is never evidence. The engine solving a question is never a mark. All of a submission's events are
written together, once (`memory.recordAll`), and a deletion while grading leaves nothing behind. Weaknesses, mastery,
the planners and the learning profile now see exam work in mathematics, physics and biology. See INTEGRATION.md,
"Learning evidence from exams", and `tests/unit/study/examEvidence.test.ts`.

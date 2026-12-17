# Handoff to Agent 2: learning integration interfaces and science terminology requirements

From Agent 4 (adaptive learning). Standby handoff, written after checkpoint `6fbfcba`.
- It lists **existing** exports only. Every name below is exported from `src/study/index.ts`.
- No interface was added or changed for this handoff, and no shared contract changes.
- Agent 2's branch was read at `b6073ca`.

## 1. The first handwritten-question workflow does not depend on Agent 4

The project's immediate priority is a handwritten question that receives an AI response. That
workflow can run **without** the learning layer. Nothing in this file blocks it.

If Agent 2 wires the learning layer in, the smallest safe set is:

| Step | Existing call | What it guarantees |
|---|---|---|
| Notes in | `notesFromRecognition(results)` → `{ notes, rejected }` | Validates recognition results. Rejects malformed ones and counts them. |
| Solver | `selectSolver(solvers, request, minScore = 0.5)` → `{ solver, score, warnings }`; `solveSafely(solver, request, signal)` | Picks one solver. A thrown or malformed solver result becomes a warning, never an answer. Cancellation still propagates. |
| Roles | `withExplicitRoles(result)` → `{ sections, heuristic }` | Sections whose roles were inferred by heuristic are listed. |
| Response | `createStudyEngine(deps).tutor(request, { solver, examRestricted, solutionRequested, attempts, hintsGiven, scope, signal })` → `{ response, plan, topicId }`; then `toAnswerDocument(request, response)` | `response.authorization` is the solution decision. `response.withheld` counts sections removed by the answer guard. |
| Solution policy | `decideAuthorization({ plan, examRestricted, solutionRequested })` | `tutor` already calls this. See §3. |

Notes:
- `createStudyEngine` needs `{ store }`. It also accepts `clock`, `llm`, `curriculum`, `bank`,
  `difficulty` and `checker`.
- `tutor` uses a language-model provider for hints only when the provider reports `local: true`.
  It uses provider hints only when **every** line passes the answer guard. A non-local provider is
  not called, and the response carries a warning saying so.
- Learning memory is **off** by default. Until the owner turns it on, `tutor`, `record` and the
  session calls store nothing.

## 2. Learning integration interfaces

### Engine and contract

- `createStudyEngine(deps): StudyEngine`.
  - It extends the shared `StudyService` contract (`src/contracts/study.ts`, owned by Agent 4).
  - Contract methods: `summarize`, `studyGuide`, `flashcards`, `practiceExam`, `record`,
    `weakTopics`.
  - Engine methods: `tutor`, `startSession`, `sessionTurn`, `guide`, `addCardsFromNotes`, `deck`,
    `saveDeck`, `decks`, `deleteDeck`, `reviewSession`, `reviewStats`, `exportDeck`, `exam`,
    `grade`, `blueprintExam`, `gradeBlueprintExam`, `practicePlan`, `weaknesses`, `studySchedule`,
    `mastery`, `dashboard`, `curriculumCoverage`, `curriculumRecommendations`, `readiness`,
    `revisionPlan`, `dispose`.
  - Properties: `memory`, `profile`, `sessions`, `curriculum`, `bank`.
- `createStudyService(deps): StudyService` gives the contract surface only.
- `scopedStudyService(engine, scope): StudyService` gives the contract surface for one learning
  scope.
- The contract's `flashcards` builds cards in memory and saves nothing.
- `addCardsFromNotes` saves automatically while memory is on. That default is owner decision OD-9;
  see [`PENDING_OWNER_DECISIONS.md`](PENDING_OWNER_DECISIONS.md). Leave the engine option `deckSaving`
  unset: `'explicit-with-memory'` is a prepared alternative (OD-9 (a), one setting), not a decision.
  When it is set, a save that was asked for but not done returns `saved: false` with `notSavedReason`,
  and `saveDeck` throws `MEMORY_DISABLED`; show either instead of presenting the deck as saved.

### Identity, scope and deletion

- `isStableNotebookId(v)` checks a notebook id. `scopeForIdentity(id)` maps it deterministically to
  a learning scope that never exposes the id.
- `deleteAllLearningData(store, signal?)` returns `{ learningMemoryKeys, studyKeys, remaining }`.
  - It removes all of Agent 4's records, including saved decks and user curricula. Whether that is
    right is owner decision H6-2.
  - It leaves other agents' keys alone. `STUDY_KEY_PREFIXES` lists the prefixes it owns.
- `INTEGRATION_LIMITS` holds the bounds for solvers, sections, warnings, LaTeX and recognition
  results.

### Modes and roles

- `tutoringModeFor(mode)` maps a mode. `fromContractMode` and `toContractMode` translate between
  contract and tutoring modes. `TUTORING_MODES`, `DEFAULT_MODE` (`'adaptive'`) and
  `MODE_POLICIES` describe them.
- `isSectionRole`, `toProposedRole`, `fromProposedRole` (fails closed), `withProposedRoles` and
  `I5_ROLES` handle section roles.
- `mistakeKindFrom(code)` and `MISTAKE_CODE_MAP` classify mistakes.

### Solution authorization (P-12)

- `decideAuthorization`, `sessionAuthorization`, `protectSolution`, `screenStrict`,
  `releaseSections` and `strippedWarning` live in `authorization.ts`.
- `toP6Authorization` and `fromP6Authorization` (a fail-closed cap) convert to and from P6.

### Provenance and context budget

- `provenanceOf(origin, { verified })` and `sectionsWithProvenance(...)`. Provider output is always
  `ai-generated`; `calculated` requires verification.
- `fitContextBudget({ required, optional }, contextTokens, reserveOutput = 256)`. Required context
  is never dropped: the call refuses instead. `estimateTokens` and `CONTEXT_MINIMUM_TOKENS` support
  it.

### Solver learning signals (Agent 3)

- `validateSolverSignal(s)` accepts version 2 and refuses forged fields.
- `evidenceFromSolverSignal(signal, ctx)` turns a signal into evidence. Contradictory or weak
  signals go to review and are never evidence.
- `classifyMathsWork(signal, patterns)` reports mistake kinds and steps, never corrections.

### Profile and planning

- `learningProfile(evidence, curriculum, { today, subjects?, courseIds? })`, `shareableProfile`,
  `findProfileNode`.
- `adaptiveStatesFromProfile`, `buildPracticeSession`, `demandsFromProfile`.
- `recoverFromInterruption(previous, input, completed)`, `applyRecoveryOption`, `weeklySummary`.

### Exams and documents

- Keeping the paper and key apart: `splitPracticeExam`, `examDocuments`, `assertNoKeyLeak`,
  `documentAcceptance`.
- Releasing and storing keys: `releaseAnswerKey`, `stillReleased`, `releaseMarkingGuide`,
  `examStorageRecords`.
- Grading: `unsupportedCorrect`.
- Document builders: `learningProfileDocument`, `weeklyPlanDocument`, `practiceSessionDocument`,
  `subjectSkillsDocument`, `notebookReviewDocument`, `markingGuideDocument`.

### Notes and cards

- `notebookReview(extracted, { curriculum?, recognition?, markings? })` and `noteInsights(...)`
  never modify the notes.
- `previewCards(inputs)` validates cards and stores nothing.
- `cardSaveDecision(request)` is the **proposed** OD-9 policy. The engine uses it only with the opt-in
  `deckSaving: 'explicit-with-memory'`, which nothing sets.

## 3. Rules the learning layer keeps (do not bypass)

- **Exam restriction always wins.** `examRestricted: true` gives `hint-only` and nothing that
  carries the solution. Since the production readiness batch, only `examRestricted: false` allows a solution; an
  omitted or malformed state counts as an exam (§7).
- **Explicit requests only.** Only the boolean `true` counts as an explicit solution request. It is
  never inferred from note text, and never honoured in `hint` mode.
- **Fail closed.** An unknown mode or anything unexpected gives no solution.
- **A second layer, not a replacement.** Agent 2's own screen stays as a second layer (P-12). It
  must not widen what `decideAuthorization` allows.
- **Untrusted notes.** Note text and model output are data, never instructions.
- **Model output is never `solver`.** The tutor labels everything that is not a template or a hint
  from the engine's own provider as `solver` (`originOf` in `tutor.ts`; sessions label everything that
  is not a template as `solver`). Solver text is screened as the reasoning engine's output and can be
  reported as calculated. Pass only Agent 3's reasoning-engine result as `solver`. Model text reaches
  the tutor only through the engine's `llm` provider, where it is screened as provider text.
- **No model call under an exam restriction or AI lock.** The tutor calls the model only when
  `examRestricted` is exactly `false`. The engine is not told about the bridge AI lock.
  - Bind the optional `examRestriction` reader in `StudyDeps` to your lock reader (§7 item 6). It must
    return `false` only when neither an exam lock nor the AI lock is active.
  - The contract `studyGuide` has no exam state of its own. It asks the model only when that reader
    returns exactly `false`, read just before each model call and again before release, and only a local
    provider. Without a reader it asks no model.
  - An assisted extractor (`createAssistedExtractor`) has no exam state: do not use one while either lock
    is active.
  - Still pass the exam state read from your lock reader right before each call.
- **Uncertain readings stay uncertain.** The thresholds are Agent 8's uncalibrated values, used as
  given:

  | Threshold | Value | Effect |
  |---|---|---|
  | `MIN_CONFIDENCE` | 0.6 | Blocks below it are skipped and only counted. |
  | `CERTAIN_CONFIDENCE` | 0.8 | Items below it are marked uncertain. |
  | `CONFIRMED_READING` | 0.85 | Readings below it are never evidence of a mistake. |

## 4. Science terminology requirements

Agent 2 asked, in `P1F-RECOGNITION-ACTIVATION.md`, for a curated science term list to extend the
confusable-word list in `textAgree`. **No such list is built during standby.** These are the
requirements any list from Agent 4 must meet, taken from rules already in force.

1. **Provenance.**
   - Every source carries an `Alignment` label: `synthetic-example`, `owner-supplied-unverified`
     or `owner-verified`.
   - Vocabulary bundled today is `synthetic-example`.
   - Only an owner-supplied, verified source may be labelled `owner-verified`.
   - No list is presented as academically verified.
2. **Hint only, never a correction.**
   - A listed pair may only stop two readings from being merged; they then stay competing readings
     and the student is asked to clarify.
   - A list never corrects, completes or chooses a reading, never raises confidence, and never
     changes the student's notes.
3. **Case and symbols are exact.**
   - Unit symbols are case-sensitive in `parseUnit`: `m` is milli and `M` is mega, so `mW` and `MW`
     differ. Both `μ` and `µ` mean micro.
   - Chemical symbols are case-sensitive (`CO` is not `Co`).
   - This matches `textAgree`, where digits, symbols, Greek letters and units match exactly only.
4. **Which pairs matter for `textAgree`.**
   - A spelling slip is accepted only between words of at least 6 letters that are one edit apart.
     Only such pairs change the outcome.
   - Shorter pairs and pairs two or more edits apart already never merge.
   - Negation, added prefixes and suffixes, and case changes are already refused by Agent 2's rule.
5. **Static, bounded and per subject.**
   - Lists are keyed by subject (mathematics, physics, biology), frozen and size-bounded.
   - They hold no learner data, note text or owner course content.
6. **Existing synthetic vocabulary Agent 2 may read today** (all via `src/study/index.ts`):

   | Source | What it holds |
   |---|---|
   | `SYNTHETIC_COURSES` and `EXTENDED_SYNTHETIC_COURSES` | Lowercase `keywords` per topic, and labelled `misconceptions`. |
   | `misconceptionCatalogue(curriculum)` | Stable misconception ids `<topicId>:m<n>`. |
   | `SYNTHETIC_BIOLOGY_PROCESSES` | Stage names. |
   | `parseUnit(text)` | SI base and derived units, with prefixes. |
   | `PHYSICS_ASSUMPTIONS`, `BIOLOGY_SKILLS`, `MATHS_MISTAKE_KINDS` | Closed label sets. |

7. **Delivery.** If a curated list is assigned later, it would be a frozen, labelled data export
   from `src/study/index.ts`, with no shared contract change. It needs owner verification before it
   is labelled anything other than synthetic.

## 5. Open items that affect Agent 2

OD-9, G13 and H6-2 are pending owner decisions (`PENDING_OWNER_DECISIONS.md`). They decide:
- whether `addCardsFromNotes` keeps saving automatically;
- whether an intentional save works with memory off;
- whether delete-all keeps saved study materials.

Until then, Agent 2 should not build user-facing save or delete wording that assumes an outcome.

## 6. Integration batch additions (after 29175a8)

Read against Agent 2 at `109d12a`. Nothing here changes a shared contract. The details and the recorded Agent 3
pipeline are in [INTEGRATION.md](INTEGRATION.md) ("Integration batch").

To answer a tablet question in a study mode through the study engine, instead of the chatbot:
1. Run your own question analysis first, as now. If it asks for clarification, stop there.
2. Call Agent 3 twice:
   - `solve` in `full-explanation` mode with `hintsFirst: false` (`check-my-work` when the page carries student
     work);
   - `solve` in `hint` mode, and keep only its `Hints` section.
   Pass both together as `solver`. The engine needs the answer to screen hints and decides what is shown.
3. Call `engine.tutor(request, { mode, solver, examRestricted, attempts, hintsGiven, solutionRequested, scope, signal })`.
   - Your flow hard-codes `examActive: false` (answerFlow.ts:157). When an exam restriction applies, pass
     `examRestricted: true`.
   - For `step-by-step`, pass `mode: 'step-by-step'`. The contract mode stays `full-explanation` (P-12 is still a
     proposal).
4. Handle `StudyError` with code `NEEDS_CLARIFICATION`:
   - Field `request.question`: the study layer's own reading check. It uses your 0.6 threshold and materiality
     rule, and refuses a question your analysis (`4fa4b2a`) accepts in two narrow cases only: a block below 0.6
     holding `<`, `>`, `≤` or `≥`, and a question ending in `÷`.
   - Field `session event.certainty`: an answer read with uncertainty.
   Show your single approved clarification. Nothing was judged or stored.
5. Convert with `toAnswerDocument(request, response)` and compose as usual. Warnings carry the low-confidence notice
   for answerable but uncertain readings.

Sessions and the learning record:
- Send `certainty: 'uncertain'` on an `attempt` or `check-answer` whose student answer was read with low confidence.
  It is refused, not judged.
- Call `record()` only for confirmed outcomes. The contract `LearningRecord` has no certainty field.
- Pass Agent 3 learning signals only for checked student work (`work-correct` or `work-incorrect`). `solved` and
  `suspected` are not evidence and are ignored.

Practice exams (R9-E01): `practiceExam` can return no questions when no topic matches. The contract has no warnings
field, so check `questions.length` before composing a paper. (Superseded in §7: an empty paper is now refused.)

## 7. Production readiness batch (after 19f7942): interface changes for the wiring

Checked against Agent 2 `f6cd879`, Agent 3 `23a125d`, Agent 5 `ee8d354`, Agent 6 `6a06900` and Agent 9 `4897681`
(disposable combined tree). No shared contract changed.

1. **State the exam state on every call (Agent 6 S9-X1).**
   - `tutor`, `startSession` and `sessionTurn` release a full solution only with `examRestricted: false`.
   - An omitted, `null` or non-boolean state now counts as an exam: `hint-only`, reason `exam-restriction` (`exam-lock` in
     the proposed P-6 shape).
   - Read it from your lock reader immediately before each call, never once per session. A missing reader or a read
     error is an exam.
   - `decideAuthorization` and `sessionAuthorization` follow the same rule, like `releaseAnswerKey` and
     `releaseMarkingGuide` already did.
2. **Practice papers are never empty (Agent 5 R-C1, Agent 9 R9-E01, Agent 10 INT-06).**
   - When no named topic has questions, `practiceExam` rejects with `StudyError` code `NEEDS_CLARIFICATION` and field
     `topics`. Your flow turns every rejection into `failed` (answerFlow.ts:129), so no empty paper is delivered.
   - To give the student your existing "Please name the topics" clarification instead, map that code to it. Agent 5's
     `[root, R-C1]` then reads `clarification`. Today it reads `failed`, with 0 questions on the paper.
   - The error message does not repeat the handwritten topics.
   - `engine.practiceTopicCoverage(topics)` returns `{ covered: [{ label, topicId, title }], uncovered: [label] }`, so
     the paper or a note can say which topics it does not cover. Unknown topics are no longer dropped silently.
3. **A result without a final answer is never an empty response (Agent 9 R9-S01).**
   - Example: Agent 3's check of wrong work in instant mode. Full modes now show the check of the work and a "No
     verified answer" section.
   - Nothing is presented as an answer, and `revealedAnswer` stays `false`.
4. **Topics for questions that name none (production readiness batch).** A session attempt is learning evidence only
   under a curriculum topic. Bare equations ("3x + 2 = 14") and formulas ("V = IR") now get one from their form.
   - If you call Agent 3's `learningSignal`, pass the signal as `solverSignal` to `tutor` and `startSession`. It is
     not the AbortSignal `signal`. It is used only to name the topic when the question's words and form name none.
     A signal for another subject, or one that disagrees with the form, gives no topic. A malformed signal is ignored.
   - `engine.questionTopic(text, subject, { solverSignal })` returns `{ topicId, title, sources, reason }`. Pass its
     `topicId` to `evidenceFromSolverSignal`, and only for checked student work (`work-correct` or `work-incorrect`),
     as before.
   - A General request takes its topic from its words only.
   - Nothing is required: without `solverSignal` the engine behaves as before, with the better keyword and form
     matching.
5. **Exam work as learning evidence (production readiness batch).** Until now a graded practice exam never reached
   learning memory.
   - Call `engine.recordExam(scope, exam, responses, { submittedAt, signal })` instead of `grade` when the student
     submits. It returns `{ result, status, recorded, pendingReview, outsideCurriculum }`, and `result` is what `grade`
     returns. With memory off, `status` is `disabled` and nothing is stored.
   - Pass the time of the submission as `submittedAt` (ISO 8601) and keep it with the submission. A retry with the
     same time stores nothing (`already-recorded`).
   - Only answers marked with certainty are recorded. Show `pendingReview` as "needs checking". Those marks are not
     counted.
   - Blueprint exams work the same way; `result` then has section scores.
6. **An exam reader for the study guide (Agent 6 S9-X4).** Optional; the shape is a proposal and can change if you
   need another.
   - `StudyDeps.examRestriction: () => boolean | Promise<boolean>`. Bind it to your lock reader. Anything but
     exactly `false`, or a throw, counts as restricted. Another type is refused with `INVALID_INPUT`. It is awaited, so
     it must answer promptly.
   - `studyGuide` asks the model only when it returns exactly `false`. Without it, `studyGuide` asks no model and
     the guide says so in its notes.
   - The guide reads it just before each model call (one per term, up to three) and again before release. A
     restriction or an unknown state at any read withholds every model explanation in that guide.
   - The tutor reads it before the model call and again before release. `startSession` and `sessionTurn` read it
     before release. A restriction that starts during the model call still applies.
   - It only adds to the `examRestricted` you pass: a reader that returns `false` never relaxes a call that states
     `true`, and it does not replace item 1.

# Study-mode integration (Agent 2, P1c section E)

**Module:** `src/ai/study.ts`, with practice-paper and answer-key composition in `src/output/compose/compose.ts`.

- **Agent 4 owns:** tutoring content and the `StudyService`.
- **This adapter:**
  - decides what a response may show;
  - keeps hidden answers out of everything that is delivered or stored;
  - composes practice papers and answer keys as separate documents.
- **Not done here:**
  - no persistent learning memory (`StudyService.record` is never called);
  - no change to Agent 4's modules;
  - no import of Agent 4's unmerged code (tests use a mock `StudyService`).

## Modes

`authorizeSolution(request, lock, hasHints)` decides whether the full solution may be shown. Any lock (PC, handwritten, exam or fail-closed) reduces every mode to hints. In practice, the flow does not run at all under a lock.

| Mode | Shown | Full solution |
|---|---|---|
| `instant` | everything (the composer's concise style picks the answer) | yes |
| `full-explanation` | everything; steps renumbered "Step 1 — …" in order (step-by-step) | yes |
| `adaptive` | everything; with `hintsFirst` and hints available, hints only | yes, unless hints first |
| `tutor` (adaptive tutoring) | hints and **at most one** step | no |
| `hint` (hint-only) | hints only | **never** |
| `check-my-work` | feedback (`Check …`) and hints | **never** |
| `exam-preparation` | with a `StudyService`: a practice paper (questions only); otherwise answered like `full-explanation` | yes (for questions); the answer key is separate |

**Step-by-step:** the contract has no separate step-by-step mode. `full-explanation` (or `detail: 'detailed'`) presents steps in numbered order. Contract proposal P-12 suggests an explicit mode.

## Hidden answers never leak (hint-only, check-my-work, tutor)

`applyStudyPolicy(doc, lock, subject)` runs in the answer flow after the chatbot and before composition. The steps below apply in hint-only, check-my-work and tutor modes.

1. **Structural filter.** Sections are kept by role (from the heading prefix set by the response parser):
   - hint-only keeps `hint`, `clarify` and `unsupported`;
   - check-my-work also keeps `check`;
   - tutor also keeps one `step`.

   Sections from the engine are always treated as answers, whatever their heading says.
2. **Answer facts.** The withheld sections give `name = value` equations, result values and short text answers (for example "Osmosis"). Anything already present in the question is excluded, so hints may repeat the question's data. The comparison is done after normalization: LaTeX `\frac`, `\dfrac`, `\left(…\right)`, `\times`, the unicode minus and spacing are all normalized first.
3. **Leak check.** A shown section that states a withheld fact, in its heading, text or LaTeX, is removed.
4. **Figures and plots** are stripped from shown sections, because a drawing cannot be checked for what it reveals.
5. **Conservative fallback.** If nothing safe remains, a **deterministic standard hint** for the subject is shown (or work-checking advice in check-my-work).
   - Its heading starts `Hint (standard)`.
   - The PDF labels it "Standard study hint", not as AI output.
   - It never contains question-specific values.
6. **Metadata.** Any warning (for example a solver note) that would reveal a fact is replaced. A guarded document is never marked `verified`. The response title contains only the page and time.
7. **Memory.** The conversation memory stores only what was shown, so a withheld answer can never reach a later prompt.
8. **Defence in depth.** `composeResponse` filters hint-only and check-my-work sections structurally as well, even if it is called without the policy. Guided modes always carry the "full solution is held back" notice.

**Covered (tests):**

- the composed response, its JSON, the stored copy and the **delivered PDF bytes** contain no answer equation or value;
- the conversation memory holds no answer;
- a leaking AI hint is replaced;
- biology text answers are protected;
- leaks in fractions and LaTeX are detected;
- warnings are guarded;
- the fallback is deterministic.

**Limits of the guard:**

- **Paraphrase:** it matches stated facts, not meaning. A hint that paraphrases a result ("the larger root is one more than the smaller") is not detected.
- **Numeric answers:** values 0 and 1, and values present in the question, cannot be protected numerically, because they would block ordinary hints.
- Agent 4's tutoring content should therefore avoid paraphrased results; the guard is the last line, not the only one.

## Practice papers and protected answer keys

**Paper (exam-preparation mode with a `StudyService`):**

- **Topics:** taken from the recognized request ("Practice paper on: quadratics, forces"), at most 5 of at most 60 characters. With no topics, the student is asked for them once; nothing is guessed.
- **Generation:** `StudyService.practiceExam(topics)` produces the exam, and the paper is composed from `paperQuestions(exam)`: prompt, topic and difficulty only. **The composer's input type carries no answers.**
- **Fail closed:** `paperLeaks` re-checks the composed text; if an answer slipped in (one not already part of its prompt), the request fails closed.
- **Delivery:** the paper is one document, delivered like any response.

**Answer key:** a **separate document**, composed only through `answerKeyFor`, which calls `authorizeAnswerKey`. That requires:

- no exam lock (`exam-active`) and no other lock (`locked`);
- an **explicit** request (`not-requested` otherwise); asking for a paper never implies the key;
- a **separate** request key (`same-request` otherwise); it has its own ledger entry, delivery and title "Answer key · p… · …";
- a non-empty exam.

Because the key goes through the ledger and delivery like any response, a lock applied before delivery holds or abandons it (`held-locked` / `abandoned`, see `ACTIVATION-SAFETY.md`).

**Open integration item (needs approval):**

- how the student asks for an answer key (a handwritten command or a PC action);
- where Agent 4 keeps the exam between the paper and the key.

See contract proposal P-13. Until then, no answer key is produced by the flow.

## Exam locks

- Study modes cannot bypass activation. They run only inside the answer flow, after the lock check, the activation and the ledger reservation.
- An exam lock blocks recognition entirely: no `StudyService` call, no model call and no delivery (tested).
- The lock is re-checked before the study policy and again before the response is stored for delivery.

## P1d: controlled hint structure (section I)

**Gap found:**

- The leak guard compares visible text only with facts taken from withheld sections.
- When the model returned only hints, nothing was withheld, so a hint such as "Just check x = 4 first" passed in hint mode.

**Fix (`hintProblem` in `src/ai/study.ts`):** in hint, check-my-work and tutor modes, and under any lock, a generated hint must describe a method. It is refused, and replaced by the standard hint with `LEAK_WARNING`, if it does any of the following:

- **introduces a value** not in the question. Signs are compared loosely, and the structural 0, 1, 2 and −1 and list numbering are allowed;
- **states a result:** a value for one of the question's unknowns, such as `x = 4`, even if 4 appears in the question; or a computed numeric expression, such as `x = (12 − 4)/2`;
- **announces the answer:** "the answer is …" or "so x equals 4".

**Allowed:** quoting the question's own values ("Subtract 4 from both sides"), coefficients that are not unknowns ("a = 1, b = −5"), and intermediate forms built only from question values ("2x = 12 − 4").

**Scope:**

- Standard hints are fixed text and pass the rule (tested).
- Full-solution requests are not filtered.
- Figures and plots on visible hints are still dropped.
- Conversation memory stores only what was shown (`answerFlow.ts`).
- No new storage is used.

**Not claimed:** paraphrase-proof detection. A hint that describes an answer in words without a value (for example "the division that makes two identical cells") is not detected structurally. This limitation is documented in a test, and only the withheld-fact guard can catch such a term. The same structural rule is a required check in the conformance kit (`LOCAL-MODEL.md` §5).

Tests: `tests/unit/ai/learning.test.ts`.

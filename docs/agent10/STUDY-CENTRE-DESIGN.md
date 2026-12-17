# Study Centre experience (UX10.1 · section K)

**Owner:** Agent 10 (presentation and workflow) · **Status:** Proposed. Algorithms, persistence and policy are Agent 4's (`src/study/` on `claude/cool-johnson-gv6yvt` @ `06c240d`) [V]. Prototypes 08, 09, 13.

## 1. Purpose

A single, calm place for everyday schoolwork *and* exam preparation: turning class notes into study material, planning revision, and seeing progress — without becoming a gamified dashboard.

## 2. How study materials are requested [P]

Two entry points, both feasible with the existing ANSWER policy and PC:

| Entry | How | Feasible |
|---|---|---|
| **On paper** | Write a study request as the question above ANSWER: "Make flashcards from pages 2–4", "Study guide for this chapter", "Practice questions on osmosis". Agent 2 routes study intents to Agent 4 | After P1 + P3 integration (handoff A2-6, A4-1) |
| **On the PC** | Study Centre panel: choose notes (by notebook *as listed to the owner on the PC only*) and output type | After Agent 1 export + PC companion |

Generated materials are **saved study materials** (explicit, durable documents) — distinct from learning memory (automatic, optional data; see LEARNING-MEMORY-UX).

## 3. Material types and layouts

| Material | Agent 4 capability [V] | Layout summary | Prototype |
|---|---|---|---|
| Study guide | 5 formats, origin labels | Kicker STUDY CENTRE · STUDY GUIDE; contents; key terms; key ideas; worked example; self-check questions (answers in a separate key); summary. Each section tagged ◇ notes / △ AI addition | 08 |
| Revision plan | daily / weekly / exam plans; advisory | Table Day · Focus · Activity · Time; priority topics with reasons from learning record (only if memory is on); empty tick squares for handwriting; "Advisory plan — no reminders are scheduled" | 09 |
| Flashcards | 7 card kinds, SRS | See FLASHCARD-AND-EXAM-DESIGN | 10 |
| Practice exam | blueprint exams, separate key | See FLASHCARD-AND-EXAM-DESIGN | 11, 12 |
| Weakness identification | evidence, confidence, next activity | "Topics to practise": topic — evidence in words ("2 of 3 osmosis questions had a direction error") — suggested activity | 13 |
| Learning goals | goals in practice planner | One line per goal with target and status word | 13 |
| Progress summary | dashboard data | See §4 | 13 |
| Curriculum review | coverage, readiness | Unit list with status words: Covered / Partly covered / Not yet covered; owner-supplied labels | — |
| Personalized recommendations | recommendations | Max 3, each with reason and paper action | 13 |

## 4. Progress presentation without gamification [P][S]

- Levels as **words first**: Not started · Learning · Practising · Secure · Mastered (mapping from Agent 4's mastery estimate is Agent 4's decision; Agent 10 proposes these five display words, shown in prototype 13).
- A 5-segment bar beside the word reflects the estimate: filled segments black, empty segments outlined. Segments are never the only cue.
- Uncertainty is shown: "Few attempts — estimate may change" when Agent 4 reports high uncertainty [V: posterior + uncertainty].
- No streaks, badges, points, leaderboards or red/green.
- Every number has a denominator ("7 of 10 practice questions correct", not "70 %" alone).

## 5. Organisation by subject [P]
Materials are titled `Study · <Subject> · <Type> · <topic words from the curriculum or the user's PC label> · <date>`. Topic words come from curriculum labels or the user's own PC input, **never** directly from recognized handwriting (consistent with the no-handwriting-in-titles rule) — unless the owner approves otherwise.

## 6. Everyday use over exams
Default study suggestions are small: "Review 8 flashcards (about 10 minutes)", "Redo question 3 from Tuesday". Exam-scale plans appear only when the user asks for an exam plan or sets an exam date on the PC.

## 7. Not invented
- No official curriculum alignment; owner-supplied curricula are labelled with the owner's course name and "unverified" until verified [V Agent 4].
- No grades predicted; readiness is described in words with evidence.

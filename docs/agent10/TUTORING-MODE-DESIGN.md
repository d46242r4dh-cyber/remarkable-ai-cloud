# Adaptive tutoring modes (UX10.1 · section L)

**Owner:** Agent 10 (experience per mode) · **Status:** Proposed. **Agent 4 owns the authoritative policy** (`src/study/modes.ts`, answer guard `guard.ts`) [V]. This document does not redefine reveal rules; the "Withheld" column restates Agent 4's table at `06c240d` and must follow it if it changes.

Contract `StudyMode` today: `adaptive | instant | full-explanation | tutor | hint | check-my-work | exam-preparation` [V]. Agent 4 additionally implements `step-by-step` (contract proposal B1, open) [V].

## 1. Mode selection UX [P]
- **Default** (PC setting): Adaptive, hints first [V].
- **Per question** (proposal): plain-language cues inside the question ("hint only", "check my work", "full explanation", "just the answer", "step by step", "quiz me"). Cue → mode mapping is Agent 2's context job and Agent 4's policy; cues are *question content*, never commands, and they cannot unlock answers in exam-practice contexts beyond Agent 4's policy.
- **Every response names its mode** in the kicker ("SMART MATH · HINT") so the user always knows why something is withheld.

## 2. Mode experiences

| Mode | User objective | Displayed | Withheld [Agent 4 policy] | Interaction sequence | Progression | Error handling | Completion state |
|---|---|---|---|---|---|---|---|
| **Instant answer** | Just the result | Answer box + one-line method | Steps, explanations | Q → ANSWER → result | Optional "explain" follow-up | Uncertain input → clarification | Answer shown |
| **Full explanation** | Understand completely | All steps, reasons, check, alternative | Nothing | Q → ANSWER → full solution | Next: similar practice question | Unsupported → nearest supported | Answer + check shown |
| **Step-by-step** (proposal B1) | See the path in order | Numbered steps then answer | Nothing (answer after steps) | Q → ANSWER → steps → answer | — | — | Answer after steps |
| **Tutor** | Learn by doing, guided | Socratic prompt, one hint, check of student's attempt | Answer until explicit request, or ≥ 2 attempts and all hints used | Q → ANSWER → guiding question → student writes attempt + ANSWER → feedback → … | Hints escalate 1 → 2 → 3; then reveal allowed | Wrong attempt → point to the step, not the answer | "You solved it" (attempt verified) or reveal after policy threshold |
| **Hint** | A nudge only | One hint at a time; "HINT n OF m" | Answer **never** (also graph/shape, title, caption) | Q → ANSWER → hint 1; "next hint" + ANSWER → hint 2 | Up to m hints | — | "All hints used. For the solution, switch to full explanation." |
| **Check my work** | Find my mistake | Line-by-line status; first error located; hint | Corrected line and answer, until requested | Work + "check my work" + ANSWER → status | "show the correction" + ANSWER → correction | Unparseable line → "NOT CHECKED" | "All steps correct" or error located |
| **Exam practice** (`exam-preparation`) | Rehearse under exam conditions | Question, marks, concise feedback after one attempt | Answer until one attempt | Practice Q → attempt + ANSWER → marked feedback | Next question of matched difficulty | Attempt unreadable → clarification | Marked with mark-scheme-style feedback |
| **Adaptive** (default) | Right help for me | Starts like tutor/hints-first; detail adapts | Answer until hints are used or requested | As tutor, shortened for simple questions | Uses learning memory **only if on** | — | As tutor |

Naming: the user-facing name of `exam-preparation` is **"Exam practice"** to avoid confusion with the **exam lock** control.

## 3. Visual signals per mode [P][S]

| Mode | Kicker | Answer box | Protected notice |
|---|---|---|---|
| Instant / Full / Step-by-step | SOLUTION / ANSWER | Yes | — |
| Tutor | TUTOR | Only when policy reveals | "Answer held back while you work on it" |
| Hint | HINT | **Never** | "Answer held back in hint mode" |
| Check my work | CHECK MY WORK | Only on request | "Correction held back — hints first" |
| Exam practice | EXAM PRACTICE | After one attempt | "Answer shown after your attempt" |

## 4. No auxiliary leakage (presentation obligations) [P]

The renderer must build **every** element from guarded sections only:

| Channel | Rule |
|---|---|
| Title / kicker / meta | Task type only; no values |
| Running header | Same as kicker |
| Graph | No solution markers; omitted entirely if shape reveals answer (design system §16.6) |
| Diagram labels | No computed values that are protected (e.g. FBD net-force magnitude when the question asks for it) |
| Tables | No result column |
| "Next" line | Never "check that x = 4" |
| Transcript | Shows only the user's own writing (cannot leak) |
| PDF metadata (`/Title`) | Same as visible title [V renderer writes `/Title`] |
| Answer key documents | Separate files with distinct titles; never delivered in the same document |

Agent 4's guard already screens text, numeric equivalents and phrases [V]; it cannot catch prose descriptions or graph shapes [V limitation] — the shape rule above closes the graph gap at presentation level.

## 5. Completion feedback tone
Factual: "Steps 1–4 are correct. You found x = 11." Never effusive. After success, one optional NEXT challenge of similar difficulty.

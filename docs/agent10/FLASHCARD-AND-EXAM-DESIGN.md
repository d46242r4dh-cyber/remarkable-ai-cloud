# Flashcards and practice exams (UX10.1 · section M)

**Owner:** Agent 10 (paper layouts) · **Status:** Proposed. Card generation, SRS, exam building and grading are Agent 4's [V]. Static PDFs only: no flipping, buttons or navigation are assumed. Prototypes 10, 11, 12.

## 1. Flashcards (F29)

### 1.1 Sheet format [P][S]
- **Separate question sheet and answer sheet** (two documents or two page sets). The answer sheet is never on the same page as its questions.
- 6 cards per page (2 × 3), each 178 × 160 pt; optional 4 per page for diagram cards. Card number top-left ("12"), type tag top-right (VOCABULARY / FORMULA / CONCEPT / DIAGRAM), topic in `type.label` at the bottom.
- Answer sheet mirrors **positions** with columns swapped, so a printed double-sided sheet lines up; on the tablet, matching numbers are the link.
- Dashed `ink.rule` cut guides between cards (useful only if printed; harmless on screen).
- Front text ≥ 11 pt; max 25 words per front; back ≤ 50 words.

### 1.2 Card kinds
| Kind | Front | Back |
|---|---|---|
| Question-only | Question | (back on answer sheet) |
| Vocabulary | Term | Definition + example sentence |
| Formula | Name + "write the formula" | Formula + symbol meanings + units |
| Concept | "Explain why…" | 2–3 key points |
| Diagram | Simple labelled-blank diagram ("label A–C") | Labels |
| Cloze (Agent 4 kind) | Sentence with "______" | Missing word(s) |

### 1.3 Using cards on the tablet (paper method)
Self-test sheet (optional page): a table of card numbers with "Knew it / Unsure / Didn't know" columns to tick by hand. If memory is on and the sheet is read later via ANSWER ("record my flashcard results"), Agent 4 may update SRS — **future integration** (needs Agent 2 + 4 design; handoff A4-3).

## 2. Practice exams (F05)

### 2.1 Exam booklet [P][S]
- Cover block: title (topic + "practice exam"), instructions, total marks, **advisory** time ("Suggested time: 40 minutes — not timed by the system" [V: time limits are advisory]).
- Each question: number (bold), marks in a right-aligned column "[3 marks]", prompt, then **writing space** proportional to marks (≈ 36 pt per mark, ruled lines `ink.rule` 0.5 pt at 18 pt spacing, or a blank box for working/diagrams).
- Multiple choice: options A–D each with an empty 9 pt circle to fill by hand.
- Footer on every page: "Answer key is a separate document."
- **No answers, hints, worked examples, answer-revealing diagrams or metadata** anywhere in the booklet; title and PDF metadata carry no answers.

### 2.2 Answer key (separate document) [P][S]
- Kicker "ANSWER KEY" and title "… — answer key"; `box.protected` notice at top: "Answer key — keep separate from the exam booklet."
- Per question: answer, marking guide (mark points "1 mark: correct formula"), accept / do not accept notes, common errors.
- Delivered as a **separate document**; recommended in a separate folder (`Answer Keys`) when folder upload is supported (see INFORMATION-ARCHITECTURE).
- When the PC is in exam lock, answer keys are neither generated nor delivered (inherits lock; nothing is delivered while locked [V]).

### 2.3 Marking and self-assessment
- **Self-assessment sheet:** per question "My mark ___ / 3" boxes and "What to review" lines.
- **Marked feedback** (when the student submits answers via ANSWER, Agent 4 grading [V]): per question "Full marks / Partly / Review needed", with `review-required` items explicitly labelled "Check this yourself — the system can't mark extended answers reliably" [V].

### 2.4 Revision summaries
One-page "after the exam" summary: questions missed → topics → one suggested activity each.

## 3. Separation guarantees (presentation level)
1. Student-facing and key documents are generated as separate files with distinct kickers and titles.
2. The booklet never references the key's content ("see key for answers to Q3" is allowed; quoting the key is not).
3. Agent 4's key-leak check [V `examBlueprint.ts`] runs before composition; Agent 10 requires the same for any auxiliary text the layout adds (captions, headers).

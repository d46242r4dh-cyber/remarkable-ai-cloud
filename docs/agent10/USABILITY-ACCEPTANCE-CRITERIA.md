# Usability scenarios and acceptance criteria (UX10.1 · section T)

**Owner:** Agent 10 · **Status:** Proposed, synthetic scenarios. **Not user-tested.** Agent 9 owns automated reliability testing; these are user-oriented acceptance criteria for Agents 9 and 1 to adopt or adapt, not a test framework.

Format per scenario: Goal · Interactions · Expected feedback · Potential confusion · Design improvements · Capabilities required · Acceptance criteria (AC).

### U-01 Asking a first question
- **Goal:** Get help with "Why does ice float?"
- **Interactions:** Write question; write ANSWER on its own line.
- **Feedback:** Response "AI · Chat · Answer · p1 · …" appears in AI Responses; PC "Delivered".
- **Confusion:** Where does the answer appear? How long? Wrote "Answer" in mixed case.
- **Improvements:** Setup + reference sheets; PC shows stages; mixed-case case explained on sheet.
- **Capabilities:** B1–B5, recognition, Ollama.
- **AC:** (1) Exactly one document per ANSWER. (2) Question as read appears at top. (3) Direct answer findable in first third of page 1. (4) No technical metadata on page.

### U-02 Receiving a mathematical answer
- **Goal:** Solve 3(x − 2) = 2x + 5 with explanation.
- **Interactions:** Question + "explain fully" + ANSWER.
- **Feedback:** Detailed solution with steps, answer box, check.
- **Confusion:** Engine read "2x" as "2·x"; student unsure if their expression was changed.
- **Improvements:** "READ AS" line only when normalization differs visibly.
- **Capabilities:** A3 engine, A2 compose (answer role).
- **AC:** Each step one operation with a reason; answer box present once; verification substitutes into the **original** equation; transcript unchanged.

### U-03 Requesting a hint
- **Goal:** Hint only for x² − 5x + 6 = 0.
- **Interactions:** "hint only" + ANSWER; later "next hint" + ANSWER.
- **Feedback:** HINT 1 OF 3; protected notice.
- **Confusion:** How to get the next hint / full solution.
- **Improvements:** Exact phrase shown in document.
- **Capabilities:** A2 cue parsing (proposal), A4 policy.
- **AC:** No root value, factored form, graph crossing, or answer-revealing title/caption/metadata anywhere in the document (Agent 4 guard + presentation rules); kicker says HINT.

### U-04 Correcting uncertain handwriting
- **Goal:** Get an answer after the system misread "5" as "s".
- **Interactions:** Receive clarification; rewrite line (or "I meant (1)") + ANSWER.
- **Feedback:** Clarification doc then normal response marked "re-answer".
- **Confusion:** Whether the original page must be edited; whether old ANSWER counts again.
- **Improvements:** "Write a new ANSWER on a new line" stated; "Your page is unchanged".
- **Capabilities:** A2 material-uncertainty rule [V], alternatives from recognizer (A8/A2).
- **AC:** No answer produced from uncertain material input; uncertain span located by line; ≤ 3 candidates; reply path works with one new ANSWER.

### U-05 Studying biology
- **Goal:** Compare mitosis and meiosis.
- **Feedback:** Comparison table, common mistake, ▢ reference tag.
- **Confusion:** Is this from my course or general?
- **AC:** Every section tagged by provenance; no official curriculum claim; table ≤ 4 columns.

### U-06 Reviewing physics formulas
- **Goal:** Formula cards for kinematics.
- **Interactions:** "Make formula flashcards for kinematics" + ANSWER.
- **Feedback:** Question sheet + answer sheet.
- **AC:** Symbols and units defined on answer cards; no answers on question sheet.

### U-07 Creating flashcards from notes
- **AC:** Card count stated; nothing invented beyond notes unless tagged △; numbering matches across sheets.

### U-08 Completing a practice exam
- **Goal:** 40-minute kinematics practice.
- **Feedback:** Booklet + separate key.
- **Confusion:** Accidentally opening the key first.
- **Improvements:** Key in separate folder / distinct "Key" title token; booklet footer says key is separate.
- **AC:** Zero answer content in booklet (text, figures, metadata); key has distinct kicker; time marked advisory.

### U-09 Locking the AI
- **Goal:** Stop all AI help before class test.
- **Interactions:** Write LOCK AI (or PC Lock).
- **Feedback:** Tablet nothing; PC banner "AI locked · by LOCK AI".
- **Confusion:** "Did it work?" with no tablet signal.
- **Improvements:** Reference sheet tells user to check PC; PC lock is one action.
- **AC:** Pending responses not delivered after lock; PC shows locked within one status refresh; no document produced.

### U-10 Unlocking the AI
- **Goal:** Resume help.
- **Interactions:** UNLOCK AI in AI Control (or PC two-step).
- **Feedback:** PC "Unlocking · checking notebooks" → "Unlocked · manual".
- **Confusion:** Old ANSWER lines written while locked never get answered; UNLOCK in wrong notebook ignored.
- **Improvements:** PC unlock confirmation says so explicitly.
- **AC:** No response for any ANSWER present before unlock; UNLOCK outside AI Control has no effect and PC explains on request; exam lock cannot be lifted by handwriting.

### U-11 Recovering from a disconnected device
- **Goal:** Get the answer after plugging back in.
- **Feedback:** PC "Tablet not connected"; after reconnect, "Delivering" → "Delivered".
- **Confusion:** Whether question must be rewritten.
- **AC:** If supported by A1 change detection: one response after reconnect, no duplicate; otherwise PC states clearly that the question must be re-asked (no false promise).

### U-12 Understanding an unknown delivery outcome
- **Feedback:** PC decision card with exact title to look for.
- **Confusion:** Fear of duplicates or loss.
- **AC:** No automatic retry without confirmation or reconciliation [V A2]; one user action resolves; outcome recorded in history.

### U-13 Disabling learning memory
- **AC:** Off-switch offers keep/delete; responses keep working; progress summary explains memory is off.

### U-14 Deleting learning data
- **AC:** Scope stated with counts; explicitly excludes notebooks and saved materials; no forensic-erasure claim; Cancel default; confirmation recorded.

## Cross-scenario acceptance criteria
- **AC-X1** No document or PC view shows a more permissive state than the authoritative lock state.
- **AC-X2** Every error message follows *what happened → what wasn't done → what you can do*.
- **AC-X3** No title contains handwriting or notebook names.
- **AC-X4** Every page has running header (page 2+), footer with page i of n, and "AI-generated".
- **AC-X5** All text ≥ 8 pt; no meaning by grey alone.

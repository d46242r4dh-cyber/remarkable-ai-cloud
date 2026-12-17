# Agent 9: synthetic workflow scenarios (R9.1 §K)

**Date:** 2026-12-15. All inputs are synthetic.

**Harness:** `tests/reliability/agent9/harness.ts` wires Agent 2's public entry points to the shared mocks:
- `createActivationEngine`, `createAnswerFlow`, `createChatbot`, `createDeliveryCoordinator`, `renderResponsePdf`;
- the shared mocks `tests/mocks/mockDevice.ts`, `memoryStore.ts` and a synthetic recognizer;
- Agent 3's real solvers.

**It is not an integration pipeline** (that is Agent 5's). It wires only what one scenario needs.

**Required commits:** A2 `1046a27`, A3 `fd1e42a`, A4 `706bbc7`. Run it with `tools/agent9/overlay.sh origin/main <A1> <A2> <A3> <A4>`.

**Status legend:**
- **PASS [S]**: a synthetic, mock-device result. It says nothing about the physical tablet.
- **OPEN**: a todo test that asserts the expected behaviour, which fails today.
- **PENDING INTEGRATION**: the components are not connected at the reviewed commits. This is recorded as `skip`, never as a pass.

Common preconditions for every scenario:
- the PC unlock is done and the baseline is complete;
- the notebook is "Synthetic A" with 2 pages;
- the clock is fixed at 2026-12-14T10:00Z;
- the LLM is scripted with no network.

## Summary

| # | Scenario | Test | Status |
|---|---|---|---|
| W1 | Simple arithmetic | `workflows.test.ts` W1 | PASS [S] |
| W2 | Mathematical explanation | W2 | PASS [S] |
| W3 | Checking incorrect working | W3 | PASS [S] |
| W4 | Physics with missing units | W4 | PASS [S] |
| W5 | Biology question | W5 invariant PASS; W5 content **OPEN (R9-I01)** | partial |
| W6 | Hint request | W6 | PASS [S] |
| W7 | Continue a tutoring session | W7 component PASS; W7 end to end | **PENDING INTEGRATION** |
| W8 | Flashcards | W8 component PASS; W8 end to end | **PENDING INTEGRATION** |
| W9 | Practice exam | W9 component PASS; W9 end to end | **PENDING INTEGRATION** |
| W10 | Resume an interrupted study session | W10 component (`study.test.ts` restart resume) PASS; W10 end to end | **PENDING INTEGRATION** |
| W11 | Recognition fails for one region or page | W11 + `faultInjection` recognition tests | PASS [S] |
| W12 | Local AI provider unavailable | W12 + `faultInjection` AI tests | PASS [S]; warning text **OPEN (R9-C01)** |
| W13 | A response cannot be composed | `faultInjection`: PDF generation fails; response persistence rejected; malformed model output | PASS [S] |
| W14 | Document delivery outcome unknown | `faultInjection`: unknown outcome …; `recovery`: restart during upload … | PASS [S] |
| W15 | Application restarts during processing | `recovery`: restart during generation / between compose and deliver / during upload | PASS [S] |

**PENDING INTEGRATION reason (W7–W10):**
- Agent 4's `StudyService` (tutoring, flashcards, exams, sessions) is not called by Agent 2's answer flow at `1046a27`.
- There is no handwritten study command path.
- A5's integration plan (INTEGRATION-DEPENDENCY-MAP step 3) owns the wiring. Agent 9 did not build one.

## Scenario definitions

Each scenario lists its preconditions, inputs, expected component behaviour, the user-visible outcome, failure handling, recovery, and the evidence required.

### W1: simple arithmetic
- **Preconditions:** common.
- **Inputs:** page 0: `3 + 4 * 2` (math line) plus "ANSWER" on the next line. Generated fraction, decimal and precedence cases are covered separately in `math.test.ts` against the independent rational oracle.
- **Component:** activation detects one new command; recognizer → context → subject mathematics → A3 math solver (exact) → model explanation → compose → PDF → upload.
- **User-visible:** one response document showing 11, labelled "Verified by the calculation engine" (`provenance.verified = true`).
- **Failure handling:** see W12 and W13.
- **Recovery:** a re-poll does not answer again (ledger).
- **Evidence:** the W1 test. That a re-poll does not answer again is covered by the recovery and state-machine tests ("illegal or repeated steps change nothing").

### W2: mathematical explanation
- **Inputs:** "Solve 2x + 3 = 11" + ANSWER; mode `full-explanation`.
- **Component:** the engine gives the root and steps; the model adds an explanation.
- **User-visible:** x = 4, and the model section labelled "General knowledge (AI-generated, not verified)". Root correctness over generated equations is checked by substitution in `math.test.ts`.
- **Failure handling:** model unusable → engine-only (W12).
- **Recovery:** as W1.
- **Evidence:** the W2 test.

### W3: checking incorrect working
- **Inputs:** "Solve 2x + 3 = 11 / 2x = 14 / x = 7" + ANSWER; mode `check-my-work`.
- **Component:** A3 check finds the slip (2x = 14).
- **User-visible:** the mistake is reported, and the work is never called correct.
- **Failure handling:** an unparseable line must give `unverifiable`. **R9-M01 shows a case where it gives `correct`.**
- **Evidence:** the W3 test, plus `math.test.ts` R9-M01 and R9-M02.

### W4: physics with missing units
- **Inputs:** "A force of 10 acts on a 2 kg mass. What is the acceleration?" + ANSWER (the force has no unit).
- **Component:** the physics solver detects the value without a unit.
- **User-visible:** exactly one response; no invented "a = 5"; not labelled verified.
- **Evidence:** the W4 test, plus `physics.test.ts` "a value written without a unit …".

### W5: biology question
- **Inputs:** "Describe the stages of mitosis" + ANSWER.
- **Component:** subject classified as biology (confidence 1.0); the A3 biology solver returns the curated stages; the A2 chatbot keeps the solver sections.
- **User-visible (expected):** prophase → metaphase → anaphase → telophase, in order, labelled as curated reference.
- **Actual:** the curated sections are dropped (R9-I01). Only the model's text is shown, labelled "General knowledge (AI-generated, not verified)".
- **Invariant verified:** the answer is never presented as engine-verified.
- **Evidence:** W5 (todo) and the W5 invariant test.

### W6: hint request
- **Inputs:** "Solve 2x + 3 = 11" + ANSWER; mode `hint`, hints first.
- **User-visible:** a hint is shown, and the response says the solution is held back.
- **Note:** A5-HINTS-FIRST (still open in A3) concerns check-my-work "Why" lines, not this path.
- **Evidence:** the W6 test.

### W7: continue a tutoring session
- **Preconditions:** learning memory on.
- **Inputs:** a persisted session with 1 turn; then a follow-up answer.
- **Component (verified):** `SessionManager` resumes after a restart and records the turn. A stale writer is refused (`expectedTurns`).
- **User-visible (expected, end to end):** a handwritten follow-up continues the same session on the tablet. **Pending integration.**
- **Failure handling:** corrupt record → `STORAGE_CORRUPT`, never replaced. 20 abandoned sessions → blocked (**R9-S01**).
- **Evidence:** the W7 component test, plus `study.test.ts` session tests.

### W8: flashcards
- **Inputs:** synthetic notes with 3 definitions.
- **Component (verified):** cards are generated, duplicates refused, and the deck round-trips through serialization.
- **End to end:** "make flashcards" on the tablet. **Pending.**
- **Evidence:** the W8 component test and the deck test.

### W9: practice exam
- **Inputs:** a synthetic question bank, options and seed.
- **Component (verified):** the same inputs give the same paper and key; the key is kept separate; numbering is 1..n; grading an empty response set gives 0 and all unanswered.
- **End to end:** upload and grade from handwriting. **Pending.**
- **Evidence:** the W9 component test, plus `study.test.ts` exam and grading tests.

### W10: resume an interrupted study session
- **Inputs:** a session interrupted by a storage failure mid-write, then a restart.
- **Component (verified):**
  - the stored session is unchanged and retryable;
  - a persisted session resumes;
  - a temporary (memory-off) session reports not found, and nothing is fabricated.
- **End to end:** **Pending.**

### W11: recognition fails for one region or page
- **Inputs:** page 0 `7 - 10` (readable), page 1 `2 + 2` (recognition fails); both have ANSWER.
- **User-visible:** page 0 is answered once; page 1's failure is reported, not guessed. Once recognition recovers, page 1 is answered once, with no duplicates.
- **Failure handling:** if all pages fail, there is no model call and no ledger entry.
- **Evidence:** W11, plus faultInjection "recognition incomplete …" and "recognition unavailable …".
- **Limitation:** "region" is modelled as a page. Sub-page regions depend on Agent 8 and Agent 2 recognition, which is not yet available.

### W12: local AI provider unavailable
- **Inputs:** an LLM that throws.
- **User-visible:**
  - a calculable question still gets the engine answer;
  - a general question is reported failed on the PC (R9-A05: nothing on the tablet);
  - no automatic retry.
- **Gap:** the warning "only the engine result is shown" is not visible (**R9-C01**).
- **Evidence:** W12, plus faultInjection "provider unavailable", "provider that never answers", "malformed model output".

### W13: a response cannot be composed
- **Inputs:** the renderer throws; or the store rejects the response write; or the model returns malformed output twice.
- **User-visible:** failed and reported. Nothing is uploaded, there is no retry loop, and there is never an empty document.
- **Recovery:** a later pass does not regenerate.
- **Evidence:** faultInjection "PDF generation fails …", "response persistence rejected …", "malformed model output …".

### W14: delivery outcome unknown
- **Inputs:** the upload port loses its reply (`disconnected-unknown`), with or without a reconcile capability.
- **Expected:**
  - the item is held, and **never re-uploaded blindly**;
  - reconcile "present" finishes without a second upload;
  - reconcile "unknown" keeps it held;
  - the owner can resolve it.
- **Evidence:** faultInjection "unknown outcome …" (2 tests) and "cancellation during upload …"; recovery "restart during upload …" (2 tests) and "a lost upload reply followed by a failed delivery-unknown write …"; the stateMachine delivery property (≤ 1 document per key over 120 generated scripts).
- **Physical caveat:** the mock reports duplicates as `already-present`. The real tablet's idempotency is **unverified** (A5 K-6, Agent 1 B3).

### W15: the application restarts during processing
- **Expected:**
  - restart during generation → reported as abandoned, never regenerated;
  - restart between compose and deliver → delivered exactly once;
  - restart during upload → reconciled, or held;
  - corrupt lock → fails closed;
  - corrupt stored PDF → re-rendered to identical bytes;
  - delete-all then restart → learning records stay deleted.
- **Evidence:** `recovery.test.ts` (9 tests).

# Agent 9: functional findings register (R9.1)

**Date:** 2026-12-15.

**Environment, for every row unless stated otherwise:**
- Linux container, running as root.
- Node 26.15.0. This is a scratch tool binary, sha256-verified and not installed into the repository. The results were also checked with Node 22.23.5.
- A disposable combined review tree built by `tools/agent9/overlay.sh`: main `ed69d20` plus the changed files of:
  - A1 `eb15e33`;
  - A2 `1046a27`;
  - A3 `fd1e42a`;
  - A4 `706bbc7`.
- No branch was merged.

**Evidence:** every row is reproduced by a `{todo}` test that asserts the expected behaviour. The test fails today and will start passing once the defect is fixed.
- All 23 todo tests were checked to fail for their stated reason, not because of a crash or harness error.
- Frequency is deterministic (100%) unless stated otherwise.
- The checks ran with three property seeds: the default, 1 and 424242.

**Classification legend:**
- **CD**: confirmed defect.
- **AR**: ambiguous requirement.
- **UF**: unsupported functionality.
- **MC**: missing coverage.
- **EL**: environment limitation.
- **IF**: intermittent failure.

**Evidence legend:**
- **[V]**: independently verified by Agent 9.
- **[R]**: reported by another agent and not re-verified.
- **[H]**: historical.
- **[S]**: synthetic result.

**Severity scale (functional impact, not security):**
- **High**: a wrong answer presented as verified.
- **Medium**: a wrong, missing or misleading answer, or a feature that is blocked.
- **Low**: wording, a cosmetic issue, or an inconsistency that is reported to the user.

Security severities are Agent 6's to set.

## R9.2 status update (2026-12-15)

Re-verified at A2 `6f586fc`, A3 `8cf7f09` and A4 `316bf41`. The full evidence is in [R92-BASELINE-AND-VERIFICATION.md](R92-BASELINE-AND-VERIFICATION.md).

**Verified FIXED, with the historical failure reproduced at the R9.1 commit:**
- **R9-P02** at A3 `8cf7f09`.
- **R9-S01** at A4 `316bf41`.
- **R9-S02** at A4 `316bf41`.

Their tests are now permanent invariants.

**Still OPEN:** every other R9.1 finding, including R9-P01, the lock epoch and hints-first.

**New findings in R9.2:** see the [R9.2 register](R92-FINDINGS.md). The R9.1 rows below are kept unchanged as the historical record.

## Summary

| ID | Class | Sev. | Component (owner) | One line |
|---|---|---|---|---|
| R9-P01 | CD | **High** | Physics (A3) | "Change in momentum or kinetic energy" is answered with the final value, marked verified ✓ |
| R9-M01 | CD | Medium-High | Math check-my-work (A3) | A wrong final line "x = 2 or x = 4" is skipped, and the work is marked correct |
| R9-M02 | CD | Medium | Math (A3) | A student's answer line under "Solve …" is ignored; the engine answers instead of checking it |
| R9-M03 | CD | Medium | Math (A3) | "Simplify 2x + 3x = 6x" is solved as an equation (x = 0) |
| R9-P02 | CD | Medium | Physics (A3) | "m = 0.50 kg, v = 3.0 m/s. Find the momentum." loses v and reports it missing |
| R9-P03 | CD | Medium | Physics (A3) | A time given in minutes in a sentence is reported as missing |
| R9-P04 | CD | Medium | Physics (A3) | "20 m/s for 15 s, how far" is reported as missing the speed |
| R9-B01 | CD | Medium | Biology (A3) | "What does DNA polymerase do?" is answered with the definition of DNA |
| R9-C01 | CD | Medium | Composer (A2) | `AnswerDocument.warnings` never reach the PDF or plain text |
| R9-S01 | CD | Medium | Tutoring sessions (A4) | 20 unfinished persisted sessions block new sessions even after the 7-day expiry. Confirms A5 and S6-G08 functionally |
| R9-S02 | CD | Low-Med | Tutoring sessions (A4) | With memory off, 50 unfinished temporary sessions block tutoring until the process restarts |
| R9-I01 | AR | Medium | A2 chatbot × A3 provenance (A5 contract) | Curated biology sections are dropped when A2 and A3 are combined; model text is shown instead |
| R9-M04 | CD | Low | Math (A3) | The verification for "0x = 5" (no solution) says "Both sides simplify to the same polynomial" |
| R9-M05 | CD | Low | Math (A3) | The exact value 8^(1/3) = 2 is shown as "≈ 2" |
| R9-P05 | CD | Low | Physics (A3) | A dimensionally impossible requested unit (an acceleration "in km/h") is silently ignored |
| R9-C02 | CD | Low | Composer (A2) | Composing an empty section list gives a page with only the question and no "no answer" notice |
| R9-D01 | CD | Low | Delivery coordinator (A2) | A failed cleanup delete after a successful upload is reported as "needs reconciliation" while the ledger says delivered |
| R9-M06 = A5 | CD | Low-Med | Math parser (A3) | Arithmetic ending in "=" is refused. **Confirms Agent 5's finding** |
| A5-EPOCH = S6-I01 | CD | (A5/A6) | Activation (A2) | A lock→unlock during generation still delivers the earlier-epoch answer. **Confirms the open A5 and A6 finding** |
| A5-HINTS-FIRST | CD | (A5) | Math check (A3) | Hints-first output prints "the right side should be 4, not 3" while the correction is "withheld". **Confirms the open A5 finding** |

Agent 5 findings that **no longer reproduce** at the reviewed heads are in [RELIABILITY-AUDIT.md §4](RELIABILITY-AUDIT.md#4-agent-5-known-findings-re-verified).

## Detailed reports (15 fields)

Fields 3 (branch and commit) and 9 (environment) are as stated in the header unless a row says otherwise.

### R9-P01: "change in" quantities answered with the final value

1. **ID:** R9-P01 (cases a, b, c).
2. **Component:** physics problem interpretation (Agent 3).
3. **Branch:** `claude/gracious-franklin-mu1roc` @ `fd1e42a`.
4. **Location:** `src/subjects/physics/problem.ts`. The unknown is chosen from the word "momentum" or "energy" (`:48`, `:76`), and there is no Δ (change-in) handling.
5. **Expected:** "change in momentum" = m(v − u); "change in kinetic energy" = ½m(v² − u²).
6. **Actual:**
   - 0.5 kg, 4 m/s, rebounds at 3 m/s gives p = 1.5 kg·m/s (expected 3.5 in magnitude).
   - 2 kg, 4 → 6 m/s gives p ≈ 1×10¹ (expected 4).
   - 2 kg at 3 m/s that stops gives E_k = 0 J (expected −9 J).
   - All three are labelled verified.
7. **Reproduction:** `tests/reliability/agent9/physics.test.ts` → `R9-P01`, `R9-P01b`, `R9-P01c`.
8. **Frequency:** deterministic.
10. **Impact:** a common exam question type gets a wrong number marked as engine-verified. The student has no signal that it is wrong.
11. **Severity:** High (correctness).
12. **Correction:**
    - Detect "change in / Δ / gain / loss / impulse equals change" and compute final − initial.
    - Or refuse with "change-in quantities not supported". Never answer the final value.
13. **Agent:** Agent 3.
14. **Regression:** the three todo tests become plain tests. Add one more for "loss of kinetic energy" (sign).
15. **Uncertainty:** the sign convention for a rebound (±3.5) needs a policy. The test accepts either sign, only with |Δp| = 3.5.

### R9-M01: wrong final answer skipped and the work marked correct

1. R9-M01.
2. Check-my-work (Agent 3).
3. `fd1e42a`.
4. `src/subjects/math/check.ts`. Status is decided at `:319`: `correct` when no finding and no unparsed step. The line "x = 2 or x = 4" never becomes a logical step (it is moved into a note), so `firstBad` (`:315`) stays −1.
5. Expected: a final line that cannot be checked gives `unverifiable`, and a wrong one gives `incorrect`.
6. Actual: `Solve x^2 - 5x + 6 = 0` / `(x - 2)(x - 3) = 0` / `x = 2 or x = 4` → "Your work is correct".
7. Reproduction: `math.test.ts` → `R9-M01`.
8. Deterministic.
10. Impact: a wrong answer is confirmed as correct. This is the exact "or" format the engine itself prints for two roots, so students will copy it.
11. Medium-High.
12. Correction:
    - Parse "x = a or x = b" (and "x = a, b") as a root set and compare it with the solution set.
    - Any line that is dropped must make the status `unverifiable`.
13. Agent 3.
14. Regression: R9-M01 and R9-M02 pass; the existing "incomplete final answer" invariant still passes.
15. Uncertainty: the exact code path that drops the line is inferred from behaviour plus `check.ts:315-319`. It was not traced statement by statement.

### R9-M02: an answer line under a question is ignored

1. R9-M02.
2. Math request routing (Agent 3).
3. `fd1e42a`.
4. `src/subjects/math/engine.ts` / `check.ts`. When a question line and an answer line are both present, the question is solved and the answer is not checked.
5. Expected: `work.status = incorrect` for `Solve x^2 - 5x + 6 = 0` / `x = 2 or x = 4`.
6. Actual: `solved / quadratic-equation`, no work check.
7. `math.test.ts` → `R9-M02`.
8. Deterministic.
10. Impact: the student's wrong answer gets no feedback, and the full solution is shown even in hint modes. Hints-first policy is applied by A4 and A2 downstream.
11. Medium.
12. Correction: treat "question + answer lines" as check-my-work, or as both solve and check.
13. Agent 3.
14. R9-M02 passes.
15. Uncertainty: the product decision may be that a bare final line is not "work". If so this becomes an AR for Agent 5 and the owner.

### R9-M03: "Simplify A = B" solved as an equation

1. R9-M03.
2. Math intent detection (Agent 3).
3. `fd1e42a`.
4. `src/subjects/math/engine.ts` (intent `:46`, simplify `:163`). An equation sign overrides the "simplify" intent.
5. Expected: check whether 2x + 3x simplifies to 6x (it does not: it is 5x).
6. Actual: solves 2x + 3x = 6x → x = 0.
7. `math.test.ts` → `R9-M03`.
8. Deterministic.
10. Impact: the student's simplification error is not identified, and an unrelated answer is given.
11. Medium.
12. Correction: "simplify/expand LHS = RHS" means verify the identity, and report it as false with the correct simplification.
13. Agent 3.
14. R9-M03 passes.
15. None.

### R9-P02: an assignment followed by ". Find" loses its value

1. R9-P02.
2. Physics quantity extraction (Agent 3).
3. `fd1e42a`.
4. `src/subjects/physics/quantities.ts` / `problem.ts`. The tokenizer attaches the "." of "3.0 m/s." to the sentence break.
5. Expected: p = 1.5 kg·m/s.
6. Actual: "To find momentum (p), the supported formulas need more information".
7. `physics.test.ts` → `R9-P02`.
8. Deterministic.
10. Impact: a correctly stated question is refused, and the student is told that given data is missing.
11. Medium.
12. Correction: treat a trailing "." after a unit as punctuation. Add tests for "kg." and "m/s.".
13. Agent 3.
14. R9-P02 passes.
15. The exact tokenizer location was not traced.

### R9-P03: minutes in running text reported as missing

1. R9-P03.
2. Physics quantities (Agent 3).
3. `fd1e42a`.
4. `src/subjects/physics/quantities.ts`. `min` exists in `units.ts:34`, but "5 minutes" in a sentence is not recognised as a time.
5. Expected: E = P·t with t = 300 s.
6. Actual: "ambiguous: … need more information" (time missing).
7. `physics.test.ts` → `R9-P03`.
8. Deterministic.
10. Impact: a common phrasing is refused, and the student is told the time is missing.
11. Medium.
12. Correction: accept the plural or full word ("minutes", "hours", "seconds") and show the conversion.
13. Agent 3.
14. R9-P03 passes.
15. Whether "min" alone works was not checked separately.

### R9-P04: "v for t, how far" not solved

1. R9-P04.
2. Physics formula selection (Agent 3).
3. `fd1e42a`.
4. `src/subjects/physics/formulas.ts` / `problem.ts`. d = v·t with a constant speed is not selected, and the given speed is not recognised as "average speed".
5. Expected: d = 300 m, or an explicit "assuming constant speed" note.
6. Actual: "need more information" naming average speed, which was given.
7. `physics.test.ts` → `R9-P04`.
8. Deterministic.
10. Impact: a basic kinematics question is refused, with a misleading message.
11. Medium.
12. Correction: map speed + time → distance, and state the constant-speed assumption.
13. Agent 3.
14. R9-P04 passes.
15. None.

### R9-B01: a question about one term answered with another term's definition

1. R9-B01.
2. Biology curated lookup (Agent 3).
3. `fd1e42a`.
4. `src/subjects/biology/engine.ts:20` (`findEntries`) and `:175-191`. "DNA" matches inside "DNA polymerase", and there is no entry for the enzyme.
5. Expected: the DNA polymerase role, or "not covered by the curated reference".
6. Actual: the definition of DNA, presented as curated content.
7. `biology.test.ts` → `R9-B01`.
8. Deterministic.
10. Impact: a confident, wrong-target answer. It is labelled curated, so the student trusts it.
11. Medium.
12. Correction: prefer the longest match. When the question names a term that is absent, refuse instead of answering a sub-term.
13. Agent 3.
14. R9-B01 passes. Add more compound-term cases, for example "RNA polymerase" and "cell membrane" vs "cell".
15. Other compound terms are not enumerated.

### R9-C01: answer warnings are never rendered

1. R9-C01 (component test and end-to-end test).
2. Response composition (Agent 2).
3. `claude/hopeful-hypatia-airb3y` @ `1046a27`.
4. `src/output/compose/compose.ts:122` copies `warnings` into `ComposedResponse`. Neither `renderPlainText` (`compose.ts:145`) nor `renderResponsePdf` (`pdf/render.ts:210`) reads them.
5. Expected: every warning (low confidence, "only the engine result is shown", subject uncertain, context dropped) is visible on the tablet.
6. Actual: none of them appear in the PDF or the plain text.
7. Reproduction:
   - `compose.test.ts` → `R9-C01`.
   - `faultInjection.test.ts` → `R9-C01 (end to end)`: the model reply is unusable, so the engine-only answer is composed and the warning is missing.
8. Deterministic.
10. Impact: degraded answers look the same as normal ones. This weakens the "no silent degradation" requirement.
11. Medium.
12. Correction: render a "Notes about this answer" block whenever `warnings.length > 0`.
13. Agent 2.
14. Both todo tests pass; the PDF stays deterministic (`compose.test.ts`).
15. Agent 2 may intend warnings for a PC-side log only. If so this is an AR for Agent 5.

### R9-S01: expired persisted sessions still count toward the 20-session limit

1. R9-S01.
2. Tutoring session manager (Agent 4).
3. `claude/cool-johnson-gv6yvt` @ `706bbc7`.
4. `src/study/session.ts:432`. It counts all existing sessions in scope; `expiryDays: 7` (`:84`) is not applied to the count.
5. Expected: sessions older than 7 days do not block a new one.
6. Actual: `StudyError: study limit exceeded: sessions per scope (max 20)` after 20 abandoned sessions, with the clock 30 days later.
7. `study.test.ts` → `R9-S01`.
8. Deterministic.
10. Impact: tutoring stops working for that scope until the sessions are ended manually.
11. Medium.
12. Correction: exclude or sweep expired sessions before counting.
13. Agent 4.
14. R9-S01 passes; "ending sessions frees capacity" still passes.
15. This is the same root cause as Agent 5's "abandoned sessions exhaust capacity" and S6-G08. **Agent 9 adds only the functional reproduction.**

### R9-S02: temporary sessions block until restart

1. R9-S02.
2. Session manager, memory-off mode (Agent 4).
3. `706bbc7`.
4. `src/study/session.ts:436`. The in-memory temporary map has no expiry.
5. Expected: unfinished temporary sessions expire or are evicted (oldest first).
6. Actual: the 51st session is refused (max 50) until the process restarts.
7. `study.test.ts` → `R9-S02`.
8. Deterministic.
10. Impact: in a long-running session with memory off, tutoring stops. A restart clears it, which is verified in "temporary sessions are reported as not found after a restart".
11. Low-Medium.
12. Correction: apply expiry or least-recently-used eviction to temporary sessions.
13. Agent 4.
14. R9-S02 passes.
15. How long the PC process really runs in daily use is unknown (Agent 1, Agent 7).

### R9-I01 (ambiguous requirement): curated biology content dropped at integration

1. R9-I01.
2. A2 chatbot (`src/ai/chatbot.ts:151`) × A3 rendering (`src/subjects/math/shared/render.ts:79`).
3. A2 `1046a27` + A3 `fd1e42a`. **Combined tree only**; each branch is consistent with the contract on its own.
4. Location:
   - A3 labels curated knowledge `source: 'general-knowledge'`, because it is not the student's course material.
   - A2 keeps only solver sections whose source is `engine` or `course-material`.
   - `src/contracts/answer.ts:29-30` does not say how solver-provided curated content is labelled.
5. Expected: the curated stages of mitosis appear in the document, labelled as curated reference, not AI.
6. Actual: only the model's text is shown, labelled "General knowledge (AI-generated, not verified)". The curated content is used only as prompt context.
   - The same filter also drops A3's "No answer was invented …" refusal sections for unsupported biology.
   - A local model then answers anyway.
7. `workflows.test.ts` → `W5 biology: curated stages reach the document in order`.
8. Deterministic.
10. Impact:
    - Curated, reviewed-by-design content is replaced by unverified model text.
    - Refusals of unsupported biology become model answers.
11. Medium.
12. Recommended resolution, for Agent 5 to decide:
    - Add a provenance value, or a flag, for "curated reference" in the contract.
    - Or have A2 keep every solver section and label it by provenance.
13. Agent 5 (contract), then Agent 2 and Agent 3.
14. The W5 todo passes. The invariant "never presented as engine-verified" stays a plain test.
15. Whether curated biology should be shown verbatim is a product decision.

### R9-M04: misleading verification text for a contradiction

1. R9-M04.
2. Math (Agent 3), `fd1e42a`.
3. As header.
4. `src/subjects/math/solve.ts:170`. The same verification string is used for `identity` and for `contradiction`.
5. Expected: "the two sides can never be equal".
6. Actual: "Both sides simplify to the same polynomial" for `0x = 5`.
7. `math.test.ts` → `R9-M04`.
8. Deterministic.
10. Impact: the answer ("no solution") is correct, but the explanation contradicts it.
11. Low.
12. Correction: use a separate string for contradiction.
13. Agent 3.
14. R9-M04 passes.
15. None.

### R9-M05: an exact cube root labelled approximate

1. R9-M05.
2. Math evaluation (Agent 3), `fd1e42a`.
3. As header.
4. `src/subjects/math/evaluate.ts:291-294`. A rational power of a perfect cube falls back to `approx`.
5. Expected: `2`, exact.
6. Actual: `≈ 2`.
7. `math.test.ts` → `R9-M05`.
8. Deterministic.
10. Impact: the value is correct, but it is labelled approximate. This can also suppress "exact" verification.
11. Low.
12. Correction: compute exact rational roots when the base is a perfect power.
13. Agent 3.
14. R9-M05 passes.
15. None.

### R9-P05: a dimensionally impossible requested unit is ignored

1. R9-P05.
2. Physics output units (Agent 3), `fd1e42a`.
3. As header.
4. `src/subjects/physics/problem.ts` / `units.ts`. The requested output unit is not checked against the unknown's dimension.
5. Expected: a notice that km/h is not a unit of acceleration.
6. Actual: the answer in m/s² with no notice.
7. `physics.test.ts` → `R9-P05`.
8. Deterministic.
10. Impact: a misconception (confusing speed and acceleration) goes unflagged.
11. Low.
12. Correction: compare dimensions and warn.
13. Agent 3.
14. R9-P05 passes.
15. None.

### R9-C02: empty answer document

1. R9-C02.
2. Composer (Agent 2), `1046a27`.
3. As header.
4. `src/output/compose/compose.ts` (`composeResponse`). There is no guard for `sections.length === 0`.
5. Expected: "No answer could be produced" text.
6. Actual: a valid page with only the question.
7. `compose.test.ts` → `R9-C02`.
8. Deterministic.
10. Impact: low today. The chatbot throws `invalid-response` before composing an empty document (`chatbot.ts`), so this is defence in depth.
11. Low.
12. Correction: add a guard in `composeResponse`.
13. Agent 2.
14. R9-C02 passes.
15. No current caller path reaches it. That is verified for the chatbot only.

### R9-D01: cleanup failure after a successful upload

1. R9-D01.
2. Delivery coordinator (Agent 2), `1046a27`.
3. As header.
4. `src/ai/delivery.ts:170-181`:
   - `finish()` advances to `delivered`, then `responses.remove()` throws inside the upload `try` (`:121-124`).
   - The catch treats this as an ambiguous upload and returns `needs-reconciliation`.
   - The ledger stays `delivered` (the `delivery-unknown` advance is refused), and the stored response and PDF remain.
5. Expected: the report says `delivered`, and a failed cleanup is reported separately and retried.
6. Actual: the report says `needs-reconciliation` while the ledger says `delivered`. Storage keeps the response.
7. `faultInjection.test.ts` → `R9-D01`.
8. Deterministic (with a single injected delete failure).
10. Impact:
    - The owner is told to reconcile a delivered document.
    - Stale response data is retained.
    - It is never re-uploaded. This is verified in `recovery.test.ts`: "lost reply + failed delivery-unknown write is never re-uploaded".
11. Low.
12. Correction: move cleanup out of the upload `try`, and report cleanup failures separately.
13. Agent 2.
14. R9-D01 passes; the recovery invariants still pass.
15. Retention impact for Agent 6 (privacy) is not assessed.

### Confirmations of Agent 5 and Agent 6 findings (Agent 9 adds functional reproduction only)

| Finding | Owner register | Agent 9 evidence | Status at reviewed head |
|---|---|---|---|
| Trailing "=" refused | A5 BRANCH-REVIEW | `math.test.ts` "A5 finding (arithmetic ending in "=")" (todo R9-M06) | **Open** at A3 `fd1e42a`: `parser.ts:188` "The expression ends unexpectedly" |
| Abandoned sessions exhaust capacity | A5; S6-G08 | R9-S01 | **Open** at A4 `706bbc7` |
| Lock epoch not compared | A5 (MEDIUM); S6-I01 | `activation.test.ts` "lock then unlock during generation…" (todo) | **Open** at A2 `1046a27`: `engine.ts:413-415` compares `locked` only. Reproduced end to end: the answer is delivered to the mock device after lock→unlock |
| Hints-first "Why" leak | A5 BRANCH-REVIEW | `math.test.ts` "A5 finding (hints-first)" (todo) | **Open** at A3 `fd1e42a` |

### Ambiguous requirements and observations (not defects)

| ID | Class | Observation | Evidence | Refer to |
|---|---|---|---|---|
| R9-A01 | AR | The mock `pollChanges` hands out each `ChangeEvent` once. If the export after a poll fails, the change is lost unless the orchestrator re-polls with a reset baseline. There is no at-least-once contract | `faultInjection.test.ts` "export interrupted…" | A5 (contract), A1 |
| R9-A03 | AR | SRS "easy": ease +0.15 is applied before the interval is computed and clamped afterwards, so an early review can grow by up to 2.95× the elapsed days, not 2.8× | `study.test.ts` early-review property (bound documented at 2.95) | A4 |
| R9-A04 | AR | Significant figures applied to exact integer givens ("V = 1 × 10^1 V") | `physics.test.ts` (accepted both forms) | A3 |
| R9-A05 | AR | When the AI is unavailable and there is no engine answer, the failure is reported on the PC only. Nothing appears on the tablet (ARCHITECTURE §5) | `faultInjection.test.ts` "provider unavailable…" | A5, owner |
| R9-A06 | AR | The ledger allows `delivery-pending → delivery-pending` (a retry), which the documented lifecycle does not list | `stateMachine.test.ts` exhaustive table | A5 (lifecycle contract) |
| R9-A07 | AR | `pcExamLock(until)` accepts an end time in the past (lock already expired) | probe; documented only | A2, A6 |
| R9-A08 | AR | The Punnett verification text says "4 boxes" while the square has fewer (distinct gametes) | `biology.test.ts` (cell count asserted on the square) | A3 |

### Unsupported functionality (documented, not defects)

- Unit-conversion-only questions ("Convert 72 km/h to m/s").
- Formula rearrangement ("make v the subject").
- Physics check-my-work.
- Scientific notation `1e3`.
- Mixed numbers.
- `|x|` notation.
- `log(100)` refused as a "safety limit". That is S6-F01, Agent 6's.

All are refused with a reason; tests assert the refusal (`unsupported notation is refused…`, `topics outside the formula set are refused…`).

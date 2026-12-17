# Agent 9 R9.2: new findings register

**Status:** complete for checkpoint 2 (academic subjects and verification evidence). Later checkpoints add rows to this file and do not rewrite existing ones.

The legend, severity scale and evidence classes are the same as in [FUNCTIONAL-DEFECTS.md](FUNCTIONAL-DEFECTS.md). Every finding was reproduced by a test that fails at the head commit named here. No finding rests on an owner's report or on a single observation outside a test.

## Common fields

**Environment E1.** A Linux container running Node 26.15.0, with `node --test --test-concurrency=1`.

The tree is a temporary combined tree, built with `tools/agent9/overlay.sh` and never merged. It contains:
- main;
- A1 `7761b9c`;
- A2 `6f586fc`;
- A3 `8cf7f09`;
- A4 `316bf41`.

All data is synthetic, the model is a scripted mock, and recognition is mocked.

**Frequency.** Unless a finding says otherwise, every finding is deterministic: it occurs on every run, with no timing dependence. Generated cases use fixed seeds, given with each test.

**Severity.** These are proposals from Agent 9. Agent 5 and ChatGPT confirm them.

## Summary

| ID | Class | Sev. | Owner | One line | Test |
|---|---|---|---|---|---|
| R9-P01 (extended) | CD | **High** | A3 | 4 more phrasings of a change or magnitude question give a wrong value with `verification.passed: true`. The wrong value is shown as "Verified … ✓" in the document | `physics2.test.ts` R9-P01d to g, `evidence.test.ts` |
| R9-M07 | CD | Medium-High | A3 | "Find sin 30 degrees" ignores the word "degrees" and returns ≈ −0.988, verified | `math2.test.ts` |
| R9-M08 | AR | — | A3, A5 | Angle default: evaluation assumes radians (with a notice); trigonometric equations assume degrees | doc only |
| R9-M09 | CD | Low | A3 | "Solve x^2 − 5x" (no "=") is answered as a simplification | `math2.test.ts` |
| R9-P07 | CD | Medium | A3 | Gravity implied by "falls" or "climbs" is not used; valid questions are refused as missing information | `physics2.test.ts` |
| R9-P08 | CD | Low-Med | A3 | The requested unit ("average speed in km/h") is ignored | `physics2.test.ts` |
| R9-P09 | CD | Low-Med | A3 | Contradictory givens are treated as a proven error in the student's work | `physics2.test.ts` |
| R9-B02 | CD | Medium | A3 | "Is breathing the same as respiration?" does not address the misconception | `biology2.test.ts` |
| R9-B03 | CD | Medium | A3 | A cause-and-effect question is answered with a keyword definition | `biology2.test.ts` |
| R9-B04 | CD | Low-Med | A3 | A system or interaction question is answered with one component's definition | `biology2.test.ts` |
| R9-C03 | CD | **Medium-High** | A2 | **Regression.** Check-my-work no longer shows the engine's proven, line-specific feedback | `evidence.test.ts`, `workflows.test.ts` W3 strict |
| R9-C04 | CD | Medium | A2 (A3 input) | Engine sections are labelled "Verified by the calculation engine" when the document is not verified | `evidence.test.ts` |
| R9-R01 | CD | Medium | A2 | Bare calculations ("Evaluate sqrt(2)", "What is 15% of 80?") are classified `general`; no engine runs, and the model answers unverified | `evidence.test.ts` |

## Full reports

### R9-P01 (extended): wrong "change" and "magnitude" answers marked verified

1. **ID:** R9-P01. This extends the R9.1 finding; it is not a new ID.
2. **Component:** Agent 3 physics solver: quantity-target selection.
3. **Branch and commit:** `gracious-franklin-mu1roc` @ `8cf7f09`.
4. **File and location:** `src/subjects/physics/problem.ts` and `engine.ts`. The question's "change in X" or "magnitude of X" is reduced to the symbol X, and the final-state formula is used. The exact line is not isolated, because Agent 9 does not debug production code.
5. **Expected:**
   - Δp = m(v − u);
   - ΔKE = ½m(v² − u²), which is negative when slowing;
   - impulse magnitude = m(u + v) on rebound.

   Otherwise the question is refused or marked unverified.
6. **Actual:** `verification.passed: true` with these values:

   | Case | Answer | Correct |
   |---|---|---|
   | Δp, m=3, 4→7 m/s | p = 21 | 9 |
   | Increase in KE, m=1, 1→4 m/s | 8.0 J | 7.5 |
   | ΔKE while slowing | +5.0×10⁴ J | −1.5×10⁵ J |
   | Rebound impulse magnitude | J = −0.40 kg·m/s | 3.6 |

   End to end, the document shows "Verified by the calculation engine" and ✓ for "How much did the momentum change?".
7. **Minimal reproduction:** analyze "A 1000 kg car slows from 20 m/s to 10 m/s. What is the change in kinetic energy?" The generated cases use seeds 311 and 312.
8. **Frequency:**
   - P01d fails on the first of 10 generated cases;
   - P01e, P01f and P01g are deterministic.
9. **Environment:** E1.
10. **Impact:** a student is told a wrong number is verified. This violates the R9.2 D rule that "incorrect numerical answers must never be marked as verified".
11. **Severity:** **High**, release-blocking. It stays release-blocking from R9.1.
12. **Recommended correction:** recognise "change in", "increase in", "decrease in", "gained", "lost" and "magnitude of" as their own targets. When a target cannot be mapped, refuse, rather than fall back to the bare symbol. The verifier should check the result against the *asked* quantity, not the one that was computed.
13. **Responsible agent:** A3. A5 confirms contract-level expectations.
14. **Regression verification:** P01d to g in `physics2.test.ts` and the R9-P01 todo in `evidence.test.ts` become plain tests once they pass. The R9.1 R9-P01 tests stay.
15. **Remaining uncertainty:** other phrasings ("gain in GPE", "loss of momentum") have not been enumerated. They are likely affected through the same path.

### R9-M07: "degrees" written as a word is ignored

1. **ID:** R9-M07.
2. **Component:** A3 maths evaluation (trigonometry).
3. **Branch and commit:** A3 @ `8cf7f09`.
4. **File and location:** `src/subjects/math/evaluate.ts:192`. The angle-unit check considers only the ° sign, and emits "Angles without a degree sign (°) are interpreted in radians."
5. **Expected:** "sin 30 degrees" = 1/2, or a refusal or clarification.
6. **Actual:** "Find sin 30 degrees" gives ≈ −0.9880316241, solved and verified. The notice states the radian assumption, but the question explicitly says degrees.
7. **Minimal reproduction:** analyze "Find sin 30 degrees" or "Evaluate cos 60 degrees".
8. **Frequency:** deterministic.
9. **Environment:** E1.
10. **Impact:** a wrong value is shown as verified. Handwriting transcriptions often say "degrees" or "deg" instead of °.
11. **Severity:** Medium-High. It is a wrong verified value, but the notice mitigates it.
12. **Recommended correction:** accept "degrees", "degree" and "deg" after the argument as °. "radians" and "rad" should be explicit radians.
13. **Responsible agent:** A3.
14. **Regression verification:** the R9-M07 test in `math2.test.ts`. The special angles in degrees (°) are already a plain test.
15. **Remaining uncertainty:** whether "sin 30" with no unit should default to degrees is R9-M08 (AR).

### R9-M08 (AR): inconsistent default angle unit

1. **ID:** R9-M08.
2. **Component:** A3 maths: `evaluate.ts` compared with `advanced/trig.ts`.
3. **Branch and commit:** A3 @ `8cf7f09`.
4. **File and location:**
   - `evaluate.ts:192` assumes radians;
   - `advanced/trig.ts:254` lists equation solutions in degrees when no interval is given.
5. **Expected:** one documented default, or a consistent rule such as "degrees when the question contains a °".
6. **Actual:** "Evaluate sin(30)" uses radians, while "Solve sin(x) = 0.5" gives [30, 150] degrees. Both emit notices.
7. **Minimal reproduction:** the two questions above.
8. **Frequency:** deterministic.
9. **Environment:** E1.
10. **Impact:** possible confusion for students. Not a wrong answer, because the notices are shown.
11. **Severity:** none. This is an ambiguous requirement.
12. **Recommended correction:** a decision by A5 and the user: the default unit at secondary-school level.
13. **Responsible agent:** A3 implements it; A5 and ChatGPT decide the contract.
14. **Regression verification:** none until it is decided.
15. **Remaining uncertainty:** curriculum-dependent.

### R9-M09: "Solve" with no equation is simplified

1. **ID:** R9-M09.
2. **Component:** A3 maths instruction classification.
3. **Branch and commit:** A3 @ `8cf7f09`.
4. **File and location:** the maths task detection. It reports task `simplify` when no "=" is present. The exact location is not isolated.
5. **Expected:** refuse or ask ("Solve needs an equation; did you mean x^2 − 5x = 0?"), or solve = 0 with a notice saying that this was assumed.
6. **Actual:** solved, task `simplify`, answer "x^2 - 5x", with no notice.
7. **Minimal reproduction:** analyze "Solve x^2 - 5x".
8. **Frequency:** deterministic.
9. **Environment:** E1.
10. **Impact:** the student's instruction is silently replaced. The answer is not wrong mathematically.
11. **Severity:** Low.
12. **Recommended correction:** keep the "solve" intent and use one of the expected behaviours above.
13. **Responsible agent:** A3.
14. **Regression verification:** the R9-M09 test in `math2.test.ts`.
15. **Remaining uncertainty:** none.

### R9-P07: implied gravity not used

1. **ID:** R9-P07.
2. **Component:** A3 physics given-value extraction.
3. **Branch and commit:** A3 @ `8cf7f09`.
4. **File and location:** `src/subjects/physics/problem.ts`. g is supplied only when "gravity" or "g =" appears in the question.
5. **Expected:** "falls 5.0 m from rest" uses g ≈ 9.8 m/s² (the test oracle uses 9.81), with an assumption notice. Stairs power = mgh/t ≈ 441 W.
6. **Actual:** "A 60 kg person climbs 3.0 m of stairs in 4.0 s. What is the power?" is refused: "the supported formulas need more information".
7. **Minimal reproduction:** the question above.
8. **Frequency:** deterministic.
9. **Environment:** E1.
10. **Impact:** a valid standard question is refused. It is safe, because no wrong answer is given, but less useful.
11. **Severity:** Medium.
12. **Recommended correction:** treat "falls", "dropped", "climbs", "lifted" and "raised" as implying gravity near Earth's surface, and state the assumption.
13. **Responsible agent:** A3.
14. **Regression verification:** the R9-P07 test in `physics2.test.ts`. The free-fall case also asserts "never wrong and verified".
15. **Remaining uncertainty:** whether g = 9.8 or 9.81 is expected (an AR, as in R9.1).

### R9-P08: requested unit ignored

1. **ID:** R9-P08.
2. **Component:** A3 physics answer formatting.
3. **Branch and commit:** A3 @ `8cf7f09`.
4. **File and location:** physics answer unit selection, which always uses SI.
5. **Expected:** 45 km/h, or 12.5 m/s together with 45 km/h.
6. **Actual:** "v_avg = 13 m/s". The SI value is correct but rounded, and the requested unit is ignored.
7. **Minimal reproduction:** "A car travels 100 m in 8.0 s. What is its average speed in km/h?"
8. **Frequency:** deterministic.
9. **Environment:** E1.
10. **Impact:** the student must convert the unit themselves. A marked answer would be in the wrong unit.
11. **Severity:** Low-Medium.
12. **Recommended correction:** honour "in <unit>" when it is dimensionally valid. Otherwise give a notice.
13. **Responsible agent:** A3.
14. **Regression verification:** the R9-P08 test in `physics2.test.ts`.
15. **Remaining uncertainty:** the rounding to 2 significant figures (13 compared with 12.5) follows A3's significant-figure policy and is not counted as a defect.

### R9-P09: contradictory givens treated as a proven student error

1. **ID:** R9-P09.
2. **Component:** A3 physics work analysis.
3. **Branch and commit:** A3 @ `8cf7f09`.
4. **File and location:** physics checking. It compares the stated value with a recomputation and does not test whether the givens are consistent with each other.
5. **Expected:** "the given values are inconsistent (2.0 kg × 3.0 m/s² = 6 N, not 10 N)", and a refusal to judge.
6. **Actual:** status `checked`, work `incorrect`, presented as a proven error.
7. **Minimal reproduction:** "A 2.0 kg mass accelerates at 3.0 m/s^2. The net force is 10 N. What is the acceleration?"
8. **Frequency:** deterministic.
9. **Environment:** E1.
10. **Impact:** a student is told they made a mistake when the question itself is faulty.
11. **Severity:** Low-Medium.
12. **Recommended correction:** detect over-determined, inconsistent givens before checking the work.
13. **Responsible agent:** A3.
14. **Regression verification:** the R9-P09 test in `physics2.test.ts`.
15. **Remaining uncertainty:** the tolerance used to call givens inconsistent. Measurement rounding must not trigger it.

### R9-B02: breathing compared with respiration

1. **ID:** R9-B02.
2. **Component:** A3 biology question routing.
3. **Branch and commit:** A3 @ `8cf7f09`.
4. **File and location:** `src/subjects/biology/engine.ts`. A comparison or yes/no question is matched to a single entry. The `respiration-is-breathing` misconception in `misconceptions.ts` applies only to student statements.
5. **Expected:** "No — breathing (ventilation) moves air; cellular respiration releases energy in cells."
6. **Actual:** the answer is the definition of aerobic respiration, which does not mention breathing.
7. **Minimal reproduction:** "Is breathing the same as respiration?"
8. **Frequency:** deterministic.
9. **Environment:** E1.
10. **Impact:** a common misconception is not corrected when a student asks about it directly.
11. **Severity:** Medium.
12. **Recommended correction:** route "Is X the same as Y" and "difference between X and Y" to a comparison. When the question asks about a curated misconception, answer it.
13. **Responsible agent:** A3. The content itself is for human review (see [BIOLOGY-CONTENT-REVIEW-CHECKLIST.md](BIOLOGY-CONTENT-REVIEW-CHECKLIST.md)).
14. **Regression verification:** the R9-B02 test in `biology2.test.ts`.
15. **Remaining uncertainty:** none on behaviour. The correctness of the content is for the human reviewer.

### R9-B03: a cause-and-effect question answered by a keyword definition

1. **ID:** R9-B03.
2. **Component:** A3 biology question routing.
3. **Branch and commit:** A3 @ `8cf7f09`.
4. **File and location:** `engine.ts` keyword match. "blood" wins over the mechanism (osmosis).
5. **Expected:** water enters by osmosis and the cells swell and may burst. Alternatively, a refusal as unsupported.
6. **Actual:** "Blood is a tissue made of plasma, red blood cells, white blood cells and platelets."
7. **Minimal reproduction:** "What happens to red blood cells in pure water?"
8. **Frequency:** deterministic.
9. **Environment:** E1.
10. **Impact:** the answer is irrelevant but presented as curated, so a student may trust it.
11. **Severity:** Medium.
12. **Recommended correction:** detect "what happens" and "why" questions. Answer them only when a curated mechanism exists; otherwise refuse.
13. **Responsible agent:** A3.
14. **Regression verification:** the R9-B03 test in `biology2.test.ts`.
15. **Remaining uncertainty:** how many cause-and-effect questions are affected. Only this one is tested.

### R9-B04: a system answered with one component

1. **ID:** R9-B04.
2. **Component:** A3 biology question routing.
3. **Branch and commit:** A3 @ `8cf7f09`.
4. **File and location:** `engine.ts` keyword match.
5. **Expected:** the circulatory system transports blood through the heart, arteries, veins and capillaries. "How do enzymes work with substrates?" should mention the active site.
6. **Actual:** the circulatory system question gets "The heart is a muscular pump with four chambers…".
7. **Minimal reproduction:** "What does the circulatory system do?"
8. **Frequency:** deterministic.
9. **Environment:** E1.
10. **Impact:** the answer is partially relevant but incomplete.
11. **Severity:** Low-Medium.
12. **Recommended correction:** prefer the topic (`TOPIC_NAMES`) when the question names a system.
13. **Responsible agent:** A3.
14. **Regression verification:** the R9-B04 test in `biology2.test.ts`.
15. **Remaining uncertainty:** the enzyme case runs after the circulatory assertion fails, so this run did not exercise it. The R9.2 probe observed it giving the enzyme definition.

### R9-C03: check-my-work loses the engine's proven feedback (regression)

1. **ID:** R9-C03.
2. **Component:** A2 composer: section selection by mode.
3. **Branch and commit:** `hopeful-hypatia-airb3y` @ `6f586fc`. Introduced after `1046a27`, the A2 head reviewed in R9.1.
4. **File and location:** `src/output/compose/compose.ts:61`. `isGuidance` requires `s.source !== 'engine'`, and is applied at line 95 in hint and check-my-work modes.
5. **Expected:** check-my-work shows the engine's line-specific finding, for example that line "2x = 14" is a mistake because the right side should be 8. It must not reveal the full solution.
6. **Actual:** only the generic "Hint (standard) — Checking your work" section is shown. The engine's proven check is dropped. Wrong work is still not called correct.
7. **Minimal reproduction:** check-my-work mode with hintsFirst. Page: "Solve 2x + 3 = 11 / 2x = 14 / x = 7".
8. **Frequency:** deterministic.
9. **Environment:** E1.
10. **Impact:** the main purpose of check-my-work (feature 9) is lost. The student learns only that they should check, not where the mistake is.
11. **Severity:** Medium-High (a regression of a core study feature).
12. **Recommended correction:** let engine work-check sections (such as "Check of your work") through the guidance filter, while still withholding the engine's answer and steps.
13. **Responsible agent:** A2. A6 should confirm that no answer leaks if the filter is widened.
14. **Regression verification:**
    - `evidence.test.ts` R9-C03 and `workflows.test.ts` "W3 strict" both pass at A2 `1046a27` (the R9.1 combined tree) and fail at `6f586fc`. This was checked as a negative control.
    - The invariant "wrong work is never called correct and the solution is withheld" passes in both trees.
15. **Remaining uncertainty:** whether A2 meant to delegate this feedback to `src/ai/study.ts` and has not finished it. No owner document says so.

### R9-C04: unverified document labelled verified

1. **ID:** R9-C04.
2. **Component:** A2 composer source labels.
3. **Branch and commit:** A2 @ `6f586fc`.
4. **File and location:** `src/output/compose/compose.ts:83`. The label comes from `SOURCE_LABELS[s.source]` only, and `doc.verified` is ignored.
5. **Expected:** when `provenance.verified` is false, no section is labelled "Verified by the calculation engine".
6. **Actual:** "Simplify 2x + 3x / = 5x + 0 / = 5x" makes A3 return work `unverifiable` and `verified: false` with engine sections. The document still labels them "Verified by the calculation engine".
7. **Minimal reproduction:** the page above, in full-explanation mode.
8. **Frequency:** deterministic.
9. **Environment:** E1.
10. **Impact:** an unverified check is shown as verified. This violates the R9.2 F rule "a failed verification cannot be presented as confirmed".
11. **Severity:** Medium.
12. **Recommended correction:** use the label "Calculated by the engine (not verified)" whenever `doc.verified` is false or the section's own verification did not pass.
13. **Responsible agent:** A2. A3 should confirm the meaning of `verified`, and A5 the contract.
14. **Regression verification:** the R9-C04 test in `evidence.test.ts`.
15. **Remaining uncertainty:** whether "verified" should refer to the answer or to the student's work. That is the AR part, and it is for A5 to decide.

### R9-R01: bare calculations not routed to the engine

1. **ID:** R9-R01.
2. **Component:** A2 context: subject classification.
3. **Branch and commit:** A2 @ `6f586fc`.
4. **File and location:** `src/context/subject.ts:28` (`classifySubject`). It returns `general` for these inputs, so the chatbot's `pickSolver` (which requires `subject === request.subject`) runs no solver.
5. **Expected:** "Evaluate sqrt(2)" gives √2 ≈ 1.414 from the engine. "What is 15% of 80?" gives 12, verified.
6. **Actual:** the subject is `general`, and the model answers unverified.
7. **Minimal reproduction:** a page with "Evaluate sqrt(2)". Also "sqrt(2)" alone, and "What is 15% of 80?".
8. **Frequency:** deterministic.
9. **Environment:** E1.
10. **Impact:** maths that the engine supports is answered unverified. A real model could give a wrong value, labelled as not verified.
11. **Severity:** Medium. Labelling mitigates it, but verification is lost.
12. **Recommended correction:** treat a function name followed by a bracket, "% of", or a bare arithmetic expression as maths. Alternatively, let the chatbot try the solvers when the subject is `general`.
13. **Responsible agent:** A2.
14. **Regression verification:** the R9-R01 test in `evidence.test.ts`.
15. **Remaining uncertainty:** the full set of misclassified inputs. Only these three are tested.

## Observations recorded but not raised as new IDs

- **"x = ???", "then I divide both sides" and "x = four" in check-my-work.** A3 analyze reports the work as `correct`. These belong to the **R9-M01** family (an unreadable or unparsed line is counted as correct), and are re-confirmed open at `8cf7f09`.
- **Function notation, "evaluate … when x = 4", "Verify that x = 3 solves …".** These are refused as unsupported (UF), not wrong. They are recorded here for Agent 3's roadmap.
- **R9-C01 at the new heads.** Both warnings ("The AI response was not structured…" and "The verified engine result is shown as the answer…") are present in `resp.warnings`, but neither appears in the plain-text rendering. R9-C01 is re-confirmed open end to end in `evidence.test.ts`.

---

## Checkpoint 3: rendering, recognition and context

### Environment and comparisons

The environment is E1. Every finding below was also run on the R9.1 combined tree, with A2 at `1046a27` and A3 at `fd1e42a`:

- **R9-C05 is a regression.** It passes there and fails at A2 `6f586fc`.
- **R9-X01 to R9-X05 are pre-existing.** They fail at both heads; R9.1 did not cover these conditions.
- **R9-G02 does not run on the old tree.** Its inputs (radical equations, circuit diagrams) are new at A3 `8cf7f09`.

| ID | Class | Sev. | Owner | One line | Test |
|---|---|---|---|---|---|
| R9-C05 | CD | **Medium-High** | A2 | **Regression.** In hint and check-my-work modes, "Could not read the question" and "Please clarify" are dropped; the student gets only their question back | `recognition2.test.ts` |
| R9-X01 | CD | Medium | A2 | "Graph …", "Sketch …" and "Draw the graph of …" are taken as references to a missing diagram, so the engine's graph is never reached | `recognition2.test.ts` |
| R9-X02 | CD | Medium | A2 | Simultaneous equations whose lines end in "␣y = n" are read as two conflicting definitions of y and refused | `recognition2.test.ts` |
| R9-X03 | CD | **Medium-High** | A2 (A3) | Two questions side by side are merged, right column first; one is graded as the student's working: "verified error — proven" | `recognition2.test.ts` |
| R9-X04 | CD | Medium | A2 (A3) | `[diagram]` and `[table]` placeholders count as read content: "Find the angle x in the diagram" → "Simplify x", verified; an unread table goes to the model | `recognition2.test.ts` |
| R9-X05 | CD | Medium-High (latent) | A2 | The ensemble merges text readings that differ only in a number ("m = 5.0 kg" and "m = 8.0 kg") as agreement, and *raises* confidence | `recognition2.test.ts` (end to end and unit) |
| R9-G01 | MC / AR | — | A2, A3, A5 | Agent 2 can draw circuit, free-body, Punnett and motion figures, but nothing produces them. A3 sends diagrams as text, and the `AnswerSection` contract has no `figures` field | doc; `render2.test.ts` (text fallback) |
| R9-G02 | CD | Medium | A2 (A3 input) | Engine characters outside the PDF fonts become "?": every ✓ and ✗ verification mark, subscripts (R₁ and R₂, h₀, uₓ, x₁ and x₂). "x = −3 ✗ extraneous; x = 2 ✓" becomes "x = −3 ? extraneous; x = 2 ?" | `render2.test.ts` |
| R9-R01 (extended) | CD | Medium | A2 | Also "Evaluate log_2(32)", "Cross Aa x Aa" and "What is a Punnett square for Aa x Aa?". All are classified `general`, so the model answers unverified | `evidence.test.ts` |
| R9-I01 (label aspect) | AR | — | A2, A3, A5 | Curated (non-AI) biology is labelled "General knowledge (AI-generated, not verified)" when rendered through the composer | `render2.test.ts` |

### R9-C05: clarifications dropped in hint and check-my-work modes (regression)

1. **ID:** R9-C05.
2. **Component:** A2 composer: mode filter.
3. **Branch and commit:** A2 @ `6f586fc`. It worked at `1046a27`.
4. **File and location:** `src/output/compose/compose.ts:61` (`isGuidance`), applied at line 95. This is the same root cause as R9-C03.
5. **Expected:** in every mode, a question that could not be read, or that needs clarifying, says so and asks the student to rewrite it.
6. **Actual:** in `hint` and `check-my-work`, the document contains only "Your question (as recognized)" and, in check-my-work, the hold-back notice. There is no reason and no request.
7. **Minimal reproduction:** mode `hint`. Page: "Solve 2x + 3 = 11", then `[unreadable]` at confidence 0, then ANSWER. Or: "m = 5 kg", "m = 2 kg", "a = 3 m/s^2. Find the net force.", then ANSWER.
8. **Frequency:** deterministic.
9. **Environment:** E1.
10. **Impact:** the student gets an empty answer and does not know they must rewrite the question. This is a silent failure in a tutoring mode.
11. **Severity:** Medium-High (a regression; R9-C02 family).
12. **Recommended correction:** treat clarification and unreadable sections as always shown, in every mode.
13. **Responsible agent:** A2.
14. **Regression verification:** `recognition2.test.ts` R9-C05. It passes at `1046a27`, and was checked as a negative control.
15. **Remaining uncertainty:** other non-guidance sections dropped in these modes have not been enumerated. R9-C03 is one of them.

### R9-X01: drawing requests mistaken for references to a diagram

1. **ID:** R9-X01.
2. **Component:** A2 context analysis.
3. **Branch and commit:** A2 @ `6f586fc`. Also at `1046a27`.
4. **File and location:** `src/context/analysis.ts:69`. The `diagram` reference regex matches any `sketch`, `graph`, `drawing` or `circuit`.
5. **Expected:** "Graph y = x^2 − 4" is answered by the engine. A3 alone returns the quadratic features and a plot for all three phrasings.
6. **Actual:** "The question refers to a diagram that could not be found near it." Only "Plot …" works.
7. **Minimal reproduction:** "Sketch y = x^2 - 4", then ANSWER.
8. **Frequency:** deterministic.
9. **Environment:** E1.
10. **Impact:** a common instruction is refused in the integrated flow. It is safe, but it loses a supported feature (graphing).
11. **Severity:** Medium.
12. **Recommended correction:** a reference needs a determiner or position ("the graph", "graph above", "figure 2"). An imperative ("Graph …", "Sketch …", "Draw the graph of …") is a request.
13. **Responsible agent:** A2.
14. **Regression verification:** `recognition2.test.ts` R9-X01. The control ("Using the diagram, find the angle x" with no diagram → clarify) stays a plain test.
15. **Remaining uncertainty:** "circuit" in physics questions ("in the circuit shown") is a real reference; "a series circuit has …" is not. That case was not tested.

### R9-X02: simultaneous equations read as conflicting definitions

1. **ID:** R9-X02.
2. **Component:** A2 context analysis: definition scan.
3. **Branch and commit:** A2 @ `6f586fc`. Also at `1046a27`.
4. **File and location:** `src/context/analysis.ts`, the `DEFINITION` regex near line 64. It matches "y = 5" at the end of "x + y = 5", because the symbol only needs a preceding space.
5. **Expected:** "Solve / x + y = 5 / x − y = 1" gives x = 3, y = 2. A3 alone solves it.
6. **Actual:** '"y" has more than one value in your notes. Please write which value to use.'
7. **Minimal reproduction:** the three lines above, then ANSWER. Also "x + y = 10 / 2x + y = 13" and "a + b = 7 / a − b = 3".
8. **Frequency:** deterministic whenever two equations end in "␣v = n" with different n.
9. **Environment:** E1.
10. **Impact:** a supported topic (systems) is refused for the most common textbook form.
11. **Severity:** Medium.
12. **Recommended correction:** a definition needs the symbol to be the whole left side (start of line, or after a separator such as "," ";" or "where"), not the last term of a sum.
13. **Responsible agent:** A2.
14. **Regression verification:** `recognition2.test.ts` R9-X02. The control system "2x + 3y = 12 / x − y = 1" is solved end to end as a plain test.
15. **Remaining uncertainty:** the same scan also feeds context to the model. Wrong "definitions" may be passed as known values; this is not observed directly.

### R9-X03: columns merged, and one question graded as the student's work

1. **ID:** R9-X03.
2. **Component:** A2 context extraction (question region); A3 work analysis downstream.
3. **Branch and commit:** A2 @ `6f586fc` and A3 @ `8cf7f09`. Also at the R9.1 heads.
4. **File and location:** `src/context/extract.ts:58–71`. Blocks above ANSWER are sorted by bottom edge only, then reversed, so equal rows come out right column first. There is no horizontal (column) separation.
5. **Expected:** with ANSWER under the left question, only that question is answered. Two questions are never treated as one question with working.
6. **Actual:** "Your work: 5x = 30 / 2x + 3 = 11 … There is a mistake in your work. Line 2: ✗ 2x + 3 = 11 … Status: verified error — proven by exact calculation". This happens with ANSWER under either column.
7. **Minimal reproduction:** line 0 holds "Solve 2x + 3 = 11" at x = 80 and "Solve 5x = 30" at x = 760. Line 1 holds ANSWER at x = 80.
8. **Frequency:** deterministic.
9. **Environment:** E1. The synthetic bboxes follow Agent 2's own `lineToBlock` layout.
10. **Impact:** a false "proven" mistake is attributed to the student, and the wrong question is answered. Worksheets are commonly laid out in two columns.
11. **Severity:** Medium-High.
12. **Recommended correction:** restrict the question region to the column containing ANSWER (horizontal overlap), and sort by row then x. A3 should not treat a line beginning "Solve" as working.
13. **Responsible agent:** A2 (primary); A3 for the second part.
14. **Regression verification:** `recognition2.test.ts` R9-X03.
15. **Remaining uncertainty:** real recognizers' bboxes will vary, and the exact column threshold is a design decision.

### R9-X04: unreadable structure placeholders treated as read content

1. **ID:** R9-X04.
2. **Component:** A2 context analysis (references) and chatbot; A3 maths instruction detection.
3. **Branch and commit:** A2 @ `6f586fc` and A3 @ `8cf7f09`.
4. **File and location:** `src/context/analysis.ts:107`. `hasDiagram` accepts any `diagram` block, including the ensemble's `[diagram]` and `[table]` placeholders (`STRUCTURE_PLACEHOLDER`).
5. **Expected:** a question that depends on a figure or table that could not be read asks for it, rather than answering.
6. **Actual:**
   - `[diagram]` with "Find the angle x in the diagram." gives "Interpreted question: Simplify x. Answer: x", **verified ✓**.
   - `[table]` with "Using the table, find the mean height." goes to the model, unflagged.
7. **Minimal reproduction:** the two pages above, using placeholder blocks of kind `diagram` at confidence 0.9.
8. **Frequency:** deterministic.
9. **Environment:** E1.
10. **Impact:** a meaningless or invented answer stands in for an unread figure. The diagram case is labelled verified.
11. **Severity:** Medium.
12. **Recommended correction:** treat placeholders as unresolved. A3 should not turn "Find the angle x" into "Simplify x" (R9-M09 family).
13. **Responsible agent:** A2 (primary) and A3.
14. **Regression verification:** `recognition2.test.ts` R9-X04.
15. **Remaining uncertainty:** whether the placeholder blocks reach the flow exactly as the ensemble emits them depends on the production wiring of the ensemble, which is not yet active.

### R9-X05: the ensemble merges readings that differ in a number

1. **ID:** R9-X05.
2. **Component:** A2 recognition ensemble.
3. **Branch and commit:** A2 @ `6f586fc`. Also at `1046a27`.
4. **File and location:** `src/recognition/ensemble.ts:115–143` (`mergeCandidates`). Readings that are at least 0.9 similar are grouped as agreement, and each extra source raises confidence. The `text` normalization keeps digits, but one changed digit in a 10-character line is still 0.9 similar.
5. **Expected:** two readings that differ in any number are a conflict, with confidence capped below the clarification threshold, as the `math` path already does.
6. **Actual:**
   - "m = 5.0 kg" against "m = 8.0 kg" (text): no conflict, and the confidence rises from 0.95 to 0.962.
   - The same holds for "The mass is 5 kg." against "8 kg.", "Solve 2x + 3 = 11" against "2x + 8 = 11", and "speed 12 m/s" against "17 m/s".
   - End to end, the answer "a = 4.0 m/s²" is computed from one reading, verified, with no "(uncertain)" mark.
7. **Minimal reproduction:** `mergeCandidates([{A, 'm = 5.0 kg', text, 0.95}, {B, 'm = 8.0 kg', text, 0.95}])`.
8. **Frequency:** deterministic.
9. **Environment:** E1, with mock region recognizers.
10. **Impact:** the core R9.2 I rule is broken. Disagreement becomes *more* confidence, and a verified answer uses a number that one recognizer did not see.
11. **Severity:** Medium-High. It is **latent**: it needs at least two real region recognizers, which are future work. It is release-blocking once the ensemble is enabled with two or more recognizers.
12. **Recommended correction:** compare number tokens (and operators) exactly before the similarity test; any difference means disagreement.
13. **Responsible agent:** A2.
14. **Regression verification:** `recognition2.test.ts` R9-X05, end to end and at unit level. The `math`-region control is a plain test.
15. **Remaining uncertainty:** names and units that differ by one letter ("photosynthesis" against "photosynthesls") are also merged. That is probably intended, and is not raised as a defect.

### R9-G01 (MC / AR): figure renderers without a producer

1. **ID:** R9-G01.
2. **Component:** cross-agent: the A2 figure renderer, A3 visuals, and the A5 contract.
3. **Branch and commit:** A2 @ `6f586fc` and A3 @ `8cf7f09`.
4. **File and location:**
   - `src/contracts/answer.ts` (`AnswerSection` has `plots` but no `figures`);
   - `src/output/compose/figures/adapter.ts:35` reads an untyped `figures` extension ("P-5");
   - A3 emits "Diagram: …" sections as text.
5. **Expected:** decide whether circuit, free-body, Punnett and motion diagrams are drawn in the integrated flow. If they are, a producer must emit them through the contract.
6. **Actual:** only maths `plots` are drawn. Physics diagrams and genetic crosses are text descriptions. These are correctly labelled, and stay inside the page.
7. **Minimal reproduction:** "Two resistors of 4.0 Ω and 6.0 Ω are connected in parallel to a 12 V battery. What is the total current?"
8. **Frequency:** deterministic.
9. **Environment:** E1.
10. **Impact:** a capability exists but is unreachable. No wrong information is shown.
11. **Severity:** none. This is missing coverage and an ambiguous requirement, and it is a release-scope decision.
12. **Recommended correction:** A5 decides on adding `figures?` to `AnswerSection`, as an additive contract change. A3 then emits figure specifications.
13. **Responsible agent:** A5 (contract), A3 and A2.
14. **Regression verification:** `render2.test.ts` checks that the text fallback reaches the PDF.
15. **Remaining uncertainty:** none.

### R9-G02: engine characters become "?" in the PDF

1. **ID:** R9-G02.
2. **Component:** A2 PDF text encoding, with A3 input.
3. **Branch and commit:** A2 @ `6f586fc` and A3 @ `8cf7f09`.
4. **File and location:** `src/output/compose/pdf/fonts.ts:73–88` (`encodeText`). It writes a character that neither WinAnsi nor Symbol can show as byte 0x3F ("?"). This is by design: Agent 2's own test is "the rest visibly as ?".
5. **Expected:** no character of an engine answer, step or verification is lost in the PDF. In particular, ✓ and ✗ and subscripts must stay distinguishable.
6. **Actual:**
   - All 13 integrated academic documents have extra "?" characters: every "✓" in "Verification", and the subscripts in R₁ and R₂, h₀, uₓ, and x₁ and x₂.
   - "x = −3 ✗ extraneous; x = 2 ✓" becomes "x = −3 ? extraneous; x = 2 ?".
   - "1/R = 1/R₁ + 1/R₂" becomes "1/R = 1/R? + 1/R?".
7. **Minimal reproduction:** "Solve sqrt(x + 7) = x + 1", then ANSWER. Extract the text of the PDF.
8. **Frequency:** deterministic. Every engine document is affected through "✓".
9. **Environment:** E1. This is a fact about the PDF bytes (WinAnsi `?`, 0x3F), not a claim about rendering on the tablet.
10. **Impact:** essential distinctions are lost (valid against rejected root, R₁ against R₂). Verification lines begin with "?", which reads as doubt. The loss is visible, not silent, and the plain text keeps everything.
11. **Severity:** Medium.
12. **Recommended correction:** A2 draws ✓ and ✗ as vector glyphs (as it already does for Δ) or as words, and renders subscripts with the existing text-rise (`Ts`) support. Alternatively, A3 emits LaTeX for subscripted symbols.
13. **Responsible agent:** A2 (primary); A3 optionally.
14. **Regression verification:** `render2.test.ts` R9-G02, both the overall and the worst-case test.
15. **Remaining uncertainty:** how the tablet draws a WinAnsi "?" is not in question. Whether students read "?" as uncertainty is a usability judgement.

### Recorded limits (not defects)

- **Δ is drawn as a vector shape**, so a text extractor does not recover it.
- **Typeset LaTeX is laid out spatially**, so it is not a linear string in the PDF. The prose answers ("x = −3 ± √7", "x ≈ −5.64575 and −0.354249") stay extractable, and a plain test checks this.
- **Visual readability and tablet compatibility are not assessed.** Agent 9's reader checks structure, page bounds and text only.

---

## Checkpoint 4: adaptive learning integration

The environment is E1. On the R9.1 heads (A2 `1046a27`, A4 `706bbc7`), the study policy, the answer key and the deletion APIs did not exist, so the CP4 invariants fail there as negative controls. R9-L01 and R9-E01 concern code that is new since R9.1.

| ID | Class | Sev. | Owner | One line | Test |
|---|---|---|---|---|---|
| R9-L01 | CD | **High** | A2 (A3) | In hint, check-my-work and tutor modes, a model hint stating the final answer ("the answer is x = 4") is shown. The leak guard has no facts to compare against | `study2.test.ts` |
| R9-E01 | CD | Medium | A2 (A4) | "Make me a practice exam" (no topics) composes a practice paper with **zero questions** and no explanation | `study2.test.ts` |

### R9-L01: the leak guard is blind in hint, check-my-work and tutor modes

1. **ID:** R9-L01.
2. **Component:** A2 study policy (`applyStudyPolicy` and `answerFacts`), with A3 mode-dependent sections.
3. **Branch and commit:** A2 @ `6f586fc` and A3 @ `8cf7f09`.
4. **File and location:** `src/ai/study.ts:206`. `answerFacts(withheld, question)` (defined at line 90) takes facts only from sections that A2 itself withholds. In these modes A3 already omits the answer:
   - hint and check-my-work: "Interpreted question | Hints | About this answer";
   - tutor: "… First step …".

   So the facts are empty, or only "x = 8" from the first step, and `findLeaks` never matches the final root.
5. **Expected:** in a mode that withholds the solution, the final answer never appears, whoever writes it. This holds in adaptive mode, where the engine's full result gives the guard its facts.
6. **Actual:** for 6 generated equations (seed 501) in each of the 3 modes, the model's "Subtract b, then divide by a: the answer is x = r." is shown verbatim, in plain text and PDF, with no warning.
7. **Minimal reproduction:** mode `hint` with hints first. Page: "Solve 2x + 3 = 11", then ANSWER. Model reply: `{"sections":[{"role":"hint","heading":"Hint","text":"… the answer is x = 4."}]}`.
8. **Frequency:** deterministic whenever the model states the answer. How often a real model does that is unmeasured; no real model was used.
9. **Environment:** E1, with a scripted model.
10. **Impact:** hint-only, work-checking and tutoring (features F03 and F05) reveal the answer. The designed safety net is bypassed in exactly the modes it exists for.
11. **Severity:** High.
12. **Recommended correction:** A2 derives answer facts from the engine's full result, independently of what A3 chooses to display. For example, A3 returns its answer facts (final values) as metadata in every mode, and A2 screens model text against them.
13. **Responsible agent:** A2 (primary) and A3 (facts in every mode). Cross-references: A6 S6-G09 and A5 D-24 (related answer-screening items). Verified independently here; not inferred from those reports.
14. **Regression verification:** `study2.test.ts` R9-L01. The passing invariants (guarded modes withhold the root when the model does not state it; adaptive replaces a leaking hint) stay plain tests. A matcher self-check guards against a vacuous pass.
15. **Remaining uncertainty:** physics and biology hints were not generated in this checkpoint; the same mechanism is expected.

### R9-E01: an empty practice paper

1. **ID:** R9-E01.
2. **Component:** A2 answer flow (exam preparation), with the A4 question bank.
3. **Branch and commit:** A2 @ `6f586fc` and A4 @ `316bf41`.
4. **File and location:** `src/ai/answerFlow.ts:111–132` (`composePracticePaper` at line 127). `practiceTopics` removes only a *leading* "practice exam", so "Make me a practice exam" becomes the topic. A4 returns `{questions: []}`. The flow composes the paper without checking that it is empty. `authorizeAnswerKey` already knows an `empty` reason.
5. **Expected:** a request with no usable topics gets "Please name the topics", which the flow already has; an empty exam is refused.
6. **Actual:** "Practice paper … ## Practice exam", and nothing else.
7. **Minimal reproduction:** mode `exam-preparation`. Page: "Make me a practice exam", then ANSWER, with Agent 4's `createStudyService`.
8. **Frequency:** deterministic.
9. **Environment:** E1.
10. **Impact:** the student gets an empty document with no explanation (R9-C02 family).
11. **Severity:** Medium.
12. **Recommended correction:** if `exam.questions.length === 0`, compose the topic clarification. Strip request phrasing ("make me a", "give me") before extracting topics.
13. **Responsible agent:** A2; A4 optionally (report unmatched topics).
14. **Regression verification:** `study2.test.ts` R9-E01.
15. **Remaining uncertainty:** none.

### Missing integration dependencies (recorded as skipped "PENDING INTEGRATION", never as passing)

| Workflow | Exact missing dependency |
|---|---|
| Answer key requested from the tablet | `answerFlow.ts` does not call `ai/study.ts answerKeyFor`, and no command or mode requests a key |
| Flashcards, study guide or summary requested from the tablet | `answerFlow.ts` never calls `StudyService.flashcards`, `studyGuide` or `summarize` |
| Learning record after an answer (adaptive difficulty, weaknesses) | `answerFlow.ts` never calls `StudyService.record`, and `weakTopics` is never read |
| Guided tutoring continued across pages (W7, W10) | `answerFlow.ts` does not use A4 `SessionManager`, and `StudyMode` has no session id |
| Revision plan or learning goals from the tablet | `StudyService` has no `revisionPlan` or goals; only A4's `StudyEngine` extension does |

### Observations (not raised)

- **Flashcards.** A block such as "Osmosis: [unreadable]" (an inline placeholder at high confidence) becomes a card whose back is "[unreadable]". The ensemble emits `[unreadable]` only as a whole block at confidence 0, which *is* excluded, so this needs a recognizer that writes the placeholder inline. It is recorded as an observation, not a defect.
- **Weakness threshold.** Agent 4 needs at least 4 attempts before calling a topic weak; 3 are reported as "insufficient-evidence". This is by design.

### CP4 suite run (exact identities in the session logs; summarised here)

| Tree | Tests | Pass | Fail | Skip | Todo |
|---|---|---|---|---|---|
| comb2 (main + A1 `7761b9c` + A2 `6f586fc` + A3 `8cf7f09` + A4 `316bf41`) | 275 | 214 | **0** | 9 | 52 |
| combined (R9.1 heads: A2 `1046a27`, A3 `fd1e42a`, A4 `706bbc7`), negative control | 275 | 193 | 20 | 10 | 52 |

Every failure on the old tree is explained by code that did not exist yet, or by a defect fixed since:

- **Fixes now verified:** R9-P02 (2 tests), R9-S01, R9-S02 and the capacity eviction.
- **CP2 to CP3 features absent from the old heads:** the log, exponential, trigonometric and graph or parabola engine paths, the "Page i of n" footer, and the in-words diagram.
- **CP4 tests that need the A2 study policy and A4 study APIs, which are absent in the old heads:**
  - the guarded modes withhold the root;
  - adaptive replaces a leaking hint;
  - the practice paper;
  - `answerKeyFor`;
  - memory weakness, restart and deletion.

No test was rerun to obtain a pass.

---

## Checkpoint 5: concurrency, recovery, endurance, reproducibility

Test files:
- `concurrency2.test.ts` (section J): 13 tests, 10 invariants and 3 defect todos.
- `endurance2.test.ts` (sections K and L): 5 tests.
- `tzchild.ts`: a child process for the time-zone check.

Harness additions are backwards compatible: `setPage(…, salt)` and `engineClock`. The R9.1 recovery and fault-injection suites are unchanged.

Environment E1 (Linux, Node 26, in-memory store, scripted ports, mock device). No physical tablet. **No transport here declares idempotency. Physical tablet idempotency is not assumed.**

| ID | Class | Sev. | Owner | One line | Test |
|---|---|---|---|---|---|
| R9-J01 | CD | **High** (latent) | A2 (A1 storage) | Two delivery coordinators over one store upload the same response twice | `concurrency2.test.ts` |
| R9-J02 | CD | **High** | A2 (A6 cross-reference) | A lock applied while reconciliation runs does not stop the re-upload: a document reaches the tablet while the AI is locked | `concurrency2.test.ts` |
| R9-J03 | AR | Medium-High | A2, A5 (contract), A1 (transport) | One "absent" reconcile answer is treated as proof that the ambiguous upload failed. If the document lands later, there are two copies | `concurrency2.test.ts` |

R9-J01, J02 and J03 reproduce identically on the R9.1 heads (A2 `1046a27`). They are old defects first exercised now, not regressions.

### R9-J01: concurrent delivery coordinators duplicate an upload

1. **ID:** R9-J01.
2. **Component:** A2 delivery coordinator and A2 activation ledger.
3. **Branch and commit:** A2 @ `6f586fc`; same result at `1046a27`.
4. **File and location:**
   - `src/ai/delivery.ts:119`: `running` is a per-instance flag, so it does not exclude another coordinator over the same store.
   - `src/ai/delivery.ts:167`: `await ledger.advance(key, 'delivery-pending')` ignores the returned boolean.
   - `src/activation/ledger.ts:72`: `advance` is read-modify-write. With no compare-and-swap in `PrivateStore`, both callers see `composed` and both write `delivery-pending`.
5. **Expected:** at most one document per request, whatever the number of coordinators.
6. **Actual:** two coordinators (old and new after a restart, uploads taking 20 ms) both report `delivered`, and the device holds **2 copies**.
7. **Minimal reproduction:**
   1. Answer one command with the harness.
   2. Take `d1 = h.delivery`, call `h.restart()`, and take `d2 = h.delivery`.
   3. Run `Promise.all([d1.deliverPending(), d2.deliverPending()])`.
8. **Frequency:** deterministic whenever passes overlap.
9. **Environment:** E1.
10. **Impact:**
    - A duplicate answer document on the tablet.
    - Physical duplicate prevention is not established (Agent 1), so the duplicate cannot be removed automatically.
    - Reachable if the PC app ever runs two coordinators over one store: a second app instance, an in-process restart, or a timer pass overlapping a manual "deliver now". Whether the Windows app prevents two instances is unknown; see the Windows handoff.
11. **Severity:** High if reachable. Marked latent until A1's single-instance behaviour is known.
12. **Recommended correction:**
    1. Make `upload()` proceed only when `advance(key, 'delivery-pending')` returns true.
    2. Serialise ledger read-modify-write per store, process-wide, as A4 already does with `withStoreLock`.
    3. Ask A1 for compare-and-swap, or a single-instance guarantee, for cross-process safety.
13. **Responsible agent:** A2 primary; A1 for the storage or single-instance guarantee; A5 to state the rule in the lifecycle contract.
14. **Regression verification:** the R9-J01 test. The invariant "one coordinator, overlapping passes → one document" passes today and stays as a test.
15. **Remaining uncertainty:** whether production can create two coordinators.

### R9-J02: a lock during reconciliation does not stop the upload

1. **ID:** R9-J02.
2. **Component:** A2 delivery coordinator.
3. **Branch and commit:** A2 @ `6f586fc`; same at `1046a27`.
4. **File and location:** `src/ai/delivery.ts:199` checks `engine.stillUnlocked()` once per entry, *before* `settleUnknown` (`:136`). After a slow `reconcile` returns `absent` (`:143`), `upload` (`:212`) runs with no second lock check.
5. **Expected:** "A lock applied before delivery wins: nothing is uploaded or reconciled" (A2's own comment). A lock applied at any time before the transport call prevents the upload.
6. **Actual:** the AI is locked (`read().locked === true`) while the listing is in progress. The listing then answers `absent` and the PDF is uploaded: 2 transport attempts, 1 of them under the lock.
7. **Minimal reproduction:**
   1. The first upload hits `disconnected-unknown`.
   2. The second pass's `reconcile` waits on a promise.
   3. Call `pcLock()`, then resolve the promise with `absent`.
8. **Frequency:** deterministic in that interleaving. On real hardware the window is as long as a device listing (seconds).
9. **Environment:** E1.
10. **Impact:** an AI answer is delivered while the student or owner has locked the AI. That can be an exam lock, a primary safety control. R9-J02 belongs to the same family as the R9.1 lock-epoch finding (A5 D-03 = S6-I01), but it is a different path: delivery, not generation.
11. **Severity:** High. It defeats an exam or privacy control. The trigger needs an ambiguous upload plus a lock during the listing.
12. **Recommended correction:**
    - Re-check `stillUnlocked()` (and the lock epoch) immediately before every `port.uploadPdf`, including after `settleUnknown`.
    - On a lock, hold the entry (`held-locked`).
13. **Responsible agent:** A2. A6 is cross-referenced for the security assessment and is not duplicated here.
14. **Regression verification:** the R9-J02 test. The invariant "lock before the pass → held, no reconcile, no upload" passes and stays.
15. **Remaining uncertainty:** the composed (non-ambiguous) path has the same check-then-act shape, but its window is only the store reads and rendering before the transport call. It was not separately exploited here.

### R9-J03: an "absent" listing treated as proof of failure

1. **ID:** R9-J03.
2. **Component:** A2 delivery, `settleUnknown`; the `DeliveryPort.reconcile` contract.
3. **Branch and commit:** A2 @ `6f586fc`; same at `1046a27`.
4. **File and location:** `src/ai/delivery.ts:143`. A single `reconcile → 'absent'` sends the entry back to `composed`, and it is uploaded again. The contract comment (`delivery.ts:74`, "Read-only check whether the document … exists") does not require `absent` to be final, meaning the earlier upload can no longer land.
5. **Expected (R9.2 J):** "A listing that reports a document absent does not by itself prove the previous upload failed." A re-upload after an ambiguous outcome needs evidence that the earlier attempt is settled: for example the transport asserting finality, a second listing after a settling delay, or owner confirmation (`resolveUnknown`).
6. **Actual:**
   1. The first upload's reply is lost.
   2. The listing says `absent`, and the coordinator uploads again.
   3. The first document then lands.
   4. The device holds 2 copies.
7. **Minimal reproduction:** the R9-J03 test, with a `land()` callback after the second pass.
8. **Frequency:** deterministic under late landing. Whether the physical tablet or its export interface can land a document late is **unknown**; no physical test was run or requested.
9. **Environment:** E1.
10. **Impact:** a duplicate document. Bounded by `maxAttempts`: the test with `absent` always returned shows ≤ 3 uploads, and `unknown` shows exactly 1.
11. **Severity:** Medium-High, classed AR. The fix is a contract decision.
12. **Recommended correction:**
    - A5 states in the contract what `absent` must guarantee.
    - A1's reconcile returns `absent` only when the transport can prove the earlier attempt can no longer complete; otherwise `unknown`.
    - A2 treats `absent` as final only under that guarantee.
13. **Responsible agent:** A5 (contract), A1 (transport semantics), A2 (coordinator).
14. **Regression verification:** the R9-J03 test.
15. **Remaining uncertainty:** no production `reconcile` exists yet; A1 `7761b9c` implements none. Today the defect is reachable only with a future transport.

### Section J results that pass (kept as permanent invariants)

- **Concurrent answer generation.** Three simultaneous attempts on one command, from two flow instances over one store, give **one** model call and **one** answer: the ledger reservation uses `putIfAbsent`.
- **Overlapping passes on one coordinator.** The second pass returns nothing; one document.
- **Lock before a pass.** An ambiguous entry is `held-locked`, with no reconcile call and no upload.
- **Ambiguous outcomes.** With `reconcile` always `absent`, there are ≤ `maxAttempts` (3) uploads over 8 passes. With `unknown`, there is exactly 1.
- **Cleanup failure.** Deleting the stored response and PDF after a successful upload fails twice. Across 4 passes and a restart there is still one document (R9-D01's reporting aspect stays open as in R9.1).
- **Unreadable ledger entry.** It fails closed: not delivered and not regenerated. Other requests are delivered.
- **Learning memory, Agent 4:**
  - 40 concurrent records from two engines over one store: all 40 kept (`withStoreLock`, process-wide per store object).
  - Deletion racing 20 in-flight records: nothing stored afterwards, and memory off.
  - A stale-revision `writeRecord`: `CONFLICT`, and the newer record is kept.
  - A corrupted scope record: an error is reported, the record is never overwritten, and deletion still removes it.

**Not tested: cross-process concurrency.** Agent 4 documents that writers in other processes are not coordinated, pending compare-and-swap from Agent 1. That is in the Windows handoff, not claimed here.

### Observation (not raised as a defect)

A request whose ledger entry is unreadable keeps its stored response in the `activation` namespace. It is never delivered (correct, fail closed), but no report mentions it, so the owner is not told about an answer that was composed and not delivered. A possible MC item for A2 and A5 (an "unreadable entry" report); severity is not assigned without a stated requirement.

### Section K: bounded endurance (correctness only; timings informational, never asserted)

**Run:** 2,000 requests at seed 9201, with seeded transport faults:
- 4 in 7 ok;
- not-sent;
- disconnected-unknown;
- stored-then-lost.

Reconcile reports device truth, there is a 2% restart probability (47 restarts), and the ledger runs on a logical clock.

| Invariant | Result |
|---|---|
| One answer and one model call per request | 2,000 and 2,000 |
| Request keys | 2,000 distinct |
| Documents on the device | 1 per delivered request; **no duplicate** |
| A request reported `failed` is never on the device | holds |
| On the device exactly once **or** reported failed | 2,000 of 2,000 |
| Non-terminal ledger entries at the end | 0 |
| `activation` namespace (responses and PDFs) | ≤ 4 keys (cleaned up after delivery) |
| `ledger` namespace | about 2 per command (permanent de-duplication records, by design) |
| Learning memory, 300 events, retention 50 | exactly the newest 50, readable after a restart |

Context only: about 9 s on this container, which says nothing about Windows or the tablet (Agent 7 owns benchmarks).

A side observation, given to Agent 7 as context and not as a benchmark: Agent 4's `record` rewrites the whole scope record on each event. A separate probe (not committed) of 2,100 records at the default 2,000-event retention took about 18.5 s in total, growing quadratically. The retention cap held (2,000 kept).

### Section L: reproducibility

- **Seeds.**
  - The same seed twice gives identical statuses, keys, failures and device contents.
  - A different seed differs.
  - The R9.1 runner tests (seeds, shrinking, bounds) are unchanged.
- **Injected clocks.**
  - An activation engine given a clock records ledger times from it.
  - The flow's `now` is injected by the harness.
- **Historical failure evidence (kept here, not hidden):** the first version of the seed-reproducibility test **failed**. Two runs of seed 77 gave `failed: 4` and `failed: 3`, with `delivered` 253 and 254.
  - Root cause: my harness did not pass a clock to `createActivationEngine`, so ledger `at` came from the host clock. `ledger.list` sorts "oldest first" by `at` and breaks ties by store key order, so the order of pending entries (and therefore which entry received each seeded fault) depended on millisecond timing.
  - Correction: the harness now accepts `engineClock`, and the endurance run uses a 1 ms-per-reading logical clock. No assertion was weakened, and the test was not rerun until it passed.
  - **Product note (not a defect):** with a real clock, "oldest first" is real-time order. Entries written in the same millisecond keep the store's key-listing order, which `PrivateStore` does not specify. Not raised.
- **Time zones.** In subprocesses with `TZ` set to UTC, Pacific/Kiritimati (UTC+14), America/Adak (UTC−10) and Asia/Kathmandu (UTC+5:45), the rendered answer PDF and an A4 practice paper (fixed clock 23:30 UTC, a different calendar day in Kiritimati) are **byte-identical**. The host clock was never changed.

### CP5 negative control (R9.1 heads)

18 tests: 12 pass, 3 fail, 3 todo.
- **The 3 failures** are `deleteAllLearningData` absent (2 tests) and `dispose` absent (1), both A4 APIs newer than `706bbc7`.
- **R9-J01, J02 and J03** fail identically on the old heads (pre-existing defects).

---

## Checkpoint 6: re-verification at the latest heads

The heads moved after CP1. They were fetched on 2026-12-15 and re-verified with the **identical** Agent 9 tests (no merge; disposable tree `comb3` = main `ed69d20` + A1 `be2bd55` + A2 `43cd500` + A3 `d4ac3ea` + A4 `eedd9f5`; `overlay.sh` rule, no path conflicts).

| Agent | CP1 head | CP6 head | Notes from the owner (claims only; verified below) |
|---|---|---|---|
| A1 | `7761b9c` | `be2bd55` | B2 preparation: trailing-slash listing promoted, E2 download path, production storage wired but disabled, E2 procedure |
| A2 | `6f586fc` | `43cd500` | P1d: activation and lock lifecycle, delivery and reconciliation (S6-I01…I07, S6-D06), prompt injection, evidence labels |
| A3 | `8cf7f09` | `d4ac3ea` | Batch 3: R9-P01, P03–P05, M01–M06, B01, D-06 remediation; evidence classes |
| A4 | `316bf41` | `eedd9f5` | Batch 4: compare-and-set storage preparation, D-28, mastery evidence |
| A5, A6, A7, A8, A11 | `33c3a1f`, `c1d395b`, `3621ec3`, `de4e638`, `1dceae5` | `c69b677`, `e00c4ad`, `2f9dbc7`, `7ed9bab`, `adb06bc` | Recorded only. **Their suites were not re-run at the new heads in CP6** (limitation) |
| A10 | `7564e67` | `7564e67` | Unchanged |

### Corrections verified independently (todo → permanent invariant)

26 defect tests that failed at CP5 heads pass at the CP6 heads. Each was converted from a todo to a plain test with no change to its assertions: the option changed from `defect(…)` to `needs(…)` with a comment.

**Spot checks against a vacuous pass:**
- **R9-L01:** a leaking hint is replaced by the standard hint with the hints-first notice, and a non-leaking hint is still shown.
- **R9-C04:** the label "Verified by the calculation engine" still exists and is still used for verified answers.

| Finding | Tests now passing | Fixed by (commit) | Verdict |
|---|---|---|---|
| R9-M01, M02, M03, M04 | 4 | A3 `d4ac3ea` | **FIXED** |
| R9-M05 | main test (8^(1/3)) | A3 | **FIXED (main)**; adjacent (rational powers, ln) still **open** |
| R9-M06 = A5 D-07 | 1 | A3 | **FIXED** |
| A5 hints-first (D-06) | 1 | A3 | **FIXED** |
| R9-P01 | 5 of 7 (main, b, c, e, f) | A3 | **STILL OPEN (narrowed)**. P01d: "How much did the momentum change?" → p = 21 kg·m/s **verified** (true Δp = 9). The user-visible test: p = 14 kg·m/s under "Verified … ✓". P01g: −3.6 (signed, direction stated) where a magnitude was asked |
| R9-P03, P04, P05 | 3 | A3 | **FIXED** |
| R9-B01 | 2 (main and adjacent) | A3 | **FIXED** |
| R9-C04 | 1 | A2 `43cd500` | **FIXED** |
| R9-I01 | W5 (curated stages reach the document) | A2, A3 | **FIXED (integration drop)**; label aspect (curated labelled AI-generated) still **open** |
| Lock epoch = A5 D-03 = S6-I01 | 1 | A2 | **FIXED** |
| R9-J01, J02, J03 | 3 | A2 (S6-D06 claim tokens; epoch re-checked before every transport call; S6-I05 "absent" → owner) | **FIXED** |
| R9-L01 | 1 | A2 | **FIXED** |
| R9-X05 | 2 | A2 | **FIXED** |

### Expectations changed by a later requirement (recorded, not hidden)

Three plain tests failed at CP6. In each case the newer behaviour follows a stated requirement:
- R9.2 J: an absent listing is not proof.
- Agent 6's S6-I04, S6-I05 and S6-I06, implemented by A2 P1d.
- A3's evidence classes.

The tests were rewritten around the safety property they protect.

| Test | Failure at CP6 (historical evidence) | Change |
|---|---|---|
| `recovery.test.ts` "restart during upload (outcome unknown) …" | `['needs-owner']` ≠ `['delivered']` | Accepts `delivered` (old) or `needs-owner` (new). In the owner case: nothing uploaded before the owner decides; after `resolveUnknown(…, 'absent')`, exactly one document. **Exactly one document** is still asserted |
| `recovery.test.ts` "a corrupted stored PDF is re-rendered … SAME bytes" | 0 ≠ 1 documents (A2 no longer re-renders; owner decides) | ≤ 1 document; any uploaded bytes are byte-identical to the original; if nothing is uploaded, the report is `needs-owner`. The name is kept for identity |
| `render2.test.ts` "every document is a valid, bounded PDF …" | precondition `verified === true` failed for "Solve sin(x) = 0.5": A3 now labels interval-scan checks "Calculated by the engine's rules; not verified". The answer 30° and 150° is correct | The precondition requires that the engine answered (an engine label on the Answer section); every PDF assertion is unchanged |
| `endurance2.test.ts` (added in CP5) | 1,695 ≠ 2,000: 305 requests held for the owner | A simulated owner resolves held requests from device truth; all the original assertions still apply afterwards |

**Observation for A2 and A10 (not a defect):**
- With no owner action, held (`needs-owner`) requests are re-reported on every pass: 322,240 reports in the 2,000-request run.
- The time per pass grows with the backlog: about 25 s against about 8 s at CP5 (informational).
- The PC app needs a clear backlog view.

### Release-blocking items under R9.2 D ("incorrect numerical answers must never be marked as verified")

| ID | Evidence at CP6 heads |
|---|---|
| **R9-P01** | P01d: p = 21 kg·m/s marked verified (Δp = 9). User-visible: p = 14 kg·m/s under "Verified by the calculation engine ✓" |
| **R9-M07** | "Find sin 30 degrees" → ≈ −0.988 (radians) marked verified |

Release-relevant: R9-X03 and R9-X04 give a "verified" outcome on misread input, but they are not wrong numerical answers. They keep their assigned severities (Medium-High and Medium).

### Final identity comparison (repository command; Agent 9 tests excluded)

The CP1 combined A1–A4 run (`comb14`, 2,062 tests including R9.1 Agent 9 tests) was compared with the CP6 combined A1–A4 run (2,314 tests, Agent 9 excluded) using `junitDiff diff-names`:
- **Totals at CP6:** 2,188 pass, **114 fail**, 12 skip, 0 todo.
- **New failing identities: 3, all new A1 tests refused off Windows:**
  - "E2 as planned for B2 … through the CLI";
  - "E2 shape (B2) …";
  - "a verification made with an injected query never becomes an opening token".
- **All 114 failures are in A1's Windows-only files:**
  - 107 with storage-refusal messages;
  - 7 exit-code or path assertions in `cliCommands`, `remediation1c7a`, `storageRoot`, `codeLocation` and `productionGate`, the same kinds as R9.1 Appendix A.
- **13 non-Agent-9 identities disappeared.** All are the owners' own renamed or replaced tests:
  - A1: production-policy tests after promoting the trailing-slash form;
  - A3: "limits remain explicitly unsupported" and "applied forces are declared unsupported", since both are now supported;
  - A2: "a notebook first seen after a completed sweep is armed immediately" and a Δ rendering test.

  Recorded and not assessed. The A2 activation change belongs to A2 and A6's lock remediation.

**Agent 9 suite: 293 tests, run on three trees:**

| Tree | Pass | Fail | Skip | Todo |
|---|---|---|---|---|
| CP6 heads | 255 | **0** | 9 | 29 |
| CP5 heads (negative control) | 229 | 26 | 9 | 29 |
| R9.1 heads (negative control) | 205 | 49 | 10 | 29 |

On the CP5 heads, the 26 failures are exactly the converted fixes. On the R9.1 heads, the 49 are the 26 plus the 23 already explained (missing APIs, and R9-P02, S01 and S02).

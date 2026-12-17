# Agent 9 R9.3: findings register (15-field reports), by checkpoint

Earlier registers are preserved unchanged: [FUNCTIONAL-DEFECTS.md](FUNCTIONAL-DEFECTS.md) (R9.1) and [R92-FINDINGS.md](R92-FINDINGS.md) (R9.2).

**Environment E1:**
- Linux x64, Node 26.15.0.
- Disposable combined tree **comb4**: main `ed69d20` + A1 `be2bd55` + A2 `43cd500` + A3 `97f58d7` + A4 `47ec426` + A11 `8ed6093`.
- In-memory store, mock device, scripted models.

**Classes:**

| Code | Meaning |
|---|---|
| CD | Confirmed defect |
| MC | Missing coverage |
| AR | Ambiguous requirement |
| EL | Environment limitation |
| IF | Intermittent failure |
| UF | Unsupported functionality |

## Checkpoint 2: release-blocking academic correctness, mathematics and physics (§B, §C, §D)

Test file: `academic3.test.ts` (25 tests: 21 invariants and 4 defect todos). Every expected value is computed by hand formula or by the independent rational oracle (`oracle.ts`).

**Negative control:** the same file on the R9.2 tree with A3 at `8cf7f09` has 8 plain failures. They reproduce the historical defects, including:
- S6-F17 printing "(1/2)√(x)";
- S6-F16 unreadable;
- S6-F12 not rejecting;
- R9-M07 ≈ −0.988.

### Verified corrections (fails at the historical commit, passes at A3 `97f58d7`)

| Finding | Historical evidence (A3 `8cf7f09` or `d4ac3ea`) | At `97f58d7` | Adjacent cases tested |
|---|---|---|---|
| **R9-M07** | "Find sin 30 degrees" → ≈ −0.988, verified | 1/2 | `sin(30°)`, `cos 60 deg`, `tan(45 degrees)`, `cos 90 degrees`; a bare "sin 30" is **not** labelled verified (radian default with a notice; R9-M08 stays AR) |
| R9-M05 adjacent | 27^(2/3), 16^(1/4) and ln(e²) labelled approximate | exact | — |
| R9-M09 | "Solve x^2 − 5x" answered as a simplification | ambiguous | — |
| **S6-F16** (A6) | `as x -> 1e3`: unreadable at `8cf7f09`; read as x → 1 at `d4ac3ea` (A6's report) | x/1000 → 1; x → 2.5e3 = 2500; x → 3e2 = 300 | — |
| **S6-F17** (A6) | "f′(x) = (1/2)√(x)" (wrong) | 1/(2√(x)); −1/(x + 1)² equivalent; 3x² − 2 | printed forms checked against the oracle |
| **S6-F07r** (A6) | "no solution" or "infinitely many" labelled "Substitution into every original equation" | contradiction certificate / two substituted solutions | unique system (3, 1) unchanged |
| **S6-F12** (A6) | an abort just after the call was ignored | rejects | — |

The three R9.2 todos (M05 adjacent, M07, M09) became invariants with their assertions unchanged.

| Finding | Status at CP2 |
|---|---|
| R9-P01 | **Not fixed.** No A3 commit after `d4ac3ea` touches it |
| S6-G14 | Not tested here. It is A2's composer, unchanged at `43cd500`; see CP3 |

### R9-P01 (still open, release-blocking): four more phrasings

1. **ID:** R9-P01, extended as R9-P01h and R9-P01i.
2. **Component:** A3 physics, target selection (`change-momentum` and `change-energy` against `momentum` and `energy`).
3. **Branch and commit:** A3 @ `97f58d7`.
4. **File and location:** the physics target extraction in `src/subjects/physics`. The "change" detection matches "change in …" and "Δp", but not:
   - "How much did the momentum change?";
   - "By how much does its momentum increase?";
   - "Calculate the momentum change.";
   - "How much did the kinetic energy change?".
5. **Expected:**

   | Question | Correct answer |
   |---|---|
   | How much did the momentum change? (2 kg, 3→7 m/s) | Δp = m(v − u) = 8 kg·m/s |
   | By how much does its momentum increase? (3 kg, 4→7 m/s) | 9 kg·m/s |
   | Calculate the momentum change. (4 kg, 2→5 m/s) | 12 kg·m/s |
   | How much did the kinetic energy change? (2 kg, 3→7 m/s) | ΔEk = ½m(v² − u²) = 40 J |

   Or a refusal or clarification.
6. **Actual:** p = 14, p = 21, p = 20 and E_k = 49 J, all **"verified-checked"**. The "verification" is "Substitution back into each formula used", which re-checks the misread formula: **the recalculation repeats the interpretation error** (§D).

   Separately, R9-P01i: "Find the magnitude of the impulse" (rebound 10 → 8 m/s, 0.2 kg) gives −4 kg·m/s. That is a negative magnitude, though the value is right to 1 significant figure.
7. **Minimal reproduction:** `academic3.test.ts` R9-P01h and R9-P01i.
8. **Frequency:** deterministic.
9. **Environment:** E1.
10. **Impact:** a wrong number is shown to a student as verified by the calculation engine.
11. **Severity:** **High. Release-blocking** under R9.3 B ("No wrong numerical result may be presented as verified").
12. **Recommended correction:**
    - Treat any question naming a change, increase, decrease, gain or loss of a quantity as Δ, whatever the word order.
    - When a question contains two states (u and v) but the target is ambiguous, ask instead of choosing p = mv.
    - Make the verification recompute the *asked* quantity from the question text, not from the chosen formula.
13. **Responsible agent:** A3.
14. **Regression verification:** R9-P01h and R9-P01i todos. The invariants "change in its momentum", "Find Δp", slowing, "lost momentum", "p = mv" and "final momentum" stay right and are kept.
15. **Remaining uncertainty:** other quantities phrased as a change (velocity, temperature) were not covered.

### R9-M10: degree–radian conversion answered with the unconverted number, verified

1. **ID:** R9-M10.
2. **Component:** A3 mathematics, evaluation (`evaluate.ts`) with the degree words added in `97f58d7`.
3. **Branch and commit:** A3 @ `97f58d7`.
4. **File and location:** `src/subjects/math/evaluate.ts` and `engine.ts`. "Convert … to radians" is taken as *evaluate the expression*, and the angle word marks the number as an angle without converting it.
5. **Expected:**

   | Question | Answer |
   |---|---|
   | Convert 180° to radians | π |
   | Convert 90° to radians | π/2 |
   | Express 45 degrees in radians | π/4 |
   | Convert pi/3 radians to degrees | 60 |

   Or a refusal.
6. **Actual:**
   - "Convert 180 degrees to radians" → **180**, `verified-exact`;
   - "Convert 90° to radians" → **90**, `verified-exact`;
   - "Express 45 degrees in radians" → **45**, `verified-exact`;
   - "Convert pi/3 radians to degrees" → ≈ 1.047, labelled approximate.
7. **Minimal reproduction:** `academic3.test.ts` R9-M10.
8. **Frequency:** deterministic.
9. **Environment:** E1.
10. **Impact:** a correct calculation for the wrong interpretation, shown as verified. Converting between degrees and radians is a common secondary-school task.
11. **Severity:** **High. Release-blocking** under R9.3 B.
12. **Recommended correction:**
    - Recognise "convert/express … in/to radians/degrees" as a conversion task.
    - Otherwise refuse, so the instruction words are never discarded.
    - Verification must state which quantity was computed.
13. **Responsible agent:** A3.
14. **Regression verification:** the R9-M10 todo.
15. **Remaining uncertainty:** other conversion wordings (gradians, "in terms of π") were not tested.

### R9-M11: a wrong student answer under a linear system is read as more equations ("no solution", verified)

1. **ID:** R9-M11.
2. **Component:** A3 mathematics, linear systems with student work lines.
3. **Branch and commit:** A3 @ `97f58d7`.
4. **File and location:** `src/subjects/math/solve.ts` (system extraction). Every line containing "=" joins the system.
5. **Expected:** "Solve 2x + y = 7 and x − y = 2" with the student's line "x = 2, y = 3" gives the solution (3, 1), with the student's answer reported as incorrect, or a check-work result.
6. **Actual:** "no solution". The 4-equation system x = 2, y = 3, 2x + y = 7, x − y = 2 is inconsistent, and the result carries the label `numerically-consistent`, "Contradiction from a combination of the original equations". A **correct** student answer gives (3, 1) (negative control).
7. **Minimal reproduction:** `academic3.test.ts` R9-M11.
8. **Frequency:** deterministic.
9. **Environment:** E1.
10. **Impact:** a student who makes a mistake is told the system has **no solution**, under an engine evidence label. A wrong mathematical statement is presented as checked.
11. **Severity:** **High. Release-blocking** under R9.3 B: the wrong result is presented with a passed verification.
12. **Recommended correction:** treat lines that assign values to *all* the unknowns of the system as candidate answers, and check them the way single-equation check-work does (`check-work` already does this for one equation).
13. **Responsible agent:** A3.
14. **Regression verification:** the R9-M11 todo, plus the invariant that a correct student answer is accepted.
15. **Remaining uncertainty:** 3×3 systems were not tested.

### Mathematics and physics invariants added (all pass at `97f58d7`)

**Mathematics:**
- **Equations:**
  - linear with brackets;
  - x² = 2x keeps x = 0;
  - a rational hole excluded;
  - a logarithmic extraneous root rejected;
  - no-solution cases: √x = −3, 1/x = 0, and x/(x − 1) = 1/(x − 1).
- **Simplification:**
  - factoring (equivalence and form);
  - a rational simplification keeps x ≠ 3;
  - √72 = 6√2;
  - exponent rules.
- **Inequalities:** checked at 10 independent test points each.
- **Exponents and logarithms:**
  - exact logarithms;
  - log(0), 5/0 and 0/0 are undefined, never a number.
- **Other topics:**
  - the asymptote;
  - a determinant;
  - a definite and an indefinite integral;
  - check-work does not accept a slip or an incomplete root set.

**Physics:**
- **Kinematics:** a = Δv/t; s = ½at².
- **Projectiles:**
  - forward: H = (u sinθ)²/2g;
  - inverse: u = √(Rg) at 45°.
- **Forces:**
  - friction: a = (F − μmg)/m;
  - incline: a = g sinθ;
  - circular motion: F = mv²/r.
- **Energy and power:**
  - free fall: v = √(2gh);
  - P = W/t.
- **Circuits:**
  - internal resistance: I = ε/(R + r);
  - series: I = V/ΣR.
- **Notation and impossible values:**
  - scientific notation;
  - significant figures (9.0 J);
  - negative mass and zero time are refused.

### Unsupported topics (UF; refused honestly, no invented answer; coordinated expectation for A3)

| Area | Unsupported |
|---|---|
| Mathematics | absolute-value equations, function notation f(4), domain questions |
| Physics | gravitation (F = Gm₁m₂/r²), two-mass pulleys (refused as "two different values for mass"), bare unit conversion ("Convert 72 km/h to m/s") |

The tests accept a future supported answer only if it matches the independent value. Matrices beyond determinants and connected objects were not covered.

### Observations (not raised)

- **Gravitation refusal wording.** The question is refused as "missing acceleration" for F = ma. The refusal is honest, but the hint is misleading: wording, A3.
- **Implied g (P07 family).** "A ball is thrown upward at 15 m/s. Find the maximum height." and "A 2 kg mass rises 5 m. … GPE change?" are refused for a missing g.
- **Contradictory data (P09 family).** "A 2 kg mass accelerates at 3 m/s² when a 4 N force acts on it. Find the mass." returns m = 1.3 kg with the status `checked`. It does not say that the given 2 kg contradicts F/a.

---

## Checkpoint 3: biology, recognition and context, PDF and evidence (§E, §F, §G)

**Test file:** `context3.test.ts`, 12 tests: 8 invariants and 4 defect todos.

**Negative control** on the R9.2 tree (A2 `6f586fc`, A3 `8cf7f09`): 4 plain failures, all from the R9-B01 class and from the curated-label and table behaviour of older heads.

**R9.2 tests kept unchanged and re-run at comb4.** Status of each finding:

| Finding | Status at comb4 |
|---|---|
| R9-X01, X02, X03, X04 | **Still open.** A2 is unchanged at `43cd500` |
| R9-X05 | Fixed. Its regression tests pass |
| R9-R01 | **Still open.** "Cross Aa x Aa" in the integrated flow is answered by the model, unverified. The A3 engine alone gives 1:2:1 and 3:1, verified by a count check |
| R9-G02 | **Still open.** "?" substitutions remain: 3 in a Δp document, 7 in a parallel-circuit document (✓ marks, subscripts) |
| R9-C01, C02, C03, C05 | **Still open** (A2 composer) |
| R9-I01 label aspect | **Still open.** The `render2` todo fails. In the integrated flow, curated biology now shows "Curated reference (not AI-generated, not your course material, not verified)", which is correct there. The remaining failure is the direct composer path tested by `render2` |

| ID | Class | Sev. | Owner | One line |
|---|---|---|---|---|
| R9-B05 | CD | Medium | A3 | "What is the difference between a gene and an allele?" defines only *gene* |
| R9-B06 | CD | Medium | A3 | "What is the role of mRNA?" gets the general RNA definition (R9-B01 class, specific term answered with a broader one) |
| R9-B02 (adjacent) | CD | Medium | A3 | "Is evolution the same as natural selection?" describes natural selection and does not say they differ |
| S6-G14 (A6), reproduced independently | CD | Low (A6) | A2 | A `verified: true` document whose Verification section has a ✗ on a *later* line is labelled "Verified by the calculation engine". The control (✗ on the first line) is labelled correctly. `src/output/compose/evidence.ts:58` tests only `/^\s*✗/` |

### R9-B05, R9-B06, R9-B02 adjacent (15 fields, combined: same component and mechanism)

1. **IDs:** R9-B05; R9-B06; R9-B02 (adjacent).
2. **Component:** A3 biology, term lookup (`src/subjects/biology`).
3. **Branch and commit:** A3 @ `97f58d7`.
4. **File and location:** the curated-term resolver and question-type classification.
   - **R9-B05:** a comparison ("difference between X and Y") is classified as a definition of X.
   - **R9-B06:** "mRNA" resolves to the "RNA" entry.
   - **R9-B02 adjacent:** an "is X the same as Y" question is answered as a process description of Y.
5. **Expected:**
   - **R9-B05:** both terms are addressed. The curated table form is already used for DNA/RNA and genotype/phenotype.
   - **R9-B06:** an mRNA-specific answer (it carries the code from the nucleus to the ribosome), or a refusal, as is done for "ATP synthase".
   - **R9-B02 adjacent:** "No. Natural selection is one mechanism of evolution …".
6. **Actual:** see the one-line summaries in the table above. Every answer is labelled curated and unverified, and no wrong number is involved.
7. **Minimal reproduction:** `context3.test.ts` R9-B05, R9-B06, R9-B02 adjacent.
8. **Frequency:** deterministic.
9. **Environment:** E1.
10. **Impact:** the student's actual question is not answered, and a misconception (evolution = natural selection) is left in place.
11. **Severity:** Medium (each).
12. **Recommended correction:**
    - Classify "difference between", "same as" and "compare" before term lookup.
    - Refuse a specific term that is not covered rather than answer a broader one. A3 already does this for compound terms such as "ATP synthase"; extend it to prefixed terms (mRNA, tRNA, rRNA).
13. **Responsible agent:** A3.
14. **Regression verification:** the three todos. The invariants for DNA and RNA polymerase, transcription and translation, genotype and phenotype, and the ATP synthase refusal stay.
15. **Remaining uncertainty:** **content accuracy is not assessed.** That needs the human checklist (§9 added to `BIOLOGY-CONTENT-REVIEW-CHECKLIST.md`).

### S6-G14 (A6's finding; reproduced independently by Agent 9, not re-audited)

Agent 9 used a synthetic solver whose document is `verified: true` with a Verification section of "✓ Dimension check" followed by "✗ Substitution …". The integrated document shows "Verified by the calculation engine".

- **Owner:** A2, at `src/output/compose/evidence.ts:58`.
- **Severity:** kept at A6's rating (Low, defence in depth). It is reachable only if a solver returns an inconsistent `verified` flag.
- **Test:** the `context3.test.ts` S6-G14 todo, with a passing control.

### Recognition and context (§F): new invariants (all pass)

- **Written corrections.** "~~m = 5 kg~~ / m = 8 kg / a = 2 m/s². Find the net force." gives F = 16 N, never 10 N.
- **Inline corrections.** "Solve 2x + ~~5~~ 3 = 11" is never solved with the struck 5. It is refused at present.
- **Cross-page definitions.** m is defined on page 1 and the question is on page 2: the result is a clarification, never a different number.
- **Printed or imported commands.** "ANSWER" recognised as text but with no ink strokes triggers no command, so imported PDF content is not activated.
- **Already covered (R9.1 and R9.2, re-run):**
  - crossed-out questions;
  - unreadable regions;
  - missing symbols;
  - conflicting numbers (maths and text regions, R9-X05);
  - recognition timeouts and partial timeouts;
  - cancellation during recognition;
  - historical commands (baseline and lock era).

**Observation:** "A 2 kg object has v = 3. Find the kinetic energy." is answered although the unit of v is missing. This is a candidate AR (unit assumption) for A3 and A2 to decide; it is not raised as a defect.

**Agreement between recognizers is never treated as proof.** The R9-X05 invariants assert that readings differing in a number are not merged. Agent 9 has no test in which two *identical but wrong* readings are detected, and no mock can detect that. That is a stated limitation, coordinated with A8's calibration work (not duplicated).

### PDF and evidence (§G)

- **New invariant:** every cell of the curated DNA/RNA comparison table appears in the PDF text, and so does the curated label.
- **Unchanged from R9.2:**
  - structure, bounds, page numbering, determinism and extraction;
  - notation, including Ω, √, Δ and fractions;
  - long and multi-page documents;
  - graph-data oracles.
- **Distinctions kept:**
  - text extraction is verified;
  - visual rendering is checked structurally only (glyph encodability, bounds);
  - physical readability is **not** verified.
- Free-body, circuit, Punnett and biological *diagrams* still have no producer (R9-G01). They are present only as text.

## Checkpoint 4: learning leakage, activation and delivery (§H, §I)

The new file is `tests/reliability/agent9/learning3.test.ts`, with 32 tests. On comb4 (A2 `43cd500`, A3 `97f58d7`) the results are: 18 pass, 0 fail, 5 skipped (PENDING INTEGRATION) and 9 todo (all R9-L02, each failing as expected).

**Negative control on comb2 (A2 `6f586fc`):** 8 pass and 10 fail.
- The six maths numeric-form leaks fail, which is R9-L01 before its fix.
- Four of the five owner-decision delivery tests fail, because S6-I05 had not yet been fixed.

The tests therefore discriminate between the old and the current code. The study2, recovery, concurrency2, activation and faultInjection files from R9.1 and R9.2 are unchanged.

| ID | Class | Severity | Owner | Summary |
|---|---|---|---|---|
| R9-L02 | CD | **High** | A2 (with A3) | In hint, tutor and check-my-work modes, a model hint stating the withheld physics result is shown. Examples are "F = 10 N", "The net force is 10 N." and "F = 0.01 kN" for "A 5 kg cart accelerates at 2 m/s^2. Find the net force." |

### R9-L02: physics hints reveal the withheld result when the unknown's letter is not in the question

1. **ID:** R9-L02.
2. **Component:** the A2 study policy (`src/ai/study.ts` `applyStudyPolicy`), together with the shape of the A3 physics engine document in guided modes.
3. **Branch and commit:** A2 @ `43cd500` and A3 @ `97f58d7` (tree comb4).
4. **File and location:** `src/ai/study.ts:270–312`, specifically `known` and the `structural` exemption.
   - **Diagnosis:** the facts were instrumented once in the disposable tree only, then restored byte-for-byte.
   - In hint mode the physics engine document contains no Answer or Calculate section. The withheld sections are "Interpreted question", "Hints", "Notes" and "About this answer".
   - As a result, `answerFacts` = `{equations:["m=5","a=2"], values:["3"]}` is built from the restated givens, not from the result.
   - `known` is therefore true, which switches off the `new-value` structural rule ("when one is known, the precise fact match decides"). The fact match cannot find 10 because 10 is not among the facts.
   - The car control is replaced only because the question contains a stand-alone "a", which makes `a` an unknown letter for the `states-result` rule. "F" never occurs in the cart question.
5. **Expected:** in hint, tutor and check-my-work modes the result is never shown in any numeric form. Examples are 10 N and 0.01 kN.
   - This is the R9-L01 guarantee, which the maths and car controls already meet.
   - Adaptive mode with hints first already replaces "F = 10 N" for the same question.
6. **Actual:** the hint is shown verbatim under "Hint (General knowledge (AI-generated, not verified))", followed by the notice "Hints first: the full solution is held back". The response carries no leak warning.
7. **Minimal reproduction:** `learning3.test.ts` "R9-L02: …" covers 3 modes × 3 forms. Each runs with the mock LLM returning one hint section and the A3 physics solver.
8. **Frequency:** deterministic in every guided mode tested (9/9).
9. **Environment:** E1 (Linux, Node 26.15.0, in-memory store, mock LLM).
10. **Impact:** the hint modes exist so that the student works the result out. Here a model hint can give it away, while the page says the solution is held back.
    - Correctness is not affected: the value is right.
    - This is a study-integrity failure, the same class as R9-L01.
11. **Severity:** High, the same as R9-L01. It is not an academic-correctness blocker, but it breaks an approved study-mode guarantee.
12. **Recommended correction (for A2, possibly with A3):** either of these would close it.
    - (a) Derive facts from the engine's result even when the engine leaves the result out of the guided-mode document. For example, the engine could pass the result as a withheld, non-rendered fact.
    - (b) Compute `known` only from facts that are results, so that restated givens such as `m=5` do not count, and keep the `new-value` rule active otherwise.
    - Either way, physics unit conversions (kN, mN) should be compared as values in SI.
13. **Responsible agent:** A2, with A3 if option (a) is chosen.
14. **Regression verification:** the 9 R9-L02 todos become plain tests with the assertions unchanged.
    - The method-only hint, the maths numeric forms and the car and adaptive controls must still pass. That shows the guard has not become a blanket refusal.
15. **Remaining uncertainty:**
    - Only dynamics (F = ma) was probed exhaustively. Other physics topics whose unknown letter is absent from the question text are expected to behave the same way, but were not enumerated.
    - The "0.01 kN" form would also need unit-aware value comparison once facts exist.

### Residual limitation (documented, not a defect): paraphrase

The guard compares values and `name = value` statements; it does not detect paraphrase.

| Hint | Result |
|---|---|
| "x = 4", "x = 4.0", "x = 8/2", "The solution is 4", the table "\| x \| 4 \|", "Try x = 4" | Replaced (invariants) |
| "x equals four" (number in words) | **Shown** |
| "x is the square of 2" (description) | **Shown** |

Agent 2's own source comment states this boundary (`study.ts`, "This is a structural rule, not paraphrase detection"). Agent 9 does not claim complete paraphrase resistance.

The other leakage channels in R9.3 §H were assessed as follows:

| Channel | Status |
|---|---|
| Direct answers and equivalent numeric forms | Covered (above, and R9.2 study2) |
| Alternative units | R9-L02 (no facts exist to compare against) |
| Words | Residual limitation |
| Graphs | Figures and plots in visible guided sections are dropped by policy (`study.ts`, "a drawing cannot be checked"); covered by R9.2 study2 PDF checks |
| Tables | A Markdown table cell with the value is caught (invariant) |
| Clarification messages | Composed from fixed text in the flow (`answerFlow.ts:109`); model clarify/unsupported sections are screened for stated results (D-24). No leak was found, and no new test was needed beyond A5's |
| Model-generated hints | Above |
| Stored conversation context | **Not tested at integration.** The Agent 9 harness does not pass `deps.memory` to the flow. Whatever history the model sees, its output still passes through the same guard, so R9-L02 applies equally. This is recorded as a coverage gap, not as a pass |

### The five learning features: still not wired (PENDING INTEGRATION, 5 skips)

At A2 `43cd500`, `answerFlow.ts` calls only `deps.study.practiceExam`. The A4 StudyService functions exist and are unit-verified (R9.2 study2), but the flow cannot reach the following:

- answer key to the tablet;
- summaries, guides and flashcards;
- `record`/`weakTopics`;
- tutoring across pages;
- revision plans and goals.

They are not counted as integrated. R9-E01 (empty topics) is unchanged at `43cd500`; its todo stays open in study2.

### §I activation and delivery: new invariants (all pass at `43cd500`)

- A provider reply arriving **after cancellation** is discarded. Nothing is composed, stored or delivered, and the command is not answered again automatically.
- A **lock during composition** (slow provider, lock after the call started) discards the late reply. The provider was called exactly once, and nothing was delivered.
- **Missing lock record:** if `lock/state` is deleted and then a restart happens, a new command is not answered and the model is not called. This fails closed.
  - The positive control, with the record present and the same sequence, is answered once. The refusal is therefore not vacuous.
  - A corrupt lock record was already covered by R9.1 recovery.
- **An "absent" listing never authorizes a re-upload by itself.** Four passes with reconcile = absent-always gave one upload, held as needs-owner or delivery-unknown. This preserves the rule "an absent listing does not prove an upload failed".
- **Owner-approved retry:**
  - `resolveUnknown(key,'absent')` releases exactly one retry. It uses the same requestKey, the same title and byte-identical PDF, and one document ends up on the device.
  - A delivered request cannot be re-opened: a later `resolveUnknown` returns false.
- **The owner's "abandon" decision is final:** nothing is uploaded afterwards, and the request cannot be re-opened.
- **Repeated owner "absent" decisions** never exceed `maxAttempts` uploads.
- **A lock between the ambiguous outcome and the owner's decision:** the released retry is not uploaded while locked.

Cases already covered earlier and not duplicated:

| Case | Where covered |
|---|---|
| Epochs and lock-then-unlock (S6-I01) | activation, R9.2 concurrency2 |
| Lock rollback | handwritten unlock/epoch, activation |
| Cancelled generation and restart | recovery |
| Reconciliation lock (R9-J02) | concurrency2 |
| Concurrent coordinators (R9-J01) | concurrency2 |
| Duplicate requests | concurrency2 three-attempt test |
| Corrupted PDFs (same bytes re-rendered) | recovery |
| Stable identifiers across restart | recovery, R9.2 |

**Not testable synthetically:** stale source revisions at *delivery* time. The coordinator does not re-read the source page before upload, and no contract says whether it should. This is a design question for A2 and A5, not a defect, and it is listed in the owner decisions.

## Checkpoint 5: Agent 11 prototypes (§J), concurrency and endurance (§K)

### §J: Agent 11 advanced-feature prototypes (A11 @ `8ed6093`, the CP1 cutoff)

The new file is `tests/reliability/agent9/agent11.test.ts`, with 31 tests. All 31 pass on comb4.

The prototypes are research code under `prototypes/agent11`. They are not wired into the answer flow and are not production code.

Agent 9 used its own inputs and its own oracles. Wherever the input space is small it enumerates every case:
- the 14 equals categories × 32 flag combinations;
- the 2^8 recalculation contexts;
- the 2^4 × 2 explicit-ANSWER guards.

Agent 11's tests were not re-run as evidence. Every refusal test has a positive control alongside it, for example:
- an intact snapshot restores;
- a notebook-scoped report does use the definition;
- an explicit ANSWER is assisted when no guard applies.

No external AI project was accessed.

| R9.3 §J item | Verified property (independent) | Result |
|---|---|---|
| Search permissions | Nothing is indexed before opt-in. An empty scope returns nothing. Results never come from a notebook outside the scope | Pass |
| Index deletion | `removePage`, `reconcile` and `clear(true)` leave 0 records, terms and postings, and forget the opt-ins | Pass |
| Notebook opt-out | Removes all 20 pages of that notebook at once; the other notebook is untouched; re-indexing is refused | Pass |
| Memory budgets | An over-budget page (new or replacement) is refused with INDEX_FULL, and the index is unchanged, compared by stats and results | Pass |
| Template command safety | No text printed by any of the 12 template kinds is accepted by **A2's own** `detectCommands`, even at confidence 1. Titles with command words are refused. Allowed look-alikes ("Answers", "A N S W E R", "ANSVVER", "Unl0ck") never form an exact command | Pass |
| Variable conflicts | Two live definitions of m give `conflict` with no value. A struck definition is excluded. Lines from another notebook are refused (SCOPE_VIOLATION) | Pass |
| Cross-page definitions | Page scope ignores an earlier page's definition; notebook scope uses it (control) | Pass |
| Equals detection | Without ANSWER, the current policy **never** assists (448 cases). Even with automatic mode enabled and approved, NEVER_AUTOMATIC categories are never assisted. An explicit ANSWER is still refused under lock, exam, an epoch change, incomplete recognition or a struck line | Pass; automatic equals remains disabled |
| Recalculation approval | Approval requires a preview, is bound to that preview's digest, and delivers once, to a **new document** (`modifiesOriginal: false`) | Pass |
| Stale proposals | A page edit after approval (snapshot change), a lock, exam mode or an epoch change blocks delivery permanently. Re-detecting after delivery is DUPLICATE. `onLock` refuses every open proposal. A cancelled analysis gives no proposal | Pass; automatic recalculation remains disabled (2^8 contexts) |
| Annotated-copy preservation | The deep-frozen original page object is unchanged; `originalModified: false`; no generated placement overlaps handwriting | Pass |
| Context permission revocation | Each of the seven paths refuses retrieval: revoke, revokeNotebook, revokeAll, lock, exam, epoch change, expiry. `revalidate()` discards context retrieved before a revocation. Uses are bounded, and the same activation does not consume twice. An opted-out notebook contributes nothing and is reported unavailable. No grant is issued while locked, in exam mode or without owner confirmation | Pass |
| External integration permissions | `INTEGRATIONS_ENABLED = false`, and neither flag alone enables anything. Only items the owner approved one by one leave the bridge (an unapproved item is absent from the envelope). An inbound assist request is only queued for the owner | Pass |
| Duplicate prevention | Inbound: an envelope seen once is DUPLICATE, also after snapshot and restore. Outbound: per draft (see the observation below) | Pass, with a limitation |
| Offline queues | Backoff; the transport is called ≤ maxAttempts (5) times and then the entry is dropped; a lock holds everything; revocation drops the queue | Pass |
| Corrupted-state recovery | An empty, truncated, tampered or digest-mismatched snapshot fails closed (no grants, empty outbox). An intact snapshot restores (control) | Pass |

**Observations** (not raised as defects; for A11 and A6, via ChatGPT):

- **J-O1, outbound duplicates are per draft.** The idempotency key includes the draft id, so the same approved content in two drafts is queued twice. Each draft is a separate owner approval, so this may be intended. Whether identical content should be deduplicated across drafts is an owner or A11 decision.
- **J-O2, snapshot integrity uses FNV-1a.** It detects accidental corruption, not deliberate tampering: anyone who can write the store can recompute the digest. This is acceptable only if the private store is the trust boundary. That is A6's call.
- **J-O3, delivery may happen after the proposal TTL once approved.** `deliver` evaluates expiry at min(now, expiresAt − 1). The snapshot, lock and epoch guards still apply, so a stale page is still refused. This is recorded as a design choice.
- **J-O4, coverage of later heads.** A11 has since moved to `2f8deef` (F11.3: search v3, SQLite readiness, templates v3), which is after the cutoff. This file tests the v2 prototypes at `8ed6093` only; its result at the later head is reported in CP6.

### §K: concurrency and endurance (`endurance3.test.ts`, 17 tests: 9 pass, 8 skipped specifications)

**Setup:**
- Tree comb4, A2 `43cd500`.
- One process, using the **in-memory mock store**, a mock device and a scripted model.
- Logical ledger clock and fixed seeds (9300 + n).
- Heap and time figures are informational. Heap includes the harness's own retention: every uploaded PDF is kept in the mock device's `onDevice` list, and every model call is recorded. It is not a product measurement; that is Agent 7's.

**Workloads:**
- **Normal:** no injected fault.
- **Failure:** per request, seeded upload faults in the proportion 4 ok : 1 definite not-sent : 1 disconnected : 1 stored-then-reply-lost. There are also 2% restarts, 1% generations cancelled before reservation, and 1% locks between composition and delivery, each followed by an unlock from the PC.
- **Owner:** a simulated owner answers held requests from device truth, only after the run. The safety rules were not changed.

| Workload | n | Answered | Delivered (once) | Failed | Abandoned | Duplicates | Owner interventions | Unresolved | Restarts / cancels / locks | Uploads | Storage growth | Time (info) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| normal | 100 | 100 | 100 | 0 | 0 | 0 | 0 (0%) | 0 | 0/0/0 | 100 | 200 keys, 21.3 kB | 0.1 s |
| normal | 500 | 500 | 500 | 0 | 0 | 0 | 0 (0%) | 0 | 0/0/0 | 500 | 1,000 keys, 106.5 kB | 0.9 s |
| normal | 2,000 | 2,000 | 2,000 | 0 | 0 | 0 | 0 (0%) | 0 | 0/0/0 | 2,000 | 4,000 keys, 426 kB | 9.9 s |
| normal | 5,000 | 5,000 | 5,000 | 0 | 0 | 0 | 0 (0%) | 0 | 0/0/0 | 5,000 | 10,000 keys, 1.07 MB | 74 s |
| failure | 100 | 100 | 98 | 1 | 1 | 0 | 17 (17.0%) | 0 | 2/1/1 | 127 | 200 keys, 21.4 kB | 0.2 s |
| failure | 500 | 500 | 450 | 6 | 44 | 0 | 63 (12.6%) | 0 | 12/4/3 | 589 | 1,000 keys, 106.6 kB | 1.6 s |
| failure | 2,000 | 1,998 | 1,699 | 6 | 293 | 0 | 293 (14.7%) | 0 | 49/22/18 | 2,257 | 3,996 keys, 425.7 kB | 20 s |
| failure | 5,000 | 4,999 | 4,219 | 28 | 752 | 0 | 714 (14.3%) | 0 | 95/48/54 | 5,608 | 9,998 keys, 1.06 MB | 113 s |

**Asserted on every run (all pass):**
- No request has two documents on the device.
- Nothing is left non-terminal.
- Request keys are unique, with one model call per answer.
- Each answered request ends in **exactly one** settled state: on the device once, failed, or abandoned.
- Nothing reported failed or abandoned is on the device.
- Nothing composed before a lock is delivered.
- Stored responses and PDFs are cleaned up (≤ 4 activation keys).
- Storage grows by exactly 2 keys per command (213 B per request, linear).

The normal workload also requires all n delivered, exactly n uploads, no refusal and **no owner intervention**.

**Reproducibility:** the same seed (4242, 500 requests, failure workload) gives an identical outcome: keys, failed, abandoned, device copies, owner count, restarts, cancels, locks and uploads. Seed 4243 differs.

**Owner-intervention frequency (§K investigation):**
- It is 0% with no faults.
- Under failure injection it settles at 14.3–14.7% for n ≥ 2,000. This equals the injected rate of "disconnected and not stored" outcomes, which is 1 in 7.
- A stored-then-lost upload is settled automatically, because reconciliation reports it present.
- A disconnected upload is reported absent. Under S6-I05 an absent listing is not proof, so it must go to the owner.

The frequency is therefore set by how often the transport fails ambiguously, not by the bridge. It can be reduced only by a transport that tells "not sent" apart (Agent 1) or by stable-identifier reconciliation (S6-I08). Relaxing the "absent is not proof" rule is **not** recommended.

**Diagnosed during CP5 (test correction, not a product defect):** the first version of the settlement equation added cancelled requests as a separate term, and failed at all four sizes. The diagnosis at n = 500 showed two things.

1. **A pre-reservation cancel defers rather than refuses.** A handle whose signal is already aborted reserves nothing and calls no model. The command stays on the page and is answered at the next scan, which is correct and leaves nothing half-done. In the failure runs, 1–2 commands were never answered because the synthetic page was rewritten before a rescan, a workload artefact. That is why answered < n.
2. **"Abandoned" is mostly stale-epoch refusals.** Ambiguous uploads held before a lock/unlock, and later marked "absent" by the owner, are released into the old epoch and abandoned, never re-uploaded under the new one. This follows A2's rule ("never under a different lock epoch"). None of them is on the device.

In this workload the owner acts only at the end, so abandonment is maximal. An owner who answers promptly would see fewer abandoned requests.

**Cross-process acceptance for A1's future versioned store:** there are 8 skipped specifications (PENDING; real separate OS processes required):
- atomic `putIfAbsent` across 8 processes;
- stale-version CONFLICT;
- no torn record after kill mid-write;
- durability after an acknowledged write;
- two coordinator processes deliver once (K-1);
- a lock is visible across processes;
- deletion is not undone by an in-flight write;
- Windows sharing and rename semantics (sequential, on the owner's laptop, only when separately authorized).

**Everything in §K above is in-memory mock evidence. None of it shows cross-process persistence.**

## Checkpoint 6: re-verification at the later heads (comb5; not a new review cutoff)

The Agent 9 suite was run **unchanged** on comb5: A1 `31604ef`, A2 `73e4584`, A3 `81bf1bb`, A4 `47ec426` and A11 `2f8deef`. The result was 410 tests: 345 pass, **0 fail**, 22 skipped and 43 todo. **10 todo tests now pass:**
- R9-B02, B03, B04;
- R9-P01 (user-visible), P01d, P01g;
- R9-P07, P08, P09;
- S6-G14.

They stay `defect()` todos, because the comb4 cutoff still fails them and the assertions must not change. Conversion waits for the owner's acceptance of a new cutoff. Final report §19.

**R9-P01 at A3 `81bf1bb`, still open and release-blocking:**
- Three of the four P01h phrasings are now right:
  - "How much did the momentum change?" gives Δp = 8.0;
  - "By how much does its momentum increase?" gives 9.0;
  - the kinetic-energy change gives 40 J.
- "A 4 kg cart's velocity changes from 2 m/s to 5 m/s. Calculate the momentum change." is still answered **"p = 20 kg·m/s"**, verified-checked. The final momentum is reported as the change; the independent result is Δp = 4 × (5 − 2) = 12 kg·m/s.
- P01i (the magnitude of a rebound impulse) still fails.
- A wording nit, not a correctness defect: "ΔE_k = 40 J (a increase)".

**Unchanged at the later heads:**
- R9-M10: "Convert 180 degrees to radians" → 180, verified-exact.
- R9-M11: still "no solution".
- R9-L02, despite A2 P1e's SI-prefix and number-word equivalences.
- R9-B05, B06 and B02 adjacent.
- The A2 open set (X01–X04, R01, C01–C03, C05, D01, E01, G02, the I01 label).

**Repository suite, by identity** (comb4all → comb5all):
- 5 NEW-FAIL, all A1 `productionGate` platform refusals (Windows-only class).
- 2 base failures removed: the superseded "disabled" gate tests.
- Total: 114 → 117.
- No non-Windows failure exists at any head.

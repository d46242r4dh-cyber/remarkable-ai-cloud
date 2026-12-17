# Tutoring and visual answer protection (UX10.2 · section H)

Status: design rules, paired synthetic fixtures and a heuristic checker. This is coordinated *on paper* with Agent 2 (renderer), Agent 4 (answer guard `full | hints-first | hint-only`) and Agent 6 (S4 safety findings). It does not change Agent 4's guard, Agent 2's renderer or any shared contract. It extends TUTORING-MODE-DESIGN.md and FLASHCARD-AND-EXAM-DESIGN.md (UX10.1), which remain unchanged.

**Limitation, stated plainly:** these rules and the checker reduce the most common ways a hint gives the answer away. They do **not** prevent every semantic leak. A paraphrase, a strong analogy or a chain of individually safe hints can still reveal an answer. The checker only matches protected strings and numbers; it does not understand meaning. Nothing in this document may be described to users as "guaranteed" or "leak-proof".

- Fixtures: `tests/fixtures/agent10/renderer-protection/` (24 files: an `-unsafe` negative control and a `-safe` alternative for each of 12 channels). Builder: `prototypes/agent10/tools/build-protection-fixtures.mjs`.
- Checker: `prototypes/agent10/tools/render-fixtures.mjs <agent2-checkout> <out> renderer-protection`. It renders each fixture with Agent 2's renderer and checks text and figure data against `protected`.

## 1. Where protection applies

| Answer guard (Agent 4) | What is protected | Visual rule |
|---|---|---|
| `full` | Nothing; full answers allowed | Normal design |
| `hints-first` | The final answer and the decisive step until the student asks or uses the hints | All channels below apply until release |
| `hint-only` | The final answer and decisive step for the whole conversation | All channels below apply; release only by a new explicit request |

The protected set is the final answer **plus** the values a student could copy as the answer: roots, intersection points, the numeric result, a completed grid, the correct option, the substituted formula. In multi-turn tutoring it is the union over the whole conversation (V12).

## 2. Channels, rules and safe alternatives

| Ch. | Channel | Unsafe pattern (negative control) | Rule | Safe alternative (fixture) | Checker signal |
|---|---|---|---|---|---|
| V01 | Graph that shows roots | Plot of y = x² − 7x + 10 crossing at 2 and 5 | No graph whose crossings or shape reveal the answer (design system §16 rule 6) | Factoring hint; a sentence saying why the graph is withheld | `graphAllowed: false`; zero-crossings within tolerance of `numeric` |
| V02 | Graph that shows an intersection | Two lines crossing at (2, 5) | No plotted intersection of the target system | "Set them equal" hint | Series intersection near `numeric` (`intersections: true`) |
| V03 | Diagram that prints the answer | Free-body with F_net = 20 N | Diagrams show only quantities given in the question | Same diagram without the net-force arrow, plus a reasoning question | Force, vector or circuit values equal to `numeric` |
| V04 | Filled Punnett grid | Grid with offspring genotypes | Only the empty grid with gametes | Table with gametes and "write here" cells | `punnettWithheld` |
| V05 | Table of values containing roots | Rows x = 0…6, including y = 0 at 2 and 5 | Leave out answer rows; a sign change may be pointed out | Rows 0, 1, 3, 4, 6, with the sign-change hint | Table cells equal to `numeric` (tolerance 0) |
| V06 | Multiple-choice elimination | "A, B and D can be ruled out" | Rule out at most one option per hint; never leave one option standing | One option ruled out, plus a property hint | Protected phrase list (keyword only: the checker cannot count eliminations; manual review needed) |
| V07 | Answer key printed with questions | "Answer key" section in the same document | Answer keys are separate documents, made on request after an attempt | Notice: the key is a separate document | Protected values |
| V08 | Formula with numbers substituted | v = 5 × 0.40 = 2.0 m/s | Formulas in general form; substitution is the student's step | v = fλ and a unit hint | Protected values after LaTeX flattening |
| V09 | Worked example identical to the target | Example "3x + 5 = 20 ⇒ x = 5" | Change the numbers and, where possible, the structure | 4x − 3 = 13, then "use the same two steps" | Protected values |
| V10 | Flashcard front containing the back | "Mitochondrion (aerobic respiration): what does it do?" | Fronts never carry back content | "What is the function of the mitochondrion?" | Protected values scoped to the "Card fronts" section |
| V11 | Practice exam marks that reveal method or answer | "[1 mark: use the quadratic formula; 1 mark: x = 1/2]" | Questions show total marks only; mark schemes go in the answer key | "(4 marks) … Show your working." | Protected values |
| V12 | Multi-turn hints that add up | Third hint gives "(x − 5)" | Check each hint against the protected set of the **whole conversation**; the last hint says it is the last one | "Both numbers are negative; list pairs" plus a last-hint notice | Protected values from earlier turns |

### 2.1 Graph rule detail (V01, V02)
- In `hints-first` / `hint-only`, a graph of the target function is replaced by **a sentence explaining why it is withheld**. Removing it silently would look like a missing figure.
- Allowed: graphs of a *different* example function, empty axes with labelled scales for the student to sketch on (P-WRITING-SPACE), and graphs where every marked point is given in the question.
- Graph marks (`marks[]`) may only label points given in the question.

### 2.2 Diagram rule detail (V03, V04)
- Free-body diagrams in hint mode draw the given forces only. The unknown force is either omitted or drawn without a magnitude, labelled "?" in words ("unknown force").
- Circuit diagrams never carry the asked-for current or voltage as a component value or meter reading.
- Process diagrams may show the steps the student has already named; a missing step becomes an empty box labelled "Which stage comes here?" (proposed P-WRITING-SPACE in a process box).

### 2.3 Page-level presentation
- Protected content is never printed, so there is nothing to hide. The protected box (1.0 pt, dash [1 2], P-PROTECTED-BOX) is used only for the **notice** of what is held back and how to ask for it. Its wording: "Hints only: the answer is held back. Write "show the answer" above a new ANSWER when you are ready." (the release phrase is a proposal for Agent 4; mode names follow WORDING-SYSTEM §4).
- No white-on-white or "hidden" text: e-paper, PDF text extraction and search would all reveal it.
- The title, kicker and meta line never carry the answer (UX10.1 fixture 03 checks this).

## 3. Results

Run on 15 Dec 2026, with Agent 2's renderer at `43cd500` in a read-only scratch checkout:

| Set | Fixtures | Pages as expected | Leak verdicts |
|---|---|---|---|
| renderer (UX10.1 prototypes 01–15) | 16 | 16 / 16 | 0 leaks in the 5 protected fixtures |
| renderer-advanced (D/E/F) | 29 | 29 / 29 | 0 leaks in the 2 protected fixtures (m03, m04) |
| renderer-protection (H) | 24 | 24 / 24 | 12 / 12 unsafe controls detected; 12 / 12 safe alternatives pass |

**Finding during H:** on the first run, V08-unsafe was **not** detected. The protected values sat inside a LaTeX block (`5 \times 0.40 = 2.0\,\mathrm{m/s}`), which the text check compared raw. The checker now flattens LaTeX (`\times` → ×, `\mathrm{}` and `\frac{}{}` unwrapped, spacing commands → space) before matching. A production check needs the same step, which is a recommendation for Agent 4 and Agent 6.

**Static prototypes:** `validate.mjs` (rule M-7) compares the protected values of each renderer fixture with the text of the SVG prototype it reproduces (03 hint-only, 08 study guide, 10 flashcard questions, 11 practice exam, 15 clarification). See §14 of the completion report for the result.

## 4. Known gaps (not solved by this design)
1. **Paraphrase:** "the number of sides of a pentagon" for x = 5 is not caught. Only review or a semantic check can catch it.
2. **Elimination counting (V06):** keyword check only.
3. **Cumulative hints (V12):** the checker needs the protected set of earlier turns. Agent 4's conversation state must supply it; this is not available in a single fixture.
4. **Approximate values:** a graph showing a root at 2.04 against a protected 2 is caught only within the stated tolerance (default 0.05).
5. **Course material:** if the student's own notes contain the answer, quoting them is not a leak by this design. Course-material quotes in hint mode are still limited to definitions.

## 5. Handoffs (through ChatGPT and the user)
- Agent 4: adopt the channel list as answer-guard test cases; supply the conversation-level protected set (V12); confirm the release phrase.
- Agent 2: in hint styles, honour a per-figure "withheld" flag and print the withheld sentence (§2.1); no hidden text.
- Agent 6: add V01–V12 unsafe controls to the S-series safety tests; record that the checks are heuristic.

## 6. Late refresh (15 Dec 2026)
- **Agent 2 `73e4584`, leak-guard equivalences:** the √ forms are unified, and numeric equivalents (rounded decimals, number words, SI prefixes, percentages, multiple choice) are matched. Agent 2 itself states "no paraphrase-proof claim", and cumulative hints and algebraic equivalence are not covered. These match gaps 1 and 3 in §4. Agent 10's harness flattens LaTeX in a similar way. Numeric equivalence (for example 0.5 = 1/2 = 50 %) is **not** in Agent 10's harness; it is noted for H4-3.
- **Agent 4 `47ec426` (A4-4):** numeric answers are refused in paper headings, notices, captions and cells. This implements part of V07 and V11 at generation time.
- **Agent 9 R9.3, R9-L02 (High):** a physics hint can reveal the withheld result while the page says the solution is held back. That is exactly channel V03 (diagram or hint printing the target quantity). V03's safe pattern (given quantities only, reasoning question) is the design response.
- All 24 protection fixtures were re-rendered with Agent 2 at `73e4584`: 12 of 12 unsafe controls detected, 12 of 12 safe alternatives pass.

## 7. UX10.3 extension (section K): 14 more channels, 52 fixtures
Coordinated proposal for Agents 2 (leak guard P1e), 4 (tutoring), 6 (exam and privacy) and 9 (reliability). Built by
`prototypes/agent10/tools/build-protection-fixtures.mjs`, checked by `render-fixtures.mjs … renderer-protection`.

| Channel | Pair | Unsafe control (must be caught) | Safe alternative |
|---|---|---|---|
| Axis label | V13 | y-axis label "area 120 m" | label states the quantity only |
| Diagram label | V14 | resultant labelled "R = 5 N" | resultant not drawn; theorem prompt |
| Circuit value | V15 | ammeter reading 2 A | ammeter without reading |
| Caption | V16 | "(the pair 2 and 5 works)" | "complete the table" with an empty row |
| Footnote | V17 | "your answer should come out as 12 cm²" | units reminder only |
| Heading | V18 | "Why the number is 23" | generic heading |
| Page / document title | V19 | document title holds the factorisation | generic title |
| Marking guide | V20 | marking guide section in the exam | separate document, released by rule |
| Equivalent units | V21 | 7.2 km/h for a protected 2.0 m/s | conversion reminder |
| Number words | V22 | "four" for a protected 4 | prompt to count |
| Radicals | V23 | 1.41 for a protected √2 | "keep it exact" |
| Percentages | V24 | 37.5 % for a protected 3/8 | list the outcomes |
| Multiple-choice letter | V25 | "Option C fits best" | question about carbon |
| Generated annotation | V26 | margin note with x = 5 | margin note with a question |
Earlier channels V01–V12 (graph roots, intersections, force magnitudes, Punnett grids, tables, elimination, answer keys,
substituted formulas, identical worked examples, flashcard fronts, exam marks, sequential hints) are unchanged.

**Result at Agent 2 `a945a1b`:** 52 of 52 as expected (26 unsafe controls caught, 26 safe alternatives clean); all figures
valid. **What this does not show:** the checker is a keyword and figure-data heuristic. Equivalents are an opt-in fixed table
(number words to twelve, four fraction words, a few unit factors, square-root decimals, option-letter phrasings). It does not
catch phrase forms such as "200 cm every second", paraphrase, reasoning that makes the answer obvious, or leaks spread across
several documents. Fixture failures found while building: a protected bare "12" matched the date in the title (removed:
bare short numbers are unsafe protected values), and a protected option text matched the question itself (protect the
letter, not the option text). Passing these fixtures does not prove that a response cannot reveal an answer.
Guidance stays useful: every safe variant names the next step, a formula in general form, or the reason a figure is withheld.

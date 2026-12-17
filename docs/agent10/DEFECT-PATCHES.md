# Response defects: minimal patches and handoffs (Agent 10, functional implementation sprint, section D)

These are **proposals**. Every patched file belongs to **Agent 2**, so Agent 10 has applied nothing to them in this
repository. The patches were tested only in a scratch combined tree.

**Files**
- Exact diff: [`docs/agent10/patches/agent2-response-defects.diff`](patches/agent2-response-defects.diff), against A2 `f6cd879`.
- Apply tool for a scratch tree: `prototypes/agent10/tools/apply-defect-patches.py <scratch-tree> [ids]`. It refuses to
  patch this repository.

Defect IDs follow [DEFECT-IDENTITIES.md](DEFECT-IDENTITIES.md). No patch changes a shared contract (`src/contracts/`), a
threshold, the activation engine, the lock or delivery.

**Scratch trees:**
- First: origin/main `ed69d20` merged with A1 `507b6ed`, A2 `f6cd879`, A3 `d789e9f`, A4 `4b26809`, A5 `ee8d354`, A6 `6a06900`
  and A9 `bb3fc3f`.
- Final: the same, with A3 `b3a0efa`, A4 `5bbe1e6`, A6 `10c9032` and A9 `31a0fbc`.

## 1. F-R7 (INT-10, INT-19): furniture text size and contrast. File `src/output/compose/pdf/render.ts`

| Before | After |
|---|---|
| Footer 7 pt, ink 0.4 | 8 pt, ink 0.35 |
| Running header (page 2 onwards) 7.5 pt, ink 0.4 | 8 pt, ink 0.35 |
| Figure notes and "Notation not typeset" 7.5 pt, leading 10 | 8 pt, leading 10.5 |

This is the design-system minimum (8 pt; ink no lighter than 0.35). Nothing else moves. The footer sentence still fits one line
at 8 pt.

## 2. INT-17: indented working lines. File `src/output/compose/pdf/render.ts`

`wrapText` drops leading spaces, so Agent 3's working lines (`"\n   " + step.math`) print at the same indent as the numbered
step. The patch renders a paragraph line by line, and a line that starts with two or more spaces is drawn 14 pt in
(`indent.step`) and wrapped 14 pt narrower. Lines without a leading indent take exactly the path they take today. The
output-side command check (`renderChecked`) is unchanged and still checks every baseline.

## 3. R-C1 (R9-E01, INT-06): a clarification instead of an empty paper or a failure. File `src/ai/answerFlow.ts`

**Status (16 Dec 2026): applied upstream.** Agent 2 landed this patch at `7153a1f` (on its branch, not merged), using the
wording below exactly. Agent 9 verified R9-E01 (#10 7756765029) and Agent 5 checked it (#9 7756504085). The patch tool's
R-C1 hunk is no longer needed on an Agent 2 head at or after `7153a1f`.

Agent 4 fixed its half at `5bbe1e6`. When no named topic has questions, `practiceExam` now rejects with `StudyError` code
`NEEDS_CLARIFICATION` (field `topics`), so no empty paper is produced. Agent 2's flow still turns every rejection into
`failed` / `internal`, so **nothing reaches the tablet**. Agent 9's R9-E01 acceptance test (`31a0fbc`, a todo) checks exactly
this.

The patch:
1. maps `NEEDS_CLARIFICATION` to Agent 2's existing topics clarification ("Please name the topics", warning `clarify-topics`);
2. composes the same clarification for an empty paper, in case a question bank returns one instead of refusing.

Any other rejection still fails as before. The paper path, the answer-key rules and the leak check are unchanged. The
clarification sentence is the one Agent 10's adapter P8 already prints.

Partly unknown topics ("linear equations, fractions"): Agent 4's new `practiceTopicCoverage(topics)` returns the uncovered
labels. Saying so on the paper is a small Agent 2 follow-up, with no Agent 10 patch. Suggested wording: "This paper has no
questions on: {topics}."

## 4. INT-18: one answer per response. File `src/ai/chatbot.ts`

Agent 2 already leaves out the model's own 'answer' section when an engine result exists. The patch applies the same rule
when the solver's **curated reference has an Answer** (heading `Reference (curated) — Answer`). The model's explanation and
steps are still added. A warning says so: "The curated reference is shown as the answer; the AI provides the explanation
only." This mirrors the engine case's wording.

**Owner decision:** whether a curated reference should outrank the model answer is a product choice for Agent 2 and Agent 3,
with ChatGPT and the user. The patch implements the conservative option: the deterministic, non-AI text is the answer. The
other option is to keep both, labelled. That option already exists, and it is the defect.

## 5. INT-05: genetic crosses reach the biology engine. File `src/context/subject.ts`

The biology lexicon gains:
- genetic-cross words: phenotype, genotype, Punnett, heterozygous, homozygous, dominant, recessive, offspring, monohybrid,
  dihybrid, test cross;
- genotype crosses, as pairs of the same letter: "Aa x Aa", "AaBb × aabb".

"Cross Aa x Aa. What is the ratio of phenotypes?" then classifies as biology. Agent 3's solver returns its verified result:
"phenotype ratio 3 dominant A : 1 recessive a", with a passing count check. Before the patch the answer was model-only.

The classifier still selects only a strategy and never triggers anything (its header rule).

## 6. INT-03: honest section-level evidence labels. File `src/output/compose/evidence.ts`

Agent 2 already picks labels from Agent 3's published headings ("Not supported", "Undefined", "Verification"). The patch
adds one internal kind, `engine-background`, for engine sections headed **Key concepts, Notes, Exam tips** or **About this
answer**. Its label is:

> Background from the calculation engine (not a calculated result)

These sections are reference text, not computed results, so they no longer carry "Verified by the calculation engine". The
"includes rounded or approximate values" suffix applies only to the engine result kinds, so it no longer lands on them
either. Results, steps, verification, graphs and diagrams are unchanged.

`EvidenceKind` is Agent 2's own type in `src/output/compose/evidence.ts`, not a shared contract. Agent 3's proposal 9.4 (a
per-section provenance field in the contract) remains the long-term option for Agent 5.

## 7. INT-09: alternative-reading clarification (handoff, no patch)

A minimal patch cannot connect this: the shared `RecognizedBlock` has no alternative readings, and the answer flow never sees
the ensemble's `ClarificationTarget`. Any patch would invent a shared contract. What is ready:

- Agent 10's `alternativeReadingDocument(target)` (`prototypes/agent10/interface/states.mjs`) turns a `ClarificationTarget`
  with reason 'conflict' and two options into the G04 wording. That wording goes through Agent 2's own
  `composeClarification` and renderer (scenario L18 passes).
- Decision needed (owner, A5, A2): how a `ClarificationTarget` reaches the answer flow. Either a field on the recognition
  result, or the ensemble recognizer passing it alongside.

## Results

| Check | Without the patches | With the patches |
|---|---|---|
| `integration-layouts.mjs --present`: 18 scenarios through Agent 2's real pipeline (Agent 9 harness, mock recognizer) | 18 failed checks: 16 × text below 8 pt, L06 genetics, L17 empty paper | **0 failed checks** |
| Smallest text at 226 dpi (`readability-226.mjs`, 16 documents) | 7 pt = 22 px, ink 0.4 | **8 pt = 25.1 px** (x-height 13.1 px), no ink lighter than 0.35. INT-20 remains (low) |
| L04 physics, working lines | at the step's indent | 14 pt in, under their step |
| L05 osmosis | curated "Answer" and model "Answer" | one answer (the curated one) and the model's explanation |
| L06 genetic cross | general subject, model-only, "not verified" | biology engine, "3 dominant A : 1 recessive a", **verified** (count check passed) |
| Key concepts, Notes, Exam tips, About | "Verified by the calculation engine" | "Background from the calculation engine (not a calculated result)" |
| Full suite `npm test` (5260 tests) | 124 failing, 91 todo | First run: the same 124, plus 8 in Agent 2's P1e clipping test. The 8 pt page-2 header reached 0.4 pt into the 20 pt margin; the header now sits 1 pt lower, and `tests/unit/compose` passes 246/246. Two todo tests now pass: Agent 9's **R9-E01** and Agent 5's **[root, R-C1]**. **Confirmation run with the final patch set: 5260 tests, the same 124 failures, no new failure, and the two todo tests passing.** |
| Full suite `npm test` at the **final heads** (A3 `b3a0efa`, A4 `5bbe1e6`, A6 `10c9032`, A9 `31a0fbc`; 5298 tests) | 124 failing, 87 todo | **The identical 124 failures (same list), no new failure.** Agent 9's R9-E01 and Agent 5's [root, R-C1] todo tests pass. |
| `integration-layouts.mjs --present` at the final heads | 18 failed checks: 16 below 8 pt, L05/L06, and L17 now `failed (internal)` (Agent 4's refusal reaches no clarification) | **0 failed checks** |

The 124 failures present without the patches are existing ones at these heads. Grouped by message:
- 67 storage tests refused on this Linux tree ("unsupported platform"; more as "not a drive path");
- 28 "test root must not overlap the project directory";
- 17 Agent 6 S9 kit cases with no D4/D5 binding ("no D4/D5 implementation to test");
- 10 cases awaiting Agent 1's helper transport.

The patches change none of them.

## Who applies what

| Patch | Owner | Shared contract? | Decision needed |
|---|---|---|---|
| F-R7 | Agent 2 | no | none (design-system minimum) |
| INT-17 | Agent 2 | no | none |
| R-C1 | Agent 2 (Agent 4 informed) | no | none. **Applied** at A2 `7153a1f` with this wording; verified by A9 (#10 7756765029) and A5 (#9 7756504085) |
| INT-18 | Agent 2 (Agent 3 informed) | no | whether the curated reference outranks the model answer (product choice) |
| INT-05 | Agent 2 | no | none (the classifier selects a strategy only) |
| INT-03 | Agent 2 (Agent 3 informed) | no (Agent 2's own `EvidenceKind`) | label wording is Agent 10's and is given above; Agent 5 may prefer A3 proposal 9.4 later |
| INT-09 | Agent 2 + Agent 5 | **yes** (how a `ClarificationTarget` reaches the flow) | owner and Agent 5 |

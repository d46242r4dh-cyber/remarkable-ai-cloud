# Response layout and interface integration review

Agent 10 · 15 Dec 2026 · synthetic inputs only. No tablet, no model call, no new dependency, no shared-contract or
production change. Agent 10 did not write a renderer or a pipeline: everything below was produced by the other agents'
existing code.

## 1. What was tested

**Reviewed heads:**

| Agent | Branch head | Notes |
|---|---|---|
| A1 | `8cc92cc` | contains `8c838ea` |
| A2 | `109d12a` | |
| A3 | `bdbf998` | |
| A4 | `29175a8` | |
| A5 | `4a39405` | |
| A9 | `cc382e7` | |
| main | `ed69d20` | |

All of them merge without conflict into a **scratch combined tree**. It is never pushed and is not a production merge.

**Pipeline exercised** by `prototypes/agent10/tools/integration-layouts.mjs`, through Agent 9's independent harness:
1. Synthetic page lines.
2. A2 activation: ANSWER detection, lock, ledger.
3. A2 context analysis.
4. A2 chatbot with A3 solvers (`createScienceSolvers`).
5. A2 study policy.
6. A4 study service, for practice papers.
7. A2 compose.
8. A2 `renderResponsePdf`.
9. A2 delivery coordinator.
10. Mock device.

**Stand-ins:**
- The recognizer: text is supplied, not read from ink, and is labelled MOCK in every response.
- The model: scripted replies.
- The device: the shared mock.

### Working versus mocked

| Stage | Status in this review |
|---|---|
| Handwriting recognition | **Mocked.** A1 real accuracy is 44.4% against a 90% target (`8c838ea`). Every response carries the MOCK label. |
| ANSWER detection, lock and ledger | **Working code** (A2), on synthetic strokes |
| Context analysis and clarification decision | **Working code** (A2) |
| Maths, physics and biology engine | **Working code** (A3) |
| Explanation text | **Mocked** (scripted model). No local model is approved. |
| Study policy, hints and withheld answers | **Working code** (A2) |
| Practice papers | **Working code** (A4 through A2) |
| Composition and PDF rendering | **Working code** (A2) |
| Delivery to the tablet | **Mocked** device. The ledger and delivery states are real code. |
| PC companion | **Static prototype** (`prototypes/agent10/companion/`). Its wording is now mapped to real states (§4). |
| Agent 10 tablet pages G01–G11, H01–H03 | **Static specifications.** The pipeline uses Agent 2's composer layout, not these files. |

## 2. Response layouts: results (17 scenarios)

| # | Layout | Outcome | Pages | Result |
|---|---|---|---|---|
| L01 | General AI answer | composed | 1 | **INT-01** heading garbled |
| L02 | Maths, engine verified (`2x + 3 = 11`) | composed | 2 | INT-03, INT-04 |
| L03 | Maths, quadratic | composed | 2 | INT-03, INT-04, INT-07 |
| L04 | Physics (`F = ma`) | composed | 3 | INT-03, INT-04, INT-07, INT-08 |
| L05 | Biology explanation (curated) | composed | 2 | **INT-01** |
| L06 | Biology genetic cross | composed | 1 | INT-05: engine not reached; honestly labelled "not verified" |
| L07 | Step-by-step tutoring | composed | 1 | OK. Solution held back; "Step — Step 1" (INT-11) |
| L08 | Hint | composed | 1 | OK. Answer withheld |
| L09 | Check my work | composed | 1 | OK. No "your work is correct"; only model text shown (§3 note) |
| L10 | Uncertain number (confidence 0.42) | unreadable | 1 | **No answer generated** (correct); **INT-02** label |
| L11 | Incomplete question | clarification | 1 | Correct decision; **INT-02** |
| L12 | Nothing above ANSWER | unreadable | 1 | Correct decision; **INT-02**; empty question heading (INT-15) |
| L13 | Unsupported question | composed | 1 | Engine says "no result (nothing was invented)"; INT-03 ("Calculated by the engine's rules") |
| L14 | AI locked | no document | — | OK. Nothing generated or sent |
| L15 | Model failure | failed (`provider-failed`) | — | OK. Nothing sent, no automatic retry |
| L16 | Practice paper (A4) | composed | 2 | OK. Questions only, answer key separate; one topic dropped (INT-06) |
| L17 | Practice paper without topics | composed | 1 | **INT-06** (= R9-E01): an empty paper is delivered |

**Checks that passed in every delivered document:**
- grayscale only (no colour operators);
- no standalone command line;
- page footer on every page;
- the MOCK label is present, except on practice papers (INT-16);
- uncertain recognition never produced an answer (L10).

The page images were inspected and are readable: clear hierarchy, evidence label under each heading, and no
overlapping text.

**Fixture regression at A2 `109d12a`:**

| Fixture set | Result |
|---|---|
| renderer | 16 of 16 |
| renderer-advanced | 29 of 29 (two informational figure notes) |
| renderer-protection | 52 of 52 (26 leaks caught, 26 safe alternatives clean) |
| renderer-remediation | 18 fixtures, 1 unexpected result: **F-R8 is fixed** (§3) |

## 3. Defects found (actual, reproduced at the heads above)

P1 means it makes a response misleading or unreadable. P2 means it loses correct content or shows content wrongly.
P3 is wording.

| Id | Pri | Owner | Defect | Evidence |
|---|---|---|---|---|
| INT-01 | **P1** | A2 | `chatbot.ts:37` defuses model section **headings** with the line rule. Every model section whose heading is "Answer" (the `answer` role's default) prints as **`the command word “ANSWER”`**. Compose already has the right rule (`safeHeading`: "Answer" → "Final answer", C-28); the chatbot bypasses it. | L01, L05 |
| INT-02 | **P1** | A2 | Clarification and "could not read" documents are labelled "General knowledge (AI-generated, not verified)" and end with "This answer was generated by a local AI model", although **no model was called** (0 calls). `compose.ts:175` sets `source: 'general-knowledge'`. Same as Agent 5 I8-F2, still TODO. | L10–L12 |
| INT-03 | **P1** | A2 + A3 | The evidence label is applied per section from `source`, so "Verified by the calculation engine" also appears on **Key concepts, assumptions (Notes) and About this answer**. These are not calculated results. "includes rounded or approximate values" is added to an exact `x = 4` because A3's boilerplate contains the word "rounded" (`evidence.ts` `APPROXIMATE`). An unsupported result is labelled "Calculated by the engine's rules" although nothing was calculated. | L02, L03, L04, L13 |
| INT-04 | **P1** | A2 (+A3) | ✓ in A3 verification strings prints as **"?"** in every engine-verified maths and physics answer (F-R1, OD-G2). | L02–L04 |
| INT-05 | P2 | A2 | `classifySubject` returns `general` (confidence 0) for genetic crosses ("Cross Aa x Aa…") that A3's biology solver accepts (canHandle 1). The verified biology result is never reached; the answer is model-only. | L06 |
| INT-06 | P2 | A2 + A4 | "Make me a practice paper" is taken as a topic and an **empty** practice paper is delivered (R9-E01 still open). An unknown topic ("fractions") is dropped without saying so. The existing wording "Please name the topics" should be used instead. | L16, L17 |
| INT-07 | P2 | A3 | Ambiguous or transcript notation in engine text: `x = 5/2 ± √1/4` (is it √1 ÷ 4 or √(1/4)?), `x + -5/2`, and `x^2` and `m/s^2` beside `x²` and `m/s²` in the same answer (F-R4 class). | L03, L04 |
| INT-08 | P2 | A2/A3 | The physics free-body "Diagram" is printed as a text description, and no figure is drawn (R9-G01). | L04 |
| INT-09 | P2 | A2 (+owner/A5 for the contract) | Alternative readings cannot reach a response. The shared `RecognizedBlock` has no alternatives, and A2's `selectClarification` (ensemble) is not used by the answer flow. The Agent 10 two-reading clarification ("Did you mean 3.5 or 35?", RECOGNITION-REVIEW-UX §2 and G04) therefore **cannot be connected**; users get the generic "could not be read reliably". Agent 10 proposes no contract change. | code review, L10 |
| INT-10 | P2 | A2 | Footer text is 7 pt in all 15 delivered documents; the design system minimum is 8 pt (F-R7). | all |
| INT-11 | P3 | A2 | Role prefix doubles the model heading: "Step — Step 1". | L07 |
| INT-12 | P3 | A2 | An uncertain line is marked only by the symbol "[?]". The plain-text output already uses the word "(uncertain)"; the PDF should too (design system §8: a marker is never alone). | L10 |
| INT-13 | P3 | A3 | Repeated phrases: "Substitution into the original equation: Substitute into the original equation", "Newton's second law: Newton's second law", "(…recognize.).)". | L02, L04, L13 |
| INT-15 | P3 | A2 | "Your question (as recognized)" heading with nothing under it. | L12 |
| INT-16 | P3 | A2 | Practice papers omit the MOCK recognition label, although their topics came from mock recognition. | L16 |

**Fixed since UX10.3:** **F-R8.** At A2 `109d12a` the renderer checks what it actually drew (`renderChecked`, `pdf/render.ts`). It rebinds command words and, if that fails, withholds the block. The remediation pair `rem09` passes before and after.

The fail-closed notice can leave a dangling instruction ("Write it on its own line…") when the withheld block was the
subject of the next sentence. Only command-teaching text triggers this; Agent 10's reference pages already use the
bound form.

**Note on check my work (L09):** the delivered document shows only the model's comment. Whether A3's detected mistake (`2x = 14`) is withheld by the study policy or not computed in this mode was not established here; Agent 2 and Agent 3 should confirm. The response does not claim the work is correct.

## 4. Application status: existing wording connected to real states

`design/agent10/state-wording.json` maps **every value** of the application's state types to existing Agent 10 wording.
- **Types (8):** `LedgerState` 13, `DeliveryStatus` 12, `EventOutcome` 5, `FlowResult.status` 3, `ProcessingScope` 3, `RecognitionFailure` 4, `ChatErrorCode` 6, `LockSource` 3. That is 49 values in total.
- **Wording sources:** design-system state catalogue, companion pages, UX10.3 §5 answers.
- `prototypes/agent10/tools/check-state-wording.mjs <tree>` reads the unions from source and fails if a state has no wording, if wording is stale, or if a rule is broken.
- **Rules checked:** unknown or none is shown as Locked; "Sent" is never "confirmed"; cancelled is never "deleted"; no promised automatic retry.
- **Result at A2 `109d12a`:** all 49 values worded. A mutation run confirms it catches a missing value and two rule breaks.

| Requested status | Real state | Wording |
|---|---|---|
| Recognition in progress | **none**: happens inside one `flow.handle()` call | "Working" only; step detail is not reported (see below) |
| AI processing / response generation | `processing` (one state for both) | "Working on page {page} since {time}." |
| Delivery pending | `composed`, `delivery-pending`, `retry-later` | "Ready to send…" / "Sending." / "Not sent yet…" |
| Delivery confirmed | `delivered`, `already-present` | "Sent." (transport accepted it; never "confirmed on the tablet") |
| Delivery uncertain | `delivery-unknown`, `needs-reconciliation`, `needs-owner`, `held-*` | "Sent, check needed. Look in the AI Responses folder…" |
| Failed / cancelled | `failed` + `ChatErrorCode` / `RecognitionFailure`; `abandoned*` | "Not answered: …" / "Cancelled · not sent." |
| AI locked or inactive | `ProcessingScope` `none` / `unlock-only`; `LockSource` | "Locked." (unknown → Locked, "status could not be confirmed") |

**Static only, not supported by the pipeline:** the companion Activity line "reading handwriting (step 1 of 4)". There is no
progress report. The application must show "Working" without steps until Agent 2 reports stages. **No status is
invented.**

## 5. Required changes from other agents

These are requests only, through ChatGPT and the owner. No other agent's file was edited.

- **Agent 2:**
  - INT-01: use the heading rule in `chatbot.ts`, so "Answer" becomes "Final answer".
  - INT-02 / I8-F2: give clarification and unreadable documents a non-AI source, for example a standard response label.
  - INT-03: label rules, together with Agent 3.
  - INT-04 / F-R1: ✓/✗ glyphs, or convert them to words.
  - INT-05: classify genetic crosses as biology.
  - INT-06: fail closed to the "Please name the topics" clarification when a paper has no questions.
  - INT-09: decide whether the answer flow uses `selectClarification`. Any contract change needs the owner and Agent 5.
  - INT-10 / F-R7: 8 pt furniture.
  - INT-11, INT-12, INT-15, INT-16.
  - A progress report if step detail is wanted on the PC.
- **Agent 3:**
  - INT-03: tag concept, assumption and about sections as not engine results.
  - INT-07: unambiguous roots (`√(1/4)` or `1/2`), no `+ -`, one notation per answer.
  - INT-13: duplicated phrases.
  - Return ✓ as data (OD-G2).
- **Agent 4:** INT-06: report unknown or unmatched topics, so the paper can say which topics were not covered.
- **Agent 5:** none new. I8-F2 matches INT-02. Keep `state-wording.json` in view when the PC application is wired.
- **Agent 9:** the 17 scenarios can be promoted to regression checks. INT-01 and INT-02 are cheap to assert, through the plain text of the composed response.
- **Agent 1:** none for layouts. Recognition accuracy (44.4%) remains the gate before any real use.

## 6. How to re-run

```
git worktree add --detach <scratch>/combo origin/main
(cd <scratch>/combo && git merge --no-edit <A1> <A2> <A3> <A4> <A5> <A9>)   # never pushed
ln -s <repo>/node_modules <scratch>/combo/node_modules
node prototypes/agent10/tools/integration-layouts.mjs <scratch>/combo <scratch>/out
node prototypes/agent10/tools/check-state-wording.mjs <scratch>/combo
node prototypes/agent10/tools/check-remediation.mjs <scratch>/combo <scratch>/rem
```

## 7. Production interface (update, 15 Dec 2026)

Heads re-run: A1 `8cc92cc`, A2 `a7070af`, A3 `c6ecef8`, A4 `19f7942`, A5 `84723ee`, A9 `50322fa`; Agent 8 `155cff1` for state wording only.

**Agent 3's wording is integrated.** `c1ed6ee` fixed INT-07, INT-13 and its part of INT-03. Through the presentation adapter, the printed pages show:

- `x - 5/2 = ±√(1/4) = ±1/2`;
- no "rounded" label on exact answers;
- the check as "Check passed: … (check passed)".

**Presentation adapter** ([PRESENTATION-ADAPTER.md](PRESENTATION-ADAPTER.md)). With `integration-layouts.mjs --present`, 18 scenarios run (17 plus L18), with 18 failed checks:

- 16 are the 7 pt footer (F-R7, A2);
- L06 is genetics (INT-05);
- L17 is the empty practice paper outcome (INT-06).

INT-01, INT-02, INT-04, INT-11, INT-12, INT-15 and INT-16 no longer appear on the printed page.

**INT-01 recommendation revised.** §5 asked for "Answer" to become "Final answer". Biology answers show that a curated "Answer" and a model "Answer" can appear in the same response (INT-18). Calling the model section "Final answer" would rank it above the curated one. The model heading should stay "Answer" (adapter rule P3). **Corrected in the functional sprint:** "Answer" on its own line is an ANSWER command to Agent 2's `commandLine()`, so it cannot be printed as a heading. Agent 2's output check would rebind or withhold it. Adapter rule P3 now prints "The answer", which reads as no command and ranks nothing. See [FUNCTIONAL-INTERFACE.md](FUNCTIONAL-INTERFACE.md) for the render wrapper.

**L18 · alternative readings** (direct composition: the answer flow does not call `selectClarification`, INT-09). Agent 2's `ClarificationTarget` becomes the existing G04 wording ([RECOGNITION-REVIEW-UX.md](RECOGNITION-REVIEW-UX.md) §4) and is passed to A2's `composeClarification` and renderer:

- "Please check one part of your question";
- the reason;
- "Did you mean:" with both readings numbered and quoted verbatim;
- "These two readings look similar but mean different things.";
- rewrite and write ANSWER again.

There are no per-reading meanings, because no field carries them. No reading is chosen. A conflict with fewer than two readings, or with readings that print identically, keeps A2's generic unreadable document. Both readings print, the page has no AI label and no "?" glyph, and it fails no check except the footer.

**Readability on the panel raster.** `readability-226.mjs` rasterizes all 16 delivered PDFs at 1404 × 1872 px (226 dpi), grayscale.

- Every page is exactly 447.3 × 596.4 pt and produces the panel raster. There is 0 ink in the outer 12 px.
- Body text is 10.5 pt (33 px). The smallest text is the 7 pt footer: 22 px, x-height 11.5 px, in 0.4 ink, which is lighter than the 0.35 text minimum (INT-19). The running header on pages 2 onward is 7.5 pt (design: 8 pt; part of F-R7). No other text is under 8 pt.
- Inks 0.3 and 0.35 fall on the same one of 16 levels (INT-20; low, no meaning is carried by grey).
- Visual inspection of L04 (physics, 3 pages) and L18: the pages read clearly at panel resolution. The working lines under numbered steps sit at the same indent as the steps (INT-17: A2's renderer trims the 3-space indent; the design calls for `indent.step` 14 pt).
- This is a raster check with pdftoppm, not the tablet's renderer or panel. Physical checks remain in the physical pack and are not authorized.

**New defects**: INT-17…INT-21, listed with owners in [PRODUCTION-INTERFACE-REQUIREMENTS.md](PRODUCTION-INTERFACE-REQUIREMENTS.md) §4.

Re-run:

```
node prototypes/agent10/tools/integration-layouts.mjs <scratch>/combo <scratch>/out --present
node prototypes/agent10/tools/readability-226.mjs <scratch>/out --png
AGENT10_TREE=<scratch>/combo node --test prototypes/agent10/tests/*.test.mjs
```

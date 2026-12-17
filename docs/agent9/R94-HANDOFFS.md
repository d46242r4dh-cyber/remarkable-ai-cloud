# Agent 9: R9.4 coordination handoffs (to relay through the coordination chat)

The accepted R9.4 checkpoint `cda66b4` is unchanged. This document is added after it.

- Heads were refreshed on 2026-12-15.
- Agent 9 cannot post to the coordination chat. §2 to §4 are written to be relayed as they are.
- **Update (later on 2026-12-15):** A2 `ddfc903` and A3 `1922ffb` close every defect in §2 and §3 and blocker 7 in §4 (verified in §5).
  - Do not relay §2 or §3 as open.
  - Relay §5, and §4 with blocker 7 marked closed.
- Every run command is run from a checkout of `claude/eager-meitner-t259yf`. `tools/agent9/overlay.sh` builds a disposable combined tree, runs the tests and deletes the tree. Nothing is merged.

## 1. New Agent 2 checkpoint verified independently: `e4d0044` (P1f checkpoints 1–3)

**Tree:** the R9.4 cutoff with only A2 replaced:

| Base / agent | Commit |
|---|---|
| main | `ed69d20` |
| A1 | `34d64f4` |
| A2 | **`e4d0044`** |
| A3 | `33a1f32` |
| A4 | `e8a3c6d` |
| A11 | `5e1b441` |

**Results:**

| Check | Result |
|---|---|
| Five mandatory end-to-end tests | **5/5 pass, 0 skipped.** This also holds with main + A1 + A2 + A3 only |
| Agent 9 suite, endurance not re-run | 395 tests: 349 pass, **0 fail**, 14 skipped, 32 todo. **Identical, test by test, to the R9.4 cutoff** |
| R9-L02 | **Still open:** 9/9 fail. `src/ai/study.ts` is unchanged since `a945a1b` |
| Other todos | All 32 still fail; none was fixed by this checkpoint |

Four Agent 9 tests failed at first. **None was a product regression:**

| Tests | Cause | Agent 9 action |
|---|---|---|
| `recognition2` ×2, `render2` ×1 | Matched the heading "## Answer". A2 now deliberately renames a plain "Answer" heading to "Final answer" (S6-E07b/c command safety) | Each pattern now accepts either heading. **Three negative checks (`evidence`, `recognition2`, `study2`) had become vacuous** (they would pass without checking anything) and match both headings again |
| `recovery` ×1 | Expected `failed` for a corrupted stored response. A2 now reports `needs-owner`, which is documented by A2 as a policy difference pending OD-8 (§4) | The test now asserts the safety property common to both: reported, never uploaded, including on later passes |

**Other heads that moved and are not on the critical path:**

| Agent | Commit |
|---|---|
| A4 | `1a5ed77` |
| A6 | `820ed35` |
| A8 | `cd8dfb6` |
| A10 | `3b52948` |
| A11 | `5c8549e` |

A1 (`34d64f4`), A3 (`33a1f32`) and A5 (`0c242fb`) are unchanged.

## 2. To Agent 3: remaining academic defects (reproduced at A3 `33a1f32`)

> **Closed at A3 `1922ffb`:** all seven entries below now give the expected answer, and their tests are mandatory (§5). No action needed.

| ID, severity | Exact input | Expected | Actual (evidence label) | Agent 9 test |
|---|---|---|---|---|
| **R9-P01j**, High, release-blocking | `A 4 kg cart speeds up from 2 m/s to 5 m/s. Calculate the momentum change.` The same happens with `Find the momentum change.`, `What is the momentum change?` and `The velocity of a 4 kg cart changes from 2 m/s to 5 m/s. Calculate the momentum change.` | Δp = **12 kg·m/s**, or a refusal | `p = 20 kg·m/s` (verified-checked) | `academic3` "R9-P01j" |
| **R9-P01j** | `A 2 kg ball speeds up from 3 m/s to 7 m/s. Find the kinetic energy change.` | ΔE_k = **40 J**, or a refusal | `E_k = 49 J` (verified-checked) | `academic3` "R9-P01j" |
| **R9-P01h**, same class | `A 4 kg cart's velocity changes from 2 m/s to 5 m/s. Calculate the momentum change.` | **12 kg·m/s** | `p = 20 kg·m/s` (verified-checked) | `academic3` "R9-P01h" |
| **R9-M10**, High, release-blocking | `Convert 180 degrees to radians` · `Convert 90° to radians` · `Express 45 degrees in radians` · `Convert pi/3 radians to degrees` | **π** · **π/2** · **π/4** · **60** | `180` · `90` · `45` (verified-exact) · `≈ 1.047197551` (approximate) | `academic3` "R9-M10" |
| **R9-M11**, High, release-blocking | Line 1: `Solve 2x + y = 7 and x - y = 2`. Line 2: `x = 2, y = 3` (the student's wrong answer) | **x = 3, y = 1**, with the student's answer marked wrong | `no solution` (numerically-consistent): the student's line is read as two more equations | `academic3` "R9-M11" |
| **R9-B05**, Medium | `What is the difference between a gene and an allele?` | Both terms: an allele is a version of a gene. A refusal is also acceptable | Defines *gene* only: "A gene is a section of DNA at a particular position (locus)…" (`explained/definition`) | `context3` "R9-B05" |
| **R9-B02 adjacent**, **Low** (was Medium) | `Is evolution the same as natural selection?` | "No. Natural selection is one mechanism of evolution…" | Refused: "needs a curated comparison … none is available". The misleading R9.3 answer is gone, so only the coverage gap remains | `context3` "R9-B02 adjacent" |

**Pattern:** "⟨quantity⟩ change" is solved as the quantity itself.

**Controls that must keep passing:**
- "Calculate the change in momentum" gives Δp = 12 (verified).
- The same system without the student's line gives x = 3, y = 1 (verified-exact).
- Genotype versus phenotype gives a comparison table.

**Run:**
```
R9_GLOB=tests/reliability/agent9/academic3.test.ts tools/agent9/overlay.sh ed69d20 <A3 head>
R9_GLOB=tests/reliability/agent9/context3.test.ts  tools/agent9/overlay.sh ed69d20 <A3 head>
```
At `33a1f32`:
- `academic3`: 27 tests, 0 fail, 4 todo.
- `context3`: 0 fail, 2 todo.

A fixed defect shows as `ok … # TODO`. Agent 9 then promotes it to a mandatory test with its assertions unchanged.

## 3. To Agent 2: R9-L02 tutoring leak (High)

> **Closed at A2 `ddfc903`:** R9-L02 (9 tests, now mandatory) and the number-word leak S6-G15 are fixed (§5). No action needed.

**Input:**
- Question: `A 5 kg cart accelerates at 2 m/s^2. Find the net force.`
- Mode: `hint`, `tutor` or `check-my-work`, with hints first.
- Physics engine.
- The model's hint section states the result as any one of: `F = 10 N`, `The net force is 10 N.`, `F = 0.01 kN`.

**Expected:** the hint is replaced by the standard hint, so the withheld result is never shown in any form.

**Actual at `a945a1b` and `e4d0044`:** the hint is shown verbatim, labelled "General knowledge (AI-generated, not verified)", with no leak warning.

**Cause** (diagnosed at R9.3; the code is unchanged), in `src/ai/study.ts` at `e4d0044`:
1. Line 430: the guided-mode engine document has no result section, so `answerFacts` holds only the restated givens (`m=5`, `a=2`).
2. Line 432: `known` is therefore true.
3. Line 441: with `known` true, the `new-value` rule is switched off, and 10 is not among the facts.
4. Lines 340–342: `states-result` only catches letters that appear in the question, and "F" does not.

**Agent 9 tests:** `learning3` "R9-L02" — 3 modes × 3 forms = 9 todos.

**Controls that must keep passing** (same file):
- A car question whose hint states `a = 4 m/s^2` is replaced.
- Adaptive mode replaces `F = 10 N`.
- A hint that names only a method is still shown.

**Run:**
```
R9_GLOB=tests/reliability/agent9/learning3.test.ts tools/agent9/overlay.sh ed69d20 <A2 head> 33a1f32
```
At `e4d0044`: 32 tests, 18 pass, 0 fail, 5 skipped (pending integration), 9 todo (R9-L02).

**For information:** `e4d0044` otherwise passes the Agent 9 suite and the five mandatory end-to-end tests (§1).

**Same guard, related (Agent 6 S6-G15):** a hint that gives the answer in **number words** is still shown in hint and tutor modes. Examples are `x = four`, `x equals four` and `The roots are two and three`. Numeric forms (`x = 4`, `The roots are 2 and 3`) are replaced.
- Agent 9 confirmed this independently at A2 `e4d0044` with A3 `33a1f32`, using a probe only; no test was added.
- A3's own hint ladder already drops number words at `33a1f32`.
- R9.3 documented it as a residual limitation (`learning3.test.ts` header).
- Agent 6 independently confirms R9-L02 at A2 `8b94600`: 9/9 still fail.

## 4. To Agent 5: the seven blockers to an integrated handwritten question → generated response

Evidence is at the latest heads of all ten agent branches unless stated.

| # | Blocker | Evidence | Owner | I7 stage | Gap in the I7 plan |
|---|---|---|---|---|---|
| 1 | **No handwriting recognition**: ink → `RecognizedBlock` text | No recognizer exists. A1 E3b is planned, not authorized | A1, owner authorization | 5 | Stage 5 cannot exit without it, and nothing authorizes E3b |
| 2 | **No extraction → contract adapter, and the coordinate unit is undecided** | A1 `PageExtraction` is in PDF points (445 × 594, top-left origin). The `Stroke` contract and A2 use 1404 × 1872 page units. A1 E3A-HANDOFF §3 asks Agent 2 which unit `RecognizedBlock.bbox` uses. A2 `strokesInBox` (activation identity) and the context gap depend on that answer. **New at A2 `ddfc903`:** `src/recognition/outlines.ts` infers strokes from raw outline polygons and emits contract strokes. It passes coordinates through unscaled, and A1 `PageExtraction` does not expose raw outlines. A1 E3a and A2 P1f are now two separate outline → stroke reconstructions: one must be chosen | A2 decides, A1 implements | 2 (RC-\*), 5 | RC-1 to RC-9 define no coordinate unit or origin. A rule is needed |
| 3 | **Question-gap threshold uncalibrated** | A2 separates a question from earlier work at a 180-unit gap (`src/context/extract.ts`). With the command's baseline 80 pt (≈ 252 units) below the question's, the result is "No question was found above ANSWER". At 40 pt it works | A2 | 5 | Needs a check on A1-extracted geometry from realistic pages |
| 4 | **No real `DeviceClient`** (`exportPages`, `uploadPdf`) and no `reconcile()` port | No real implementation in `src`, `prototypes` or `scripts` on any branch: only the contract and test mocks. A1's lower-level transport is not wired to the contract. Upload (B3) is not authorized | A1 | 3, 9 | Stage 9 names the reconcile port. **No stage names the `DeviceClient` implementation itself** |
| 5 | **No application composition root** (store, lock, recognizer, flow, delivery, device; watcher loop) | A1 change detection exists (`src/pipeline/changeDetection.ts`: listing and page diffs, change events, poll pacing), but nothing connects it to recognition, the answer flow and delivery. Nothing outside `src/ai` and test code calls `createAnswerFlow` or `createDeliveryCoordinator` on any branch. Only test rigs wire them (A2 `flowHarness`, A5 `a2rig`, A6 and Agent 9 harnesses) | A1, the lead integrator, who owns `src/pipeline/` (`docs/AGENTS.md`), with A2 (flow and delivery) | — | **No stage builds it** |
| 6 | **No `LlmProvider` implementation** | Only the contract interface (`src/contracts/llm.ts`) exists. A2's conformance kit is ready but unrun | A1, who wires the production local provider behind the network guard (`docs/AGENTS.md` §4); A2's kit; the owner (OD-6, and model download approval) | — | **No stage covers it.** OD-6 is open |
| 7 | ~~Release-blocking defects~~ **Closed** | R9-M10, R9-M11 and R9-P01 are fixed at A3 `1922ffb`, and R9-L02 at A2 `ddfc903`. Each was verified independently, and the tests are now mandatory (§5) | A3, A2 | 6, 7 entry gates | Gates met for these four |

**Mandatory acceptance gate for this chain:** `tests/reliability/agent9/e2e.test.ts`, tests E2E-1 to E2E-5.
- **The chain they run:** A1 extraction of a synthetic tablet PDF → A2 activation and flow → A3 solver → A2 renderer and delivery → device.
- **What they check:** one verified answer, uploaded once; no answer without the command; no answer on a low-confidence command; nothing while locked from the PC; no solution in hint mode.
- They pass at the R9.4 cutoff, with A2 `e4d0044`, and at A2 `ddfc903` + A3 `1922ffb`.

**Run:**
```
R9_GLOB=tests/reliability/agent9/e2e.test.ts tools/agent9/overlay.sh ed69d20 34d64f4 <A2 head> <A3 head>
```

**Stand-ins to be replaced by the real component as each lands.** All five tests must keep passing after each replacement, with assertions unchanged.

| Stand-in | Blocker it stands in for |
|---|---|
| Oracle recognizer | 1 |
| Test-only adapter | 2 |
| Mock device and scripted upload | 4 |
| Agent 9 harness wiring | 5 |
| Scripted model | 6 |

**Also for Agent 5:**
- **OD-8 decision needed.** For a corrupted stored response, your compatibility case #36a expects `failed`, while A2 `e4d0044` reports `needs-owner`. A2 cites its brief and your OD-8 proposal for this. Agent 9 now accepts either and asserts only that nothing is uploaded.
- **Reported by Agent 11, not verified by Agent 9.** A1 extraction reads template rules, grids and boxes as ink: 441 units on a blank maths page (A11 `5c8549e`, INTEGRATION-READINESS). The mandatory end-to-end tests use a blank page, so they do not cover this. It bears on blockers 2 and 3 for real notebooks.

## 5. Closure checkpoints verified independently: A2 `ddfc903`, A3 `1922ffb`

### New pinned cutoff

| Base / agent | Commit | Status |
|---|---|---|
| main | `ed69d20` | unchanged |
| A1 | `34d64f4` | unchanged |
| A2 | **`ddfc903`** | new |
| A3 | **`1922ffb`** | new |
| A4 | `e8a3c6d` | unchanged |
| A11 | `5e1b441` | unchanged |

There were no path conflicts. Heads that moved but were not used: A4 `29175a8`, A5 `bed19a9`, A11 `3c8ee28`.

### Results

| Check | Result |
|---|---|
| Five mandatory end-to-end tests | **5/5 pass**, 0 skipped |
| Agent 9 suite, endurance not re-run | 395 tests: **365 pass, 0 fail**, 14 skipped, 16 todo. No todo passes unexpectedly |
| Negative control: the same suite at the previous heads (A2 `e4d0044`, A3 `33a1f32`) | **Exactly the 16 promoted tests fail.** Nothing else changes |
| Attribution | With only A3 updated, the six A3 tests pass. With only A2 updated, the ten A2 tests pass. Neither tree has any other failure |
| Other agents' suites (combined tree) | 3,491 tests: 3,362 pass, 117 fail. The failures are the same Windows-dependent A1 identities as before. **No outcome changed against the R9.4 cutoff** (439 tests added) |

### Promoted to mandatory (16 tests)

| Tests | Owner | What the product gives now (exact R9.4 inputs) |
|---|---|---|
| R9-P01h, R9-P01j | A3 | All five "momentum change" phrasings give **Δp = 12 kg·m/s**. "Find the kinetic energy change" gives **ΔE_k = 40 J** (an increase). Both verified-checked |
| R9-M10 | A3 | **180° = π rad**, **90° = π/2 rad**, **45° = π/4 rad**, **π/3 rad = 60°**, all verified-exact |
| R9-M11 | A3 | The student's wrong "x = 2, y = 3" is checked as **failed**, and **x = 3, y = 1** is given. A correct student answer is verified-exact |
| R9-B05, R9-B02 adjacent | A3 | Gene versus allele is a two-term comparison. Evolution versus natural selection begins "No. Evolution and natural selection are not the same." |
| R9-L02 ×9 | A2 | In hint, tutor and check-my-work modes the leaking hint is replaced by the labelled standard hint |
| R9-D01 | A2 | A clean-up failure after a successful upload is reported as delivered, and the response is not left behind |

**Assertions:**
- Unchanged in every promoted test.
- **R9-M10 and R9-M11 also gain a stricter assertion**, disclosed in the code:
  - M10's original assertion accepted any answer containing "π". It must now state the right value.
  - M11's original assertion only ruled out "no solution". It must now give x = 3, y = 1 and must not label the wrong student answer as verified.
- Both stricter assertions pass at `1922ffb` and fail at `33a1f32`.

### Checked by probe only (no test added)

- **S6-G15 is fixed at `ddfc903`:** "x = four", "x equals four" and "The roots are two and three" are now replaced, as are the numeric forms.
- **Harmless hints are still shown,** for example "Multiply the mass by the acceleration." and "Subtract 3 from both sides first, then halve.".
- Two hints are replaced that state a formula with the givens or an intermediate equation: "Use F = m × a with m = 5 kg and a = 2 m/s^2." and "… to get 2x = 8.". **This is unchanged from `e4d0044`**, so the fix did not cause it.
- Agent 6's independent verification (A2 `ddfc903` with A3 `9611645`) agrees.

### Still open as todos (16, all A2)

| Area | Todos |
|---|---|
| Composition and rendering | R9-C01 ×3, C02, C03, W3 strict, C05, G02 ×2, I01 label |
| Routing and context | R9-R01, X01, X02, X03, X04 |
| Practice papers | E01 |

### Stand-ins

None can be replaced yet. At these heads:
- no component turns ink into text;
- A2 `outlines.ts` does not convert units (blocker 2);
- A2 `localTransport.ts` is readiness checks only, with no provider (blocker 6);
- there is no real `DeviceClient` and no composition root.

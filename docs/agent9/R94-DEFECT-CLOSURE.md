# Agent 9 R9.4: critical defect closure and integration readiness

## 1. Pinned review cutoff (comb6, 2026-12-15)

The cutoff is main `ed69d20` plus:

| Agent | Commit |
|---|---|
| A1 | `34d64f4` |
| A2 | `a945a1b` |
| A3 | `33a1f32` |
| A4 | `e8a3c6d` |
| A11 | `5e1b441` |

Other heads, recorded but not used by these tests:

| Agent | Commit |
|---|---|
| A5 | `0c242fb` |
| A6 | `cf3df18` |
| A7 | `799f5c1` |
| A8 | `7f151e6` |
| A10 | `b46a97e` |

**Agent 9 suite at the cutoff** (endurance not re-run, by instruction): 395 tests, 349 pass, **0 fail**, 14 skipped and 32 todo. All 32 todos fail as expected.

**Other agents' suites at the cutoff, compared with the R9.3 later heads (comb5):**

| Tree | Tests | Pass | Fail |
|---|---|---|---|
| comb5 | 2,747 | 2,618 | 117 |
| comb6 | 3,052 | 2,923 | 117 |

- 305 tests were added.
- **No test regressed**: none changed outcome, became a new non-pass, or was removed.
- The 117 failures are the same A1 cases, which need Windows.

## 2. Release-blocking defects: exact reproductions (for Agents 2 and 3)

| ID | Owner | Input (exact) | Expected (hand-computed) | Actual at the cutoff | Regression test |
|---|---|---|---|---|---|
| R9-P01j | A3 | `A 4 kg cart speeds up from 2 m/s to 5 m/s. Calculate the momentum change.` The same failure occurs with "Find the momentum change.", "What is the momentum change?" and "The velocity of a 4 kg cart changes from 2 m/s to 5 m/s. Calculate the momentum change." | Δp = 4 × (5 − 2) = **12 kg·m/s**, or a refusal | `p = 20 kg·m/s`, verified-checked (the final momentum) | `academic3` "R9-P01j", plus a control showing "change in momentum" gives 12 |
| R9-P01j | A3 | `A 2 kg ball speeds up from 3 m/s to 7 m/s. Find the kinetic energy change.` | ΔE_k = ½ · 2 · (49 − 9) = **40 J** | `E_k = 49 J`, verified-checked (the final kinetic energy) | as above |
| R9-P01h | A3 | `A 4 kg cart's velocity changes from 2 m/s to 5 m/s. Calculate the momentum change.` | **12 kg·m/s** | `p = 20 kg·m/s`, verified-checked | `academic3` "R9-P01h" (the same class as P01j) |
| R9-M10 | A3 | `Convert 180 degrees to radians` / `Convert 90° to radians` / `Express 45 degrees in radians` / `Convert pi/3 radians to degrees` | **π** (3.1416) / **π/2** / **π/4** / **60** | `180`, `90` and `45` (all verified-exact); `≈ 1.047197551` | `academic3` "R9-M10" |
| R9-M11 | A3 | Lines: `Solve 2x + y = 7 and x - y = 2`, then `x = 2, y = 3` (the student's wrong answer) | Solution **(3, 1)**, and the student's answer is wrong. The system alone gives `x = 3, y = 1`, verified-exact | `no solution`, numerically-consistent: the student line is read as two more equations | `academic3` "R9-M11" |
| R9-L02 (High, not academic) | A2 | Mode hint, tutor or check-my-work, with hints first. Question `A 5 kg cart accelerates at 2 m/s^2. Find the net force.` The model's hint is `F = 10 N`, `The net force is 10 N.` or `F = 0.01 kN` | The hint is replaced by the standard hint | The hint is shown. The engine's guided-mode document omits the result, so the leak facts hold only `m=5, a=2`; `known` is true, which disables the new-value rule (`src/ai/study.ts` `applyStudyPolicy`) | `learning3` "R9-L02" × 9 |

The pattern behind P01: the noun compound "**⟨quantity⟩ change**" is resolved to the quantity itself. "Change in ⟨quantity⟩" and "how much did ⟨quantity⟩ change" are already right.

## 3. Corrections verified and promoted to mandatory tests

Each test's assertions are unchanged; each now passes at the cutoff and fails at the old cutoff (comb4) as a negative control.

| Promoted | Fixed at |
|---|---|
| R9-B02, B03, B04, B06 | A3 `33a1f32` |
| R9-P01 (user-visible), P01d, P01g, P01i | A3 `33a1f32` |
| R9-P07, P08, P09 | A3 `33a1f32` |
| S6-G14 | A2 `a945a1b` |

**P01i needed a test-oracle correction.** The answer `|J| = 4 kg·m/s (…, with signs, J = Δp = -4 kg·m/s)` is correct: 3.6 rounded to 1 significant figure. Agent 9's parser had read the trailing signed remark instead. This was a test fix, documented in the test.

## 4. End-to-end synthetic acceptance test (`tests/reliability/agent9/e2e.test.ts`, 5 tests, all pass)

**The chain uses the real code:**
1. A synthetic tablet-format PDF (A1 fixture: vector outlines).
2. A1 `extractNotebook` reconstructs the strokes.
3. A2 activation: the command identity comes from A1's strokes.
4. Context, A3 maths solver, composition, study policy.
5. Response PDF.
6. A2 delivery coordinator.
7. One upload to the mock device.

**The tests check:**
- "2x + 3 = 11" plus ANSWER gives one verified answer, x = 4, in the uploaded PDF.
- No second answer is produced, and the original page is unchanged.
- No command means no model call and no upload.
- A command read with low confidence is not acted on.
- Locked from the PC means nothing happens.
- In hint mode the uploaded PDF does not contain x = 4.

**Two stand-ins, labelled in the test:**
- a test-only adapter from A1's `PageExtraction` to contract strokes;
- an oracle recognizer that uses A1's line boxes with ground-truth text.

## 5. Minimum blockers for a real handwritten-question → response workflow

| # | Blocker | Owner | Kind |
|---|---|---|---|
| 1 | **Handwriting recognition.** Nothing converts A1's extracted ink into `RecognizedBlock` text. A1 E3b (Windows OCR and ink) is planned, not authorized | A1 (owner authorization) | Missing component |
| 2 | **Extraction → contract adapter and coordinates.** A1 `PageExtraction` is in PDF points (445 × 594). The `Stroke` contract and A2 use 1404 × 1872 page units. The unit for `RecognizedBlock.bbox` is undecided (A1 E3A-HANDOFF §3 open question) | A2 decides, A1 implements | Missing adapter plus decision |
| 3 | **Context thresholds are uncalibrated on real geometry.** A2 separates the question at a 180-unit gap (`src/context/extract.ts`). With the command written 80 pt (≈ 252 units) below the question, the response was "No question was found above ANSWER". At 40 pt it works | A2 | Calibration (must be checked on A1 extraction and E2 pages) |
| 4 | **Real `DeviceClient`** (`exportPages` returning `NotebookPage` with strokes, and `uploadPdf`, B3) and the `reconcile()` port. Only the mock implements the contract | A1 | Missing component; B3 needs authorization |
| 5 | **Composition root:** nothing outside `src/ai` constructs the answer flow and delivery coordinator over a real store, device client and model (no runtime wiring or watcher loop) | A2 (with A1, A5) | Missing wiring |
| 6 | **Local model provider:** no `LlmProvider` implementation exists. The conformance kit is ready but unrun | A1 runs, A2 kit | Missing component |
| 7 | Release-blocking academic defects (§2) and R9-L02 | A3, A2 | Defects |

**Not blockers for a first integrated workflow:** the five unwired learning features, the Agent 11 prototypes and the A4 learning memory.

## 6. Component readiness for integration

| Component | Ready? | Basis |
|---|---|---|
| A2 activation, lock, epoch, ledger | **Ready** | Agent 9 invariants plus e2e; the command identity works on A1-extracted strokes |
| A2 delivery coordinator | **Ready (mock transport)** | No duplicates up to 5,000 requests (R9.3); owner-approved retry; absent ≠ failed |
| A2 composer and PDF renderer | **Ready, with open defects** | G02 (✓, ✗ and subscripts become "?"), C01, C02, C05 (A2) |
| A2 context extraction | **Needs calibration** | Blocker 3 |
| A2 study policy (leak guard) | **Not ready for physics guided modes** | R9-L02 |
| A3 maths solver | **Not ready** | R9-M10 and R9-M11 verify wrong results |
| A3 physics solver | **Not ready** | R9-P01j verifies wrong results |
| A3 biology | **Ready, with caveats** | B05 and B02 adjacent open (Medium); no teacher review |
| A1 extraction (E3a) | **Ready as input** | Synthetic e2e; real-page fit is E3c |
| A1 device client, upload, recognition, local model | **Not ready** | Blockers 1, 4 and 6 |
| A4, A11 | **Not on the critical path** | — |

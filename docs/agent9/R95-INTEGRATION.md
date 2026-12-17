# R9.5: critical integration and independent reliability testing (Agent 9)

Synthetic data only. No tablet, no private notebook content, no model calls, no new dependencies, no
production or contract changes. Every result here is **synthetic evidence**. It never passes a physical or
real-world requirement (§6).

## 1. Cutoff and refresh

| Agent | Head | Agent | Head |
|---|---|---|---|
| A1 | `8cc92cc` (E3c-R `8c838ea`) | A6 | `9fa979a` |
| A2 | `109d12a` | A7 | `3ab63b5` |
| A3 | `bdbf998` | A8 | `ee909b9` |
| A4 | `29175a8` | A10 | `ab0592f` |
| A5 | `4a39405` (owner decision register D1–D11) | A11 | `5ae2b40` |

- **Combined tree:** main `ed69d20` plus A1, A2, A3, A4 and A11 at the heads above, built in a disposable tree,
  never merged. No path conflicts.
- **Repository suite:** 3,725 tests, 3,596 pass, 117 fail, 12 skipped.
  - The 117 failures are the same Windows-only A1 tests as at the previous cutoff (3,491 tests, 117 fail).
  - No test regressed. The only differences are 240 added tests and 6 tests that other agents renamed or removed.
- **Agent 9 suite** (endurance excluded): 415 tests, 382 pass, 0 fail, 14 skipped, 19 todo (16 earlier A2 todos + R9-I01..I03).
  No todo passes unexpectedly. E2E-1..5 (mandatory) pass.
- **Not repeated.** A2 already reviewed A1's E3b adapter read-only (`66595ac`, E3b-1 and E3b-2, OD-P1f-11),
  and the owner has decided D3 (route H) and D4 (PC confirmation). Agent 9 **confirms** those findings by
  running the code (§3). It does not re-report them as new defects.

## 2. Previously reported defects: confirmed still fixed at the latest heads

All the `needs()` tests promoted at `cc382e7` pass at A2 `109d12a` and A3 `bdbf998`:

- P01h and P01j;
- M10 (exact angles) and M11 (inconsistent system), both with their stricter assertions;
- R9-B05 and R9-B02 adjacent;
- R9-L02 ×9 (tutoring leakage, including S6-G15 number words);
- R9-D01.

The 16 earlier A2 todos are still open, and none passes unexpectedly: C01 ×3, C02, C03, W3 strict, C05, G02 ×2,
I01 label, R01, X01, X02, X03, X04 and E01.

## 3. Actual integration results (`tests/reliability/agent9/integration5.test.ts`)

| Path | Real components | Mock / glue | Result |
|---|---|---|---|
| **Route H** (decided, D3): A1 extraction → page units (D1) → A2 regions → helper protocol → A2 ensemble → activation → A3 → compose → delivery | A1 extraction; all of A2; A3 | engine (scripted helper transport); device; model; upload port; point → unit conversion (D1, test-only until A1's DeviceClient exists) | **Runs end to end.** At the decided fixed confidence 0.5 nothing activates (ANSWER below 0.9). The D4 hold is not implemented (**R9-I01**). With a hypothetical calibrated 0.97, "2x + 3 = 11" is answered x = 4, verified, delivered once, not duplicated. |
| Route H, stroke order | A1 extraction; A2 regions and helper | engine | One request per line. Strokes go left to right and are **identical for writing-order and newest-first exports**. E3c-R cause 2 (newest-first export) does not reach the helper on this route. |
| **Route D** (A1 `inkRecognition.ts`, not used per D3) | A1 extraction, planning and composition; A2; A3 | truth engine; `glue()` | Confirms E3b-2: wired directly, every ANSWER is lost **silently** (no command, no note, no response). Confirms E3b-1: at 0.5, ANSWER is rejected as low-confidence. |
| A1 LaTeX → A3 | A1 composition; A2; A3 | truth engine; stand-in confidence | `\frac{x}{2}= 5` → x = 10; `x^{2}= 9` → x = −3 or 3; `x^{2}- 5x + 6 = 0` → 2 or 3; `3x - 7 = 8` → 5; `\frac{3}{4}+\frac{1}{4}` → 1. All verified, each delivered once. Gap (d) from R9.4 is **closed**. |
| Unit and box mapping | A2 identity | conversion k = 1404 / 445 | Boxes in PDF points do not match device strokes (identity unavailable). Converted per D1, they match. D1 assigns this to A1 (W2). |

**Where the components do not connect yet:**
- No production `DeviceClient`. The test converts A1's ink to page units.
- No composition root. The test harness wires the flow.
- No route H helper host. The scripted transport stands in for the A1 Windows helper.
- No D4 hold or PC confirmation.
- No `LlmProvider`. A scripted model stands in.

## 4. Critical defect register (new and verified at the cutoff)

| ID | Agent | Severity | Reproduction | Expected | Actual | Acceptance test |
|---|---|---|---|---|---|---|
| **R9-I01** | A2 (held command, binding), A1 (PC command); gate W3 | **Critical: release blocker** (owner-decided fix, not yet built) | Route H, helper confidence 0.5, page "2x + 3 = 11" + ANSWER | D4: the possible ANSWER is held for PC confirmation (bound to command, question and document version), and no model call happens before confirmation | Rejected `low-confidence` with a note, nothing kept. No confirmation can ever follow, so the first application can never answer a real page | `integration5` "R9-I01: D4 — a possible ANSWER below threshold is HELD…" |
| **R9-I02** | A1 (segmentation) | Medium (route D only under D3; mitigated by confidence 0.3) | Math line "2 + 1", then "3" written over the "2", exported newest-first | Later ink read: "3 + 1" | "2 + 1": the overwritten digit is kept, although the planner detected the reversed export (`reverse-drawing`). A1's own known issue §10.5, verified independently | `integration5` "R9-I02: written-over correction in a NEWEST-FIRST export…" |
| **R9-I03** | A2 (composition wording; A10 wording) | Low (misleading label, no wrong content; shown on every question while confidence is 0.5) | A question read at 0.5 + a confident ANSWER | "Could not read" names no AI model, because none was called (`provenance.llm = null`, 0 calls) | "…so no answer was generated" **and** "This answer was generated by a local AI model…", under "General knowledge (AI-generated, not verified)" | `integration5` "R9-I03: the 'could not read' response names no AI model…" |

**Not defects (by owner decision):**
- The fixed 0.5 confidence (D4: shown unchanged, thresholds unchanged).
- The route D command channel (D3: route D not used).

The confidence carries no information: a disputed reading gets the same 0.5 as a certain one. Until calibration
(OD-I8-2 option B), the D4 PC confirmation and the "Your question (as recognized)" echo are the **only** safeguards
against a misread. The test "a misread digit…" verifies that the echo is present.

## 5. Failure scenarios (11): coverage at the cutoff

| Scenario | Outcome verified | Tests |
|---|---|---|
| Incorrect or ambiguous recognition | No answer below 0.6 ("could not read"). A misread is answered for what was read, and the echo shows it. False ANSWER (in a sentence, among alternatives, lowercase, on the question line) never activates | `integration5` A, `recognition2` |
| Incorrect mathematical answers | Engine-verified answers; A1 LaTeX parsed correctly; earlier academic defects closed | `academic3`, `math*`, `integration5` |
| Unsupported questions | Refused with a reason, never guessed | `math`, `math2`, `physics`, `biology` |
| Incomplete question ("2x + 3 =") | No invented answer | `integration5` |
| Interrupted processing, application restart | Abandoned and reported; never regenerated or duplicated; stored responses delivered once | `recovery` (5 restart cases) |
| Duplicate requests | Answered once; two coordinators upload once | `e2e`, `concurrency2` R9-J01 |
| Cancellation | Generation abandoned; an upload cancelled mid-way becomes delivery-unknown, not "not sent"; late model replies discarded | `faultInjection`, `learning3` I |
| Failed response generation | Reported `provider-failed`, nothing delivered, not regenerated | `faultInjection`, `integration5` C |
| Ambiguous delivery | Reconciled, or held for the owner; never re-uploaded blindly | `faultInjection`, `recovery`, `learning3` |
| Corrupt or missing files | Corrupt response or lock fails closed; a corrupt PDF is re-rendered to the same bytes | `recovery`, `concurrency2` |
| **Low-memory interruption** (new) | Recognition out of memory: page failure reported, answered once after recovery. Model out of memory: `failed/provider-failed`, nothing delivered. Render out of memory: `failed`, no retry loop; writing ANSWER again is answered once | `integration5` C |

**Security** (Agent 6): nothing new. D4 requires Agent 6 to review that tablet content can neither forge nor
replay a confirmation. Agent 9 will run R9-I01 against that implementation.

## 6. Release acceptance tests for the first working application (separated by evidence)

| Level | Release test | Status at the cutoff |
|---|---|---|
| **1. Synthetic component** | Agent 9 suite at the combined tree: 0 real failures; no unexpected todo passes | **Met** (synthetic) |
| **2. Integrated application** (synthetic, real composition root) | E2E-1..5 and `integration5` route H on the **real** root (A1 DeviceClient, root, helper host, D4 hold), not the harness | **Not met.** The tests pass only on the test harness; R9-I01 is open; root, DeviceClient and LlmProvider are absent |
| **3. Windows execution** | E3b helper under Agent 6 P1–P6, owner-authorized run (D3, D11), on synthetic ink; the 117 Windows-only tests | **Not run here** (Linux; no authorization) |
| **4. Real handwriting accuracy** | ≥ 90% character accuracy on the owner's real pages (A8 evaluation method) | **Not met:** 3.7% as run, 44.4% best experimental, 51.9% engine upper bound (A1 E3c-R) |
| **5. Physical tablet delivery** | One response PDF on the tablet, original page unchanged, no duplicate, after F-R8 (R2) | **Not tested** (no tablet access) |

Synthetic results at level 1 or 2 are never evidence for level 3, 4 or 5.

**Recognition categories.** These were verified on synthetic ink with a perfect engine: reversed order, reversed
direction, written-over corrections, false ANSWER, incomplete questions and misleading confidence.

These need the real engine and real or representative handwriting (A8's evaluation; A1's E3e native strokes):
- multi-loop ink;
- missing and overlapping strokes;
- irregular layouts;
- ambiguous symbols (1/7, x/×, decimal comma);
- segmentation accuracy.

A perfect mock engine cannot show whether the real engine reads them.

## 7. Results and run command

- **`integration5`** at the cutoff: 20 tests, 17 pass, 3 todo (R9-I01..I03), 0 fail. On the previous cutoff (A1
  `34d64f4`) sections A, B and D skip, because route D did not exist yet; section C passes.
- **Agent 9 suite** (endurance excluded): 415 tests, 382 pass, 0 fail, 14 skipped, 19 todo; E2E-1..5 pass.
- **Run:** `R9_GLOB=tests/reliability/agent9/integration5.test.ts tools/agent9/overlay.sh origin/main <A1> <A2> <A3>`

## 8. Coordination (relay through the owner; Agent 9 does not direct other agents)

- **Agent 2:** R9-I01 is the D4 work at W3. The acceptance test is ready. R9-I03 is the wording.
- **Agent 1:** R9-I02 (§10.5) applies to route D and to any use of A1 segmentation's corrections. D1 conversion
  at W2: the `integration5` route H tests are the synthetic check (newest-first gives the same helper input).
- **Agent 5:** route H on the real composition root (W5) is where E2E-1..5 and `integration5` D must run next.
  This round adds no combined-branch run beyond Agent 9's own disposable tree.
- **Agent 8:** accuracy categories in §6 are theirs. Agent 9 does not evaluate engines.
- **Agent 6:** confirmation forging and replay review (D4).

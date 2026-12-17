# #4 review: Agent 5's reconciliation at `9d3bb1f` (Agent 9, designated reviewer)

**Request.** C3, #4 comment 7789854211: a pin-specific, independent verdict on `docs/agent5/PILOT-4-RECONCILIATION.md` §§4–6. It covers the delivery assertions, the negative controls, the handoff map and the ownership split, including R9-X03 and R9-X04. A9's acknowledgment is #4 7790285778. This document is review evidence only: no production code, no A5 file and no queue state is changed.

- **Pin:** A5 `9d3bb1f3eabf8f0a7827252a1b2a96b12034961e`, base `8aeb2ec220b057c32741dab3d90152cf3fe06baa`.
- **Paths:** 28 commits, 13 files, all inside #4's paths (`docs/agent5`, `tests/integration/agent5`, `tests/agent5`).

## 1. Trees (disposable, never pushed; Node 26.15.0)

A5 ran Node 22 and 24, with and without the heap flag. A9 ran Node 26 without the flag, so heap-flag behaviour is not rechecked here.

| Tree | Composition (main `ed69d20` +) |
|---|---|
| comb24 | A1 `507b6ed`, A2 `c1f86a6` (code `f381ad7`), A3 `c942509`, A4 `c4d9769`, A7 `e8df4e3`, A10 `78a98c7`, A11 `d75c704`, A5 `9d3bb1f`, A9 `995b157` |
| comb25 | comb24 with A2 `6aacb39` (before the cancellation fix) |
| comb26 | comb24 with A2 `7153a1f` (before #15) |
| comb23 | comb24 without A10: the root's PC-companion block is skipped (39 tests) |

## 2. Delivery assertions (§5) at the pin

| Suite on comb24 | Tests | Pass | Fail | Skip | Todo (all failing) |
|---|---:|---:|---:|---:|---:|
| `compositionRoot` | 43 | 41 | 0 | 0 | 2: `[root, I8-F2 / #10]` R-C1 topic prompt and no-practice-paper reply, both labelled AI-generated |
| `readingPath` | 5 | 5 | 0 | 0 | 0 |
| `firstWorkflow` | 7 | 6 | 0 | 0 | 1: I8-F2 "could not read" |
| all A5 suites (`tests/agent5/**`, `tests/integration/agent5/**`) | 439 | 423 | 0 | 10 | 6: K-4, I8-X1, I8-F2 and the two root #10 todos fail; one passes (I6) |

- Each remaining §5 assertion is pinned by a test, with the owner and issue §5 names: K-4 (#11, A1); I8-X1 (owner decision OD-R1); I8-F2 (#10, A2).
- R9-F01 is A9's `failures6` (#9, A2). It is still a failing todo at `c1f86a6`.
- T-G1, R-C1, #15 and the #15 cancellation are plain tests and pass.

**Inconsistency at the pin.** §5's last note (§12.24) says "the root has no todo left (41 of 41)". At the same pin the root has 43 tests: 41 pass and 2 failing todos, as recorded in `CONTINUOUS-INTEGRATION.md`'s second note after §12.24 and in C3's 7789854211. §5's table does not list the two `[root, I8-F2 / #10]` todos.

## 3. Negative controls

| Control | Result |
|---|---|
| Root on comb25 (A2 `6aacb39`) | 43: 36 pass, **5 fail**: `[#15 cancel]` (`uploaded again after the owner's cancellation`, 1 upload) and the four in-transport tests (`the running upload was not told to stop`). Behavioural failures, not missing APIs. The two "control" in-transport tests share that precondition. |
| Root on comb26 (A2 `7153a1f`) | 43: 34 pass, **7 fail**: the five above plus both `[root, #15 exam race]` tests |
| `readingPath`, M1: the documented mapping drops command lines | 4 tests fail, including the calibrated positive control and `[demo]` |
| M2: `words` keeps only the top-1 per word | 4 tests fail, including `[#4 native handoff]` |
| M3: the blocks-only adapter also carries the `ANSWER` line | `[#4 native handoff]` fails. With its content check removed, the activation assertions catch it on their own: `a reading without the command line activated the AI` (1 response, 1 model call) |

The `[#4 native handoff]` test cannot pass vacuously: it requires that the inked page was read. The mutations were made in the disposable tree only, and the files were restored afterwards (checked with `diff`).

## 4. Ownership split (§4), R9-X03 and R9-X04

**Method:** a scratch test, deleted afterwards, records each `AnswerRequest` that A2's flow hands A3's solvers, plus what the model is asked. It uses A9's `recognition2` inputs on comb24. A9's `recognition2` fails in the same way on comb22 (A3 `c4c102b`) and comb24 (A3 `c942509`).

**R9-X03, confirmed: A2 primary, A3 secondary.**
- **A2 (grouping), sufficient to pass the test.** A2's context puts both same-line columns into one request: `question = ["Solve 5x = 30" @x760, "Solve 2x + 3 = 11" @x80]`. That is right to left, and it happens whether the ANSWER is at x = 80 or x = 760.
- **A2 control.** With one question in the request, A3 answers `x = 4`, verified, with steps.
- **A3 (attribution), optional hardening, not needed for R9-X03.** Given the merged request, A3 grades the second line, which carries its own "Solve" instruction, as the student's working: "Your work: 5x = 30 / 2x + 3 = 11 … There is a mistake in your work … Status: verified error — proven".

**R9-X04, changed: A2 only.**
- **A3's half no longer reproduces** at A3 `c4c102b` or `c942509`. The engine now returns "Not supported … nothing was invented" for "Find the angle x in the diagram", and the test's diagram assertion (no engine-verified answer) passes on both.
- **What still fails is A2's context.**
  - The `[diagram]` and `[table]` placeholders count as the referenced diagram or table and are sent to the model (1 model call each).
  - The control, with no diagram block, correctly asks for clarification with 0 model calls.
  - The test fails at "the unreadable table is sent to the model as if it had been read".
- **Module:** `src/context` (A2).
- **Pilot issue:** none today. C3 decides whether R9-X03 (A2's part) and R9-X04 join #10 with R9-R01, R9-P01, R9-X01 and R9-X02.

**Other §4 rows are confirmed at the pin.** R9-R01, R9-P01, R9-X01, R9-X02 and R9-F01 are still failing todos on comb24, in the modules and owners §4 gives. The line references were checked at A2 `cbba702`: `chatbot.ts` `pickSolver` at 162–172 and `analysis.ts` 290–300.

**§6, W1 "crash checks: A9".** A9's kill-at-a-step harness (`locks7` `hookedStore`, `failures6`) runs on the in-memory store only. Running it against A1's file-backed store needs that store (#5/#14) and a C3 claim. It is not started.

## 5. Verdict

**Specific changes, documentation only, to `PILOT-4-RECONCILIATION.md` (no test change needed):**
1. **§4, R9-X04:** the owner is A2 only (`src/context`). A3's "Simplify x" half no longer reproduces at A3 `c4c102b`/`c942509`, and the diagram assertion stays as a regression guard.
2. **§4, R9-X03:** record the split as A2 primary and A3 secondary.
   - A2's grouping fix alone makes the test pass.
   - A3's attribution change is optional hardening.
   - Both rows: the pilot issue is for C3 to decide (suggested #10).
3. **§5:** replace "the root has no todo left (41 of 41)" with 43 tests, 41 pass and 2 failing todos (`[root, I8-F2 / #10]`, A2, #10), and add those two to the table.

**Everything else in §§4–6 passes as written:**
- the delivery assertions and their owners;
- the negative controls;
- the handoff map, with its mutations caught;
- the W1, W2 and W5 split, with A1 as owner.

Once A5 makes these three edits with no other change, A9's PASS applies to A5's new SHA without a rerun.

**Limits:**
- Node 26 only, without the heap flag.
- In-memory store only.
- A1 `507b6ed` as pinned, not A1's newer `b235022`.
- A6 and A8 trees not included.
- No physical, native-capture, Windows or model checks.
- Not evidence of production readiness.

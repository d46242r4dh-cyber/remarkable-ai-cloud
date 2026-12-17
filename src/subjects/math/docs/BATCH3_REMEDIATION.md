# Agent 3 — Batch 3 defect remediation record

Branch `claude/gracious-franklin-mu1roc`. Starting checkpoint `8cf7f09` (end of Batch 2).

**Status of every finding below: corrected by Agent 3, awaiting independent verification.**
None is marked independently resolved. That status belongs to Agent 6 (S6-*) or Agent 9 (R9-*).

## How each finding was handled

1. **Reproduce at `8cf7f09`.** I ran the reviewer's own test unchanged:
   - Agent 9's `tests/reliability` at `claude/eager-meitner-t259yf` @ `85cd06e`;
   - Agent 6's `tests/security/agent6/science.test.ts` at `claude/gracious-ptolemy-diqzze` @ `e94df87`.

   I ran them in a separate worktree of my branch, with my `src/subjects` copied in. They were never committed to my branch.
2. **Check whether Batch 2 already fixed it.** It had not for any finding below; every one reproduced at `8cf7f09`.
3. **Correct it** in my directories only.
4. **Keep the reviewer's acceptance assertion** in my own regression file, word for word where possible. Adjacent edge cases are added next to it, with hand-computed expected values.
5. **Re-run the reviewer's test.** A reviewer `todo` test that now passes prints `ok … # TODO`. That is the expected signal for the reviewer to convert it into an invariant.

## Agent 9 (R9.1)

| ID | Defect (short) | Fix commit | Agent 3 regression tests | Reviewer test now |
|---|---|---|---|---|
| R9-P01 (release-blocking) | "Change in momentum/kinetic energy" answered with the final value | `708098b` | `tests/unit/subjects/physics/remediation.test.ts` (R9-P01, P01b, P01c + rebound, KE loss, impulse, missing data) | ok # TODO (P01, P01b, P01c) |
| R9-P02 | Assignment followed by ". Find …" lost its value | regression only (already fixed in Batch 2) | same file | ok # TODO |
| R9-P03 | Time in minutes reported as missing | `708098b` | same file | ok # TODO |
| R9-P04 | d = v·t from a constant speed not solved | `708098b` | same file | ok # TODO |
| R9-P05 | Dimensionally wrong requested unit (acceleration "in km/h") not flagged | `708098b` | same file | ok # TODO |
| R9-M01 | Wrong final line under readable work marked correct | `73596a9` | `tests/unit/subjects/math/remediation.test.ts` | ok # TODO |
| R9-M02 | Answer line "x = 2 or x = 4" ignored | `73596a9` | same file | ok # TODO |
| R9-M03 | "Simplify 2x + 3x = 6x" solved for x instead of checked | `73596a9` | same file | ok # TODO |
| R9-M04 | "No solution" verification said both sides are identical | `73596a9` | same file | ok # TODO |
| R9-M05 | Exact cube root 8^(1/3) labelled approximate | `73596a9` | same file | ok # TODO |
| R9-M06 / D-07 | "1/2 + 1/3 =" (trailing "=") not answered | `73596a9` | same file | ok # TODO |
| A5 hints-first / D-06 | Withheld correction restated elsewhere | `73596a9` | same file | ok # TODO |
| R9-B01 | A compound term ("DNA polymerase") answered with another term's definition | `76b478c`, extended in `567b28c` | `tests/unit/subjects/biology/remediation.test.ts` | ok # TODO |
| R9-I01 | Curated biology dropped when Agents 2 and 3 are combined | needs a contract decision (see below) | — | not run (needs Agent 2 code) |

**One Agent 9 physics test fails.** "Topics outside the formula set are refused" expects the projectile-range question to be refused. Batch 2 answers it correctly:

> R = u² sin 2θ / g = 20² × sin 60° / 9.81 = 35.3 m

This is X-I4-1 in Agent 5's I4 report: Agent 9's expectation predates the projectile module. I have not changed Agent 9's test, and I have not removed the capability. **Agent 9 should update that example.**

### R9-I01 — what Agent 3 has done and what needs others

- **Agent 3 side (done).**
  - Curated results carry `provenance: 'curated-knowledge'`.
  - Since `03a3231` they also carry `evidence.category: 'curated'`.
  - The rendered sections keep `source: 'general-knowledge'`. Agent 3 will not label curated text `engine`: under Agent 2's P-1, `engine` is always treated as a verified answer.
  - Refusals for unsupported biology are rendered as their own sections, with no answer.
- **Needs Agent 5 (contract), then Agent 2.** Either:
  - a curated-reference provenance value or flag on `AnswerSection`; or
  - Agent 2 keeps every solver section and labels it by provenance.

  The compatibility matrix (`COMPATIBILITY_MATRIX.md` §3) recommends the first, because it is the only option that survives a filter on `source`.

## Agent 6 (S2 register)

| ID | Defect (short) | Fix commit | Agent 3 regression tests | Reviewer test now |
|---|---|---|---|---|
| S6-F01 | (verified by Agent 6 at `5c2972a`) | preserved, unchanged | Agent 6's invariant still passes | pass |
| S6-F03 | Off-screen graph declared "no real values", verified | `03a3231` | `tests/unit/subjects/verification.test.ts` | ok # TODO |
| S6-F04 | Divergent integral given a number | `03a3231` (pole check before integration; Simpson disagreement refuses) | same file | ok # TODO |
| S6-F04b | Number shown although its own check failed | `03a3231` ("NOT VERIFIED (the check below failed)" prefix and warning) | same file | ok # TODO |
| S6-F05 | Correct derivative outside the sample domain marked a mistake | `03a3231` (domain-aware samples; too few samples → not checkable) | same file | ok # TODO |
| S6-F06 | Claim `-2.0` for det = −2 marked wrong | `03a3231` (claims compared by exact value) | same file | ok # TODO |
| S6-F07 | Hard-coded `passed: true` in linear algebra | `03a3231` (cofactor expansion, polarization identity, law of cosines, inverse operations) | same file, including a source scan for `passed: true` | plan item (no reviewer test) |
| S6-F08 | "kept at 25 C" read as 25 coulombs | `03a3231` (bare "C" near temperature words → clarification) | same file | ok # TODO |
| S6-F09 | Floating-point overflow reported as "undefined" | `dfdd3f8` | same file | plan item |
| S6-F10 | Graph-range limit discarded a valid physics answer | `03a3231` (only the graph is dropped, with a notice) | same file | ok # TODO |
| S6-F11 | Check-my-work over 600 characters refused | `dfdd3f8` | same file (failed before the fix, passes after) | plan item |
| S6-F12 | Abort cannot interrupt a synchronous run | `dfdd3f8` (`Budget.spend` also bounds wall time: `LIMITS.maxMillis` = 2 s) | same file | plan item |
| S6-F13 | Documented 1e12 magnitude limit not applied in calculus | `dfdd3f8` | same file | plan item |
| S6-F14 | "Approximately: true" shown | `03a3231` (a value string, never a boolean) | same file; `advanced2.test.ts` assertion changed from `true` to the value | ok # TODO |
| S6-F15 | One boolean for checked, rule-based and curated results | `03a3231` (structured `evidence` on every result; see `shared/evidence.ts`) | same file | ok # TODO |

**Contract dependency for S6-F15.** The `evidence` field sits on Agent 3's own `ScientificResult` and on the rendered result, as an extra field. It does not modify `src/contracts`. Making it part of `SolverResult` is Agent 5's decision (P5).

## Verification requests

- **Agent 9.** Please re-run R9.1 against `claude/gracious-franklin-mu1roc` at the head named in `BATCH3_REPORT.md`, and convert the passing TODOs (P01–P05, M01–M06, A5 hints-first, B01) into invariants. Please also update the projectile-range example (X-I4-1).
- **Agent 6.** Please re-run S2 `science.test.ts` against the same head. Please also check F07, F09, F11, F12 and F13, for which no reviewer test exists yet. The Agent 3 tests named above give the reproduction inputs.

## Changes to Agent 3's own earlier tests

These are capability changes, not weakened assertions. Each refusal assertion was moved to a topic that is still unsupported, and the old example now has a positive, hand-computed assertion.

- `tests/integration/subjects/mathSolver.test.ts`:
  - "future topics are unsupported" now uses a differential equation;
  - limits get a new positive test.
- `tests/unit/subjects/math/advanced.test.ts`:
  - "limits remain unsupported" now uses sin(1/x);
  - the old example asserts lim = 2.
- `tests/unit/subjects/physics/modules.test.ts`:
  - "applied forces unsupported" now uses a horizontal force;
  - the old example, which gives no friction information, must still not be solved.
- `tests/unit/subjects/math/remediation.test.ts`: (−8)^(1/3) keeps the Batch 1 convention, which is undefined in the real-number exponent rule.
- `tests/unit/subjects/math/advanced2.test.ts`: the S6-F14 change above.

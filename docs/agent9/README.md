# Agent 9: functional reliability and automated testing

**#9 R9-F01 (current):** [R98-F01.md](R98-F01.md): A2's candidate `02e8896`. R9-F01 passes and nothing else changes. It was promoted after A5's PASS (7791046687).

**#4 review:** [R98-PILOT4-REVIEW.md](R98-PILOT4-REVIEW.md): A5's reconciliation at `9d3bb1f`. Specific documentation changes for §4 (R9-X03 split confirmed; R9-X04 is now A2 only) and §5 (the root's two #10 todos). The rest of §§4–6 passes.

**#16:** [R98-LOCKS.md](R98-LOCKS.md): lock interleavings with deterministic barriers (`locks7`, 60 tests). The 59 lock tests are plain tests after the #15 PASS verdicts. L20, the cancellation twin of L11, fails at A2 `6aacb39` and passes at `f381ad7`. It was promoted after A6's PASS (§13). C2's review of #16 is a PASS (§15).

**R9.7:** [R97-VERIFICATION.md](R97-VERIFICATION.md): **R9.7c: T-G1 and R9-E01 fixed at A2 `7153a1f`, independently verified (§11); todos promoted, T-G1f added.** R9-E01 fix verified (Agent 10 R-C1 first hunk, not yet
applied by Agent 2), D4 confirmation acceptance tests (16, mutation-checked), T-G1 memory-pressure delivery regression
tests (5 todos + 4 guards, with Agent 7's real governor; scratch fix verified), OD-R1 evaluation of Agent 6's S9-RT2
variant (report only). Tests: `confirm7`, `memory7`, `retention7` (in `tests/reliability/agent9/`); `tokens.ts` gains the
`terminal-fact` policy.

**R9.6:** [R96-RELIABILITY.md](R96-RELIABILITY.md): activation-store retention investigation (9,759 keys,
re-baselined, pruning rules tested), D4/D5 acceptance tests, A3/A4 integration, failure scenarios, defect register
R9-F01, R9-P01, R9-S01 (fixed in R9.6b), R9-K01, and the test-only production-order driver. Tests: `retention6`, `decisions6`,
`integration6`, `failures6`, `root6`, `growth6` (in `tests/reliability/agent9/`); reconciled `endurance2` and `endurance3`.

**R9.5:** [R95-INTEGRATION.md](R95-INTEGRATION.md): integration results (route H and route D), defect register
R9-I01..I03, the 11 failure scenarios, and release acceptance tests at five evidence levels.
Tests: `tests/reliability/agent9/integration5.test.ts`.

**R9.4:**
- [R94-DEFECT-CLOSURE.md](R94-DEFECT-CLOSURE.md) is the accepted R9.4 report (`cda66b4`).
- [R94-HANDOFFS.md](R94-HANDOFFS.md) holds the messages for Agents 2, 3 and 5, the verification of A2 `e4d0044`,
  and (§5) the closure verification at A2 `ddfc903` and A3 `1922ffb`, which is the new pinned cutoff.
- The mandatory integration acceptance tests are E2E-1 to E2E-5 in `tests/reliability/agent9/e2e.test.ts`.

**R9.3:** start with [R93-FINAL-REPORT.md](R93-FINAL-REPORT.md). The R9.2 and R9.1 documents below are kept unchanged as history.

| Document | R9.3 section |
|---|---|
| [R93-FINAL-REPORT.md](R93-FINAL-REPORT.md) | Final report (the 20 items) |
| [R93-BASELINE.md](R93-BASELINE.md) | A: branch inventory and combined-tree baselines (CP1) |
| [R93-FINDINGS.md](R93-FINDINGS.md) | 15-field reports and verification, CP2–CP5 (B–K) |
| [BIOLOGY-CONTENT-REVIEW-CHECKLIST.md](BIOLOGY-CONTENT-REVIEW-CHECKLIST.md) | E: §9 Biology 12 addendum, for a human reviewer |
| [R93-WINDOWS-HANDOFF.md](R93-WINDOWS-HANDOFF.md) | L: acceptance criteria, 300 MB rule, each experiment separated from its authorization |
| [R93-ACCEPTANCE-MATRIX.md](R93-ACCEPTANCE-MATRIX.md) | M: F01–F30 at eight levels |

**R9.2 (history):** start with [R92-FINAL-REPORT.md](R92-FINAL-REPORT.md).

| Document | R9.2 section |
|---|---|
| [R92-FINAL-REPORT.md](R92-FINAL-REPORT.md) | Final report: inventory, verified corrections, remaining and new defects, results, limitations |
| [R92-BASELINE-AND-VERIFICATION.md](R92-BASELINE-AND-VERIFICATION.md) | A, B (CP1) |
| [R92-FINDINGS.md](R92-FINDINGS.md) | 15-field reports, CP2–CP6 (including the CP6 re-verification and changed expectations) |
| [R92-RENDERING-RECOGNITION-CONTEXT.md](R92-RENDERING-RECOGNITION-CONTEXT.md) | G, I (CP3) |
| [R92-WINDOWS-HANDOFF.md](R92-WINDOWS-HANDOFF.md) | M: superseded by R93-WINDOWS-HANDOFF.md |
| [R92-ACCEPTANCE-MATRIX.md](R92-ACCEPTANCE-MATRIX.md) | N: superseded by R93-ACCEPTANCE-MATRIX.md |

**R9.1 (history):** start with [RELIABILITY-AUDIT.md](RELIABILITY-AUDIT.md), which is the summary.

| Document | R9.1 section |
|---|---|
| [RELIABILITY-AUDIT.md](RELIABILITY-AUDIT.md) | Summary, generated testing (L), Agent 5 findings re-verified, privacy, limitations, next batch |
| [TEST-BASELINE.md](TEST-BASELINE.md) | A: totals per branch, by identity |
| [COVERAGE-GAP-REGISTER.md](COVERAGE-GAP-REGISTER.md) | B |
| [FAILURE-INJECTION-AND-RECOVERY.md](FAILURE-INJECTION-AND-RECOVERY.md) | C, D, E |
| [SCIENTIFIC-VERIFICATION.md](SCIENTIFIC-VERIFICATION.md) | F, G, H, I, J |
| [WORKFLOW-SCENARIOS.md](WORKFLOW-SCENARIOS.md) | K: W1–W15 |
| [FLAKY-TEST-ANALYSIS.md](FLAKY-TEST-ANALYSIS.md) | M |
| [AUTOMATED-VERIFICATION-STRATEGY.md](AUTOMATED-VERIFICATION-STRATEGY.md) | N (recommendations only) |
| [WINDOWS-VERIFICATION-HANDOFF.md](WINDOWS-VERIFICATION-HANDOFF.md) | O: for Agent 1, via ChatGPT and the owner |
| [RELIABILITY-ACCEPTANCE-GATES.md](RELIABILITY-ACCEPTANCE-GATES.md) | P: proposed |
| [FUNCTIONAL-DEFECTS.md](FUNCTIONAL-DEFECTS.md) | Findings register (15 fields each) |

## Running the suite

The suite needs the other agents' modules. On main almost everything skips cleanly. Use a disposable combined tree:

```
NODE=<node 26> tools/agent9/overlay.sh origin/main origin/agent1/b1-b2-preparation \
  origin/claude/hopeful-hypatia-airb3y origin/claude/gracious-franklin-mu1roc origin/claude/cool-johnson-gv6yvt
R9_SEED=424242 ...           # another property seed
R9_REPORTER=junit ... > r9.xml && node tools/agent9/junitDiff.ts summary r9.xml
```

**Conventions:**
- Plain test: an invariant that holds today.
- `{todo}`: an open finding; the test asserts the expected behaviour.
- `{skip}`: the required module is absent, or the scenario is pending integration.
- A fixed finding's test becomes a plain test with its assertions unchanged, marked by an "R9.2 CP6: verified FIXED" comment. It fails on older heads (negative control).

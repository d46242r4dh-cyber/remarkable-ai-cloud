# Agent 9: automated verification strategy (R9.1 §N)

**These are recommendations only.**
- Agent 9 has not changed GitHub Actions, `package.json` scripts, shared test configuration or repository settings.
- Adopting any of this is a decision for the owner and Agent 5.

## 1. Layers and owners

| Layer | Owner | What it proves | Where |
|---|---|---|---|
| Fast focused checks | Each agent | The changed module still works | `node --test <changed test files>` |
| Agent-owned unit tests | A1–A4 | Behaviour as designed by the owner | Each agent's `tests/` |
| Independent regression tests | **A9** | Invariants checked against independent oracles and models; open findings as `{todo}` | `tests/reliability/agent9/` |
| Contract tests | **A5** | Cross-agent contract conformance | Agent 5's branch |
| Security tests | **A6** | Leaks, authorization, privacy, mutations | `tests/security/agent6/` |
| Performance benchmarks | **A7** | Memory, VRAM and latency budgets | Agent 7 |
| Recognition evaluation | **A8** | Accuracy on approved datasets | Agent 8 |
| Full-suite verification | A5 (integration), A9 (identity diff) | No identity regressed | `tools/agent9/junitDiff.ts` |
| Windows verification | **A1** | Windows-only tests pass on the owner's PC | [Handoff](WINDOWS-VERIFICATION-HANDOFF.md) |
| Physical acceptance | **A1** | End to end on the tablet | B1–B4 procedures |

## 2. Cadence

| Gate | When | Runs | Pass rule |
|---|---|---|---|
| **Per commit** (agent's own branch) | Every commit | The agent's focused tests; privacy scan; ownership check (`git diff --name-only` within the agent's paths) | All focused tests pass; privacy 0; no foreign paths |
| **Per batch** (checkpoint) | Each agent checkpoint | The agent's full test directory + the full suite on Linux with Node 26, JUnit; `junitDiff diff` against the previous checkpoint | **No new failing identity**. A count that is unchanged while identities differ is a failure of this gate. New `{todo}` tests are allowed only with a findings-register ID |
| **Pre-integration** (before A5 builds an integration branch) | Per integration step | The combined review tree (`tools/agent9/overlay.sh main <refs…>`); the full suite + A5 contract tests + A6 security tests + A9 suite with **two property seeds** | Identity diff vs main: only the agents' own new tests added; 0 new failures; A9 todo list reviewed (each open item accepted or blocking); path conflicts refused |
| **Pre-release** | Before any personal daily-use build | Everything above + the Windows full suite (A1, W2) + the Ollama conformance kit (A1) + A7 budgets + A8 thresholds | The gates in [RELIABILITY-ACCEPTANCE-GATES.md](RELIABILITY-ACCEPTANCE-GATES.md) for the target level |
| **Physical acceptance** | Per physical batch, with owner authorization | A1's procedures only | A1's evidence; A9 reconciles it with the mock-based W13–W15 results |

## 3. Practices

1. **Compare by identity, never by counts.** Store each gate's JUnit XML as the baseline for the next gate.
2. **Open defects are `{todo}` tests that assert the expected behaviour.**
   - The suite stays green while the open list stays visible.
   - When a fix lands, the todo "passes", and the owner promotes it to a plain test.
3. **Seeds are recorded.**
   - Property tests print the seed and the minimal case.
   - Use the default seed per commit and a rotating seed per batch: `R9_SEED=<batch number>`.
   - A new failure under a new seed is a finding, not flakiness.
4. **No rerun-until-green.**
   - A failure that disappears on rerun is logged as an intermittent failure, with its frequency, and investigated ([FLAKY-TEST-ANALYSIS.md](FLAKY-TEST-ANALYSIS.md)).
5. **Runtime.**
   - CI or cloud runs should use Node 26 to match `engines`.
   - If an older Node is used, label the run as such.
   - Node 22 currently gives identical results, but that is not a supported configuration.
6. **Platform.**
   - The 107 Windows-only identities are expected failures on Linux. Keep them listed by identity (Appendix A of the handoff), not as a count.
   - They are only "verified" once A1 reports them passing on Windows.
7. **Bounded tests only.** No unbounded fuzzing; every generator has run and shrink limits; every async test has a deadline.

## 4. Suggested CI shape (for the owner and A5 to decide; not implemented)

- Job 1, Linux, Node 26: the full suite with JUnit, then `junitDiff diff` against the stored baseline. Fail on a new failing identity.
- Job 2: the Agent 9 suite with `R9_SEED=$GITHUB_RUN_NUMBER`. On failure, the log already contains the seed and the minimal input.
- Windows jobs **only if** the owner approves a Windows runner. They are no substitute for A1's verification on the owner's real PC (real ACLs and known folders).

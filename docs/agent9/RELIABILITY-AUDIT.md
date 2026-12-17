# Agent 9: reliability audit summary (R9.1)

- **Agent:** Agent 9, Chief Reliability and Automated Testing Lead. Owns independent functional reliability testing, regression coverage, recovery verification, test reproducibility and failure-injection scenarios. Owns no production code.
- **Branch:** `claude/eager-meitner-t259yf`, based on main `ed69d20`.
- **Date:** 2026-12-15.

**Evidence classes:**
- **[V]**: independently verified by Agent 9 in this batch.
- **[R]**: reported by another agent and not re-verified.
- **[H]**: historical baseline.
- **[S]**: synthetic result (mocks, synthetic fixtures).
- **[U]**: unverified physical behaviour.
- **[P]**: proposed future criterion.

## 1. Reviewed commits [V]

The remote heads were verified with `git ls-remote` before review:

| Agent | Branch | Head |
|---|---|---|
| main | `main` | `ed69d20` |
| A1 | `agent1/b1-b2-preparation` | `eb15e33` (moved on from the previously reviewed `84c5fc5`) |
| A2 | `claude/hopeful-hypatia-airb3y` | `1046a27` |
| A3 | `claude/gracious-franklin-mu1roc` | `fd1e42a` |
| A4 | `claude/cool-johnson-gv6yvt` | `706bbc7` |
| A5 | `claude/laughing-carson-w2zon4` | `6a3145b` (docs only) |
| A6 | `claude/gracious-ptolemy-diqzze` | `2334d59` |
| A7, A8 | none found | — |

**How other branches were used:**
- Only through disposable worktrees (`tools/agent9/overlay.sh`): main plus the files each branch changed, with conflicting paths refused.
- **No branch was merged** into the Agent 9 branch or anywhere else.

## 2. Headline results

| Area | Result | Detail |
|---|---|---|
| Baseline | main 743/631/100/12 **reproduced exactly** [V]; combined A1–A4 tree 1557/1438/107/12; Node 22 and 26 identical | [TEST-BASELINE.md](TEST-BASELINE.md) |
| Environment failures | All 107 Linux failures are Windows-only platform refusals, listed by identity. **They are missing verification, not harmless** | [Handoff, Appendix A](WINDOWS-VERIFICATION-HANDOFF.md) |
| Intermittent failures | 0 in 14 full-suite runs (sequential, randomized, time zone, parallel) [V] | [FLAKY-TEST-ANALYSIS.md](FLAKY-TEST-ANALYSIS.md) |
| Agent 9 suite | 143 tests on the combined tree: 116 pass, **0 fail**, 23 todo (open findings), 4 skipped (pending integration) [V][S] | `tests/reliability/agent9/` |
| Confirmed defects | 16 Agent 9 findings: 1 High (R9-P01), 1 Medium-High (R9-M01), 8 Medium, 1 Low-Medium, 5 Low. Plus 3 confirmations of open Agent 5 findings (trailing "=" = R9-M06, epoch = S6-I01, hints-first). R9-S01 also confirms A5 and S6-G08 | [FUNCTIONAL-DEFECTS.md](FUNCTIONAL-DEFECTS.md) |
| Ambiguous requirements | R9-I01 (cross-agent provenance), R9-A01, R9-A03 to R9-A08 | same |
| Workflows | W1–W6 and W11–W15 pass on mocks [S]; W5 content open (R9-I01); **W7–W10 pending integration** | [WORKFLOW-SCENARIOS.md](WORKFLOW-SCENARIOS.md) |
| Physical behaviour | **Not verified** [U]: tablet, USB, storage, Ollama, upload idempotency, readability | handoff |

## 3. Generated-input testing (§L) [V][S]

The runner is in `tests/reliability/agent9/support.ts`.
- It uses a Mulberry32 PRNG.
- Generators: `int`, `nonZeroInt`, `oneOf`, `tuple`, `array`, each with greedy shrinking.
- `property()`: ≤ 5000 runs and ≤ 200 shrink steps. `propertyAsync()`: ≤ 1000 runs, no shrinking.
- On failure it reports `seed=… case=… original … minimal …`.
- The default seed is `0x9e3779b9`; `R9_SEED` overrides it.
- There are no external dependencies.
- The runner is itself tested (`propertyRunner.test.ts`): reproducibility, bounds and minimal counterexamples.

**Applied to:**
- mathematical operations: fractions, equations, quadratics, factoring, expansion, graphs;
- physics formulas;
- Punnett crosses;
- state transitions: ledger, lock controller, delivery, tutoring sessions;
- date calculations;
- flashcard scheduling;
- revision plans;
- document structures (60 generated PDFs);
- change detection.

Unit conversions were covered only through formula inputs: conversion-only questions are unsupported.

**Recorded failing seed:**
- seed `2654435769` (= `0x9e3779b9`) gave the minimal case `[12, "easy"]` for the early-review bound.
- This led to R9-A03. The bound was then documented as 2.95.

**Alternate seeds:** 1 and 424242 gave identical results.

## 4. Agent 5 known findings re-verified (§6)

| A5 finding | Status at reviewed head | Evidence |
|---|---|---|
| Locked ANSWER activating after an incomplete unlock baseline | **Not reproduced** at A2 `1046a27`. `flow.baseline` refuses any batch with a recognition failure; the locked-era command stays inert [V][S] | `activation.test.ts` |
| Lock-epoch invalidation (`stillUnlocked` ignores the epoch) | **Still open.** Lock→unlock during generation delivers the earlier answer to the mock device [V][S]. Owners: A5, A6 (S6-I01) | `activation.test.ts` (todo) |
| Hint-only answer leakage (A3 "Why" line) | **Still open** at A3 `fd1e42a` [V] | `math.test.ts` (todo) |
| A4 hint leak via latex and plots | Not re-tested: answer-leak tests are Agent 6's | — |
| Arithmetic ending in "=" rejected | **Still open** [V] | `math.test.ts` (todo, R9-M06) |
| Abandoned tutoring sessions exhaust capacity | **Still open** [V]; also the temporary-session variant R9-S02 | `study.test.ts` (todo) |
| Learning-data persistence and deletion | Delete-all + restart keeps records gone **on the in-memory mock store** [S]. The real-store deletion boundary (A5 K-2) is unverified [U] | `recovery.test.ts` |
| Unverified physical upload idempotency | Still unverified [U]. The mock behaviour is tested both ways (idempotent and not) [S] | handoff W8 |
| Inconsistent shared response lifecycle | One undocumented edge found (R9-A06); otherwise the ledger matches the documented lifecycle exhaustively [V] | `stateMachine.test.ts` |

## 5. Privacy and ownership [V]

- **Data:** synthetic data only. No real notebook content, device access, network inference, paid API, model download or new dependency.
- **Paths:** every change is under `docs/agent9/`, `tests/reliability/agent9/`, `tests/fixtures/agent9/` and `tools/agent9/`. This was verified with `git diff --name-only origin/main` before each checkpoint.
- **Privacy scan:** `node scripts/privacyScan.ts` reported 0 findings at every checkpoint. The local denylist is not present in the cloud container.
- **Runtime:** Node 26.15.0 was used as a scratch binary outside the repository. It is not installed and not committed.
- **Not touched:** production code, contracts, other agents' tests, shared configuration, CI, main, pull requests and force-pushes.

## 6. Limitations

- Linux only; no Windows run.
- Mocks only: no tablet, USB, real storage or Ollama.
- Agent 4 is not wired into the answer flow (W7–W10).
- Recognition is synthetic, so sub-page regions are not modelled.
- Agent 6's leak matrices and Agent 7's performance were not duplicated.
- Flakiness: 14 runs cannot rule out a low-frequency race, and no wall-clock shift was tested.
- Biology content accuracy needs an independent educational reviewer. No teacher-reviewed accuracy is claimed.
- No release readiness is claimed. See [RELIABILITY-ACCEPTANCE-GATES.md](RELIABILITY-ACCEPTANCE-GATES.md) [P].

## 7. Recommended next reliability batch (R9.2, proposed)

1. Re-run the suite against the next A2, A3 and A4 heads; promote fixed todos to invariants with the owners.
2. Once Agent 5 wires Agent 4 into the flow (integration step 3), turn W7–W10 into end-to-end tests.
3. With Agent 1's W2 and W8 evidence (via ChatGPT and the owner), update the baseline and the W14 assumptions.
4. Add generated tests for:
   - physics "change in" quantities;
   - compound biology terms;
   - composer tables and diagrams, once input types exist.
5. Long-running synthetic soak, bounded (for example 2,000 requests over the mock): ledger and claim growth, shared with Agent 7's budgets.
6. Concurrency: two delivery coordinators over one store (G13), after Agent 5 decides the single-process assumption.

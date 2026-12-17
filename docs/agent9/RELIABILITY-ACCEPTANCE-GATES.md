# Agent 9: proposed reliability acceptance criteria (R9.1 §P)

**These are proposed future criteria.** Nothing here is met just because a test count is high. Each level also requires Agent 6's security gates (`docs/agent6/SECURITY-ACCEPTANCE-GATES.md`), Agent 7's budgets and Agent 8's recognition thresholds. This document covers **functional reliability** only.

The levels are cumulative: each one includes everything below it.

## Level 1: isolated component readiness

| Criterion | Measure |
|---|---|
| Normal workflows | Every supported operation has tests against an **independent** expected value (an oracle or a hand computation), not only the implementation's own output |
| Failure handling | Every public entry point has at least one injected-failure test with a bounded outcome (no hang, no unbounded retry) |
| Unsupported input | Unsupported requests are refused with a reason and never answered with a guess. Tested per subject |
| Consistency | Determinism tests: the same input gives the same output, bytes included where promised |
| Correctness defects | **No open High functional defect** in the component. Today: R9-P01 blocks Agent 3's physics |
| Reproducibility | Generated tests are seeded and bounded; two different seeds pass |
| Evidence | The component's tests pass on Linux and Node 26, and identity diff shows no regression |

## Level 2: mock integration readiness

| Criterion | Measure |
|---|---|
| Normal workflows | W1–W12 pass end to end on the mocks, **with no PENDING INTEGRATION entries** (today W7–W10 are pending) |
| Failure handling | Every row of the failure-injection matrix passes, including "study service unavailable" end to end |
| Recovery | W13–W15 and every recovery test pass; the "must not" table holds, **including the lock-epoch case** (open today) |
| Consistency | Delivery property: ≤ 1 document per key over generated scripts with at least two seeds |
| Correctness defects | No open High; every Medium either fixed or accepted in writing by the owner and Agent 5 |
| Contract | Agent 5 contract tests pass; ambiguous requirements R9-A01, R9-A06, R9-I01 and R9-D01 resolved in the contract |
| Visibility | Degraded answers say so on the tablet (R9-C01 fixed) |
| Reproducibility | 3 randomized orders and 2 time zones with identical identities |

## Level 3: physical prototype readiness

| Criterion | Measure |
|---|---|
| Windows | The full suite on the owner's Windows PC with Node 26: the 107 Appendix A identities pass and the 12 Windows tests run (handoff W2 and W4) |
| Device | Agent 1's B1 and B2 evidence accepted; gates closed afterwards |
| Upload | B3: real duplicate and reconcile behaviour observed. `idempotentUploads` set from evidence; W14 re-checked against that evidence |
| Activation | A2's activation fixes in place, and Agent 6's G-A1 gate met |
| Local model | Ollama conformance kit passes with the chosen model; malformed and timeout paths observed at least once |
| Limits | Agent 1's RAM thresholds (start ≥ 1,000 MB, stop < 500 MB) respected in every run |

## Level 4: personal daily-use readiness

| Criterion | Measure |
|---|---|
| Physical end to end | Each of W1–W15 performed at least once on the tablet with synthetic content, with the response document readable **as judged by the owner on the device** |
| Long-running | At least 7 days of real use without a capacity lock-out (R9-S01 and R9-S02 fixed); ledger and baseline growth within Agent 7's budget |
| Recovery | At least one real restart during processing and one real unknown upload, observed and resolved without a duplicate |
| Data | Learning-data deletion verified on the real store (A5 K-2 resolved) |
| Correctness | No open High or Medium functional defect in any feature the owner enables. Biology content reviewed by an independent educational reviewer if biology is enabled |
| Regression | The per-batch identity diff is clean for the last 3 batches |

## Level 5: full feature completion

| Criterion | Measure |
|---|---|
| Features | Every feature in Agent 5's FEATURE-COMPLETION-MATRIX marked complete with evidence at levels 1–4 |
| Unsupported | Every remaining unsupported input class documented and refused with a reason |
| Defects | All open findings closed or accepted by the owner; no `{todo}` left without an owner decision |
| Reproducibility | Full suite identical under 5 sequential, 3 randomized, 3 time-zone and 3 parallel runs (the same protocol as R9.1) |
| Physical | Agent 1 final acceptance |

## Current position (2026-12-15) [V, synthetic]

- **Level 1** is **not met** by Agent 3 (R9-P01 High). For Agents 2 and 4, Level 1 is met except for Medium items: R9-C01, R9-S01 and R9-S02.
- **Level 2** is **not met**:
  - W7–W10 are pending integration;
  - the lock-epoch item is open;
  - R9-I01 is unresolved.
- **Levels 3–5:** not assessed. They need physical evidence.

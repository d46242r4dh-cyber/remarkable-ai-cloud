# Agent 9: flaky-test investigation (R9.1 §M)

**Date:** 2026-12-15.

**Tree:** the combined review tree (main `ed69d20` + changed files of A1 `eb15e33`, A2 `1046a27`, A3 `fd1e42a`, A4 `706bbc7`).

**Runtime:** Node 26.15.0 on Linux x64, as root.

**Rule followed:**
- Every run was kept and compared by identity.
- No run was retried, discarded or selected.
- No other agent's test was modified.

## 1. Runs [V]

| Run | Condition | Exit | Outcome vs `seq1` (pre-existing tests, by identity) |
|---|---|---|---|
| seq1–seq5 | Repository command, `--test-concurrency=1`, 5 consecutive runs | 1 (the 107 Windows-only failures) | identical |
| rand11, rand22, rand33 | `--test-randomize --test-random-seed=11 / 22 / 33` | 1 | identical |
| tz Pacific/Kiritimati (UTC+14), America/Los_Angeles, Pacific/Pago_Pago (UTC−11) | `TZ=…` | 1 | identical |
| par1–par3 | Default concurrency (parallel test files) | 1 | identical |
| faketime | Shifted wall clock via `libfaketime` | — | **Not performed**: `libfaketime` is not installed, and installing it would be a new dependency. Recorded as a gap |

**Result:** 14 complete runs. **0 intermittent outcomes**, and the same 107 failures and 12 skips every time.

**Contamination note:** during rand33 and later runs, Agent 9 was copying its own new test files into the same combined tree. Those runs therefore contain extra `tests/reliability/agent9/` tests. They were excluded from the comparison, and every pre-existing identity was compared.

**Tool defect found and fixed during the analysis:**
- `junitDiff diff` first collapsed the two cases that share one identity (a file-level failure reported without a file attribute).
- Under randomized order this showed as a spurious PASS→FAIL.
- Duplicates are now compared as outcome multisets, and the tool prints the number of shared identities.

## 2. Candidates considered

| Cause | Evidence | Verdict |
|---|---|---|
| Port allocation race (known candidate S-18, `downloadTransport.test.ts:198`, closed-port race) | Passed in all 14 runs, including 3 parallel runs | **Not reproduced.** 14 runs cannot exclude a low-frequency race. Owner: Agent 1 (transport) / Agent 6 (S-18) |
| Timing assumptions | No timeouts or slow-test failures; the suite takes about 27 s sequential and about 11 s parallel | None observed |
| Shared mutable state / test ordering | 3 randomized orders identical to sequential | None observed |
| Temporary file collisions | Parallel runs identical | None observed |
| Date and time zone | UTC+14 and UTC−11 identical; Agent 4's `utcDay` is verified as zone-independent (`study.test.ts`) | None observed. A faked wall clock was not tested (gap) |
| Unseeded randomness | Agent 9 property tests are seeded (default `0x9e3779b9`, recorded in every failure message). Re-run with seeds 1 and 424242: identical | None in Agent 9 tests. Other agents' tests were not audited for seeding |
| Incomplete cleanup | No leftover-file failures across 14 consecutive runs | None observed |
| Runtime-version differences | Node 22 and Node 26 identical on every tree (by name) | None observed on Linux |
| Platform assumptions | The 107 failures are deterministic platform refusals (see [TEST-BASELINE.md](TEST-BASELINE.md) §3) | Environment limitation, not flakiness |

## 3. Agent 9's own suite

- Every timing-dependent Agent 9 test uses a bounded deadline (`within()`) or a gate the test releases explicitly.
- No test sleeps waiting for a race.
- One development-time hang (a gate never released after an assertion threw) was found and fixed with `try/finally` before commit.
- The suite runs in about 0.3 s per file and has no network or file-system side effects outside the in-memory mock store.

## 4. Recommendations (owners act; Agent 9 does not modify their tests)

1. **Agent 1 / Agent 6:** if S-18 recurs, record the exact port and timing. An ephemeral port with `listen(0)` and an explicit close-wait would remove the race class.
2. **Agent 5:** adopt identity-based comparison (`junitDiff diff`) for per-batch baselines, so that a count that stays the same while identities change is detected.
3. A wall-clock shift test (faketime) needs an approved tool or an injectable clock. Agent 4's study code already takes `today` as an input, so it is covered without one.

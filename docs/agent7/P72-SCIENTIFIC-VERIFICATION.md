# P7.2 Part F: Agent 3 scientific engine, cancellation and hard-budget reverification

Agent 7, P7.2 checkpoint 4. Evidence labels: **[M]** measured here, **[R]** read in code, **[E]** estimate, **[T]** target.
All runs are on cloud Linux (Node v22.23.5, 4 vCPU Xeon). They are not laptop evidence. The inputs are synthetic.
Agent 3 owns the solvers. Nothing here is a competing solver. The tools only call Agent 3's public `solve(request, signal)` and measure what happens.

## Commits

| | Commit | Notes |
|---|---|---|
| P7.1 / CP1 baseline | `b8cbdf6` | as in `P72-BENCHMARK-VERIFICATION.md` |
| Reverified now | **`dfdd3f8`** (`claude/gracious-franklin-mu1roc`, Batch 3) | adds `LIMITS.maxMillis = 2000` checked in `Budget.spend` every 256 calls (S6-F12), two-pass graph sampling (S6-F03), limits/linalg/physics features |

Results: `benchmarks/agent7/results/a3-cancellation.{json,md}` (`dfdd3f8`) and `a3-cancellation-b8cbdf6.{json,md}` (baseline), produced by `benchmarks/agent7/a3/cancellation.ts`.

## Method: four ways of measuring "did it stop?"

"A Promise.race timeout alone is not evidence that computation has stopped." The tool therefore measures each case four ways:

1. **No abort.** It records wall time, CPU time, the longest event-loop block (1 ms interval probe) and how often Agent 3 polled `signal.aborted`, with the longest gap between polls.
2. **`AbortSignal.timeout(100)`.** This is what a caller would normally pass. It records when the call settles and what it returned.
3. **Deadline read at each poll.** The signal's `aborted` is computed from the clock at the moment Agent 3 reads it. This shows what cooperative cancellation *could* achieve with Agent 3's existing poll points.
4. **Worker `terminate()` at 100 ms.** The solver runs in a worker thread (`a3/worker-solve.ts`) and is killed. This is hard termination, independent of Agent 3's cooperation.

After each call, CPU use in the next 200 ms is recorded. A non-zero value would mean work continued in the background.

## Results at `dfdd3f8` [M]

| Case | No abort: ms | Longest event-loop block | Polls / longest gap | `AbortSignal.timeout(100)` | Deadline at each poll | Worker kill at 100 ms |
|---|---:|---:|---|---|---|---|
| sqrt graph, 19 terms | 2,012 | 2,012 ms | 30,211 / 3.4 ms | **2,018 ms**, returns "Not supported" (time limit) | **100.2 ms** TimeoutError | gone in 6.7 ms |
| sqrt graph, 6 terms | 674 | 674 ms | 10,674 / 1.9 ms | **678 ms**, returns the **full answer** | **100.6 ms** TimeoutError | gone in 5.8 ms |
| factor composite constant | 204 | 204 ms | 90,681 / **181.9 ms** | 184 ms, "Not supported" | **188 ms** (overshoot 88 ms) | gone in 2.6 ms |
| graph high degree, rational pole | 0.4 / 2.5 | — | — | finishes first | finishes first | finishes first |
| factor large coefficients, expand-400, power tower, long sum | ≤ 1.3 | — | — | refused or answered in ≤ 1.3 ms | — | — |
| check-my-work, left-to-right (30 terms) | 3.4 | 3.6 ms | 303 / 1.4 ms | 1.7 ms | — | — |
| biology, 1,920 characters (12 lines) | 0.6 | 1.1 ms | 3 / 0.4 ms | 0.6 ms | — | — |
| quadratic (control) | 0.6 | 1.1 ms | 44 / 0.1 ms | 0.7 ms | — | — |

In every case, CPU use in the 200 ms after settling was ≤ 0.6 ms, which is timer noise. No case kept computing after it returned or threw.
Worker start-up was 69–136 ms per solve.

## P7.1 → P7.2 comparison

| Item (P7.1 id) | `b8cbdf6` [M] | `dfdd3f8` [M] | Status |
|---|---|---|---|
| A 100 ms caller timeout does not stop the engine | the timeout did not take effect; sqrt-19 settles at 2,179 ms | settles at 2,018 ms; sqrt-6 delivers a full answer at 678 ms | **OPEN.** A2's timeout is still not honoured. Only the internal 2 s cap acts |
| No hard wall-clock bound on one run | none: sqrt-19 ran 2,284 ms until the operation budget ran out | **`maxMillis` 2,000 ms**: sqrt-19 stops at 2,012 ms, 12 ms past the cap | **CLOSED for runaway work.** Every case is now bounded at about 2 s |
| sqrt graph cost | 2,284 ms (19 terms) | 2,012 ms; 674 ms for 6 terms | **Bounded, still slow.** Exact sqrt sampling is still expensive; 2 s is far above the 100 ms interactive target [T] |
| Composite-constant factorization | 213 ms, 190 ms poll gap | 204 ms, 182 ms poll gap | **OPEN.** Uncharged candidate generation |
| Swallowed budget errors | `leftToRightValue` uses a no-op budget and a bare `catch` | unchanged (`evaluate.ts:413`, `:427`) [R] | **Bounded by input limits** (3.4 ms at 30 terms). Low priority |
| Graph sampling | single pass | two passes when every point is clipped (`functions.ts` S6-F03) [R] | worst case up to 2× sampling cost, still under `maxMillis` [E] |
| Biology lookup scaling | 0.2–0.6 ms | 0.6 ms at 1,920 characters | **No issue** |

## Analysis

### 1. Cooperative cancellation vs actual termination

- Agent 3's engines are synchronous. The `AbortSignal.timeout` timer can only fire when the event loop runs, and the event loop is blocked for the whole solve: the longest block equals the solve time (2,012 ms and 674 ms) [M].
- `signal.aborted` is therefore still `false` at every one of the 30,211 polls. The call returns normally, after the deadline.
- For sqrt-6 it returns the **complete answer** 578 ms after the caller wanted to stop. A caller that uses `Promise.race` would *report* a timeout at 100 ms while the CPU stays busy and the thread stays blocked until 674 ms.

### 2. The poll points are already good enough for a cooperative deadline

- With the deadline read at each poll, the graph cases stop at 100.2–100.6 ms [M]. The longest gap between polls is ≤ 3.4 ms, which is far inside a 10 ms target [T].
- **Proposal F-1 (Agent 3; contract via Agent 5):** compute one deadline as `min(start + LIMITS.maxMillis, caller deadline)` and check it at the existing clock check in `Budget.spend`.
  - The caller deadline can come from a field such as `deadlineMs` on the request, or from the solver options.
  - An `AbortSignal` cannot carry this: its timer cannot fire during a synchronous run.
  - Agent 3's check every 256 calls overshot by 12 ms in the 2 s case [M]. At the sqrt-19 polling rate (0.067 ms per call), 256 calls is about 17 ms [E]. That fits a 100 ms target only if the stride is kept, or the clock is read on every call (`Date.now()` costs about 25–40 ns [E]).

### 3. The one place where polling is too sparse

- `factor-composite-constant` has a **182 ms gap** with no `spend()` call [M]. The cause is the candidate generation in `factor.ts` `rationalRootSplit` [R]. With 1,344 divisors each, it builds every p×q pair, takes a gcd and sorts them, all before the first charged operation.
- It uses little memory (an ad-hoc run fitted a 32 MB heap; that run is not in the committed results) but blocks the thread.
- **Proposal F-2 (Agent 3):** charge `spend()` per candidate pair, or cap the coprime pairs, or stop at the first root found (lazy generation). Regression requirement: max poll gap ≤ 10 ms [T] on `factor-composite-constant`.

### 4. Hard termination

- `Worker.terminate()` stopped every running case within 2.6–6.7 ms [M], whatever Agent 3 polls.
- The cost is start-up: 69–136 ms per worker [M]. **Proposal F-3 (Agent 2, which owns the pipeline):** keep one persistent solver worker, created at first use.
  - It ends a solve by `terminate()` plus respawn **only** when the cooperative deadline is missed by more than a grace period (for example 250 ms [T]).
  - This is a safety net, not the main mechanism: respawn costs about 110 ms, and every kill discards the JIT warm-up.
  - Memory: one extra V8 isolate, ≈ 10–20 MB RSS [E]. To be measured on the laptop under L-levels (see the CP6 dashboard).
  - Activation, exam-lock and one-response rules remain in the main thread. The worker computes only, and a killed solve produces **no** answer.

### 5. No background work after settling

The 200 ms CPU check after every call was at noise level (≤ 0.6 ms). Nothing scheduled more work after it returned. This is consistent with the synchronous design. It needs re-checking if Agent 3 ever introduces async steps.

## Regression tests to hand to Agent 3 (synthetic; Agent 3 owns them)

| # | Test | Pass criterion [T] | Status at `dfdd3f8` [M] |
|---|---|---|---|
| F-T1 | sqrt graph, 19 terms, deadline 100 ms | settles ≤ 110 ms with an "unsupported/time limit" result; no answer delivered after the deadline | fails: 2,018 ms |
| F-T2 | the same with no caller deadline | settles ≤ `maxMillis` + 50 ms | **passes**: 2,012 ms |
| F-T3 | max gap between `spend()` calls, all hostile cases | ≤ 10 ms | fails on factor-composite: 182 ms |
| F-T4 | longest event-loop block per solve | ≤ deadline + 10 ms | fails while F-T1 fails |
| F-T5 | CPU in the 200 ms after settling | ≤ 2 ms | **passes** |
| F-T6 | the worker variant: killed at deadline + grace | thread gone ≤ 20 ms; no result delivered | **passes** with Agent 7's harness: ≤ 6.7 ms |
| F-T7 | `leftToRightValue` at the input-limit maximum | ≤ 10 ms | **passes**: 3.4 ms at 30 terms |

The suite is `node --max-old-space-size=512 benchmarks/agent7/a3/cancellation.ts --a3=<checkout> [--write]`. It runs sequentially, takes about 1 minute, and uses fixed inputs.

## Handoffs

- **Agent 3 (urgent):** F-1 caller deadline in `Budget`; F-2 charge factor candidate generation. Both are small and local to `shared/limits.ts` and `factor.ts`.
- **Agent 5:** contract field for the caller deadline (request or solver options). Agent 3 should not depend on `AbortSignal` timers.
- **Agent 2:** do not treat a `Promise.race` timeout as stopped work. Until F-1 lands, the 2 s `maxMillis` is the effective bound. F-3 persistent worker is optional and depends on the laptop memory measurements.
- **Agent 9:** F-T1…F-T7 can join the functional reliability suite as resource assertions.

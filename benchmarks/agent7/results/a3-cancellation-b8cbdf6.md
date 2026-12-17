# Agent 7 P7.2 Part F: Agent 3 cancellation and hard-budget verification

Generated 2026-12-15T04:48:52.888Z by `node benchmarks/agent7/a3/cancellation.ts --a3=<checkout> --write` (Node v22.23.5, linux; cloud, not the laptop).

| Case | Class | No abort: ms / CPU ms | Longest event-loop block ms | Signal polls / longest gap ms | `AbortSignal.timeout(100)`: settles after ms (how) | Deadline read at each poll (100 ms): settles after ms (how) | Worker terminate() at 100 ms |
|---|---|---|---:|---|---|---|---|
| sqrt-graph-19-terms | graph sampling (exact sqrt) | 2284.1 / 2303.9 | 2284.3 | 34231 / 2.4 | 2178.6 (returned: "Not supported") | 100.6 (TimeoutError) | gone in 6.5 ms (startup 112.1 ms) |
| sqrt-graph-6-terms | graph sampling (exact sqrt) | 663 / 665.5 | 663.4 | 10674 / 1.6 | 654.9 (returned: "Interpreted question") | 100.6 (TimeoutError) | gone in 5.2 ms (startup 112.2 ms) |
| graph-high-degree | graph sampling | 0.2 / 0.2 | 1.4 | 8 / 0.1 | 0.3 (returned: "Not supported") | 0.4 (returned a result before the deadline) | finished first (startup 110.2 ms) |
| graph-rational-pole | graph sampling | 2.8 / 2.9 | 2.9 | 2256 / 0.7 | 2.1 (returned: "Interpreted question") | 2.8 (returned a result before the deadline) | finished first (startup 110.7 ms) |
| factor-composite-constant | factorization limits | 212.8 / 252.9 | 213 | 90681 / 190.3 | 187.8 (returned: "Not supported") | 179.5 (TimeoutError) | gone in 2.6 ms (startup 109.6 ms) |
| factor-large-coefficients | factorization limits | 0.6 / 0.7 | 1.9 | 25 / 0.4 | 0.5 (returned: "Interpreted question") | 0.5 (returned a result before the deadline) | finished first (startup 101.9 ms) |
| expand-400 | operation budget | 0.1 / 0.1 | 1.3 | 8 / 0.1 | 0.2 (returned: "Not supported") | 0.4 (returned a result before the deadline) | finished first (startup 104.4 ms) |
| power-tower | operation budget | 0.3 / 0.4 | 1.6 | 10 / 0.3 | 0.3 (returned: "Not supported") | 0.4 (returned a result before the deadline) | finished first (startup 109.6 ms) |
| long-sum-3000 | input limit | 0 / 0 | 1.2 | 3 / 0 | 0.2 (returned: "Not supported") | 0.1 (returned a result before the deadline) | finished first (startup 114.2 ms) |
| check-work-left-to-right | uncharged evaluation (leftToRightValue) | 2.1 / 2.4 | 2.2 | 303 / 0.6 | 2.2 (returned: "Interpreted question") | 1.9 (returned a result before the deadline) | finished first (startup 105.6 ms) |
| biology-1920-chars | biology lookup scaling | 0.6 / 0.6 | 1.1 | 3 / 0.5 | 0.6 (returned: "Interpreted question") | 0.6 (returned a result before the deadline) | finished first (startup 65.1 ms) |
| quadratic (control) | control | 0.5 / 0.5 | 1.2 | 44 / 0.1 | 1.1 (returned: "Interpreted question") | 1 (returned a result before the deadline) | finished first (startup 106 ms) |

CPU in the 200 ms after each call settled was recorded in the JSON (`cpuAfter200Ms`); non-zero values beyond timer noise would mean work continued in the background.

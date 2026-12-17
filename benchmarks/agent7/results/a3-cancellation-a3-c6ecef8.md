# Agent 7 Agent 3 cancellation and hard-budget verification (a3-c6ecef8)

Generated 2026-12-15T22:13:41.347Z by `node benchmarks/agent7/a3/cancellation.ts --a3=<checkout> --write --tag=a3-c6ecef8` (Node v22.23.5, linux; cloud, not the laptop).

| Case | Class | No abort: ms / CPU ms | Longest event-loop block ms | Signal polls / longest gap ms | `AbortSignal.timeout(100)`: settles after ms (how) | Deadline read at each poll (100 ms): settles after ms (how) | `Promise.race` 100 ms: returns / solve finishes ms | Worker terminate() at 100 ms |
|---|---|---|---:|---|---|---|---|---|
| sqrt-graph-19-terms | graph sampling (exact sqrt) | 2012.6 / 2012.7 | 2013 | 26373 / 2.8 | 2010.2 (returned: "Not supported") | 100.3 (TimeoutError) | 2003.8 / 2003.8 | gone in 4 ms (startup 214.8 ms) |
| sqrt-graph-6-terms | graph sampling (exact sqrt) | 844.9 / 833.8 | 845.1 | 10675 / 3.7 | 803.2 (returned: "Interpreted question") | 100.1 (TimeoutError) | 820.1 / 820.1 | gone in 2.9 ms (startup 178.3 ms) |
| graph-high-degree | graph sampling | 0.2 / 0.2 | 1.4 | 9 / 0.2 | 0.4 (returned: "Not supported") | 0.2 (returned a result before the deadline) | 0.6 / 0.6 | finished first (startup 155 ms) |
| graph-rational-pole | graph sampling | 1.9 / 1.9 | 2 | 2257 / 0.2 | 3.1 (returned: "Interpreted question") | 4.4 (returned a result before the deadline) | 2.2 / 2.2 | finished first (startup 130.1 ms) |
| factor-composite-constant | factorization limits | 34.2 / 44.9 | 34.3 | 200000 / 2.2 | 27.1 (returned: "Not supported") | 40.3 (returned a result before the deadline) | 17.9 / 17.9 | finished first (startup 145.9 ms) |
| factor-large-coefficients | factorization limits | 1.1 / 1.1 | 1.2 | 26 / 0.2 | 0.5 (returned: "Interpreted question") | 0.3 (returned a result before the deadline) | 0.6 / 0.6 | finished first (startup 148.9 ms) |
| expand-400 | operation budget | 0.2 / 0.2 | 1.4 | 9 / 0.1 | 0.3 (returned: "Not supported") | 0.3 (returned a result before the deadline) | 0.6 / 0.6 | finished first (startup 134.7 ms) |
| power-tower | operation budget | 0.3 / 0.3 | 1.6 | 11 / 0.2 | 0.4 (returned: "Not supported") | 0.2 (returned a result before the deadline) | 0.5 / 0.5 | finished first (startup 151.4 ms) |
| long-sum-3000 | input limit | 0.1 / 0.1 | 1.3 | 4 / 0.1 | 0.1 (returned: "Not supported") | 0 (returned a result before the deadline) | 0.4 / 0.4 | finished first (startup 150.5 ms) |
| check-work-left-to-right | uncharged evaluation (leftToRightValue) | 3.1 / 6.9 | 3.2 | 426 / 1.1 | 3.8 (returned: "Interpreted question") | 2.1 (returned a result before the deadline) | 2.3 / 2.3 | finished first (startup 159.7 ms) |
| biology-1920-chars | biology lookup scaling | 1.5 / 0.8 | 1.5 | 4 / 0.8 | 0.6 (returned: "Interpreted question") | 1.1 (returned a result before the deadline) | 1.3 / 1.3 | finished first (startup 107 ms) |
| rational-roots-d8-composite | rational-root candidates | 31.5 / 36.2 | 31.6 | 199988 / 1.9 | 21.5 (returned: "Not supported") | 30.7 (returned a result before the deadline) | 13.7 / 13.7 | finished first (startup 150.3 ms) |
| rational-roots-d3 | rational-root candidates | 25.3 / 40.5 | 25.4 | 66618 / 3.6 | 11.4 (returned: "Not supported") | 20.1 (returned a result before the deadline) | 15.9 / 15.9 | finished first (startup 132.7 ms) |
| integrate-polynomial | integration | 2.8 / 5.3 | 10.3 | 123 / 1 | 0.9 (returned: "Interpreted question") | 0.5 (returned a result before the deadline) | 0.9 / 0.9 | finished first (startup 133.7 ms) |
| expand-multivariate-8 | symbolic (large expression) | 1.7 / 1.8 | 1.8 | 48 / 0.5 | 1.7 (returned: "Interpreted question") | 1.2 (returned a result before the deadline) | 1.4 / 1.4 | finished first (startup 134.5 ms) |
| domain-asymptotes | graph analysis | 4.2 / 4.2 | 4.3 | 4392 / 0.5 | 3.1 (returned: "Interpreted question") | 3.7 (returned a result before the deadline) | 3 / 3 | finished first (startup 134.9 ms) |
| check-work-mistake-model | uncharged evaluation (mistake models) | 1.1 / 1.1 | 1.3 | 137 / 0.2 | 2 (returned: "Interpreted question") | 0.9 (returned a result before the deadline) | 1.5 / 1.5 | finished first (startup 144.9 ms) |
| linear-system-4 | operation budget | 0.7 / 1.2 | 1.2 | 107 / 0.2 | 0.7 (returned: "Interpreted question") | 0.6 (returned a result before the deadline) | 2.2 / 2.2 | finished first (startup 134.3 ms) |
| physics-collision | physics (Batch 4) | 1.4 / 1.4 | 1.5 | 4 / 0.9 | 0.6 (returned: "Interpreted question") | 0.4 (returned a result before the deadline) | 0.7 / 0.7 | finished first (startup 107.9 ms) |
| quadratic (control) | control | 0.7 / 0.7 | 1.2 | 49 / 0.2 | 0.5 (returned: "Interpreted question") | 0.9 (returned a result before the deadline) | 1.3 / 1.3 | finished first (startup 132.8 ms) |

CPU in the 200 ms after each call settled was recorded in the JSON (`cpuAfter200Ms`); non-zero values beyond timer noise would mean work continued in the background.

# Agent 7 Agent 3 cancellation and hard-budget verification (p73)

Generated 2026-12-15T06:36:25.058Z by `node benchmarks/agent7/a3/cancellation.ts --a3=<checkout> --write --tag=p73` (Node v22.23.5, linux; cloud, not the laptop).

| Case | Class | No abort: ms / CPU ms | Longest event-loop block ms | Signal polls / longest gap ms | `AbortSignal.timeout(100)`: settles after ms (how) | Deadline read at each poll (100 ms): settles after ms (how) | `Promise.race` 100 ms: returns / solve finishes ms | Worker terminate() at 100 ms |
|---|---|---|---:|---|---|---|---|---|
| sqrt-graph-19-terms | graph sampling (exact sqrt) | 2024.4 / 2049.1 | 2024.8 | 21252 / 3.2 | 2014.6 (returned: "Not supported") | 100.5 (TimeoutError) | 2014.4 / 2014.4 | gone in 11.5 ms (startup 151 ms) |
| sqrt-graph-6-terms | graph sampling (exact sqrt) | 805.3 / 796.5 | 805.5 | 10675 / 3.4 | 764.6 (returned: "Interpreted question") | 100.8 (TimeoutError) | 743.4 / 743.4 | gone in 7.8 ms (startup 184.1 ms) |
| graph-high-degree | graph sampling | 0.2 / 0.2 | 1.4 | 9 / 0.1 | 0.4 (returned: "Not supported") | 0.3 (returned a result before the deadline) | 0.6 / 0.6 | finished first (startup 128.7 ms) |
| graph-rational-pole | graph sampling | 3.6 / 3.6 | 3.7 | 2257 / 0.3 | 2.5 (returned: "Interpreted question") | 2.5 (returned a result before the deadline) | 2.6 / 2.6 | finished first (startup 132.9 ms) |
| factor-composite-constant | factorization limits | 292.9 / 335.4 | 293 | 90682 / 257 | 280.5 (returned: "Not supported") | 223.1 (TimeoutError) | 270.1 / 270.1 | gone in 8.1 ms (startup 159 ms) |
| factor-large-coefficients | factorization limits | 1.3 / 1.1 | 1.4 | 26 / 0.2 | 0.7 (returned: "Interpreted question") | 0.4 (returned a result before the deadline) | 0.7 / 0.7 | finished first (startup 190.2 ms) |
| expand-400 | operation budget | 0.2 / 0.2 | 1.4 | 9 / 0.1 | 0.4 (returned: "Not supported") | 0.2 (returned a result before the deadline) | 0.4 / 0.4 | finished first (startup 133.4 ms) |
| power-tower | operation budget | 0.2 / 0.2 | 1.4 | 11 / 0.1 | 0.3 (returned: "Not supported") | 0.1 (returned a result before the deadline) | 0.4 / 0.4 | finished first (startup 163.5 ms) |
| long-sum-3000 | input limit | 0.1 / 0.1 | 1.2 | 4 / 0 | 0.2 (returned: "Not supported") | 0 (returned a result before the deadline) | 0.2 / 0.2 | finished first (startup 170.9 ms) |
| check-work-left-to-right | uncharged evaluation (leftToRightValue) | 3.6 / 7.4 | 3.7 | 304 / 1.5 | 1.8 (returned: "Interpreted question") | 2.9 (returned a result before the deadline) | 3 / 3 | finished first (startup 176 ms) |
| biology-1920-chars | biology lookup scaling | 1.1 / 1.1 | 1.2 | 4 / 0.8 | 0.9 (returned: "Interpreted question") | 0.8 (returned a result before the deadline) | 1.2 / 1.2 | finished first (startup 103.5 ms) |
| rational-roots-d8-composite | rational-root candidates | 272.6 / 287.7 | 272.7 | 70455 / 239.2 | 286.1 (returned: "Not supported") | 277.9 (TimeoutError) | 274.8 / 274.8 | gone in 3.2 ms (startup 138.3 ms) |
| rational-roots-d3 | rational-root candidates | 22.6 / 24.6 | 22.6 | 9017 / 13.2 | 18.5 (returned: "Interpreted question") | 21.7 (returned a result before the deadline) | 13.6 / 13.6 | finished first (startup 146.9 ms) |
| integrate-polynomial | integration | 1.2 / 1.2 | 1.3 | 123 / 0.6 | 0.7 (returned: "Interpreted question") | 1 (returned a result before the deadline) | 1.3 / 1.3 | finished first (startup 158.3 ms) |
| expand-multivariate-8 | symbolic (large expression) | 1.4 / 1.4 | 1.5 | 48 / 0.4 | 1.4 (returned: "Interpreted question") | 1.5 (returned a result before the deadline) | 1.6 / 1.6 | finished first (startup 141.4 ms) |
| domain-asymptotes | graph analysis | 7.7 / 8.1 | 7.9 | 4384 / 0.8 | 6.2 (returned: "Interpreted question") | 5.3 (returned a result before the deadline) | 4.9 / 4.9 | finished first (startup 178.3 ms) |
| check-work-mistake-model | uncharged evaluation (mistake models) | 0.9 / 0.9 | 2.6 | 65 / 0.4 | 1 (returned: "Interpreted question") | 0.8 (returned a result before the deadline) | 1 / 1 | finished first (startup 133 ms) |
| linear-system-4 | operation budget | 1 / 1 | 1.2 | 107 / 0.2 | 1.1 (returned: "Interpreted question") | 0.6 (returned a result before the deadline) | 0.8 / 0.8 | finished first (startup 138.3 ms) |
| physics-collision | physics (Batch 4) | 0.9 / 1 | 1.1 | 4 / 0.4 | 0.5 (returned: "Interpreted question") | 0.6 (returned a result before the deadline) | 0.8 / 0.8 | finished first (startup 146 ms) |
| quadratic (control) | control | 0.6 / 0.7 | 1.9 | 45 / 0.2 | 0.7 (returned: "Interpreted question") | 0.6 (returned a result before the deadline) | 1.1 / 1 | finished first (startup 155.7 ms) |

CPU in the 200 ms after each call settled was recorded in the JSON (`cpuAfter200Ms`); non-zero values beyond timer noise would mean work continued in the background.

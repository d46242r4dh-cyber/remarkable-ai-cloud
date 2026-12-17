# Agent 7 Agent 3 cancellation and hard-budget verification (post-cutoff-1922ffb)

Generated 2026-12-15T07:09:15.939Z by `node benchmarks/agent7/a3/cancellation.ts --a3=<checkout> --write --tag=post-cutoff-1922ffb` (Node v22.23.5, linux; cloud, not the laptop).

| Case | Class | No abort: ms / CPU ms | Longest event-loop block ms | Signal polls / longest gap ms | `AbortSignal.timeout(100)`: settles after ms (how) | Deadline read at each poll (100 ms): settles after ms (how) | `Promise.race` 100 ms: returns / solve finishes ms | Worker terminate() at 100 ms |
|---|---|---|---:|---|---|---|---|---|
| sqrt-graph-19-terms | graph sampling (exact sqrt) | 2023.1 / 2024.4 | 2023.4 | 26372 / 4 | 2006 (returned: "Not supported") | 100.4 (TimeoutError) | 2003.1 / 2003.1 | gone in 9.6 ms (startup 163 ms) |
| sqrt-graph-6-terms | graph sampling (exact sqrt) | 702.9 / 707.6 | 703 | 10675 / 0.9 | 721.3 (returned: "Interpreted question") | 100.6 (TimeoutError) | 736 / 736 | gone in 9.6 ms (startup 154.8 ms) |
| graph-high-degree | graph sampling | 0.3 / 0.3 | 1.5 | 9 / 0.2 | 0.4 (returned: "Not supported") | 0.3 (returned a result before the deadline) | 0.5 / 0.5 | finished first (startup 162.4 ms) |
| graph-rational-pole | graph sampling | 2.4 / 2.4 | 2.5 | 2257 / 0.2 | 2.6 (returned: "Interpreted question") | 6.7 (returned a result before the deadline) | 8.6 / 8.6 | finished first (startup 133.9 ms) |
| factor-composite-constant | factorization limits | 265.3 / 277.7 | 265.4 | 90682 / 241.7 | 240.2 (returned: "Not supported") | 204.3 (TimeoutError) | 281.1 / 281.1 | gone in 7.3 ms (startup 142.6 ms) |
| factor-large-coefficients | factorization limits | 1.3 / 1.3 | 1.4 | 26 / 0.3 | 0.7 (returned: "Interpreted question") | 0.4 (returned a result before the deadline) | 0.6 / 0.6 | finished first (startup 140.2 ms) |
| expand-400 | operation budget | 0.3 / 0.3 | 1.4 | 9 / 0.2 | 0.3 (returned: "Not supported") | 0.1 (returned a result before the deadline) | 0.4 / 0.4 | finished first (startup 145 ms) |
| power-tower | operation budget | 0.3 / 0.3 | 1.3 | 11 / 0.2 | 0.4 (returned: "Not supported") | 0.2 (returned a result before the deadline) | 0.6 / 0.6 | finished first (startup 141.8 ms) |
| long-sum-3000 | input limit | 0 / 0.1 | 1.6 | 4 / 0.1 | 0.1 (returned: "Not supported") | 0 (returned a result before the deadline) | 0.3 / 0.3 | finished first (startup 128.6 ms) |
| check-work-left-to-right | uncharged evaluation (leftToRightValue) | 2.7 / 3.3 | 2.8 | 304 / 1.3 | 1.8 (returned: "Interpreted question") | 2.1 (returned a result before the deadline) | 3 / 3 | finished first (startup 132.3 ms) |
| biology-1920-chars | biology lookup scaling | 0.7 / 0.7 | 1.1 | 4 / 0.5 | 0.7 (returned: "Interpreted question") | 0.7 (returned a result before the deadline) | 0.9 / 0.9 | finished first (startup 83.6 ms) |
| rational-roots-d8-composite | rational-root candidates | 216.4 / 223.1 | 216.5 | 70455 / 192.3 | 241.3 (returned: "Not supported") | 205.3 (TimeoutError) | 245.3 / 245.3 | gone in 4.1 ms (startup 155.9 ms) |
| rational-roots-d3 | rational-root candidates | 18.2 / 20.7 | 18.3 | 9017 / 10.6 | 11.9 (returned: "Interpreted question") | 12.6 (returned a result before the deadline) | 11.8 / 11.8 | finished first (startup 146.9 ms) |
| integrate-polynomial | integration | 1.7 / 1.4 | 1.8 | 123 / 0.7 | 1.2 (returned: "Interpreted question") | 0.7 (returned a result before the deadline) | 1 / 1 | finished first (startup 140.5 ms) |
| expand-multivariate-8 | symbolic (large expression) | 1.5 / 1.5 | 1.6 | 48 / 0.5 | 1.3 (returned: "Interpreted question") | 1.6 (returned a result before the deadline) | 2 / 2 | finished first (startup 190.4 ms) |
| domain-asymptotes | graph analysis | 6.8 / 10.1 | 6.9 | 4384 / 0.7 | 5.6 (returned: "Interpreted question") | 6.1 (returned a result before the deadline) | 5.6 / 5.6 | finished first (startup 149.3 ms) |
| check-work-mistake-model | uncharged evaluation (mistake models) | 1.6 / 1.6 | 1.7 | 137 / 0.3 | 2 (returned: "Interpreted question") | 1.8 (returned a result before the deadline) | 2 / 2 | finished first (startup 130.3 ms) |
| linear-system-4 | operation budget | 0.7 / 0.8 | 1.1 | 107 / 0.1 | 0.7 (returned: "Interpreted question") | 0.9 (returned a result before the deadline) | 1.1 / 1.1 | finished first (startup 147.8 ms) |
| physics-collision | physics (Batch 4) | 1.2 / 1.1 | 1.3 | 4 / 0.6 | 0.4 (returned: "Interpreted question") | 0.3 (returned a result before the deadline) | 0.5 / 0.5 | finished first (startup 99.6 ms) |
| quadratic (control) | control | 0.7 / 0.7 | 1.9 | 45 / 0.2 | 0.6 (returned: "Interpreted question") | 1.2 (returned a result before the deadline) | 1.1 / 1.1 | finished first (startup 137.7 ms) |

CPU in the 200 ms after each call settled was recorded in the JSON (`cpuAfter200Ms`); non-zero values beyond timer noise would mean work continued in the background.

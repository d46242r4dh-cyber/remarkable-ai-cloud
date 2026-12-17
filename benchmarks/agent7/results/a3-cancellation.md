# Agent 7 P7.2 Part F: Agent 3 cancellation and hard-budget verification

Generated 2026-12-15T04:49:09.099Z by `node benchmarks/agent7/a3/cancellation.ts --a3=<checkout> --write` (Node v22.23.5, linux; cloud, not the laptop).

| Case | Class | No abort: ms / CPU ms | Longest event-loop block ms | Signal polls / longest gap ms | `AbortSignal.timeout(100)`: settles after ms (how) | Deadline read at each poll (100 ms): settles after ms (how) | Worker terminate() at 100 ms |
|---|---|---|---:|---|---|---|---|
| sqrt-graph-19-terms | graph sampling (exact sqrt) | 2011.7 / 2012.1 | 2012 | 30211 / 3.4 | 2017.8 (returned: "Not supported") | 100.2 (TimeoutError) | gone in 6.7 ms (startup 128.8 ms) |
| sqrt-graph-6-terms | graph sampling (exact sqrt) | 673.7 / 671.5 | 674 | 10674 / 1.9 | 678.2 (returned: "Interpreted question") | 100.6 (TimeoutError) | gone in 5.8 ms (startup 112.4 ms) |
| graph-high-degree | graph sampling | 0.4 / 0.4 | 1.2 | 8 / 0.3 | 0.4 (returned: "Not supported") | 0.7 (returned a result before the deadline) | finished first (startup 123.7 ms) |
| graph-rational-pole | graph sampling | 2.5 / 2.3 | 2.6 | 2256 / 0.3 | 2.2 (returned: "Interpreted question") | 2.5 (returned a result before the deadline) | finished first (startup 114.9 ms) |
| factor-composite-constant | factorization limits | 203.8 / 235.7 | 204 | 90681 / 181.9 | 184.3 (returned: "Not supported") | 188 (TimeoutError) | gone in 2.6 ms (startup 116.2 ms) |
| factor-large-coefficients | factorization limits | 1.3 / 1.2 | 1.4 | 25 / 0.2 | 0.5 (returned: "Interpreted question") | 0.7 (returned a result before the deadline) | finished first (startup 111.9 ms) |
| expand-400 | operation budget | 0.2 / 0.2 | 1.1 | 8 / 0.1 | 0.3 (returned: "Not supported") | 0.3 (returned a result before the deadline) | finished first (startup 119.7 ms) |
| power-tower | operation budget | 0.2 / 0.3 | 1.5 | 10 / 0.2 | 0.2 (returned: "Not supported") | 0.3 (returned a result before the deadline) | finished first (startup 113.1 ms) |
| long-sum-3000 | input limit | 0 / 0 | 1.2 | 3 / 0 | 0.1 (returned: "Not supported") | 0.1 (returned a result before the deadline) | finished first (startup 113 ms) |
| check-work-left-to-right | uncharged evaluation (leftToRightValue) | 3.4 / 3.4 | 3.6 | 303 / 1.4 | 1.7 (returned: "Interpreted question") | 2.4 (returned a result before the deadline) | finished first (startup 113.2 ms) |
| biology-1920-chars | biology lookup scaling | 0.6 / 0.6 | 1.1 | 3 / 0.4 | 0.6 (returned: "Interpreted question") | 0.8 (returned a result before the deadline) | finished first (startup 68.5 ms) |
| quadratic (control) | control | 0.6 / 0.6 | 1.1 | 44 / 0.1 | 0.7 (returned: "Interpreted question") | 0.8 (returned a result before the deadline) | finished first (startup 122.5 ms) |

CPU in the 200 ms after each call settled was recorded in the JSON (`cpuAfter200Ms`); non-zero values beyond timer noise would mean work continued in the background.

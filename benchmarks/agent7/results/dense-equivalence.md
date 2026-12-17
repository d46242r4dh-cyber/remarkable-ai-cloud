# Agent 7 P7.2 Part D: change-detection alternatives vs Agent 1 diffPages

Generated 2026-12-15T04:26:40.412Z by `node benchmarks/agent7/dense/equivalence.ts --a1=<checkout> --write`. Oracle: **Agent 1 diffPages (read-only checkout)**.

| Case | Oracle (changed pages) | C hash | D packed | E stream | F metadata, markers missing | Note |
|---|---|---|---|---|---|---|
| identical export | [] | same | same | same | same |  |
| no previous export (first poll) | [0,1,2,3,4,5] | same | same | same | same |  |
| one point moved by 1e-9 on page 3 | [3] | same | same | same | same |  |
| one point moved by one float64 ulp on page 2 | [2] | same | same | same | same |  |
| pressure removed (absent ≠ 0) on page 1 | [1] | same | same | same | same |  |
| pressure 0 vs absent on page 4 | [4] | same | same | same | same |  |
| +0 vs −0 coordinate (equal in the string form) | [] | same | same | same | same |  |
| stroke split differently (same points) | [5] | same | same | same | same |  |
| pages 1 and 4 swapped (reordering) | [1,4] | same | same | same | same |  |
| page 2 copied to a new page 6 | [6] | same | same | same | same |  |
| page 2 deleted (later pages shift) | [2,3,4] | same | same | same | same |  |
| last page deleted | [] | same | same | same | same |  |
| page 3 image-only (no strokes) on both sides, same bytes | [] | same | same | same | same |  |
| page 3 image bytes changed | [3] | same | same | same | same |  |
| page 3 carries nothing comparable | [3] | same | same | same | same |  |
| page with no strokes vs one empty stroke (documented difference D1) | [] | **[2]** | **[2]** | **[2]** | **[2]** | D1: alternatives report a change; the string form does not |

**Hash quality (near-duplicate inputs: 200000 pages differing in one coordinate):** collisions per 32-bit lane observed [9,4,3,5], birthday expectation ≈ 4.7; full 128-bit collisions: 0.

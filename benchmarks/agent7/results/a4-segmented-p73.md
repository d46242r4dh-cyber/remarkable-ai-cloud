# Agent 7 P7.2 Part G: segmented learning-memory MODEL vs Agent 4 whole-scope record

Generated 2026-12-15T06:37:21.631Z by `node benchmarks/agent7/learning/segmented.ts --a4=<checkout> --write` (cloud, synthetic events). Model only: not a proposal to change Agent 4's code without Agents 1, 4, 5, 6.

## Equivalence with Agent 4 (seeded fuzz, segment cap 8)

1500 steps ({"advance":113,"record":1195,"deleteTopic":80,"deleteScope":32,"setRetention":80}); event lists compared after every step: **0 mismatches**.

## Write cost per record (50 records measured after N existing events)

| Existing events | A4 bytes/record | Model bytes/record | A4 ms/record | Model ms/record | A4 puts | Model puts | A4 gets | Model gets | Read all: A4 ms / model ms | Model keys |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|
| 100 | 18945 | 5430 | 0.64 | 0.21 | 1 | 2 | 2.02 | 5.06 | 0.4 / 0.33 | 5 |
| 500 | 78811 | 5525 | 2.43 | 0.23 | 1 | 2 | 2.02 | 5.18 | 1.32 / 1.05 | 11 |
| 2000 | 299495 | 15730 | 10.38 | 0.69 | 1 | 3 | 2.02 | 6.66 | 5.38 / 4.22 | 35 |

## Faults and races

| Scenario | Result | Pass |
|---|---|---|
| Stale writer (other process) commits after deleteScope | writer CONFLICT; events after 0; segment keys left 0 | true |
| ABA: cleanup deleted rev r+1, stale writer re-creates it | writer CONFLICT; stale event visible false | true |
| Stale writer after deleteAll | writer CONFLICT; events 0; keys left 1 | true |
| Refused write at each put position | #0: STORAGE_REJECTED, unchanged true, retry ok, manifests 1, segments 3; #1: STORAGE_REJECTED, unchanged true, retry ok, manifests 1, segments 3; #2: ok, manifests 1, segments 3; #3: ok, manifests 1, segments 3 | true |
| Memory off | disabled; store writes 0 | true |
| Single-bit flips, segment | 0/2920 silently accepted | true |
| Single-bit flips, manifest | 0/3440 silently accepted | true |
| **Agent 4 today**: stale writer after deleteScope (two processes) | writer committed; events after delete 0, after stale write 11 | restored: true |

# Coverage metadata proposal (Agent 8 → Agent 5, with Agents 2 and 6; R8.2 Part K)

**Status:** proposal plus a tested invariant checker (`benchmarks/agent8/lib/coverage.ts`, `benchmarks/agent8/test/coverage.test.ts`). **No shared contract is modified.** Agent 5 decides whether and how any field enters `src/contracts/recognition.ts`.

## 1. Starting point

Agent 5's I4 contract (P4/D4) proposes `BatchCompleteness { expectedPages, pageIndexes, recognized }`. A batch is complete when the page indexes are unique, equal `0..expectedPages−1`, and every page is recognized. This closes S6-D01 at **page** level.

Recognition can also fail **inside** a page: a region not detected, a region whose reader failed, or a layout step that did not finish. A page that is "recognized" but missing its command line is incomplete for activation purposes.

## 2. Proposed fields

| Level | Field | Meaning |
|---|---|---|
| Batch | `expectedPages` | From the export (Agent 1), not from recognition |
| | observed pages | Page indexes actually present (unique) |
| | `claimedComplete` | The producer's claim. **The consumer re-derives it** and treats a mismatch as a safety-critical defect (`falseCompleteClaim`) |
| Page | `status` | `processed` / `failed` / `missing` |
| | `expectedRegions` | The layout step's own count; `null` if the layout step failed |
| Region | `status` | `processed` / `missing` / `failed` / `unsupported` |
| | `confidence` | Required (0–1) when processed; null otherwise. Missing or NaN makes the batch incomplete |
| | `alternatives` | Count of kept alternative readings (MATHS-AMBIGUITY-CATALOGUE.md) |
| | provenance | Source (`strokes` / `raster` / `pdf-text`), fingerprint of the original, number of preprocessing steps (PREPROCESSING-SAFETY.md) |

Content stays out. A coverage record contains no transcript, only identifiers, counts, statuses and fingerprints, in line with Agent 5's identifier rules (opaque ids, never notebook names or recognized text).

## 3. Invariants (tested)

1. **Complete** only when every page is present exactly once and processed, every page's region count matches its own expected count, no region is missing or failed, the layout step succeeded everywhere, and every processed region has a valid confidence.
2. **Unsupported regions do not make coverage incomplete.** They are counted and reported, and handled as `mark-incomplete` for content (SCIENTIFIC-RECOGNITION.md).
3. **Incomplete coverage never authorizes ANSWER or UNLOCK AI.** LOCK AI is **never** blocked by coverage (LOCK-UNRESOLVED-PROPOSAL.md).
4. A producer's "complete" claim is checked, never trusted. A false claim blocks execution exactly like incompleteness does.
5. Bounds: at most 2,000 pages and 2,000 regions per page; anything else is incomplete.

## 4. Page-at-a-time processing

Agent 7 measured an out-of-memory failure at 60 dense pages when all pages are held as objects (F1, `P72-BENCHMARK-VERIFICATION.md`). Recognizing **one page at a time** bounds memory and lets cancellation take effect between pages. The proposal makes that safe:

- `mergePages` accepts per-page results **in any order**.
- The result is complete only when every expected page is present.
- An identical re-delivery of a page is harmless. A **conflicting** re-delivery marks the page failed; "latest wins" is never used.
- Cached results for unchanged pages, validated by page digest (Agent 7's staged recognition S3), count as present. A digest mismatch counts as missing.
- Cancellation mid-notebook leaves the batch incomplete. Nothing executes, and a plausible LOCK AI seen before the cancellation still applies.

## 5. Questions for Agent 5 (and Agents 2 and 6)

1. Should region-level coverage live in `BatchCompleteness` (one structure) or in a separate per-page record?
2. Who produces `expectedRegions`: the layout step in Agent 2's recognition helper, or a separate detector? It must be the producer of the regions, so that a missing region is visible.
3. Should `falseCompleteClaim` be logged as a security event (Agent 6)?

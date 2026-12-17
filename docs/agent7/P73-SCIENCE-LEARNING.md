# P7.3 Parts E and F: Agent 3 deadlines and Agent 4 learning re-verification

Agent 7, P7.3 checkpoint 4.

| | |
|---|---|
| Heads | Agent 3 `db1d9ab5114de78d51b9ea9154ea7ad11604a079`; Agent 4 `47ec426ff5a9db5e51b344bf3df88b5435c3ab68` (review cutoff, `P73-REFRESH-AND-POLICY.md`) |
| Evidence | Cloud container [M], synthetic inputs. Not laptop evidence |
| Method | Owner code imported read-only from checkouts. No owner file modified |
| Agent 3 results | `results/a3-cancellation-p73.{json,md}` (P7.2's `a3-cancellation*` files are kept) |
| Agent 4 results | `results/a4-{fingerprint,dedupe,segmented}-p73.{json,md}` |

**Commands** (from the repository root):

```
node --max-old-space-size=512 benchmarks/agent7/a3/cancellation.ts --a3=<A3 checkout> --write --tag=p73
node benchmarks/agent7/learning/fingerprint.ts --a4=<A4 checkout> --write --tag=p73
node benchmarks/agent7/learning/dedupe.ts --a4=<A4 checkout> --write --tag=p73
node benchmarks/agent7/learning/segmented.ts --a4=<A4 checkout> --write --tag=p73
```

## Part E: Agent 3 (F-1, F-2, F-3)

### E.1 Status

| Item | P7.2 | P7.3 at `db1d9ab` | Status |
|---|---|---|---|
| **F-1** caller deadline in `Budget` | not honoured; `AbortSignal.timeout(100)` settles after 2,003 ms | `Budget` unchanged (`limits.ts`, last change `dfdd3f8`). `AbortSignal.timeout(100)` settles after **2,015 ms** (sqrt-19), **765 ms** (sqrt-6), **286 ms** (rational roots) | **Open** |
| **F-2** uncharged factor and rational-root candidate gap | 182–190 ms between polls | **257 ms** (factor composite), **239 ms** (new: degree-8 rational roots, composite constant 735134400) | **Open** |
| **F-3** worker safety net | `terminate()` 2.6–6.5 ms | **3.2–11.5 ms** for every case still running at 100 ms; worker start 100–115 ms | Reference only (not adopted) |
| Cooperative poll with a computed deadline | stops at 100.2 ms | **100.5–100.8 ms** on sqrt graphs; **223 / 278 ms** where the F-2 gap dominates | Shows F-1 is feasible with the existing poll points, except in the F-2 gaps |

### E.2 Expanded cases (20 cases, 9 classes)

Added in P7.3:
- rational-root candidates (degree 3 and degree 8);
- polynomial integration;
- a multivariate expansion to the 8th power;
- domain and asymptotes;
- check-work with mistake models (Batch 4 D);
- a 4-variable linear system;
- a Batch 4 physics collision.

Cases that **completed within 25 ms**: every new case except the degree-8 rational-root case, and every P7.2 control.

The degree-8 rational-root case:
- takes 273 ms and ends "Not supported" (an honest refusal, not a wrong answer);
- blocks the event loop for 273 ms;
- has a longest poll gap of 239 ms.

Its candidate enumeration over the divisors of 735134400 (1,344 divisors) is not charged to the budget. **It is the same defect class as F-2.**

An ad-hoc pre-run probe of 21 further inputs was used only to choose these cases. It is **not** in the results file. In it:
- 963761198400 as the leading and constant coefficient at degree 8, 5 or 3, and a degree-8 equation with prime coefficients, were all answered ("Interpreted question") in 1–4 ms. So the slow path depends on the constant's divisor count (735134400 has 1,344 divisors), not on its size.
- A definite integral, a 40-term simplify, absolute-value inequalities and optimization returned "Not supported" in ≤ 1.1 ms. Whether they should be supported is Agent 3's coverage question, not a performance one.

### E.3 What does and does not count as termination

**`Promise.race` with a 100 ms timer.** It returned at **2,014 ms** for sqrt-19, exactly when the solve finished. The engine is synchronous, so the timer cannot fire until the engine yields.

`Promise.race` therefore provides **neither a deadline nor termination** in-process. There is never a "late result" after the race returns, because the race cannot return early.

**CPU after settle.** CPU in the 200 ms after every settle stays at noise level (≤ 3.1 ms; integration 3.1 ms, factor composite 2.7 ms). Nothing keeps running in the background once a solve returns.

**Real stopping mechanisms:**
- the cooperative computed deadline (F-1, needs Agent 3 code);
- worker `terminate()` (F-3), which frees the worker within 12 ms.

**Event-loop blocking** equals the solve time for every case: the longest block is 2,025 ms. Until F-1 lands, Agent 2's or Agent 5's caller must:
- treat the engine as blocking;
- not rely on timers inside the same thread.

### E.4 Handoff to Agent 3

1. **F-1 (Urgent).** `Budget` accepts a caller deadline (absolute ms), and `spend` checks `min(start + maxMillis, deadline)`. Notes:
   - The existing 256-call stride stops within 1 ms of the deadline on graph sampling.
   - Map the timeout to the existing typed `LimitError` / "Not supported" path, so a deadline never produces a partial or guessed answer. This keeps academic correctness and evidence labels.
2. **F-2 (High).** Charge `budget.spend()` inside the divisor and rational-candidate loops used by factoring **and** by equation solving (degree-8 case). Target gap: ≤ 20 ms.
3. **F-3 (Optional, owner decision on memory).** A persistent solver worker costs 100–115 ms startup and a separate heap (≤ 256 MB cap here). Under the 300 MB laptop floor, it should be considered only after L5 measurements.

**Regression tests for Agent 3** (synthetic; listed in `results/a3-cancellation-p73.json`):
- every case's first heading must be unchanged;
- a 100 ms deadline must settle ≤ 150 ms;
- the longest poll gap must be ≤ 20 ms.

## Part F: Agent 4 learning

### F.1 Status

| Item | P7.2 | P7.3 at `47ec426` | Status |
|---|---|---|---|
| **G-2** record checksum (`fingerprint`, two FNV passes over a copy) | 12.1 ms per 300 KB record | **11.1 ms** at 300 KB; 22.5 ms at 720 KB. Fused exact loop 0.9 / 2.1 ms; **2,005/2,005 identical** | **Open** |
| **G-1** `consolidateDuplicates` O(n²) with re-tokenizing | 7,345 ms at 2,000 cards | **8,958 ms** at 2,000. Cached tokens 909 ms; exact prefix filter 496 ms; **identical merges** at 100, 500 and 2,000 cards | **Open** |
| C-8 deck build / review-due | 460 / 451 ms | 432 / 453 ms (checkpoint 1 probe) | Open |
| C-9 memory `record` cost | about 12 ms per record at 2,000 events | **10.4 ms** per record (whole-scope rewrite, 299 KB written per record); segmented model 0.69 ms, 15.7 KB | **Open** (model only) |
| C-10 memory off | 0 writes | **0 writes, 0 keys** | Holds |
| Deletion: stale writer after `deleteScope` across processes | deleted events restored | **Still restored (11 events after a stale write; 0 after delete)** | **Open.** Agent 4 documents single-process use (`storage.ts`). It becomes a defect when a second writer exists |
| S-2, S-3 (A4) | closed in P7.2 | stay closed (checkpoint 1) | Closed (production) |

**Agent 4 storage changes since P7.2 (`4e74927..47ec426`):** a single line in `memory.ts`, where retention validation now uses `Object.hasOwn`. That is a security hardening with no performance effect. Batch 4 added study intelligence, planner, exams and flashcard modules. These are not storage paths; their cost is covered by the probe suite at checkpoint 1.

### F.2 Segmented model (reference only; Part G uses it)

The equivalence fuzz runs 1,500 random operations against Agent 4's semantics:
- record, advance, `deleteTopic`, `deleteScope`, `setRetention`;
- **0 mismatches.**

Scenarios:

| Scenario | Result |
|---|---|
| Stale writer after `deleteScope` | refused (CONFLICT) |
| ABA after cleanup | refused |
| Stale writer after `deleteAll` | refused |
| Failed write at every position | state unchanged; retry succeeds |
| Bit flips (6,360) | 0 accepted silently |
| Memory off | 0 writes |

**This is a model, not a production improvement.** It does not close C-9 or the deletion finding.

### F.3 Handoff to Agent 4 (Agent 4 decides)

1. **G-2 (Medium).** Fused single-loop checksum. Exact; 12× faster.
2. **G-1 (Medium).** Cache token sets per card plus the exact prefix filter. Identical merges; 18× faster at 2,000 cards.
3. **C-9 and deletion (Medium, with Part G).** Segmented storage with a manifest compare-and-swap and deletion epochs. **This needs the storage decision in Part G before any implementation.**

**Semantics that must not change:**
- memory-off;
- deletion;
- retention;
- revision checks.

Each item above preserves them by construction and by the equivalence runs.

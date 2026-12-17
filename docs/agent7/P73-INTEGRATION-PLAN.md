# P7.3 Part M: integrated pipeline measurement plan

Agent 7, P7.3 checkpoint 7. **Planning only.**
- No integration branch is created and nothing is merged.
- Nothing here is executed on the owner's laptop or the tablet.
- Labels: see [README.md](README.md). Stage numbers in brackets refer to [LATENCY-BUDGET.md](LATENCY-BUDGET.md).

## 0. Why a plan and not a measurement

Every stage below has been measured **in isolation** against its owner's branch (cloud, synthetic).
- No branch contains the whole pipeline, and building one requires an integration branch, which is not authorized.
- The only end-to-end number is the CPU-path model `m13` (27 ms for 40 pages, [M-model], C-12). It is not agent code.

So this document fixes **what** will be measured once the owners integrate, **how**, and **which gates** must hold. The measurement can then run without design work.

## 1. Stages, owners and what is already known

| # | Stage | Owner(s) | Isolated result so far (cloud unless noted) | Peak memory known? | Main open item |
|---|---|---|---|---|---|
| 1 | USB discovery, listing, metadata diff | A1 | listing diff ≤ 3.4 ms at 10k [M]; USB route [R] | small [R] | laptop timing [U] |
| 2 | PDF export on the tablet, streamed download | A1 (B2, gated) | limits: first byte 30 s, idle 15 s, total 120 s [R] | streamed [R] | tablet render time [U] |
| 3 | Snapshot (sha256 dedupe, ≤ 20 per document, fsync + rename) | A1 | [R] | small | per-put cost on NTFS (L1-S) |
| 4 | Vector extraction (E3a) | A1 | extract ≤ 71 ms per dense page; 60 pages 5.65 s end to end [M] | +70 MB for 20 pages sequential [M] | 200 pages refused by `maxFileBytes` |
| 5 | Ink analysis / reconstruction (E3a) | A1 | **3,045 ms** per dense text page; diagram, mixed, extra-dense refused (`ink-pair-checks`) [M] | 14.5 MB heap per dense page | E-1/E-2, exact variant P-1…P-3 |
| 6 | Rasterization | A1 (E3a renderer) | 26–145 ms per page at 200 dpi [M] | ≈ 17.5 MiB per page in flight [E from M] | 300/400 dpi exceed helper limits (R-1) |
| 7 | Recognition | A8, A2 (helper protocol) | no recognizer chosen; helper bitmap 2048² 48 ms after H-1 fix (post-cutoff) [M] | model [U] dominates | Part I protocol, owner choice |
| 8 | Interpretation (context, activation, ledger) | A2 | activation batch 103 ms / 20 pages post-cutoff (157 at cutoff) [M] | small | C-3 (≤ 10 ms) still fails; U-1 |
| 9 | Science (engines under a deadline) | A3 | normal median ≤ 1 ms; hostile up to 2,0xx ms; abort not honoured (F-1) [M] | small | F-1, F-2 |
| 10 | Tutoring (hint ladder, explanation assembly) | A3, A10 (presentation) | covered inside A3 probes; no separate probe | small | add a probe once the ladder API is stable |
| 11 | Local AI (one model, admitted) | A1 runtime, A5 contract | no model run; L4 plan [E] | host ≈ 900 MB [E] + VRAM | owner: L4 cannot start at typical availability |
| 12 | PDF composition | A2 | 52 ms at the 400-item maximum [M] | 141 MB RSS in the probe child [M] | watch: +10–25 % post-cutoff, within noise (§post-cutoff doc) |
| 13 | Delivery (upload, reconciliation, ledger completion) | A1 (B3, gated), A2 | ledger race, fuzz and crash points pass [M] | small | S-5 (key growth) |
| 14 | Learning (memory record, flashcards) | A4 | record 0.89 ms checksum post-cutoff; consolidate 976 ms at 2,000 [M] | small | C-9 O(1) in history still needs segmentation |
| 15 | Search indexing (opt-in) | A11 (prototype) | 412 dense pages fit 50 MiB; journal not byte-bounded (A11-2) [M] | index 56 MB at 412 pages [M] | prototype only; G-D4 |

The list has 15 rows because "interpretation" and "delivery" both touch Agent 2's ledger; the assignment's 14 stages are all present.

## 2. Measurement design (for the owners' integrated tree)

**2.1 Driver.** One synthetic request per run:
- a synthetic notebook (Agent 1's fixture builder) with N question pages and one `ANSWER` page;
- N ∈ {1, 5, 20, 40}; content in {light text, dense text, maths, small diagram};
- the tablet and USB are replaced by Agent 1's recorded fakes in the cloud phase. Real devices only in the laptop phase (§4), only with owner authorization.

**2.2 What is recorded per stage** (one row per stage per run):

| Field | How |
|---|---|
| `start`, `end` (monotonic) | `performance.now()` around the stage call |
| CPU user + system | `process.cpuUsage()` delta |
| Heap used before, peak, after (settled) | `process.memoryUsage()`; peak by sampling every 10 ms in the parent |
| RSS of the bridge and of every child (helper, model runner) | cloud: `/proc`; laptop: Windows counters through the L0 harness (A1) |
| Bytes in, bytes out, output digest | sha256 of the stage output, so runs can be compared for equality |
| Store operations and bytes written | counting wrapper around `PrivateStore` |
| Outcome | `ok`, `refused:<reason>`, `cancelled`, `timeout`, `error:<code>` |

**2.3 Runs.**
1. **Sequential baseline**: each N and content type, 5 repetitions, 30 s settle between runs (owner policy).
2. **Cancellation**: an abort at 10 %, 50 % and 90 % of the baseline wall time. Pass: exit ≤ 2 s (W-15 target), no child process left, no partial upload, ledger consistent.
3. **Fault injection** per stage: storage corruption, helper crash, model unavailable, USB drop. Pass: the C-14 conditions (heap ± 5 MB, 0 handles, next request works) **and** no corruption or correctness defect. Memory recovery alone is not "recovery".
4. **Repetition**: 30 consecutive `ANSWER`s (W-16) and, once `watch` exists, 4 h idle (W-17).
5. **Low memory**: the Level 1–3 ladder ([P72-RUNTIME-ARCHITECTURE.md](P72-RUNTIME-ARCHITECTURE.md) §6; Level 3 per [P73-LEVEL3-FALLBACK.md](P73-LEVEL3-FALLBACK.md), pending owner approval).

**2.4 Gates during every run** (owner policy, Part B):
- ≥ 300 MB available before the run **and** at least 300 MB plus the declared peak of the heaviest stage in the run;
- 30 s stability observation before intensive stages (5, 7, 11);
- stop below 300 MB or on instability; no automatic retry; one model loaded at a time; no parallel heavy stage.

## 3. Pass criteria for the integrated run

| Criterion | Source | Cloud proxy may decide? |
|---|---|---|
| End to end best 15 s, typical 30 s, difficult 90 s, abandon 180 s | W-13 | **No**, laptop only |
| Sum of CPU stages (4–6, 8–10, 12–15), 40 pages, excluding inference and recognition | C-12 | Yes (cloud) |
| Every stage output digest identical to its isolated run | new (integration correctness) | Yes |
| No stage holds more than one page raster | Part I rule 1 | Yes |
| Peak memory per stage ≤ its declared peak | Part B | cloud for the shape, laptop for the number |

## 4. Laptop phase (later; not authorized now)

Runs as **L7** after L0, L1, L4 and L5 ([P73-LAPTOP-PROCEDURES.md](P73-LAPTOP-PROCEDURES.md)).
- Requires: owner authorization; the integrated tree from the owners; an available-memory reading of at least 300 MB plus the declared L7 peak (≈ 1,542 MB, the L5 figure, plus the bridge pages ≈ 20 MiB per page in flight).
- At typical availability (0.6–0.9 GB) L7 **cannot start** with the model resident. Without the model it can (Level 3 path only).
- Real content and the tablet are **excluded** unless the owner authorizes them separately.

## 5. Blocking items before the integrated measurement is meaningful

1. C-1/C-2 (device-export path) or a decision to use only the PDF path (A1).
2. E-2: dense diagram and mixed pages refused (A1).
3. F-1: engines must honour the deadline (A3), otherwise stage 9 dominates cancellation.
4. A recognizer choice (A8, owner).
5. An integration branch, owned and created by the owners when they decide. **Agent 7 does not create one.**
6. **PIR-1: Windows paging measurement** in the production admission gate. Unmeasured paging is never "settled" ([P73-FINAL-REPORT.md](P73-FINAL-REPORT.md), last section).
7. **PIR-2: continuous memory monitoring during a step**, stopping immediately below 300 MB or on instability. Today memory is checked only between steps.

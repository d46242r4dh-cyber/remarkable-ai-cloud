# P7.2 Parts B and C: repeated-workload stability (C-13) and resource recovery after errors (C-14)

**Labels:** see [README.md](README.md).

- Every number below is **[M] cloud**: Linux 6.18 container, Node v22.23.5, 4 vCPU, synthetic in-memory store.
- **None of these numbers is laptop evidence.** Windows file I/O, Defender scanning and paging are not represented.
- Thresholds are the ones fixed in P7.1, unchanged:
  - **C-13:** ≤ 10 MB retained growth per 1,000 events, with no unbounded structure;
  - **C-14:** retained memory within ±5 MB and 0 additional handles after injected failures.

**Code reviewed:**

| Agent | Commit |
|---|---|
| A1 | `eb15e33` |
| A2 | `6f586fc` |
| A3 | `b8cbdf6` |
| A4 | `06c240d` |

All code was imported read-only from detached checkouts.

**Results:**
- `benchmarks/agent7/results/resilience-stability-p72.*`
- `resilience-stability-p72-ledger5000.*`
- `resilience-recovery-p72.*`
- `resilience-integrity.*`

**Commands:** see [`benchmarks/agent7/README.md`](../../benchmarks/agent7/README.md).

## 1. Division of work with Agent 9

Agent 9's R9.1 (`claude/eager-meitner-t259yf` @ `543855b`) already covers **functional** recovery. Its files `tests/reliability/agent9/faultInjection.test.ts` and `recovery.test.ts` check:
- outcomes, ledger states and no duplicate answers;
- no blind re-upload;
- failing closed;
- deletion surviving a restart.

**Agent 7 does not repeat those assertions.** The Agent 7 suites check only resources and stability:
- retained memory, distinguished from ordinary GC behaviour;
- active handles and timers;
- growth in application state: store keys, sessions, caches;
- latency drift;
- whether abandoned work becomes collectable;
- whether **later valid workloads** produce the same output as before the failure.

The Agent 2 wiring (`resilience/a2pipe.ts`) is Agent 7's own. It is resource-hygienic: no call logs, no retained uploads. This stops the harness from producing the growth it measures.

## 2. Method: distinguishing retained memory from ordinary GC behaviour

| Quantity | Definition | What it shows |
|---|---|---|
| settled | heapUsed + external after forced major GCs, repeated until two readings agree within 64 KB | live memory: no collectable garbage remains in it |
| initial | settled after warm-up (≤ 50 events; JIT and lazy tables) | the baseline |
| peak (unsettled) | highest heapUsed + external sampled after **every** event, without forcing GC | includes garbage; **peak − final = GC headroom**, not retention |
| final | settled after the last event | |
| retained | final − initial | a leak shows as retained > 0 **and** a positive settled slope across 10 checkpoints |
| store Δ | bytes held by the synthetic PrivateStore | in production this lives on disk. Reported separately; C-13 applies to `retained − store Δ` |

**Validation controls:**

| Control | Expected verdict | Measured |
|---|---|---|
| Garbage-only workload | pass | **pass**: retained 0.21 MB per 1,000 events |
| Deliberate 16 KB/event retention | fail | **fail**: retained 16.02 MB; slope 15.9 MB per 1,000 events; expected 15.6 MB |

The noise floor is ≈ 0.2 MB per 1,000 events, so the method detects retention down to roughly 0.5 KB per event, with clear separation from noise. Both controls run in the framework tests.

**Bounds:**
- 1,000 events per workload (5,000 for one extended run);
- 90 s event budget;
- 512 MB child heap and a 180 s timeout per child;
- sequential execution;
- Agent 1's free-memory preflight (≥ 1000 MB to start, stop below 500 MB).

## 3. C-13 stability results (1,000 events each)

| Workload (covers) | Initial MB | Peak unsettled MB | Final MB | GC headroom MB | Retained excl. store MB | Slope MB/1000 | Store B/event | Latency first → last decile | C-13 |
|---|---:|---:|---:|---:|---:|---:|---:|---|---|
| A1 diffPages, 2 typical pages (document processing) | 29.42 | 89.63 | 29.59 | 60.0 | 0.17 | 0.09 | 0 | 29.0 → 28.2 ms | **pass** |
| A2 segmentLines + rasterize (recognition fixtures) | 30.14 | 68.90 | 30.37 | 38.5 | 0.23 | 0.12 | 0 | 3.5 → 3.8 ms | **pass** |
| A2 activation → recognition → answer → PDF → delivery | 18.38 | 36.09 | 19.54 | 16.5 | 1.01 | 0.91 | **159** | **1.1 → 3.9 ms** | **pass** (see S-1) |
| A2 renderResponsePdf, 50 paragraphs (PDF generation) | 16.94 | 38.89 | 17.22 | 21.7 | 0.28 | 0.18 | 0 | 2.1 → 1.9 ms | **pass** |
| A3 solvers in rotation (scientific calculations) | 20.95 | 25.73 | 21.50 | 4.2 | 0.55 | 0.39 | 0 | 0.31 → 0.25 ms | **pass** |
| A4 learning memory across the 2,000-event cap | 17.49 | 51.02 | 17.76 | 33.3 | 0.26 | 0.16 | 7.9 | 3.6 → 3.9 ms | **pass** (cap holds: 1,950 → 2,000) |
| A4 flashcards, deck of 300 with add/review/remove/persist | 17.68 | 34.36 | 18.00 | 16.4 | 0.31 | 0.21 | 9 | 0.19 → 0.15 ms | **pass** (token cache bounded) |
| A4 tutoring sessions, memory on, every 5th left open | 17.23 | 19.48 | 17.49 | 2.0 | 0.25 | 0.14 | 7.1 | 0.06 → 0.03 ms | **pass** for memory; **functional finding S-2** |

**Reading the table:**
- No workload retains more than 1.01 MB per 1,000 events.
- GC headroom (garbage awaiting collection) reaches 60 MB for change detection, but it is reclaimed completely. It matters for **peak** RAM, already covered by C-1/C-2, not for retention.
- Handles did not change in any workload.
- C-13 **passes in the cloud** for all eight real workloads. That is not a laptop result.

## 4. C-14 recovery results (50 failure + valid cycles each, after warm-up of both paths)

| # | Failure (P7.2 list) | Injected how | Fault outcome | Fault ms median / max | Later valid output identical | Retained excl. store MB | Handles Δ | C-14 |
|---|---|---|---|---|---|---:|---:|---|
| r01 | invalid input | A3: four malformed expressions | "Not supported" ×50 | 0.12 / 0.72 | 50/50 | 0.14 | 0 | **pass** |
| r02 | oversized input | A3: 3,000-term sum; 20,000-character line | "Not supported" ×50 | 0.03 / 0.11 | 50/50 | 0.11 | 0 | **pass** |
| r03 | recognition failure | A2 recognizer throws | failure reported ×50 | 0.15 / 1.18 | 50/50 | 0.15 | 0 | **pass** |
| r04 | scientific calculation failure | A3: 9^9^9^9, 100000! | "Not supported" ×50 | 0.17 / 0.59 | 50/50 | 0.07 | 0 | **pass** |
| r05 | cancellation | A2: abort while the model generates | abandoned:cancelled ×50 | 0.48 / 1.19 | 50/50 | 0.27 | 0 | **pass** |
| r06 | PDF generation failure | A2: renderer throws in delivery | delivery failed ×50 | 0.77 / 1.55 | 50/50 | 0.19 | 0 | **pass** |
| r07 | storage refusal | every write refused for one event | STORAGE_REJECTED ×50 | 0.27 / 0.83 | 50/50 | 0.15 | 0 | **pass** |
| r08 | revision conflict | A4 `writeRecord` with a stale revision | CONFLICT ×50 | 0.01 / 0.08 | 50/50 | 0.03 | 0 | **pass** |
| r09 | interrupted processing | generation abandoned **without** cancellation; instances dropped; restart over the same store | 110/110 dropped engine and flow objects collected | 0.37 / 2.62 | 50/50 | 0.28 | 0 after quiesce (see S-4) | **pass** |
| r10 | corrupted records | one bit flipped per cycle in an A4 deck record and an A2 response record | **altered response record accepted in 23 of 50 cycles; deck loaded despite the flip in 16 of 50** (identical or altered; see S-3) | 0.27 / 1.80 | 50/50 | 0.06 | 0 | **resources pass; integrity finding S-3** |
| r11 | resource-budget exhaustion | the model never answers; chatbot budget 50 ms | failed:timeout ×50 | 51.0 / 52.8 | 50/50 | 0.22 | 0 | **pass** |

**Summary:**
- Every failure class returns to baseline: 0 additional handles and ≤ 0.3 MB retained.
- Later valid work is byte-identical in normalized form.
- Valid-path latency after the failures is no worse than before; the lower "after" medians are JIT warm-up.
- Failures are fast: medians ≤ 0.8 ms, except r11, where the 50 ms budget is the designed wait.
- C-14 resource recovery **passes in the cloud** for all 11 classes.
- **A3 scope note:** r04 shows that budget refusals are fast. It says nothing about ineffective A3 *cancellation*, which is P7.1 F3 and still open (Part F, checkpoint 4).

## 5. Findings (new in P7.2)

### S-1 (Agent 2; with Agent 5 and Agent 1): the activation ledger grows without bound, and every delivery pass reads all of it

**Evidence:**
- [R] `src/activation/ledger.ts:81-89`: `list()` calls `store.keys('ledger')`, then `get()` and decodes **every** entry, then filters by state.
- [R] It is called on every `deliverPending` (`delivery.ts:191`) and in the engine's stale sweep (`engine.ts:418`).
- Each answered command adds 2 ledger keys and none is ever removed.
- [M] Measured cost, in memory:

  | Answers | Ledger keys | Median latency per answered event |
  |---:|---:|---:|
  | first 500 | | 1.9 ms |
  | last 500 of 5,000 | 10,100 | **21.8 ms** |

  At 5,000 answers, the per-event cost rises roughly linearly with ledger size, and the store grows ≈ 159 B per answer.
- [E] On a disk-backed PrivateStore, each `get` is a file read (Windows and Defender). Assuming 0.1–1 ms per read, 10,000 entries would cost **≈ 1–10 s per delivery pass**.
- [E] Roughly 20 answers a day reaches 5,000 answers in about 8 months.
- C-13 still passes, because memory stays bounded. The problem is **latency and I/O scaling**, so it bears on W-6 and W-13.

**Proposal** (owner A2; contract via A5; storage behaviour with A1):
- Keep terminal entries: their **presence is what blocks re-triggering** (one-response guarantee). Do not delete them to save space.
- Do not scan them either:
  - maintain a small **pending index** (non-terminal keys only), updated in the same serialized step as each transition; **or**
  - give keys a state-bucket prefix, so that `list(['composed', …])` enumerates only those buckets.
- Any future compaction of terminal entries needs Agent 6 review. It must keep a tombstone that still blocks re-triggering for as long as the command can still exist on a page.

**Regression requirements:**
- Delivery-pass time independent of the number of terminal entries: at 10,000 terminal and 1 pending entry, within 2× of the cost at 1 terminal entry.
- Agent 9's one-response and no-re-upload tests unchanged and green.

### S-2 (Agent 4): expired persisted tutoring sessions count against the per-scope limit and are never purged

**Evidence:**
- [M] With memory on, leaving every fifth session open made `start()` refuse **954 of 1,000** new sessions (`LIMIT_EXCEEDED: sessions per scope (max 20)`), while the clock advanced one hour per event.
- Direct check: 20 open sessions, then 30 days later (past the 7-day expiry), `start()` is still refused and `list()` still returns 20.
- [R] `session.ts:431-432` counts every `session.<scope>.*` key with no expiry filter. Expiry is applied only when a session is applied to.

**Effect:**
- Bounded storage: 21 keys. So this is not a leak.
- But the **feature becomes unavailable** until the student discards sessions manually.

**Proposal:** when counting for the limit, treat expired sessions as removable. Either delete them under `withStoreLock` or exclude them from the count.

**Regression requirements:**
- 20 sessions expired for more than 7 days, then `start()` succeeds.
- An unexpired session is never purged.
- Memory-off behaviour unchanged: temporary sessions, 0 writes.

Agent 9 is copied for a functional test.

### S-3 (Agents 2 and 4; storage decision with Agents 1, 5 and 6): corrupted records are accepted silently

**Method:** `resilience/integrity.ts` flips the lowest bit of each byte of a stored record in turn, then loads it through the owner's public loader. The run is exhaustive and deterministic.

| Record | Bytes | Refused as corrupt | Silently ALTERED |
|---|---:|---:|---:|
| A2 response record (`createResponseStore`, plain JSON) | 310 | 124 | **186 (60.0 %)** |
| A4 deck record (`saveDeck`, plain JSON + validation) | 6,313 | 4,462 | **1,351 (21.4 %)** |
| A4 learning-memory scope record (plain JSON + schema validation) | 3,082 | 2,622 | **460 (14.9 %)** |
| A4 `writeRecord` envelope (control: FNV fingerprint over kind, revision and data) | 1,226 | **1,226** | **0** |

**Why it matters:**
- An altered response record can be rendered and uploaded with changed text.
- An altered learning record changes mastery and scheduling without anyone noticing. Examples: a topic id `t1` becoming `t0`, or a changed timestamp.
- Agent 9's corrupted-response test (`recovery.test.ts:77`) passes because its corruption makes the JSON invalid. A single-bit change usually does not.
- [U] Agent 1's branch has no PrivateStore implementation yet, so whether the storage layer adds a checksum is not decided.

**Proposal:**
- Decide **once, at one layer**:
  - **either** Agent 1's PrivateStore verifies a per-value checksum, so every namespace is covered (preferred: one implementation), and A5 records it in the contract;
  - **or** A2 and A4 wrap their records in an envelope like A4's `writeRecord`.
- Cost [M]: a fingerprint over a 4 MB record is in the same range as A2's sha256 (≈ 25 MB/s in pure JS). Agent 1 can use `node:crypto`, which should be much faster [E: not measured here].
- Security owner: Agent 6.

**Regression requirement:** every single-bit flip is refused, matching the control row.

### S-4 (Agent 2, informational): abandoned generation holds a timer until the chatbot timeout

**Evidence:**
- [M] When processing is dropped without cancellation (r09), one `Timeout` handle per abandoned request stays active: 10 handles before quiesce.
- When the chatbot timeout fires, the hung generation is aborted, the handles drop to 0, and **every** dropped engine and flow object is collected (110/110).
- The design bounds this: no leak.
- With the production profiles, however, the bound is **120–180 s** (`budget.ts`: `SMALL_LOCAL_PROFILE` 180,000 ms; the qwen2.5 profile 120,000 ms). In that window a pending request holds its context and prompt in memory.

**Recommendation:**
- No change needed for correctness.
- Agent 5's integration should pass a cancellation signal on shutdown and restart (it does in A2's own flow), so this path is only hit after a crash, when the process is gone anyway.

## 6. Status for the dashboard

| Criterion | Status (cloud) | Evidence | Remaining |
|---|---|---|---|
| C-13 | **Pass [M]** for the A1–A4 workloads at the reviewed commits | §3 | Laptop run (W-19 analogue) not authorized. S-1 is a latency-scaling defect, not a retention defect |
| C-14 | **Pass [M]** for resources in all 11 failure classes | §4 | S-3 integrity defect, S-2 availability defect: both functional, handed off |

## 7. Uncertainties

- The in-memory store hides disk latency. S-1's real cost on Windows is an estimate [E].
- Settled readings include the synthetic store's Map and key overhead: about 0.3–0.4 MB per 1,000 answers in the pipeline workload [E]. This makes the A2 pipeline's retained figure an upper bound.
- `heapUsed + external` does not include native allocations outside V8, so RSS can differ. Peak RSS per run is recorded in the JSON.
- Node 22 is not Node 26, and the GC heuristics of the two versions may differ [U].

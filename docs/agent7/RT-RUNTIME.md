# RT: lightweight runtime and performance implementation

Agent 7, after RH (`107e515`). Commits for this work: `f5db06b`, `46e8e7a`, `ad4cb26` and the commit that adds this document.

**Evidence.**
- Every measured number here comes from the **cloud container**: Node v22, Linux, 4 vCPU, 16 GB. It is labelled **[M]**.
- Laptop figures are **[E]** (estimated) or **[U]** (unknown) until the procedure in [RT-WINDOWS-ACCEPTANCE.md](RT-WINDOWS-ACCEPTANCE.md) is run on the owner's laptop. The laptop is i5-11400H, 8 GB RAM (700–1,200 MB typically available), RTX 3050 with 4 GB VRAM, Node 26.
- No cloud number below is laptop evidence.
- Nothing here ran on the laptop, touched a tablet, downloaded or ran a model, or changed another agent's files or a shared contract.

**Status of the components.**
- Everything in §2 is a **reference implementation** under `benchmarks/agent7/runtime/`, independently tested with synthetic inputs (`benchmarks/agent7/test/cancellableWorker.test.ts`, `runtime.test.ts`).
- No production module imports these components. Adoption belongs to Agent 1 (the composition root), Agent 3 (the solvers), Agent 2 (the model calls) and Agent 6 (review).

## 1. Summary

| # | Assignment item | Result |
|---|---|---|
| 1 | Cancellable solver execution with Agent 3 | Worker with a shared-memory abort flag, checked by Agent 3's own `Budget`. See the cancellable-worker table below. Sent to Agent 3 |
| 2 | Resource monitoring and workload sequencing | `memoryMonitor.ts` (PIR-2: stops **during** a step) and `sequencer.ts` (per-stage admission, cleanup always, no retry). 16 tests |
| 3 | 300 MB floor, 30 s preflight, no automatic retry | Each is enforced in code and covered by a test (§3) |
| 4 | Model lifecycle | `modelLifecycle.ts`: one model at a time, `keep_alive: 0`, unload before switching, cancellation unloads, release is confirmed. See §2.4 |
| 5 | Activation-store growth with Agents 2 and 9 | Growth is 5 keys and about 1.1 KB per answer, never deleted. See the activation-store table below. Sent to Agents 2 and 9 |
| 6 | Bottlenecks, without weakening security | Exact ASCII fast path for the command check: render 1.2× faster, identical PDF bytes. The S6-E07g/h read-back is kept unchanged (§5). Sent to Agent 2 |
| 7 | Windows acceptance procedure | [RT-WINDOWS-ACCEPTANCE.md](RT-WINDOWS-ACCEPTANCE.md): steps W-A0…W-A9, with gates |
| 8 | Measured vs estimated | §6 |

**Cancellable worker (item 1) [M]:**
- cold start 201 ms;
- stop 0.6–1.1 ms after the flag is raised, with the worker kept;
- forced termination 4.2 ms (median);
- 20 cycles: RSS drift 0.3 MB, no leaked handles.

**Activation store (item 5) [M], at 100,000 answers:**
- delivery-pass list 116–161 ms and 25 MB of transient heap;
- full scan 414 ms.

## 2. Components

### 2.1 Cancellable worker: `runtime/sharedAbort.ts`, `runtime/worker-entry.ts`, `runtime/cancellableWorker.ts`

- **Problem.** Agent 3's engines are synchronous. An `AbortSignal` from the main thread cannot be observed inside a busy worker, because its event loop never runs.
- **Mechanism.**
  - A 4-byte `SharedArrayBuffer` slot. `raise(slot, code)` stores CANCELLED (1), DEADLINE (2) or RESOURCES (3) with compare-and-exchange, so the first code wins.
  - Inside the worker, `sharedSignal(slot)` is an AbortSignal-compatible object whose `aborted` getter reads the slot. Agent 3's `Budget.spend()` already reads `signal.aborted` on every call (`1d53908`), so the engines stop cooperatively without any change to Agent 3's code.
- **Escalation.**
  - The worker gets `graceMs` (250 ms default) after the flag is raised.
  - After that, the host detaches the exit and error listeners and calls `worker.terminate()`.
  - The next job spawns a new worker lazily.
  - One job runs at a time; a second concurrent call throws.
- **Limits.** The worker is capped with `resourceLimits.maxOldGenerationSizeMb` (256 MB default). A heap-limit exit is reported as `error`, never retried.

| Measured against Agent 3 `c6ecef8` [M] | Value |
|---|---|
| In-process `timeLimitMs: 100`, hostile sqrt-graph (19 terms) | 2,003.9 → 115.5 ms, time-limited result (F-1/F-2 fixed in production code) |
| In-process `timeLimitMs: 100`, sqrt-graph (6 terms) | 732.3 → 100.6 ms |
| Non-hostile cases (factor, rational roots, expand) | unchanged: 25.4, 17.0, 1.4 ms |
| Worker cold start, respawn | 201 ms, 219 ms (median) |
| Messaging overhead per job | 0.9 ms (1.3 ms in the worker vs 0.4 ms in-process) |
| Caller abort → engine stops (cooperative, worker kept) | 0.6–1.1 ms after the flag |
| Soft deadline 100 ms → settled | 100.1–100.6 ms, no termination needed |
| Forced termination | 4.2 ms median, 5.4 ms max |
| Worker RSS | +24.1 MB idle; 182.5 MB process RSS after the hostile cases (from 120 MB); 128.3 MB after close |
| 20 start/terminate cycles | RSS drift 0.3 MB; active handles 2 → 2 |

Result file: `benchmarks/agent7/results/runtime-a3-worker-a3-c6ecef8.json`.

**Recommendation to Agent 3 and Agent 1 (sent):**
- Keep in-process `timeLimitMs` as the first line of defence; it now works.
- Use the worker only as the containment layer for anything that might not spend budget (future engines, third-party code), and for heap isolation.
- The worker costs about 24 MB idle and 0.2 s to start. On the laptop, start it per document, not per question, and close it before the model stage (§2.4).

### 2.2 Memory monitor: `runtime/memoryMonitor.ts` (PIR-2, and the PIR-1 parser)

- `startMonitor({source, floorMB = 300, intervalMs = 1000, pagingUnobservedAck = false})` samples during a step. It aborts its `signal` with a `ResourceStopError` when:
  - available memory is below the floor;
  - a reading is unmeasurable or the source throws (fail closed);
  - paging is not measured and no acknowledgement was given;
  - paging is observed on two consecutive samples. One isolated sample is tolerated, because a single page-in during start-up is normal.
- `judge()` is pure and exported for reuse.
- `parseTypeperf(csv)` parses exactly one sample of `typeperf "\Memory\Available MBytes" "\Memory\Pages Input/sec" -sc 1`. Anything else is rejected as null, and the monitor then stops.
  - It is **not executed**: running `typeperf` from the bridge needs Agent 6's review of a `child_process` exception, like Agent 1's PowerShell recognizer, plus the owner's approval.
- Cost [M]: one Linux reading (`os.freemem` plus `/proc/vmstat`) takes **13 µs median, 69 µs p99**. Negligible at 1 Hz.
- Windows cost [E]: spawning `typeperf -sc 1` every second would cost roughly 100–300 ms of process start each time and about 5–10 MB transiently. A long-lived `typeperf -si 1` stream read line by line would avoid that. This is to be measured in W-A2.

### 2.3 Sequencer: `runtime/sequencer.ts`

`runSequence(stages, ctx, {source, admitted, signal, floorMB, monitorIntervalMs})`:
- Nothing starts unless the 30 s preflight has admitted the run (`admitted.ok`).
- Stages run strictly one at a time. Before each stage:
  - available memory must be at least floor plus the stage's `declaredPeakMB`;
  - otherwise the stage is refused and the run stops (`refused-no-room`);
  - a stage marked `skipWhenNoRoom` (for example the optional model explanation, Level 3 K-D1) is skipped instead, and the run continues.
- Each stage runs under its own monitor, combined with the caller's signal. The stage is **raced** against the abort, so a stage that ignores its signal still ends the sequence promptly (test: under 1 s while the stage sleeps 10 s).
- `cleanup` runs for every started stage, whatever the outcome.
- Outcomes are `done`, `skipped-no-room`, `refused-no-room`, `resource-stop`, `cancelled`, `failed` and `not-started`. `retries` is always 0.

### 2.4 Model lifecycle: `runtime/modelLifecycle.ts`

**What it does:**
- `chatBody()` sends `keep_alive: 0` by default. Ollama otherwise keeps the model resident for **5 minutes** after each request, which holds about 0.9 GB of host memory [E] that the next stage cannot use.
- `unloadBody(model)` is `{model, keep_alive: 0, stream: false}` sent to `/api/generate`, a path already allowed by Agent 2's local transport.
- `ModelLifecycle.ask(spec, messages, {signal, keepResident})`:
  - one model at a time; a different resident model is unloaded first;
  - admission requires available ≥ 300 MB + the declared host peak; otherwise `refused-no-room` and nothing is loaded;
  - cancellation aborts the request **and** unloads;
  - every path ends in `release()` unless `keepResident` is set.

**How `release()` confirms the model is gone:**
- through `resident()` when the backend can list resident models;
- otherwise, by an acknowledged unload plus available memory recovering to at least the reading just after unload.
- If neither holds within 10 s, the outcome is `release-not-confirmed` and the next stage must not start.
- `/api/ps` (the residency list) is **not** on Agent 2's allowed paths. Allowing that read-only GET is a security decision for Agent 2 and Agent 6. Until then, confirmation is by memory.

**Sequential recognition and reasoning on the laptop [E]:**

| Stage | Declared peak | Required available (300 + peak) | At 700 MB available | At 1,200 MB available |
|---|---|---|---|---|
| Extract native strokes / PDF | 150 MB | 450 MB | runs | runs |
| Windows ink recognizer (one process per document) | 190 MB | 490 MB | runs | runs |
| Agent 3 verification (worker) | 182 MB process [M] | 482 MB | runs | runs |
| Chat model explanation (qwen2.5:1.5b) | ≈ 900 MB host | ≈ 1,200 MB | **skipped** (Level 3 answer) | runs, then unloads |
| PDF compose and deliver | 50–100 MB | 400 MB | runs | runs |

The model stage fits only when the owner has freed memory. This is the existing P7.3 conclusion, now enforced in code by admission rather than by instruction.

### 2.5 Activation-store growth: `a2/growthMemory.ts` (with Agents 2 and 9)

- Agent 2's `ledger.ts` at `a7070af` is unchanged since `ddfc903`; sha256 is recorded in the result file.
- Each answer leaves 5 keys: one entry in `ledger`, plus 4 `cas-` transition tokens in `activation`. That is 624 B of values and 511 B of key text.
- Nothing is deleted (retention is an owner and Agent 5 decision).

| Answers [M] | Keys | Value MB | Delivery-pass list (open markers) | Its transient heap | Full scan (process start, every 64th list) | Its transient heap |
|---|---|---|---|---|---|---|
| 10,000 | 50,025 | 6.0 | 5–8 ms | 4 MB | 38 ms | 16 MB |
| 36,500 | 182,525 | 21.7 | 18–33 ms | 8–15 MB | 134 ms | 17 MB |
| 100,000 | 500,025 | 59.5 | 116–161 ms | 25 MB | 414 ms | 20 MB |

- **Finding.** The marker path is not proportional to open entries. It calls `keys('activation')`, which enumerates every retained token.
- **Bound.** With terminal tokens removed, the marker path takes 2.6 ms at 100k answers. This is not safe as a plain delete; it needs the P7.3 V-2 floor guard.
- **Scale [E].** At 10–50 answers a day, 100k answers take 5–25 years. Below about 30k answers this is not urgent.
- **Laptop [U].** If Agent 1's production store keeps one file per key, `keys()` becomes a directory listing of 4 files per answer. This is measured in W-A7.
- **Options (Agent 2's decision):**
  - guarded token compaction (V-2);
  - or a prefix-filtered `keys(ns, prefix)`, which is a shared-contract change for Agent 1 and needs approval.
- Agent 9: suggested a reliability test at the owner's expected answers × years.

Result file: `benchmarks/agent7/results/a2-growth-memory-a2-a7070af.json`.

## 3. Owner rules: where each one is enforced

| Rule | Enforced in | Test |
|---|---|---|
| ≥ 300 MB available before testing | `lib/resourcePolicy.ts` `preflight`; `sequencer` admission per stage (floor + declared peak); `modelLifecycle` admission | `runtime.test.ts` "no room"; "refused when floor + declared peak does not fit" |
| 30 s stability observation before intensive work | `resourcePolicy.preflight` (`settleFromArgs` refuses < 30 s); `sequencer` refuses to start unless `admitted.ok` | `runtime.test.ts` "not admitted: nothing starts"; existing policy tests |
| Stop below 300 MB or on instability **during** a step (PIR-2) | `memoryMonitor` abort → `sequencer` races the stage, then runs its cleanup | `runtime.test.ts` "resource stop during a stage", "aborts during a step…" |
| Unmeasured paging is not settled (PIR-1, S6-H07) | `judge()`: paging `null` stops unless explicitly acknowledged; the acknowledgement never hides the floor | `runtime.test.ts` "judge…" |
| Sequential; one model at a time | `CancellableWorker` (one job), `sequencer` (one stage), `ModelLifecycle` (unload before switching) | `cancellableWorker.test.ts`; "switching models unloads the first…" |
| No automatic retry after a resource failure | No retry path exists. `retries: 0` is reported, and a refused or stopped stage ends the run | "no room: … no retry"; "resource stop … later stages do not start" |

**Fail-closed choices:**
- an unreadable counter stops;
- an unparseable `typeperf` output stops;
- an unconfirmed model release stops;
- a worker that ignores the flag is terminated after 250 ms.

## 4. Coordination

| Agent | Sent | Content |
|---|---|---|
| 3 | after `f5db06b` | §2.1 measurements. Suggestions: in-process time limit first; the worker for containment; per-document worker lifetime. No reply at the time of writing |
| 2 | after `ad4cb26` | §2.5 growth and options; §5 fast path (optional, low priority) |
| 9 | after `ad4cb26` | §2.5 growth; suggested reliability test |

## 5. Bottleneck: the PDF command check (exact fast path)

- **Profile [M].** At `a7070af` with a 400-paragraph response, the largest self-time item of `renderResponsePdf` is `commandSkeleton`. It runs slice → INVISIBLE → NFKC → TeX strip → NFKD → mark strip → loop → uppercase → filter for every wrap candidate and every drawn baseline (S6-E07f/g/h).
- **Variant** (`a2/renderVariant.ts`, a runtime patch of a **copy** of Agent 2's checkout):
  - a line that is entirely ASCII gets the same skeleton from one loop;
  - other lines take Agent 2's path unchanged;
  - every line is still judged.
- **Why it is exact.**
  - INVISIBLE has no ASCII member.
  - NFKC and NFKD fix every ASCII code point, and `\p{M}` matches none.
  - The ASCII LOOKALIKE keys are `| 0 1 5 $ @ 4 3`. The build aborts if that set changes.
- **Verification** (`a2/renderMeasure.ts`; exit 1 on any difference):
  - 216,567 ASCII inputs, including every string of length 1 and 2;
  - 50,033 non-ASCII inputs (look-alikes, full-width forms, combining marks, invisible and bidi characters);
  - 150 literals from Agent 2's command tests;
  - `commandSkeleton`, `commandLine` and `defuseCommandText` all compared: **0 mismatches**;
  - `renderResponsePdf` **byte-identical** on 12 responses, 9 of them command traps;
  - Agent 2's compose tests 246/246 on the variant;
  - Agent 2's full suite: identical failure set (100 failures before and after, which predate the patch; 0 introduced).

| [M] | Original | Variant |
|---|---|---|
| `commandLine`, typical line | 2.8 µs | 1.1 µs |
| Render, 5 paragraphs | 1.78 ms | 1.71 ms |
| Render, 100 paragraphs | 22.0 ms | 18.3 ms |
| Render, 400 paragraphs | 78.9 ms | 64.7 ms |

**Not changed:** the drawn-baseline read-back (`drawnBaselines`) and its regex tokenizer. After the fast path they are the main remaining cost (with GC). They are security checks, and render time is small next to any model or recognition stage. Rewriting the tokenizer was judged not worth the review risk.

Result file: `benchmarks/agent7/results/a2-render-variant-a2-a7070af.json`.

## 6. Measured in the cloud vs estimated for the laptop

| Quantity | Cloud [M] | Laptop | How the laptop value is obtained |
|---|---|---|---|
| Worker cold start | 201 ms | [E] 250–500 ms (Node 26, Windows process and thread start, Defender) | W-A4 |
| Cooperative stop after flag | 0.6–1.1 ms | [E] ≤ 5 ms | W-A4 |
| Forced termination | 4.2 ms | [E] ≤ 50 ms | W-A4 |
| Worker idle RSS | +24 MB | [E] 25–40 MB | W-A4 |
| Hostile solve with 100 ms limit | 115.5 ms | [E] 100–200 ms (the limit is wall-clock; the overshoot scales with CPU) | W-A4 |
| Monitor sample | 13 µs (Linux counters) | [E] 100–300 ms per spawned `typeperf`; ≈ 0 with a long-lived stream | W-A2 |
| Activation list at 100k answers | 116–161 ms; full scan 414 ms (in-memory) | [U]: depends on Agent 1's store; a file per key on NTFS with Defender may be 10× slower | W-A7 |
| Render, 400 paragraphs | 78.9 ms (64.7 ms with the variant) | [E] 1–2× the cloud value | W-A6 |
| Model load / unload / memory recovery | not run (no model execution) | [U]; RH V-4 target: recovered ± 50 MB within 10 s of unload | W-A5 |
| Available memory during the pipeline | not applicable | [R] 700–1,200 MB idle (owner). Model stage needs ≈ 1,200 MB | W-A1, W-A8 |

No row may be promoted to "laptop verified" from cloud data.

## 7. Commands

```
node --test --test-concurrency=1 "benchmarks/agent7/test/*.test.ts"                              # 89 tests
node benchmarks/agent7/runtime/a3Measure.ts --a3=<agent3 checkout> --write --tag=a3-<commit>       # 30 s preflight first
node --expose-gc benchmarks/agent7/a2/growthMemory.ts --a2=<agent2 checkout> --write --tag=a2-<commit>
node --expose-gc benchmarks/agent7/a2/renderMeasure.ts --a2=<agent2 checkout> --write --tag=a2-<commit>
```

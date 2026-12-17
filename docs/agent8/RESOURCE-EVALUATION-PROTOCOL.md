# Recognition resource-evaluation protocol (Agent 8 with Agent 7; R8.2 Part J)

> **R8.4 correction (owner decision).** The general 1,000 MB start and 500 MB stop thresholds used in §1–§7 below are **superseded**. The current general rules are in **§8**, and `resourceGuard.ts` now encodes §8 only. Sections 1–7 are kept unchanged as the R8.3 record.


**Status:** protocol only.
- Nothing is downloaded, installed or run. Agent 1 runs it on the laptop if and when the owner authorizes stage R6 (PHYSICAL-TRIAL-PROPOSAL.md §10).
- It refines **step L6** of Agent 7's handoff (`docs/agent7/AGENT1-PERFORMANCE-HANDOFF.md`, branch `claude/beautiful-hawking-43ub15`, head `3621ec3`) for recognition specifically.
- It reuses Agent 7's preflight and stop rules unchanged.
- No figure here is measured. Estimates are Agent 7's [E] (MODEL-SELECTION-MATRIX.md §1).

## 1. Ground rules

1. **Sequential only.** One model loaded at a time. The chat model (qwen2.5:1.5b) is **unloaded** for the isolated measurements. Co-residency is a separate, explicit step (J7), run only if J1–J6 leave room.
2. **No downloads during the protocol.** Weights are installed beforehand under stage R2, from a file the owner approved, with its size and hash recorded.
3. **Inputs** are the owner's synthetic test pages (R3) or this repository's synthetic raster fixtures, exported outside the repository (`benchmarks/agent8/raster-export.ts`). They are never real notebook content.
4. **Agent 7's preflight** applies to every step:
   - start only with ≥ 1,000 MB available (≥ the component estimate + 1,000 MB for model steps);
   - sample every second;
   - **stop below 500 MB**;
   - stop if VRAM fills or an unexpected CPU offload appears;
   - wall-clock caps;
   - **no automatic retries**.
5. **Record the environment** for each run:
   - Windows build, Node version, Python and runtime versions (ONNX Runtime, PyTorch or Ollama), GPU driver;
   - model file name, size and SHA-256;
   - quantization, thread count, device (CPU or GPU), and the power plan (AC or battery).

## 2. Measurements (per candidate, per configuration: CPU fp32, CPU int8 where offered, GPU fp16 where offered)

| Step | What | How | Report |
|---|---|---|---|
| **J1 Cold load** | Process start to the first result on one fixed text line | Wall clock; peak working set; peak VRAM (`nvidia-smi` sampled at 1 Hz) | Median of 3 cold runs (each after a process exit; note whether the OS file cache was warm) |
| **J2 Warm recognition per region** | Text line, formula, label, command line | Each region kind separately; 30 regions per kind | Median, p95, max (ms); working-set growth |
| **J3 Per page** | Full synthetic page through layout plus recognition | 10 pages of mixed content | Median and p95 per page; regions per page |
| **J4 Full-notebook baseline** | First-look recognition of a synthetic notebook (10 and 30 pages) | Page-at-a-time (COVERAGE-METADATA-PROPOSAL.md §4) | Total time; peak memory; the memory profile must stay flat over pages (≤ 10 % growth) |
| **J5 Cancellation** | Cancel during model load, mid-region and between pages | Abort signal at a random moment, 10 times each | Time from cancel to (a) no more CPU or GPU work, (b) memory released, (c) **no partial result delivered**. Agent 7 found that ineffective cancellation is an existing defect class (F3) |
| **J6 Unloading** | Explicit unload after J2 and after J4 | Measure memory returned to the J0 baseline | Residual RAM and VRAM after unload; time to unload |
| **J7 Co-residency** (only if J1–J6 leave room) | The recognizer loaded while qwen2.5:1.5b is resident | Agent 7's L5 | Minimum available RAM; VRAM peak; CPU offload. **Stop** if available memory falls below 1,000 MB at steady state |
| **J8 Cache** | Re-recognition of unchanged pages | Page digest cache (Agent 7 staged S3) | Hit rate; time saved; **a digest mismatch must force re-recognition** (a coverage invariant) |
| **J9 Stability** | 3 repeated J3 runs | Same inputs | Identical outputs (greedy decoding), or the variance recorded; working-set drift ≤ 10 % |

## 3. Derived acceptance inputs (for Agent 7's budgets, not decisions)

| Quantity | Budget source |
|---|---|
| Peak RAM of recognizer plus bridge, development tools closed | RESOURCE-BUDGETS §3 (≈ 3.7 GB application budget [E]) |
| Peak VRAM, recognizer alone; with LLM resident | 4 GB total; the LLM uses ≈ 1.3–1.7 GB [E] |
| Command-line latency (stage S1) | LATENCY-BUDGET (Agent 7) |
| Question-region latency (S2) | LATENCY-BUDGET |
| Cancellation latency | PERFORMANCE-ACCEPTANCE-CRITERIA C-6 (Agent 7) |

## 4. Stop conditions specific to recognition

- Any **partial result delivered after cancel**: stop. This is a safety defect (coverage), not a performance one.
- Any **false ANSWER or UNLOCK AI** during resource runs: stop and report to Agent 6. Resource runs use command fixtures too.
- Memory growth > 10 % per 10 pages: stop (a leak; J4 is invalid).
- A model writes outside its configured directory, or attempts network access: stop, and report to Agent 6. Run with the network disabled for the model process where Agent 1's setup allows it.

## 5. Privacy

- Results contain timings, sizes, counts and fingerprints only: no images, no transcripts.
- Raw logs stay on the laptop's private data root. Only aggregate tables are reported back, and only after the owner reviews them.

## 6. What this protocol cannot show

- Accuracy. Stages R4 and R5 measure accuracy on the same runs' outputs, scored with `benchmarks/agent8/run.ts`.
- Behaviour on the owner's real notebooks, which is out of scope.
- Thermal throttling over long sessions beyond the J4 duration.

## 7. R8.3 update (Part J, with Agent 7 P7.2 at `5283820`)

### 7.1 Memory thresholds: the strictest applicable rule wins

| Threshold | Source | Rule |
|---|---|---|
| **300 MB available** | **Owner (R8.3)** | **Immediate stop** below it, or on **any instability** (crash, hang, driver reset, unresponsive UI, helper error). This is the hard floor |
| 500 MB | Agent 7 P72-RECOGNITION-RESOURCE-PROTOCOL §3; Agent 1 E2 §2 | Stop below it. Stricter than the owner floor, so it applies first |
| 1,000 MB | Agent 7 §3 and Agent 1 preflight | Do not start below it |

**None of these thresholds is evidence that any model fits.** A run that completes without a stop shows only that this run, on that day, did not cross a stop rule. It says nothing about accuracy, headroom under other workloads, or co-residency.

These rules are encoded and tested in `benchmarks/agent8/lib/resourceGuard.ts` (`guardRun`, 9 tests). The guard:
- refuses to start below 1,000 MB or with a missing preflight reading;
- stops at the **first** sample under 500 MB or 300 MB, or with paging, full VRAM, a thermal warning, instability, an owner stop or a missing reading;
- ignores every sample after a stop.

It has no "fits" output by design.

### 7.2 J10: sequential model switching (adds to Agent 7's step 8)
- **Plan, then check.** The switch sequence (load recognizer, infer, unload, load LLM, infer, unload) is written down before the run and checked with `checkSwitchPlan`:
  - one model resident unless co-residency was explicitly approved (J7);
  - inference only on a loaded model;
  - every unload leaves ≤ 50 MB residual (Agent 7 RR-5);
  - the plan ends with nothing loaded.
- **Measure:** time from the start of unload until the next model's first result, the residual after each unload, and peak available RAM during the switch. Three repetitions; median and max reported.
- A switch that crosses a stop rule ends the run. It is **not** retried in the same session.

### 7.3 J11: bounded queues and cancellation under load
- Recognition jobs go into a bounded queue (`enqueue`) in priority order: command candidates, then the question region, then context, then background indexing. This follows Agent 7's staged-recognition order (R-A2-1).
- When the queue is full, a lower-priority job is evicted, or the new job is rejected and the page's coverage is marked incomplete.
- **A plausible LOCK AI candidate is never rejected or evicted.** Capacity is exceeded rather than a lock dropped.
- **Measure:** cancellation at 10 %, 50 % and 90 % of the median per-region time (Agent 7 step 10). Time to idle CPU must be ≤ 1 s. Memory after cancellation is recorded. **Results arriving after cancellation are discarded** (`commandTemporal.ts`, `tmp-12` and `tmp-13`; orchestration harness `lateResultsDiscarded`).

### 7.4 J12: recovery from insufficient memory
- **Never induce out-of-memory by exhausting the laptop.** Failure behaviour is tested by configuration only, for example a deliberately small memory limit on the helper (Agent 7 step 12).
- After an out-of-memory error in a trial (`recoveryAfterFailure`), as revised in R8.4 (§8):
  - ~~at most one retry with a smaller configuration~~ (**withdrawn**: no automatic retries);
  - **every failure stops the run**: out of memory, helper crash, instability, or a timeout;
  - pages not processed are reported as incomplete coverage;
  - a smaller configuration is a new run, started by the owner.
- After any stop: unload everything; record residual memory; wait for the owner before continuing.

### 7.5 Per-region and per-page timing (clarification)
- **Per region:** a command line, text line, maths region or diagram region, each measured separately (Agent 7 step 3: 30 units per category).
- **Per page:** derived as the sum of per-region times plus preprocessing, for the region counts of the synthetic page layouts (ADVANCED-HANDWRITING-FIXTURES; R8.2 raster fixtures). It is always reported with the region count it assumes.

### 7.6 Still not done, and not done by Agent 8
No laptop measurement, no model download, installation or execution, and no network or tablet access. Agent 1 executes under owner authorization; Agent 7 owns the budgets; Agent 8 owns accuracy and calibration.


## 8. R8.4: current general laptop testing rules (owner decision; supersedes §1, §6 and §7.1–§7.4 where they differ)

### 8.1 Rules

| Rule | Value | Encoded in `resourceGuard.ts` | Test |
|---|---|---|---|
| Minimum available RAM | **300 MB** | `RAM.OWNER_FLOOR` (the only general floor) | "R8.4 thresholds" |
| Stability before intensive work | Observe memory for **30 s** first: samples cover ≥ 30 s, no gap > 5 s, every sample ≥ the floor, none flagged. **Every sample must carry a paging measurement (true or false):** a window in which paging was never measured is not settled (R8.5; Agent 6 S6-H07; owner: "Preserve settled paging requirements"). **The run must follow its window:** the first run reading comes more than 0 s and at most 5 s after the window's last reading, otherwise the run does not start (`monitoring-gap`; R8.5; Agent 6 S6-H03c) | `stabilityProblem`, `STABILITY`, `guardRun` | "intensive operations need a 30 s stable observation", "R8.5 (Agent 6 S6-H07)", "R8.5 (Agent 6 S6-H03c)" |
| Stop | Immediately below 300 MB, or on any instability (crash, hang, driver reset, unresponsive UI, helper error), paging, full VRAM, thermal warning, owner stop or a missing reading. **A missing reading includes a monitoring gap above 5 s, or a timestamp that does not increase, during the run** (stop reason `monitoring-gap`; Agent 6 S6-H03) | `guardRun` | "immediate stop below 300 MB", "instability stops immediately", "monitoring gap stops the run" |
| Sequential execution | No two heavy operations overlap in time. The recognition queue holds at most 256 jobs: a lock candidate beyond that sets `failClosedLock` (block the AI at once) instead of growing the queue (R8.5; Agent 6 S6-H05) | `parallelHeavyOps`, `enqueue` | "no parallel heavy operations", "R8.5 (Agent 6 S6-H05)" |
| One model at a time | No co-residency option any more (the R8.3 J7 co-residency trial is withdrawn) | `checkSwitchPlan` (parameter removed) | "sequential switching" |
| No automatic retries | Every failure stops the run and waits for the owner: out of memory, helper crash, instability, and a **timeout** (a hang is instability; Agent 6 S6-H02). Pages not processed are reported as incomplete. Any rerun is a new run started by the owner | `recoveryAfterFailure` | "no automatic retries" |

The R8.3 values are kept as `SUPERSEDED_R83` for the record only. The guard never reads them, and a test checks that a 450 MB sample no longer stops a run.

### 8.2 Model-specific requirements stay separate

- A model run (`Operation.kind = 'model'`) is **refused** unless:
  - an owner authorization identifier is supplied; and
  - a model-specific memory requirement is stated.
- That requirement becomes the run's floor (`max(300, requirement)`), for the stability window and for every sample. A sample under it stops with `below-model-requirement`.
- `effectiveFloor` treats an `unknown` basis as no requirement at all, so no run starts.
- **The general 300 MB rule is not evidence that any model fits.** For example, a model stated at 2.5 GB is refused with 2 GB available, as tested.
- Agent 7's model-step admission rule ("component estimate + 1,000 MB") is a **model-specific headroom proposal**. The owner's correction does not say whether it stays. Until the owner confirms it, the model-specific requirement must be stated for each model and include whatever headroom the owner accepts. See the handoff to Agent 7.

### 8.3 What changed in the experiments (§2, §7)

| Experiment | R8.3 | R8.4 |
|---|---|---|
| Preflight | ≥ 1,000 MB | ≥ 300 MB **and** a 30 s stable observation (≥ the model requirement for model steps) |
| Stop | < 500 MB (Agent 7) and < 300 MB | < 300 MB or the model requirement; any instability |
| J7 co-residency | Allowed if explicitly approved | **Withdrawn**: one model at a time |
| J12 recovery | One retry with a smaller configuration | **No automatic retry**. A smaller configuration is a new run, started by the owner, with its own preflight |
| Timeouts | Skip and mark incomplete | Unchanged |

### 8.4 Still not done

- No laptop measurement, model download, installation or execution.
- Nothing about resource use is measured. All tests run on synthetic sample sequences.

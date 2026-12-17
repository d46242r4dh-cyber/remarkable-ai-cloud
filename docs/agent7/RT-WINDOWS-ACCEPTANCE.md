# RT: Windows hardware acceptance procedure for the production composition root

Agent 7. **This is a plan only. Nothing here has been executed. Agent 7 executes nothing on the owner's laptop.**

**What it is for.** Accepting the eventual production composition root on the owner's laptop. That root is the bridge process that assembles Agents 1–4, 6 and 11. It does not exist yet: today `src/cli/bridge.ts` offers `doctor` and the Stage 1C commands.

**How it relates to earlier plans.**
- It **reuses** the P7.3 laptop steps ([P73-LAPTOP-PROCEDURES.md](P73-LAPTOP-PROCEDURES.md), L0–L5), which measure Agent 7's suites and the model.
- It reuses the RH validation tests ([RH-RECOGNITION-HARDWARE.md](RH-RECOGNITION-HARDWARE.md), V-0…V-10), which measure the recognition pieces.
- Here the same questions are asked **of the production path**, and two outstanding requirements are closed: PIR-1 (Windows paging measurement) and PIR-2 (monitoring during a step).

**Laptop.** i5-11400H, about 7.9 GB RAM (700–1,200 MB typically available [R, owner]), RTX 3050 with 4 GB VRAM, Node 26, Ollama with qwen2.5:1.5b already installed.

**Who runs it.**
- Agent 1 (owner of the composition root) or the owner.
- **Each step needs the owner's authorization.** Steps run in order, and the procedure stops at the first failed gate.

## 0. Rules for every step

These rules are the owner policy, unchanged. Details are in P73-LAPTOP-PROCEDURES §0.

- **Start gate:**
  - at least **300 MB available plus the step's declared peak**;
  - **30 s** of stable observation first;
  - paging **measured** and settled;
  - unmeasured paging is not settled (PIR-1, S6-H07).
- **Stop:**
  - below 300 MB at any moment, during a step and not only between steps (PIR-2);
  - or on instability (sustained paging, a stalled UI, a GPU driver reset).
- **After a stop:**
  1. the step ends;
  2. any model is unloaded (`keep_alive: 0`);
  3. wait 30 s;
  4. record what happened;
  5. **no automatic retry.** A new attempt is a new owner decision.
- **Sequential:** one heavy operation and one model at a time. Passing 300 MB does not show that a workload fits; each step declares its own peak.
- **Data:**
  - synthetic only;
  - no tablet, no notebook content, no downloads;
  - the model only if already installed, and only in W-A5 and W-A8 with explicit approval;
  - any file written goes to a temporary directory, never the real private data root, and is removed afterwards.
- **No setting changes:** no OS, driver, Ollama, GPU or security-software settings are changed. Read-only inspection only.

## 1. What the composition root must expose to be accepted

The procedure can only judge what the root makes observable. This is a **proposal to Agent 1**, not a shared-contract change. Agent 6 reviews the logging content: run records carry no notebook text, no paths and no identifiers beyond the job digest.

| # | Exposed item | Why | Reference implementation |
|---|---|---|---|
| X-1 | A **run record** per job: the preflight decision (samples, min/max available, paging kind and delta, acknowledgement flag), and per stage: name, declared peak, outcome, ms, minimum available during the stage, stop reason; `retries: 0` | Every gate below is read from it | `runtime/acceptance.ts` `createRunRecorder`, `runRecordLine` (from the governor's records; RT-INTEGRATION §5) |
| X-2 | A **Windows paging source**. `\Memory\Pages Input/sec` (with `\Memory\Available MBytes`) read by the root itself; a failed or unparseable read counts as not settled | PIR-1 | `runtime/acceptance.ts` `createTypeperfStream`, `typeperfSource` (a `typeperf -si 1` stream; parser only, the launch is injected and needs Agent 6) |
| X-3 | A **monitor during each stage** that aborts the stage below the floor or on sustained paging | PIR-2 | `runtime/governor.ts` (continuous sampling; stops the running stage) |
| X-4 | **Model release confirmation** after every model stage: confirmed or not-confirmed (the next stage does not start if not confirmed) | One model at a time; no hidden 5-minute residency | `runtime/ports.ts` `governLlm`, `confirmUnload` |
| X-5 | **Solver containment**: Agent 3's `timeLimitMs`, plus a worker that is stopped by flag and terminated after a grace period | Cancellable solver execution | Agent 3 `createIsolatedSolvers` (the production mechanism), `runtime/ports.ts` `governSolvers`, `runtime/acceptance.ts` `startupChecks` |
| X-6 | A **synthetic input mode**: the job reads a synthetic fixture through the mock device, never the tablet | Acceptance without tablet contact | Agent 1's and Agent 9's mock device |
| X-7 | A **strictness-only test hook**: a declared-peak override and a floor override that can only **raise** the requirement, never lower it, recorded in the run record | Lets W-A1 and W-A3 exercise the refusal and stop paths **without** putting memory pressure on the laptop | `runtime/acceptance.ts` `acceptanceArgs`, `stopTrigger`; `governor.setStrictness` (Agent 6 to review) |

The W-A1, W-A2, W-A3, W-A4 (startup) and W-A9 pass criteria below are also implemented as pure gate functions over run records (`runtime/acceptance.ts`, `gateWA*`), so every run is judged the same way. See [RT-INTEGRATION.md](RT-INTEGRATION.md) §5.

## 2. Steps

| Step | Purpose | Model? | Writes files? | Declared peak | Required available | Duration [E] |
|---|---|---|---|---|---|---|
| W-A0 | Inventory and idle baseline | No | No | ≈ 0 | 300 MB | 25 min |
| W-A1 | Preflight and admission behaviour | No | No | 0 (no stage runs) | 300 MB | 5 min |
| W-A2 | Windows paging measurement (PIR-1) and monitor cost | No | No | ≈ 10 MB | 310 MB | 15 min |
| W-A3 | Stop during a step (PIR-2) | No | No | 190 MB (one synthetic stage) | 540 MB (300 floor + 50 bridge reserve + 190) | 5 min |
| W-A4 | Solver worker: start, stop, termination, cleanup | No | No | 182 MB [M], declared 256 MB | 556 MB | 10 min |
| W-A5 | Model lifecycle through the root | **Yes** (installed) | No | ≈ 900 MB host | ≈ 1,200 MB | 30 min |
| W-A6 | End-to-end without a model (synthetic, 1 and 20 pages) | No | temp only | 540 MB [E] | 840 MB | 15 min |
| W-A7 | Activation-store growth on the production store | No | **temp copy only** | 200 MB | 500 MB | 20 min |
| W-A8 | End-to-end with the model, both branches (skip / answer) | **Yes** (installed) | temp only | ≈ 1,150 MB | ≈ 1,450 MB for the answer branch | 30 min |
| W-A9 | Ten sequential jobs (repeatability, no retry, drift) | No | temp only | as W-A6 | 840 MB | 20 min |

**Typical availability is 700–1,200 MB [R].** At that level, W-A0 to W-A4 can start, and W-A6, W-A7 and W-A9 only narrowly. W-A5 and the answer branch of W-A8 need the owner to free memory first (closing applications). That is an owner decision, not something to work around. The **skip** branch of W-A8 is designed to run at typical availability.

### W-A0: inventory and idle baseline

Reuses L0, V-7 and V-8.

- **Read:**
  - `node -v`; `winver`; Ollama version; GPU driver version;
  - RAM slots and speed (Task Manager → Memory);
  - which GPU drives the display;
  - idle VRAM: `nvidia-smi --query-gpu=memory.used --format=csv -l 5`, 60 samples.
- **Counters:** `Get-Counter '\Memory\Available MBytes','\Memory\Pages Input/sec' -SampleInterval 1 -MaxSamples 600`, under D0 (nothing else open) and under D1 (supervision tools open).
- **Pass:** 10 min of samples in each profile without a stop.
- **Output:** median and minimum available; median pages-input/s; top 15 working sets; idle VRAM. Every later step compares against this.

### W-A1: preflight and admission

- **Run:** the root with a synthetic job (X-6), three times. Before each run, watch the 30 s window.
  - (a) Normal.
  - (b) With the strictness hook (X-7) declaring a first-stage peak of **available + 1,000 MB**.
  - (c) With the observation window set below 30 s on the command line.
- **Pass:**
  - (a) the run record shows 30 or more samples, the paging kind is `rate` (measured), and admission is granted;
  - (b) the run is refused **before any stage starts**, with the reason recorded, no retry, and the process exits cleanly;
  - (c) the root refuses the argument (as `settleFromArgs` does).
- **Stop:** standard.

### W-A2: Windows paging measurement (PIR-1) and monitor cost

- **Run:** the root's paging source (X-2) at 1 Hz for 10 min idle (D0), side by side with `Get-Counter` as in W-A0.
- **Also:** measure the monitor's own cost:
  - CPU time of the bridge process (Task Manager, details);
  - its working set;
  - for a spawned-per-sample design, the number of child processes per minute.
- **Pass:**
  - the root's available-memory readings agree with `Get-Counter` within 50 MB;
  - its paging readings are non-null and agree on zero / non-zero;
  - the monitor adds ≤ 1% CPU and ≤ 15 MB working set;
  - with the paging source disabled (Agent 6-approved test switch), admission is **refused** unless the owner-approved acknowledgement is given, and the acknowledgement is recorded.
- **Finding, not failure:** if a spawned `typeperf` per sample exceeds the cost limit, a long-lived `typeperf -si 1` stream is the alternative. Estimated cost [E]: 100–300 ms per spawn, versus nearly zero for a stream.

### W-A3: stop during a step (PIR-2)

- **Run:** a synthetic job whose first stage runs for 20 s and does not poll its signal (the worst case). After 5 s, the operator triggers the strictness hook (X-7), which raises the floor above the current available memory. No real memory pressure is created.
- **Pass:**
  - the stage is aborted within **2 sampling intervals + 250 ms** of the trigger;
  - the run record shows `resource-stop` with the reason;
  - the stage's cleanup ran;
  - later stages are `not-started`;
  - `retries: 0`;
  - available memory is back at the W-A0 level ± 50 MB within 30 s.
- This is the laptop counterpart of the cloud test "resource stop during a stage…" in `benchmarks/agent7/test/runtime.test.ts`.

### W-A4: solver worker (Agent 3)

- **Run:** through the root, or with `node benchmarks/agent7/runtime/a3Measure.ts --a3=<checkout> --write --tag=laptop-wa4` if the owner authorizes running Agent 7's measurement script. Synthetic questions only. The script runs its own 30 s preflight.
- **Pass (gates [P]):**

| Quantity | Cloud [M] | Laptop gate |
|---|---|---|
| Hostile solve with a 100 ms limit | 115.5 ms | ≤ 300 ms, time-limited result |
| Cooperative stop after the flag | 0.6–1.1 ms | ≤ 50 ms |
| Forced termination | 4.2 ms | ≤ 500 ms |
| Worker cold start | 201 ms | recorded (≤ 1,000 ms) |
| 20 start/terminate cycles | RSS drift 0.3 MB, handles 2 → 2 | drift ≤ 5 MB; handles unchanged |
| Process RSS after hostile cases | 182.5 MB | ≤ declared 256 MB |

- **Startup check first (`gateWA4Startup`).** On the laptop's Node version, once the governor is ready, the root runs `startupChecks({ gov, solverLimits })`. The gate passes only if `ok` is true. Record `process.version`, the probe's `reachedMB` and the readout in MB.
  - **If it refuses**, stop W-A4. Report the findings verbatim; do not loosen the check.
  - **Known availability risk** (Agent 6, after OD-T1-Y): if this Node version reads a solver thread's heap limit above old + young (112 MB) without any process setting, every solver thread is refused. That holds on Node 22.23.5 and 24.22.3 [M], but Node 26 is not measured.
  - **A readout above 112 MB with no `--max-*` setting in the command line or `NODE_OPTIONS`** is a finding for Agents 5, 6 and 7. Measure the per-version overhead and decide before changing anything.

### W-A5: model lifecycle through the root

This is RH V-4 and V-5 on the production path. **The owner approves launching the installed model.** If the model is absent, stop; do not download it.

- **Gate:** ≥ 1,200 MB available after 30 s, no paging, GPU idle.
- **Run:**
  - (a) one synthetic question with the model stage (`keep_alive: 0`);
  - (b) the same, cancelled mid-generation;
  - (c) the same with an operator check of `ollama ps` immediately after, and again 60 s later.
- **Pass:**
  - every run record shows release **confirmed**;
  - `ollama ps` lists no model after (a), (b) and (c);
  - available memory recovers to the pre-load level ± 50 MB **within 10 s**;
  - VRAM recovers to W-A0 ± 100 MB;
  - the cancellation in (b) ends generation within 1 s and also unloads.
- **Stop:**
  - standard;
  - also if the measured host peak exceeds the declared 900 MB (report it; do not raise the declaration on the spot);
  - also if `ollama ps` shows a CPU share (offload).

### W-A6: end-to-end without a model

This is V-9 on the production path.

- **Run:** a synthetic 1-page and then a 20-page notebook (X-6), in sequence: extraction → recognition → Agent 3 → PDF compose → delivery to the mock device.
- **Pass:**
  - all stages `done`;
  - available memory never below 300 MB (minimum per stage, from the run record);
  - PDF produced;
  - per-stage times recorded against the cloud [M] values (render 400 paragraphs: 78.9 ms; 64.7 ms with the variant if Agent 2 adopts it).

### W-A7: activation-store growth on the production store

- **Run:** in a **temporary copy** of the private root, never the real one, seed Agent 2's ledger with synthetic answers at 10k, 36.5k and 100k entries, using Agent 1's production store implementation. Measure:
  - the first `list()` after process start (full scan);
  - the delivery-pass `list()` (marker path);
  - the transient working set;
  - the directory size.
- Remove the copy afterwards.
- **Pass (gates [P]; a miss is a finding for Agents 1 and 2, not a reason to change data):**
  - delivery-pass list ≤ 250 ms at the owner's expected two-year size;
  - full scan ≤ 2 s;
  - transient working set ≤ 50 MB.
- **Cloud reference [M], in-memory store:**

| Answers | Delivery-pass list | Full scan |
|---|---|---|
| 10k | 5–8 ms | 38 ms |
| 36.5k | 18–33 ms | 134 ms |
| 100k | 116–161 ms | 414 ms |

- The per-key cost of NTFS with Defender is [U]; W-A7 measures it.

### W-A8: end-to-end with the model, both branches

This is V-10, after W-A5 passes.

- **(a) Skip branch, at the owner's normal availability.** The model stage is marked skip-when-no-room. Expect `skipped-no-room` and a Level 3 answer (verified engine result, no model explanation).
- **(b) Answer branch,** only if the owner chooses to free memory to ≥ 1,450 MB. Expect `done` for the model stage, release confirmed, then PDF.
- **Pass:**
  - (a) the stage is skipped **before** any load, and the rest of the job completes;
  - (b) one model resident at most throughout (operator reads `ollama ps`), release confirmed, available memory never below 300 MB;
  - in both branches, `retries: 0`.

### W-A9: ten sequential jobs

- **Run:** ten synthetic 5-page jobs, one after another, through the root.
- **Pass:**
  - all ten complete, or the first resource stop ends the series with no retry;
  - available memory at the end is within 50 MB of the start;
  - handle count unchanged (Task Manager details);
  - no leftover child processes;
  - no leftover temporary files.

## 3. Verdict

**Acceptance requires:**
- W-A0 to W-A4, W-A6, W-A7 and W-A9 pass;
- W-A5 and W-A8(b) pass, **or** the owner declines the model and the record says "model stage not accepted; Level 3 only";
- W-A8(a) passes.

A failed gate is reported with its run record. It is not re-run automatically, and gates are not relaxed after the fact.

**Evidence rules:**
- Results carry the label **[R]** (laptop) with the supervision profile and versions.
- Cloud results ([M]) are never used to pass a W-A step.
- Development-time runs of Agent 7's scripts are recorded separately from runs of the production root.

**Mapping:**

| Step | Closes | Earlier plan |
|---|---|---|
| W-A0 | baseline | L0, V-7, V-8 |
| W-A1 | 300 MB + 30 s gate, no retry | L-rules §0 |
| W-A2 | **PIR-1** | L0 counters |
| W-A3 | **PIR-2** | — (new) |
| W-A4 | cancellable solver execution | P7.2 Part F, RT §2.1 |
| W-A5 | one model at a time; unload | L4, V-4, V-5 |
| W-A6 | sequential pipeline | V-9 |
| W-A7 | activation-store growth | RT §2.5 |
| W-A8 | sequential recognition → reasoning | L5 (replaced: co-residency is not allowed), V-10 |
| W-A9 | stability | C-13 (P7.2) |

## 4. Results return

- Submit run records, counter exports and the step notes.
- Run `scripts/privacyScan.ts` over them first. They must hold no notebook content, no paths and no device identifiers.
- Agent 7 then:
  - updates the dashboard rows from [E]/[U] to [R] for the laptop;
  - compares them with the cloud [M] values in [RT-RUNTIME.md](RT-RUNTIME.md) §6;
  - reports which estimates were wrong, by how much.

## 5. Out of scope

- Recognition accuracy (Agent 8).
- Security review of the hooks X-2 and X-7 and of the run-record content (Agent 6).
- Tablet transport (Agent 1, E3e).
- Any recognition model other than the native Windows recognizer (the RH conditions apply first).

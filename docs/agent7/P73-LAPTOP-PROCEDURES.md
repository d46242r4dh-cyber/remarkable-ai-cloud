# P7.3 Part J: consolidated laptop procedure L0, L1, L4, L5 (plus L1-S)

Agent 7, P7.3 checkpoint 6. **Planning only. Nothing here has been executed on the laptop. Agent 7 executes nothing on the owner's laptop.**

**Who runs it:**
- Agent 1 runs these steps.
- **Only after Agent 1 has finished E3a,** and only with the owner's authorization for each step through ChatGPT.
- Steps run one at a time, in order, and **stop at the first failed precondition.**

This consolidates and supersedes the step tables in:
- `P72-AGENT1-INSTRUCTIONS.md` (L0–L7);
- `P72-LLM-MEASUREMENT-PLAN.md` (I-cells, used inside L4).

Both are kept as the P7.2 record. Their 1,000 / 500 MB rules are replaced by the owner policy below.

## 0. Rules for every step (owner policy, verbatim intent)

- **Start:** at least **300 MB available, plus the step's declared peak** (column "Required"). Observe for **30 s** first. Any sample below the requirement, or **paging** during the window, means do not start.
- **Stop:** below 300 MB at any time, or on instability (paging, a stalled UI, a driver reset). **Stop means:**
  1. end the step;
  2. unload any model (`keep_alive: 0`);
  3. wait 30 s;
  4. record what happened;
  5. **do not retry automatically.** A new attempt needs a new owner decision.
- **Sequential:** one heavy operation at a time, and one model loaded at a time.
- **Paging requirements stay as settled.**
- **Fit:** passing 300 MB does **not** show that a workload fits. Each step declares its own peak, and the step fails if the measured peak exceeds it.
- **Paging on Windows:** the Agent 7 preflight reads available memory through Node, but **cannot measure paging on Windows.** Since checkpoint 8 (Agent 6 finding S6-H07) unmeasured paging counts as **not settled**, and the preflight **refuses** the run. A run can start only if the operator passes `--paging-unobserved-ack`, and only with the owner's approval. The flag is recorded in the result (`pagingUnobservedAck: true`). The operator then watches `\Memory\Pages Input/sec` (command in L0) throughout and stops on sustained non-zero values.
- **Observation window:** `--settle` accepts 30–600 s. A shorter value is refused (S6-H06), so the 30 s observation cannot be shortened from the command line.
- **Data:** synthetic data only. No notebook content, no tablet, no downloads, no recognition.
- **Recording:** record the supervision profile (D0/D1/D2) with every result. Development-time results are not application results.

## 1. Summary

| Step | Purpose | Model launched? | Downloaded? | Tablet? | Real content? | Duration [E] | Declared peak | Required available (300 + peak) | Owner authorization |
|---|---|---|---|---|---|---|---|---|---|
| **L0** | baseline and supervision overhead | No | No | No | No | 25 min | ≈ 0 (observation; counter sampling only) | 300 MB | yes (step 1) |
| **L1** | cloud→laptop calibration of Agent 7 suites | No | No | No | No (synthetic) | 10–15 min | 342 MB (`--child-heap=192`) | **642 MB** | yes |
| **L1-S** | per-put storage cost by value size (Part G, G-D5) | No | No | No | No; writes synthetic temp files under `%TEMP%`, removed after | 3 min | 200 MB | 500 MB | yes (it writes files) |
| **L4** | qwen2.5:1.5b residency and generation (I-1…I-12) | **Yes** (already installed only) | **No.** If the model is absent, stop | No | No (synthetic prompts) | 75 min + restarts | host ≈ 900 MB [E: 0.3–0.8 GB model host + runner]; VRAM separate | **≈ 1,200 MB** | yes, plus model launch approval |
| **L5** | co-residency: L4 resident + L1 suites | Yes (one) | No | No | No | 15 min | ≈ 1,242 MB (900 + 342) | **≈ 1,542 MB** | yes |

**The laptop usually has 0.6–0.9 GB available** [R, Agent 1 E3-PLAN §2]:
- L0, L1-S and (narrowly) L1 can start;
- **L4 and L5 cannot start under typical availability** unless the owner first frees memory (closing applications, D0).

That is an owner decision, not something to work around. The W-3 (≥ 3.0 GB) and W-4 (≥ 1,000 MB) acceptance targets are unchanged, and **cannot pass at typical availability.**

## 2. Steps

### L0: baseline and supervision overhead

| Field | Content |
|---|---|
| Purpose | Idle availability under D0 (nothing else open) and D1 (supervision tools open); per-process working sets; RAM channel mode; versions. Every later step compares against this |
| Commands (PowerShell) | `Get-Counter '\Memory\Available MBytes','\Memory\Pages Input/sec','\Memory\Committed Bytes' -SampleInterval 1 -MaxSamples 600 \| Export-Counter -Path L0-D0.blg` (repeat for D1); `Get-Process \| Sort-Object WS -Descending \| Select-Object -First 15 Name,WS`; `Get-CimInstance Win32_PhysicalMemory \| Select BankLabel,Capacity,Speed`; `nvidia-smi --query-gpu=memory.used --format=csv -l 5` (60 samples); `node -v`; `winver` |
| Start conditions | Owner authorization; ≥ 300 MB available after 30 s of observation; no paging |
| Stop conditions | < 300 MB; sustained paging |
| Recovery | none needed (observation only) |
| Pass / fail | Pass = 10 min of samples in each profile with no stop. Output: median and minimum available, median pages-input/s, top working sets |

### L1: synthetic calibration

| Field | Content |
|---|---|
| Purpose | Cloud→laptop factor for the C-criteria proxies; W-1, W-11 and W-12 proxies |
| Commands | `node benchmarks/agent7/run.ts --suite=probe --a2=<A2> --a3=<A3> --a4=<A4> --a1=<A1> --quick --child-heap=192 --paging-unobserved-ack --write --tag=laptop-l1` then `node benchmarks/agent7/resilience/run.ts --suite=stability --paging-unobserved-ack --a1=<A1> --a2=<A2> --a3=<A3> --a4=<A4> --quick --child-heap=192 --write --tag=laptop-l1` (read-only checkouts of the agents' branches) |
| Start conditions | L0 done; preflight passes (it checks 642 MB itself, 30 s, and prints the decision); operator confirms no paging |
| Stop conditions | the runner's between-step check (< 300 MB, or the next child would not fit); operator sees paging |
| Recovery | Ctrl+C ends the parent; children are separate processes that exit with it (verify none remain in Task Manager); wait 30 s; record |
| Pass / fail | Pass = all scenarios produce rows. "Heap limit exceeded" rows are **expected** for `p-a1-diff-pages` 20 and 60 at 192 MB (cloud run `results/cloud-probe-quick-p73-heap192.*`: 59/61 rows, same 2 exceeded). Output: the two JSON files; factor = laptop / cloud per scenario |

### L1-S: storage per-put cost

| Field | Content |
|---|---|
| Purpose | NTFS plus Defender cost per put at 1, 16, 64, 300 KiB and 1 MiB; monolithic vs segmented records (G-D5) |
| Commands | `node benchmarks/agent7/storage/sizing.ts --quick --paging-unobserved-ack --write --tag=laptop-l1s` |
| Start conditions | owner authorization **to write temporary synthetic files** under `%TEMP%`; preflight (500 MB) |
| Stop conditions | as L1 |
| Recovery | the script deletes its directory. If interrupted, delete `%TEMP%\agent7-vstore-*` |
| Pass / fail | Pass = all rows present and the semantics and crash rows `pass: true`. **Note:** `linkSync` (the no-replace publish) behaves differently on NTFS. A failed CAS row is a finding for Agent 1 (SA-01), not a test fault |

### L4: model residency and generation

| Field | Content |
|---|---|
| Purpose | W-3, W-5, W-8, W-9, W-10 through cells I-1…I-12 (`P72-LLM-MEASUREMENT-PLAN.md` §3) |
| Commands | Ollama API calls as in the I-plan, with synthetic prompts from Agent 2 or Agent 9 fixtures; one request at a time. Each run writes one JSON line including `requiredMB` (300 + 900); then `node benchmarks/agent7/llm/analyze.ts records.jsonl --out=analysis.md` |
| Start conditions | owner authorization to launch the **already installed** model; L0 and L1 done; ≥ 1,200 MB available after 30 s with no paging; GPU idle (`nvidia-smi`) |
| Stop conditions | < 300 MB; paging; GPU driver reset; a cell's measured host peak > 900 MB (declared peak exceeded: stop and report; do not raise the declaration on the spot) |
| Recovery | `curl http://localhost:11434/api/generate -d '{"model":"qwen2.5:1.5b","keep_alive":0}'`; wait 30 s; confirm VRAM back at the L0 value ± 100 MB; record |
| Pass / fail | The analyzer applies W-3, W-4, W-5, W-8, W-9, W-10 unchanged, and discards runs that started below their `requiredMB`. Pass of the **step** = every cell has ≥ 5 valid runs; pass or fail of each **criterion** is reported separately |

### L5: co-residency

| Field | Content |
|---|---|
| Purpose | Model resident while the L1 suites run: minimum available, VRAM peak, CPU offload. Decides sequential-vs-simultaneous; the default is sequential (owner policy) |
| Commands | L4 resident state (one warm request), then the L1 commands |
| Start conditions | L4 passed; ≥ 1,542 MB available after 30 s; owner authorization |
| Stop conditions | < 300 MB; paging; CPU offload of the model observed (`ollama ps` shows CPU share) |
| Recovery | stop the suites (Ctrl+C), unload the model as in L4, wait 30 s, record |
| Pass / fail | Pass = no stop, and the minimum available is recorded. **W-4 (≥ 1,000 MB minimum) is judged separately and is expected to fail at typical availability** |

## 3. Results return

Submit to ChatGPT:
- the result JSON and markdown files (synthetic, privacy-checked by `scripts/privacyScan.ts` before submission);
- the supervision profile;
- the versions.

Agent 7 then updates the W-criteria in the dashboard, labelled "Production verified" only when the laptop result is from the application path, and **never from cloud results.**

## 4. Offline analyzer maintenance (P7.3)

`llm/analyze.ts`:
- start and stop rules are 300 MB;
- optional `requiredMB` per run, where the stricter rule wins;
- W-criteria unchanged.

Tests: `test/llm.test.ts`. The resource-policy module now:
- states when paging cannot be observed;
- accepts `--child-heap=128..512`, so L1 fits typical availability (tests in `test/resourcePolicy.test.ts`).

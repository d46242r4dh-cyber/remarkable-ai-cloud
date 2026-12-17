# P7.2 Part L: refined measurement steps L0–L7 and lightweight instructions for Agent 1

> **P7.3 update (resource policy):** the general 1,000 MB start / 500 MB stop thresholds quoted below are **superseded** by the owner's general policy: ≥ 300 MB available before testing, 30 s stability observation, stop below 300 MB or on instability, sequential, one model at a time, no automatic retries, settled paging. A workload must also fit its own declared peak. See [P73-REFRESH-AND-POLICY.md](P73-REFRESH-AND-POLICY.md) §3. The text below is kept as the P7.2 record.

Agent 7, P7.2 checkpoint 6. This replaces the step table in `AGENT1-PERFORMANCE-HANDOFF.md` §3 for P7.2 onward; the rest of that document still applies.

**Nothing here is authorized yet.** Every step is a *proposal*, submitted through ChatGPT. Agent 1 runs a step only after the owner approves it. Agent 7 does not control Agent 1 and does not access the laptop.

## 1. Unchanged rules

- **Memory preflight (Agent 1's rule, verbatim):**
  - 30 seconds with **at least 1,000 MB available and settled paging** before any heavy step;
  - **stop below 500 MB** at any point.
  - Agent 7 adds no numeric paging threshold. "Settled paging" stays as Agent 1 defines and checks it.
- **No new installs or downloads:**
  - no model download;
  - no new dependency;
  - no Ollama setting change unless the owner approves that specific change (I-plan §2).
- **Data:**
  - synthetic content only;
  - records hold durations, MB and counts. No names, titles, identifiers or notebook content.
- **One step at a time,** sequential. Any step can be skipped. A skipped step is reported as "not run", never estimated.

## 2. Development-time vs application consumption (new)

Agent 1 must supervise execution, so **development tools cannot all be closed**. The P7.1 assumption "development tools closed" is replaced by recording a **supervision profile** with every measurement and subtracting its baseline.

| Profile | What is open | Use |
|---|---|---|
| **D0 Minimal supervision** | one terminal running the measured command, plus the Claude Code session supervising it (no IDE, no browser tabs beyond ChatGPT if required) | default for all measurement steps |
| **D1 Normal development** | D0 plus the editor or IDE and a browser | record only; W-19 coexistence |
| **D2 Unattended application (target)** | the bridge only, with no supervision tools | **not available now.** Application figures are derived as below until the bridge can run without supervision |

**How to separate the two kinds of consumption:**

1. **L0** measures the D0 and D1 baselines: available RAM, committed memory, and the working set of each supervision process (terminal, Claude Code, ChatGPT tab, IDE), each over 10 minutes.
2. During every later step, sample **system available memory** *and* the **working set of the measured processes** (bridge Node process, Ollama, recognizer helper) every 250 ms.
3. Report:
   - **application consumption** = the sum of the measured processes' working sets;
   - **supervision overhead** = the L0 D0 baseline;
   - **headroom** = available memory as observed.
4. W-criteria that speak of *available* memory (W-3, W-4) are judged on observed availability **under D0**, and the D0 overhead is reported next to it.
   - If a criterion fails only because of supervision overhead, the result is "pass for the application, fails under D0 supervision". It is still recorded, not hidden.
   - The owner decides whether D2 (unattended) evidence is needed later.

## 3. Refined steps

| Step | Purpose | Profile | Prerequisite | Duration | Tablet? | Records | Feeds |
|---|---|---|---|---|---|---|---|
| **L0** Baseline and supervision overhead | idle availability; D0 and D1 overhead; RAM channel mode; Node, Windows and driver versions | D0, then D1 | none | 25 min | No | available MB, committed MB, per-process working set, VRAM idle, slots and channel mode | W-19; every later step |
| **L1** Synthetic calibration | cloud → laptop factor on the Agent 7 suites (read-only use of the Agent 7 branch) | D0 | Node 26 | 10 min | No | `run.ts --quick`, then full; `resilience/run.ts --suite=stability --quick` | factors for C-criteria; W-1, W-11, W-12 proxies |
| **L2** Listing cost | `GET /documents/` time and size (within B1, already budgeted) | D0 | B1 approval | B1 | Yes (existing) | duration, bytes, notebook count | LATENCY stage 1 |
| **L3** Export profile | per-page export time and size; strokes and points per page (density presets) | D0 | B2 promotion | B2 | Yes (existing) | time to first byte, total, bytes, pages, strokes and points per page | dense-notebook presets (C-1, W-14) |
| **L4** LLM residency | qwen2.5:1.5b cells I-1…I-12 | D0 | owner approval of the I-plan | 75 min + restarts | No | JSON lines for `llm/analyze.ts` | W-3, W-5, W-8, W-9, W-10 |
| **L5** Co-residency | L4 resident model plus L1 suites; later plus the approved recognizer | D0 | L4 | 15 min | No | minimum available, VRAM peak, CPU offload | W-4; sequential-vs-simultaneous rule |
| **L6** Recognition | candidate recognizers (Agent 8 protocol, `P72-RECOGNITION-RESOURCE-PROTOCOL.md`) | D0 | recognizer approval | 30 min each | exported synthetic pages | cold start, per-line and per-formula time, peak memory, **false activations = 0** | W-6, W-7; bulk-indexing throughput (Part J §4) |
| **L7** End to end | three latency scenarios, failure injection, repeated `ANSWER`s | D0 (W-19 under D1) | B3, B4, recognition | per batch | Yes | LATENCY-BUDGET §4 timestamps; working sets | W-13 … W-18 |

**Order and gating:** L0 → L1 → L4 → L5 can run without the tablet, and are the cheapest useful evidence. L2, L3, L6 and L7 follow Agent 1's own batches. Stop at the first step where the preflight fails.

## 4. Lightweight instructions (one page per session)

1. Confirm the owner approved **this** step (ChatGPT). Note the commit of every branch used.
2. Note the profile (D0 or D1) and close everything not in it. Keep the supervising session.
3. Run Agent 1's 30-second preflight: ≥ 1,000 MB available, settled paging. If it fails, stop and record "preflight failed".
4. Start the 250 ms sampler: system available MB; working sets of `node`, `ollama` and the helper; `nvidia-smi` `memory.used`.
5. Run the step command(s) **once each in the documented order**. No retries, except the documented repeat counts.
6. If available memory drops below 500 MB: stop the step, record the time and stage, let memory recover, and end the session.
7. Save the records (counts, durations, MB only) privately. Submit the summary or the `analyze.ts` output through ChatGPT. Never paste notebook content.
8. Stop the sampler. Confirm nothing is left running: no Ollama model resident unless the step requires it (`ollama ps`), no helper process.

## 5. What Agent 7 needs back, per step

| Step | Minimum to report |
|---|---|
| L0 | D0 and D1 available MB (median, minimum); per-process working sets; channel mode; versions |
| L1 | the two result JSON files (already privacy-safe); Node version; profile |
| L4 | `analyze.ts` markdown and the raw JSON lines |
| L5 | minimum available, VRAM peak, any CPU offload; profile |
| L6 | the Agent 8 protocol record |
| L7 | per-stage timestamps (median and p95 over ≥ 10 runs per scenario); peaks; failure-injection outcomes |

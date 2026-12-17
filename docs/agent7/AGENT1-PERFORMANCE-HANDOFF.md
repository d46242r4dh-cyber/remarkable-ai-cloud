# Agent 1 performance handoff (M): **proposal, not an instruction**

**To:** ChatGPT (architect) and the owner, for coordination with the separate Agent 1 workstream.
**From:** Agent 7.

Agent 7 has no access to the laptop or to Agent 1's local session, and initiates nothing. Every step below needs the owner's and Agent 1's decision, and it fits Agent 1's existing batch discipline: one heavy operation, budgets, gates, privacy-safe records. Agent 1 may reorder, merge or reject any step.

**Basis:**
- remote branch `agent1/b1-b2-preparation` at `84c5fc5`. The previously reported `9b552bf` is its parent; the local state may differ;
- Agent 1's B1/B2 procedure (≥ 1,000 MB to start; stop below 500 MB) is **kept unchanged**.

## 1. Prerequisites

1. B1/B2 preconditions as already written:
   - clean clone;
   - privacy scan at 0 findings;
   - `checkCodeLocation` reports `protected`;
   - observations only in the ignored `local\` folder.
2. Development tools closed for the measurement steps (L0, L3–L6). One terminal only.
3. **For L4–L5 only:** Ollama installed with the existing `qwen2.5:1.5b`. **No new model download** unless the owner separately approves a tier-2 evaluation.
4. **For L6 only:** an approved recognizer (Agent 2 stage R2) and the owner's synthetic test pages.
5. The owner is present for any step that touches the tablet (L2, L3, L6).

## 2. Safe memory preflight and stop conditions (every step)

| Check | Rule | Source |
|---|---|---|
| Start | Available RAM ≥ **1,000 MB** (≥ component estimate + 1,000 MB for model or recognizer steps) | Agent 1 B1/B2 §1.2 (unchanged); RESOURCE-BUDGETS §5 (proposal) |
| During | Sample available RAM every 1 s; **stop below 500 MB** | Agent 1 (unchanged) |
| VRAM | Stop if VRAM is full while the LLM is resident, or if Ollama reports CPU offload unexpectedly | Proposal |
| Time | Each step has a wall-clock cap (below); exceeding it is a result, not a retry | Proposal |
| Retries | **None** automatic. Record and stop | Agent 1 discipline |
| Tablet | Gates and request budgets as in Agent 1's own batch documents; Agent 7 proposes no new endpoint | — |

## 3. Proposed local benchmark sequence (each step is independent; run one at a time)

| Step | What | Commands / means | Measurements | Cap | Touches the tablet? |
|---|---|---|---|---|---|
| **L0 Baseline** | Idle system profile | Task Manager or `Get-Counter '\Memory\Available MBytes'`; `nvidia-smi` | Available RAM with development tools closed and open; idle VRAM; memory slots and channel mode (Task Manager "Slots used"); Node version | 10 min | No |
| **L1 Synthetic calibration** | Agent 7 model suite on the laptop (no device, no model) | `node benchmarks/agent7/run.ts --quick`, then without `--quick`; requires Node 26 and the Agent 7 branch checked out (read-only use) | Per-scenario medians, to compute a cloud → laptop factor | 5 min | No |
| **L2 Listing cost** (within B1, already budgeted) | `GET /documents/` timing | Existing `bridge list` (request budget unchanged) | Request duration; JSON size; notebook count (count only) | B1 budget | Yes (existing B1) |
| **L3 Export profile** (within B2, after promotion) | Export time and size per page | `bridge export` on the designated test notebook | Time to first byte, total time, bytes per page, pages; strokes per page and points per page if strokes are available (for density presets); `ModifiedClient`/version latency after writing (LATENCY stage 0) | B2 budget | Yes (B2) |
| **L4 LLM residency** | qwen2.5:1.5b cold, warm-file-cache and resident | Ollama API on localhost with `num_ctx` 4096, `num_predict` 512, temperature 0.1, synthetic prompts of about 500 / 1,500 / 3,500 tokens (Agent 2's conformance kit prompts) | `load_duration`, `prompt_eval_count/duration`, `eval_count/duration`, `total_duration`; `ollama ps` CPU/GPU split; Ollama working set; VRAM; available RAM; A2 conformance pass rate (≥ 5 runs) | 15 min | No |
| **L5 Memory headroom** | Co-residency check | L4 resident plus the L1 model suite running; then the L6 recognizer (when approved) plus the resident LLM | Minimum available RAM; VRAM peak; any CPU offload | 15 min | No |
| **L6 Recognition** (after approval) | Candidate recognizers | RECOGNITION-FEASIBILITY §5 protocol | Cold start, per-line and per-formula latency, accuracy, **false activations = 0**, peak memory | 30 min per candidate | Uses exported synthetic pages (private) |
| **L7 End to end** (after B3, B4 and recognition) | Three latency scenarios | LATENCY-BUDGET §4 stage timestamps | W-13, W-4, W-5, W-15–W-18 | Per Agent 1 batch | Yes |

**Records:** numbers only (durations, MB, counts, model tag, Ollama version, quantization), stored in `local\`. If the owner decides to share a summary with the cloud agents, only sanitized numbers are shared.

## 4. Expected measurements (provisional, for sanity-checking)

| Quantity | Expected range | Evidence |
|---|---|---|
| Windows idle, development tools closed | 2.5–3.5 GB used | [E] |
| qwen2.5:1.5b VRAM, 4k context | 1.3–1.7 GB | [E] |
| Cold load | 4–10 s | [H] 6.3 s |
| Decode | 70–110 tokens/s on the GPU | [E], [H] 80 |
| Prefill, 1,500 tokens | 0.3–2 s | [E] |
| Laptop vs cloud, CPU-bound model suite | laptop 1–2× faster | [E] (higher single-thread clock) |
| Export | seconds per multi-page notebook | [U] |

## 5. Model residency recommendations (proposal; Ollama configuration needs owner approval)

1. One model loaded at a time: `OLLAMA_MAX_LOADED_MODELS=1`.
2. `OLLAMA_NUM_PARALLEL=1`: each parallel slot allocates its own context.
3. Send `num_ctx: 4096` explicitly per request. Do not rely on version-dependent defaults.
4. `keep_alive`: ≈ 10 min while a study session is active; `0` (unload) when the memory admission check for the recognizer fails; never `-1`.
5. Flash attention and q8_0 KV cache: optional; measure first (the KV cache is already small for this model).
6. `LlmOptions` carries only `maxTokens` and `temperature` [R]. Agent 1's Ollama provider maps them (`num_predict`, `temperature`) and adds the fixed `num_ctx` and `keep_alive`. Exposing `format` (JSON schema) would be an additive contract change: coordinate with Agents 2 and 5.

## 6. Resource scheduling recommendations

- **Sequential stages:** the recognizer is released before LLM inference, unless L5 shows co-residency keeps ≥ 1,000 MB available.
- **Backpressure in `watch`:** no export while a request runs; coalesce changes per notebook; one pending `ANSWER`.
- **Admission and stop checks** at every heavy stage, using the unchanged thresholds.
- **No duplicate processes:** one Ollama server, one recognizer helper, enforced by a lock in the runtime.
- **Thread cap** for the recognizer: ≤ 4 threads.

## 7. Proposed optimizations in Agent 1's area

| # | Proposal | Evidence | Trade-off |
|---|---|---|---|
| A1-P1 | Replace `pageFingerprint`'s concatenated point string with a streaming `node:crypto` SHA-256 over packed coordinates | [M] F1: 1.09 s and 431 MB → ≈ 0.05 s for 20 dense pages; OOM at 60 pages | Fingerprint format changes; the stored baseline needs a one-time reset (no persisted baseline exists yet in production) |
| A1-P2 | Packed typed-array stroke storage internally; page-at-a-time export iteration (additive contract method alongside `exportPages`) | [M] F2: ≈ 106 B → 12 B per point | Contract change: A5 coordination; consumers (A2) adapt |
| A1-P3 | Hash large buffers (PDFs, page images) in Agent 1 with `node:crypto`, not in agent areas (pure-JS ≈ 24–28 MB/s [M]) | F7 | None |
| A1-P4 | Memory admission and stop checks as code, not only as procedure (no code check exists today [R]) | RESOURCE-BUDGETS §5 | Uses `os.freemem()` (Windows "available" semantics should be verified in L0) |
| A1-P5 | Adaptive poll cadence with the 15 s floor unchanged | LATENCY §3 | — |
| A1-P6 | Production `PrivateStore`: avoid full-namespace `keys()` scans on hot paths (index files); fsync per atomic write as planned | A2 and A4 call `keys()` per write [R] | — |

## 8. Risks and trade-offs

- Warm `keep_alive` holds ≈ 0.6 GB RAM and ≈ 1.5 GB VRAM: worse for development coexistence.
- Lower raster resolution or int8 recognizers can reduce accuracy. Change them only after L6 measurement.
- Caching recognition results stores private recognized text: it needs retention, deletion and lock semantics (PERFORMANCE-ARCHITECTURE §3.2), and Agent 6 review.
- Poll cadence below 15 s increases tablet requests. Not proposed.
- Cloud → laptop factors from L1 are approximate and do not cover I/O or GPU.

## 9. Changes requiring approval (none made by Agent 7)

| Change | Approver |
|---|---|
| Any Ollama configuration (environment variables, `keep_alive` policy, KV cache type) | Owner, via Agent 1 |
| Contract additions (`exportPage` iterator, `LlmOptions.format`, page digest in `ChangeEvent`) | Agent 1 (integrator), Agent 5, consumers, owner |
| Code memory checks | Agent 1 |
| Python recognizer helper and dependencies | Owner (Agent 2 proposal) |
| Poll-cadence changes | Agent 1, owner |
| Any threshold change (none proposed) | Agent 1, owner |

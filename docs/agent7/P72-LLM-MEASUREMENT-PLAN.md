# P7.2 Part I: qwen2.5:1.5b measurement plan

> **P7.3 update (resource policy):** the general 1,000 MB start / 500 MB stop thresholds quoted below are **superseded** by the owner's general policy: ≥ 300 MB available before testing, 30 s stability observation, stop below 300 MB or on instability, sequential, one model at a time, no automatic retries, settled paging. A workload must also fit its own declared peak. See [P73-REFRESH-AND-POLICY.md](P73-REFRESH-AND-POLICY.md) §3. The text below is kept as the P7.2 record.

Agent 7, P7.2 checkpoint 5. **Nothing in this document was executed.** No model was downloaded, installed, loaded or called, and no Ollama setting was changed. The plan is for Agent 1 to run on the owner's laptop, **only after the owner authorizes it through ChatGPT**. Agent 7 supplies the protocol and an offline analyzer (`benchmarks/agent7/llm/analyze.ts`).

This plan builds on `LOCAL-MODEL-ANALYSIS.md` (P7.1: KV arithmetic, estimates, levers) and does not repeat it.

## 1. Fixed inputs (as of P7.2)

| Item | Value | Evidence |
|---|---|---|
| Model | qwen2.5:1.5b (Ollama default quantization) | owner report |
| Agent 2 profile `QWEN25_1_5B_PROFILE` | context 4,096, output 512, temperature 0.1, timeout 120 s, 1 repair attempt | [R] A2 `src/ai/budget.ts` at `43cd500` |
| Agent 2 `SMALL_LOCAL_PROFILE` | context 4,096, output 768, temperature 0.2, timeout 180 s, 1 repair attempt | [R] same file |
| Prompt budget | context − output − 64 = 3,520 tokens (qwen profile) | [R] `budget.ts:57` |
| Ollama default window | 2,048 unless `num_ctx` is sent. Agent 2 notes that Agent 1 must send `num_ctx` = 4096 | [R] `budget.ts:32` |
| `LlmOptions` | `maxTokens`, `temperature` only; no `format`, no `num_ctx` field | [R] A2 `src/contracts/llm.ts` |
| Acceptance criteria (unchanged) | W-3 idle with model resident ≥ 3.0 GB available; W-4 available never < 1,000 MB; W-5 VRAM ≤ 3.2 GB; W-8 cold load ≤ 10 s; W-9 warm ≤ 8 s median / ≤ 12 s p95 at about 1,500 prompt and ≤ 512 output tokens; W-10 ≥ 50 tokens/s on the GPU | `PERFORMANCE-ACCEPTANCE-CRITERIA.md` |
| Agent 1 memory rules (unchanged) | start heavy work only at ≥ 1,000 MB available; stop below 500 MB | Agent 1 B1–B2 |

**4,096 is a provisional candidate, not an approved value.** This plan measures it alongside 2,048 (the silent default, which must be ruled out) and 8,192 (cost only). It does **not** recommend a larger context. §5 states the evidence that would be needed.

## 2. Conditions for every session

- **Synthetic prompts only.** Use Agent 2's prompt construction with synthetic questions from Agent 2's or Agent 9's test fixtures. No notebook content, ever.
- **Sequential.** One request at a time, with `OLLAMA_NUM_PARALLEL=1`. If changing that setting is not approved, record its current value instead.
- **Memory rules.** Do not start a run below 1,000 MB available. Abort the session and record the event if available memory falls below 500 MB.
- **Sampling.** Every 250 ms, sample system available memory, Ollama process working set and `nvidia-smi` `memory.used`.
- **Context to record each session.**
  - Versions and hardware: Ollama version, NVIDIA driver, Windows build, power source (AC or battery) and power plan, `ollama show qwen2.5:1.5b` (quantization, parameters), RAM module layout (single or dual channel).
  - **Supervision profile D0–D2** (`P72-AGENT1-INSTRUCTIONS.md` §2): which development and supervision tools are open while Agent 1 supervises. Development-time results must not be reported as application results.
- **Records.** Write one JSON line per run (schema in `analyze.ts`), then run `node benchmarks/agent7/llm/analyze.ts records.jsonl --out=analysis.md`. Submit the analysis and the raw lines through ChatGPT.

## 3. Measurement cells

States:
- **cold**: first request after an OS restart. The model file is not in the OS cache.
- **warm-cache**: first request after an explicit unload (`keep_alive: 0`). The model file is probably still in the OS cache.
- **resident**: the model is already loaded.

At least 5 runs per cell; the analyzer flags any cell with fewer.

| Id | Question it answers | Configuration | Runs | Key outputs | Criterion |
|---|---|---|---|---|---|
| I-1 Cold load | How long until the first token after boot? | `num_ctx` 4096, ≈ 1,500-token prompt, 512 output, state cold | 3–5 (one per restart; may span days) | `load_duration`, `total_duration` | W-8 |
| I-2 Warm-cache load | Cost of reloading after an unload | as I-1, state warm-cache | 5 | `load_duration` | informs the `keep_alive` choice |
| I-3 Warm generation | Typical response time | resident; prompts ≈ 500 / 1,500 / 3,500 tokens × output 128 / 512 | 5 each (30) | total, prefill tokens/s, decode tokens/s | W-9 (1,500/512), W-10 |
| I-4 Context length | Does the configured window hold, and what does it cost? | resident; a 3,500-token prompt with `num_ctx` 2048 / 4096 / 8192 | 5 each | `prompt_eval_count` (truncation: < 3,500 means truncated), VRAM, prefill time | rule out 2,048 truncation; 8,192 is cost data only |
| I-5 Output length | Generation time as output grows | resident, 1,500 prompt; `num_predict` 128 / 256 / 512 / 768 | 5 each | `eval_count`, decode tokens/s, total; how often the cap is hit | W-9 / W-13 budgets |
| I-6 Structured compliance | How often Agent 2's validator accepts the first reply | resident, profile defaults; ≥ 20 synthetic questions × 3 subjects | 60+ | parse ok / repaired / failed; Agent 2 conformance | none set; report rate and 95 % interval |
| I-7 Repair cost | Cost of the repair round-trip | every repaired run from I-6 | as occurs | extra `total_duration` per repair | feeds the "difficult" W-13 budget |
| I-8 Unloading | Is memory returned on unload? | after I-3: `keep_alive: 0`, then sample for 30 s | 5 | ms until VRAM back to the I-10 baseline ± 100 MB; available memory after | W-18 (idle ± 50 MB within 30 s) |
| I-9 Idle with model resident | Memory cost of keeping the model loaded | resident, 10 min idle | 1 × 10 min | available memory, VRAM, Ollama working set | W-3 |
| I-10 Idle without model | Baseline | Ollama running, nothing loaded, 10 min | 1 × 10 min | the same | baseline for I-8 and I-9 |
| I-11 GPU memory | Peak VRAM per configuration | all cells | — | peak `memory.used` | W-5 |
| I-12 CPU fallback | Behaviour when the GPU is unavailable or full | resident on the CPU (per-request option `num_gpu: 0`, if Agent 1 approves it as a measurement-only setting), 1,500 / 512 | 5 | decode tokens/s, total, host RAM | none. Data for the low-memory design; **must not become a silent default** |

Estimated duration: about 60–75 minutes of runs plus 20 minutes of idle sampling, excluding I-1 restarts [E].

## 4. How results feed decisions (each decision has a named owner)

| Decision | Evidence needed | Owner |
|---|---|---|
| Keep the 4,096 context | I-4: `prompt_eval_count` = prompt size at 4096 (no truncation); W-4/W-5/W-9 pass in I-3 | Agent 2 (profile), Agent 1 (sends `num_ctx`) |
| `keep_alive` during a session | I-2 load time vs I-9 idle cost. If I-9 leaves < 3.0 GB available (W-3 fails), use a short `keep_alive` or explicit unload before recognition | Agent 1, owner approval |
| `num_predict` 512 vs 768 | I-5 time per extra 256 tokens; how often 512 truncates replies that Agent 2 needs | Agent 2 |
| Constrained JSON (`format`) | Only if I-6 shows repairs > 10 % [T] **and** Agents 2 and 5 approve an additive `LlmOptions` field. Not part of this plan's runs unless approved | Agent 2, Agent 5 |
| Unload before recognition | I-8 unload time and returned memory vs the recognizer's needs (Agent 8 protocol) | Agent 1 |
| CPU fallback as degraded mode | I-12. If decode < 10 tokens/s [T], prefer the engine-only answer (level 3 of the low-memory strategy), with an explicit user-facing notice (Part M) | Agent 2, Agent 10 for wording |

## 5. What would justify a context larger than 4,096 (not recommended now)

All of these would be required:

1. Representative synthetic requests (Agent 2's prompt builder, Agent 9's fixtures) show that `fitPrompt` drops needed context in more than 10 % of requests [T], **and** Agent 8 or Agent 9 show this measurably lowers answer correctness.
2. I-4 at 8,192 still meets W-4, W-5 and W-9 (prefill grows with the prompt, not the window, but KV memory roughly doubles: about 112 → 224 MB [E]).
3. The L5 co-residency check (`P72-AGENT1-INSTRUCTIONS.md`) still keeps ≥ 1,000 MB available with that window.

None of this evidence exists today, so there is no recommendation.

## 6. Analyzer

`benchmarks/agent7/llm/analyze.ts`:
- **Input:** one JSON line per run, with Ollama's own duration fields in nanoseconds and the memory samples.
- **Output:** per (cell, state):
  - median and p95 total latency; load, prefill and decode rates;
  - minimum available memory and peak VRAM;
  - parse outcomes and conformance rate;
  - number of runs not fully on the GPU.
- **Findings:** listed against the unchanged W-criteria and Agent 1's start and stop rules. Runs not fully on the GPU are reported separately and never counted as W-10 evidence.
- **Tests:** `benchmarks/agent7/test/llm.test.ts` constructs obviously synthetic records to exercise every rule. These are **not** measurements.

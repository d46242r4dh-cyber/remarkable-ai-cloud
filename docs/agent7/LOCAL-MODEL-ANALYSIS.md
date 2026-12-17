# Local AI model analysis (C)

**No model was downloaded, installed or run.** No Ollama configuration was touched. Agent 1 owns local runtime implementation and physical benchmarking. Agent 2 owns prompts and response generation; its `docs/agent2/LOCAL-MODEL.md` already defines the qwen2.5:1.5b profile, and this document does not repeat that work. It adds resource arithmetic, a selection strategy and measurement requirements.

**Model configuration values** (layers, KV heads, head size) come from the publicly documented model configurations as recalled by Agent 7 **and were not re-verified online in this session** [E]. Agent 1 can confirm them with `ollama show <model>` (architecture section) before any decision relies on them.

## 1. The current model: qwen2.5:1.5b

| Property | Value | Evidence |
|---|---|---|
| Parameters | ≈ 1.5 B (≈ 1.3 B excluding embeddings) | [E] |
| Ollama default quantization | Q4_K_M, file ≈ 1 GB | [E]; confirm with `ollama show` |
| Architecture | 28 layers, grouped-query attention with **2 KV heads**, head size 128, hidden size 1536 | [E] |
| Native context | 32k tokens | [E] |
| A2 profile | `num_ctx` 4096 (Agent 1 must send it), 512 output tokens, temperature 0.1, 120 s timeout, 1 repair attempt, compact prompt, 4 sections | [R] A2 `budget.ts` |
| Historical latency | cold ≈ 7.9 s (load ≈ 6.3 s), warm 0.6–2.0 s, ≈ 80 tokens/s | [H], another project, unknown configuration |

### 1.1 KV-cache arithmetic

KV bytes per token = 2 (K and V) × layers × KV heads × head size × 2 bytes (f16).

| Model | Per token | 2k | 4k | 8k | 32k |
|---|---:|---:|---:|---:|---:|
| qwen2.5:0.5b (24 layers, 2 KV, 64) | 12 KB | 24 MB | 48 MB | 96 MB | 384 MB |
| **qwen2.5:1.5b** (28, 2, 128) | **28 KB** | 56 MB | **112 MB** | 224 MB | 896 MB |
| qwen2.5:3b (36, 2, 128) | 36 KB | 72 MB | 144 MB | 288 MB | 1.15 GB |
| qwen2.5:7b (28, 4, 128) | 56 KB | 112 MB | 224 MB | 448 MB | 1.8 GB |
| llama3.2:3b (28, 8, 128) | 112 KB | 224 MB | 448 MB | 896 MB | 3.6 GB |
| gemma2:2b (26, 4, 256) | 104 KB | 208 MB | 416 MB | 832 MB | — (8k native) |
| phi3.5 mini 3.8B (32, 32, 96; no GQA) | 384 KB | 768 MB | **1.5 GB** | 3.0 GB | — |

**Takeaways** [E]:
- Qwen2.5's aggressive grouped-query attention makes its KV cache unusually small. At 4k context the 1.5B model's cache (≈ 112 MB) is negligible next to its weights.
- `num_ctx` matters more for **prefill time** than for memory.
- Models without grouped-query attention (Phi-3.5) or with 8 KV heads (Llama 3.2 3B) pay 4–14× more KV memory, a poor fit for 4 GB.
- A q8_0 KV cache (Ollama with flash attention enabled) halves these numbers. It is an Ollama configuration change, so it needs owner approval and a measurement.
- **Parallel slots multiply KV memory.** `OLLAMA_NUM_PARALLEL` > 1 allocates the context for each slot. Proposal: 1 (R13).

### 1.2 Memory and speed estimates on the laptop

| Configuration | VRAM | Host RAM | Decode speed | Evidence |
|---|---|---|---|---|
| 1.5B Q4_K_M fully on the GPU, 4k context | ≈ 1.3–1.7 GB | ≈ 0.3–0.8 GB | ≈ 70–110 tokens/s | [E]: decode is memory-bandwidth bound. RTX 3050 Laptop ≈ 192 GB/s (128-bit GDDR6) ÷ ≈ 1 GB of weights ≈ 190 tokens/s ceiling; 40–55 % of that is typical in practice. Consistent with the [H] 80 tokens/s |
| 1.5B on the CPU only | 0 | ≈ 1.3–1.8 GB | ≈ 8–25 tokens/s | [E]: DDR4-3200 dual channel ≈ 51 GB/s, **single channel ≈ 25.6 GB/s**. An 8 GB laptop is often a single 8 GB module (single channel) [U]; Agent 1 should check |
| 3B Q4_K_M on the GPU | ≈ 2.3–2.8 GB | ≈ 0.4–0.9 GB | ≈ 40–60 tokens/s | [E] |
| 7B Q4_K_M | > 4 GB, partial offload | 3–5 GB | ≈ 4–10 tokens/s | [E]. **Not recommended** |

**Prefill** (prompt evaluation) on the GPU for 1.5B: probably several hundred to a few thousand tokens per second [E], so a 1,500-token prompt costs ≈ 0.3–2 s. Unmeasured.

**Cold start:**
- [H] load ≈ 6.3 s. Most of it is reading ≈ 1 GB from disk and initializing CUDA.
- The second load is usually faster thanks to the OS file cache [E]; on 8 GB the cache gets evicted under pressure.
- Measure cold, warm-file-cache and resident separately (handoff L4).

### 1.3 Suitability for the intended workload

| Task | Suitable? | Notes |
|---|---|---|
| General text explanation (short, guided by verified engine results) | **Yes, as the default** | Engine-first architecture: the LLM explains and never produces an unchecked number (SPECIFICATION §6) |
| Structured output (JSON sections) | **Conditionally** | Small models drift from JSON. A2 has a repair attempt and a prose fallback [R]. **Constrained decoding** (Ollama `format` with a JSON schema) would likely improve validity and save the repair round-trip (a whole extra generation), but `LlmOptions` has no `format` field: an additive contract change (owners A2, A1) |
| Subject classification | Prefer deterministic first | A2 already has a keyword classifier (`context/subject.ts`). If an LLM is needed, use the **same resident 1.5B** with a constrained single-label output. Not a second model (swap cost) |
| Context interpretation | Deterministic plus 1.5B | — |
| Multi-step scientific reasoning | **Weak** | Arithmetic and multi-step derivations are unreliable at 1.5B [E]. Use engines (A3) for all values. Hard conceptual questions may need the 3B tier, or cloud with per-request approval (already the spec) |
| Hint-only and tutoring discipline | Weak to moderate | Over-answering is a known small-model failure (A2 LOCAL-MODEL.md). Keep A4's answer-leak guard |
| **Handwriting recognition** | **No** | qwen2.5:1.5b is **text-only**. It cannot read images or strokes |
| **Mathematical notation recognition** | **No** | Needs a specialized recognizer; see RECOGNITION-FEASIBILITY.md |

## 2. Model-selection strategy (proposal)

1. **One resident text model for every text task** (classification, interpretation, explanation, structured output). Using several small text models means swapping, and each swap costs a cold start (≈ 6 s [H]) and memory churn.
2. **Tiers configured by the owner, never automatic escalation to the cloud:**

   | Tier | Model | When |
   |---|---|---|
   | T0 | Deterministic engines only | Always first. Low-memory fallback (LOW-MEMORY-STRATEGY §3, level 3) |
   | T1 (default) | qwen2.5:1.5b, 4k context, ≤ 512 output tokens | Every explanation |
   | T2 (optional) | qwen2.5:3b, 4k context | Only if the conformance pass rate of T1 is unacceptable **and** L5 measurements show it fits with ≥ 1,000 MB spare RAM and acceptable latency. Check the model licence: Qwen2.5-3B is distributed under a different licence from the Apache-2.0 sizes [E] |
   | T3 | Cloud | Disabled. Per-request owner approval only (SPECIFICATION §6). Never a silent fallback |

3. **Separate vision or recognition models** are recognition components, not LLM tiers. They run sequentially with the text model (LOW-MEMORY-STRATEGY R7).
4. **A math-specialized small model** (for example a 1.5B math-tuned variant) is not recommended as a second resident model. It could replace T1 only if evaluation shows better explanations without worse general and biology answers. Engines already cover the numbers.

## 3. Optimization levers (each needs measurement; Agent 1 and Agent 2 decide)

| Lever | Expected effect | Risk | Owner |
|---|---|---|---|
| Keep `num_ctx` 4096 (do not rely on the Ollama default, which varies by version) | Predictable memory and prefill | Long contexts are truncated (A2 `fitPrompt` already handles this) | A1 sends it, A2 sets the budget |
| `num_predict` ≤ 512 (A2: 512) | Bounds generation time: ≈ 5–7 s at 80 tokens/s [E] | Truncated explanations; A2 validates | A2 |
| Byte-stable system prompt placed first | Ollama prefix-cache reuse while resident, so faster prefill on the next request [E] | None | A2 |
| `keep_alive` bounded (for example 10 min during a session) | Avoids repeated 6 s cold starts | Holds ≈ 0.6 GB RAM and 1.5 GB VRAM | A1 (owner approval) |
| Explicit unload (`keep_alive: 0`) before recognition, if memory is short | Frees memory | Next request is cold | A1 |
| `OLLAMA_NUM_PARALLEL=1`, `OLLAMA_MAX_LOADED_MODELS=1` | No duplicated KV, no second model | None for a single-user tool | A1 (owner approval) |
| Flash attention plus q8_0 KV cache | Halves the (already small) KV | Minor quality risk; version-dependent | A1 (owner approval) |
| JSON-schema constrained decoding | Fewer malformed replies, fewer repair round-trips | Contract change (`LlmOptions.format?`) | A2 + A1 + A5 |
| Temperature 0.1 (A2) | Determinism, better JSON | Repetitive wording | A2 |

## 4. Required physical measurements (handoff L4–L5)

For each configuration, record:
- `load_duration`, `prompt_eval_count`, `prompt_eval_duration`, `eval_count`, `eval_duration`, `total_duration` (Ollama response fields);
- `ollama ps` (GPU/CPU split);
- peak working set of the Ollama process;
- system available memory before, during and after;
- VRAM used (from `nvidia-smi`);
- the A2 conformance pass rate (≥ 5 runs).

Repeat for cold, warm-file-cache and resident states, and for prompt sizes of about 500, 1,500 and 3,500 tokens.

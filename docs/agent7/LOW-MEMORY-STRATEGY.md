# Low-memory execution strategy (B)

**Target:** ≈ 8 GB installed, ≈ 7.7 GB usable, 4 GB VRAM, Windows 11. **Principle:** already in ARCHITECTURE §2.4, "one step at a time, one request at a time, one AI model at a time". This document turns it into concrete rules. These are proposals; Agent 1 implements the runtime and Agent 2 the pipeline orchestration.

## 1. Rules

| # | Rule | Why | Owner |
|---|---|---|---|
| R1 | **Sequential pipeline**, one active request (the mutex already exists, A2 [R]) | Peak = max(stage), not sum(stage) | A2 (mutex), A1 (watch loop) |
| R2 | **Bounded queue**: at most **1 pending change batch per notebook**, coalesced. Newer metadata replaces an older pending entry. At most **1 pending `ANSWER`** waiting behind the running one. Excess is not dropped silently: it is re-detected on the next poll, because the ledger makes it idempotent | No unbounded growth while a slow model runs | A1, A2 |
| R3 | **Backpressure:** the poller does not export a notebook while a request is running. It records "dirty" and checks again after completion | Export and recognition never overlap with inference | A1 |
| R4 | **Lazy initialization:** no model, recognizer or large table is loaded until the first request that needs it. The biology index is built on the first biology request | Idle stays at ≈ 3.1 GB [E] | all |
| R5 | **Streaming and per-page processing:** export streamed to disk (exists [R]); pages parsed and fingerprinted one at a time; at most one exported notebook in memory, as packed typed arrays | F1/F2: 60 dense pages exceeded a 512 MB heap [M] | A1 |
| R6 | **Bounded image buffers:** one reused raster buffer per request, at most 8 MPx (A2 cap [R]), regions not pages | 0.3 ms and 1 MB vs 7.5–12 ms and 2.6–10.5 MB per page [M] | A2 |
| R7 | **Temporary resource release:** the recognizer helper process exits (or unloads its model) **before** LLM inference starts. Buffers are dropped after composition | Recognition and inference never co-reside unless measured safe | A1 (process control), A2 (orchestration) |
| R8 | **Model residency:** one Ollama model at a time. Keep it warm for a bounded idle period (proposal: `keep_alive` 10 min during an active study session, then unload). Never `-1` (forever) on 8 GB | Cold start ≈ 6.3 s [H] vs memory held. See §2 | A1 |
| R9 | **Context truncation:** keep A2's profile (`num_ctx` 4096, input budget 3,520 tokens, 24 context blocks, 2 history turns [R]). Never raise `num_ctx` for the 1.5B model without measuring | KV ≈ 28 KB per token: 4k ≈ 115 MB, 32k ≈ 0.9 GB [E] | A2 (prompt), A1 (request options) |
| R10 | **Cancellation:** every stage honours `AbortSignal`. **Synchronous engines must check a deadline** (A3 gap [M]). Ollama requests are aborted by closing the HTTP request; the recognizer helper is killed on abort | A 100 ms abort currently does not interrupt a 2.1 s A3 computation [M] | A1, A2, A3 |
| R11 | **Memory-aware scheduling:** the admission and stop checks of RESOURCE-BUDGETS §5 (≥ 1,000 MB to start a heavy stage, cancel below 500 MB) | Preserves Agent 1's thresholds | A1 |
| R12 | **Controlled concurrency:** no worker pools; `--test-concurrency=1` already. At most one Node worker thread for isolating A3 work, if adopted | 4C/8T CPU, but RAM is the constraint | A1, A5 |
| R13 | **No duplicate model processes:** one Ollama server; `OLLAMA_MAX_LOADED_MODELS=1` and `OLLAMA_NUM_PARALLEL=1` proposed. Parallel slots multiply KV memory. Never a second `ollama serve` or a second recognizer helper. Lock file or mutex in Agent 1's runtime | Duplicate model loads are the fastest path to OOM | A1 (needs owner approval: it is Ollama configuration) |
| R14 | **Graceful degradation** (§3) | Fail closed, never thrash | A1, A2 |

## 2. Sequential vs simultaneous: when

| Operation pair | Recommendation |
|---|---|
| Export and recognition | Sequential per page. Pipelining is pointless: export is tablet-bound and recognition is CPU-bound, with little to gain |
| Recognition and LLM inference | **Sequential, recognizer released first** (R7), unless physical measurement shows both fit with ≥ 1,000 MB to spare (Plan C in RESOURCE-BUDGETS §4) |
| LLM inference and scientific engines | Engines run **before** the LLM (they produce verified values for the prompt). Sequential; engines are ms |
| PDF composition and upload | Sequential (validate, then upload; journal state between) |
| Change polling and an active request | Polling continues at metadata level only (listing ≤ ms); no export during a request (R3) |
| Development tools and acceptance runs | Do not overlap. **Acceptance measurements run with development tools closed.** During development, one coding agent and one heavy operation (owner rule) |
| Two `ANSWER` commands | Strictly sequential (mutex), each with its own ledger key and authorization |

## 3. Graceful degradation ladder (proposal)

The ladder is entered when an admission check fails. It always preserves activation, lock, exam-lock, ledger, privacy and fail-closed rules: **degradation never skips a check**.

| Level | Trigger | Behaviour |
|---|---|---|
| 0 Normal | Admission passes | Full pipeline |
| 1 Unload idle model | Available below estimate + 1,000 MB before recognition | Ask Ollama to unload (`keep_alive: 0`), then retry the admission check once |
| 2 CPU / smaller tier | GPU memory unavailable or CUDA OOM reported | Use the CPU path or a smaller model tier, **only if the owner configured that tier**; label the response with the model used |
| 3 Deterministic-only answer | The LLM cannot be admitted | Where an engine fully solves the question, deliver the verified engine result with a notice "explanation unavailable (low memory)". This is an answer to an authorized `ANSWER`, not a bypass |
| 4 Defer | Nothing can be admitted | Keep the journal entry in `detected` (no ledger completion), report on the PC, retry on the next idle check. Never more than one response per command |
| 5 Stop | Available memory below 500 MB at any point | Cancel the running stage, release buffers and helpers, fail closed |

Level 3 is a product decision: it changes what the user receives. It needs approval from Agent 2 (response lifecycle) and the owner.

## 4. Model loading and unloading sequence (one `ANSWER`)

1. Admission check (recognizer estimate + 1,000 MB).
2. Start the recognizer (or reuse it if warm and within budget).
3. Recognize the changed region and context.
4. Release the recognizer (exit, or unload its model).
5. Run the engines.
6. Admission check (LLM estimate + 1,000 MB), unless the LLM is already resident.
7. Inference with `num_ctx` 4096 and `num_predict` ≤ 512 (A2 profile).
8. Composition.
9. Upload.
10. Start the `keep_alive` idle timer.

## 5. What must not change

- Agent 1's thresholds: ≥ 1,000 MB to start, stop below 500 MB.
- Lock precedence, fail-closed activation, the one-response ledger and exam lock.
- Learning memory off by default, with zero writes when off.
- Cloud AI disabled.

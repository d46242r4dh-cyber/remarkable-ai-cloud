# Resource budgets (A): RAM and VRAM per operating mode

**Status: provisional.** Except where marked [M], every number is an estimate [E] that must be replaced by laptop measurements (handoff steps L0–L6). Cloud [M] numbers are only the Node.js share.

## 1. Fixed assumptions

| Item | Value | Evidence |
|---|---|---|
| Installed / usable RAM | 8 GB / ≈ 7.7 GB | Owner report |
| Dedicated VRAM | 4 GB (RTX 3050 Laptop) | Owner report |
| Windows 11 + background services, idle | **≈ 3.0 GB** (range 2.5–3.5) | [E]. Measure (L0) |
| Desktop / compositor VRAM | ≈ 0.2–0.5 GB | [E] |
| Development tools open (VS Code + Claude Code, no browser) | ≈ 1.0–2.0 GB | [E]; [H] memory pressure observed |
| Agent 1 safety thresholds (unchanged) | **Start ≥ 1,000 MB available; stop below 500 MB** | `docs/B1-B2-DEVICE-BATCH.md` §1.2 on the A1 branch |
| Usable application budget (7.7 − 3.0 Windows − 1.0 start reserve) | **≈ 3.7 GB** with development tools closed; **≈ 1.7–2.7 GB** with them open | Derived [E] |

## 2. Component estimates

| Component | Host RAM | VRAM | Evidence |
|---|---|---|---|
| Bridge Node process, idle / listing | 60–90 MB | 0 | [M] cloud baseline about 72–75 MB; [E] Windows |
| Bridge, processing one notebook (packed strokes, one page at a time) | + 20–60 MB | 0 | [E] from [M] F2 (0.76 MB per dense page packed) |
| Bridge, processing one notebook (current object form, all pages in memory) | + 6.7 MB per dense page; **20 pages ≈ +140 MB; 60 pages ≈ +400 MB** | 0 | [M] F2 |
| Bridge, change detection with string fingerprints (current A1 core) | + ≈ 0.9 MB per dense page per export held, plus heavy GC churn; 20 pages peaked at 431 MB RSS | 0 | [M] F1 |
| Ollama server, no model loaded | ≈ 30–80 MB | 0 | [E] |
| qwen2.5:1.5b Q4_K_M, fully GPU-resident, `num_ctx` 4096 | ≈ 0.3–0.8 GB (CUDA runtime, host buffers) | **≈ 1.3–1.7 GB** (weights ≈ 0.95–1.0 GB, KV ≈ 0.11 GB, compute ≈ 0.2–0.4 GB) | [E] from model configuration (LOCAL-MODEL-ANALYSIS §2) |
| qwen2.5:1.5b on CPU only | ≈ 1.3–1.8 GB | 0 | [E] |
| Specialized handwriting recognizer on CPU (TrOCR-base class, ONNX or PyTorch, Python helper) | ≈ 0.6–2.0 GB (runtime dominates) | 0 | [E]; Agent 2 docs estimate < 2 GB |
| Same recognizer on GPU | ≈ 0.5–1.0 GB | ≈ 0.6–1.2 GB (separate CUDA context) | [E] |
| Small vision-language model (≈ 2–4 B parameters, Q4) | ≈ 0.5–1 GB host | ≈ 2.5–3.5 GB (does not co-reside with the LLM) | [E] |
| Scientific engines | < 50 MB | 0 | [M] peak RSS ≈ 92–132 MB including the 75 MB baseline |
| Adaptive learning (records ≤ 4 MB) | < 30 MB | 0 | [M] |
| PDF generation (≤ 4 MB output) | < 20 MB | 0 | [M] |

## 3. Budgets per mode (with development tools closed)

Totals include Windows at about 3.0 GB. "Headroom" = 7.7 GB − total. The Agent 1 rule requires that available memory never fall below 500 MB, and that a heavy operation start only when ≥ 1,000 MB is available.

| Mode | Bridge | Ollama | Recognizer | **Total RAM** | **Headroom** | **VRAM** | Status |
|---|---|---|---|---|---|---|---|
| Idle (model unloaded) | 0.08 | 0.05 | — | **≈ 3.1 GB** | ≈ 4.6 GB | ≈ 0.3 GB | [E] |
| Idle (model kept resident) | 0.08 | 0.6 | — | **≈ 3.7 GB** | ≈ 4.0 GB | ≈ 1.8 GB | [E] |
| Notebook discovery (listing) | 0.09 | idle state | — | as idle | as idle | as idle | [E]; [M] listing cost ≤ 3.4 ms at 10k |
| Recognition only (CPU recognizer, LLM unloaded) | 0.15 | 0.05 | 1.5 | **≈ 4.7 GB** | ≈ 3.0 GB | ≈ 0.3 GB | [E] |
| Recognition with the LLM kept resident | 0.15 | 0.6 | 1.5 | **≈ 5.3 GB** | ≈ 2.4 GB | ≈ 1.8 GB | [E] |
| AI inference (GPU, recognizer exited) | 0.12 | 0.6 | — | **≈ 3.7 GB** | ≈ 4.0 GB | ≈ 1.8 GB | [E] |
| AI inference (CPU fallback) | 0.12 | 1.7 | — | **≈ 4.8 GB** | ≈ 2.9 GB | ≈ 0.3 GB | [E] |
| Scientific computation | + < 0.05 | — | — | as inference | — | — | [M] |
| PDF generation | + < 0.02 | — | — | as inference | — | — | [M] |
| **End-to-end, sequential stages (recommended)** | ≤ 0.2 | 0.6 | 1.5, exits before inference | **peak ≈ 5.3 GB** | **≈ 2.4 GB** | ≤ 1.8 GB | [E] |
| End-to-end with development tools open | as above | | | **peak ≈ 6.3–7.3 GB** | **≈ 0.4–1.4 GB** | | [E]. **At or below the 500 MB stop line**: not an acceptable runtime configuration |
| Anti-pattern: VLM recognizer + LLM + development tools | | | | > 8 GB | negative | > 4 GB | Paging, OOM, GPU offload to CPU |

## 4. VRAM plan (4 GB)

| Plan | Contents | Estimated VRAM | Verdict |
|---|---|---|---|
| A (recommended) | qwen2.5:1.5b resident on the GPU; recognizer on the CPU | 1.3–1.7 GB plus desktop | Fits, with ≈ 2 GB spare [E] |
| B | qwen2.5:3b (Q4_K_M) resident; recognizer on the CPU | ≈ 2.3–2.8 GB plus desktop | Fits, if quality needs it [E] |
| C | 1.5B LLM plus a GPU recognizer (TrOCR-class) | ≈ 2.2–3.0 GB plus desktop | Possible but tight; two CUDA contexts [E]. Measure before adopting |
| D | 7B-class LLM | weights alone ≈ 4.4–4.7 GB | **Does not fit**: partial CPU offload, high RAM use, slow. Not recommended on this laptop |
| E | VLM recognizer and LLM at the same time | > 4 GB | **Never.** Sequential only, with explicit unload |

## 5. Budget enforcement (proposal; Agent 1 owns the implementation)

- **Admission check** before each heavy stage (recognizer start, model load):
  - require available RAM ≥ component estimate + **1,000 MB**, the existing Agent 1 start threshold;
  - otherwise degrade (§ LOW-MEMORY-STRATEGY 3) or refuse with a clear message.
- **Stop check** between stages and on a timer during long stages:
  - if available RAM < **500 MB** (the existing Agent 1 stop threshold), cancel the stage, release resources and fail closed. No answer is better than a corrupted state.
- **Neither threshold is relaxed.** A future proposal to tighten or calibrate them belongs to Agent 1 and the owner.

# Recognition performance and hardware feasibility (RH)

Agent 7, 2026-12-15. Builds on P7.3 (accepted at `1447ae0`).

**Scope:**
- Hardware feasibility and resource performance only.
- Agent 8 owns recognition accuracy and model selection; nothing here chooses a model.
- Synthetic data only. No tablet, no model download or execution, no Windows API, no new dependency, no laptop change.

**Labels:**

| Label | Meaning |
|---|---|
| [R] | measured by another agent on the owner's laptop (cited) |
| [M] | measured by Agent 7 in the Linux cloud container (Node 22): **not** laptop evidence |
| [P] | published figure |
| [E] | Agent 7 estimate from parameters and typical runtime overheads |
| [U] | unknown |

**Every [E] must be confirmed by the Windows tests in §8.**

**Model** (pure; it runs nothing):
- `benchmarks/agent7/recognition/feasibility.ts`, tested in `test/feasibility.test.ts`.
- Run `node benchmarks/agent7/recognition/feasibility.ts` to print the table in §3.

## 1. Branch refresh (fetched 2026-12-15T19:05Z)

| Agent | Head | What matters for performance |
|---|---|---|
| 1 | **`8c838ea`** (confirmed); `8cc92cc` is docs only | E3b Windows ink adapter (`src/recognition/inkRecognition.ts`); E3c real run; E3c-R skeleton reconstruction and writing order (`src/extraction/skeleton.ts`). Real accuracy is at most 44.4%; native strokes (E3e) are next |
| 2 | `109d12a` | PDF read-back of drawn text (security check S6-E07g/h) in `render.ts`. **This is a new PDF regression (§6.3)**. Ollama transport: loopback only, `/api/chat` and `/api/generate` only, non-streaming, mandatory timeout, 1 MB request and 2 MB response limits |
| 3 | `bdbf998` | Physics conditions and closures. The engine abort path is unchanged, so F-1 remains |
| 5 | `4a39405` | Owner decision register; I8 lock fixes. No runtime cost found |
| 6 | `9fa979a` | Verification. Records the E3b activation blocker |
| 8 | `ee909b9` | Model research (`MODEL-RESEARCH.md`, `MODEL-SELECTION-MATRIX.md`, `research/agent8/MODEL-FEASIBILITY-R84.md`). Resource guard refuses unmeasured paging |

**Outdated resource assumptions found:**
1. **The available-memory range.**
   - P7.3 used 0.6–0.9 GB. The owner now reports 700–1,200 MB, and Agent 1 saw 689–1,700 MB [R].
   - The model in this document uses 700 / 950 / 1,200 MB.
   - The 300 MB floor and the W-3 (3.0 GB) and W-4 (1,000 MB) targets are unchanged. W-3 still cannot be met.
2. **Recognizer memory.**
   - Agent 8's matrix lists Windows ink as "unmeasured (100–200 MB)". Agent 1 has since **measured 182–187 MB** peak working set [R].
   - The old P7.2/P7.3 recognizer assumption (ink adapter + helper process ≈ 20 MiB per page + model [U]) is superseded for the Windows ink path.
3. **Where the extraction cost goes.**
   - P7.3 found ink analysis at 3 s per dense page.
   - With native pen strokes, the reconstruction stage, which is 93–98% of extraction time (§6.1), **disappears**.
   - The cost model for the real path must change, not just its numbers.
4. **Node version.** The owner runs Node 26; every Agent 7 [M] figure is Node 22. Node 26 has not been verified (§8, V-0).
5. **Ollama residency.** No branch sets `keep_alive`. Ollama keeps a model loaded for 5 minutes by default, and by default can hold several models at once.
   - Agent 2's transport forbids model-management paths and does not allow `/api/ps`. Nothing can therefore confirm that only one model is resident.
   - Previous plans assumed "one model at a time" without a mechanism that enforces it.

## 2. Memory budget on the current laptop

**Usable headroom for one recognizer or model process** = lowest available reading − 300 MB floor − bridge transient (≈ 50 MB [M]: one page raster ≈ 17.5 MiB, plus an engine hand-off of up to 1 MB, plus margin).

| Available reading | Headroom for one model process |
|---|---|
| 700 MB (low) | **350 MB** |
| 950 MB (mid) | **600 MB** |
| 1,200 MB (high) | **850 MB** |

**VRAM:** 4,096 MB installed. Usable is estimated at 3,300–3,700 MB [E], after the driver/WDDM reserve; it depends on whether the display runs on the integrated GPU [U].

**Installed is not available.** 7.9 GB installed means nothing here: about 6.7–7.2 GB is already used by Windows and development tools [R, derived].

## 3. Recognition architectures: file size vs peak runtime memory

Per unit = one text line, formula or region once loaded. Host = RAM of the model's own process. With a GPU, host is the CPU-side part only.

| Architecture | File on disk | Peak host RAM | Peak VRAM | Per unit | Start / load | 700 | 950 | 1,200 MB | Evidence |
|---|---:|---:|---:|---:|---:|:---:|:---:|:---:|---|
| **Windows ink on pen strokes** (CPU) | OS | **182–187 MB** | 0 | **11–19 ms** per job | **0.5–1.1 s** per process | **fits** | **fits** | **fits** | [R] |
| Windows OCR on images (CPU) | OS | 239–458 MB | 0 | 50–400 ms | 0.5–1.1 s | marginal | fits | fits | [R]; accuracy 0–3.7% on real handwriting |
| TrOCR-small, ONNX int8, CPU | 60–80 MB | 220–380 MB | 0 | 0.15–0.5 s | 1–3 s | marginal | fits | fits | [E] |
| TrOCR-small, ONNX fp32, CPU | 240–260 MB | 420–620 MB | 0 | 0.25–0.8 s | 1.5–4 s | exceeds | marginal | fits | [E] |
| TrOCR-small, PyTorch CUDA (GPU) | 240–260 MB | **900–1,600 MB** | 350–700 MB | 40–150 ms | 5–15 s | exceeds | exceeds | exceeds | [E] |
| TrOCR-base, ONNX int8, CPU | 330–360 MB | 550–850 MB | 0 | 0.5–1.8 s | 2–5 s | exceeds | marginal | fits | [E] |
| TrOCR-base, ONNX fp32, CPU | 1.3–1.4 GB | 1.5–1.9 GB | 0 | 1–3 s | 3–8 s | exceeds | exceeds | exceeds | [E] |
| Maths: small HMER (BTTR/CoMER/TAMER class), CPU | 25–80 MB | 200–450 MB | 0 | 0.2–1.5 s | 1–4 s | marginal | fits | fits | [E]; Agent 8 found weights and licence problems |
| Maths: ViT HMER (TexTeller class), ONNX int8 | 300–350 MB | 500–900 MB | 0 | 0.5–2.5 s | 2–6 s | exceeds | marginal | marginal | [E]; size [U] |
| Small VLM, 2 B class Q4 (Qwen3-VL-2B; Uni-MuMER base), Ollama GPU | 1.5–2.3 GB | 450–900 MB | 2.2–3.2 GB | 1.5–6 s | 4–12 s | exceeds | marginal | marginal | [E] |
| Small VLM, 2 B class Q4, CPU only | 1.5–2.3 GB | 2.2–3.2 GB | 0 | 10–40 s | 4–12 s | exceeds | exceeds | exceeds | [E] |
| moondream-class 1.9 B Q4, Ollama GPU | 1.6–1.8 GB | 450–900 MB | 2.0–2.8 GB | 1.5–5 s | 4–10 s | exceeds | marginal | marginal | [E]; no handwriting evidence |
| VLM 3–4 B class Q4, Ollama GPU | 3.0–3.6 GB | 0.5–1.0 GB (+1–2 GB if partly offloaded) | 3.5–4.8 GB | 2–8 s | 6–15 s | exceeds | marginal | marginal (VRAM) | [E] |
| VLM 7–8 B class Q4 | 5–6.5 GB | 2.5–4.5 GB | 3.3–3.7 GB | 8–40 s | 10–30 s | exceeds | exceeds | exceeds | [E] |
| **qwen2.5:1.5b chat (installed)**, Ollama GPU, 4k context | 0.95–1.0 GB | 300–800 MB | 1.3–1.9 GB | 2–7 s per answer | 3–10 s | marginal | marginal | fits | [E] (P7.3 L4 declares 900 MB host) |
| qwen2.5:1.5b, CPU only | 0.95–1.0 GB | 1.3–1.8 GB | 0 | 8–30 s | 3–10 s | exceeds | exceeds | exceeds | [E] |

**Reading the table:**
- **"Fits"** means 300 + host(high) + 50 ≤ the reading. **"Marginal"** means only the low estimate fits, so it must be measured before any approval. **"Exceeds"** means even the low estimate does not fit.
- **File size is not runtime memory.**
  - A 62 MB int8 TrOCR-small file needs about 220–380 MB of process memory.
  - A 1.5–2.3 GB VLM file needs 2.2–3.2 GB if run on the CPU.
- **CPU-only versus GPU.**
  - On this laptop the GPU saves *host* RAM only through Ollama/llama.cpp, whose runner holds little besides the CUDA context.
  - Through Python + PyTorch, the GPU path needs **more** host RAM (0.9–1.6 GB) than ONNX on the CPU (0.2–0.4 GB). The CUDA libraries and context alone are about 0.8–1.3 GB.
  - So for small specialist models, **ONNX on the CPU is the low-memory choice**. For VLMs and the chat model, **Ollama on the GPU** is the only option that fits.
- **All model options except Windows ink need a download.** Everything outside Ollama also needs a new runtime (ONNX Runtime, Python/PyTorch, Paddle or vLLM). Both need separate owner approval.

## 4. Can the pipeline run sequentially? Yes, on the current laptop, if each stage runs alone

Notebook extraction → handwriting recognition → mathematical interpretation → local AI reasoning → PDF generation.

| # | Stage | Process | Peak host | VRAM | Time per page (or request) | Releases memory by |
|---|---|---|---:|---:|---|---|
| 0 | Preflight: 30 s window, paging measured (PIR-1) | bridge | — | — | 30 s once per run | — |
| 1 | Extraction from native strokes (E3e) | bridge (Node) | ≈ 80–110 MB RSS [R] | 0 | `.rm` parse [U]; planning ≤ 9 ms [M] | page dropped after hand-off |
| 1′ | Extraction from PDF (fallback) | bridge | as above + ≤ 27 MB heap per dense page [M] | 0 | 110–620 ms per corpus page; **2.9–3.5 s per dense page** [M]. Real page: 103 ms [R] | as above |
| 2 | Recognition: Windows ink, **one process per document**, not per page | PowerShell | 182–187 MB [R] | 0 | 11–19 ms per job [R] + 0.5–1.1 s start once | process exits |
| 2b | Maths fallback, only for low-confidence maths regions, and only if approved | one model process | 200–900 MB [E] | 0 (ONNX) | 0.2–2.5 s per formula [E] | process exits |
| 3 | Mathematical interpretation (Agent 3 engines, in the bridge) | bridge / worker thread | small | 0 | ≈ 1 ms median; up to 2 s worst (F-1) [M] | worker terminate 3–12 ms [M] |
| 4 | Local AI reasoning: qwen2.5:1.5b on the GPU | Ollama runner | 300–800 MB [E] | 1.3–1.9 GB [E] | 2–7 s warm; plus 3–10 s cold load [E] | **unload explicitly (`keep_alive: 0`)** |
| 5 | PDF composition | bridge | small | 0 | 3–30 ms; **72–128 ms at the 400-item maximum** [M] (§6.3) | — |

**Answers to the evaluation questions:**
- **Peak at any moment:** the heaviest single stage. With Windows ink it is stage 4 (the chat model), so the run needs **300 + 800 + 50 = 1,150 MB available**. That holds only near the top of today's 700–1,200 MB range.
- **Without stage 4 (the Level 3 deterministic fallback, pending owner decision K-D1):** the peak is stage 2, and the run needs **≈ 540 MB**. That holds across the whole range.
- **Loading and unloading:**
  - The recognizer process is started per document and exits; the OS reclaims everything.
  - An Ollama model stays loaded for 5 minutes unless the request sets `keep_alive: 0`, or an empty generate request with `keep_alive: 0` unloads it.
  - **Today no code does either.** After an answer, the chat model holds 0.3–0.8 GB of host RAM and 1.3–1.9 GB of VRAM for 5 minutes, so a following recognition run may be refused by the 300 MB floor.
- **Sequential CPU and GPU work:** recognition (CPU) and the chat model (GPU) never overlap. GPU work does not free host RAM by itself: the runner's host side counts against the floor.
- **Temporary memory:**
  - Per page ≈ 17.5 MiB of raster, only on image paths.
  - Engine hand-off JSON: 25–147 KB per corpus page, but **1.0 MB per dense page** (240 jobs, 75,000 points) [M].
  - `wordFallback` sends multi-word runs twice (whole run plus each word), roughly doubling this payload.
- **GPU memory:** only stage 4 uses it (1.3–1.9 GB [E]). A 2 B VLM (2.2–3.2 GB) and the chat model **cannot co-reside** in 3.3–3.7 GB usable VRAM; the model tests this.
- **Model-switching overhead:**
  - Every switch is a cold load: VLM unload, then chat-model load, 3–12 s each [E].
  - On this laptop the Windows file cache cannot keep a 1–2 GB model file at 700–1,200 MB available. A "warm start" exists **only while a model stays resident**, and residency costs the memory the next stage needs.
  - Therefore: **at most one model per request**, and recognition models are not used for every page.
- **Cold vs warm:**

| Item | Cold | Warm |
|---|---|---|
| Windows ink | 0.5–1.1 s process start [R] | 11–19 ms per job |
| qwen2.5:1.5b | 3–10 s load [E] ([H] 6.3 s on other hardware) | 2–7 s per answer [E] |

- **Cancellation and memory recovery:**

| Component | How to cancel | When memory comes back |
|---|---|---|
| Recognizer process | kill it | immediately (OS) |
| Engine worker | terminate: 3–12 ms [M] | immediately |
| In-process engine | engines ignore abort (F-1): up to 2 s [M] | when the solve finishes |
| Ollama request | abort stops generation, but **the model stays loaded until `keep_alive` expires** | only after an explicit unload; aborting is not enough |

## 5. Hardware upgrade comparison

**Assumptions [E]:**
- The owner's other software keeps using what it uses today, 6.7–7.2 GB; extra RAM becomes available.
- **RAM upgrades do not change the 4 GB of VRAM.**

| Installed RAM | Available for the app [E] | Recognition | Local AI | Assessment |
|---|---|---|---|---|
| **8 GB (today)** | 0.7–1.2 GB | Windows ink fits. Small ONNX models (TrOCR-small int8, small HMER) are marginal-to-fits. Every other model is marginal or exceeds. | qwen2.5:1.5b on the GPU fits only at the top of the range. Recognition model and chat model can **never** co-reside. | **Workable for the Windows-ink path with one model per request**; model fallbacks are marginal |
| **16 GB** | ≈ 9–10 GB | Every candidate in §3 fits on RAM; a 2 B VLM on the GPU and TrOCR-base on the CPU become comfortable. A recognizer and the chat model can co-reside in RAM. VRAM still limits VLMs to the 2 B class. | qwen2.5:1.5b with headroom. 3 B–7 B chat models only by partial offload (slow, 8–30 s). | **The material upgrade.** It removes the 300 MB-floor risk and permits a maths model next to the chat model |
| **32 GB** | ≈ 25 GB | Same models as 16 GB. CPU-only 7 B VLMs become possible, but at 10–40 s per region they are too slow to be useful. | Larger CPU-offloaded models, still slow | Little additional benefit for this application |
| **64 GB** | ≈ 58 GB | No change over 32 GB | No change | Not justified |

**What would materially improve capability:**
1. **RAM to 16 GB**, only if native strokes + Windows ink fail the 90% target (especially maths) and a model fallback is approved.
   - If the laptop has one 8 GB module and a free slot, a second matching module also gives **dual-channel** memory, about 2× bandwidth for CPU inference.
   - The slot layout is [U]: the owner can read it in Task Manager → Performance → Memory ("Slots used"), which changes no setting.
2. **More VRAM** would require a different GPU or machine; a laptop GPU cannot be upgraded. It only matters for VLMs above 2 B, which Agent 8 has not shown to be necessary.

**Recommendation: no purchase now.** The native-stroke + Windows-ink path fits today's hardware. Decide on 16 GB only after E3e scores the native strokes, and only if a model fallback is then needed.

## 6. Focused cloud measurements [M] (Node 22; not laptop evidence)

### 6.1 Recognition path around the engine (Agent 1 `8c838ea`; `results/recognition-pipeline-a1-8c838ea.json`)

Agent 1's own E3b corpus: 2 writers × 8 category pages, plus one dense 30-line page. The engine is Agent 1's ground-truth helper, so only the bridge's own work is measured.

| Page | Extraction | of which reconstruction | Jobs | Points to engine | Hand-off JSON | Plan | Compose |
|---|---:|---:|---:|---:|---:|---:|---:|
| Corpus pages (16) | 114–622 ms | **93–98%** | 12–48 | 1.8k–10.8k | 25–147 KB | 0.1–3.2 ms | 0.1–2.0 ms |
| Dense text, 30 lines | 2.9–3.5 s | 2.7–3.3 s | 240 | 75k | **1.0 MB** | 5.6–8.5 ms | — |

- Peak RSS: 172 MB; heap after each page ≤ 27 MB.
- Skeleton fallback on or off changes extraction time within ±20% on these pages.
- **Conclusion:** with native strokes, the bridge's own recognition work drops from 0.1–3.5 s to **under 10 ms per page plus `.rm` parsing**. The recognizer process (0.5–1.1 s start, 11–19 ms per job [R]) then dominates.

### 6.2 Agent 1 E3a reconstruction at `8c838ea` vs `34d64f4` (`results/e3a-extraction-rh-a1-8c838ea.json`)

- **No regression on text:**

| Page | `34d64f4` | `8c838ea` |
|---|---:|---:|
| Dense text | 2,892 ms | 3,053 ms |
| Dense maths | 1,291 ms | 1,379 ms |

  Both differences are within the noise seen before.
- The small diagram page takes 124 → 291 ms; the skeleton fallback now reconstructs 10 of 12 strokes instead of 8.
- Dense diagram, mixed and extra-dense pages are still refused (E-2).

### 6.3 New regression: PDF composition, Agent 2 `109d12a` vs `ddfc903`

| Items | `ddfc903` | `109d12a` |
|---:|---:|---:|
| 5 | 1.5–2.5 ms | 2.9–4.1 ms |
| 50 | 11.7–15.6 ms | 19.7–29.6 ms |
| **400** | **56–71 ms** | **96–128 ms** |

- Three paired runs; output byte-identical (`results/cloud-probe-rh-a2-{ddfc903,109d12a}.*`).
- **+65–80% time; C-7 (≤ 100 ms) is now at or over its cloud limit.**
- **Cause:** the new security read-back (`drawnBaselines`, S6-E07g/h) joins and regex-scans the operators of every page.
- **The check must stay.** Proposal for Agent 2: collect the baselines while laying out, or scan each page's operators once without the join. Verify the result against the current read-back on the same fixtures.

## 7. Critical performance blockers (in pipeline order)

1. **Reconstruction from PDF outlines** (A1): 93–98% of extraction time, 2.9–3.5 s per dense page, and diagram pages refused.
   - Native strokes (E3e) remove it entirely.
   - This is the largest single performance gain available, and it coincides with Agent 1's accuracy plan.
2. **Recognizer process start-up** (A1): 0.5–1.1 s per PowerShell process [R], and one process per kind of work.
   - Start one process per document (or session), not per page.
   - Keep the hand-off compact: a dense page sends 1 MB of JSON with 6-digit decimals, and `wordFallback` doubles it.
3. **No control over Ollama residency** (A2 transport, A1 runtime).
   - No `keep_alive`, no unload, no way to list loaded models.
   - Without these, "one model at a time" and memory recovery after cancellation cannot be guaranteed.
   - **Handoff:** add `keep_alive: 0` (or a short value) to every request body, and an explicit unload after cancellation. Whether to allow the read-only `/api/ps` is Agent 2's and Agent 6's decision.
4. **Headroom of 350–850 MB** above the floor.
   - The chat model fits only at the top of the range.
   - A recognizer model and the chat model never co-reside.
   - Until measured on the laptop, any model whose host peak is above about 500 MB should be treated as not admissible.
5. **PDF composition regression** (A2 `109d12a`, §6.3).
6. **F-1** (A3): engines ignore abort, so a cancellation can take up to 2 s.
7. **PIR-1 and PIR-2:** Windows paging is not measured, and memory is not monitored during a step.

## 8. Required Windows validation tests (proposed; none executed; each needs owner authorization)

Each test runs under the owner policy:
- a 30 s window and at least 300 MB plus the declared peak;
- sequential, one model at a time, no retries;
- paging measured (PIR-1) or the recorded manual watch.

Record **available memory**, not only process working set.

| ID | What | Declared peak | Model run? | Download? | Pass/fail |
|---|---|---|---|---|---|
| V-0 | Node 26 versus 22: rerun Agent 7 L1 suites (`--child-heap=192`) | 342 MB → needs 642 MB | No | No | records only; flags any >25% change |
| V-1 | Windows ink, one process per document: 1, 8 and 20 synthetic corpus pages; time per job, process start, peak working set, available-memory drop | 190 MB → 540 MB | No (OS component) | No | ≤ 250 MB working set; available never < 300 MB; start once per document |
| V-2 | Hand-off size: a dense synthetic page (1 MB JSON) through the same process; transfer time | as V-1 | No | No | transfer ≤ 300 ms per page |
| V-3 | `.rm` native-stroke parsing cost (after E3e approval; synthetic or the owner-approved test page) | 150 MB | No | No | ≤ 50 ms per page |
| V-4 | qwen2.5:1.5b: available-memory drop and VRAM (`nvidia-smi`) during load, generation, after `keep_alive: 0`, and after the default 5 min | 900 MB → 1,200 MB | **Yes (installed)** | No | memory returns to the pre-load level ± 50 MB within 10 s of unload |
| V-5 | Cancellation: abort mid-generation, with and without an unload; time until memory recovers | as V-4 | Yes | No | recovered ≤ 10 s with unload |
| V-6 | Cold load after the file cache is evicted (fresh boot, or after V-1) vs immediate reload | as V-4 | Yes | No | records only |
| V-7 | Idle dGPU VRAM in use and which GPU drives the display (read `nvidia-smi`; no setting change) | 0 | No | No | records usable VRAM |
| V-8 | RAM configuration, read-only: Task Manager → Memory → Slots used, speed | 0 | No | No | records only |
| V-9 | End-to-end without a model: native strokes → Windows ink → Agent 3 → PDF, 1 and 20 pages | 540 MB | No | No | available never < 300 MB |
| V-10 | End-to-end with the chat model, after V-4 passes | 1,150 MB | Yes (installed) | No | one model resident throughout (`ollama ps` read by the operator) |

Any recognition model (TrOCR, HMER, VLM) requires, after V-1 to V-10:
- Agent 8's selection;
- a download authorization;
- for non-Ollama models, approval of the new runtime.

Its first test then repeats V-4 and V-5 for that model.

## 9. Handoffs

| To | Item |
|---|---|
| Agent 1 | Native strokes (E3e) also remove the dominant performance cost. One recognizer process per document. Compact the engine hand-off and avoid doubled jobs where accuracy allows (Agent 8 to confirm). Run V-0 to V-3 and V-9 when authorized. PIR-1/PIR-2 |
| Agent 2 | §6.3 PDF read-back cost (keep the check). `keep_alive` and unload in the local transport. A decision on read-only `/api/ps` with Agent 6 |
| Agent 3 | F-1 is unchanged: engines must honour abort |
| Agent 8 | Hardware envelope (§3): only ONNX-on-CPU specialist models (TrOCR-small int8, small HMER) and Ollama-GPU VLMs of the 2 B class or smaller are candidates on this laptop; Python/PyTorch GPU paths are not. Please confirm or replace the parameter counts marked [U] (TexTeller, SmolVLM) |
| Owner | No purchase now (§5). Authorization decisions for V-0 to V-10; K-D1 (Level 3) makes stage 4 optional when memory is low |

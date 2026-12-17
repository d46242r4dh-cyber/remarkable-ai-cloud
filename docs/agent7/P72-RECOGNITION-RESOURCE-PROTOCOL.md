# P7.2 Part H: recognition resource benchmark protocol (with Agent 8)

**Labels:** see [README.md](README.md).

**Restrictions:**
- Synthetic only.
- **No download, installation or execution of any recognizer** in this assignment, and no new dependency.
- No physical verification is claimed.
- Laptop runs need the owner's approval, submitted through ChatGPT. Agent 1 executes them.

**Inputs:**
- Agent 8 R8.1 (`claude/eloquent-feynman-1tsz2b` @ `88bef2d`): candidate list and accuracy evidence (MODEL-RESEARCH.md, CROSS-AGENT-HANDOFFS.md §Agent 7), and the physical trial proposal (PHYSICAL-TRIAL-PROPOSAL.md, where Agent 7 records RAM, VRAM and latency in the same runs).
- Agent 2 recognizer-helper protocol (`src/recognition/helper/protocol.ts` @ `6f586fc`).

This document supersedes the short protocol in P7.1 `RECOGNITION-FEASIBILITY.md` §5. That section remains valid as a summary.

## 1. Resource pre-screen of Agent 8's candidates [E]

Weights only: parameters × bytes per parameter. Activations, runtime and the vision encoder come on top. Nothing here is measured. It only orders the trial, and nothing is excluded on these numbers alone.

| Candidate (Agent 8) | Params | fp32 weights | fp16 | int8 / Q4 | Fits 8 GB RAM next to the OS and tools? | Fits 4 GB VRAM next to qwen2.5:1.5b (≈ 1.3–1.7 GB [E])? | Trial order |
|---|---:|---:|---:|---:|---|---|---|
| TrOCR small | 62 M | 0.25 GB | 0.12 GB | 0.06 GB | Yes | Yes | 1 (CPU) |
| TrOCR base | 334 M | 1.3 GB | 0.67 GB | 0.33 GB | Yes (int8 preferred) | Yes (fp16) | 2 |
| TexTeller (≈ 0.3 B) | ≈ 300 M | 1.2 GB | 0.6 GB | 0.3 GB | Yes | Yes | 2 (maths) |
| PaddleOCR PP-OCRv5 mobile | ≈ 10–20 M [E] | < 0.1 GB | — | — | Yes | Yes | printed text only |
| Qwen3-VL 2B (Ollama) | 2 B | — | 4 GB | ≈ 1.5–2 GB (Q4, incl. vision tower) [E] | Yes | **Only one model at a time** | 3 |
| Qwen3-VL 4B (Ollama) | 4 B | — | 8 GB | ≈ 3 GB (Q4) [E] | Tight with tools open (L2+) | **No** next to the LLM: swap | 4 |
| Uni-MuMER (Qwen2.5-VL-3B) | 3 B | — | 6 GB | ≈ 2–2.5 GB (Q4) [E] | Tight | Swap only; licence open (Agent 8) | after licence |
| Qwen2.5-VL 7B (Ollama) | 7 B | — | 14 GB | ≈ 5–6 GB (Q4) [E] | **No** (paging; violates the memory thresholds) | **No** | not proposed |

**Rules** (unchanged from P7.1 and the runtime architecture):
- One model is resident at a time when VRAM is involved.
- The recognizer is unloaded before the LLM loads, unless the co-residency measurement in §3, step 7 shows both fit with ≥ 1,000 MB of RAM still available.
- Agent 1's 1,000 / 500 MB free-memory thresholds apply to every step.

## 2. What can be measured now in the cloud [M] (A2 `6f586fc`, read-only)

From `results/cloud-probe-p72-helper.*`. The helper protocol is the part of recognition that runs in our process. The model runs in a separate helper.

| Operation | Size | Median | Peak RSS | Request bytes |
|---|---|---:|---:|---:|
| base64 + `encodeRequest`, gray8 bitmap | 256² | 1.2 ms | 90 MB | 87 KB |
| same | 1024² | 111 ms | 194 MB | 1.40 MB |
| same | **2048² (max)** | **670 ms** | **308 MB** | 5.59 MB |
| `encodeRequest`, stroke input | 10,000 points | 2.4 ms | 90 MB | 137 KB |
| same | 63,000 points (a dense page) | 9.5 ms | 103 MB | 852 KB |
| same | **200,000 points (max)** | 32 ms | 133 MB | 2.71 MB |
| `parseResponse`, 5 candidates × 2,000 characters | max | 0.07 ms | — | 10 KB |

**Finding H-1 (Agent 2; transport with Agent 1):**
- A2's pure-JS `base64` concatenates strings 4 characters at a time. It is superlinear: **343 ms** alone for a 2048² bitmap, against 75 ms at 1024² (4.6× for 4× bytes).
- It also accounts for most of the 308 MB peak.
- [M] Identical output from:
  - a chunked pure-JS version (array join): 158 ms, **2.2× faster**;
  - `Buffer.from(…).toString('base64')`: **2.5 ms, 137× faster**.

**Recommendation:**
- If A2's boundary rules exclude Node globals in `src/recognition/`, do the base64 step in the helper **transport**. The transport must already be Node-side (child process), so it can use `Buffer`.
- Otherwise, use the chunked version.
- Better still: send **cropped regions**, not full pages. A 2048² request should be rare. Region crops are typically ≤ 512 × 128 [E].

**Regression requirement:** encoding at the 2048² maximum takes ≤ 20 ms and adds ≤ 32 MB of peak memory on the cloud reference.

**Preprocessing costs already measured** (P7.1 and P7.2 probes, unchanged):
- `segmentLines`: 2.6 ms for 700 strokes;
- `rasterize` of a full dense page: tens of milliseconds (`results/cloud-probe-p72.md`).

Preprocessing is not the bottleneck. Model inference is [E].

## 3. Laptop protocol (per candidate and configuration; Agent 1 executes after owner approval)

**Configurations:** CPU fp32, CPU int8 where available, GPU fp16 where applicable, and the Ollama default quantization for VLMs. **One configuration per run.**

**Before each run:**
- record available RAM, the committed-memory proxy (Agent 1's procedure), VRAM in use, the Ollama state, and which development tools are open (L-level);
- start only if available RAM ≥ 1,000 MB.

| Step | Measurement | Metric | How |
|---|---|---|---|
| 1 | **Load (cold)** | Time from process start to model ready; peak working set; peak VRAM; disk bytes read | Helper reports `usage.ms`, `peakMemoryMb` and `device`. Agent 1 samples the process working set once per second and GPU memory via the driver tool already in Agent 1's procedure |
| 2 | **Cold recognition** | First-request latency after load | First synthetic line or region |
| 3 | **Warm recognition** | Median and p95 per unit | 30 units per category: text line, maths region, command line (`ANSWER`, `LOCK AI`, `UNLOCK AI`), diagram region (VLM only). Agent 8's synthetic corpus, written by the owner as specified in PHYSICAL-TRIAL-PROPOSAL |
| 4 | **CPU and GPU utilisation** | Mean and max CPU %; GPU utilisation; whether GPU work fell back to CPU | Sampled once per second |
| 5 | **Peak RAM and VRAM during warm runs** | MB; growth over 3 repeated passes (≤ 10 % allowed, C-13 analogue) | As step 1 |
| 6 | **Preprocessing** | Segmentation, rasterization and encoding per unit, measured separately from inference | A2 timings in the bridge log, durations only |
| 7 | **Co-residency** | Steps 3 and 5 repeated with qwen2.5:1.5b loaded (4,096 context, provisional) | Stop if VRAM is full or RAM falls below 1,000 MB |
| 8 | **Model swap** | Unload recognizer, load LLM, first token; and the reverse | Gives the per-ANSWER swap penalty that Agent 8 asked for |
| 9 | **Confidence** | Per unit: the confidence the model reports, against Agent 8's scoring (CER, exact match). Agent 7 records only the **cost** of producing confidence: two-reader agreement doubles recognition time for the units it covers | Agent 8 owns calibration |
| 10 | **Cancellation** | Request cancelled at 10 %, 50 % and 90 % of its median time: time until the helper reports `cancelled` and its CPU drops to idle; memory after cancellation | **Real termination, not only a returned promise.** Process CPU must fall to idle within 1 s, or the helper is killed by the transport timeout (A2 `HELPER_LIMITS` ≤ 60 s) |
| 11 | **Unloading** | Time to release; RAM and VRAM afterwards against the pre-load baseline (≤ +50 MB residual) | Ollama `keep_alive: 0` for VLMs; helper exit for ONNX or Python helpers |
| 12 | **Failure behaviour** | Out-of-memory, `model-missing` and timeout produce the protocol error codes, not hangs | Inject by configuration only (for example a wrong model path); never by exhausting the laptop's memory |

**Stop conditions (any one stops the run, which is recorded as a result):**
- available RAM < 500 MB;
- sustained paging (Agent 1's procedure);
- VRAM full while the LLM is resident;
- temperature or throttling warnings;
- the owner asks to stop.

**Record (privacy-safe; no notebook content, names or identifiers):**

| Field | Example |
|---|---|
| Candidate, configuration, version | TrOCR-base, CPU int8, model file hash prefix |
| Commit under test | A2 / A1 commits |
| L-level and tools open | L1: editor + terminal |
| Free RAM before (MB) | 3,100 |
| Load s / peak MB / VRAM MB | … |
| Cold, warm median, warm p95 (ms) per category | … |
| Co-resident peak RAM and VRAM | … |
| Swap penalty (s) | … |
| Cancellation time to idle (ms) at 10/50/90 % | … |
| Unload residual (MB) | … |
| Stop condition hit? | no |

## 4. Acceptance (proposed targets [T]; the owner and Agents 2, 8 and 1 decide)

| Id | Target [T] | Why |
|---|---|---|
| RR-1 | Command-line recognition, warm: ≤ 1 s p95 on CPU | Command detection gates every event (staged recognition, mode 1) |
| RR-2 | Text line, warm: ≤ 1.5 s p95; maths region ≤ 3 s p95 | W-6 end-to-end budget |
| RR-3 | Peak RAM of the recognizer ≤ 2 GB (CPU), so that available RAM stays ≥ 1,000 MB at L1 | Agent 1's memory thresholds |
| RR-4 | Co-residency with the LLM only if both fit and available RAM stays ≥ 1,000 MB; otherwise swap, with the swap penalty ≤ 5 s | One-model rule |
| RR-5 | Cancellation reaches idle CPU ≤ 1 s; unload residual ≤ 50 MB | C-6 analogue; no lingering work |
| RR-6 | No growth > 10 % over 3 passes | C-13 analogue |
| RR-7 | False activations on scribbles = 0 (Agent 8's criterion; Agent 7 only records cost) | Security |

## 5. Uncertainties

- Every model memory figure in §1 is an estimate from parameter counts [E]. Ollama VLM memory depends on image tokens and context [U].
- Whether the helper is ONNX, Python or Ollama is undecided (Agent 2 and Agent 8). Python runtimes add ≈ 100–300 MB of base memory [E].
- Windows DirectML or CUDA availability for ONNX on this laptop is unknown [U].

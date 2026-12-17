# Model licensing and feasibility record (Agent 8, R8.4 Part G)

**Date:** 2026-12-15. **No candidate is approved.**

**Basis:**
- Public sources reachable under the session's **existing** network permissions only.
- No model, weights file, package or dependency was downloaded, installed or run.
- Nothing about the project was sent to any service.

**Legend:**
- **[V]:** verified in a source read today (SHA-256 prefix in §1).
- **[R83]:** carried from LICENSE-VERIFICATION-R83 (sources unchanged, §1).
- **[I]:** inference or arithmetic. A weights-size lower bound is parameters × bytes per parameter. It is **not** a measured runtime.
- **[X]:** inaccessible (§2).

## 1. Sources re-read (raw.githubusercontent.com)

| Source | SHA-256 prefix today | Same as R8.3? |
|---|---|---|
| QwenLM/Qwen3-VL README | `fc21106258c51e0b` | yes |
| huggingface/smollm README | `f3c2703a7e65a22c` | yes |
| OleehyO/TexTeller README | `710f5d72f10456cf` | yes |
| PaddlePaddle/PaddleOCR README | `a6786da1d2e85e46` | yes |
| BFlameSwift/Uni-MuMER README | `031e9597115bc7a9` | yes |
| datalab-to/surya README | `559745f652d4ef07` | yes |
| microsoft/unilm `trocr/README.md` | `0dec335c68dfb51b` | new in R8.4 |

Because the READMEs are byte-identical to R8.3, the R8.3 code-licence findings stand unchanged. The licence-file hashes are in LICENSE-VERIFICATION-R83 §2.

## 2. Inaccessible sources (recorded, not circumvented)

Rechecked 2026-12-15:

| Host | Status | Effect |
|---|---|---|
| `huggingface.co` | refused by the session proxy (HTTP 403, host not allowed) | every **weights licence**, model card, file size, dataset card and revision stays unverified |
| `arxiv.org`, `export.arxiv.org` | refused (HTTP 403) | papers: architecture details and training data |
| `ollama.com` | refused (HTTP 403) | tags, quantizations, licence per tag |
| `learn.microsoft.com` | refused (HTTP 403) | used the MicrosoftDocs GitHub sources instead (WINDOWS-HANDWRITING-READINESS §1) |

- The proxy suggested asking for these hosts to be allowed. R8.3 and R8.4 restrict Agent 8 to the existing permissions, so no request was made.
- **Blocker B-A1 stands.** Only the owner can allow these hosts for a research session.

## 3. Feasibility matrix (each column separate; nothing averaged; nothing "approved")

**Laptop context (Agent 1, E3-PLAN §2, read-only inventory):**
- about 7.7 GB of RAM, usually **0.6–0.9 GB available**;
- a 4 GB VRAM discrete GPU;
- 6 CPU cores;
- no Python.

The R8.4 general floor of 300 MB is not evidence that any model fits (RESOURCE-EVALUATION-PROTOCOL §8).

| Candidate | Source-code licence | Weights licence | Training-data restrictions | Attribution | Upstream dependencies | Commercial use | Parameters (model size) | Weights lower bound fp16 / int8 / int4 [I] | Runtime memory | GPU memory | CPU-only feasibility | Maths notation | Handwriting | Diagrams |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **Windows ink recognition** (`InkRecognizerContainer`, OS component) | OS component (not open source) | n/a, ships with Windows | n/a | n/a | needs strokes, so depends on E3a reconstruction | owner's licensed OS | n/a | n/a, installed language component | unmeasured (Agent 1 estimate: 100–200 MB for a PowerShell child) | none needed [I] | yes: built in, no download | **no**: language recognizers; docs never mention maths [V, readiness doc] | English text recognizers installed (Agent 1 inventory) | no; `InkAnalyzer` detects simple shapes only [V] |
| TrOCR small / base / large | MIT [R83] | **unknown**: README states none [R83]; card [X] | IAM fine-tuning: non-commercial research terms [R83] | MIT notice; unilm NOTICE (transformers) [R83] | RoBERTa / UniLM decoder init; image encoder named only in the paper [R83] | undetermined | 62 M / 334 M / 558 M [R83] | small 0.12 / 0.06 / 0.03 GB; base 0.67 / 0.33 / 0.17 GB; large 1.1 / 0.56 / 0.28 GB | unmeasured | optional | plausible for small and base [I]; needs a runtime (ONNX) | no (text lines) | yes (line-level, trained on IAM) | no |
| TexTeller 3.0 | Apache-2.0 [R83] | **unknown** [X] | 80 M-pair set; handwritten subset includes **benchmark test sets** [R83] | Apache NOTICE | none stated | undetermined | **not stated in README** [V-absent] | unknown | unmeasured | optional (`onnxruntime-gpu` mentioned) [V] | ONNX inference option exists [V]; size unknown | yes: formula to LaTeX | partly (mixed printed and handwritten) [R83] | no |
| Qwen3-VL 2B / 4B / 8B | Apache-2.0 [R83] | **unknown** per size [X] | not disclosed [R83] | Apache NOTICE | Qwen LM plus vision encoder [R83] | undetermined | 2 B / 4 B / 8 B (names) [V] | 2B: 4 / 2 / 1 GB; 4B: 8 / 4 / 2 GB | unmeasured | 2B int4 might fit 4 GB VRAM [I, unverified] | **not within 0.6–0.9 GB available RAM** at any listed precision [I] | general VLM; maths unmeasured | unmeasured | general image understanding; structure unmeasured |
| SmolVLM (Instruct and smaller) | Apache-2.0 [R83] | **unknown**: "open weights" [R83]; card [X] | "public data mixture" [R83] | Apache NOTICE | SmolLM plus vision encoder [R83] | undetermined | **not stated in README** [V-absent] | unknown | unmeasured | optional; README shows `cuda` or `cpu` [V] | CPU path documented [V]; size unknown | unmeasured | unmeasured | unmeasured |
| Uni-MuMER (Qwen3-VL-2B variant) | Apache-2.0 [R83] | **unknown**, two layers (fine-tune plus base) [X] | CROHME, HME100K, MNE, **MathWriting CC BY-NC-SA 4.0** [R83] | Apache; dataset attribution | Qwen base checkpoints [V] | **not advisable** [R83] | 2.1 B (Qwen3-VL-2B variant); 2.2 B, 3.4 B, 4.4 B, 4.5 B, 8.3 B for the others [V] | 2.1B: 4.2 / 2.1 / 1.05 GB | unmeasured | maybe int4 on 4 GB [I] | not within available RAM [I] | **yes**: handwritten maths expressions (ExpRate published; benchmark, not this owner) [V] | maths only | no |
| PaddleOCR-VL-1.8 | Apache-2.0 [R83] | README: project Apache-2.0; per-model cards [X] | not stated | Apache NOTICE | PP-DocLayoutV4 plus a 0.9 B VLM [V] | undetermined | 0.9 B [V] | 1.8 / 0.9 / 0.45 GB | unmeasured | optional; README lists cpu, gpu, xpu, npu [V] | needs the Paddle runtime (new dependency); int8 weights alone (0.9 GB) reach the top of the usual 0.6–0.9 GB available [I] | converts documents with formulas (vendor claim) | unmeasured | document layout, not drawn diagrams |
| surya (current release) | Apache-2.0 [R83] | **modified Open Rail-M**, revenue-capped [R83] | [X] | Rail-M terms | runs behind an **inference server** (vLLM, llama.cpp `llama-server` or `mlx_vlm`) [V] | revenue-capped | 689 M [V] | 1.4 / 0.69 / 0.34 GB | unmeasured, plus server overhead | optional | llama.cpp CPU path documented [V]; a server process is a new dependency | maths inline as KaTeX LaTeX (vendor claim) [V] | README recommends its **hosted API** for hard handwriting [V]: excluded (local-only, no external inference) | layout labels Picture / Diagram; no structure [V] |
| Florence-2 | no source (404) [R83] | **conflicting** [R83] | [X] | [X] | [X] | [X] | [X] | [X] | [X] | [X] | [X] | [X] | [X] | [X] |

**Reading the matrix:**
- No row is complete enough for approval.
- The **weights licence column is unknown for every downloadable candidate** (B-A1).
- RAM rules out every vision-language model for CPU-only use at the laptop's usual free memory, even before runtime overhead. This is arithmetic, not a measurement.
- The only route needing **no download and no new dependency** is Windows ink recognition. It needs reconstructed strokes, handles text only, and exposes **no confidence**.

## 4. Unresolved licensing requirements (before any download)

1. Weights licence and exact revision for each candidate (Hub cards; B-A1).
2. TrOCR: whether IAM-derived weights are acceptable to the owner.
3. Uni-MuMER: whether the MathWriting NC/SA terms bind the fine-tuned weights. The conservative reading is yes.
4. surya: the full Rail-M behavioural clauses, and a resource plan that includes the server.
5. Florence-2: resolve the conflicting licence.
6. TexTeller and SmolVLM: parameter counts, which the READMEs don't state.
7. Every candidate: the owner's explicit authorization **per model**, and a stated model-specific memory requirement (`resourceGuard` refuses a model run without both).

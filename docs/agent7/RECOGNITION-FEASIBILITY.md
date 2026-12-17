# Handwriting recognition feasibility: performance view (D)

**Scope:** resource and latency analysis, staging and benchmark protocol. This document **does not duplicate** Agent 2's candidate study (`docs/agent2/RECOGNITION-FEASIBILITY.md` on branch `claude/hopeful-hypatia-airb3y`, which lists TrOCR, TexTeller, CROHME research models, Florence-2, GOT-OCR 2.0, Qwen2.5-VL, Tesseract and others, with licence notes and sources). Agent 2 owns the recognition implementation. Nothing was downloaded or run.

**Ground rule:** a text-only LLM (qwen2.5:1.5b) cannot recognize handwriting. Recognition needs either a specialized recognizer (text OCR and handwritten-maths models) or a vision-language model (VLM).

## 1. Resource comparison of candidate classes (all [E] unless stated)

| Class (examples from A2's study) | Parameters | RAM (CPU inference, with runtime) | VRAM (if GPU) | CPU latency per unit | GPU latency per unit | Windows / offline | Install complexity | Accuracy evidence |
|---|---|---|---|---|---|---|---|---|
| Line-level handwritten text OCR, small (TrOCR-small) | ≈ 60 M | 0.4–0.8 GB | 0.3–0.5 GB | ≈ 0.1–0.4 s per line | ≈ 20–60 ms per line | Yes (Python + ONNX Runtime or PyTorch) | Medium (Python helper: approval needed) | Model card reports on IAM [reported by A2]; English only |
| Line-level handwritten text OCR, base (TrOCR-base) | ≈ 330 M | 0.8–1.6 GB | 0.6–1.0 GB | ≈ 0.4–1.5 s per line | ≈ 40–120 ms per line | Yes | Medium | As above. Better than small |
| Handwritten maths (HMER) to LaTeX (TexTeller, CROHME-family) | ≈ 50–300 M | 0.5–1.5 GB | 0.4–1.0 GB | ≈ 0.3–2 s per formula region | ≈ 50–300 ms | Yes (research code for some) | Medium–high | CROHME results [reported]. Covers Greek letters, fractions, sub- and superscripts natively |
| General OCR / document VLM, small (Florence-2 base/large, GOT-OCR 2.0) | 0.23–0.77 B / ≈ 0.6 B | 1–2.5 GB | 0.8–1.8 GB | ≈ 1–5 s per region | ≈ 0.2–1 s | Yes | Medium | Handwriting quality unknown [U] |
| VLM 3B class, Q4 (Qwen2.5-VL-3B through Ollama) | ≈ 3.8 B | 3–4.5 GB (CPU) | ≈ 2.5–3.5 GB | ≈ 10–40 s per page region | ≈ 2–6 s | Yes (Ollama) | Low | Mixed reports [A2]. Licence restrictive [reported] |
| VLM 7B class | ≈ 8 B | 5–7 GB | > 4 GB | minutes | partial offload | Yes | Low | Does not fit this laptop alongside anything else |
| Printed-text OCR (Tesseract and similar) | small | < 0.3 GB | — | fast | — | Yes | Low | Poor on handwriting [E, consistent with SPECIFICATION §6] |
| Cloud / commercial (MyScript, Mathpix) | — | — | — | — | — | No | — | **Excluded** (paid or cloud) |

**Notes:**
- int8 quantization through ONNX Runtime typically cuts encoder-decoder OCR memory and CPU latency by about 2× at small accuracy cost [E]. Measure it.
- The i5-11400H has 6 cores / 12 threads. Pin the recognizer to ≤ 4 threads so the OS and Ollama stay responsive [E].

## 2. Specialized recognizers vs a general VLM

| Criterion | Specialized pipeline (text OCR + HMER) | General VLM (3B Q4) |
|---|---|---|
| Fits 8 GB / 4 GB with the LLM resident | **Yes, on CPU**, sequentially | No. Must swap with the LLM (two cold starts per request) [E] |
| Latency per typical question (3 text lines + 1 formula) | ≈ 1.5–6 s on CPU; < 1 s on GPU [E] | ≈ 5–40 s, plus model swaps [E] |
| Maths notation (fractions, scripts, Greek) | Strong for HMER models (trained on CROHME symbol sets) [reported] | Variable; hallucination risk [E] |
| Diagrams | Not covered | Can describe; cannot be trusted for activation or solving |
| Per-region confidence for fail-closed | Available (decoder token probabilities) | Weak or absent [E] |
| Determinism | High (greedy decode) | Lower |
| Integration | Python helper (approval) | Ollama (exists) |

**Recommendation (performance):**
1. A **specialized, staged CPU pipeline** as the primary recognizer.
2. A **VLM only as an optional, sequential, explicitly invoked fallback** for diagram description (A2's stage R3), never resident at the same time as the LLM.

## 3. Staged recognition and region routing (proposal to Agent 2)

| Stage | Input | Work | Cost | Gate |
|---|---|---|---|---|
| S0 Change gate | A1 metadata plus page digest | Skip unchanged pages | ≤ ms [M] | No change → nothing to do |
| S1 Command candidates | Strokes of **changed pages only** | Line segmentation (A2 `segmentLines`, 2.6 ms for 700 strokes [M]); find *isolated short lines*; recognize **only those lines** for `ANSWER`, `LOCK AI` and `UNLOCK AI` | 1–3 small line images per page → ≈ 0.1–1 s CPU [E] | Lock state checked **before** S1 (ARCHITECTURE §3). If locked, only the AI Control notebook and only `UNLOCK AI`. Exam lock: no handwritten unlock at all. No candidate → stop. Uncertain → stop (fail closed) |
| S2 Question region | Strokes above the command, back to the separator (A2 `extract.ts` rules) | Classify lines as text or maths (rule-based first: operators, `=`, fraction bars, script offsets); route text to text OCR and maths to HMER | ≈ 1–5 s CPU [E] | Low confidence → clarification response or no action (A2's policy) |
| S3 Bounded context | ≤ 2 earlier pages, ≤ 60 blocks, ≤ 6,000 characters (A2 limits [R]) | Use **cached** recognition for unchanged pages (keyed by page digest); recognize only misses | Usually 0 s [E] | Cache rules in PERFORMANCE-ARCHITECTURE §3.2 |
| S4 Diagram regions (optional) | Regions with no text or maths classification | VLM description, sequential, only if configured | 5–40 s [E] | Never used for activation or as a solved value |

**Expected effect:**
- Today A2 recognizes **every page** of the notebook on each change event [R].
- With real recognition at ≈ 1–2 s per page [E], a 20-page notebook costs 20–40 s **before** the LLM.
- Staging and caching reduce this to the command lines, the question and any context misses: ≈ 2–6 s [E].

**Conflict (C1 in OPTIMIZATION-RECOMMENDATIONS):** A2's activation engine requires a **full-notebook batch** so that a baseline cannot be built from a partial batch (security finding A5 S-01). Staging must keep this guarantee: cached results for unchanged pages, each validated by its digest, satisfy completeness; any miss or failure means fail closed. This needs Agent 2 and Agent 6 review **before** adoption.

## 4. Subject-specific notes

| Content | Recommended route | Performance note |
|---|---|---|
| General handwriting | Text OCR per line | Per-line cost dominates. Recognize only the needed lines |
| Mathematical expressions | HMER per formula region | Bound the region size (≤ 2 MPx, A2 `maxPixels` 8 MPx [R]) |
| Scientific notation, Greek letters, fractions, super- and subscripts | HMER (symbol sets cover these) | Validate with A3 parser limits (300 characters, depth 24 [R]). Malformed output is refused in ≤ 1 ms [M] |
| Physics units | Text OCR or HMER, then A3 unit validation | Unit errors are caught deterministically (A3 `units.ts`) |
| Biology terminology | Text OCR plus a lexicon re-ranker (A2 proposal) | Index-based lexicon lookup ≈ 0.015 ms [M m04b] vs a linear regex scan |
| Mixed text and maths | Line-level classification, then routing | Classification errors fall back to "low confidence", not a guess |
| Scientific diagrams | Optional VLM description (S4) | Sequential; long latency; not part of the shortest path |

## 5. Benchmark protocol (for Agent 1 on the laptop, after the owner approves a recognizer)

**Prerequisites:**
- the owner writes **about 30 synthetic pages** (A2's proposal), covering text, maths, physics, biology and mixed content, **plus 10 pages of non-command scribbles** for false-activation testing;
- these pages are private data: kept in the private data root, never committed.

**For each candidate and configuration** (CPU fp32, CPU int8, GPU fp16 where applicable):
1. Start from a clean state; record available RAM, VRAM and the Ollama state. The LLM must be **unloaded** for the isolated measurement, then repeated with the LLM resident for co-residency.
2. **Cold start:** process launch to first result (s), and peak working set (MB).
3. **Warm per-unit latency:** median and p95 over all lines or regions.
4. **Accuracy:**
   - character error rate (text);
   - expression exact match and symbol error rate (maths);
   - **ANSWER precision and recall**, and the false-activation count on scribbles, which must be **0**.
5. **Stability:** 3 repeated runs; no growth of the working set beyond 10 %.
6. **Stop conditions:** available memory < 500 MB, or VRAM full while the LLM is resident: stop and record.

**Report:** a table per candidate; the trade-off curve accuracy vs latency vs memory; the recommendation goes back to Agent 2 and the owner. **No recognition quality is reduced (resolution, model size, int8) without this measured trade-off.**

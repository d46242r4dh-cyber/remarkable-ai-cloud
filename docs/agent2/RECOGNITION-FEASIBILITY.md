# Handwriting recognition: local feasibility study (Agent 2, P1b)

**Status:** Research only. Nothing was downloaded, installed or run. No repository content or notebook data was sent anywhere; only generic public web searches were made (2026-12-14).
**Target:** Windows laptop, about 8 GB RAM, RTX 3050 with 4 GB VRAM, offline.

## Legend

- **Verified:** read on a primary source (an official model card or repository page) during this study.
- **Reported:** from a secondary source (a blog, listing or paper summary). Plausible, not confirmed.
- **Estimate:** my own reasoning. Must be measured on the owner's PC before any decision.

## 1. The key architectural fact: strokes beat pixels

The reMarkable stores handwriting as **vector strokes** (the `.rm` v6 format). Several open-source parsers for it exist:
- `rmscene` (Python);
- a Kaitai Struct specification;
- `remarkable_lines` (Rust; MIT on its crate page).

These are all **reported**. All are reverse-engineered, and their licences must be checked before use.

Two things follow:
- **Better recognition.** Recognizers that read strokes (online recognition) are generally more accurate than recognizers that read photos of the page (offline recognition), because they see the order and direction of the writing. This is an **estimate**, but a well-established one in the field.
- **Stable activation identity, independent of recognition.** P1b already uses stroke geometry for this (see [INTEGRATION.md](INTEGRATION.md)).

**Recommendation 0 (no dependency, high value):** Agent 1 should evaluate whether the export path can supply `NotebookPage.strokes`. Strokes are useful whatever recognizer is chosen. P1b's `segmentLines` and `rasterize` (in `src/recognition/strokes.ts`) already turn strokes into line images for image-based models.

## 2. Candidates

| Candidate | Domain | Licence | Size | 4 GB VRAM / 8 GB RAM fit | Integration effort |
|---|---|---|---|---|---|
| **TrOCR** handwritten (small / base / large), Microsoft | English text, one line at a time (IAM) | MIT on the base model card (**verified**) | small ≈ 60M, base ≈ 330M, large ≈ 560M parameters (**reported / estimate**) | small and base: yes, even on CPU (**estimate**) | Medium: needs line segmentation (provided) and the Python helper or ONNX Runtime |
| **TexTeller** | Printed and handwritten formulas to LaTeX | Apache-2.0 on the Hugging Face card (**reported**; the card's licence changed once) | 298M parameters (**reported**) | Yes in fp16 (**estimate**) | Medium: Python helper; one formula region per call |
| **UniMERNet / PosFormer / TAMER / CoMER** (research handwritten-maths models) | Handwritten formulas (CROHME) | Varies by repository; **not verified** | Mostly under 100M to a few hundred M (**estimate**) | Yes (**estimate**) | High: research code, not packaged |
| **Florence-2** base / large, Microsoft | General OCR and region captions | MIT (**reported**; one listing says non-commercial; check the card) | 0.23B / 0.77B (**reported**) | Yes (**estimate**) | Medium; handwriting quality unknown |
| **GOT-OCR 2.0** | Document OCR including formulas | Apache-2.0 on a model-card commit (**reported**) | About 0.6-0.7B, 1.4 GB weights (**reported**) | Tight but likely in fp16 (**estimate**) | Medium; handwriting quality unknown |
| **Qwen2.5-VL 3B / 7B** (vision-language model, via Ollama) | Mixed text, maths, diagrams, descriptions | 3B: Qwen *research* licence (**reported**; restrictive). 7B: check the official card | 7B Q4 download ≈ 4.7 GB (**reported**) | 3B Q4: likely. 7B Q4: exceeds 4 GB VRAM and needs CPU offload, which is slow, and competes with the chat model for 8 GB RAM (**estimate**) | Low: Ollama already planned; but one model at a time (SPECIFICATION §1) means swapping models |
| **InkSight** (Google Research) | Converts handwriting *photos into strokes*; not a recognizer by itself | Apache-2.0 (**reported**) | "Small-p" public model (**reported**) | Unknown | Not needed: the tablet already has strokes |
| Tesseract / PaddleOCR / docTR | Printed text | Apache-2.0 | Small | Yes | Low, but **poor on handwriting** (**estimate**, consistent with SPECIFICATION §6) |
| MyScript / Mathpix / cloud OCR | Excellent handwriting and maths | Commercial / cloud | n/a | n/a | **Excluded:** paid or cloud (PREFERENCES §3) |

Benchmark figures exist but are inconsistent and not comparable across sources. One unpublished blog benchmark reports Qwen2.5-VL-7B at 71% on 40 handwritten notes. The Uni-MuMER paper (NeurIPS 2025) reports about 80% exact match on CROHME. **Neither replaces measurement on synthetic pages written by the owner on the PC.**

## 3. Coverage by subject

| Need | Best local fit (estimate) | Notes |
|---|---|---|
| Ordinary English | TrOCR-base on stroke-rendered lines | Line segmentation from strokes is reliable on lined pages |
| Equations | TexTeller (or a CROHME model) on math regions | Needs a text-versus-maths region split: rule-based first (operators, `=`, fraction bars), later a classifier |
| Physics notation | Same as equations plus units | Units (`m/s^2`, `kg`, `N`) are recognized as text or LaTeX; Agent 3's units engine validates them |
| Biology terms | TrOCR plus a domain lexicon for correction | A lexicon re-ranker (pure TypeScript) can fix near-misses (for example "mitochondira"); low cost |
| Mixed handwriting and diagrams | A small vision-language model for diagram *descriptions* only | Diagrams are never "solved" from a vision-model description without a confidence gate |

## 4. Recommendation (needs owner approval: Python helper and dependencies)

1. **Stage R1 (no dependency):** strokes from Agent 1's export, then line segmentation and rasterization (done), then the mock provider (done).
2. **Stage R2 (approval: Python helper plus `onnxruntime` or `transformers`; models stored outside the repository):**
   - TrOCR-base for text lines and TexTeller for math regions;
   - run as a short-lived subprocess owned by Agent 1;
   - Agent 2 adds an adapter that implements `RecognitionProvider` with `mock: false` and `input: 'strokes'`.
   - Expected memory: under 2 GB RAM with CPU inference (**estimate**). The GPU is optional.
3. **Stage R3 (evaluate):** a 3B vision-language model through Ollama for diagram descriptions and as a fallback reader. Only if its licence is acceptable, and with model swapping respected.

Before R2, the owner writes about 30 synthetic test pages (text, maths, physics, biology). Each candidate is then measured on character error rate, ANSWER-line detection precision, RAM and VRAM use, and latency. Activation safety is never delegated to a model alone: the ANSWER rules (exact uppercase, standalone line, confidence threshold, identity) stay in pure TypeScript.

## Sources

- [TrOCR base handwritten (model card)](https://huggingface.co/microsoft/trocr-base-handwritten) and [TrOCR documentation](https://huggingface.co/docs/transformers/model_doc/trocr)
- [TexTeller (Hugging Face)](https://huggingface.co/OleehyO/TexTeller)
- [Uni-MuMER (arXiv 2505.23566)](https://arxiv.org/html/2505.23566v3)
- [Florence-2 (Roboflow overview)](https://blog.roboflow.com/florence-2/) and [NVIDIA NIM listing](https://docs.api.nvidia.com/nim/reference/microsoft-florence-2)
- [GOT-OCR 2.0 (Hugging Face)](https://huggingface.co/stepfun-ai/GOT-OCR2_0)
- [Qwen2.5-VL in Ollama (Simon Willison)](https://simonwillison.net/2025/May/18/qwen25vl-in-ollama/) and [Qwen2.5-VL-3B licence discussion](https://huggingface.co/Qwen/Qwen2.5-VL-3B-Instruct/discussions/35)
- [InkSight (Google Research blog)](https://research.google/blog/a-return-to-hand-written-notes-by-learning-to-read-write/)
- [rmscene](https://github.com/ricklupton/rmscene), [remarkable_lines](https://docs.rs/remarkable_lines), [reMarkable Kaitai specification](https://github.com/matomatical/reMarkable-kaitai)

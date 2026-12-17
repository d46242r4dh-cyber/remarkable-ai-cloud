# Recognition model research (Agent 8, R8.1 §C)

**Status:** Research only. Nothing was downloaded, installed or run. These are **research candidates, not approved dependencies**. Memory, VRAM and latency are Agent 7's work and are not assessed here. Size figures below are only there to identify the model.

**Evidence tags** (full sources: research/agent8/MODEL-SOURCES.md):
- **[V]** read on the primary source (official repository).
- **[S]** primary source seen only as a search-engine excerpt, because the page could not be fetched from this session. Re-check before relying on it.
- **[2]** secondary source.
- **[—]** not verified.

This complements Agent 2's feasibility study (`docs/agent2/RECOGNITION-FEASIBILITY.md` on Agent 2's branch). It does not replace it.

## 1. Comparison

| Candidate | Task | Published accuracy (metric, dataset) | Input | Code licence | Weights licence | Windows / offline | Integration | Fit for academic handwriting |
|---|---|---|---|---|---|---|---|---|
| **TrOCR** small / base / large | Handwritten **text line** → text | IAM CER 4.22 / 3.42 / 2.89 for 62M / 334M / 558M parameters [V, official README] | One text-line image | MIT [V] | **Not stated** on the card [—]; open question on HF [S] | Offline weights; Windows support not officially stated; community ONNX ports exist [2] | Medium: needs line segmentation (Agent 2 has `segmentLines`/`rasterize`) | Good for English prose lines; **no maths**; IAM is English and non-commercial research data |
| **TexTeller** | Formula image → LaTeX; also detector and paragraph mode | **No metrics published** [V] | Formula crop | Apache-2.0 [V] | Apache-2.0 on most HF snapshots, one shows MIT [S] | ONNX path exists (`--use-onnx`) [V]; Windows not stated | Medium | Handwriting claimed in a changelog but still listed as planned [V]: **status ambiguous**; must be measured |
| **Tesseract** | Printed text OCR | n/a for handwriting | Page/line image | Apache-2.0 [V] | Same | Windows installers exist [V] | Low | **Not suitable**: the official FAQ says handwriting "won't work very well" [V] |
| **PaddleOCR PP-OCRv5** | Text detection + recognition (incl. handwriting) | Handwritten English accuracy 0.5806 (server) / 0.4944 (mobile) on Paddle's **internal** set [V] | Page image | Apache-2.0 [V] | Apache-2.0 [V] | Windows C++ deployment and ONNX documented [V] | Medium (Paddle runtime or ONNX) | Weak on handwriting by its own numbers; useful for **printed** text in imported PDFs |
| **PP-FormulaNet** (PaddleOCR) | Formula → LaTeX | BLEU 87–92 (En) on an **internal** set; no CROHME / handwriting numbers [V] | Formula crop | Apache-2.0 [V] | Apache-2.0 | As above | Medium | Unknown for handwriting; printed-formula focus |
| **pix2tex / LaTeX-OCR** | Formula → LaTeX | BLEU 0.88, token accuracy 0.60 on the author's own (rendered) set [V] | Formula crop | MIT [V] | MIT | — | Medium | Handwriting "kinda done" [V]: **not suitable** without retraining |
| **Nougat** | Printed academic PDF page → markup | — | Page image | MIT [V] | **CC-BY-NC** [V] | — | Medium | Printed papers only; **excluded** (licence and task) |
| **BTTR** | Handwritten maths (HMER) | CROHME 14/16/19 ExpRate 53.96 / 52.31 / 52.96 (quoted in TAMER's table) [V] | Formula crop | MIT [V] | No released weights [V] | Research code | High | Older baseline |
| **CoMER** | HMER | CROHME 14/16/19 ExpRate 59.33 / 59.81 / 62.97 [S, paper abstract] | Formula crop | **No licence file** [V] | Checkpoint in repo | Research code (PyTorch Lightning) | High | Licence blocks use |
| **PosFormer** | HMER | Absolute ExpRate not verified; claims +1.2–2.0 points over prior SOTA [S] | Formula crop | **Academic research only** [V] | Same | Research code | High | Licence blocks use |
| **TAMER** | HMER | CROHME 14/16/19 ExpRate 61.23 / 60.26 / 61.97; HME100K 68.52 [V] | Formula crop | **Not stated** [V] | Checkpoints in repo | Research code | High | Licence unclear |
| **Uni-MuMER** (fine-tuned Qwen2.5-VL-3B) | HMER via a vision-language model | CROHME 14/16/19 ExpRate **82.25 / 78.29 / 79.82**; HME100K 69.50 [V, README] | Formula crop | Apache-2.0 [V] | **Likely Qwen research licence** (base model) [—] | vLLM inference [V]; Windows not stated | Medium–high | Strongest published HMER numbers found; licence and size must be checked |
| **Florence-2** base / large | General OCR, region OCR | No handwriting numbers [—] | Image | — | MIT tag on HF [S], NVIDIA page says non-commercial [2] | — | Medium | Unknown; licence conflict |
| **GOT-OCR 2.0** | "General OCR" incl. formulas, tables | No handwriting numbers [—] | Image | Apache-2.0 [V] | apache-2.0 tag [S]; training data CC BY-NC [V] | Officially CUDA only [V] | Medium | Unknown |
| **Qwen2.5-VL** 3B / 7B | General vision-language (OCR, description) | No official handwriting benchmark [—] | Image | Apache-2.0 repo [V] | 3B: **Qwen research licence** [S]; 7B: Apache-2.0 [S] | Ollama tags `qwen2.5vl:3b/7b` [S] | Low (Ollama already planned) | Plausible for mixed pages and diagram descriptions; accuracy unknown; one-model-at-a-time rule |
| **Qwen3-VL** 2B / 4B / 8B | General vision-language | No official handwriting benchmark [—] | Image | Apache-2.0 repo [V] | 4B Apache-2.0 [2]; 2B/8B not verified | Ollama tags `qwen3-vl:2b/4b/8b` [S] | Low | Same as above; smaller sizes worth measuring |
| **SmolDocling-256M / granite-docling-258M** | Document conversion incl. formulas | No handwriting numbers [—] | Page image | Apache-2.0 [S] | Apache-2.0 [S] | Docling library supports Windows [V] | Medium | Printed-document focus; unknown on handwriting |
| **Seshat** | **Online strokes** → LaTeX (maths) | Top system at CROHME 2014 [V] | InkML strokes | **GPL-3.0** [V] | n/a (grammar-based) | Tested on Linux only [V] | High | Only open stroke-based maths parser found; GPL and Linux-only |
| **kraken / PyLaia** | Trainable HTR toolkits | No general benchmark [V] | Line images | Apache-2.0 / MIT [V] | Models vary | kraken: Linux/macOS only [V] | High (needs training) | Only with a training effort and data |
| **InkSight** | Handwriting photo → digital ink | — | Image | Apache-2.0 [V] | Not stated [—] | TensorFlow | n/a | Not a recognizer; not needed if strokes are available |
| **MyScript iink** | Commercial online handwriting and maths | — | Strokes | Commercial | Commercial [S] | — | — | **Excluded** in R8.1: paid. **R8.6: primary candidate**, evaluated under the free developer licence; daily use needs MyScript's licence ([RECOGNITION-RECOVERY.md](RECOGNITION-RECOVERY.md)) |

**Datasets** (for context, not for redistribution):
- IAM and IAM-OnDB: non-commercial research use, registration requested [S].
- CROHME: research use only [S].
- MathWriting (Google, online ink + LaTeX, 230k human samples): CC BY-NC-SA 4.0 [V]. Baselines: CTC Transformer (35M) test CER 5.56; PaLI (700M) 5.95 [S].

## 2. What the evidence does and does not say

1. **No published number transfers to this owner's handwriting.**
   - IAM CER and CROHME ExpRate come from other writers, scanners and pens.
   - CROHME ExpRate is single-expression exact match on cropped formulas. It says nothing about region detection, mixed pages or commands.
2. **Handwritten maths is much harder than handwritten text.** The best purpose-built HMER models reported in the sources sit around 60 % CROHME exact match. The best vision-language fine-tune (Uni-MuMER) reports about 80 %. So **one expression in five to two in five would be wrong somewhere**, even on benchmark-like input. This is why clarification behaviour (UNCERTAINTY-STRATEGY.md) is a requirement, not a nicety.
3. **Licences rule out several technically strong candidates:**
   - CoMER: no licence file.
   - PosFormer: academic only.
   - TAMER: no licence stated.
   - Nougat: non-commercial weights.
   - Qwen2.5-VL-3B and Uni-MuMER: research licence (likely).
   - MyScript: commercial.

   A private, personal, non-commercial project may still be bound by these terms. The owner must decide, ideally with the licence text in front of them.
4. **Printed-text OCR is not sufficient** for handwriting. This is consistent with SPECIFICATION.md §6 and Tesseract's own FAQ.
5. **Confidence is not reported uniformly.** Sequence models (TrOCR, HMER) expose token probabilities. Vision-language models through Ollama expose at most token log-probabilities, depending on the API. A **confidence signal must be engineered** (for example agreement between two readers, or re-reading), then calibrated on real data.

## 3. Recommended candidates for measurement (not approval)

| Role | First candidate | Alternative | Why |
|---|---|---|---|
| Text lines | TrOCR-base (or small) | Qwen3-VL-2B/4B reading the line | Best-documented open handwriting model with a permissive code licence; weights licence must be confirmed |
| Maths regions | TexTeller | Uni-MuMER (licence permitting), or a Qwen-VL model prompted for LaTeX | Permissive licence; handwriting status must be measured |
| Mixed pages, diagram labels, region typing | A small Qwen3-VL (2B/4B) | Florence-2 (licence permitting) | One general model for region typing and labels; accuracy unknown |
| Printed text in imported PDFs | PaddleOCR PP-OCRv5 (printed) | Tesseract | Printed text only; never for activation |
| Stroke-based maths (only if strokes are available) | None permissive found | Seshat (GPL-3.0, Linux) | Gap: a permissive offline stroke-based maths recognizer was not found |

Hand-offs:
- **Agent 7** decides whether each candidate fits 8 GB RAM and 4 GB VRAM, alongside the chat model, under the one-model-at-a-time rule (CROSS-AGENT-HANDOFFS.md).
- **Agent 2** decides integration.
- **The owner** decides dependencies and licences.

## 4. Open questions to close before any selection

1. Weights licences: TrOCR, TexTeller (Apache vs MIT), Uni-MuMER, Qwen3-VL 2B/8B, Florence-2.
2. TexTeller's real handwriting performance (no published metrics).
3. Whether Ollama vision models expose token log-probabilities usable as confidence.
4. PosFormer's absolute ExpRate (if its licence ever changes).
5. Whether reMarkable exports keep vectors (decides the stroke-based option).
6. SmolVLM was not reviewed.

## 5. R8.2 re-verification (2026-12-15)

Full record: `research/agent8/LICENSE-VERIFICATION.md`. Selection matrix: `MODEL-SELECTION-MATRIX.md`.

**What changed since R8.1:**
1. **No weights licence could be read on its primary source.** Hugging Face, arXiv and Ollama are unreachable from this session (proxy refusal). Code licences and README statements were re-read on GitHub. **No candidate is cleared for installation.**
2. **TexTeller:** handwriting is now listed as supported. The released checkpoint was trained on data that includes public handwriting **test** sets (README), so public benchmark numbers for it are contaminated; only measurement on the owner's synthetic pages counts.
3. **Uni-MuMER:** 2-billion-parameter variants now exist (Qwen3-VL-2B base: 2.1 B parameters, average ExpRate 72.49 %, CDM ExpRate 80.35 % across its README's test sets). They are the only strong handwritten-maths candidates near the 4 GB VRAM class. They are still gated by the weights licence (Qwen base terms plus CC BY-NC-SA MathWriting data in its preprocessing) and measurement.
4. **GOT-OCR 2.0:** there is **no licence file**; "Apache-2.0" is only a README badge pointing to another project's licence. Downgraded.
5. **SmolVLM** (open question 6): reviewed; no published OCR or handwriting results.
6. **New candidates reviewed:**
   - surya: weights free for personal use under its stated terms; the vendor routes handwriting to a paid API;
   - MinerU: Apache-2.0 plus extra conditions;
   - docTR, moondream, InternVL, olmOCR and Pix2Text: no handwriting evidence; olmOCR is too large.

**Open questions now:**
- the weights licence of every candidate (blocker B-A1);
- TexTeller's uncontaminated accuracy;
- Ollama confidence signals;
- the export representation (Agent 1).

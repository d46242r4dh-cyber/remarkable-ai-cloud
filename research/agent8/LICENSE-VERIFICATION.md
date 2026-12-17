# Licence and evidence re-verification (Agent 8, R8.2 Part A)

**Date of verification:** 2026-12-15. **Status:** research only. Nothing was downloaded beyond public README and LICENSE text files. No model weights were downloaded, installed or run. No private repository content or user information was sent to any external service: requests were anonymous `GET`s of public files.

## 0. How this was verified, and what could not be

| Source | Reachable from this session? | Used for |
|---|---|---|
| `raw.githubusercontent.com` (public LICENSE and README files) | **Yes** | Code licences, README statements, published results, weights links |
| `api.github.com` for third-party repositories | **No**: the session's GitHub access is scoped to this project's repository | Licence metadata. Replaced by reading the LICENSE file itself |
| `huggingface.co` (model cards, weights licences, dataset cards) | **No**: proxy refusal (HTTP 403, host not allowed) | **Every weights licence hosted only on Hugging Face is unverified** |
| `arxiv.org`, `export.arxiv.org` (papers) | **No**: proxy refusal | Paper-only results and training-data descriptions |
| `ollama.com` (model library, tags, licences shown per model) | **No**: proxy refusal | Ollama tag names, quantizations and the licence text Ollama ships |

**Consequence:** the weights licence is the binding term for local use of a model, and it lives on Hugging Face or Ollama for every candidate except those whose GitHub repository states it explicitly (Nougat, surya, GOT-OCR 2.0 training data). **No candidate is cleared for installation by this verification.** The owner, or a later session with those hosts allowed, must read each model card before stage R2 (TRIAL-STAGES in PHYSICAL-TRIAL-PROPOSAL.md).

**Evidence tags used below**
- **[V]** read today on the primary source file (raw GitHub).
- **[V-absent]** the primary source was read and the item is **not stated there**.
- **[S]** R8.1 search-engine excerpt of a primary source; not re-verifiable today.
- **[2]** secondary source (R8.1).
- **[X]** the primary source exists but is unreachable from this session.
- **[I]** inference by Agent 8, labelled as such.

"Personal" below means private, non-commercial use by the owner on their own laptop. "Redistribution" means shipping weights or a derived package to anyone else. Neither the owner nor Agent 8 has legal advice; this is a reading of public text, not a legal opinion.

## 1. Primary candidates named in R8.2

### 1.1 TrOCR small / base / large (handwritten text lines)

| Item | Finding |
|---|---|
| Code licence | **MIT** (`microsoft/unilm` root LICENSE) [V]. The TrOCR README defers to the root licence and says portions are based on fairseq [V] |
| Weights licence | **Not established.** The TrOCR README links fairseq checkpoints on a Microsoft blob store and the Hugging Face `trocr` models without stating a weights licence [V-absent]. Hugging Face cards [X]. R8.1 recorded an open question on the card [S] |
| Training-data restrictions | Handwritten checkpoints are fine-tuned on **IAM**, whose terms are non-commercial research use with registration [S]. The README also links an IAM archive on the blob store [V]; using it is still governed by IAM's terms [I] |
| Dependency licences | fairseq (MIT) [S]; Hugging Face `transformers` Apache-2.0 [V]; ONNX Runtime MIT [V]; PyTorch BSD-style [—, not re-verified] |
| Personal / commercial / redistribution | Personal: plausible but **unconfirmed** until the weights licence is read. Commercial and redistribution: **undetermined** (weights licence plus IAM terms) |
| Offline requirements and hardware | Offline after a one-time download [I]. Parameters **62 M / 334 M / 558 M** [V]. RAM and VRAM: Agent 7 estimates only (TrOCR-small 0.4–0.8 GB RAM, base 0.8–1.6 GB) [E, Agent 7] |
| Published results | IAM cased CER **4.22 / 3.42 / 2.89** (small / base / large); SROIE F1 95.86 / 96.34 / 96.60 [V] |
| R8.1 correction | None. Figures confirmed |

### 1.2 TexTeller (formula image → LaTeX)

| Item | Finding |
|---|---|
| Code licence | **Apache-2.0** (LICENSE file) [V] |
| Weights licence | **Not established.** README badge "Weights – TexTeller3.0" links to Hugging Face [V]; the Apache-2.0 badge is the repository's. Card [X]. R8.1 saw Apache-2.0 on most snapshots and MIT on one [S] |
| Training-data restrictions | 80 M-formula dataset published on Hugging Face [V]. README: "the handwritten* subset of this dataset is collected from existing open-source handwritten datasets (**including both training and test sets**)" [V]. A commented-out README note states that the open-source TexTeller 3.0 model **includes the test sets of these benchmarks** and must not be used to reproduce handwritten benchmark results [V, HTML comment in README]. Dataset licence [X] |
| Dependency licences | Not re-verified [—]. ONNX path exists (R8.1 [V]) |
| Personal / commercial / redistribution | Undetermined until the weights card is read. Constituent handwritten datasets (CROHME and others) are research-use [S] |
| Offline / hardware | Offline after download [I]. Size [X]; Agent 7 class estimate 0.5–1.5 GB RAM [E, Agent 7] |
| Published results | **None in the README** [V-absent]. A technical report (arXiv 2508.09220) is referenced [V] but unreachable [X] |
| R8.1 correction | **Handwriting status:** R8.1 said handwriting was "still listed as planned". Today the Plans list marks *Handwritten formulas support* as **done** [V]. **New risk:** because the public checkpoint was trained on benchmark test sets, any public-benchmark number for it is contaminated. Only measurement on the owner's own synthetic pages (stage R5) is meaningful |

### 1.3 Qwen3-VL small variants (2B / 4B / 8B)

| Item | Finding |
|---|---|
| Code licence | **Apache-2.0** (`QwenLM/Qwen3-VL` LICENSE) [V]. The `QwenLM/Qwen2.5-VL` raw README is byte-identical to Qwen3-VL's: the repository has been redirected [V, observation] |
| Weights licence | **Not established.** README links 2B, 4B and 8B Instruct/Thinking models on Hugging Face (released 2025-10) [V]; cards [X]. R8.1: 4B Apache-2.0 [2]; 2B and 8B unverified |
| Training-data restrictions | Not disclosed in the README [V-absent] |
| Dependency licences | `transformers` Apache-2.0 [V]; Ollama MIT [V]; vLLM [—] |
| Personal / commercial / redistribution | Undetermined (weights card) |
| Offline / hardware | Ollama tags `qwen3-vl:2b/4b/8b` [S]; ollama.com [X]. The README's only VRAM table covers **Qwen2.5-VL** (theoretical minimum, `transformers`): 3B BF16 5.75 GB, INT8 2.87 GB, INT4 1.44 GB, "actual usage typically at least 1.2× higher" [V]. **That table sits inside an HTML comment in the README**, so it may be stale [V] |
| Published results | Vendor claim: "Expanded OCR: supports 32 languages… robust in low light, blur and tilt" [V]. **No handwriting or handwritten-maths metric** [V-absent] |
| R8.1 correction | None; the evidence gap remains |

### 1.4 SmolVLM

| Item | Finding |
|---|---|
| Code licence | **Apache-2.0** (`huggingface/smollm` LICENSE) [V] |
| Weights licence | **Not established.** README: "Fully open model, open weights + full training details including public data mixture" [V, vendor claim]; card [X] |
| Training-data restrictions | Described as a public data mixture [V]; licences of the mixture [X] |
| Dependency licences | `transformers` Apache-2.0 [V] |
| Personal / commercial / redistribution | Undetermined (weights card) |
| Offline / hardware | Variant sizes are not stated in the GitHub READMEs [V-absent]; 256 M / 500 M / 2.2 B from search excerpts [S] |
| Published results | **No OCR or handwriting numbers** in the GitHub READMEs [V-absent] |
| R8.1 correction | R8.1 had not reviewed SmolVLM (open question 6). Now reviewed, with no evidence for handwriting |

### 1.5 Florence-2 (base / large)

| Item | Finding |
|---|---|
| Code licence | **No primary GitHub source.** `microsoft/Florence-2` has no README or LICENSE on `main` or `master` (HTTP 404) [V-absent]. Code and weights are distributed through Hugging Face [X] |
| Weights licence | **Conflicting and unverified**: MIT tag on Hugging Face [S] vs a non-commercial statement on an NVIDIA catalogue page [2] |
| Training-data restrictions | [X] |
| Published results | No handwriting numbers [—] |
| Verdict | **Not recommendable** until the Hugging Face card is read and the conflict is resolved |

### 1.6 Uni-MuMER (handwritten maths via a fine-tuned vision-language model)

| Item | Finding |
|---|---|
| Code licence | **Apache-2.0** (LICENSE file) [V]. The README's own "License" section is commented out [V] |
| Weights licence | **Not established.** Model zoo links Hugging Face repositories [V]; cards [X]. Every variant is a fine-tune of a Qwen base model, so the base model's terms are expected to apply [I] |
| Training-data restrictions | Prepares CROHME, CROHME 2023, HME100K, MNE and **MathWriting** data [V]. MathWriting is CC BY-NC-SA 4.0 (R8.1 [V]); CROHME is research use [S]. Whether the released weights carry NC/SA obligations is **undetermined** [I] |
| Dependency licences | vLLM inference [V, R8.1]; Qwen3.5 variants need `transformers >= 5.0.0` [V] |
| Personal / commercial / redistribution | Personal: undetermined. Commercial or redistribution: **not advisable** without the cards (NC/SA data plus base-model terms) [I] |
| Offline / hardware | **New smaller variants** [V]: Qwen3-VL-2B (2.1 B), Qwen3.5-2B (2.2 B), Qwen2.5-VL-3B (3.4 B), Qwen3-VL-4B (4.4 B), Qwen3.5-4B (4.5 B), Qwen2.5-VL-7B (8.3 B). Windows support not stated [V-absent] |
| Published results | ExpRate on CROHME 2014 / 2016 / 2019 **82.25 / 78.29 / 79.82 %**; CROHME 2023 **69.52 %** (first reported configuration) [V]. Model zoo averages [V]: Qwen3-VL-2B **72.49 %** ExpRate, **80.35 %** CDM ExpRate; Qwen3.5-2B 73.09 / 81.15 %; Qwen2.5-VL-3B 72.19 / 80.75 %; Qwen3-VL-4B 72.11 / 80.67 % |
| R8.1 correction | **New:** 2-billion-parameter variants exist. They are the only strong handwritten-maths candidates in the 4 GB VRAM class. They are still gated by weights licence and measurement |

## 2. Other lightweight candidates (re-checked or new)

| Candidate | Code licence | Weights licence | Training data / notes | Handwriting evidence | Verdict |
|---|---|---|---|---|---|
| **GOT-OCR 2.0** | **No LICENSE file** in the repository [V-absent]; README badge "Code License Apache-2.0" links **another project's** licence file [V] | [X] | README badge: **Data License CC BY-NC 4.0** [V] | None published [V-absent] | **Downgraded** from R8.1's "Apache-2.0 [V]": no licence file exists. Not recommendable |
| **PaddleOCR / PP-OCRv5 / PP-FormulaNet** | Apache-2.0 [V] | Released under the project [V, README "Apache 2.0"] | Internal datasets (R8.1) | Weak handwriting by its own numbers (R8.1 [V]) | Printed text only |
| **pix2tex / LaTeX-OCR** | MIT [V] | MIT (R8.1) | Rendered formulas | Handwriting "kinda done" [V] | Not for handwriting |
| **Nougat** | MIT [V] | **CC-BY-NC** [V] | Printed papers | — | Excluded |
| **BTTR** | MIT [V] | No released weights (R8.1) | CROHME | CROHME baseline | Research baseline only |
| **CoMER** | **No licence file** [V-absent] | — | CROHME | CROHME [S] | Blocked (licence) |
| **PosFormer** | **No LICENSE file**; README: "only free for academic research purposes and licensed under the 2-clause BSD License"; to-do item "update LICENSE file" [V] | Same | CROHME | Relative claims only | Blocked (academic only, contradictory) |
| **TAMER** | **No licence file and no licence statement** [V-absent] | Checkpoints in repository | CROHME, HME100K | CROHME [V, R8.1] | Blocked (no licence) |
| **Docling / SmolDocling / granite-docling** | MIT (Docling code) [V]; "for individual model usage, refer to the model licenses" [V] | [X] | Printed documents | None | Printed-document conversion only |
| **Tesseract** | Apache-2.0 [V] | Same | Printed | FAQ: handwriting "won't work very well" (R8.1 [V]) | Printed only |
| **surya** (new) | Apache-2.0 [V] | **Modified AI Pubs Open Rail-M**: "free for research, personal use, and startups under $5M funding/revenue" [V] | — | README sends "hard documents (handwriting, complex tables, math)" to the vendor's **hosted API** [V] | Personal use permitted by the stated terms; vendor itself signals weak handwriting; hosted API excluded (cloud, paid) |
| **docTR** (new) | Apache-2.0 [V] | [X] | — | Printed focus | Printed text only |
| **moondream 2B / 0.5B** (new) | Apache-2.0 [V] | [X] (not stated in README) | — | No OCR or handwriting numbers [V-absent] | Unverified; low priority |
| **InternVL** (new) | MIT [V]; "parts… contain code and models from other sources, which are subject to their respective licenses" [V] | [X] | — | No handwriting numbers in README | Unverified; low priority |
| **olmOCR** (new) | Apache-2.0 [V] | [X] | — | README claims "support for equations, tables, handwriting" [V, vendor claim] | 7B-class base [I, not verified]: exceeds the 4 GB VRAM budget alongside anything else |
| **Pix2Text** (new) | MIT [V] | [X] | — | — | Unverified |
| **MinerU** (new) | **Not plain Apache-2.0**: Apache-2.0 plus additional terms: separate commercial licence above 100 M monthly active users or USD 20 M monthly revenue; attribution for online services; automatic termination if breached [V] | [X] | — | Printed documents | Printed documents only; note the extra terms |
| **Seshat** (strokes → LaTeX) | GPL-3.0 [V] | n/a | CROHME 2014 | Online strokes | Only if strokes are available; GPL obligations |
| **kraken / PyLaia** | Apache-2.0 / MIT [V] | Models vary | — | Needs training | Not without a training effort |
| **InkSight** | Apache-2.0 [V] | Released on Hugging Face (2024-10) [V]; licence [X] | — | Not a recognizer | Not needed |

**Runtimes** (dependency licences): Ollama MIT [V]; ONNX Runtime MIT [V]; Hugging Face `transformers` Apache-2.0 [V]; PyTorch, llama.cpp and vLLM not re-verified [—].

## 3. Corrections to R8.1 (applied in docs/agent8/MODEL-RESEARCH.md §5)

1. **TexTeller handwriting:** now listed as supported in the Plans list. Its training set includes public handwriting **test** sets, so public benchmark numbers for the released checkpoint are unusable.
2. **GOT-OCR 2.0 code licence:** downgraded from "Apache-2.0 [V]" to "badge only, no licence file".
3. **Uni-MuMER:** 2-billion-parameter variants (Qwen3-VL-2B and Qwen3.5-2B bases) now published, with model-zoo averages.
4. **SmolVLM:** reviewed (R8.1 open question 6); no handwriting evidence.
5. **New candidates reviewed:** surya (personal use permitted by the stated weights terms), MinerU (non-standard licence), docTR, moondream, InternVL, olmOCR, Pix2Text.
6. **Qwen VRAM table:** the only vendor VRAM table found covers Qwen2.5-VL and is commented out of the README.

## 4. Installation status

| Status | Candidates |
|---|---|
| **Cleared for installation** | **None.** No weights licence could be read on its primary source |
| Eligible for the owner's licence review (code licence permissive, task relevant) | TrOCR (small, base), TexTeller, Uni-MuMER-Qwen3-VL-2B, Qwen3-VL-2B/4B, SmolVLM, PaddleOCR (printed only) |
| Licence review must resolve a conflict first | Florence-2 (MIT vs non-commercial), GOT-OCR 2.0 (no licence file, NC data) |
| Blocked by licence | CoMER, TAMER (no licence), PosFormer (academic only), Nougat (non-commercial weights), MyScript (commercial; R8.6: evaluation under the developer licence, daily use needs MyScript's licence, see docs/agent8/RECOGNITION-RECOVERY.md §6) |
| Not suited to the task | Tesseract, docTR, Docling family, MinerU, pix2tex (printed or rendered input only) |

## 5. Owner action needed (blocker B-A1)

Allow read access to `huggingface.co`, `arxiv.org` and `ollama.com` for a research session, or read the model cards yourself and record, for each model in §4's second row:
- the exact weights licence text;
- any use restriction (non-commercial, acceptable-use policy, revenue threshold);
- the training data the card names;
- the file size of the chosen quantization.

## 6. Files read (all on 2026-12-15, `raw.githubusercontent.com`)

LICENSE (or LICENSE.md) and README.md of:
- `microsoft/unilm` (and `trocr/README.md`), `OleehyO/TexTeller`, `QwenLM/Qwen3-VL`, `QwenLM/Qwen2.5-VL`;
- `huggingface/smollm` (and `vision/README.md`), `BFlameSwift/Uni-MuMER`, `Ucas-HaoranWei/GOT-OCR2.0`, `PaddlePaddle/PaddleOCR`;
- `lukas-blecher/LaTeX-OCR`, `Green-Wood/BTTR`, `Green-Wood/CoMER`, `SJTU-DeepVisionLab/PosFormer`, `qingzhenduyu/TAMER`;
- `docling-project/docling`, `facebookresearch/nougat`, `tesseract-ocr/tesseract`, `datalab-to/surya`, `mindee/doctr`;
- `vikhyat/moondream`, `OpenGVLab/InternVL`, `allenai/olmocr`, `breezedeus/Pix2Text`, `opendatalab/MinerU`;
- `ollama/ollama`, `mittagessen/kraken`, `jpuigcerver/PyLaia`, `falvaro/seshat`, `google-research/inksight`;
- `huggingface/transformers`, `microsoft/onnxruntime`.

`microsoft/Florence-2` returned HTTP 404 for both files on both branches. The CoMER and kraken READMEs were not at the repository root on `main` or `master`.

<!-- Agent 8 (R8.1) source log. Collected 2026-12-15 by generic public web searches and GitHub page
     reads only. No repository content, notebook data or user information was sent to any service.
     Nothing was downloaded, installed or run. Summarised MODEL-RESEARCH.md cites this file. -->

# Offline handwriting / math recognition: verified model facts

Retrieved 2026-12-15. Network constraint: in this sandbox only **github.com** could be fetched directly. arxiv.org, huggingface.co, ollama.com, ibm.com, ecva.net, zenodo.org, fki.tic.heia-fr.ch, isical.ac.in, tesseract-ocr.github.io and hf-mirror.com failed DNS resolution because the session network does not allow them.

Tags:
- **[primary]** means the page itself was fetched and read.
- **[primary-snippet]** means the fact comes from a search-engine excerpt of a primary page (arXiv, HF card, official site) that could not be fetched. Re-check it before citing.
- **[secondary]** means a third-party page.

The summarising tool can misread pages, so check any number before it goes into a decision document.

---

## 1. TrOCR (microsoft)
- **Task:** text OCR with an encoder-decoder (DeiT/BEiT-initialised image encoder, UniLM/RoBERTa-initialised text decoder). The HF card says: "You can use the raw model for optical character recognition (OCR) on single text-line images." Input is a **single text-line image**. Source: https://huggingface.co/microsoft/trocr-small-handwritten [primary-snippet]
- **IAM handwriting, cased CER (lower is better):** from the official repo README table. https://github.com/microsoft/unilm/tree/master/trocr [primary]

  | Model | Params | IAM CER |
  |---|---|---|
  | TrOCR-Small | 62M | 4.22 |
  | TrOCR-Base | 334M | 3.42 |
  | TrOCR-Large | 558M | 2.89 |

  These match search excerpts of arXiv 2109.10282 [primary-snippet]. The paper PDF itself was not fetched.
- **Code license:** MIT (unilm repo LICENSE). https://github.com/microsoft/unilm/blob/master/LICENSE [primary]
- **Weights license:** not verified. No license field appeared in the HF card excerpts, and an open HF discussion asks about commercial use. https://huggingface.co/microsoft/trocr-small-handwritten/discussions/4 [primary-snippet]
- **Weights:** HF `microsoft/trocr-small-handwritten`, `microsoft/trocr-base-handwritten`, `microsoft/trocr-large-handwritten` (HF ids shown in search results [primary-snippet]). An ONNX conversion `Xenova/trocr-small-handwritten` exists [secondary, community].
- **Windows/CPU/ONNX (official):** not verified.
- **Limitations:** single text-line input (HF card). The models are fine-tuned on IAM, which is English. The README does not list limitations.

## 2. TexTeller (OleehyO)
- **Task:** image to LaTeX for formulas. It also has paragraph recognition and a formula detector. https://github.com/OleehyO/TexTeller [primary]
- **Code license:** Apache-2.0. [primary, GitHub]
- **Weights license:** the HF repo `OleehyO/TexTeller` is tagged apache-2.0 in most snapshots, but one cached file page showed MIT. Treat this as not fully verified. https://huggingface.co/OleehyO/TexTeller [primary-snippet]
- **Handwriting:** the 3.0 changelog says it adds "Support scanned image, handwritten formulas, English(Chinese) mixed formulas". However, "Handwritten formulas support" also still appears in the README plans list, so the status is ambiguous. The handwritten training subset came from open-source handwritten datasets, including their test sets, so the authors warn that test labels must be filtered. [primary, GitHub]
- **Metrics:** none in the README; it makes only qualitative claims. Not verified.
- **Size:** not stated on GitHub. `OleehyO/TexTeller_en` shows about 0.3B params, and the main model.safetensors is about 1.19 GB. [primary-snippet]
- **ONNX:** yes. The server has a `--use-onnx` flag (ONNX Runtime). Windows and CPU support are not explicitly stated. [primary]
- **Limitations:** paragraph mode "cannot restore the structure of a document". [primary]

## 3. Tesseract OCR
- **License:** Apache-2.0. https://github.com/tesseract-ocr/tesseract [primary]
- **Handwriting:** the official FAQ says: "You can, but it won't work very well, as Tesseract is designed for printed text. Look for projects focused on handwriting recognition." https://github.com/tesseract-ocr/tessdoc/blob/main/FAQ.md [primary]
- **Windows:** the README references a signed Windows installer and Windows executables. [primary]

## 4. PaddleOCR (3.x, PP-OCRv5, PP-FormulaNet)
- **License:** Apache 2.0 ("This project is released under the Apache 2.0 license"). https://github.com/PaddlePaddle/PaddleOCR [primary]
- **Handwriting claim:** PP-OCRv5 "upgraded recognition capabilities for challenging scenarios such as complex Chinese and English handwriting". https://github.com/PaddlePaddle/PaddleOCR/blob/main/docs/version3.x/algorithm/PP-OCRv5/PP-OCRv5.en.md [primary]
- **Handwritten recognition accuracy** on Paddle's internal evaluation set (same page). The metric is reported as accuracy, so higher is better:
  - PP-OCRv5_server_rec: 0.5807 (handwritten Chinese), 0.5806 (handwritten English)
  - PP-OCRv5_mobile_rec: 0.4166 (handwritten Chinese), 0.4944 (handwritten English)
  - PP-OCRv4_server_rec: 0.3626 (handwritten Chinese), 0.2661 (handwritten English)
- **Handwritten detection** (same page): PP-OCRv5_server_det 0.803 (Chinese), 0.841 (English). [primary]
- **PP-FormulaNet** (internal test set; En-BLEU / Zh-BLEU / storage size). https://github.com/PaddlePaddle/PaddleOCR/blob/main/docs/version3.x/module_usage/formula_recognition.en.md [primary]
  - PP-FormulaNet-S: 87.00 / 45.71 / 224 MB
  - PP-FormulaNet-L: 90.36 / 45.78 / 695 MB
  - PP-FormulaNet_plus-S: 88.71 / 53.32 / 248 MB
  - PP-FormulaNet_plus-M: 91.45 / 89.76 / 592 MB
  - PP-FormulaNet_plus-L: 92.22 / 90.64 / 698 MB
  - UniMERNet: 85.91 / 43.50 / 1530 MB
  - LaTeX_OCR_rec: 74.55 / 39.96 / 99 MB
- **Formula handwriting and ExpRate:** only UniMERNet's training data is described as including handwritten formulas. No ExpRate or CROHME numbers are given. [primary]
- **Windows/CPU/ONNX:** the C++ deployment supports Linux and Windows, models can be converted to ONNX and run with ONNX Runtime, and CPU inference via OpenVINO is mentioned. [primary, README]
- **Sizes:** the PP-OCRv5 multilingual recognition model has "only 2M parameters". PaddleOCR-VL is 0.9B, and the README says it suits "handwritten text and historical documents" but gives no handwriting numbers there. [primary]

## 5. pix2tex / LaTeX-OCR (lukas-blecher)
- **License:** MIT. https://github.com/lukas-blecher/LaTeX-OCR [primary]
- **Task:** formula image (crop) to LaTeX.
- **Handwriting:** a TODO item reads "support handwritten formulae (kinda done, see training colab notebook)", so handwriting support is partial and experimental. The model is primarily for rendered or printed formulas. [primary]
- **Metrics:** BLEU 0.88, normalized edit distance 0.10, token accuracy 0.60, on the author's own test set. [primary]
- **Size, Windows, CPU:** not stated.

## 6. Nougat (facebookresearch)
- **Code license:** MIT. **Weights license:** "Nougat model weights are licensed under CC-BY-NC" (non-commercial). https://github.com/facebookresearch/nougat [primary]
- **Checkpoints:** 0.1.0-small (default) and 0.1.0-base. Parameter counts are not stated in the README.
- **Limitations:** "works best with English papers"; "Chinese, Russian, Japanese etc. will not work". It is trained on arXiv and PMC papers, so it targets printed academic PDF pages. Handwriting is not mentioned. CPU use is possible but can cause false-positive failure detection (`--no-skipping` is suggested). [primary]

## 7. Handwritten math expression recognition (HMER): BTTR, CoMER, PosFormer, TAMER
All four take offline formula-crop images, typically CROHME-rendered single expressions.

**BTTR**
- ICDAR 2021, arXiv 2105.02412.
- Code: MIT. The repo is archived and gives no pretrained weights or results in the README. https://github.com/Green-Wood/BTTR [primary]
- ExpRate as quoted in the TAMER README: CROHME 2014 53.96, 2016 52.31, 2019 52.96; HME100K 64.1. [primary repo of a later paper, so a citation table]

**CoMER**
- ECCV 2022, arXiv 2207.04410.
- Paper ExpRate: CROHME 2014 **59.33**, 2016 **59.81**, 2019 **62.97**. [primary-snippet from arXiv abstract]
- The TAMER README reports a re-run CoMER† of 58.38±0.62 / 56.98±1.41 / 59.12±0.43, and HME100K 68.12. [primary, TAMER repo]
- Code license: not verified. The README states none and /LICENSE returned 404. Weights: a CoMER(Fusion) checkpoint is in `lightning_logs/version_0`. https://github.com/Green-Wood/CoMER [primary]

**PosFormer**
- ECCV 2024, arXiv 2407.07764.
- License: "only free for academic research purposes and licensed under the 2-clause BSD License" (**academic-only**). The LICENSE file is marked TODO to update.
- A CROHME checkpoint is provided. https://github.com/SJTU-DeepVisionLab/PosFormer [primary]
- Absolute ExpRate: **not verified**. The abstract claims gains of +2.03 / +1.22 / +2.00 points on CROHME 2014 / 2016 / 2019 over the previous state of the art. [primary-snippet]

**TAMER**
- AAAI 2025, arXiv 2408.08578.
- ExpRate: CROHME 2014 **61.23±0.42**, 2016 **60.26±0.78**, 2019 **61.97±0.54**; HME100K 68.52, and **69.50** with fusion.
- Code license: not stated. Checkpoints are in `lightning_logs`. https://github.com/qingzhenduyu/TAMER [primary]

## 8. Uni-MuMER (arXiv 2505.23566, NeurIPS 2025)
- **Base model:** full fine-tune of **Qwen2.5-VL-3B**. https://github.com/BFlameSwift/Uni-MuMER [primary]
- **Exact-match ExpRate:** CROHME 2014 **82.25**, 2016 **78.29**, 2019 **79.82**; HME100K **69.50**. [primary, README]
- **CDM ExpRate:** 85.40 / 80.90 / 82.70 / 72.50. [primary, README]
- **Abstract:** 79.74% average on CROHME, +41.79 points over zero-shot Qwen2.5-VL, +24.42 over Gemini2.5-flash, +16.31 over SSAN. [primary-snippet]
- **Code license:** Apache-2.0. [primary]
- **Weights:** HF `phxember/Uni-MuMER-Qwen2.5-VL-3B`. A 7B variant is listed by Featherless [secondary].
- **Weights license:** not verified. A third party lists apache-2.0 [secondary], but the base Qwen2.5-VL-3B uses the Qwen Research License (see section 11), which likely governs derivatives.
- **Inference:** vLLM. Hardware for 3B inference is not stated. Training newer variants needs 8x A100 80GB (ZeRO-3). [primary]

## 9. Florence-2 (microsoft/Florence-2-base, -large)
- **License:** the HF repo is tagged MIT and contains a LICENSE file. https://huggingface.co/microsoft/Florence-2-large [primary-snippet]
- NVIDIA's NIM page says "ready for non-commercial use", which conflicts with the MIT tag. https://docs.api.nvidia.com/nim/reference/microsoft-florence-2 [secondary]
- **Sizes:** base 0.23B, large 0.77B. [primary-snippet / secondary]
- **Tasks:** `<OCR>` and `<OCR_WITH_REGION>` (quad boxes plus labels). [primary-snippet]
- **Handwriting accuracy:** not verified. No official GitHub repo exists (github.com/microsoft/Florence-2 returns 404).

## 10. GOT-OCR 2.0
- **Code:** Apache 2.0. **Training data:** CC BY-NC 4.0 (badge "Data License-CC BY NC 4.0"). https://github.com/Ucas-HaoranWei/GOT-OCR2.0 [primary]
- **Weights license:** HF repos are tagged apache-2.0. [primary-snippet; not directly read]
- **HF ids:** `ucaslcl/GOT-OCR2_0`, `stepfun-ai/GOT-OCR2_0`, and Transformers-native `stepfun-ai/GOT-OCR-2.0-hf`. [primary]
- **Scope:** the paper abstract treats "plain texts, math/molecular formulas, tables, charts, sheet music, geometric shapes" as characters, with formatted output (markdown/tikz/smiles/kern). arXiv 2409.01704 [primary-snippet]
- **Handwriting claim:** not verified.
- **Size:** the HF page shows 716M params (BF16) [primary-snippet]. A "580M" figure is not verified.
- **CPU/Windows:** not officially supported. Install assumes CUDA 11.8 and flash-attn, and the CPU port is third-party. [primary]

## 11. Qwen2.5-VL and Qwen3-VL
- **Qwen2.5-VL-3B-Instruct:** HF license `qwen-research`, under the "Qwen RESEARCH LICENSE AGREEMENT" dated 2024-09-19. The commercial restriction is reported by a secondary source. https://huggingface.co/Qwen/Qwen2.5-VL-3B-Instruct/blob/main/LICENSE [primary-snippet]
- **Qwen2.5-VL-7B-Instruct:** HF license apache-2.0. https://huggingface.co/Qwen/Qwen2.5-VL-7B-Instruct [primary-snippet]
- **GitHub repo** (QwenLM/Qwen2.5-VL) is Apache-2.0 and gives no per-size license. It claims OCR in 32 languages. Handwriting is not mentioned. https://github.com/QwenLM/Qwen2.5-VL [primary]
- **Qwen3-VL:** sizes 2B, 4B, 8B, 32B (Instruct and Thinking), plus 30B-A3B and 235B-A22B MoE. The repo is Apache-2.0. Handwriting is not mentioned, and Ollama is not mentioned. https://github.com/QwenLM/Qwen3-VL [primary]
  - Per-size HF license: 4B is reported as Apache-2.0 by secondary sources (Voxel51, mlx-community). 2B and 8B HF card licenses are **not verified**.
- **Ollama** (search excerpts only; ollama.com was not fetchable) [primary-snippet]:
  - `qwen2.5vl:3b` about 3.2GB and `qwen2.5vl:7b` about 6.0GB, 125K context; 7B requires Ollama 0.7.0. https://ollama.com/library/qwen2.5vl
  - `qwen3-vl:2b` about 1.9GB, `qwen3-vl:4b` about 3.3GB, `qwen3-vl:8b` listed (about 6.1GB, uncertain); requires Ollama 0.12.7. https://ollama.com/library/qwen3-vl

## 12. SmolDocling and granite-docling
- **SmolDocling-256M-preview:** 256M params, Apache-2.0, base model Idefics3. It has a formula-to-LaTeX prompt ("Convert formula to LaTeX.") and is superseded by granite-docling-258M. https://huggingface.co/docling-project/SmolDocling-256M-preview , arXiv 2503.11576 [primary-snippet]
- **granite-docling-258M:** Apache 2.0 per IBM's announcement (not fetched) [primary-snippet]. Equation benchmark numbers are not verified. https://huggingface.co/ibm-granite/granite-docling-258M
- **Docling library:** MIT; "Works on macOS, Linux and Windows ... x86_64 and arm64". Handwriting is not mentioned. https://github.com/docling-project/docling [primary]
- **SmolVLM:** not checked (no time and HF was blocked).

## 13. MathWriting (Google, arXiv 2404.10690)
- **Data:** online ink (touch-point sequences) with LaTeX labels.
- **Size:** 230k human-written plus 400k synthetic samples [primary-snippet]. The full archive is 2.9 GB, with a 1.5 MB excerpt. https://github.com/google-research/google-research/tree/master/mathwriting [primary]
- **License:** data is **CC BY-NC-SA 4.0** (non-commercial); code is Apache 2. [primary]
- **Baselines** (test CER) [primary-snippet]:
  - CTC Transformer, ink input, 35M params: 5.56 (valid 4.41)
  - PaLI, image plus ink, 700M params: 5.95 (valid 4.47)
  - Google Document AI OCR, image input: 7.17 (valid 6.50)

## 14. CROHME, IAM, IAM-OnDB access terms
- **IAM Handwriting DB:** "non-commercial research purpose only"; registration is requested; cite Marti & Bunke 2002. https://fki.tic.heia-fr.ch/databases/iam-handwriting-database [primary-snippet]
- **IAM-OnDB:** same non-commercial research terms, with registration. https://fki.tic.heia-fr.ch/databases/iam-on-line-handwriting-database [primary-snippet]
- **CROHME:** "freely available only for research purpose without any commercial use"; Creative Commons for academic and research use (exact variant not named). https://www.isical.ac.in/~crohme/CROHME_data.html [primary-snippet]
  - The TC11 2019 package (364 MB) covers 2011 to 2019. CROHME 2023 is on Zenodo record 8428035; its license is not verified.

## 15. Seshat
- **License:** GPL-3.0. https://github.com/falvaro/seshat [primary]
- **Task:** C++ CLI that turns online strokes (InkML or SCGINK) into LaTeX, InkML or MathML. It was among the top systems at CROHME 2014.
- **Platform:** "only been tested in Linux". Needs Boost and Xerces-c. [primary]

## 16. kraken and PyLaia
- **kraken:** Apache-2.0. "turn-key OCR system optimized for historical and non-Latin script material", with trainable layout analysis and recognition. Runs on "Linux or Mac OS X"; Windows is not listed. Models come from Zenodo. https://github.com/mittagessen/kraken [primary]
- **PyLaia:** MIT. "deep learning toolkit for handwritten document analysis". Development has moved to Teklia's fork. The README gives no benchmarks. https://github.com/jpuigcerver/PyLaia [primary]

## 17. InkSight (google-research)
- **Code:** Apache 2.0. **Weights and dataset license:** not stated in the README.
- **Task:** photo of handwriting to digital ink (offline-to-online derendering), word-level and full-page.
- **Weights:** HF `Derendering/InkSight-Small-p` (CPU/GPU). Dataset `Derendering/InkSight-Derenderings`.
- "Not an officially supported Google product". TensorFlow 2.20.
- Source: https://github.com/google-research/inksight [primary]

## 18. MyScript iink SDK
- **Commercial:** the development license is royalty-free for developing and testing only. Distribution needs a commercial agreement, and pricing is by quote.
  - https://developer.myscript.com/legal-docs/License-terms-of-use-and-sale-v7.pdf [primary-snippet]
  - https://developer-support.myscript.com/support/discussions/topics/16000031363 [primary-snippet]
- **R8.6:** iink 4.6.0 and the Developer T&C V.9 (December 2026), read on nuget.org. Facts and sources: docs/agent8/RECOGNITION-RECOVERY.md §3, §6 and §12.

## 19. rmscene and reMarkable export
- **rmscene:** MIT. Reads reMarkable **v6 .rm** files (software 3.x); unknown blocks become `UnreadableBlock`. It reads files but does not render them; the README points to `rmc` for SVG/PDF/Markdown. https://github.com/ricklupton/rmscene [primary]
- **Official reMarkable export:** the support article lists export as **PDF, PNG, SVG**. https://support.remarkable.com/articles/Knowledge/importing-and-exporting-files [primary-snippet]
  - **Whether exported PDF strokes are vector or raster is not stated** in any official page found.

---

## All URLs consulted
- Fetched successfully (github.com):
  - https://github.com/microsoft/unilm/tree/master/trocr
  - https://github.com/microsoft/unilm/blob/master/LICENSE
  - https://github.com/OleehyO/TexTeller
  - https://github.com/tesseract-ocr/tesseract
  - https://github.com/tesseract-ocr/tessdoc/blob/main/FAQ.md
  - https://github.com/PaddlePaddle/PaddleOCR
  - https://github.com/PaddlePaddle/PaddleOCR/blob/main/docs/version3.x/algorithm/PP-OCRv5/PP-OCRv5.en.md
  - https://github.com/PaddlePaddle/PaddleOCR/blob/main/docs/version3.x/module_usage/formula_recognition.en.md
  - https://github.com/lukas-blecher/LaTeX-OCR
  - https://github.com/facebookresearch/nougat
  - https://github.com/Green-Wood/CoMER
  - https://github.com/Green-Wood/BTTR
  - https://github.com/SJTU-DeepVisionLab/PosFormer
  - https://github.com/qingzhenduyu/TAMER
  - https://github.com/BFlameSwift/Uni-MuMER
  - https://github.com/Ucas-HaoranWei/GOT-OCR2.0
  - https://github.com/QwenLM/Qwen2.5-VL
  - https://github.com/QwenLM/Qwen3-VL
  - https://github.com/google-research/inksight
  - https://github.com/ricklupton/rmscene
  - https://github.com/mittagessen/kraken
  - https://github.com/jpuigcerver/PyLaia
  - https://github.com/falvaro/seshat
  - https://github.com/google-research/google-research/tree/master/mathwriting
  - https://github.com/docling-project/docling
- Fetch failed (404): https://github.com/Green-Wood/CoMER/blob/master/LICENSE, https://github.com/microsoft/Florence-2
- Blocked by DNS (only search excerpts used): arxiv.org (2109.10282, 2207.04410, 2407.07764, 2408.08578, 2505.23566, 2404.10690, 2409.01704, 2503.11576), huggingface.co (trocr-*, TexTeller, Florence-2-large, GOT-OCR2_0, Qwen2.5-VL-3B/7B, Qwen3-VL-4B, SmolDocling, granite-docling), ollama.com/library/qwen2.5vl, ollama.com/library/qwen3-vl, ibm.com granite-docling announcement, ecva.net, zenodo.org/records/8428035, fki.tic.heia-fr.ch, isical.ac.in/~crohme, tesseract-ocr.github.io, hf-mirror.com
- Search excerpts, other: docs.api.nvidia.com Florence-2, developer.myscript.com, support.remarkable.com, featherless.ai, docs.voxel51.com

## Facts NOT verified
- TrOCR weights license (HF license field).
- TrOCR official Windows/CPU/ONNX statements.
- TexTeller metrics, parameter count (the 0.3B figure is only a snippet), definitive weights license, and current handwriting status.
- PP-FormulaNet ExpRate on CROHME or handwritten formulas (none published on the page read).
- pix2tex model size.
- Nougat parameter counts.
- CoMER code license (no LICENSE file found).
- TAMER code license.
- PosFormer absolute ExpRate and HME100K result.
- BTTR's own paper numbers (only the citation table in TAMER).
- Uni-MuMER weights license, and hardware needed for 3B inference.
- Florence-2 handwriting accuracy; the MIT-vs-non-commercial conflict.
- GOT-OCR handwriting claims and exact parameter count.
- Qwen3-VL 2B and 8B HF card licenses.
- Ollama tag sizes (snippets only).
- Any official handwriting benchmark for Qwen VL models.
- granite-docling equation metrics and handwriting support.
- SmolVLM (not checked).
- CROHME exact CC license variant; CROHME 2023 Zenodo license.
- InkSight weights license.
- Whether reMarkable PDF export keeps strokes as vectors.

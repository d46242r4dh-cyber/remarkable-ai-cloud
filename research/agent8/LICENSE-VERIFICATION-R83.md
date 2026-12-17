# Licence verification, R8.3 Part A (Agent 8)

**Date:** 2026-12-15. **Status:** research only. No weights were downloaded, installed or run. Only public LICENSE, NOTICE and README text files were read, from `raw.githubusercontent.com`. Nothing about this project, its owner or its repository was sent to any external service.

This file **adds to** `LICENSE-VERIFICATION.md` (R8.2) and does not replace it. R8.2 has the per-model findings: published results, hardware and R8.1 corrections. This file adds four things:

- exact source references (file hashes) so a later reader can tell whether a licence changed;
- code, weights and training-data licences as **separate** columns;
- attribution and acceptable-use obligations;
- the chain of upstream models each candidate depends on.

Not legal advice. "Personal" means private, non-commercial local use by the owner.

## 1. Network re-check (blocked sources, recorded rather than circumvented)

| Host | 2026-12-15 R8.3 result | Effect |
|---|---|---|
| `raw.githubusercontent.com` | reachable | code licences, NOTICE files, READMEs |
| `huggingface.co` | **HTTP 403 from the session proxy** (host not allowed) | every weights licence, model card, dataset card and exact model revision on the Hub stays **unverified** |
| `arxiv.org`, `export.arxiv.org` | **HTTP 403** | papers: TexTeller technical report 2508.09220, Uni-MuMER, Qwen3-VL |
| `ollama.com` | **HTTP 403** | Ollama tag names, quantizations and the licence text each tag ships |
| `api.github.com` (third-party repositories) | scoped to this project only | commit SHAs of upstream repositories cannot be fetched. The **file content hash** below is the reference instead |

No workaround was attempted: no mirrors, caches or alternative fetchers. The owner can allow these hosts for a research session in the environment's network settings (blocker **B-A1**, unchanged since R8.2).

## 2. Exact source references

All files were fetched 2026-12-15 from `https://raw.githubusercontent.com/<repo>/<branch>/<file>`. SHA-256 values are the first 16 hex digits. Branch heads move, so **re-fetch and compare the hash before relying on any row**.

| Repository @ branch | File | SHA-256 (prefix) | Bytes | Licence text identified |
|---|---|---|---|---|
| microsoft/unilm @ master | LICENSE | `904dc4d8749877f1` | 1104 | MIT |
| microsoft/unilm @ master | NOTICE.md | `356d6916736c03fd` | 12138 | third-party notice: `huggingface/transformers` (Apache-2.0) only |
| microsoft/unilm @ master | README.md | `bd189eae0db9589c` | — | — |
| OleehyO/TexTeller @ main | LICENSE | `229eec032b2c84c0` | 11333 | Apache-2.0 |
| OleehyO/TexTeller @ main | README.md | `710f5d72f10456cf` | — | — |
| QwenLM/Qwen3-VL @ main | LICENSE | `c71d239df91726fc` | 11357 | Apache-2.0 (unmodified standard text) |
| QwenLM/Qwen3-VL @ main | README.md | `fc21106258c51e0b` | — | — |
| huggingface/smollm @ main | LICENSE | `c71d239df91726fc` | 11357 | Apache-2.0 (byte-identical to the Qwen3-VL file) |
| huggingface/smollm @ main | README.md | `f3c2703a7e65a22c` | — | — |
| BFlameSwift/Uni-MuMER @ main | LICENSE | `c71d239df91726fc` | 11357 | Apache-2.0 (byte-identical) |
| BFlameSwift/Uni-MuMER @ main | README.md | `031e9597115bc7a9` | — | — |
| PaddlePaddle/PaddleOCR @ main | LICENSE | `3840c5c0c61c2942` | 11376 | Apache-2.0 |
| PaddlePaddle/PaddleOCR @ main | README.md | `a6786da1d2e85e46` | — | — |
| datalab-to/surya @ master | LICENSE | `5228cdd1e10f251c` | 9135 | **code** licence file (README: code Apache-2.0; weights separate, §3) |
| datalab-to/surya @ master | README.md | `559745f652d4ef07` | — | — |

No NOTICE file was found at the repository root for TexTeller, Qwen3-VL, smollm, Uni-MuMER, PaddleOCR or surya. A missing root NOTICE does not rule out NOTICE files inside weights repositories on the Hub; those could not be checked.

## 3. Code, weights and training data, kept separate

Tags: **[V]** read today in the referenced file; **[V-absent]** the file was read and does not say; **[X]** the primary source is blocked; **[I]** Agent 8 inference.

| Candidate (exact version names seen) | Code licence | Weights licence | Training-data terms | Upstream model dependencies |
|---|---|---|---|---|
| **TrOCR** `trocr-small-handwritten.pt` (62 M), `trocr-base-handwritten.pt` (334 M), `trocr-large-handwritten.pt` (558 M); also stage1, printed and str checkpoints [V] | MIT [V] | **unknown**: README states none [V-absent]; Hub card [X] | IAM fine-tuning: non-commercial research terms (R8.1, search excerpt) | "pre-trained image Transformer and text Transformer models" [V]. Decoder initialised from RoBERTa (`--decoder-pretrained roberta2`), or from a UniLM model for small (`--decoder-pretrained unilm`) [V, README fine-tuning commands]. Which image encoder checkpoints are used is not named in the README [V-absent]; the paper says BEiT/DeiT (R8.1 [S]). Built on fairseq [V] |
| **TexTeller 3.0** (Hub `OleehyO/TexTeller`); separate benchmark model `OleehyO/TexTeller_en` referenced in a commented-out README line [V] | Apache-2.0 [V] | **unknown**: the Apache badge is the repository's; weights badge links the Hub [V]; card [X] | 80 M-pair dataset `OleehyO/latex-formulas-80M` [V]. Its handwritten subset includes **benchmark test sets** [V]. Constituent datasets' terms [X] | None stated: no acknowledgements section [V-absent]. Architecture details are in the blocked technical report [X] |
| **Qwen3-VL** 2B / 4B / 8B, Instruct and Thinking (released 2025-10) [V] | Apache-2.0 [V] | **unknown** per size: cards [X]. R8.1 secondary source: 4B Apache-2.0 | Not disclosed [V-absent] | Qwen language-model family plus a vision encoder (vendor description; exact base checkpoints [X]) |
| **SmolVLM** (`HuggingFaceTB/SmolVLM-Instruct` and smaller variants) [V] | Apache-2.0 [V] | **unknown**: README says "open weights" [V], card [X] | "public data mixture" [V]; its licences [X] | SmolLM language backbone plus a SigLIP-family vision encoder (R8.1 [S]; not re-verifiable) |
| **Uni-MuMER** Qwen3-VL-2B (2.1 B, `phxember/Uni-MuMER-Qwen3-VL-2B`), Qwen3.5-2B, Qwen2.5-VL-3B (original paper model), Qwen3-VL-4B, Qwen3.5-4B, Qwen2.5-VL-7B [V] | Apache-2.0 [V] | **unknown**: cards [X]. Base-model terms are expected to carry over [I] | CROHME, CROHME 2023, HME100K, MNE, **MathWriting (CC BY-NC-SA 4.0)** [V/R8.1] | **Two layers:** the Qwen base checkpoint (README: "fully fine-tunes the Qwen2.5-VL-3B model… extend to newer backbone architectures (Qwen3.5 and Qwen3-VL)" [V]). Acknowledged projects: CoMER, PosFormer, TDv2, TAMER, LLaMA-Factory, MathNet (a preprocessing submodule) [V] |
| **PaddleOCR / PaddleOCR-VL-0.9B** [V] | Apache-2.0 [V] | README states Apache-2.0 for the project [V]; per-model cards on the Hub [X] | not stated [V-absent] | PaddleOCR-VL: a 0.9 B vision-language model (vendor description) [V] |
| **surya** (current client/orchestrator release) [V] | Apache-2.0 [V] | **Modified AI Pubs Open Rail-M**: "free for research, personal use, and startups under $5M funding/revenue" [V, README "Commercial usage"] | README example pages are attributed (ODC-BY, public domain, Apache-2.0, Japanese Public Data License) [V]; training data [X] | The current release talks to an external inference server (vLLM, llama.cpp `llama-server`, or `mlx_vlm`) [V]. **Architecture change:** it is no longer a self-contained local model library, so Agent 7's resource model for surya must be re-derived [I] |
| **Florence-2** | no GitHub source (404) [V-absent] | conflicting: MIT tag [S] vs non-commercial catalogue page [2] | [X] | [X] |

## 4. Obligations if a candidate is ever used

| Obligation | Applies to | What it means here |
|---|---|---|
| **Apache-2.0 §4**: keep the licence; mark modified files; reproduce NOTICE files | TexTeller, Qwen3-VL, smollm, Uni-MuMER, PaddleOCR and surya **code**; `transformers` | Only relevant if code is **redistributed**. Private local use by the owner does not trigger §4 [I] |
| **MIT notice**: keep the copyright and permission notice | unilm/TrOCR code, Ollama, ONNX Runtime | Same: only on redistribution [I] |
| **unilm NOTICE.md** | unilm redistribution | Must carry the `huggingface/transformers` Apache-2.0 notice [V] |
| **Open Rail-M use restrictions** (behavioural clauses, revenue cap) | surya **weights** | Personal use is permitted by the README summary [V]. The full restriction list in the Rail-M text was not read: it is hosted with the weights or on the vendor site [X] |
| **CC BY-NC-SA 4.0** (MathWriting) | Uni-MuMER weights *if* the dataset licence is held to bind the weights | Undetermined. Conservative reading: no commercial use; share-alike on derived weights [I] |
| **IAM terms** (non-commercial, registration) | TrOCR handwritten checkpoints | Undetermined for weights; binding for anyone who downloads IAM itself |
| **Citation requests** | all research repos | Courtesy request in READMEs [V]; not a licence condition |

**Acceptable-use policies:** no candidate's GitHub source contains a separate acceptable-use policy [V-absent]. The Qwen and SmolVLM model cards may contain one [X]. Rail-M is the only behavioural-use licence identified [V].

## 5. Decision table (unchanged conclusions, sharper evidence)

| Candidate | Personal local evaluation | Commercial | Redistribution | Gate before any download |
|---|---|---|---|---|
| TrOCR-small/base | plausible | undetermined | undetermined | read the Hub card for the exact revision; owner confirms IAM-derived weights are acceptable |
| TexTeller 3.0 | plausible | undetermined | undetermined | read the card; **do not report its results on public handwritten benchmarks** (test-set contamination [V]) |
| Qwen3-VL-2B/4B | plausible | undetermined | undetermined | read the card for the exact size; record the revision hash |
| SmolVLM | plausible | undetermined | undetermined | read the card |
| Uni-MuMER-Qwen3-VL-2B | **owner decision** | **not advisable** | **not advisable** | two cards (fine-tune and base) plus a MathWriting NC/SA reading |
| surya | permitted by README summary | revenue-capped | restricted | read the full Rail-M text; re-plan resources for the external-server design |
| Florence-2 | not recommendable | — | — | resolve the licence conflict first |

"Plausible" is **not** a licence finding. It means only that nothing read so far forbids it, while the binding text is unread.

## 6. What to record at first authorized download (handoff to Agents 1 and 7)

For each model:

- Hub repository id and **commit revision** (not just the branch);
- SHA-256 of every weights file;
- the licence file and card text **as downloaded**, with their hashes;
- quantization and its source (official, or a third-party conversion with its own licence);
- the runtime and version.

A third-party GGUF or ONNX conversion is a separate distribution with its own terms and possibly a different revision. It must be recorded as such, never as "the model".

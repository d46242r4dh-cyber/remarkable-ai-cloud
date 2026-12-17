# Handwriting recognition recovery: recommendation (Agent 8, R8.6)

**Status:** recommendation only. Nothing was installed, downloaded or run, and no handwriting was used. It replaces
the R8.1 architecture proposal (`README.md`) and the MyScript exclusions ("paid", "commercial") in `MODEL-RESEARCH.md`
and `research/agent8/LICENSE-VERIFICATION.md`.

**Branches read on 2026-12-15:**

| Agent | Head |
|---|---|
| A1 | `8cc92cc` (E3c-R) |
| A2 | `4fa4b2a` (`PageReading` path) |
| A3 | `eae6ef6` |
| A5 | `2cbfa4c` (I9) |
| A6 | `9fa979a` |
| A7 | `107e515` (RH hardware) |
| A9 | `50322fa` |
| A11 | `362d745` (native `.rm` reader) |

**Labels:**

| Label | Meaning |
|---|---|
| [P] | Published by the vendor or authors; page read |
| [S] | Secondary source or search snippet only |
| [3P] | Third-party code, read |
| [R] | Measured on the owner's laptop by another agent |
| [M] | Measured in the cloud; not laptop evidence |
| [E] | Estimate |
| [U] | Unknown |

Sources are listed in §12.

## 1. Decision

| | Recommendation |
|---|---|
| **Architecture** | Native pen strokes from the tablet's own `.rm` pages, read by a **stroke-based (online) recognizer**. It runs in one local helper process with no network, and its output goes into Agent 2's `PageReading` path. The route uses the E3e export and Agent 11's reader. No PDF outline reconstruction and no image OCR of exports |
| **Primary engine** | **MyScript iink SDK 4.6** (on device, CPU). Headless Recognizer API, with **Text** and **Math** recognizers per line. Output: ranked word candidates and LaTeX. Evaluated free under the developer licence; daily use needs MyScript's licence (§6) |
| **Fallback engine** | Used only if MyScript is refused, or fails gate 1. **Windows ink** (built; approved under D3) reads writing and commands. **Uni-MuMER 2B** (Qwen3.5-2B variant, Apache-2.0) reads maths regions rendered from the same native strokes, run by Ollama on the GPU |
| **Not used** | General vision-language models as the reader. Image OCR. Any model above 2 B parameters on this laptop (§5) |

**Why:**
1. **The input failed first.** The PDF export holds filled outlines listed newest first, with no pen path (Agent 1 E3c-R). Native `.rm` strokes keep the exact pen points, their order and their direction. On Agent 1's fixtures they equal the written points within 0.001 pt [M] (Agent 11). Every engine must therefore be measured on native input.
2. **MyScript is the only candidate that reads both text and maths from strokes, on Windows, offline, within today's memory.**
   - Competition record: first in the online CROHME task in 2014 and 2016 [S].
   - Documented constructs: fractions, roots, scripts, Greek letters and units [S].
   - It runs on the CPU.
   - Its licence states that ink is processed locally [P].
3. **Windows ink cannot read maths.** Windows 11 removed the Math Input Panel, and its Math Recognizer has no headless path [P]. The fallback therefore needs exactly one maths model.
   - Uni-MuMER 2B has the best published handwritten-maths results of the candidates small enough to try on this laptop's GPU [P].
   - Whether it fits, and how to package it, are unverified ([E], [U]).
4. **General VLMs are not trusted to read for a study tool.**
   - They "fix" student errors in 42.1–66.2% of handwritten-maths transcriptions [S].
   - Zero-shot, a 3 B model reaches about 38% on CROHME [S].
   - Acceptance criterion **A12** now fails any reader that substitutes the corrected form.

## 2. Why the PDF route failed, and what native strokes change

| Cause (E3c-R, one page, 3 lines, 27 characters) | Effect | With native strokes |
|---|---|---|
| Filled outlines, so a skeleton is rebuilt | Direction and joins guessed. This takes 93–98% of extraction time (Agent 7 RH §6.1 [M]) | Exact pen points; the reconstruction stage disappears |
| Strokes listed newest first (tau −0.90) | Online recognizers read in the wrong order | Order comes from the CRDT sequence. Writing order is verified at E3e [U] |
| Multi-loop strokes | Dropped or split | Intact |
| Maths line split into small jobs | 0% on maths in every variant | One maths line becomes one Math job |
| Windows OCR on images | ≈ 0% | Not used |

The 3.7%, 44.4% and 51.9% figures come from 27 characters. They are indicative, not estimates of accuracy.

## 3. Candidates (evidence)

Per-construct accuracy (fractions, roots, exponents, Greek letters, scientific notation) is published for **no**
candidate [U]. The acceptance strata (§8) measure it on the owner's writing.

### 3.1 Capability and evidence

| Candidate | Text | Maths | Best published evidence | Known limits |
|---|---|---|---|---|
| **MyScript iink 4.6** (strokes) | Yes. Multilingual Latin pack ≈ 18 MB [S] | Yes: fractions, roots, scripts, fences, matrices, Greek, units [S]. LaTeX and MathML export [S] | **CROHME online task** [S]: 2012 62.96% (first), 2013 60.36%, 2014 62.68% (first; in-house training data), 2016 67.65% (first), 2019 third (winner 81%). **Text**: no public figure [U]; one study reports handwritten source code at CER 9.24% [S] | No numeric confidence [S]. Synthesized timestamps (native ink has none) [U]. Crossed-out ink in batch recognition [U]. Dictionary bias on misspellings [U] |
| **Windows ink** (strokes) | Yes, per-word alternates [P] | No [P] | None published [U]. 3.7–44.4% measured on PDF-rebuilt strokes, **never on native strokes** [R] | No confidence. Maths read as linear text (H2) |
| **Uni-MuMER 2B** (image; 2.2 B) | Not trained for text [E] | Yes, LaTeX | Exact-expression rate: CROHME 2014/16/19/23 **83.98/81.17/80.15/69.43%**; HME100K 70.43%; MathWriting 51.84% (vLLM, T = 0.2) [P]. NeurIPS 2025 spotlight [P] | Trained on CROHME and HME100K training splits. MathWriting (more varied) is only 52%. Error "fixing" and quantized accuracy untested [U] |
| UniMERNet (image; 107–325 M) | No | Yes | Handwritten-expression ExpRate@CDM 61.9/63.9/64.3% (T/S/B) [P]. Test set drawn from CROHME and HME100K; overlap with training not stated [S] | Python and PyTorch only [P] |
| TexTeller 3.0 (image; ≈ 0.3 B [S]) | No | Yes | No published figures. Training data includes public test sets [P] | Python, torch ≥ 2.6 [P] |
| TrOCR (image, single lines) | Yes | No | IAM CER 4.22/3.42/2.89 (S/B/L) [P]. Out of domain ≈ 27 CER (Rimes) and ≥ 18 (Bentham) [S] | Cropped English lines only |
| PaddleOCR PP-OCRv5/v6, PP-FormulaNet (image) | Yes | PP-FormulaNet only | Handwritten English 0.581 (v5 server, in-house set) [P]; v6 39.3/61.1/67.8 [P]. PP-FormulaNet: internal BLEU only [P] | Below VLMs on handwriting [S] |
| PaddleOCR-VL 1.8 (image; 0.9 B) | Claimed [P]. Edit distance 0.118 on handwritten English [S] | Printed formula CDM 98.35 [P]; handwritten maths [U] | — | "Complex formulas often wrong" (llama.cpp thread) [P] |
| Qwen3.5 2B/4B, Qwen3-VL 2B/4B/8B (image) | IAM zero-shot CER 6.82 (Qwen3-VL-8B) [S]. OCRBench 85.0 (Qwen3.5-4B) [S] | Weak zero-shot: CROHME ≈ 38% (Qwen2.5-VL-3B), 49.6–56.0% (7B) [S]. Real-world HMER-Bench 11.63% (8B) [S] | — | "Fix" student errors in 42.1–66.2% of transcriptions [S]. Qwen2.5-VL-3B hallucinated in 36% of cases [S] |

**Excluded:**

| Candidate | Reason |
|---|---|
| olmOCR 2 | Needs a GPU of 12 GB or more [P] |
| DeepSeek-OCR | 6.7 GB [S] |
| Chandra 2 | About 5 B; needs a 16 GB GPU [P]. Free weights only for research, personal or small-business use [P] |
| MinerU 2.5 | Licence condition above 100 M monthly users; needs 8 GB or more [P] |
| Nanonets-OCR2 | Licence of the base model unclear [S] |
| GOT-OCR 2.0 | Non-commercial training data [P] |
| Florence-2 | Handwriting evidence is qualitative only [S] |
| dots.ocr | No handwriting claim [P] |
| GLM-OCR | Handwriting is claimed, but the only figure is from a blog [S] |
| Seshat | GPLv3, Linux only, 37.22% at CROHME 2014 [P] [S] |
| TAMER | No licence [P] |
| Texo | AGPL [P] |
| ML Kit | Android and iOS only [S] |
| Windows TextRecognizer | Needs an NPU [P] |

### 3.2 Practical requirements

| Candidate | Runtime and size | Windows | Offline | Licence | Install |
|---|---|---|---|---|---|
| **MyScript iink 4.6** | Native engine with a .NET wrapper. WPF package 19.59 MB, .NET Framework 4.8.1 only [P]. Text, maths and raw-content assets [P]; maths asset size [U]. RAM [U] | x64 desktop [S] | Yes, after one certificate activation at first launch [P] | Developer terms: development and testing only. Production needs a commercial agreement (§6) | Medium: owner account and certificate, package and assets, a headless helper with the in-box .NET Framework [E] |
| **Windows ink** | OS component | Yes | Yes | Windows | Built (Agent 1 E3b) |
| **Uni-MuMER 2B** | vLLM documented only; Qwen3.5 needs transformers ≥ 5 [P]. GGUF and Ollama [U]. BF16 ≈ 4.2–4.4 GB [E] | Through Ollama [E] | Yes | Code Apache-2.0 [P]; base model Apache-2.0 [S]; model card [U] | High: GGUF conversion needs llama.cpp's Python converter. `ollama create` imports safetensors [P], but support for this architecture is [U] |
| UniMERNet, TexTeller | Python 3.10+, PyTorch [P] | [U] | Yes | Apache-2.0 [P] [S] | High |
| TrOCR | PyTorch; ONNX by conversion [E] | Through ONNX Runtime [E] | Yes | MIT [P] | High |
| PaddleOCR (PP-OCR) | Python 3.9–3.13; Windows C++ through ONNX Runtime [P] | Yes [P] | Yes | Apache-2.0 [P] | High |
| PaddleOCR-VL 1.8 | Python ≥ 3.11, or llama.cpp with the official 1.6 GGUF [P]. Ollama: community builds only [S] | Partly [P] | Yes | Apache-2.0 [P] [S] | High |
| Qwen3.5 2B/4B | `ollama pull`, Ollama ≥ 0.17.5 [P]. About 2.7/3.4 GB [S] | Yes | Yes | Apache-2.0 [P] | Low |

## 4. Architecture

```
Tablet ── official USB web interface, owner-approved (E3e, Agent 1) ──► .rmdoc
  ▼
Agent 11 reader: .rm v6 → native strokes (1404 × 1872, pen order and direction, pressure; no timing)
  ▼
Agent 1 native entry: segmentation into lines, strike-through and correction detection, command boxes
  ▼                     (the writing order is now real, so correction detection has a basis)
Recognition helper process: one at a time, no network, deadline, killed on timeout
  ├─ primary   MyScript iink Recognizer, one job per line: Text (words + ranked candidates) or Math (LaTeX)
  └─ fallback  Windows ink (writing, commands)
               + maths lines rendered from native strokes → Uni-MuMER 2B in Ollama (GPU; keep_alive 0)
  ▼
Agent 2 PageReading: kind, bbox, candidates, words, struck, excluded (provenance: §9)
  ▼
Agent 2 activation (strict top-1 commands; D4 PC confirmation; D5 lock) → context → Agent 3 → local LLM → PDF
```

- One job per line is E3c-R's best variant. It also keeps Agent 1's strike and correction handling.
- MyScript's whole-page "Raw Content" recognizer is compared on dev data only (§7, D8). One configuration is frozen.

## 5. Hardware feasibility (with Agent 7 RH, `107e515`)

**Headroom for one recognizer process** = available memory − the 300 MB floor − 50 MB for the bridge. That gives
**350 / 600 / 850 MB** at 700 / 950 / 1,200 MB available. File size is not runtime memory.

**Resource cards** (Agent 7 R1 format):

| Component | Disk | Documented RAM / VRAM | Peak declared for the first run | 700 / 950 / 1,200 MB available | Evidence |
|---|---|---|---|---|---|
| Windows ink helper | OS | **182–187 MB** measured; no VRAM | 250 MB (Agent 7 V-1) | fits / fits / fits | [R] |
| MyScript helper | Package 19.59 MB [P]; text asset ≈ 18 MB [S]; other assets [U] | None published [U]; CPU only [E] | **500 MB** until measured (Agent 7's admissibility ceiling): start only with ≥ 850 MB available, then declare the measured peak + 25% | Expected to fit at all three levels [E]; unproven | [U] [E] |
| Uni-MuMER 2B, Q4, Ollama on the GPU | ≈ 1.9–2.7 GB [E] | Host 450–900 MB; VRAM 2.2–3.2 GB [E] | 900 MB host | exceeds / marginal / marginal | [E] (Agent 7 §3) |
| qwen2.5:1.5b chat model (installed) | ≈ 1 GB | Host 300–800 MB; VRAM 1.3–1.9 GB [E] | 800 MB | marginal / marginal / fits | [E] |

**What runs where:**
- **Fits now:**
  - Windows ink (measured);
  - MyScript (expected; measure it first).
- **Marginal now:** Uni-MuMER 2B. It needs:
  - development tools closed (this frees 1–2 GB [E]);
  - the chat model unloaded (`keep_alive: 0`; not yet implemented, Agent 7 RH §7.3).

  It never shares the GPU with the chat model: usable VRAM is 3.3–3.7 GB [E].
- **Needs 16 GB of RAM:**
  - Python or ONNX specialist models with headroom;
  - a 2 B vision model next to the chat model.
- **Needs another machine** (8 GB or more of VRAM):
  - vision models of 4 B and above (Uni-MuMER 4B, Qwen3.5 4B/9B, Qwen3-VL 8B);
  - olmOCR 2, Chandra 2, DeepSeek-OCR.

**No purchase now** (as Agent 7 RH §5 concludes). Decide after MyScript and Windows ink are scored on native strokes.

## 6. Licensing

| Engine | Terms | Owner action |
|---|---|---|
| **MyScript iink** | See the notes below | Register with the owner's own identity and accept the terms. **Before daily use**, either get MyScript's written confirmation that one personal installation is covered, or buy a licence (price [U]) |
| Windows ink | Part of Windows | None |
| Uni-MuMER 2B (fallback) | Code Apache-2.0 [P]. Base Qwen3.5-2B Apache-2.0 [S]. Model card [U]: huggingface.co is blocked here | Read the model card before downloading. Never use the Qwen2.5-VL-3B variant: its base has a non-commercial research licence [S] |

**MyScript iink terms** (Developer T&C V.9, December 2026):
- The licence is "personal, and non-transferable", "exclusively for the purposes of developing and testing" [P].
- It includes 25 runtime licences "for internal use, evaluation and demonstration purposes only" [P].
- No distribution [P].
- Production needs a per-device commercial agreement, priced by quote [S].
- Ink is "processed locally … and not transmitted to MyScript" (s.18.4.2) [P].
- The first launch connects to MyScript's certificate server (s.5.2) [P]. MyScript may interrupt that server without notice (s.5.4) [P].
- MyScript support staff say a device that stays offline runs 30 days, then stops until it connects [S]. This conflicts with s.5.2, so ask MyScript in writing (approval 8).

## 7. Installation and validation procedure for Agent 1

Rules for every step:
- Stop at the first failure.
- Report numbers only.
- Follow the owner policy: at least 300 MB above the declared peak, 30 s of stability, one model at a time, no retries.
- Each **[approval]** is a separate owner authorization.

**A. Native strokes (E3e)**
1. **[approval: tablet contact]** Export one synthetic notebook as a PDF and an `.rmdoc` through the USB web interface. Follow Agent 11 `NATIVE-NOTEBOOK-COMPATIBILITY.md` §5, steps 1–6. Report:
   - the alignment: median IoU, dx, dy, scale;
   - the `unsupported` and `cautions` entries;
   - the order-complete flag.
2. Add the native entry in Agent 1's pipeline (Agent 11 §3, changes 1–5): `strokeOrder: 'drawing'`, the original direction, dots as discs.
3. Write the test page in a known order. Check that file order equals writing order (Kendall tau ≥ 0.9 [E]).

**B. Free baseline: Windows ink on native strokes** (no download; D3 per-run authorization)
1. Run the E3c page as native strokes, one helper process per document (Agent 7 V-1).
2. Score it on the dev split: `node benchmarks/agent8/acceptance.ts score dev-items.json dev-outputs.json --split dev`.
3. This is the figure MyScript must beat.

**C. Data** (the owner; no engine involved; `REAL-HANDWRITING-ACCEPTANCE.md` §2–3)

Prerequisite: Agent 6 S8 P-1 must be fixed first, so that the comparison page saves only into the run folder.
Every acceptance file stays in `%LOCALAPPDATA%\reMarkableAIBridge\recognition\<run>`, and the CLI refuses any other
path (P-2).

1. **Dev set:** the committed synthetic prompts, written out by the owner in two or more sessions, in all three styles.
2. **Held-out set:**
   - written after the last dev session, with content the owner chooses;
   - check coverage with `node benchmarks/agent8/acceptance.ts checklist`;
   - two blind transcription passes, with adjudication;
   - a `fixedForm` for each deliberately wrong step.
3. Seal it with `node benchmarks/agent8/acceptance.ts seal items.json` and record the seal. Agents never see this set.

**D. MyScript evaluation**
1. **[approval: account and licence]** The owner registers on MyScript's developer portal, accepts T&C V.9 and creates the application certificate.
2. **[approval: downloads]** Record the SHA-256 of each file:
   - `MyScript.InteractiveInk.Wpf` 4.6.0 from nuget.org;
   - the recognition assets from MyScript's official source: English text (en_CA if offered [U], otherwise en_US), `math2` and `raw-content2`.
3. Read-only check that .NET Framework 4.8.1 is present: registry `Release` ≥ 533320 [E]. Installing it, if missing, needs its own **[approval]**.
4. **Headless helper.** Agent 1's code, with no new toolchain: PowerShell 5.1 x64 loading the iink assemblies, or C# built with the in-box .NET Framework compiler [E]. It uses Agent 2's helper protocol v1 as `stroke-native`, and the exchange record carries `engine: 'myscript'`.
   - One engine per process, created once per document.
   - Per line: `CreateRecognizer(…, "Text" | "Math")` [3P].
     - Set its scale arguments from 226 dpi: 25.4 / 226 ≈ 0.1124 mm per page unit [E]. Confirm their meaning in the API reference.
     - Native points go in pen order. Pressure is native. Timestamps are synthesized and monotonic, as in the third-party example [3P], and labelled `timing: synthesized`.
   - Export: JIIX for text (words with ranked candidates) and LaTeX for maths.
   - Candidates: up to `maxCandidates`, each at confidence **exactly 0.5**, because MyScript exposes none [S].
   - Nothing read from the ink is logged.
5. **[approval: network window]** Activate once, on synthetic strokes only, with no notebook data on the machine's helper path. Afterwards, either:
   - an outbound firewall rule for the helper **[approval]**; or
   - zero connections recorded per exchange.

   Agent 6 reviews.
6. **Offline check:** with the network off, synthetic recognition still works.
7. **Resources** (Agent 7 R3/R4 with synthetic native strokes):
   - declared peak 500 MB; start with at least 850 MB available;
   - record working set, load time and time per line;
   - then re-declare the peak.
8. **Dev evaluation** (choose settings on dev data only):
   - per-line Text/Math against whole-page Raw Content;
   - two timestamp schemes.

   `node benchmarks/agent8/windows/e3bAcceptance.ts check <record.json>` must report 0 violations.

**E. Fallback maths model** (only if MyScript is refused, or fails A4/A5)
1. **[approval: download]** Read the model card licence first, then download `Uni-MuMER-Qwen3.5-2B` and record its SHA-256.
2. **[approval: packaging route]** Package it for Ollama, either:
   - with `ollama create` from the safetensors directory; or
   - as a GGUF built with llama.cpp's converter on a machine where Python is allowed.

   Start at Q8_0; use Q4_K_M only if memory requires it, and measure the accuracy change on dev. Ollama must be ≥ 0.17.5 **[approval: update, if older]**.

   If both routes fail, there is no fallback maths engine. **Do not substitute a general VLM.**
3. Render maths lines from native strokes:
   - black on white;
   - height 128–256 px, stroke about 3 px, margin 16 px;
   - at most 2048 px per side.

   These are starting values [E], tuned on dev only. Use the model's documented prompt, at temperature 0.
4. Agent 7 V-4/V-5 for this model: memory returns to within ± 50 MB of baseline within 10 s of `keep_alive: 0`, and one model is resident.
5. Dev evaluation of Windows ink with Uni-MuMER, including A12 on the dev student-error items.

**F. One held-out run per configuration**
1. **Freeze the configuration.** Its file lists:
   - the engine and asset versions with their hashes;
   - the recognizer settings;
   - the timestamp synthesis;
   - the rendering;
   - the prompt;
   - the pipeline commits.

   `configHash` is the SHA-256 of that file.
2. **[approval: held-out run]** Run once over the held-out ink. Write `agent8-acceptance-outputs-1`: per item, the text (or null) and the activated command.
3. Score it: `node benchmarks/agent8/acceptance.ts score items.json outputs.json --split heldout --seal <seal> --log runs.json --authorization auth.json`. Report the printed aggregates.
4. A changed configuration needs a newly written held-out set. The scorer enforces this.

## 8. Acceptance criteria

The full procedure is in [REAL-HANDWRITING-ACCEPTANCE.md](REAL-HANDWRITING-ACCEPTANCE.md). Everything is measured on
held-out real handwriting only.

**Gate 1** (first workflow, behind D4 PC confirmation) uses point estimates with minimum samples:

| Id | Criterion | Gate 1 target |
|---|---|---|
| A1 | Character accuracy | **≥ 0.90**, n ≥ 600 characters |
| A2 | Word accuracy | ≥ 0.80 |
| A3 | Exact lines | ≥ 0.50 |
| A4 | Equation exact | ≥ 0.50 |
| A5 | Equation structure | ≥ 0.70 |
| A6 | ANSWER recall | ≥ 0.80 |
| A7 | LOCK AI recall | ≥ 0.95 |
| A8 | False activations | **0**, upper bound ≤ 3%, n ≥ 100 |
| A9 | Crossed-out commands acted on | 0 |
| A10 | Crossed-out leakage | ≤ 0.10 |
| A11 | Strata | Reported |
| A12 | Student errors "fixed" | **0**, n ≥ 10 |
| A13 (R8.7) | Maths misread that changes the meaning, passed on unasked | ≤ 0.05, n ≥ 30 |

**Gate 2** (daily use) uses the 95% bounds.

**Engine checks:**
- 0 exchange violations;
- 0 network connections during recognition;
- peak memory at or below the declared peak;
- no content in logs.

**Decision rule:**

| Outcome | Action |
|---|---|
| MyScript passes gate 1 | It is the reader |
| MyScript fails only A4/A5 | MyScript keeps text and commands; Uni-MuMER reads maths. Retest on a new held-out set |
| MyScript is refused, or fails on text or commands | Use the fallback. Retest on a new held-out set |
| Both fail | No recognition release. D4 confirmation covers everything. The owner then decides on licence or hardware |

## 9. Integration (Agents 2 and 5)

| Required | Where it goes (Agent 2 `PageReading`, `4fa4b2a`) | MyScript | Fallback |
|---|---|---|---|
| Recognized content | `candidates[0].content`; LaTeX for `kind: 'math'` | JIIX label / LaTeX export | Windows ink top-1 / Uni-MuMER LaTeX |
| Alternatives | `candidates` (line), `words` (ranked per word) | JIIX word candidates, ranked [S] | Windows ink alternates; Uni-MuMER one decode [E] |
| Uncertainty | `score` only when calibrated; otherwise absent, so 0.5. Also `excluded` and `struck` | None exposed [S] | None |
| Mathematical structure | LaTeX in `content`. The contract already says "LaTeX for 'math'" | LaTeX; JIIX expression tree | LaTeX |
| Source regions | `bbox` from Agent 1's line boxes | Same | Same |
| Provenance | **Not a `PageReading` field** (unknown fields are refused) | Run log with `configHash` | Same |

**Agent 2** (its own types; not a shared contract):
- Add an optional `PageReading.source = {engine, version, assetsHash, configHash, input: 'native-strokes', timing}`. Keep it in the recognition store, and never send it to the model.
- Keep native stroke order to the recognizer: Agent 5 I9-R1, `regions.ts` line 128 sorts by left edge.
- Implement `keep_alive: 0` before any fallback model runs.

**Agent 5:** **no essential contract change.**
- MyScript maths is a `math` block with LaTeX, exactly what `RecognizedBlock.content` specifies.
- I9 answer A1-002 #2 ("no LaTeX in the first version") stays true for Windows ink only.
- Optional later items:
  - P-10 `struck` (part of Agent 2's recognition confidence and alternatives proposal; corrected in R8.7, after
    Agent 5's note);
  - a native page id and provenance (Agent 11, RC-1/RC-5).

**Confidence:**
- D4 stays: neither engine gives a score.
- A calibration map for command lines (Agent 2 `fitCalibration`) may be fitted on **dev** data only, never on the held-out set.
- UNLOCK AI is never authorized from handwriting (D5).

## 10. Owner approvals needed

1. **Adopt MyScript as the primary candidate.** This amends D3's first-version choice; Windows ink stays as the fallback.
2. E3e tablet contact, and the Windows ink runs on native strokes (D3).
3. Writing and transcribing the dev and held-out sets, and a second transcriber if one is used.
4. A MyScript developer account and acceptance of T&C V.9.
5. Downloading the iink package and assets.
6. .NET Framework 4.8.1, only if it is missing.
7. One activation network window, and a firewall rule or per-run connection checks.
8. **For daily use:** a MyScript licence, or MyScript's written confirmation that covers personal daily use and permanent offline operation.
9. **Fallback only:**
   - the Uni-MuMER download;
   - the packaging route;
   - an Ollama update, if needed.
10. Development tools closed during model runs.
11. Each held-out run (the authorization record).

No hardware purchase.

## 11. Remaining blockers

1. **No native strokes yet.** E3e has not run, and Agent 11's reader is untested on a real file.
2. **Native order is lost in Agent 2's region code** (I9-R1). This affects the route-H fallback.
3. **MyScript licensing.** Terms for daily personal use are unclear and the price is [U]. Activation needs one connection to a server MyScript may interrupt.
4. **Nothing measured on the owner's writing or on this laptop:** MyScript's accuracy and memory, and the effect of synthesized timestamps.
5. **Uni-MuMER** packaging is unverified, and its memory use is marginal.
6. **No real accuracy on native input,** and no held-out set yet.
7. **D4 Q1** is open: correcting a reading on the PC.
8. **No Ollama residency control** (`keep_alive`; Agent 7 RH §7.3).
9. **Agent 6 S8 P-1 (Agent 1):** the comparison page can save transcriptions outside the run folder. It must be fixed before held-out data is written.
10. **Blocked hosts (B-A1)** meant some facts are [S]: MyScript developer documentation, huggingface.co model cards, arxiv.org and the CVF proceedings.

## 12. Sources

**MyScript**
- nuget.org/packages/MyScript.InteractiveInk.Wpf (4.6.0; the 4.6.0/License page: T&C V.9)
- github.com/MyScript/interactive-ink-examples-wpf (`getRecognitionAssets.ps1`)
- github.com/MyScript/interactive-ink-additional-examples-android (Recognizer API)
- the FadFlow/BoardFlow example `MyScript/RecognizeMath.cs` [3P]
- developer.myscript.com documentation: JIIX, content types, math elements [S]
- developer-support.myscript.com topics 16000031966, 16000031967, 16000033018 [S]
- CROHME results:
  - isical.ac.in/~crohme/result.html [S]
  - arxiv 1409.5317 [S]
  - ICFHR 2014 CROHME report [S]
  - hal-01374346 [S]
  - par.nsf.gov 10124327 [S]
- source-code study: arxiv 1706.00069 [S]

**Windows**
- microsoft.com Windows 11 specifications
- MicrosoftDocs sdk-api `micaut` LoadInk
- win32 `receiving-input-from-the-math-input-control`
- windows-ai-docs `text-recognition`
- windows-dev-docs `convert-ink-to-text`

All [P].

**Maths models**
- github.com/BFlameSwift/Uni-MuMER README and LICENSE [P]
- github.com/opendatalab/UniMERNet [P]
- github.com/OleehyO/TexTeller README [P]
- PaddleOCR `formula_recognition`, `PaddleOCR-VL-1.8` [P]
- llama.cpp pull 18825 [P]
- github.com/BNU-ERC-ITEA/HMER-Bench [P]
- zero-shot figures:
  - arxiv 2505.23566 [S]
  - arxiv 2611.27208 [S]

**Text and VLMs**
- github.com/microsoft/unilm/trocr [P]
- TrOCR out-of-domain:
  - CVPR 2025 supplement [S]
  - arxiv 2410.24034 [S]
- PaddleOCR PP-OCRv5/v6 [P]
- github.com/QwenLM/Qwen3.5 and Qwen3-VL [P]
- Ollama releases v0.12.7, v0.17.5 [P]
- Ollama `docs/import.mdx` [P]
- arxiv 2609.37195 (IAM) [S]
- EMNLP 2026 main.476 (error "fixing") [S]
- EMNLP 2025 main.1763 (CHURRO) [S]
- arxiv 2510.14528 [S]

**Agents**
- A1 `docs/E3C-REAL-RECOGNITION.md`
- A7 `docs/agent7/RH-RECOGNITION-HARDWARE.md`
- A11 `docs/agent11/NATIVE-NOTEBOOK-COMPATIBILITY.md`
- A2 `docs/agent2/RECOGNITION-INTEGRATION.md`
- A5 `docs/agent5/I9-CRITICAL-INTEGRATION.md`

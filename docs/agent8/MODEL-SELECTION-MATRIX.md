# Model selection matrix (Agent 8, R8.2 Part B)

**Status:** preparation for selection, **not a selection**.
- No model is cleared for installation (research/agent8/LICENSE-VERIFICATION.md §4).
- No model has been run. There are **no measured accuracy figures** for any candidate on this project's content.
- The testing order in §4 is **provisional**. Moving any candidate to installation (trial stage R2) needs the owner's licence review and authorization.

**Labels** (agreed with Agent 7's vocabulary in `docs/agent7/README.md`):
- **[P]** published by the model's authors, on their benchmark, never on this owner's handwriting;
- **[E]** estimate, mostly Agent 7's (`docs/agent7/RECOGNITION-FEASIBILITY.md` §1, `RESOURCE-BUDGETS.md` §2 on branch `claude/beautiful-hawking-43ub15`);
- **[M]** measured: **none exist** for recognition;
- **[U]** unknown.

Hardware assumed (owner report): Windows 11, i5-11400H (6 cores / 12 threads), 8 GB RAM (≈ 3.7 GB application budget with development tools closed [E, Agent 7]), RTX 3050 Laptop with 4 GB VRAM. The chat model (qwen2.5:1.5b) uses ≈ 1.3–1.7 GB VRAM when resident [E, Agent 7]. **One model at a time** (sequential execution only).

## 1. Candidate profiles

| Candidate | Expected accuracy (evidence) | Size / RAM / VRAM / CPU | Offline and licence | Integration complexity | Cancellation | Confidence reporting | Output structure |
|---|---|---|---|---|---|---|---|
| **TrOCR-small** | IAM CER 4.22 % [P]; owner domain [U] | 62 M params [P]; RAM 0.4–0.8 GB, VRAM 0.3–0.5 GB, CPU ≈ 0.1–0.4 s per line [E] | Offline after download; code MIT; **weights licence unverified**; IAM non-commercial data | Medium: Python or ONNX helper, needs line segmentation | Per line: cancel between lines; a single line is short [E] | Decoder token probabilities: **available**, must be calibrated | Plain text per line; no layout, no LaTeX |
| **TrOCR-base** | IAM CER 3.42 % [P] | 334 M [P]; RAM 0.8–1.6 GB, VRAM 0.6–1.0 GB, CPU ≈ 0.4–1.5 s per line [E] | As above | Medium | As above | As above | As above |
| **TrOCR-large** | IAM CER 2.89 % [P] | 558 M [P]; larger than base [E] | As above | Medium | As above | As above | As above. Lowest priority: cost grows faster than published gain |
| **TexTeller 3.0** | **No uncontaminated published figure** (training data includes public test sets) [P, README] | Size [U]; HMER class 0.5–1.5 GB RAM, 0.4–1.0 GB VRAM, 0.3–2 s per formula on CPU [E] | Code Apache-2.0; weights licence unverified | Medium (Python; ONNX option) | Per region | Token probabilities likely, through the decoder [U] | LaTeX string; structure must be parsed (Agent 3 limits) |
| **Uni-MuMER-Qwen3-VL-2B** | CROHME average ExpRate 72.49 %, CDM 80.35 % [P] | 2.1 B params [P]; Q4 VRAM ≈ 1.5–2.5 GB [E, Agent 8 by scaling Agent 7's 2–4 B class]; **cannot co-reside with the chat model** [E]; CPU likely seconds per formula [E] | Code Apache-2.0; weights unverified; Qwen base terms; NC-SA data in its pipeline | High: needs a VLM runtime (vLLM is the documented path, Windows unstated); an Ollama or GGUF port is **not verified** | Per request; a mid-generation stop depends on the runtime [U] | Token log-probabilities only if the runtime exposes them [U] | LaTeX string; free-form text risk (VLM) |
| **Qwen3-VL-2B / 4B** | General OCR claims, no handwriting figure [P: vendor claim only] | 2B / 4B params; 3B-class Q4 VRAM ≈ 2.5–3.5 GB, 10–40 s per region on CPU [E, Agent 7] | Code Apache-2.0; weights unverified; Ollama tags [S] | Low via Ollama (already in the project) | Ollama request abort; partial output discarded [E] | **Weak**: no per-token confidence through the current Ollama path [U] | Free text; region typing and LaTeX only by prompting; hallucination risk |
| **SmolVLM** | No OCR figure [P: none] | 256 M–2.2 B [S] | Code Apache-2.0; weights unverified | Medium (`transformers`) | Per request | Token probabilities through `transformers` [U] | Free text |
| **Florence-2** | No handwriting figure | 0.23–0.77 B [E, Agent 7] | **Licence conflict** | Medium | Per region | [U] | OCR with regions (task prompts) |
| **PaddleOCR PP-OCRv5** | Handwritten English 0.58 accuracy on an internal set [P] | Small [E] | Apache-2.0 (code and released models) | Medium (Paddle or ONNX) | Per page or region | Per-line recognition scores | Text plus boxes. **Printed text only** in this project |
| **Rule-based geometry** (no model) | Not a recognizer | Negligible [M: Agent 2 segmentation 2.6 ms per 700 strokes, Agent 7] | No licence issue | Exists (Agent 2) | Immediate | Deterministic | Line and region boxes, strike detection (PREPROCESSING-SAFETY.md) |

## 2. Content-type matrix

| Content type | First candidate to measure | Alternative | Evidence today | Main risk | Output requirement |
|---|---|---|---|---|---|
| Handwritten English | TrOCR-base | TrOCR-small (lower cost); Qwen3-VL-2B | IAM [P] only | Domain shift (pen, tablet, writer) | Text plus per-line confidence |
| Mathematics | TexTeller | Uni-MuMER-Qwen3-VL-2B (licence permitting) | TexTeller none usable; Uni-MuMER CROHME [P] | Silent wrong expression (≈ 1 in 5 wrong even at published rates) | LaTeX, kept with alternatives; never auto-corrected (MATHS-AMBIGUITY-CATALOGUE.md) |
| Physics notation (vectors, Δ, subscripts) | TexTeller | Uni-MuMER | CROHME symbol sets contain Greek and scripts [P]; vector accents [U] | `\vec` and `\hat` dropped silently | LaTeX; missing accents count as result-changing |
| Units | Same reader as the expression | — | None | `m` vs `M`, `μ` vs `u`, `s` vs `5` | Units compared as written; never inferred |
| Scientific notation | TexTeller | Uni-MuMER | None | Sign of the exponent; `×` vs `x` | Exact; equivalent-but-not-faithful is an error |
| Biology terminology | TrOCR-base plus a lexicon **flag** (never a silent rewrite) | Qwen3-VL-2B | None | Near-miss terms (`mitosis` / `meiosis`) | Text; a lexicon may only *propose* an alternative |
| Chemical equations | TexTeller (arrows, scripts) | Uni-MuMER | None on chemistry | Charges, states, arrow direction | LaTeX or text, **marked unsupported** when the structure is not representable |
| DNA / RNA sequences | TrOCR-base (character-level) | — | None | Base substitutions (`U`/`V`, `G`/`C`); line breaks | Exact character sequence; no lexicon correction |
| Tables (Punnett, data tables) | **None adequate**: transcribe cell by cell after rule-based grid detection | Qwen3-VL-2B (description only) | None | Cell misalignment | Table encoding or explicit `unsupported` |
| Diagrams | **No recognizer**: labels only, via the text reader; structure unsupported | Qwen3-VL-2B description, never used as data | None | Hallucinated structure | Labels plus `unsupported` structure flag |
| Commands (ANSWER, LOCK AI, UNLOCK AI) | TrOCR-small or base on **isolated short lines** plus deterministic stroke checks (strike, rotation, position) | Two-reader agreement as an **additional** gate, never as proof | None | False activation; a missed or discarded LOCK AI | Exact text, confidence, eligibility evidence; fails closed (COMMAND-SECURITY-DATASET.md) |

## 3. Coordination with Agent 7

**Agreed:**
- A **specialized CPU pipeline** comes first, with a vision-language model only as an optional, sequential step (`docs/agent7/RECOGNITION-FEASIBILITY.md` §2).
- Commands should be recognized from isolated short lines only (its stage S1).

**Open for Agent 7:**
1. Uni-MuMER-2B is a vision-language model. It would have to swap with the chat model, like any vision-language model. I propose it as the **maths alternative**, measured only if TexTeller fails stage R5.
2. Agent 7's protocol requires "false-activation count … must be **0**". I agree that this is the observed acceptance criterion. But **zero observed events is not zero probability**: 0 out of n events bounds the rate at about 3/n with 95 % confidence (CALIBRATION-PROTOCOL.md §4). The sample size must be planned from the target bound, not from "no failures seen".
3. Resource figures here are Agent 7's [E] numbers, except the Uni-MuMER-2B VRAM range, which is my own scaling. RESOURCE-EVALUATION-PROTOCOL.md defines how they become [M].

## 4. Provisional testing order (no authorization implied)

Each step needs:
- the weights licence read by the owner (blocker B-A1);
- stage R2 authorization (PHYSICAL-TRIAL-PROPOSAL.md).

The models run **one at a time**.

| Order | Candidate | Purpose | Why this position |
|---|---|---|---|
| 1 | TrOCR-small | Commands and short lines; resource floor | Smallest; token confidence; permissive code; cheapest to measure |
| 2 | TrOCR-base | General English text | Published gain over small; still within the CPU budget [E] |
| 3 | TexTeller | Maths, physics, scientific notation | Permissive code; only HMER candidate not blocked by licence |
| 4 | Uni-MuMER-Qwen3-VL-2B | Maths alternative | Strongest published HMER near the 4 GB class; licence and runtime most uncertain |
| 5 | Qwen3-VL-2B (Ollama) | Region typing, diagram description, fallback | Existing runtime; weakest confidence signal; never for commands |
| — | Florence-2, GOT-OCR 2.0 | Not scheduled | Licence conflict or missing licence |
| — | TrOCR-large, Qwen3-VL-4B or 8B | Only if steps 2 or 5 fall short and resources allow | Cost grows faster than evidence of benefit |

**Stop rule:** if a candidate fails the command-safety stage (R4) it is not used for commands, whatever its general accuracy.

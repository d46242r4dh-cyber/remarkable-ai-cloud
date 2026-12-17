# Agent 8: handwriting recognition research and accuracy (batches R8.1 to R8.6)

**Branch:** `claude/eloquent-feynman-1tsz2b`, based on the sanitized `main` `ed69d20`.

**Scope:**
- Recognition feasibility research, accuracy methodology, synthetic datasets and reproducible scoring.
- **No production recognition, no model downloads or inference, no dependencies, no contract or policy changes, no device access.**

**Evidence legend used across these documents:**
- **[V] verified:** read on a primary source.
- **[S]:** primary source seen as a search excerpt only.
- **[2]:** secondary source.
- **Synthetic:** produced by this branch's fixtures; not evidence about real handwriting.
- **Proposal:** an untested recommendation.

## Documents

| § | Document | Content |
|---|---|---|
| A | [RECOGNITION-REQUIREMENTS.md](RECOGNITION-REQUIREMENTS.md) | What must be read, exact vs tolerant |
| B | [INPUT-FORMAT-FEASIBILITY.md](INPUT-FORMAT-FEASIBILITY.md) | Strokes, vector and raster PDF, images, mixed documents, text layers |
| C | [MODEL-RESEARCH.md](MODEL-RESEARCH.md) · [../../research/agent8/MODEL-SOURCES.md](../../research/agent8/MODEL-SOURCES.md) | Candidate comparison and the source log |
| D | [SYNTHETIC-DATASET.md](SYNTHETIC-DATASET.md) | Corpus (141 regions after R8.2), 69 command cases, stroke and raster fixtures |
| E, K | [ACCURACY-METHODOLOGY.md](ACCURACY-METHODOLOGY.md) | Metrics, error classes, scorer and command line |
| F | [COMMAND-RECOGNITION-EVALUATION.md](COMMAND-RECOGNITION-EVALUATION.md) | ANSWER / LOCK AI / UNLOCK AI evidence evaluation |
| G | [MATHEMATICAL-RECOGNITION.md](MATHEMATICAL-RECOGNITION.md) | Ambiguity catalogue, clarification rules, notation subset |
| H | [SCIENTIFIC-RECOGNITION.md](SCIENTIFIC-RECOGNITION.md) | Units, notation, labels vs diagram understanding |
| I, J | [UNCERTAINTY-STRATEGY.md](UNCERTAINTY-STRATEGY.md) | Multi-region combination, conflicts, decisions, calibration, metadata proposal |
| K | [BENCHMARK-RESULTS.md](BENCHMARK-RESULTS.md) | Scorer validation (no model results exist) |
| L | [PHYSICAL-TRIAL-PROPOSAL.md](PHYSICAL-TRIAL-PROPOSAL.md) | Proposed trial for Agent 1 and the owner (not authorized) |
| M | [RECOGNITION-ACCEPTANCE-CRITERIA.md](RECOGNITION-ACCEPTANCE-CRITERIA.md) | Proposed proceed and enable targets |
| N | [CROSS-AGENT-HANDOFFS.md](CROSS-AGENT-HANDOFFS.md) | Proposals to Agents 1–7 (R8.1) and 1–7, 9, 10, 11 (R8.2) |

**R8.2 additions**

| Part | Document | Content |
|---|---|---|
| A | [../../research/agent8/LICENSE-VERIFICATION.md](../../research/agent8/LICENSE-VERIFICATION.md) · [MODEL-RESEARCH.md §5](MODEL-RESEARCH.md) | Code / weights / data licences separated; no candidate cleared |
| B | [MODEL-SELECTION-MATRIX.md](MODEL-SELECTION-MATRIX.md) | Per-content-type matrix; provisional testing order |
| C | [../../benchmarks/agent8/results/validation-regions.md](../../benchmarks/agent8/results/validation-regions.md) | Region-detection scorer (detection separate from transcription) |
| D | [SYNTHETIC-DATASET.md §5](SYNTHETIC-DATASET.md) | 23 synthetic raster fixtures, PNG/PGM export outside the repository |
| E | [COMMAND-SECURITY-DATASET.md](COMMAND-SECURITY-DATASET.md) · [LOCK-UNRESOLVED-PROPOSAL.md](LOCK-UNRESOLVED-PROPOSAL.md) | 71 outcome-level security cases; conservative lock proposal |
| F | [CALIBRATION-PROTOCOL.md](CALIBRATION-PROTOCOL.md) | Intervals, per-class calibration, two-reader correlation, held-out protocol |
| G | [MATHS-AMBIGUITY-CATALOGUE.md](MATHS-AMBIGUITY-CATALOGUE.md) | exact / equivalent / result-changing / unsupported |
| H | [SCIENTIFIC-RECOGNITION.md (R8.2 section)](SCIENTIFIC-RECOGNITION.md) | Physics II and biology II pages |
| I | [PREPROCESSING-SAFETY.md](PREPROCESSING-SAFETY.md) | Rules S1–S5 and tested findings |
| J | [RESOURCE-EVALUATION-PROTOCOL.md](RESOURCE-EVALUATION-PROTOCOL.md) | J1–J9 (refines Agent 7's L6) |
| K | [COVERAGE-METADATA-PROPOSAL.md](COVERAGE-METADATA-PROPOSAL.md) | Region-level coverage, page-at-a-time merge |
| L | [PHYSICAL-TRIAL-PROPOSAL.md §10](PHYSICAL-TRIAL-PROPOSAL.md) | Trial stages R0–R7 |
| M | [ADVANCED-RECOGNITION-REQUIREMENTS.md](ADVANCED-RECOGNITION-REQUIREMENTS.md) | Search, templates, variables, cross-page, recalculation, context, positioning |
| N | [RECOGNITION-ACCEPTANCE-DASHBOARD.md](RECOGNITION-ACCEPTANCE-DASHBOARD.md) | Status per area; nothing measured |

**Code:** [`benchmarks/agent8/`](../../benchmarks/agent8/README.md). **Fixtures:** `tests/fixtures/agent8/`.

## R8.3 documents (advanced recognition and integration readiness)

| Part | Document | Content |
|---|---|---|
| A | [../../research/agent8/LICENSE-VERIFICATION-R83.md](../../research/agent8/LICENSE-VERIFICATION-R83.md) | Source file hashes; code, weights and data licences separated; upstream chains; attribution; blocked hosts recorded |
| B | [RECOGNITION-ORCHESTRATION.md](RECOGNITION-ORCHESTRATION.md) | Synthetic orchestration harness mirroring Agent 2's shapes; findings S8-O1 to O3 |
| C | [ADVANCED-HANDWRITING-FIXTURES.md](ADVANCED-HANDWRITING-FIXTURES.md) | 11 stroke layouts: connected, spacing, overlap, columns, corrections, erasure, dense, sizes, low contrast, cropped |
| D | [MATHS-AMBIGUITY-CATALOGUE.md §5](MATHS-AMBIGUITY-CATALOGUE.md) | 32 more entries in 18 topics; three evaluator safety fixes |
| E, F | [SCIENCE-DIAGRAM-FIXTURES.md](SCIENCE-DIAGRAM-FIXTURES.md) | 18 physics and biology diagrams; text, structure and interpretation scored separately; overclaim metric |
| G | [COMMAND-SECURITY-DATASET.md (R8.3)](COMMAND-SECURITY-DATASET.md) · [OWNER-DECISION-PROPOSALS.md](OWNER-DECISION-PROPOSALS.md) | 77 static cases; 29 temporal sequences; D-1 crossed-out locks, D-2 decimal commas |
| H | [CALIBRATION-PROTOCOL.md (R8.3)](CALIBRATION-PROTOCOL.md) | Writer-level split and quarantine; FAR/FRR bounds; per-model calibration; evidence gate |
| I | [EXPORT-FORMAT-INTEGRATION.md](EXPORT-FORMAT-INTEGRATION.md) | Bounded PDF structure inspector; sanitized observation; routing per page class |
| J | [RESOURCE-EVALUATION-PROTOCOL.md §7](RESOURCE-EVALUATION-PROTOCOL.md) | Owner floor of 300 MB (stricter rules win); switching, queues, recovery |
| K | [CROSS-AGENT-HANDOFFS.md (R8.3)](CROSS-AGENT-HANDOFFS.md) | Branch inventory; handoffs to Agents 1–11 |

**No recognition model was downloaded or run in R8.3. No measured accuracy exists for any model.**

## R8.4 documents (recognition validation and E3 integration readiness)

| Part | Document | Content |
|---|---|---|
| A | [EXPORT-FORMAT-INTEGRATION.md §6](EXPORT-FORMAT-INTEGRATION.md) | Agent 1's verified E2 facts as a structural gate (`matches-e2`); other structures unverified |
| B | [RESOURCE-EVALUATION-PROTOCOL.md §8](RESOURCE-EVALUATION-PROTOCOL.md) | Owner rules: 300 MB, 30 s stability, stop on instability or a monitoring gap, sequential, no retries; model-specific requirements separate |
| C | [RECOGNITION-ORCHESTRATION.md §7](RECOGNITION-ORCHESTRATION.md) | 90-pair, 21-category merge catalogue; re-runs against Agent 2 at `a945a1b` and `89e9d53` |
| D | [VECTOR-HANDWRITING-EVALUATION.md](VECTOR-HANDWRITING-EVALUATION.md) | 16 vector fixtures, scorer, cross-check against Agent 1's E3a |
| E | [RASTERIZATION-ACCEPTANCE.md](RASTERIZATION-ACCEPTANCE.md) | 96–400 DPI procedure; criteria R1–R10 for E3b |
| F | [WINDOWS-HANDWRITING-READINESS.md](WINDOWS-HANDWRITING-READINESS.md) | Documented facts and a synthetic acceptance protocol; not executed |
| G | [../../research/agent8/MODEL-FEASIBILITY-R84.md](../../research/agent8/MODEL-FEASIBILITY-R84.md) | Code, weights, data and resources per candidate; no candidate cleared |
| H | [COMMAND-SECURITY-DATASET.md (R8.4)](COMMAND-SECURITY-DATASET.md) · [OWNER-DECISION-PROPOSALS.md (R8.4)](OWNER-DECISION-PROPOSALS.md) | 49 temporal sequences; D-1 and D-2 in R8.4 wording, pending approval |
| I | [SCIENCE-DIAGRAM-FIXTURES.md §5](SCIENCE-DIAGRAM-FIXTURES.md) | 31 diagrams; uncertainty and clarification; a region is never structure |
| J | [REAL-HANDWRITING-EVALUATION-PLAN.md](REAL-HANDWRITING-EVALUATION-PLAN.md) | Owner-authorized future evaluation: session split, duplicates, FAR/FRR sample sizes, privacy, deletion |
| K | [CROSS-AGENT-HANDOFFS.md (R8.4)](CROSS-AGENT-HANDOFFS.md) | Heads at cutoff, post-cutoff re-checks, handoffs to A1, A2, A3, A5, A6, A7, A9, A11 |
| L | [BENCHMARK-RESULTS.md (R8.4)](BENCHMARK-RESULTS.md) · [RECOGNITION-ACCEPTANCE-DASHBOARD.md](RECOGNITION-ACCEPTANCE-DASHBOARD.md) | 210/210 tests; 15/15 mutations; baseline identical to `main` |

**No recognition model was downloaded or run in R8.4. No real handwriting was collected. No measured accuracy exists for any model.**

## R8.5 (production recognition integration support)

| Item | Where |
|---|---|
| E3b Windows ink guidance for Agent 1: approach, helper rules, coordinates, rasterization criteria, acceptance | [E3B-RECOGNITION-GUIDANCE.md](E3B-RECOGNITION-GUIDANCE.md) |
| Handoffs to Agents 1, 2, 5 and 6 (heads A2 `9f8e9a2`, A5 `a9125fa`) | [CROSS-AGENT-HANDOFFS.md §R8.5](CROSS-AGENT-HANDOFFS.md) |
| Agent 6 resource findings S6-H02b, H03, H03b, H03c, H05 and H07: all closed in the Agent 8 guard | [CROSS-AGENT-HANDOFFS.md §R8.5 A6](CROSS-AGENT-HANDOFFS.md) |
| Acceptance tools | `benchmarks/agent8/windows/e3bAcceptance.ts`, `pipeline/crossCheckRegions.ts`, `raster/crossCheckRaster.ts`, `vector/crossCheckReconstruction.ts` (E3a flags) |

**No recognizer was run and no accuracy is claimed.** The first workflow needs an owner decision: confirmation on the PC, or calibration.

## R8.6 (critical handwriting recognition recovery)

| Item | Where |
|---|---|
| **Recommendation:** native pen strokes → MyScript iink (primary); Windows ink + Uni-MuMER 2B for maths (fallback). Evidence, hardware, licensing, Agent 1's procedure, approvals | [RECOGNITION-RECOVERY.md](RECOGNITION-RECOVERY.md) |
| Real-handwriting acceptance: held-out data sealed before any run, two blind transcriptions, gates A1–A12 | [REAL-HANDWRITING-ACCEPTANCE.md](REAL-HANDWRITING-ACCEPTANCE.md), `benchmarks/agent8/acceptance.ts` |
| Exchange checks for a MyScript helper (`engine: 'myscript'`) | `benchmarks/agent8/windows/e3bAcceptance.ts` |
| Agent 6 S8 P-2 closed: acceptance files only in the private recognition folder, never in a synced folder | `benchmarks/agent8/lib/privateFiles.ts` |
| Handoffs to Agents 1, 2, 5, 6 and 7 | [CROSS-AGENT-HANDOFFS.md §R8.6](CROSS-AGENT-HANDOFFS.md) |

**No recognizer was run, nothing was downloaded, and no accuracy is claimed.**

## R8.7 (recognition fallback implementation readiness)

| Item | Where |
|---|---|
| **Final 8 GB architecture** (revises R8.6). MyScript iink on native strokes is the primary. Windows ink reads text when MyScript is absent. Maths with no maths engine is unread, and the PC asks for it to be typed. UniMERNet-T int8 is a conditional maths fallback. Uni-MuMER 2B is refused on this laptop | [RECOGNITION-FALLBACK-READINESS.md](RECOGNITION-FALLBACK-READINESS.md) |
| Installation approval packages A–D: steps, exact pins and hashes, sizes, memory, licences. Nothing downloaded | [INSTALLATION-APPROVAL-PACKAGE.md](INSTALLATION-APPROVAL-PACKAGE.md) |
| Adapters, line router, bounded process runner (Agent 6 S9-H1 to H5), synthetic engines | `benchmarks/agent8/adapter/` |
| Disagreements that change mathematical meaning: exponents, fractions, roots, signs, scientific notation, units | `benchmarks/agent8/lib/mathMeaning.ts`, RECOGNITION-FALLBACK-READINESS.md §3 |
| Held-out acceptance without writer leakage: writers, owner and cross-writer claims, committed text refused, gate A13 | [REAL-HANDWRITING-ACCEPTANCE.md](REAL-HANDWRITING-ACCEPTANCE.md) |
| Agent 6 S9-P2a, P2b and P2c closed: never written through a link or into a second name; fixed refusals | `benchmarks/agent8/lib/privateFiles.ts` |
| Handoffs to Agents 1, 2, 3, 6, 7, 10 and 11 | [CROSS-AGENT-HANDOFFS.md §R8.7](CROSS-AGENT-HANDOFFS.md) |
| **I9-R2 (#12):** existing A8, A2 and A11 synthetic checks mapped to minimum cases for ink order, incomplete-input refusal, abstention, ANSWER and lock precedence. All SIMULATED, kept apart from the accuracy gate; the blocked gate stated for A1; native input questions for A11 | [I9-R2-SIMULATED-ACCEPTANCE-MAP.md](I9-R2-SIMULATED-ACCEPTANCE-MAP.md) |

**No recognizer or model was run, nothing was downloaded, and no accuracy is claimed. Agent 1's P-1 still blocks real
acceptance data.**

## Recommended recognition architecture (R8.1 proposal; superseded by [RECOGNITION-RECOVERY.md](RECOGNITION-RECOVERY.md))

```
export (Agent 1)                       strokes ▸ vector paths ▸ raster  (best available; format verified first)
  │
  ▼
preprocess                             template removal · ink-only · render strokes to images where needed
  │
  ▼
region detection + typing              text · math · table · diagram · graph · label · annotation · correction
  │                                    strike/scribble detection (geometry) · reading order · margin streams
  ▼
per-region readers (one model loaded at a time; Agent 7 decides the fit)
  text lines ─▶ TrOCR-class line model        maths ─▶ formula model (TexTeller-class)
  labels / region typing / second reader ─▶ small VLM (Qwen3-VL-class), never trusted alone
  │
  ▼
evidence fusion                        faithful readings + alternatives · agreement check · layout consistency
  │                                    page symbol table (flags only) · NO silent correction
  ▼
decision per region                    accept · clarify · reprocess(once) · mark-incomplete · suppress
  │                                    page status complete/partial (never complete with gaps)
  ▼
Agent 2 activation (unchanged policy: lock first, exact standalone uppercase, thresholds, ledger)
Agent 2 context ▸ Agent 3 (checks ambiguity impact, equivalence) ▸ response with a transcript of what was read
```

Activation commands use the same readers, plus independent geometric checks: a standalone line, no crossing strike stroke, not in a table cell, and normal orientation. ANSWER and UNLOCK AI also need two-reader agreement.

## Remaining blockers and uncertainties (R8.1; see RECOGNITION-ACCEPTANCE-DASHBOARD.md for the R8.2 status)

1. **Export format unknown** (vector vs raster, text layer, erased ink). This blocks the choice of stroke vs image pipeline. Owner: Agent 1.
2. **No measurement on the owner's handwriting.** Every accuracy statement is published-benchmark or synthetic. Owner: Agent 1 + the owner, via the trial.
3. **Weights licences unconfirmed** for TrOCR, TexTeller, Uni-MuMER and Qwen3-VL 2B/8B; several strong maths models have research-only or missing licences. Owner decision.
4. **Resource fit unknown** on 8 GB RAM / 4 GB VRAM with model swapping. Owner: Agent 7.
5. **No usable confidence signal established.** Ollama VLM log-probability availability is unverified, and calibration needs real data.
6. **No permissive offline stroke-based maths recognizer** was found (Seshat is GPL and Linux-only).
7. **TexTeller's handwriting performance is unpublished.**
8. Research was limited to github.com page reads plus search excerpts. arXiv, Hugging Face and Ollama pages could not be fetched from this session, so [S] facts need re-checking.

## Recommended next research batch (R8.1 proposal; items 1–4 delivered in R8.2)

1. Re-verify the [S] facts and licences when arXiv, Hugging Face and Ollama pages are reachable (owner network setting), and add SmolVLM.
2. **Region-matching utility:** IoU-based matching of detected regions to reference items, so that the trial output can be scored without manual pairing.
3. **Synthetic raster renders** of the corpus (dependency-free SVG → PNG is not possible without a rasterizer; propose a pure-TS rasterizer extension, or reuse Agent 2's `rasterize`, if approved) for format-comparison plumbing.
4. Extend the command dataset with Agent 6's adversarial cases (printed text, injection sentences, homoglyph outputs).
5. After the phase 0 export verification, specialize INPUT-FORMAT-FEASIBILITY.md to the confirmed format.
6. After the first trial, set measured thresholds and revise the acceptance criteria.

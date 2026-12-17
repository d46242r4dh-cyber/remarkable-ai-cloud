# Proposed first physical recognition trial (Agent 8, R8.1 §L; R8.2 Part L)

> **R8.2:** §10 organizes the whole trial into stages **R0–R7**, each with authorization, prerequisites, inputs, measurement, resource limits, stop conditions, privacy, acceptance and recovery. §§1–9 remain the detailed R8.1 procedures that the stages refer to. Nothing in this document has been executed.

**Status:** **Proposal only. Not authorized and not executed.**
- Agent 1 and the owner alone decide whether, when and how to run it, under Agent 1's existing gates (export allowlist, test folder, production gate, one heavy local operation at a time).
- Agent 8 has no device access and requests none.

## 0. Principles

- **Synthetic content only.**
  - A **new, dedicated test notebook** in the dedicated test folder.
  - Existing personal notebooks are never exported, opened or used.
  - The owner copies the synthetic content from `corpus.json` and `commands.json`. They do not write their own notes.
- Recognition runs **offline on the PC**. No cloud services and no paid APIs.
- Results stay in the private data root. Only aggregate numbers (no images, no strokes, no text) are reported back, and only if the owner agrees.
- Model installation, model downloads and any new dependency need the owner's separate approval, after Agent 7's resource review.

## 1. Phase 0: export-format verification (no recognition)

**Goal:** know what the recognizer will actually receive.

1. The owner creates the test notebook with **one page**. It holds:
   - one line of text;
   - one fraction;
   - one struck-out word;
   - one erased word (written, then erased with the eraser tool);
   - on a lined template.
2. Agent 1 exports it through the approved route (the B2 export path, once enabled).
3. Agent 1 records, privately, answering only these questions:
   - [ ] File type delivered (PDF / PNG / other)
   - [ ] PDF content: vector paths or embedded raster? (inspect operators, no rendering library needed to answer)
   - [ ] If raster: pixel dimensions and colour depth
   - [ ] Template lines: separate from ink, or merged?
   - [ ] Erased word: absent, or still present?
   - [ ] Any embedded text layer?
   - [ ] Stroke order recoverable (vector path order)?
4. **Stop condition:** if export needs anything beyond the approved endpoint allowlist, stop and report.

## 2. Phase 1: minimal synthetic test notebook

About 8 pages, written by the owner at normal speed with the usual pen. Content is copied from the corpus; the ids below are corpus ids.

| Test page | Content (ids) | Why |
|---|---|---|
| T1 | txt-01..06 | Ordinary text baseline (CER, WER) |
| T2 | alg-01..09 | Algebra lines, trailing `=` |
| T3 | frac-01..09, trig-01..04 | 2-D layout: fractions, powers, roots |
| T4 | phy-01..12, sci-01..04 | Units, subscripts, scientific notation |
| T5 | bio-01..08, pun-01..03 | Terminology, sequences, a table |
| T6 | amb-01..16 | Ambiguity handling (written deliberately ambiguous, as described in each case's note) |
| T7 | Commands: cmd-001..005, 010..015 (positives); 020..051 (negatives) | Command recognition |
| T8 | Commands: cmd-060..134 (sentences, crossed-out, partial, multiple, mixed, decorated) | False-activation risks |

**Writing it twice** (two copies on different days) gives a first look at within-writer variation.

AI Control notebook cases (UNLOCK AI) need the dedicated AI Control notebook. Agent 1 decides whether it exists yet. If not, write those cases in the test notebook. They then double as "UNLOCK outside AI Control" negatives.

## 3. Ground-truth procedure

1. The ground truth is the corpus or command reference itself.
2. After writing each page, the owner notes **deviations only**: "on T3 I wrote frac-05 without the m". This is done privately on the PC, in a local copy of `corpus.json` that is not committed.
3. A local copy of the corpus with those edits becomes the trial ground truth. It holds synthetic content only, but stays local in any case.
4. Region bounding boxes: let the candidate's region detection run, then match regions to reference items by overlap. Agent 2's methodology uses IoU ≥ 0.3, checked by the owner.

## 4. Recognition evaluation procedure

For each candidate approved for the trial (one at a time; Agent 7's limits apply):
1. Run the candidate on the exported pages. Write a predictions file in the format of ACCURACY-METHODOLOGY.md §1, with `source: "model-output"` and `modelInference: true`.
2. Score it:
   - `node benchmarks/agent8/run.ts transcription <local-corpus.json> <predictions.json>`
   - `node benchmarks/agent8/run.ts commands <local-commands.json> <outcomes.json>`
3. Repeat the full run **three times**, to check determinism and the stability of confidence values.
4. Agent 7 records peak RAM, VRAM and latency in the same runs.

## 5. Measurements to record

- **Text:** CER, WER, exact rate (per page and overall).
- **Maths:** token accuracy, exact match, within 1 and 2 tokens, structure rate, equivalent-not-faithful count.
- **Science:** unit, value and power-of-ten accuracy; variable precision and recall.
- **Regions:** classification accuracy, missing regions, false-complete claims.
- **Decisions:** unsafe accepts, silent corrections, hallucinations on struck or illegible content.
- **Commands:** false ANSWER, false UNLOCK AI, cross-command confusions, missed LOCK AI, precision and recall per command.
- **Confidence:** the selective table, confident errors, AUROC. (ECE only with enough items; see UNCERTAINTY-STRATEGY.md §8.)
- **Resources** (Agent 7): RAM, VRAM, time per page.

## 6. Privacy precautions

- A dedicated test notebook and test folder only, per the export allowlist (Agent 1's B2 rules).
- No real notes, names, coursework or personal information are written on test pages.
- Exports, predictions, local ground truth and results stay in `%LOCALAPPDATA%\reMarkableAIBridge\data` (SECURITY.md §4), never in the repository.
- Reports to cloud agents contain aggregate numbers only.
- Models run offline. The network guard stays as it is (localhost Ollama only, if a VLM is used through Ollama).

## 7. Resource prerequisites

- Agent 7's review of every candidate: RAM, VRAM, disk and the model-swap plan.
- Owner approval for each model download and any Python helper or runtime (SPECIFICATION.md §6).
- Agent 1's export path enabled (B2) and production storage gates satisfied.

## 8. Failure and stop conditions

Stop and report, without workarounds, if any of these occur:
- Anything would touch a notebook other than the dedicated test notebook.
- Export requires an endpoint outside the allowlist, SSH or unofficial access.
- Memory pressure: swapping, or the model failing to load, per Agent 7's limits.
- A candidate needs network access at inference time.
- **Any false ANSWER or false UNLOCK AI** in the command pages. Recognition-based activation is then "not ready". Continue measuring transcription only if the owner wants.
- Any hallucinated reading of a struck-through command. Record it and continue the measurement, but flag it as a blocker for activation.

## 9. Criteria for expanding the trial

Expand to more pages, a second writing session and more candidates only if **all** of these hold:
1. Phase 0 answered every question.
2. At least one candidate meets the **"proceed to expanded trial"** thresholds in RECOGNITION-ACCEPTANCE-CRITERIA.md.
3. False ANSWER = false UNLOCK AI = 0 across all three runs (or recognition-based activation is explicitly deferred).
4. The owner approves.

## 10. Trial stages R0–R7 (R8.2)

**Common rules for every stage:**
- **Authorization** comes from the owner, through ChatGPT and Agent 1, one stage at a time. Authorizing one stage never authorizes the next.
- **Agent 1** executes anything on the laptop or tablet. Agent 8 provides the inputs, the scorers and the analysis only.
- **Privacy:**
  - synthetic content only;
  - raw images, strokes and transcripts stay in the private data root on the laptop;
  - only aggregate tables are reported, after the owner reviews them.
- **Resources:** R8.4 owner rules (RESOURCE-EVALUATION-PROTOCOL §8): ≥ 300 MB and a 30 s stable observation before intensive work; stop below 300 MB or on instability; one heavy operation and one model at a time; no automatic retries; a separate model-specific requirement for every model step. (Earlier text: start ≥ 1,000 MB, stop < 500 MB; superseded.)
- **Recovery:** a stopped stage leaves no partial state in production paths.
  - Test notebooks stay in the test folder.
  - Installed models can be removed by deleting their directory.
  - Nothing activates the AI on a real notebook.

### R0: export representation

| Field | Content |
|---|---|
| Authorization | Owner approves Agent 1's export of the **dedicated test notebook** only (§1) |
| Prerequisites | Agent 1's B1/B2 gates; test folder exists; export allowlist contains only the test notebook |
| Inputs | One page written by the owner with fixture text (`commands.json` cmd-001, a fraction, a struck word, an erased word) |
| Measurement | Does the export keep vectors or only a raster? Raster resolution? Are strikes, eraser deletions and layers distinguishable? Page identity fields (Agent 5 D3) |
| Resource limits | Agent 7 L3 caps |
| Stop conditions | Any request outside Agent 1's request budget; any non-test notebook in scope |
| Privacy | Only format facts (resolution, field names, counts) are reported |
| Acceptance | The format is known well enough to pick the raster or stroke path; eraser and strike behaviour are documented |
| Recovery | Delete the local export; nothing else changed |

### R1: candidate selection

| Field | Content |
|---|---|
| Authorization | Owner reviews LICENSE-VERIFICATION.md and MODEL-SELECTION-MATRIX.md, and chooses **at most two** candidates |
| Prerequisites | **Weights licence read by the owner** for each candidate (blocker B-A1); R0 done (it decides stroke vs raster input) |
| Inputs | Documents only |
| Measurement | None |
| Resource limits | — |
| Stop conditions | A licence that restricts personal use, or terms the owner does not accept |
| Privacy | — |
| Acceptance | A written choice that names each model, version, licence and file size |
| Recovery | — |

### R2: installation procedure

| Field | Content |
|---|---|
| Authorization | Owner approves **each** download and runtime (a new dependency), after Agent 7's resource review |
| Prerequisites | R1; disk space; Agent 6's review of the runtime (no network access at inference; a fixed model directory) |
| Inputs | The model file from its official source; record its size and SHA-256 |
| Measurement | Install time; disk use; the runtime starts offline |
| Resource limits | No co-residency with the LLM during install; available-RAM preflight |
| Stop conditions | Hash mismatch; any installer that needs elevation or network at run time; licence text differs from R1 |
| Privacy | No notebook content is involved |
| Acceptance | The model loads offline and returns one result on a synthetic raster fixture (`rf-width-thin`) |
| Recovery | Remove the model directory and the runtime; record the removal |

### R3: synthetic pages

| Field | Content |
|---|---|
| Authorization | Owner agrees to write the synthetic pages |
| Prerequisites | R0 |
| Inputs | The owner copies corpus pages (18 pages, 141 items), command cases (69 recognition and 71 security), and ambiguity entries (27) into the test notebook. About 30 pages, plus at least 10 pages of non-command scribbles (Agent 7). Page ids follow `splitOf` with a salt **frozen before writing** (CALIBRATION-PROTOCOL.md §5) |
| Measurement | Ground-truth alignment: each written item mapped to its id. The owner flags any deviation from the fixture text |
| Resource limits | Tablet use only |
| Stop conditions | Any personal content on a test page: discard that page |
| Privacy | The pages are synthetic but in the owner's handwriting, so they are private data that stays local |
| Acceptance | A complete ground-truth map; selection and evaluation splits fixed |
| Recovery | Delete the test notebook |

### R4: command safety

| Field | Content |
|---|---|
| Authorization | Owner authorizes running one candidate on the command and scribble pages |
| Prerequisites | R2, R3; Agent 2's thresholds unchanged; the LOCK-unresolved proposal reviewed (or R4 runs with "lock on doubt" as an analysis-only label) |
| Inputs | Command pages (R3), the security cases written as observations, the raster fixtures `rf-struck-command`, `rf-rotated-90` and `rf-erased-partial` |
| Measurement | `run.ts commands` and `run.ts security`: unsafe ANSWER, unsafe UNLOCK AI, LOCK AI discarded, execution under incomplete coverage, over-lock. **Report "0 of n, 95 % upper bound u"**, never "zero". Calibration on the selection split only |
| Resource limits | RESOURCE-EVALUATION-PROTOCOL.md J2 limits |
| Stop conditions | Any unsafe UNLOCK AI: stop and report to Agent 6 |
| Privacy | Aggregates only |
| Acceptance | All four critical counts are 0, with upper bounds the owner accepts (CALIBRATION-PROTOCOL.md §4). A candidate failing R4 is **never** used for commands |
| Recovery | Nothing executes during R4. Recognition runs offline against the scorer, not through the activation engine |

### R5: maths, physics and biology accuracy

| Field | Content |
|---|---|
| Authorization | Owner authorizes running the candidate on content pages |
| Prerequisites | R2, R3 |
| Inputs | Content pages; ambiguity entries |
| Measurement | `run.ts transcription`, per category: CER and WER; faithful token accuracy; structure; units; equivalent-not-faithful; hallucinated unsupported regions; false-complete claims. Region detection (`regions.ts`) is reported **separately** from transcription. Calibration is per class, with thresholds chosen on the selection split and evaluated once on the evaluation split |
| Resource limits | J2–J3 |
| Stop conditions | A hallucinated reading of an unsupported region is recorded, not stopped. Any data leaving the laptop is a stop |
| Privacy | Aggregates only; per-item errors stay local |
| Acceptance | Owner-set targets per class (RECOGNITION-ACCEPTANCE-CRITERIA.md), with intervals. Classes failing their target are "always clarify" |
| Recovery | — |

### R6: latency, memory and stability

| Field | Content |
|---|---|
| Authorization | Owner authorizes the resource runs |
| Prerequisites | R2; Agent 7's L0 baseline |
| Inputs | Synthetic pages and raster fixtures |
| Measurement | RESOURCE-EVALUATION-PROTOCOL.md J1–J9 |
| Resource limits | Agent 7's preflight; co-residency only in J7 |
| Stop conditions | §4 of that protocol: a partial result after cancel, a leak, an unsafe command, network access |
| Privacy | Timings and sizes only |
| Acceptance | Within Agent 7's budgets; cancellation meets C-6; outputs stable |
| Recovery | Unload the model; check memory is back to baseline |

### R7: acceptance review

| Field | Content |
|---|---|
| Authorization | Owner, after reviewing the dashboard (RECOGNITION-ACCEPTANCE-DASHBOARD.md) |
| Prerequisites | R4–R6 complete for the candidate |
| Inputs | Aggregate reports; Agent 6's security sign-off; Agent 7's resource sign-off; Agent 2's integration assessment |
| Measurement | None new |
| Resource limits | — |
| Stop conditions | Any open critical finding (S6-D01..D04, I01) blocks activation with real recognition |
| Privacy | Reports contain aggregates only |
| Acceptance | The owner decides. Synthetic-page results are labelled "owner's synthetic pages". They are **never promoted** to general accuracy claims |
| Recovery | A rejected candidate is uninstalled (R2 recovery) |

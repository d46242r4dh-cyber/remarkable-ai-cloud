# Recognition orchestration: synthetic evaluation harness (Agent 8, R8.3 Part B)

**Status:** synthetic and dependency-free. Mock adapters only; nothing was downloaded or run. **This is not a production pipeline and does not compete with one.** Agent 2 owns the recognition engine (`src/recognition/` on `claude/hopeful-hypatia-airb3y`, read at `1793905`). This harness lets Agent 8 and Agent 9:

- reproduce the orchestration behaviours that decide whether a reading is usable;
- run the same scenarios against real adapters once a model evaluation is authorized;
- feed concrete findings back to Agent 2.

Code: `benchmarks/agent8/pipeline/harness.ts`. Scenarios: `tests/fixtures/agent8/pipelineScenarios.ts`. Tests: `benchmarks/agent8/test/pipeline.test.ts` (18 tests; mutation-checked, §5).

## 1. Stages

```
page ─► classify document ─► identify page ─► segment (given) ─► per region: select ≤ 3 adapters by kind and priority
      ─► run each under a region timeout and the total deadline (virtual clock) ─► validate output ─► calibrate per adapter
      ─► merge (agreement / conflict / alternatives) ─► region status ─► coverage record ─► checkCoverage ─► commandGate
```

| Stage | What the harness does | What it deliberately does **not** do |
|---|---|---|
| Document classification | `blank`, `notes`, `maths`, `science`, `diagram-heavy`, `command-only`, `mixed`, `layout-failed`, from region kinds | Infer subject matter or meaning |
| Page identification | `new`, `duplicate` (same id, same content), `copied-content` (new id, content already seen), `id-conflict` (same id, different content), `identity-unavailable` | Use real notebook or page identifiers. Ids are invented strings |
| Segmentation | Takes regions as given (ground truth from fixtures). `regions: null` simulates layout failure | Detect regions: Agent 2's `classifyRegions` does that; Agent 8 scores it with `lib/regions.ts` |
| Adapters | Families: handwriting, maths, science, diagram, command. Each declares kinds, priority, a virtual cost and a calibration map | Run a model |
| Alternatives | Every distinct reading is kept, ranked; raw candidates are kept before calibration | Drop a minority reading |
| Calibration | Piecewise-linear per adapter (same semantics as Agent 2's `calibrate`) | Claim the map is measured: maps in scenarios are invented |
| Conflicts | Top two groups within `conflictMargin` (0.15): the chosen confidence is capped at 0.5 | Break the tie by guessing |
| Unsupported content | `diagram`, `graph`, `table` → placeholder, confidence 0, status `unsupported`, `structure: 'detected-not-understood'`. Label text stays an alternative only. `unknown` → `[unsupported]` | Claim diagram understanding from region detection |
| Partial recognition | Deadline: remaining regions are `missing` and the page is `failed`, so coverage is incomplete | Present a partial page as complete |
| Cancellation | The in-flight adapter result is discarded and counted (`lateResultsDiscarded`); remaining regions are `cancelled` | Merge a result that arrived after cancellation |
| Lock epoch | `epochAt(t)` is sampled at start and end; a change marks the run `stale` | Decide what the lock is. Agent 1's lock and Agent 2's ledger do |
| Output | `authorizes: false` (literal type). `commandGate()` returns `lock-only` when the run is cancelled, stale or partial; otherwise `may-evaluate` | Authorize ANSWER or UNLOCK. `may-evaluate` only means "pass these readings to Agent 2's policy" |

## 2. Mapping to Agent 2's engine (read-only reference)

| Agent 2 (`src/recognition/ensemble.ts`, `regions.ts`) | Harness | Difference, and why |
|---|---|---|
| `RegionKind` (writing, math, table, graph, diagram, struck) | `HKind` adds `science`, `command`, `unknown` | Evaluation-only kinds, so adapters can be scored per family. A proposal, not a contract change |
| `RegionRecognizer.recognizeRegion(input, signal)` (async) | `Adapter.run(region)` (sync) plus `costMs` | A virtual clock makes timeouts, deadlines and cancellation deterministic in tests |
| `EnsembleLimits` / `DEFAULT_ENSEMBLE_LIMITS` | `Limits` / `LIMITS` | Same names and values |
| `calibrate`, `CalibrationMap` | Same semantics | — |
| `mergeCandidates`: normalized-key or ≥ 0.9 similarity, plus `materialSignature` | `merge` / `agree`: **maths requires an identical structural key; text requires a word-by-word match with a polarity check** | See findings S8-O1 and S8-O2 |
| Total deadline → `throw RangeError` (whole page fails) | Deadline → `missing` regions, page `failed`, coverage incomplete | Both fail closed. The harness keeps the regions already read, for evaluation only. Agent 2's behaviour is safe and need not change |
| `runOne` rethrows on caller abort | Late result discarded and counted | Equivalent safety. The harness makes the late result visible to tests |
| `region.detail.overlap` / `orderUncertain` → cap at 0.5 | Not modelled (regions are given) | Covered by the advanced handwriting fixtures (Part C) for Agent 2's segmenter |
| `needsClarification`, `selectClarification` | Not reimplemented | Presentation is Agent 10's; the harness keeps alternatives so it can be scored later |
| Struck region → `~~content~~` | `struck` handled as writing | Command handling of struck regions is in COMMAND-SECURITY-DATASET and the owner-decision proposal |

## 3. Findings for Agent 2 (and Agent 3 for maths, Agent 4 for notes)

Method: the R8.2 ambiguity catalogue (`tests/fixtures/agent8/mathAmbiguity.ts`, 21 result-changing pairs) was compared using a **scratchpad copy** of Agent 2's `normalizeReading`, `similarity` and `materialSignature`, which was not committed. The test asked whether `mergeCandidates` would put the intended reading and the result-changing reading in the same agreement group.

**S8-O1 (maths, result-changing merge).** 3 of 21 result-changing pairs would be **merged as agreement**, and their confidence then raised by the agreement bonus:

| Intended | Other reading | Why it merges |
|---|---|---|
| `\frac{1}{2}x` | `\frac{1}{2x}` | `normalizeReading` strips `{}`, so both normalize to `\frac12x`. The signatures are identical |
| `a_{n+1}` | `a_n + 1` | Both normalize to `a_n+1` |
| `\sqrt{x+1}` | `\sqrt{x}+1` | Both normalize to `\sqrtx+1` |

The R8.3 extended catalogue adds 2 more of 43 (`\frac{a+b}{c+d}` vs `\frac{a+b}{c}+d`, `2^{n+1}` vs `2^n+1`): **5 of 64** in total (MATHS-AMBIGUITY-CATALOGUE §5). These are grouping and scope errors: the same characters with different structure. `materialSignature` cannot see them by design. If two recognizers disagree in exactly this way, the engine would report **agreement with raised confidence** rather than a conflict. **Proposed fix:** keep braces in the maths comparison key; drop braces only around a single token (`x^{2}` ≡ `x^2`); never use similarity for maths. The harness's `structuralKey` does this. All 21 pairs stay separate, and presentational variants (`\times`/`×`/`·`, `\left(`, spacing, `x^{2}`) still agree. Test: "every result-changing pair in the R8.2 ambiguity catalogue stays separate".

**S8-O2 (text, meaning-changing merge).** For text the signature has no letters, so a one-letter polarity change merges when the similarity is ≥ 0.9:

| Reading A | Reading B | Agent 2 merges? | Harness merges? |
|---|---|---|---|
| the mass is not conserved | the mass is now conserved | **yes** (0.96) | no: negation word |
| the reaction is reversible | the reaction is irreversible | **yes** (0.93) | no: one word contains the other |
| current increases | current decreases | no (0.88) | no |
| heated to 100 C | heated to 10 C | no (digits differ) | no |

Severity is lower than S8-O1: text is not used for calculation. It matters for study notes (Agent 4) and for search and recall (Agent 11). **Proposed fix:** compare word by word. Never merge when a negation word differs or when one word contains the other (an added prefix or suffix). **Known limit of the harness rule:** a one-edit change between two real words (for example ion / iron) still merges. Scientific terms need a stricter list; this is open with Agent 4.

**S8-O3 (observation, no defect).** Agreement raises confidence (`c + (1−c)·0.25` per extra recognizer). That assumes the recognizers err independently. The harness counts only **distinct** adapters (tested), and so does Agent 2's set-based grouping. Reader correlation must be measured (CALIBRATION-PROTOCOL; `agreementAnalysis`) before the bonus is trusted.

All three findings are handoffs. No shared file was changed.

## 4. Scenarios covered by tests

Each item below is a test:

- baseline: complete, deterministic, `authorizes: false`;
- result-changing maths kept separate;
- presentational maths agrees;
- text polarity and number changes kept separate;
- diagrams detected, not understood;
- total deadline leaves coverage partial: ANSWER and UNLOCK blocked, LOCK allowed;
- a per-region timeout fails one adapter while another still answers;
- cancellation discards the late result and marks the rest cancelled;
- a lock-epoch change makes the run stale even when coverage is complete;
- adapter error and invalid output are recorded;
- a confidence > 1 is invalid output, not clamped;
- an unknown kind and a missing adapter are reported, not dropped;
- layout failure and too many regions fail closed;
- page identity: duplicate, copied content, id conflict, unavailable;
- document classes;
- per-adapter calibration applied before the merge, with raw output preserved;
- one adapter repeating itself is not corroboration.

## 5. Mutation check (run 2026-12-15)

| Mutation | Tests failing |
|---|---|
| strip braces in `structuralKey` | 3 |
| remove the text polarity guard | 1 |
| `commandGate` ignores `stale` | 1 |
| do not count late results | 1 |
| remove the agreement bonus | 1 |
| mark a page with a failed region as processed | 1 |
| remove the per-adapter timeout | 2 |
| do not report a missing adapter | 1 |
| remove only the stale trace line | 0 (cosmetic: trace text is not asserted) |

## 6. How a later authorized evaluation would use this

1. Replace each scripted adapter with a wrapper around one real model, run by the owner under the resource protocol (RESOURCE-EVALUATION-PROTOCOL J1–J10).
2. Map that model's raw scores into `Candidate.confidence` **without** calibration. Fit the calibration map on the tuning split only (CALIBRATION-PROTOCOL §R8.3).
3. Run the same scenarios. Report per-family results through the dashboard (RECOGNITION-ACCEPTANCE-DASHBOARD), never as one accuracy figure.

## 7. R8.4: expanded S8-O1 / S8-O2 regression catalogue and re-run against Agent 2

### 7.1 Catalogue

**Fixture:** `tests/fixtures/agent8/ensembleRegressionR84.ts`, with **90 pairs** (`mr-001`…`mr-210`) in 21 categories:

- **Maths:** fraction grouping, exponent scope, nested braces, roots, function arguments, inverse trigonometry, reciprocals, derivatives, integrals, matrices, scientific notation, negative signs, inequality direction, absolute values.
- **Numbers and units:** decimal placement, chemical subscripts, units.
- **Meaning:** scientific negation, reversible and irreversible processes, vector direction, biological terminology.

**Pair types:**
- **79 `separate` pairs:** result- or meaning-changing. Each category has at least 2.
- **11 `agree` pairs:** presentational controls (spacing, `x^{2}`/`x^2`, `\times`/`\cdot`, Unicode minus, `\left(`, a sentence-initial capital, one-letter spelling slips). Without them, a rule that never merges anything would "pass".

**Regressions carried over:**
- the R8.3 S8-O1 pairs (`mr-001`, `-002`, `-010`, `-013`, `-030`);
- S8-O2 (`mr-150`, `-160`);
- Agent 9's R9-X05 (`mr-142`, "m = 5.0 kg" vs "m = 8.0 kg").

### 7.2 Harness rule changes (Agent 8 reference only; Agent 2's code untouched)

| Rule | Why | Pairs it decides |
|---|---|---|
| Text tokens are compared **case-preserving**. A case-only difference is allowed only for an ordinary word longer than 2 letters whose first letter alone changes | `mW`/`MW`, `CO`/`Co`, `pH` | mr-172, mr-181 (mr-209 agrees) |
| Tokens of ≤ 2 characters, tokens with digits, and tokens with ≥ 2 capitals (acronyms, formulas) must be identical | `N`/`E`, `2-`/`2+`, `ATP`/`ADP`, `DNA`/`RNA` | mr-174, mr-190, mr-203, mr-204 |
| A token whose non-letter characters differ is different | `a·b`/`a/b` | unit-test |
| A curated list of material close-word pairs (`MATERIAL_WORD_PAIRS`) | `afferent`/`efferent`, `ileum`/`ilium`, `absorb`/`adsorb`, `ion`/`iron` (closes the **R8.3 known limit**) | mr-201, mr-202, mr-206, mr-208 |
| **`needsClarification`**: a non-agreeing alternative with confidence ≥ 0.5 (`CLARIFY_FLOOR`) forces clarification **even outside the conflict margin**. The chosen reading is capped at 0.5, the alternative is kept, and there is no agreement bonus. Weaker alternatives are still kept, without forcing a question | "Preserve alternative readings and require clarification when the distinction is material" | every `separate` pair (test) |

**Unchanged:**
- maths still requires an identical structural key (braces kept);
- text still requires the same numbers, the same word count, a negation check and a containment check.

### 7.3 Re-run against Agent 2 (isolated scratch worktree, `claude/hopeful-hypatia-airb3y` at `a945a1b`)

**Method:**
- `git worktree add --detach <scratch>/wt-a2 origin/claude/hopeful-hypatia-airb3y`.
- `node benchmarks/agent8/pipeline/crossCheckEnsemble.ts <scratch>/wt-a2/src/recognition/ensemble.ts`.
- Agent 2's **real** `mergeCandidates` is imported from the worktree. This replaces the R8.3 scratch copy of its helper functions. Nothing in the worktree was modified, and the worktree is not committed.
- Each pair is presented as two recognizers at confidence 0.80.

`ensemble.ts` is **byte-identical** to `43cd500` and to `1793905`. P1e added `mathReading.ts` (`canonicalMath`, `confusableAlternatives`, …), but `mergeCandidates` does not use it.

| Catalogue | Result-changing pairs | Agent 2 merges as agreement (confidence 0.80 → 0.85) | Agent 8 harness merges | Presentational pairs not merged (harness / Agent 2) |
|---|---|---|---|---|
| R8.2 + R8.3 maths (real module) | 64 | **5**: amb2-13, -18, -19, amb3-02, -05 (same as R8.3) | 0 | — |
| R8.4 catalogue | 79 | **25** | 0 | 0 / 0 (of 11) |

**The 25 R8.4 merges:**
- **Maths (12):**
  - mr-001, -002 (fraction grouping);
  - mr-010, -011, -012, -013 (exponent and subscript scope);
  - mr-020 (nested fraction);
  - mr-030, -032 (radicand scope);
  - mr-081, -082 (differential inside the exponent; upper-limit scope);
  - mr-092 (matrix shape: 2×2 vs 1×4).
- **Text (13):**
  - mr-150, -151 (negation: not/now, no/a);
  - mr-160, -161, -162 (irreversible, unstable, exo/endothermic);
  - mr-172 (CO/Co);
  - mr-200–mr-204 (mitosis/meiosis, afferent/efferent, ileum/ilium, ATP/ADP, DNA/RNA);
  - mr-206 (iron/ion);
  - mr-208 (adsorb/absorb).

**Correctly kept separate by Agent 2:** inverse trigonometry, reciprocals, derivatives, scientific notation, signs, inequalities, absolute values, decimals, units and vector direction. `materialSignature` sees digits, operators and units, and R9-X05 is fixed.

**Status:** **S8-O1 and S8-O2 remain open** and are wider than reported in R8.3. They remain latent until two or more real recognizers are enabled. Agent 9 classed the related R9-X05 as release-blocking at that point, and these should be treated the same way.

**Proposed fix for Agent 2** (a handoff, not a change):
1. Compare maths by a brace-keeping structural key, without similarity (as in `structuralKey`).
2. Compare text token by token (`tokenDifference`).
3. Add a material-alternative clarification rule like `needsClarification`.

The catalogue and `crossCheckEnsemble.ts` can serve as Agent 2's and Agent 9's acceptance check: a correct fix gives 0 of 79 merged and 0 of 11 presentational pairs split.

### 7.3a Re-run against Agent 2 P1f (`89e9d53`; post-cutoff, fetched late in R8.4)

Agent 2's P1f checkpoint 1 rewrites `ensemble.ts` (+106/−19 lines): agreement is now "conservative identity, never similarity". Maths keeps grouping (`mathKey`); text compares word by word with negation, prefix/suffix, case and confusable-word guards. I re-ran the same command against the worktree, moved to `89e9d53`. Agent 2's code was not modified.

| Catalogue | Result-changing pairs merged at `a945a1b` | at **`89e9d53`** | Presentational pairs not merged |
|---|---|---|---|
| R8.2 + R8.3 maths (real module) | 5 / 64 | **0 / 64** | — |
| R8.4 catalogue | 25 / 79 | **1 / 79**: `mr-201` (afferent vs efferent neurons) | **1 / 11**: `mr-210` ("divide" vs the misspelling "dvide") |

**Reading the two remaining differences:**
- **mr-201 (safety).** "afferent" and "efferent" differ in one leading letter and have opposite meanings: towards vs away from the central nervous system. Agent 2's guards do not catch this pair. It is the only remaining wrong merge. **S8-O2 is therefore reduced but not closed.** The proposed fix is a curated material-word list (harness `MATERIAL_WORD_PAIRS`) or a rule that any differing leading letter in a word of 6 or more letters is material.
- **mr-210 (availability, not safety).** A pure spelling slip is kept separate, so the user is asked to clarify when no clarification was needed. This is the conservative direction and is acceptable. It is recorded so that Agent 2 can decide whether a spelling-normalization rule is worth its risk.

**Status:**
- **S8-O1 (maths): closed at `89e9d53` on every Agent 8 catalogue** (0 of 64 and 0 of the 50 R8.4 maths pairs).
- **S8-O2 (text): 1 open pair (mr-201).**

This applies to Agent 2's branch only; it is not yet integrated on `main`. Agent 9 should confirm the result independently.

### 7.4 For Agent 3 (academic interpretation; questions only)

These are notational questions; Agent 8 does not decide them:
- **mr-042, `\ln(2)x` vs `\ln(2x)`:** whether school notation ever writes the first form to mean the second.
- **mr-050–052, inverse trigonometry:** Agent 3 should confirm that `\sin^{-1}` is always arcsin in the curriculum, so the reading `(\sin x)^{-1}` is always a clarification, never an equivalence.
- **mr-091, a determinant written with bars:** whether a student might write `|A|`-style bars around a matrix to mean the matrix itself.
- **mr-144, decimal comma:** follows owner decision D-2 (default: clarify whenever the result changes).

### 7.5 Known limits

- The material-word list is curated and finite.
- The clarification floor (0.5) applies to **uncalibrated** confidences. It is a proposal that needs calibration (CALIBRATION-PROTOCOL).
- Agreement between real recognizers is still assumed independent, which S8-O3 says must be measured.
- Nothing here measures recognition accuracy.

# Agent 8 recognition benchmark utilities

Dependency-free evaluation utilities: TypeScript run by Node's built-in type stripping. **They are not a recognizer and run no model.** Methodology: [docs/agent8/ACCURACY-METHODOLOGY.md](../../docs/agent8/ACCURACY-METHODOLOGY.md).

| Path | Purpose |
|---|---|
| `lib/text.ts` | Edit distance, alignment, CER/WER, normalization levels, confusable characters |
| `lib/latex.ts` | Notation-preserving tokens, lenient tokens, layout parser, structure skeleton, supported command set |
| `lib/equivalence.ts` | Numeric equivalence probe (no `eval`) |
| `lib/science.ts` | Quantities (value, ×10ⁿ, unit) and variable identifiers |
| `lib/calibration.ts` | ECE, MCE, Brier, AUROC, confident errors, selective acceptance |
| `lib/commands.ts` | Command confusion matrix, precision/recall, false activation counts |
| `lib/schema.ts` | Corpus and prediction formats with strict validators |
| `lib/score.ts` | Per-item scoring, error classes, aggregation, completeness, decisions |
| `lib/report.ts` | Markdown summaries |
| `lib/synthetic.ts` | Synthetic validation prediction sets (perfect, degraded, command perfect/naive) and simulated reader pairs |
| `lib/regions.ts` | Overlap-based region matching: missing, duplicates, boundaries, splits, merges, type, reading order, margins, command regions (R8.2) |
| `lib/commandSecurity.ts` | Outcome-level command-security scorer and the reference conservative mapping (proposal) (R8.2) |
| `lib/calibrationPlus.ts` | Wilson and exact intervals, per-class calibration, two-reader correlation, held-out split and threshold selection (R8.2) |
| `lib/ambiguity.ts` | Maths ambiguity classes: exact, equivalent, result-changing, unsupported (R8.2) |
| `lib/coverage.ts` | Coverage-metadata invariants and page-at-a-time merge (proposal) (R8.2) |
| `strokes/` | Synthetic stroke font, renderer, fixture builder (NOT handwriting); `raster.ts` (rasterizer, PNG/PGM encoders), `rasterFixtures.ts` (23 raster fixtures), `preprocess.ts` (preprocessing-safety reference) |
| `raster-export.ts` | Writes the raster fixtures as images to a directory **outside** the repository (refuses one inside) |
| `generate.ts` | Regenerates every committed fixture and validation result (`--check` to verify) |
| `run.ts` | Scores a ground-truth file and a predictions file (stdout only): `transcription`, `commands`, `security` |
| `results/` | Scorer-validation outputs (synthetic; no model results) |
| `test/` | `node --test "benchmarks/agent8/test/*.test.ts"` |

The `lib/` modules import nothing outside `lib/` and no Node built-ins. Only `generate.ts`, `run.ts`, `raster-export.ts` and the tests read or write files: `generate.ts` writes inside this folder and `tests/fixtures/agent8/`; `raster-export.ts` writes only outside the repository; the tests write only to a temporary directory. Nothing contacts the network.

## R8.3 additions

| Path | Purpose |
|---|---|
| `pipeline/harness.ts` | Synthetic orchestration harness (virtual clock; mirrors Agent 2's shapes; not a pipeline) |
| `strokes/advanced.ts` | Advanced handwriting layouts. `buildAdvanced(id)` rebuilds the strokes; only the manifest is committed |
| `lib/diagrams.ts` | Three-layer diagram scorer (text, structure, interpretation) with an overclaim metric |
| `lib/commandTemporal.ts` | Temporal command-security gate, strawman and scorer |
| `lib/evaluation.ts` | Writer-level split, leakage audit, FAR/FRR, per-model calibration, evidence gate |
| `lib/resourceGuard.ts` | Stop rules (owner 300 MB floor; R8.4: Agent 7's 500 and 1,000 MB superseded, kept as `SUPERSEDED_R83` only), bounded queue, switching, recovery |
| `export/pdfInspect.ts`, `export/route.ts`, `export/syntheticPdf.ts` | Bounded PDF structure inspector, routing design, in-memory synthetic PDFs (never committed) |

New generated files: `tests/fixtures/agent8/{mathAmbiguityR83,scienceDiagrams,commandTemporal}.json`, `tests/fixtures/agent8/strokes/advanced.manifest.json` and `results/validation-{diagrams,temporal,evaluation}.md`.

## R8.4 additions

| Path | Purpose |
|---|---|
| `export/route.ts` (extended) | E2 structural gate `matches-e2`; other structures `unverified` and never command-eligible |
| `pipeline/crossCheckEnsemble.ts` | Runs the R8.4 merge catalogue against an external `ensemble.ts` given by path (a scratch worktree) |
| `vector/outline.ts`, `vector/fixtures.ts`, `vector/metrics.ts`, `vector/crossCheckReconstruction.ts` | Synthetic filled-outline PDFs, 16 fixtures with ground truth, reconstruction scorer, cross-check against an external extractor |
| `raster/rasterEval.ts`, `raster/fixtures.ts` | Rasterization at 96–400 DPI against a 600 DPI reference |
| `windows/inkProtocol.ts` | Synthetic Windows ink acceptance protocol (not executed) |
| `lib/decimalConvention.ts` | D-2 reference: Canadian English default; clarify when material |
| `lib/commandTemporal.ts` (extended) | D-1 hold, page batches, superseded requests, rollback, unverified structure |
| `lib/diagrams.ts` (extended) | Uncertainty and clarification scoring |
| `lib/evaluation.ts` (extended) | `splitBySession`, `conclusionScope` |
| `lib/resourceGuard.ts` (rewritten) | Owner rules; model-specific floor; monitoring-gap stop; every failure stops |

New generated file: `results/validation-raster-dpi.md`. New fixture: `tests/fixtures/agent8/ensembleRegressionR84.ts`. The cross-check scripts take another agent's checkout as a path argument; they never modify it.

## R8.5 to R8.7 additions

| Path | Purpose |
|---|---|
| `windows/e3bAcceptance.ts` | Exchange checks for Agent 1's recognition helper, including a MyScript helper (R8.5, R8.6) |
| `pipeline/crossCheckRegions.ts`, `raster/crossCheckRaster.ts` | Cross-checks of another agent's region classifier and rasterizer, given by path (R8.5) |
| `acceptance.ts`, `lib/acceptance.ts` | Real-handwriting acceptance: seal, score, gates A1–A13, writers and claims (owner, cross-writer), committed text refused (R8.6, R8.7) |
| `lib/privateFiles.ts` | Acceptance files only in the private recognition folder; never written through a link or into a second name (Agent 6 S8 P-2, S9-P2a/b/c) |
| `lib/mathMeaning.ts` | Whether two maths readings mean the same: exponent, fraction, root, sign, notation, units (R8.7) |
| `adapter/` | Line router, engine adapters, Agent 2 helper protocol v1, bounded process runner, synthetic engines; nothing runs a real recognizer (R8.7) |
| `pipeline/crossCheckAdapter.ts`, `pipeline/crossCheckMeaning.ts` | The adapters and the meaning check against Agent 2's real code, from a scratch worktree (R8.7) |

New fixtures: `tests/fixtures/agent8/meaningPairs.{ts,json}`. Tests: 277 at `ca49888`; 278 once the runner has `close()` and `closed()` (Agent 7's `RecognizerProcess`).

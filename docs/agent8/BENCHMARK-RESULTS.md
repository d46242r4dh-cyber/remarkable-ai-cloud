# Benchmark results (Agent 8, R8.1 §K)

> **No recognition model was run. No handwriting recognition accuracy has been measured.** Everything below validates the *scoring utilities*, using predictions constructed by hand or by script. These numbers must never be quoted as model accuracy.

## 1. Measured results

**Real-handwriting results: none.** No physical trial has been run (PHYSICAL-TRIAL-PROPOSAL.md).

**Model results on synthetic data: none.** No model was downloaded or run.

## 2. Scorer validation (synthetic predictions)

Regenerate with `node benchmarks/agent8/generate.ts`. The full reports are in `benchmarks/agent8/results/validation-*.md` and `.json`.

| Prediction set | What it is | Key results | What it shows |
|---|---|---|---|
| `perfect` | References copied as hypotheses; expected decisions; unsupported items left unread | Exact 100 % (110 transcribable items); unsupported handled 4/4; 0 unsafe accepts; 0 false complete claims; units, variables and regions 100 % | No false penalties: the scorer gives full marks to faithful output and honest "unsupported" handling |
| `degraded` | `perfect` + 19 explicitly injected errors (`lib/synthetic.ts` `INJECTED`) | Exact 86.4 %; 1 equivalent-not-faithful; 3 look-alike substitutions; 4 structure errors; 1 silent correction; 1 hallucination; 1 missing; **1 false complete claim (p13)**; **4 unsafe accepts**; **7 confident errors**; quantity accuracy 92 %; region accuracy 98.2 % | Every injected error is detected and classified as declared (asserted by a test) |
| `commands-perfect` | The ideal conservative recognizer | 0 false ANSWER, 0 false UNLOCK AI, precision and recall 100 % | Labels are internally consistent |
| `commands-naive` | A strawman that ignores case, punctuation, strike-through and context, and completes partial words | **25 false ANSWER, 5 false UNLOCK AI**, false activation rate 81.3 %, every crossed-out case activated | The dataset and metrics catch the targeted failure modes |

## 3. Test suite

`node --test "benchmarks/agent8/test/*.test.ts"` gives **77 tests, 77 pass** at the end of R8.2 (19 at R8.1; 2026-12-15, Node 22.23.5 in the cloud container; the project targets Node 26 and uses only erasable TypeScript syntax).

**R8.2 validation outputs** (synthetic or simulated only; no model was run):
- `validation-regions.*`;
- `validation-security-reference.*` and `validation-security-naive.*`;
- `validation-calibration.*`.

What the tests cover:
- metric definitions with known values: CER, WER, edit alignment, normalization levels;
- LaTeX tokens and structure;
- the equivalence probe;
- quantities and variables;
- calibration;
- command metrics;
- corpus validity and category coverage;
- perfect and degraded validation;
- adversarial and malformed prediction input;
- determinism;
- stroke fixture validity and determinism;
- generated-file freshness.

The repository's own `npm test` is unaffected: it scans `tests/**/*.test.ts` and `src/` boundaries only, and Agent 8 adds no file under either. In this cloud container `npm test` reports 631 pass / 100 fail on **clean `main` `ed69d20` and on this branch alike**, so these are not Agent 8 regressions.

**R8.2 correction: cause of the 100 baseline failures.** R8.1 attributed them to the Node version (Node 22.23 here, the project requires Node 26). The evidence does not support that.

| Evidence | Source |
|---|---|
| Failure messages in the saved `npm test` output: 73 × `unsupported platform`, 31 × `path-form`, 2 × `root is not a drive path`, 2 × `ENOENT` on a Windows-converted temporary path | Agent 8's own run (2026-12-15) |
| All 100 failures are in six Agent 1 integration files (storage root, PDF export, snapshot store, remediation, CLI, experiment run); `src/storage/snapshotStore.ts` refuses any `process.platform !== 'win32'` and uses `path.win32` with drive-letter roots | Agent 7 P7.2 (`docs/agent7/P72-BENCHMARK-VERIFICATION.md` §4, branch `claude/beautiful-hawking-43ub15`, head `3621ec3`), consistent with the messages above |

**Classification:**
- **Windows-specific test requirements:** 100 of 100 (deliberate Windows-only storage safety gates exercised on Linux).
- **Attributable to the Node version:** 0 shown. It cannot be fully excluded, because Node 26 is not available in this container.
- **Other:** 0.

**Environment** for every result in this directory:
- Ubuntu 24.04.5 LTS, Linux kernel 6.18 (x86_64) cloud container;
- Node v22.23.5, npm 10.9.9.

These are not the owner's Windows 11 / Node 26 laptop.

### R8.3 update

`node --test "benchmarks/agent8/test/*.test.ts"` gives **158 tests, 158 pass**: 77 at the end of R8.2, plus 81 new. Same environment as above (Node 22.23.5, Linux cloud container).

| New test file | Tests | Covers |
|---|---|---|
| pipeline.test.ts | 18 | Orchestration harness: deadlines, cancellation, stale epochs, merges, diagrams, identity |
| advanced.test.ts | 11 | Advanced handwriting layouts: geometry, order, overlap flags, erasure, cropping |
| ambiguityR83.test.ts | 7 | Extended maths catalogue, safe-direction invariant, evaluator fixes |
| diagrams.test.ts | 10 | Three-layer diagram scorer, overclaim, direction tolerance |
| commandTemporal.test.ts | 6 | Temporal command-security gate and strawman |
| evaluation.test.ts | 8 | Writer split, leakage audit, FAR/FRR, sufficiency, evidence gate |
| export.test.ts | 12 | PDF structure inspector and routing, on in-memory synthetic PDFs |
| resourceGuard.test.ts | 9 | Stop rules, bounded queue, switching plan, recovery |

Mutation checks were run by hand for the harness, the evaluator fixes, the temporal gate and export routing. Each guarded rule fails at least one test when removed.

**New validation outputs** (synthetic or simulated only): `validation-diagrams.md`, `validation-temporal.md`, `validation-evaluation.md`.

**Changed output:** `validation-{perfect,degraded}.json` item `calc-01` (`\frac{d}{dx}`) moves from equivalent to not-evaluable after the derivative-notation fix.

**Repository baseline (R8.3):** `npm test` on this branch gives 743 tests, 631 pass, 100 fail, 12 skipped. It is **identical** to a clean `main` worktree run in the same container, and the failing-test lists are identical (17 top-level entries). All failures are the Windows-only storage gates classified above.

### R8.4 update

`node --test "benchmarks/agent8/test/*.test.ts"` gives **210 tests, 210 pass**: 158 at the end of R8.3, plus 52 new. Same environment (Node 22.23.5, Linux cloud container).

| Test file | Tests (change) | Covers |
|---|---|---|
| ensembleR84.test.ts | 8 (new) | 90-pair merge catalogue in 21 categories; `tokenDifference`; clarification rule |
| vector.test.ts | 5 (new) | Vector fixtures, reconstruction scorer, pen-data claim violations |
| raster.dpi.test.ts | 7 (new) | Rasterization at 96–400 DPI, continuity, coordinate mapping, low contrast |
| inkProtocol.test.ts | 8 (new) | Windows ink synthetic acceptance protocol (never command-eligible) |
| decimalConvention.test.ts | 3 (new) | D-2 reference (Canadian English default; clarify when material) |
| sessionSplit.test.ts | 7 (new) | Single-owner chronological session split, duplicates, conclusion scope, sample sizes |
| export.test.ts | 16 (+4) | E2 structural gate (`matches-e2`), orphan page objects, unverified structures |
| commandTemporal.test.ts | 8 (+2) | D-1 hold, batches, superseded requests, rollback, text-layer masquerade |
| diagrams.test.ts | 15 (+5) | Uncertainty and clarification; a region is never structure |
| resourceGuard.test.ts | 12 (+3) | Owner rules: 300 MB, 30 s stability, monitoring gaps, no retries |

**Mutation checks (R8.4): 15 of 15 killed.** Each mutation removes one guarded rule, and the matching test file then fails:

| Module | Rules removed one at a time |
|---|---|
| Harness | clarification rule; negation rule; material word pairs |
| Temporal gate | epoch rollback; incomplete batch; superseded request; unverified structure; D-1 hold |
| Export | `matches-e2` gate |
| Diagrams | silent-resolution count |
| Resource guard | monitoring gap; timeout continuing the run |
| Session split | content quarantine |
| D-2 reference | silent decimal comma |
| Vector metric | pen-data claim check |

Sources were restored after each check, and `git status` showed only documentation changes.

**Cross-checks against other agents' real code** (read-only scratch worktrees; nothing modified):

| Cross-check | Earlier head | Late head |
|---|---|---|
| Agent 2 ensemble, R8.4 catalogue (wrongly merged / agreeing pairs split) | `a945a1b`: 25 of 79 / 0 of 11 | **`89e9d53`: 1 of 79 / 1 of 11** |
| Agent 2 ensemble, older maths catalogue | 5 of 64 | **0 of 64** |
| Agent 1 E3a reconstruction | `8ba73ce` | **`34d64f4`: identical results on all 16 fixtures** |

These are consistency checks of code against synthetic fixtures, **not recognition accuracy**.

**New and changed validation outputs** (synthetic or simulated only):
- new: `validation-raster-dpi.md`;
- changed: `validation-temporal.md` (49 scenarios, 67 results) and `validation-diagrams.md` (31 fixtures; uncertainty columns).

**Repository baseline (R8.4):** `npm test` on this branch gives 743 tests, 631 pass, 100 fail, 12 skipped. It is **identical** to a clean `main` worktree (`ed69d20`) run in the same container, with identical failing-test lists (17 top-level entries). The failures are the same Windows-only storage gates as in R8.3. `npm test` does not run the Agent 8 suite, which is run separately as above.

## 4. Known limitations of the scorer

1. **Region matching is by id.** A real trial must first match detected regions to reference items (for example IoU ≥ 0.3, as in Agent 2's methodology). That matching step is not implemented here, because it depends on the trial's region format.
2. **Equivalence is a numeric heuristic** on a LaTeX subset. Integrals, limits, sums and primes are `not-evaluable`. Equations are compared side by side, not as solution sets.
3. **Quantities are aligned by position.** A reading that adds or drops a quantity shifts the alignment and is penalized more than once.
4. **The structure skeleton follows LaTeX grouping.** `(x+1)^2` attaches the exponent to `)` in both reference and hypothesis, so it is consistent, but it is not a full 2-D symbol layout graph like CROHME's label graphs.
5. **Table scoring** compares cells by row and column index. Merged or split cells are not aligned.
6. **Calibration metrics are descriptive.** With 110 synthetic items they demonstrate the computation only.
7. **Synthetic stroke fixtures are geometric**, not handwriting.

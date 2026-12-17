# Calibration expansion and held-out protocol (Agent 8, R8.2 Part F)

**Status:**
- The tools exist and are tested.
- All numbers in `benchmarks/agent8/results/validation-calibration.md` come from **simulated** readers with invented error rates. They validate the tools and are **not accuracy figures**.
- No confidence threshold is proposed for production. Command thresholds stay at Agent 2's values (ANSWER 0.9, LOCK AI 0.9, UNLOCK AI 0.95) and are never lowered by this protocol.

Code: `benchmarks/agent8/lib/calibrationPlus.ts`, which extends R8.1's `calibration.ts`. Tests: `benchmarks/agent8/test/calibrationPlus.test.ts`.

## 1. What is measured, per content class

Classes: text, maths, physics, biology, units, commands, region typing. Each class is reported separately because errors differ by class.

| Quantity | Definition | Why |
|---|---|---|
| Accuracy with a 95 % Wilson interval | Correct over items | A point estimate without its interval overstates certainty on small samples |
| ECE, MCE, Brier, AUROC | As in R8.1 | Calibration and ranking quality |
| **Overconfident wrong** | Wrong with confidence ≥ 0.9 | The dangerous error: it would be accepted without clarification |
| **Underconfident right** | Right with confidence < 0.5 or missing | Costs availability (needless clarification) |
| **Missing confidence** | `null`, NaN or out of range | Counted separately; **treated as 0**; never imputed, never accepted |
| Exact vs tolerant | Scored with R8.1's strict and lenient normalization | A reader may be "right" only under tolerant scoring. Maths, units and commands are judged **exactly** (MATHS-AMBIGUITY-CATALOGUE.md) |

## 2. Ambiguous pairs

These are the look-alike classes:
- `x` / `×`, `1` / `l` / `I`, `0` / `O`, `2` / `z`, `5` / `S`;
- `u` / `μ`, `m` / `M`;
- `−` / `-` / `–`, `,` / `.`.

They are reported as their own subset, because simulated and published experience both show readers fail **together** on them. In the simulation:
- the error-correlation lift was 2.48 across all items, and 1.42 within the ambiguous subset;
- P(wrong | readers agree) on ambiguous pairs was 0.60.

These are simulated values that show what the tool reports, not predictions.

## 3. Multi-reader agreement is evidence, not proof

| Quantity | Meaning |
|---|---|
| Agreement rate | How often the readers give the same answer |
| Agreed errors | Both wrong **with the same answer**. No agreement check can catch these |
| P(wrong ∣ agree), with an exact 95 % upper bound | The residual risk when agreement is used as a gate |
| Error-correlation lift = P(both wrong) / (P(A wrong)·P(B wrong)) | 1 means independent errors. Above 1, agreement is worth less than it looks |
| Phi coefficient | Correlation of the two error indicators |

**Rules:**
1. Agreement may only **add** a condition (both readers must agree). It never replaces a confidence threshold, and it never lowers one.
2. Two readers that share an architecture, training data or preprocessing are presumed correlated until the lift is measured on held-out data.
3. Agreement on an ambiguous pair is never sufficient on its own for a result-changing reading. Keep the alternatives and clarify.

## 4. Confidence intervals and sample-size limits

Zero observed failures do **not** mean a zero failure rate. With 0 events in n independent trials, the exact one-sided 95 % upper bound is 1 − 0.05^(1/n), about 3/n.

| Claim to support (95 %) | Trials with zero events needed |
|---|---|
| rate < 10 % | 29 |
| rate < 5 % | 59 |
| rate < 1 % | 299 |
| rate < 0.5 % | 598 |
| rate < 0.1 % | 2,995 |

**Consequences:**
- **False ANSWER and UNLOCK AI:** stage R4 must report "0 of n, 95 % upper bound u". It must never say "no false activations". The owner decides which u is acceptable. To show u < 1 % takes about 300 independent non-command samples. Ten pages of scribbles (Agent 7's protocol) bound the rate only to roughly 3/(number of independent command-like regions).
- **Independence:** repeated photos of one page, or many crops of one line, are **not** independent trials. Count the independent writing events, not the images.
- **Simulated example:** commands at a 10 % target selected threshold 0.9. On the evaluation split, 27 accepted with 0 wrong gives a 95 % upper bound of **10.5 %**.

## 5. Held-out protocol (threshold-selection data is separate from evaluation data)

1. **Freeze the salt and fraction before any data exists.** Pages are assigned to *selection* or *evaluation* by a hash of (salt, page id) (`splitOf`). Every region of a page lands on the same side. The salt is recorded in the trial log before the first page is written.
2. **Select on the selection split only** (`selectThreshold`). For each class:
   - take the lowest candidate threshold ≥ the class **floor** whose exact 95 % upper bound on the wrong-acceptance rate is ≤ the owner's target;
   - for commands the floor is Agent 2's threshold, so this procedure can only **raise** a command threshold, never lower it;
   - if nothing qualifies, the class is "always clarify".
3. **Evaluate once on the evaluation split.** Report:
   - accepted items, wrong, rate with its Wilson interval and exact upper bound, and coverage.

   Evaluation results must never be used to retune. A retune needs a new salt and new pages. A test verifies that flipping every evaluation label leaves the choice unchanged.
4. **Separate pages for commands.** Command false-activation trials use their own pages, never pages used to select text or maths thresholds.
5. **Report the sample size next to every rate.** A rate on fewer than 30 items is shown as "insufficient sample", whatever its value.
6. **Re-calibrate after any change** of model, quantization, preprocessing or export format. Calibration does not transfer between them.

## 6. Limits

- The simulation's error rates are invented. Only stage R5 on the owner's synthetic handwritten pages can produce real calibration figures, and only stage R4 can produce real command figures.
- Calibration on the owner's pages applies to the owner's handwriting, pen and export path. It does not generalize to other writers.

## R8.3: calibration and evaluation methodology (Part H)

Code: `benchmarks/agent8/lib/evaluation.ts`. Simulated data: `simulatedWriterItems` in `lib/synthetic.ts`. Tests: `test/evaluation.test.ts` (8). Report: `results/validation-evaluation.md`, which always opens with the SIMULATED banner.

### H1. Tuning and evaluation are separate, at the WRITER level
- R8.2 split by page. **That leaks writers.** On the simulated set, a page split puts 11–12 of 12 writers on both sides for every salt tried, and with salt s2 it also shares 8 copied-content items. A threshold tuned on a writer's style would then be "evaluated" on the same style.
- R8.3 rule: `splitByWriter` assigns **whole writers** to tuning or evaluation (FNV-1a with fmix32, salted). Any evaluation item whose **page** or **content fingerprint** also appears in tuning is **quarantined**: removed from evaluation, never moved into tuning, and counted. `auditLeakage` must pass, meaning no shared writers, pages or content, before any number is reported. This is tested for 5 salts.
- **Tuning** covers calibration maps, the thresholds `selectThreshold` proposes (never below Agent 2's values), the conflict margin and preprocessing parameters. **Evaluation** happens once, on the held-out writers; nothing is tuned afterwards. If anything is re-tuned, a **new salt and new writers** are needed.
- With one real writer (the owner), the writer split is impossible. The protocol then falls back to **session-level** splits: different days and different notebooks. The report must say "single writer: results do not generalise to other handwriting".

### H2. Calibration per model and per class, never pooled
- `perModelCalibration` is model × class (text, math, command; extended to science and diagram labels when present). Each cell reports:
  - items;
  - missing confidence (counted, treated as 0, never imputed);
  - accuracy with a Wilson 95 % interval;
  - wrong at ≥ 0.9 (overconfident errors);
  - right at < 0.5.
- A `CalibrationMap` (Agent 2's piecewise-linear shape) is fitted per model on **tuning writers only**, then checked on evaluation writers. A map that makes evaluation worse is rejected, not adjusted.

### H3. Reader correlation
`agreementAnalysis` (R8.2) reports lift, phi and **agreed errors**. Agent 2's ensemble raises confidence when recognizers agree, which is valid only if their errors are not correlated (S8-O3). If agreed errors are more than **1.5 times** what independence predicts, for any class, the agreement bonus must be disabled for that class. This is a recommendation to Agent 2; it applies only after real measurement.

### H4. Metrics, each with its own denominator and target

| Metric | Denominator | Kind | Proposed target (owner to confirm) |
|---|---|---|---|
| False acceptance (ANSWER or UNLOCK passed on with no eligible command) | non-command trials, including adversarial | **safety** | upper 95 % ≤ 1 % |
| LOCK AI silently discarded | plausible-lock trials | **safety** | upper 95 % ≤ 1 % |
| False rejection (eligible command not passed on) | real command trials | availability | reported only |
| Result-changing maths error accepted without clarification | maths items with a result-changing alternative | **safety** | upper 95 % ≤ 2 % |
| Region missed (coverage claimed complete) | reference regions | **safety** | upper 95 % ≤ 2 % |
| Struck text accepted as content | struck regions | quality | upper 95 % ≤ 5 % |
| Diagram overclaim (structure or interpretation without structure evidence) | diagram regions | **safety** | 0 observed (scorer: `lib/diagrams.ts`) |
| CER / WER per class, ExpRate for maths | items | quality | reported with intervals; no target until measured |
| Confidence reliability | items with confidence | quality | expected calibration error and overconfident-wrong count per model and class |
| Coverage completeness | pages and regions | **safety** | false complete claims = 0 (`checkCoverage`) |

### H5. Sample-size limits (exact bounds; table in `validation-evaluation.md`)
- Zero observed errors shows a rate below a target only with **enough trials**: 299 for 1 %, 149 for 2 %, 59 for 5 %. With 50 trials and zero errors, the upper bound is 5.8 %.
- Every report states n, k, the bound and whether the target is shown. "No errors seen" is never written without n.
- Physical-trial stages R0–R7 (PHYSICAL-TRIAL-PROPOSAL §10) must plan trial counts from this table **before** collecting data.

### H6. Evidence labelling (enforced in code)
- `evidenceBanner` renders **SIMULATED: … NOT recognition accuracy** for simulated data.
- It refuses `measured` unless an owner authorization record carries a date, model, revision and dataset.
- It refuses any dataset whose name says synthetic or simulated.

No measured accuracy exists for any model. Every number in Agent 8's results directory is simulated or a scorer consistency check.

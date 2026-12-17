# Real-handwriting evaluation plan (Agent 8, R8.4 Part J)

**Status: PROPOSAL. Nothing here has been run.**

- No real handwriting has been collected.
- No model has been executed.
- No accuracy is claimed.
- Every step below needs the owner's explicit authorization **before** it starts. Authorizing one step does not authorize the next.

This plan extends PHYSICAL-TRIAL-PROPOSAL.md, which covers stages R0–R7 and their gates; it does not replace it. It adds the design rules for a **valid measurement on real handwriting**: separation of sessions and writers, duplicates, ground truth, metrics, calibration, sample sizes, and privacy and deletion.

Tooling, already in the repository and tested on synthetic data only:

| File | What it provides |
|---|---|
| `benchmarks/agent8/lib/evaluation.ts` | `splitBySession`, `conclusionScope` (new in R8.4); `splitByWriter`, `auditLeakage`, `falseAcceptReject`, `sufficiency`, `perModelCalibration`, `evidenceBanner` (R8.3) |
| `benchmarks/agent8/test/sessionSplit.test.ts` | 7 tests for the new functions |

## 1. Who writes, and what the results can mean

| Case | Split | What a result may claim |
|---|---|---|
| **Single owner (the expected case)** | By **writing session**, chronologically (`splitBySession`) | Only "on this owner's handwriting, on these sessions". Never other writers, other pens or other tablets. `conclusionScope` returns this sentence and every report must print it. |
| Several consenting writers (only if the owner arranges it) | By **writer** (`splitByWriter`), then sessions within each side | Only "these writers". Wider claims need many more writers than any private trial will have. |

**Why sessions.** With one writer, a writer-level split is impossible. A random page-level split leaks the same day's style, pen, posture and fatigue into both sides (R8.3 finding). A chronological session split makes sure that thresholds are always tested on handwriting written **after** the data they were tuned on.

## 2. Writing sessions

- **At least 3 sessions on different days.** Session 1 and later sessions tune; the **last** session (or the last two) evaluates. `splitBySession` refuses fewer than 2.
- **Fresh content per session.**
  - Each session writes items generated for that session from the synthetic templates, for example the ensemble regression pairs, the maths ambiguity catalogue and the command-security cases.
  - **No item is written twice across the two sides.**
  - Items are drawn from the synthetic catalogues only, never from coursework or personal notes.
- **Conditions recorded per session, as categories only:** pen tip, posture (desk or lap), and whether the session was quick or careful. Never times of day, locations or other personal context.
- **Commands are written in separate, labelled command pages.** There are no hidden commands in prose. The owner knows which pages contain commands; the recognizer does not.
- **Negative pages are deliberate.** They hold near-miss text ("LOOK AT", "lock a file"), equals signs without ANSWER, crossed-out and partly erased commands, and text-layer imports. They are required to measure false activation.

## 3. Duplicate detection

Duplicates inflate accuracy and shrink confidence intervals dishonestly. Three checks are needed:

1. **Same page in two sessions.** `splitBySession` reports `page … appears in more than one session` and quarantines it from evaluation.
2. **Same content across sides.**
   - Each item carries a content fingerprint: a hash of the **reference text plus item id**, computed locally.
   - Evaluation items whose fingerprint appears in tuning are quarantined (`quarantined`).
   - **They are removed, never moved**, so the evaluation side never gets cleaner by reshuffling.
3. **Repeated content within evaluation.** Counted once (`evaluationDuplicatesRemoved`).

An image or vector perceptual hash, to catch the same handwriting exported twice under different page ids, is **not built**. It would be added only if Agent 1's E3 export shows that page ids can change between exports.

## 4. Ground truth

1. The reference is the synthetic item that was meant to be written, in its canonical forms: text, LaTeX, semantic maths form, and command label.
2. After each session the owner records **deviations only** ("item amb3-07: wrote 1,5 instead of 1.5"), privately, in a local copy. This follows PHYSICAL-TRIAL-PROPOSAL §3.
3. For **genuinely ambiguous** writing, the owner records the intended reading **and** marks the item `ambiguous-as-written`. Such items are scored on a separate line: a correct clarification counts as correct; a confident single reading counts as a silent resolution (as in the Part I diagram scorer).
4. Region matching uses IoU ≥ 0.3 against owner-checked boxes (Agent 2 methodology).
5. **A second pass:** the owner re-checks a 10 % random sample of ground truth in a later sitting. Any disagreement is resolved before scoring, and the disagreement count is reported.

## 5. Metrics, each reported separately and never averaged across layers

| Layer | Metric | Source |
|---|---|---|
| Text | CER and WER on normalized text; exact-match rate on material tokens (case, negation, units, chemical formulas: harness `tokenDifference` categories) | ACCURACY-METHODOLOGY §2 |
| Maths transcription | exact LaTeX match, and token edit distance | ACCURACY-METHODOLOGY §2 |
| **Maths material interpretation** | semantic-form match: does the reading give the **same result**? Fraction grouping, exponent scope, sign and decimal placement count as errors even when the transcription similarity is high | MATHEMATICAL-RECOGNITION; R8.4 ensemble catalogue |
| Ambiguity handling | for `ambiguous-as-written` items: the clarification rate and the silent-resolution rate | Part I scorer pattern |
| **False activation (FAR)** | non-command pages or regions accepted as an eligible command, **per command type** (LOCK, UNLOCK, ANSWER) | `falseAcceptReject` |
| **False rejection (FRR)** | real commands not accepted | `falseAcceptReject` |
| Lock safety | plausible locks discarded (**must be 0**) | command-security scorer |
| Diagrams | text layer only; structure and interpretation are "not attempted" unless a structure model is separately authorized | SCIENCE-DIAGRAM-FIXTURES |

## 6. Calibration

- **Per model and per class** (`perModelCalibration`). Confidence from one recognizer is never compared with confidence from another.
- Thresholds are tuned on **tuning sessions only**, then **frozen** and applied to the evaluation session(s).
- Reported per class:
  - reliability: expected vs observed accuracy per confidence bin;
  - coverage at the frozen threshold;
  - error rate above the threshold.
- **Activation thresholds are never lowered** to improve coverage: ANSWER and LOCK at 0.9, UNLOCK at 0.95. Calibration can only show that a threshold is too **low** (unsafe), never license a lower one.

## 7. Resource measurements

These follow RESOURCE-EVALUATION-PROTOCOL §8 (owner rules, R8.4):

- at least 300 MB available RAM;
- 30 s of stability before each intensive step;
- stop below 300 MB or on instability;
- one model at a time;
- no parallel heavy operations;
- no automatic retries.

**Model-specific memory requirements are separate**, and each must be verified before its model is authorized. Recorded per run:

- peak RAM, and VRAM if any;
- latency per page;
- every stop event with its reason.

## 8. Sample sizes (exact one-sided 95 % bounds; computed by `sufficiency` and tested)

| Claim to support | Needed if zero events occur | Notes |
|---|---|---|
| FAR < 10 % | 29 negative trials | Too weak for a safety claim |
| FAR < 5 % | 59 | |
| FAR < 2 % | 149 | |
| **FAR < 1 %** | **299** negative trials **per command type** | 298 is not enough. With one false activation in the trials, 473 are needed. |
| FAR < 0.1 % | 2,995 | Not realistic for one owner; no such claim will be made |

**What this means for a single owner:**

- At about 20–30 negative command regions per session, **a FAR claim at 1 % per command type needs roughly 10–15 evaluation sessions**.
- Until then, every report states the observed upper bound (for example "0 false activations in 60 trials; FAR upper bound 4.9 %") and labels it **insufficient for the 1 % target**.
- FRR and text/maths accuracy are reported with Wilson 95 % intervals. Per-category numbers are reported only where n ≥ 30; below that, only counts are given.

## 9. Privacy and deletion

| Rule | |
|---|---|
| Content | Synthetic items only, written on a dedicated test notebook (PHYSICAL-TRIAL-PROPOSAL §6). No names, coursework or personal notes. |
| Location | Exports, ground truth, predictions and per-item results stay in `%LOCALAPPDATA%\reMarkableAIBridge\data`. **Never committed.** |
| What leaves the PC | Aggregate counts, rates and bounds only, with the `evidenceBanner` (MEASURED requires an owner authorization record naming the model, revision and dataset). |
| Identifiers | Session ids are opaque (`s1`, `s2`, …). `sessionOrder` is a sequence number, not a timestamp. Page ids are local. |
| Retention | The owner decides the retention period before session 1. **Proposed default:** delete raw exports and per-item predictions within 30 days of the final report; keep aggregate results. |
| Deletion | Delete the local data folder for the trial, including exports, rasterized images, predictions, ground-truth copies and any caches the candidate created. Agent 1's E3 rasterizer and any model runtime cache are checked explicitly. The owner confirms deletion. |
| Withdrawal | The owner can stop at any point. Partial results are then either deleted or kept as counts only. |

## 10. Order of work, once authorized

| Step | Needs owner authorization of | Gate to the next step |
|---|---|---|
| J0 | this plan | — |
| J1 | writing session 1 (tuning) | export structure matches E2 (`matches-e2`); privacy check passes |
| J2 | one candidate run on session 1 (model-specific resource check first) | no stop events; determinism over 3 runs |
| J3 | sessions 2…n | ground-truth second pass done |
| J4 | evaluation run on the last session(s), thresholds frozen | `splitBySession` reports no problems; leakage audit ok |
| J5 | report | `conclusionScope` statement and `evidenceBanner` printed; sample-size labels present |

## 11. What this plan will NOT produce

- Accuracy for anyone other than the writers who took part.
- A FAR claim below 1 % per command type for a single owner, without about 300 negatives per type.
- Any result from the synthetic catalogues presented as handwriting accuracy.
- Any change to activation thresholds or to the lock policy. Those belong to Agents 2 and 1, and to the owner.

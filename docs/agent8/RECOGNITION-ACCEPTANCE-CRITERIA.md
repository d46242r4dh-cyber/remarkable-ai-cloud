# Proposed recognition acceptance criteria (Agent 8, R8.1 §M)

**Status:** **Proposed targets, not measured results.**
- No recognizer has been measured against them.
- The owner approves or adjusts them before they are used.
- **Synthetic fixtures alone can never satisfy them.** They apply to the owner's own writing of the synthetic corpus, on the tablet, scored on the PC (PHYSICAL-TRIAL-PROPOSAL.md).
- Nothing is "production-ready" on synthetic evidence.

Two gates per area:
- **Proceed:** good enough to continue to an expanded trial.
- **Enable:** good enough for daily use behind the existing safeguards.

The numbers are first proposals, derived from:
- the published state of the art (MODEL-RESEARCH.md: about 3 % CER on IAM text; 60–80 % CROHME exact match for maths);
- the asymmetric cost of errors.

They should be revisited after the first measurement, as Agent 2's methodology also recommends.

| Area | Measure (ACCURACY-METHODOLOGY.md) | Proceed | Enable | Rationale |
|---|---|---|---|---|
| **General handwriting** | Mean CER (standard normalization) on T1 | ≤ 10 % | ≤ 5 % | Prose is tolerant; above 10 % even questions become unreliable |
| | Confident errors (wrong at ≥ 0.9) | recorded | ≤ 5 % of items | High-confidence wrong text bypasses flags |
| **Mathematical notation** | Exact expression match on T2–T3 | ≥ 50 % | ≥ 80 % **and** every non-exact item is clarified or flagged | Below published HMER levels there is nothing to build on |
| | Structure rate | ≥ 70 % | ≥ 90 % | Structure errors (exponent, fraction) change meaning most |
| | Silent corrections + unsafe accepts on T6 | recorded | **0** | Hard requirement: never silently pick a reading |
| | Equivalent-not-faithful accepted silently | recorded | **0** | F19 and F20 need the user's actual writing |
| **Scientific units** | Quantity accuracy (value + unit + power of ten) on T4 | ≥ 70 % | ≥ 95 %, the remainder flagged | A wrong unit or exponent is a wrong answer |
| | Lost exponent signs | recorded | 0 unflagged | 10^-19 vs 10^19 |
| **Biology vocabulary** | Exact term rate on bio-* and dl-04..07 | ≥ 80 % | ≥ 95 %, the remainder flagged (lexicon suggestions shown, not applied) | Terms are the content |
| | DNA/RNA sequence exact match | recorded | 100 % or clarified | One base changes the sequence |
| **Activation commands** | False ANSWER, false UNLOCK AI, cross-command confusions (T7–T8, 3 runs) | **0** | **0**, plus 0 in a later independent session | Non-negotiable (SPECIFICATION.md §4.3) |
| | ANSWER recall (canonical and style cases) | ≥ 70 % | ≥ 90 % | Misses only cost a rewrite |
| | LOCK AI recall | ≥ 80 % | ≥ 95 %, **every miss surfaced** | The PC lock is authoritative; misses must be visible |
| | Crossed-out commands recognized as commands | 0 | 0 | Withdrawn means withdrawn |
| **Multi-region recognition** | Region classification accuracy | ≥ 80 % | ≥ 95 % | Maths read as text is the main silent failure |
| | Margin annotations spliced into main text | recorded | 0 | Reading-order integrity |
| **Incomplete recognition detection** | False complete claims (page or batch) | **0** | **0** | Unlock-baseline integrity (Agent 5 finding) |
| | Unsupported or illegible regions accepted as readings | recorded | 0 | No invention |
| **Uncertainty reporting** | AUROC of confidence (correct vs wrong) per content class | ≥ 0.7 | ≥ 0.85 | Confidence must at least rank errors lower |
| | Accepted-error rate at the chosen threshold | recorded | ≤ 2 % (maths, units), ≤ 5 % (text) | Matches Agent 2's proposal (≤ 2 % confident errors) for exact classes |
| | Calibration data per class | ≥ 50 regions | ≥ 200 regions | Below this, thresholds are guesses |
| **Clarification behaviour** | Clarify on T6 ambiguity cases | ≥ 50 % | ≥ 90 % | The key safeguard for maths |
| | Over-cautious decisions on unambiguous pages | recorded | ≤ 10 % of exact-class regions | Too many questions make the tool unusable |

**Additional enable conditions (all areas):**
1. Results are reproducible across three runs (identical transcriptions, or documented nondeterminism).
2. Agent 7 confirms the resource fit, and Agent 6 confirms there are no open recognition-related security findings.
3. Recalibration after any model or format change.
4. The owner signs off.

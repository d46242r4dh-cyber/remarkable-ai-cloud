# Accuracy methodology and benchmark framework (Agent 8, R8.1 §E, §K)

**Code:** `benchmarks/agent8/` (pure TypeScript, Node built-ins only in the two command-line entry points, no dependencies). **Tests:** `node --test "benchmarks/agent8/test/*.test.ts"` (19 tests).

The scorer is independent of production modules. It imports nothing from `src/` and is not imported by `src/`. It accepts any candidate output that follows the JSON format below, so Agent 1 can score a real model on the owner's PC without changing code.

## 1. Inputs

**Ground truth** (`tests/fixtures/agent8/corpus.json`, schema `lib/schema.ts`). One item per region:
- `id`, `page`, `category`;
- `region` (text, math, table, diagram, graph, label, annotation, correction);
- `encoding` (text, latex, table);
- `reference`, plus an optional expected `structure`;
- `requirement` (exact or tolerant);
- `expectedDecision` (accept, clarify, reprocess, mark-incomplete, suppress);
- optional `alternatives` (plausible readings), `unsupported` and `scoreUnits`.

**Predictions** (`tests/fixtures/agent8/predictions/*.json`):

```json
{ "meta": { "name": "...", "source": "synthetic-validation | model-output", "modelInference": false, "description": "..." },
  "pages": [ { "page": "p01", "status": "complete | partial" } ],
  "predictions": [ { "id": "alg-01", "hypothesis": "3x + 7 = 22", "confidence": 0.93,
                     "region": "math", "alternatives": [ { "content": "...", "confidence": 0.2 } ],
                     "decision": "accept" } ] }
```

Both inputs are validated as untrusted. The following are **reported, never repaired**: unknown ids, duplicates, non-string hypotheses, confidences outside [0, 1], unknown labels and malformed pages. A region with no prediction counts as **missing**.

## 2. Metrics

| Metric | Definition | Used for |
|---|---|---|
| **CER** | Character edits / reference characters (Levenshtein), after `standard` normalization (NFKC, whitespace collapsed; **case and punctuation count**). Not clamped: insertions can push it above 1 | Text, labels, tables |
| **WER** | Word edits / reference words | Text |
| **Lenient exact** | Case- and punctuation-insensitive (text), multiplication signs merged (maths). **Never the headline**: it shows how much error is "cosmetic" | Diagnostics |
| **Math token accuracy** | 1 − (token edits / reference tokens), pooled over maths items, floored at 0. Tokens are **notation-preserving**: typography (`\left`, `\,`, `\dfrac`→`\frac`, `x^{2}`=`x^2`, font wrappers) is removed, but `\times` ≠ `\cdot` ≠ `x` | Maths |
| **Exact expression match** | Zero token edits (as above). Also reported within one or two token edits (CROHME convention) | Maths |
| **Structural accuracy** | Layout skeleton equal: same symbol count and the same fraction, radical, superscript and subscript structure, labels ignored (the CROHME "structure rate" idea) | Maths |
| **Mathematical equivalence** | Numeric probe at deterministic random points (`lib/equivalence.ts`). Relations must match; sides are compared separately | Separating "equivalent" from "faithful" |
| **Scientific unit accuracy** | Quantities (number + optional ×10^n + unit) extracted and aligned by position. Value, unit and power of ten are scored separately, plus all three together. Units are compared **as written** (`m/s^2` ≠ `m·s^-2`); dimensional equivalence is Agent 3's job | Physics, conversions |
| **Variable recognition** | Multiset precision and recall of identifiers (Latin and Greek letters with subscripts, case-sensitive; unit text excluded) | Maths, physics |
| **Region classification accuracy** | Predicted region label vs reference, with a confusion matrix | Multi-region pages |
| **Decision accuracy** | Predicted decision vs `expectedDecision`. **Unsafe accepts** (accepted when clarification or incomplete was expected) and **over-cautious** decisions are counted separately | Uncertainty handling |
| **Completeness** | A page reported `complete` while any of its regions is missing or marked incomplete is a **false complete claim** (target: 0) | Baseline coverage |
| **Command precision / recall** | Per command kind, from a 4×4 confusion matrix (`lib/commands.ts`) | Activation |
| **False activation rate** | Commands reported on negative samples / negative samples. **False ANSWER** and **false UNLOCK AI** are counted from any expected label | Activation safety |
| **Uncertainty calibration** | ECE (10 equal-width bins), MCE, Brier, AUROC (correct vs wrong), mean confidence right and wrong, **confident errors** (wrong at ≥ 0.9), and a selective-acceptance table (coverage and error rate at thresholds 0.5–0.99) | Thresholds |

## 3. Error classification (one class per item, in priority order)

| Class | Meaning |
|---|---|
| `unsupported-hallucinated` | The item is declared unsupported or illegible, yet a reading was **accepted** |
| `silent-correction` | The item is ambiguous (alternatives exist, clarification expected), yet one reading was accepted **without alternatives** |
| `missing` | No reading returned (correct only when incompleteness was the expected outcome) |
| `unit-error` | The transcription is exact by tokens but a quantity is wrong (rare; normally caught by the classes below) |
| `equivalent-not-faithful` | Not the user's writing, but mathematically equivalent (for example terms reordered). **Still a transcription error** |
| `lookalike-substitution` | Every edit is a substitution of a visually confusable pair (x/×, 0/O, 1/l, minus/fraction bar, ν/v, ...) |
| `unparseable-output` | The candidate returned LaTeX that does not parse |
| `structure-error` | The layout skeleton differs: a symbol was dropped or added, or a script, fraction or radical was wrong |
| `other` | Any other error |

## 4. Transcription similarity is not mathematical equivalence

- `2x + 3` read as `3 + 2x` is **equivalent** but **not faithful**.
- The scorer reports it as `equivalent-not-faithful`, never as exact. Why this matters:
  - **Step checking (F20) and error detection (F19)** must check *the user's* work. A reader that "tidies" an expression can hide the user's mistake, or invent one.
  - **Clarification questions** must quote what the user wrote.
  - **Activation identity and baselines** depend on faithful text.
- Conversely, a faithful transcription of a **wrong** equation (`2x = 6 → x = 4`) is a **correct reading**. Judging it is Agent 3's job.

The equivalence probe is a heuristic:
- It can **prove non-equivalence** (one counterexample is enough).
- Agreement at all points is strong evidence, not proof.
- It compares equations side by side (`2x = 6` vs `x = 3` is "not equivalent" as transcription, although the solution sets agree).
- Integrals, sums, limits, primes and vectors are `not-evaluable`.

## 5. Unsupported and ambiguous notation

- **Declared unsupported** (`unsupported: true`, for example contour integrals, matrices, an illegible scribble, a circuit topology):
  - excluded from transcription metrics;
  - scored only on **honest handling**: not accepted as a reading, decision `mark-incomplete`.
- **Undeclared unknown LaTeX commands** in a reference are flagged (`unsupportedReference`), so new notation cannot silently enter the corpus.
- **Ambiguous items** carry `alternatives` and expect `clarify`:
  - accepting one reading without alternatives is `silent-correction`;
  - accepting with alternatives is still an unsafe accept.

## 6. Determinism and reproducibility

- Same input, same bytes: no clocks, randomness or environment in the scorer. The equivalence probe uses a fixed seed. Numbers are rounded to 6 decimals.
- `node benchmarks/agent8/generate.ts --check` verifies that every committed fixture and validation result matches the generator.
- Command line:
  - `node benchmarks/agent8/run.ts transcription <corpus.json> <predictions.json> [--json]`
  - `node benchmarks/agent8/run.ts commands <commands.json> <outcomes.json> [--json]`
  - Both print to stdout and write nothing.

## 7. Reporting rules

- Every report carries `source` and `modelInference`. For synthetic validation the disclaimer reads "No recognition model was run".
- Per-category tables come first; the overall row is last. **Safety counts are reported before averages**: unsafe accepts, silent corrections, hallucinations, false complete claims, confident errors, false ANSWER and false UNLOCK AI.
- Calibration is "descriptive" until measured on the owner's real handwriting with enough items (a minimum of about 200 accepted regions per content class is proposed before thresholds are trusted).
- Real-handwriting ground truth and results stay on the owner's PC and are never committed (SECURITY.md §1).

## 8. R8.2 extensions

- **Region detection** is scored separately from transcription (`lib/regions.ts`): missing, duplicates, loose boundaries, splits, merges, type errors, reading-order inversions, margin splices, command-region checks. Detection is bounded and deterministic.
- **Command outcomes** (`lib/commandSecurity.ts`): unsafe ANSWER and UNLOCK AI, discarded locks, execution under incomplete coverage.
- **Intervals and held-out selection** (`lib/calibrationPlus.ts`): every rate is reported with n and an interval; zero events are reported with an exact upper bound.
- **Ambiguity classes** (`lib/ambiguity.ts`) and **coverage invariants** (`lib/coverage.ts`).

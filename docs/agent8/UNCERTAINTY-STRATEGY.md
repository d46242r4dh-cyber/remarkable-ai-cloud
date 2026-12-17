# Multi-region recognition and uncertainty strategy (Agent 8, R8.1 §I, §J)

**Status:** Proposal.
- Production context management and recognition are Agent 2's.
- Contract changes go through Agent 5 coordination and Agent 1's contract process.
- Nothing in `src/contracts/` was modified.

## Part I: multi-region and contextual recognition

### 1. Region types and detection evidence

| Region | Evidence (strokes or vectors available) | Evidence (images only) | Common confusion |
|---|---|---|---|
| Text line | Horizontal stroke clusters, consistent height, word gaps | Line segmentation on ink pixels | A maths line with words |
| Maths | Operators (=, +, fraction bars), vertical stacking, scripts, symbol density | As left, from layout | Text containing numbers |
| Table | Long orthogonal strokes forming a grid | Line detection | A grid **template** (must be removed first) |
| Diagram | Long curves and closed shapes, sparse labels | Non-text ink clusters | Large handwriting |
| Graph | Two long perpendicular axes, ticks, a curve | As left | Table |
| Label | Short text near a diagram stroke end (leader line) | Proximity to a figure | Annotation |
| Annotation | Text in the margin, arrows, different size or colour | Position in the margin | Continuation of the main text |
| Correction | Strike, scribble or X strokes crossing ink; a replacement nearby | Dense overlapping ink | Underline (strike passes through mid-height; underline lies below the baseline) |

### 2. Reading order

- The main column runs top to bottom, then left to right within a line.
- Margin annotations and labels are **separate streams**, attached by anchor (the nearest line or figure), never spliced into a sentence (case mix-04).
- Multi-line questions are grouped by vertical proximity and indentation. A command line (`ANSWER`) closes the group above it (Agent 2's context rules decide).
- Cross-page references ("see p. 2", "Q3") are recorded as references, not resolved by guessing.

### 3. Related variables across lines

- Build a **page symbol table** from the faithful readings: which identifiers appear, with their case and subscripts.
- Use it to raise ambiguity flags: for example, a "×" glyph on a page where `x` is a variable, or `V` and `v` both present.
- Never use it to rewrite a reading.
- Agent 3 may use the table to resolve meaning (V = voltage), but the transcript keeps what was read.

### 4. Combining recognition results without inventing information

1. **Union of regions, not union of guesses.** Each region keeps its own reading(s). Regions are never merged into a smoother text by a language model before the user-facing transcript exists.
2. **Every region is accounted for.** A region detected but not read is `missing`, not omitted. The page `status` is `complete` only when every detected region has an accepted reading or an explicit decision.
3. **No cross-region filling.** If an equation's right side is unreadable, the answer engine is told it is unreadable. The rest of the page must not be used to "infer" it.
4. **The language model sees uncertainty markers.** For example `[unclear: 2x × 3 | 2 × × 3]`. These are delimited as untrusted data (Agent 2's prompt delimiting).

### 5. Representing conflicting recognition results

When two readers disagree on one region, or one reader gives several hypotheses, report the region once, with:

```text
region { id, kind, bbox, status: 'agreed' | 'conflict' | 'single' | 'missing' | 'unsupported',
         readings: [ { content, confidence?, source } ... ]   // ordered, faithful, untrusted
         chosen: index | null                                 // null when status is 'conflict'
         reasons: [ 'reader-disagreement' | 'low-confidence' | 'lookalike' | 'unparseable' | 'unsupported-notation' | 'struck-through' ] }
```

- `conflict` never gets a `chosen` reading by majority vote alone when the readings differ in an **exact** class (RECOGNITION-REQUIREMENTS.md §1). The decision is then clarify, or reprocess.
- Agreement (the same faithful token string from two independent readers or renderings) is the strongest confidence signal available before calibration data exists.

## Part J: recognition uncertainty

### 6. Uncertainty signals

| Signal | Source | Caveat |
|---|---|---|
| Character or token confidence | Sequence-model probabilities (TrOCR, HMER models); log-probabilities where an API exposes them | Over-confident on unfamiliar handwriting; not calibrated |
| Token-level alternatives | Beam search or n-best | Beams are often near-duplicates |
| Region confidence | Aggregate (minimum token confidence, not the mean: one bad token ruins an equation) | Still uncalibrated |
| Reader agreement | Two models, or one model on two renderings | Correlated errors are possible (both read × as x) |
| Layout consistency | Parse success; baseline and script geometry vs LaTeX structure | Needs strokes or good images |
| Missing regions | Ink detected with no accepted reading | Requires reliable region detection |
| Incomplete pages | Export or recognition stopped early; page count mismatch | Requires Agent 1's export count (Agent 5 contract item `BatchCompleteness`) |
| Unsupported symbols | Unknown command or token outside the subset | — |
| Contradictory recognition | The same identifier read differently in two places; a relation flips | — |
| Out-of-distribution handwriting | Region confidence distribution shifts; high rejection rate on known-good pages | Detectable only by monitoring over time |

### 7. Decisions (proposed policy; Agent 2 implements)

| Decision | When | Never |
|---|---|---|
| **Accept** | Exact-class region: readers agree, or a single reader is above the validated threshold, with no look-alike flag and no layout inconsistency. Tolerant-class region: above a lower validated threshold, kept flagged if below the exact threshold | Accept an exact-class region with an open look-alike or conflict flag when the alternatives change the result |
| **Clarify** | Exact-class ambiguity that changes the result (Agent 3 can check); a partly deleted correction; graph or diagram claims beyond L1 | Ask about something that does not change the answer; ask more than a few questions per response |
| **Reprocess** | Unparseable output; reader disagreement; very low confidence on a region that looks well-formed. **Once**, with a different reader or rendering | Loop: one retry, then clarify or incomplete. **Never after a resource failure**: out of memory, a crash, a hang or a timeout stops the run (RESOURCE-EVALUATION-PROTOCOL §8, R8.4) |
| **Suppress activation** | Any doubt about `ANSWER` or `UNLOCK AI` (text, geometry, strike-through, orientation, notebook) | Suppress a valid `LOCK AI` |
| **Mark incomplete** | Illegible or unsupported regions; missing regions; pages not fully exported or recognized | Report the page or batch `complete`; establish an unlock baseline from it |

### 8. Calibration rules

1. **Confidence is a ranking signal until proven otherwise.** Do not treat 0.9 as "90 % right" without data.
2. **Calibrate on owner-written synthetic pages**, per content class (text, maths, units, commands). Report:
   - the reliability diagram;
   - ECE and Brier;
   - AUROC;
   - **confident errors** (wrong at ≥ 0.9);
   - the selective-acceptance table (`lib/calibration.ts`).
3. **Pick thresholds from the selective table:** the lowest threshold whose accepted-error rate meets the acceptance criteria (RECOGNITION-ACCEPTANCE-CRITERIA.md) with a safety margin. For commands, use the threshold with zero false activations.
4. **Recalibrate after any change** of model, model version, rendering, export format or firmware.
5. **Monitor drift:** the rejection or clarification rate on new pages is visible to the owner. A rising rate means the model no longer fits the handwriting.
6. Use a minimum of about **200 scored regions per content class** before a threshold is trusted. Fewer than that, report "insufficient data".

### 9. Incomplete recognition and unlock baselines

- A page or batch with any `missing` or `mark-incomplete` region is `partial`.
- **A partial batch must never be represented as complete unlock-baseline coverage.** This agrees with Agent 5's finding of a baseline marked complete from a partial batch (BRANCH-REVIEW, SHARED-CONTRACT-PROPOSAL item 4 `BatchCompleteness`).
- The scorer's `falseCompleteClaims` metric (target 0) measures exactly this.

### 10. Proposed recognition metadata (for Agent 5 to coordinate; additive)

This builds on Agent 5's SHARED-CONTRACT-PROPOSAL §3 (`alternatives`, `lineId`, `provider`, `status`). Suggested additions, all optional:

| Field | On | Meaning |
|---|---|---|
| `alternatives?: {content, confidence}[]` (≤ 5) | `RecognizedBlock` | Already proposed by Agent 5. Faithful readings, best first |
| `regionKind?: 'text' \| 'math' \| 'table' \| 'diagram' \| 'graph' \| 'label' \| 'annotation' \| 'correction'` | `RecognizedBlock` | A finer region type than `kind`; `kind` stays for compatibility |
| `flags?: ('lookalike' \| 'reader-disagreement' \| 'unparseable' \| 'unsupported-notation' \| 'struck-through' \| 'low-confidence')[]` | `RecognizedBlock` | Why the block is uncertain |
| `decision?: 'accept' \| 'clarify' \| 'reprocess' \| 'mark-incomplete' \| 'suppress'` | `RecognizedBlock` | The recognition-side recommendation (Agent 2's policy decides) |
| `confidenceCalibrated?: boolean` | `RecognitionResult.provider` | False until calibration evidence exists for that provider and version |
| `status?: 'complete' \| 'partial'` + `missingRegions?: number` | `RecognitionResult` | Already proposed (`status`); add the count |

Validators must be updated in the same change, because `isRecognitionResult` checks exact keys (Agent 5 already noted this).

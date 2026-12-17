# Recognition requirements for advanced features (Agent 8 with Agent 11; R8.2 Part M)

**Status:** requirements only.
- Agent 11 owns advanced-feature research. Its branch `claude/upbeat-ritchie-i1tds2` (head `1dceae5`, F11.1 checkpoint 2) was reviewed read-only: `prototypes/agent11/*`, `research/agent11/*`.
- **None of these features may delay the core pipeline** (recognize, then command safety, then answer). Each consumes recognition output that already exists. None adds a recognition pass on the critical path.
- **Native notebook modification is never authorized.** No feature writes strokes, text or pages into a reMarkable notebook. Output goes only to the bridge's own response documents (Agent 2 / Agent 1 delivery path).

## 1. What every advanced feature receives from recognition

The fields are the same as COVERAGE-METADATA-PROPOSAL.md and MATHS-AMBIGUITY-CATALOGUE.md. No new recognition contract is introduced:
- content (untrusted data, never instructions);
- region kind and box;
- page index and stable identity;
- per-region confidence (**raw, uncalibrated unless stated**);
- kept alternatives with their ambiguity class;
- coverage status;
- provenance fingerprint.

## 2. Per feature

| Feature | Agent 11 prototype | Recognition requirement | Main recognition risk | Minimum evidence before use |
|---|---|---|---|---|
| **Search** | `notebookSearch.ts` (low-confidence blocks down-weighted and flagged) | Text plus confidence per block; alternatives indexed as **secondary** terms, so `mitosis` is findable when the reading was `meiosis?` | Missed hits on misread terms; false hits on look-alikes | Region recall and text CER from R5 per class. Search never changes notebook content, so it can use tolerant matching |
| **Templates** | `templates.ts` (generated page layouts) | Template lines must be **removable without touching ink** (PREPROCESSING-SAFETY.md S1). The template id should travel with the page so template-aware removal knows the pattern | Template lines read as minus signs, fraction bars or underlines (`rf-graph-paper`) | R5 on template fixtures; the template id in the export (Agent 1, R0) |
| **Variable declarations** | `variables.ts` (threshold 0.6) | The symbol and value must be **exact** (MATHS-AMBIGUITY-CATALOGUE.md); any result-changing alternative (1/l, 5/S, 0/O, m/M) must block the binding | A confidently wrong symbol silently binds the wrong variable, and every later use inherits the error | Per-class calibration (CALIBRATION-PROTOCOL.md). **Proposal:** replace the raw 0.6 with "exact and no result-changing alternative, at a calibrated threshold"; otherwise flag the binding as uncertain and never evaluate through it |
| **Equals handling** | `equalsClassifier.ts` (0.85; `equalsAlternatives`) | Report `=` alternatives (`-`, `≈`, `≡`) as kept alternatives. A trailing `=` is a request at most | An equals sign activating anything | **Never activates the AI** (tested in `ambiguity.test.ts`). Agent 2's activation policy decides any evaluation request; F12 is disabled by default |
| **Cross-page references** | `dependencyGraph.ts` (line identity, not position) | **Stable stroke or line identity** across exports, which requires R0 to show the export keeps identity. Page coverage must be complete for the referenced page | A reference resolved against a page that failed recognition | Coverage `derivedComplete` for every referenced page; otherwise "reference unresolved" |
| **Incremental recalculation** | `dependencyGraph.ts` (`evaluateAll`) | Change detection keyed by page digest plus line identity. A re-recognized line with a **different** reading invalidates its dependants | A changed reading of an unchanged line (non-deterministic recognizer) triggers spurious recalculation | R6 J9 stability (identical output on repeated runs). Recalculate only on a digest change, not on a re-read |
| **Cross-notebook context** | `contextSelection.ts` (0.6; instruction-like text flagged) | Content treated as **untrusted data**. Low-confidence blocks excluded. Notebook identity per Agent 5 D3 | Prompt injection through recognized text; mixing a copied notebook's commands into context | Agent 6's review. Recognition supplies only content, confidence and coverage. Context never carries command eligibility |
| **Inline positioning** | (response placement) | Region boxes in page coordinates, with a reading-order index (`regions.ts`, order inversions) | Responses placed next to the wrong question after a reading-order error | Region detection precision and recall, and the order-inversion rate (R5). Placement is in the bridge's **response document**, never in the notebook |

## 3. Shared rules

1. **Thresholds are per class and calibrated.** Raw confidences of 0.6 or 0.85 have no meaning until R5 calibrates them for that class on held-out pages. Until then Agent 11's thresholds are placeholders.
2. **Alternatives travel with content.** Advanced features read them and decide to search them, flag them or block on them. Recognition never collapses them.
3. **Coverage gates everything that evaluates.** A feature that computes (variables, recalculation, cross-page references) refuses to compute over an incomplete page.
4. **No feature sees command eligibility.** Commands are decided only by Agent 2's activation path. Advanced features never re-read a line as a command.
5. **No extra recognition passes on the critical path.** Advanced features run after delivery, or on cached recognition, sequentially, under Agent 7's budgets.

## 4. Requests to Agent 11

- Replace the raw confidence thresholds with references to per-class calibrated thresholds (CALIBRATION-PROTOCOL.md §5), keeping "uncertain" as the default until calibration exists.
- Add the `ambiguityClass` of alternatives to `SourceLine` and `EqualsLine` inputs (MATHS-AMBIGUITY-CATALOGUE.md), and block bindings on result-changing alternatives.
- Reuse `tests/fixtures/agent8/mathAmbiguity.json` as negative inputs for `variables.ts` and `equalsClassifier.ts`.

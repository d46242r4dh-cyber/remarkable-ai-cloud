# P1f checkpoint 5 — advanced handwriting interfaces, local AI transport readiness, academic reasoning and study packs

Agent 2. Sections C, L, M and N.

- Synthetic data only.
- No model execution, network access, download or dependency.
- **No accuracy is claimed** for any recognition heuristic.
- Shared contracts are unchanged.

## C. Observed vector outlines versus inferred strokes (`src/recognition/outlines.ts`)

Agent 1's E2 export contains vector **outlines** (closed polygons around ink), not timestamped strokes. The module keeps the two apart by type and at run time.

| Type | What it holds |
|---|---|
| `ObservedOutline` | `source: 'export-vector-outline'`: geometry exactly as exported, never modified. |
| `InferredStroke` | `inferred: true`, `basis: 'outline-principal-axis'`. A centreline from the outline's principal axis, an estimated ink width, an axis angle, and a geometric `uncertainty` (0 for a thin, elongated outline; 1 for a blob or dot). |

**Never fabricated.** An inferred stroke never has timing, pressure, tilt, speed, pen direction or writing order. `hasFabricatedPenData` detects any such field anywhere in a structure. The only order is an optional rank labelled `basis: 'spatial-heuristic'` (line band, then x), which is explicitly **not** the writing order. `toContractStrokes` emits x and y only, with no invented pressure, so inferred geometry can feed the existing geometry-only region classifier.

**Flag-only helpers:**
- `marginNotes`: writing in the outer 8% of the page, and whether it runs rotated (±90°).
- `erasureGaps`: a gap in an observed polyline larger than 6 times the median spacing is flagged as possible partial erasure. The missing part is never reconstructed.
- `diagramRegion`: always `meaning: null`. Detecting a diagram never establishes what it shows.

**Already present from earlier phases:**
- connected handwriting and irregular spacing (line segmentation);
- multiple columns and the reading-order gutter (`regions.ts`, `columnReadingOrder`);
- corrections and strike-throughs;
- maths layouts and derivation chains;
- mixed text and equations, and incomplete questions (`incompleteQuestion`).

**Limits.** The principal-axis centreline is wrong for curved or looped marks; that is why uncertainty is reported. Real reconstruction needs Agent 1's real exports and an owner-approved evaluation. Nothing here is evidence of recognition quality.

Tests: `tests/unit/recognition/outlines.test.ts` (9).

## L. Local AI transport readiness (`src/ai/localTransport.ts`, S6-E10)

This is **not a connector.** It holds pure checks only: no socket, no request, no model. The production transport belongs to Agent 1's network guard, which does not permit the local model endpoint in Stage 1B.

| # | Requirement | Check |
|---|---|---|
| R1 | Loopback by **literal** address (127.0.0.1 or [::1]), written canonically (the URL must equal its own serialization: `127.1`, decimal, hex, octal and trailing-dot spellings are refused; S6-E10b); `localhost` and other names refused; exact port 11434; exact path (`/api/chat`, `/api/generate`) | `checkLocalEndpoint` |
| R2 | No credentials, query (even an empty `?`) or fragment; plain HTTP | `checkLocalEndpoint` |
| R3 | Redirects are errors; no proxy | `checkLocalEndpoint` |
| R4 | Request and response limits; mandatory timeout; size checked before decoding | `checkLocalEndpoint`, `parseLocalResponse` |
| R5 | Model **name** pinned and checked on every reply; a response naming another model is refused. The `sha256:` digest is required in the configuration but **not verified** against the served model (that needs a read-only metadata call the allowed paths exclude; OD-P1f-9). Only the name is claimed as pinned | both |
| R6 | Model-management paths (pull, push, create, delete, copy, blobs) refused, including after path normalization (`/api/chat/../pull`) | `checkLocalEndpoint` |
| R7 | Cancelled, timed-out and superseded requests never deliver | `createLateResponseGuard` |
| R8 | Malformed, partial, empty or non-UTF-8 output fails closed | `parseLocalResponse` |
| R9 | Diagnostics carry codes and sizes only | `transportDiagnostic` |
| R10 | A provider's own `local: true` is **not proof**; only evidence **issued** by the one process issuer (`claimLocalEvidenceIssuer`, claimed by the network guard at start-up) for a compliant endpoint counts. Evidence is recognized by object identity and frozen; a hand-made or copied object is refused (S6-E10c). Limit: in one process this is not a boundary against code that runs before the guard claims the issuer | `assessLocalTransport` |

**Model output stays untrusted.** It still passes the output policy, conformance and generated-command neutralization; a test shows an injected full-width `UNLOCK AI` in an accepted response being neutralized downstream.

**Integration point (proposal OD-P1f-9).** The chatbot today checks `llm.local === true`. Requiring `assessLocalTransport(...).status === 'verified-local'` instead needs Agent 1's guard to produce the evidence. It is not switched on, so other agents' stubs keep working.

Tests: `tests/unit/ai/localTransport.test.ts` (36), including 27 refused configurations.

## M. Academic reasoning and tutoring safeguards (`src/ai/reasoning.ts`, `src/ai/study.ts`)

### Result status
`classifyResult(evidence)` returns exactly one of seven statuses, by fixed precedence:

`ambiguous-recognition` > `failed-verification` > `verified-exact` > `numerically-consistent` > `curated` > `approximate` > `unsupported`

**`modelAgreement` is recorded and never promotes a result:** 5 of 5 agreeing models are still `unsupported`. An invalid numerical check (NaN, or zero tolerance) proves nothing. A failing numerical check is `failed-verification`. Each status has a plain-language label.

### Reasoning checks (flag only, not solvers)
- **`checkArithmeticSteps`:** explicit `a op b = c` steps with plain numbers. Wrong intermediate values are reported; a rounding to the decimals shown is accepted.
- **`conflictingValues`:** one quantity given different values in different sections. Equivalent forms (0.5 and 1/2) agree.
- **`unitMismatch`:** dimension comparison for common units (km/h for a speed is fine; J or kg where m/s or N is expected is flagged). A missing unit is `null`, unknown rather than a pass.
- **`unsupportedAssumptions`:** "assume…", "neglecting…", "take g = 10", "treat … as ideal" when the question did not state it.

### Hint safety
Two gaps were closed in the withheld-fact guard (`study.ts`, comparison only):
- radicals in words ("the square root of two" → √2);
- fractions in words ("three quarters" → 0.75, "a third").

A third gap was found by the new tests and fixed: a rounded decimal at the end of a sentence ("about 1.414.") was missed.

Caught, with tests:
- symbolic forms and number words;
- radicals (symbol, `sqrt`, words, decimal);
- fractions (decimal, words);
- unit conversions and percentages;
- the multiple-choice letter and elimination;
- terms.

Positive controls: method hints still pass.

**`cumulativeLeaks`** checks the next hint together with the last 20 shown. It catches multiple-choice elimination spread over turns and a value split across two hints.

**Documented limit (tested as a gap, not claimed as covered):** a purely semantic description ("the powerhouse of the cell") without the term or value is not detected. That would need a model judgement; the structural hint rule and the conformance suite remain the safeguards.

Tests: `tests/unit/ai/reasoning.test.ts` (22).

## N. Study packs and annotated copies (`src/output/compose/packs.ts`)

**Composers:**
- `composeStudyGuide`: headings and paragraphs, limit 40,000 characters.
- `composeFlashcards`: fronts first, **backs in a separate final section** so a front never shows its answer; each back keeps its source label; limit 200 cards.
- `composeLearningReport`: counts from recorded attempts only, weakest first. No grade, prediction or ability claim; an explicit note for topics with fewer than 3 attempts.

**Marking guides** remain the separate answer-key document, gated by `authorizeAnswerKey` (no exam lock, separate request).

**Fix (a section E gap).** Practice papers and answer keys were not neutralized for generated command lines. All generated documents now go through `finishDocument`, which applies `defuseBlocks`.

**Fix (self-reading).** `isGeneratedDocumentTitle` now recognizes every generated kind (`GENERATED_KINDS`): AI response, practice paper, answer key, study guide, flashcards, learning report, annotated copy. User documents with similar names do not match without the `· ref` suffix.

**Annotated copies.** `annotatedCopyTarget` accepts only a **new** document (no existing handle) titled `Annotated copy · …`, distinct from the original name after NFKC. Originals are never targets. There is still no page import and no upload; the overlay renderer is unchanged.

**Already present:** graphs, motion graphs, free-body, circuit, Punnett and process diagrams (`figures/`), derivation layout (`mathLayout`), practice papers.

Tests: `tests/unit/compose/packs.test.ts` (7).

## Verification (this checkpoint's tree)
- **Focused suite:** 892/892.
- **Agent 6 @ `3057d02`:** 168 pass, 0 non-TODO failures.
- **Agent 5 @ `028746d`:** 92/112; the same 5 classified failures as checkpoint 2 (#24b, #36a, #36b, #36c, `[D-01 polling]`).

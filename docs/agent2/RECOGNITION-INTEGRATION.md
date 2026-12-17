# Recognition integration (Agent 2)

Status: works on synthetic data and mock recognizers. No real handwriting has been read in the cloud.
Code: `src/recognition/reading.ts`. Tests: `tests/unit/recognition/reading.test.ts` and `tests/integration/ai/recognitionIntegration.test.ts`.

## 1. The path

```
recognizer adapter (Agent 1 / Agent 8)  →  PageReading            (any frame, ranked candidates)
createReadingProvider(source, {calibration})  →  RecognitionProvider    (Agent 2, no contract change)
createAnswerFlow({ recognizer, solvers: [createMathSolver(), …], … })  →  unchanged pipeline
```

The pipeline after the adapter is unchanged and runs on production code:

1. `recognizePage` validates the output.
2. The activation engine checks the command, identity, ledger and locks.
3. `extractContext` and `analyzeContext` interpret the question.
4. The chatbot routes it to Agent 3's solvers first, then to the LLM.
5. The study policy applies.
6. The response is composed, rendered as a PDF and delivered.

A `PageReading` is `{ frame: {width, height}, lines: ReadingLine[] }`. Each `ReadingLine` has these fields:

- `kind`: `text`, `math` or `diagram`.
- `bbox`: in the units of `frame`. The origin is top-left and y points down.
- `candidates`: ranked line readings, `{content, score?}`. `candidates[0]` is the content delivered, which may be LaTeX.
- `words?`: ranked per-word alternatives as the engine returned them, before any context selection. An empty list means a word that was not read.
- `struck?`: the whole line is crossed out.
- `excluded?`: `{crossedOut, writtenOver, unrecognized}` counts.

Unknown fields are refused, so an adapter mistake fails loudly instead of being ignored.

### Mapping Agent 1's `ComposedPage` (`inkRecognition.ts`, unmerged)

For each `ComposedLine` `c`, including command lines, use the following. Here `p` is `plan.lines` matched on `line`.

| `ReadingLine` field | Value |
|---|---|
| `kind` | `c.mode` |
| `bbox` | `{x: c.bbox[0], y: c.bbox[1], width: c.bbox[2] - c.bbox[0], height: c.bbox[3] - c.bbox[1]}` |
| `candidates` | `[{content: c.content}]`. No score until calibrated. |
| `words` | `c.candidates.flat()` |
| `excluded` | `{crossedOut: p.excluded.crossedOutWords.length, writtenOver: p.excluded.writtenOverUnits.length, unrecognized: p.excluded.unreconstructedUnits.length}` |

For each item in `plan.diagrams`: `{kind: 'diagram', bbox, candidates: []}`.

`frame` is the PDF page size in points. The adapter should not compute a `ledgerKey` or build `ActivationEvent`s: the engine does that.

## 2. Answers to Agent 1's questions

1. **Bounding-box units and origin.**
   - A `PageReading` may use any frame. Agent 2 scales it to the `NotebookPage` frame by one factor for both axes, k = page width / frame width (owner decision D1; #6 I9-P1). Earlier versions scaled each axis separately, which stretched the height by up to 2%.
   - It is refused if its aspect ratio differs from the page's by more than 2%.
   - Nothing is stretched to fit. A box that overhangs the page by at most 4 units (`PAGE_EDGE_TOLERANCE`) is clamped to the edge; a larger overhang is kept as it is, so `recognizePage` refuses the page. The reference export (445 × 594 pt) overhangs by at most 2.1 units at the bottom.
   - The `NotebookPage` itself is defined by the device contract: `width`, `height` and `Stroke.points` are reMarkable 2 device pixels, 1404 × 1872. The origin is top-left and y points down.
   - Pages built from PDF exports must scale points to pixels (× 226/72, i.e. 1404 / page width in points). Activation identity and the context gaps are calibrated in pixels.
2. **Crossed-out handwriting.**
   - Never send it to the model.
   - A whole crossed-out line: report `struck: true`, with its reading if available. It is counted and removed from the question.
   - Crossed-out words inside a line: report `excluded.crossedOut`.
   - Strike detection is not proven on real exports (E3c §10.5), so any exclusion caps the line at 0.5. That makes it uncertain; if it is material, a clarification follows.
   - A crossed-out command never activates.
3. **Written-over corrections.**
   - Report `excluded.writtenOver`.
   - Deliver the later layer only when the drawing order is proven (native strokes). Otherwise give both layers as ranked `candidates`.
   - The line is capped at 0.5 until written-over detection is calibrated.
   - A close, material alternative leads to a clarification. Readings are never merged.
4. **Alternative candidates.**
   - Use line-level `candidates` with optional scores, and per-word `words`.
   - A close (< 0.15) alternative that differs materially caps the line at 0.5.
   - For commands, any close alternative caps the line.
   - Unscored alternatives are kept for diagnostics only.
5. **Recommended versus strict mode.**
   - The recommended selection (`math-context`) may be the delivered content.
   - Commands come only from the strict top-1 (`words[i][0]`). If either reading looks like a command, the block carries the strict top-1. When it differs from the delivered reading, it is capped.
   - A selection can therefore never create a command.
6. **Activation ledger identity.**
   - Agent 2 computes it: `act-v2-` + sha256 of the notebook key, the kind and the sorted stroke hashes inside the command box.
   - Agent 1 supplies three things:
     - a stable `notebookKey`;
     - optionally a `pageKey`;
     - deterministic strokes in the page frame, meaning the same ink gives the same points in every export. Native `.rm` strokes are preferred; reconstructed centrelines are acceptable if they are deterministic.
   - Do not hash bboxes: recognition jitter would break duplicate prevention.
7. **Confidence requirements.**
   - `score` must be a calibrated probability that the line reading is exact, per Agent 8's calibration protocol.
   - Alternatively, pass a calibration map (`fitCalibration`) to `createReadingProvider`.
   - An unscored or uncalibrated reading gets 0.5. That is below the uncertain threshold (0.6) and below every command threshold, so it never activates and every rejection is reported in `FlowResult.notes`. Owner decision D4 (§3) adds a PC confirmation for such an ANSWER at W3; the confidence stays unchanged.
   - Command thresholds are ANSWER ≥ 0.9, LOCK AI ≥ 0.9 and UNLOCK AI ≥ 0.95. The floor is 0.75; thresholds can be raised but never lowered.

## 3. Shared contracts and owner decisions

No shared contract change is needed for this path. One optional proposal remains open: **P-10** (recognition confidence and alternatives), which includes a `struck` flag on `RecognizedBlock` in place of the `~~…~~` convention. (P-6 is the unlock baseline completeness proposal; an earlier version of this page named it here by mistake, R-D1.)

Agent 5's decision register records two owner decisions that apply to this path. Both are scheduled for Agent 2's W3 checkpoint and are **not implemented yet**:

- **D5 (OD-4 option C):** a plausible, uncertain or crossed-out LOCK AI suspends answering persistently. A handwritten UNLOCK AI does not lift it; only an authorized PC action does. Today such a LOCK AI is rejected and reported, and an ANSWER on the same page can still be answered (Agent 6 S8-D5, three open tests).
- **D4 (OD-I8-2):** a temporary PC confirmation of a handwritten ANSWER below the threshold. It is bound to the command's ledger identity, the question hash and the document version, used once and stored with owner provenance; confidence and thresholds never change. Today such an ANSWER is rejected and reported.

## 4. Fix included

`analyzeContext` now treats an unclosed bracket, or a dangling `^`, `\frac{…}{}`, `\sqrt{}` or `(`, as an incomplete question. Before this, "Simplify (2x + 1" went to the solver.

Correction (Agent 5 I9-P2): the first version took the ")" after a number for a part label, so complete questions such as "Solve 2(x + 3) = 10" were refused as incomplete. Part labels now count only at the start of a line and before text.

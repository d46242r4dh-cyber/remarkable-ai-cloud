# Recognition: capabilities and limitations (Agent 2, P1c sections A and B)

**Status: no real handwriting recognition runs yet.** Everything below runs against synthetic strokes and mock recognizers.

- **The provider today:** the only recognition provider in use is the clearly labelled MOCK fixture provider. Every response it produces says so.
- **What exists:**
  - the region pipeline;
  - the ensemble;
  - the offline helper protocol;
  - the benchmark scoring.
- **What is missing:** the models themselves. They need approval and Agent 1's local runtime (`RECOGNITION-FEASIBILITY.md`, `RECOGNITION-HELPER-PROTOCOL.md`).

## Pipeline

```
NotebookPage strokes → classifyRegions → per-region recognizers (ensemble) → merged RecognizedBlocks
```

### Regions (`src/recognition/regions.ts`)

Geometry only; no model.

| Region | Detected by |
|---|---|
| `table` | at least 2 horizontal and at least 2 vertical ruled lines (straightness > 0.95, length ≥ 80 px), crossing |
| `graph` | two perpendicular axes meeting near a corner, or a long curve (> 250 px) with an axis |
| `diagram` | other structures: long curves, closed shapes, arrows |
| `struck` | a horizontal straight line drawn through the middle of a line of writing (strike-through) |
| `math` | `=` pairs, fraction bars (a short rule with content directly above and below, merged with union-find), operator-like marks |
| `writing` | everything else, grouped into lines |

- **Labels:** strokes within 40 px of a structure are absorbed as its labels.
- **Layout:** columns are found from vertical gutters. Reading order is column by column, and full-width items split sections.
- **Limits:** 20,000 strokes, 500,000 points and 400 regions. Beyond these, a `RegionLimitError` is raised and the page fails closed.

### Ensemble (`src/recognition/ensemble.ts`)

- **Routing:** each region goes to up to 3 recognizers that declare support for its kind. Struck regions are routed as writing, then marked struck.
- **Merging candidates:** the readings are normalized (whitespace, unicode digits and operators), compared by similarity and merged:
  - agreement raises confidence;
  - disagreement caps confidence at **0.5**, below the activation and answering thresholds, so the question is clarified instead of guessed.
- **Placeholders:**
  - an unreadable region becomes `[unreadable]` with confidence 0;
  - tables, graphs and diagrams without a structure recognizer become `[table]`, `[graph]` and `[diagram]`;
  - struck text becomes `~~text~~`, which context analysis ignores.
- **Time limits:** 20 s per region and 120 s in total, with at most 300 regions. A recognizer that times out or throws simply contributes no candidate.

### Offline helper protocol (section B; `RECOGNITION-HELPER-PROTOCOL.md`)

- **Format:** one JSON request line and one JSON response line per region. The protocol is versioned, and every field is bounded on both sides.
- **Transport:** `HelperTransport`, implemented by Agent 1. No process, network or file access exists in Agent 2.
- **Candidate models:** described, not installed. They are TrOCR (handwritten), TexTeller (maths), a stroke-native model and a local vision-language model. Every measured value is `null` until benchmarked.

### Benchmark scoring (`src/recognition/benchmark.ts`, `BENCHMARK-METHODOLOGY.md`)

- **Metrics:** character and word error rate, and normalized maths comparison, reported per category (writing, maths, tables, struck).
- **Most important metric:** **confident errors**, meaning wrong readings above the answering threshold.

## P1d additions (section E)

All geometric or merge-level; every cue is **flagged, never resolved**. Tests: `tests/unit/recognition/advanced.test.ts`, on synthetic strokes only.

- **Crossings-out** (`detail.strike`):
  - kinds: `horizontal`, `diagonal`, `cross` or `scribble`;
  - a lone diagonal, or a slash inside a line ("m/s"), is not a crossing-out;
  - struck regions keep their original reading (`~~…~~`) for provenance and are never sent to the model.
- **Overwriting** (`detail.overlap`): many letter boxes intersecting each other in one line. The region's confidence is capped at 0.45, which leads to a clarification.
- **Scripts** (`detail.scripts`): a clearly smaller stroke above the line's top band or below its baseline is treated as a maths cue.
- **Equation blocks** (`detail.block`): consecutive, left-aligned maths lines in one column share a block number, so a multi-line derivation stays together.
- **Reading order** (`orderUncertain`): set on regions beside an empty run narrower than a gutter but wider than half of one. Their reading is capped at 0.5.
- **Material differences never merge** (`materialSignature`): digits, Greek letters, operators, script characters, unit tokens and maths letters. "9.81" vs "9.87", "μF" vs "mF" and "x²" vs "x2" stay separate readings and become a conflict.
- **Calibration:** `calibrate()` applies per-recognizer maps; `fitCalibration()` (benchmark) fits monotone maps and reports the expected calibration error before and after. The maps are **identity until measured on real data**.
- **One clarification** (`selectClarification`) picks, in this order:
  1. a maths conflict;
  2. a material conflict;
  3. unreadable maths;
  4. a low-confidence material reading.

  It offers at most the two readings the recognizers actually produced.
- **Helper protocol:** an optional, backward-compatible `hints` field carries `strike`, `scripts`, `blockLine`/`blockLines` and `overlap` to the helper.
- **Matrices and tables:**
  - ruled tables are detected (P1c);
  - a matrix written with brackets is routed as maths, and its structure is left to the maths model (TexTeller-class);
  - bracket geometry is not analysed.

## Limitations

- **No real recognizer exists.** Recognition quality on real handwriting is unknown. The thresholds (0.6 to answer, 0.5 for conflicts) are design values and must be calibrated with the benchmark.
- **Region classification is heuristic.** It was tested on synthetic strokes (straight rules, ideal fractions).
  - Real tables with skewed lines, hand-drawn graphs with wobbly axes, and diagrams that look like writing will be misclassified some of the time.
  - Misclassification costs accuracy, not safety: a wrong region gets a placeholder or a low-confidence reading.
- **Strike detection (P1d)** finds horizontal, diagonal, crossed (X) and scribbled (zig-zag) crossings-out. Only synthetic geometry was tested; real crossings-out (partial, curved, light) will sometimes be missed, and are then read as writing. The accuracy was not measured.
- **Rasterized-only pages** (no vector strokes) are not segmented; they depend on the helper's page-level model.
- **Languages:** only English was considered. Greek letters and maths symbols depend on the maths model.
- **Physical stroke data:** coordinates, stroke ordering and pressure from the tablet export have not been seen. The thresholds assume tablet-pixel units (1404 × 1872).

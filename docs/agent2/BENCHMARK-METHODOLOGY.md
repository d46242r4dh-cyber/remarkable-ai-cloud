# Recognition benchmark methodology (Agent 2, P1c, section B)

Purpose: measure handwriting-recognition accuracy **before** any recognizer is trusted. No
results exist yet. The scoring code is `src/recognition/benchmark.ts`; it is pure and tested.

## Corpus: about 30 owner-created synthetic pages
- **Who writes them.** The owner, on the tablet, using **invented content only**. No real
  coursework, names or personal notes.
- **What is stored.** Each page gets a reference transcription, typed by the owner, and is kept
  locally (never in the cloud repository).

| Category | Pages | Content |
|---|---|---|
| handwriting | 8 | Ordinary English sentences, different speeds and sizes, two-column notes, crossed-out words |
| maths | 7 | Fractions, powers, roots, Greek, multi-line working, aligned equations |
| physics | 5 | Formulas with units, scientific notation, vectors, subscripted quantities |
| biology | 5 | Terminology-dense sentences, labelled lists, a process sequence |
| diagrams | 5 | A table, a function graph, a free-body sketch, a circuit, a labelled cell sketch |

Each page also includes 1–3 commands (ANSWER, LOCK AI, UNLOCK AI) at known positions. Command
detection is scored separately, because false activation matters more than CER.

## Reference format (local JSON)
One item per region:
- `page`, `category`;
- `kind` (`text`, `math` or `diagram`);
- `reference`: plain text for writing, LaTeX for maths, and for diagrams a structural
  description (cells, axes, labels).

## Procedure (Agent 1, owner's PC, offline)
1. Export each page with strokes, then run `createEnsembleRecognizer` with the candidate
   helpers.
2. Match regions to reference items by bounding-box overlap (IoU ≥ 0.3, owner-checked).
3. Build `BenchmarkItem`s (hypothesis `null` if nothing matched) and call `scoreBenchmark`.
4. Repeat 3 times to check that results are deterministic, and record latency and peak memory
   per model.

## Metrics, reported separately per category
- **Error rates.** Mean CER (characters, after case and space normalization), and WER for
  text items.
- **Exact match.** For maths, after LaTeX normalization (`\dfrac` → `\frac`, spacing, braces,
  `\times`/`\cdot`, `\le`).
- **Missing items.**
- **Calibration.** Mean confidence when right and when wrong, plus **confident errors** (wrong
  at confidence ≥ 0.9). Confident errors defeat the clarification safeguard, so they are the
  key safety number.
- **Commands.** Precision and recall per command kind, and any false activation (target: zero).

## Acceptance (proposal, owner to approve)
No recognizer replaces the mock in daily use until:
- command false activations = 0;
- confident errors are ≤ 2 % of items in every category;
- for maths: the exact-match rate is recorded, and conflicts are routed to clarification.

Thresholds for CER and WER are to be set after a first measurement, not before.

# Synthetic academic recognition dataset (Agent 8, R8.1 §D)

**Everything here is invented. There is no real notebook content and no personal data.**

**Synthetic results never prove real handwriting accuracy.** The dataset defines *what should be read* (ground truth) and *what to do when unsure* (expected decision). The handwriting itself comes later, written by the owner on the tablet (PHYSICAL-TRIAL-PROPOSAL.md).

## 1. Files

| File | Content | Source of truth |
|---|---|---|
| `tests/fixtures/agent8/corpus.ts` → `corpus.json` | 16 synthetic pages, 114 regions | `corpus.ts` (JSON generated) |
| `tests/fixtures/agent8/commands.ts` → `commands.json` | 69 activation-command cases | `commands.ts` |
| `tests/fixtures/agent8/predictions/*.json` | Scorer-validation prediction sets (perfect, degraded, command perfect, command naive) | `benchmarks/agent8/lib/synthetic.ts` |
| `tests/fixtures/agent8/strokes/commands.strokes.json` | 28 synthetic stroke renderings of command cases | `benchmarks/agent8/strokes/` |
| `tests/fixtures/agent8/strokes/math.strokes.json` | 10 synthetic stroke renderings of maths layout look-alikes | same |

Regenerate everything with `node benchmarks/agent8/generate.ts`. A test fails if any committed file is stale.

## 2. Coverage (corpus)

| Page | Category | Items | Highlights |
|---|---|---|---|
| p01 | text-question | 6 | Prose questions, a number with a unit inside prose |
| p02 | multi-line | 3 | Wrapped sentence, numbered list, reference to a graph |
| p03 | algebra | 9 | Step-by-step working, inequality, absolute value, trailing `=` |
| p04 | fractions (with exponents, roots) | 9 | Nested fraction, quadratic formula, cube root, decimal |
| p05 | functions, trigonometry | 8 | Inverse function, log base, sin²θ, degrees |
| p06 | calculus | 6 | d/dx, definite integral, limit, summation, prime, partial |
| p07 | physics | 12 | Subscripts (v₀, F_net), vectors, Greek (λ, Δ), kΩ |
| p08 | scientific notation, unit conversion | 9 | Negative exponents, mol⁻¹, km/h, °C → K |
| p09 | biology | 8 | Terminology, DNA and mRNA sequences, process arrows, chemical equation |
| p10 | punnett | 3 | 3×3 table, phenotype ratio, cross sign "x" |
| p11 | graph-labels, diagram-labels | 7 | Axis labels with units, force labels; graph geometry expects **clarify** |
| p12 | diagram-labels, tables | 6 | Cell-diagram labels, data table; diagram understanding expects **clarify** |
| p13 | mixed-page | 5 | Text, given values with units, worked equation, margin annotation |
| p14 | corrections | 3 | Crossed-out word, struck line replaced, partly scribbled word (**clarify**) |
| p15 | ambiguity | 16 | One item per notation ambiguity in MATHEMATICAL-RECOGNITION.md, each with alternatives and **clarify** |
| p16 | unsupported | 4 | Contour integral, matrix, illegible scribble, circuit: **mark-incomplete** |

**Structured representations:**
- Each maths item can be converted to a layout tree by `layout()` (`lib/latex.ts`).
- Tables use rows separated by newlines and cells separated by ` | `.
- Several items carry an explicit `structure` for downstream consumers, for example:
  - Punnett parents and cells;
  - graph axes and series;
  - diagram labels and leader-line count;
  - struck text in corrections.

## 3. Synthetic stroke fixtures

- **Generator:** a single-line stroke font on a 4 × 6-unit glyph grid (uppercase, digits, a lowercase subset, common maths symbols) in `benchmarks/agent8/strokes/font.ts`, placed in reMarkable 2 page coordinates (1404 × 1872).
- **Variations:**
  - slant, size and letter spacing;
  - jitter and baseline rotation (seeded);
  - pressure;
  - decorations (strike, scribble, X-over, underline, double underline, box).
- **Output shape:** `{ points: { x, y, pressure }[] }`, compatible with the shared `Stroke` contract, without importing it.

| Synthetic stroke fixtures are | Synthetic stroke fixtures are **not** |
|---|---|
| Deterministic test inputs for stroke parsing, line segmentation, rasterization, stroke identity and ledger keys | Human handwriting |
| A way to check that strike-through or box decorations reach the recognizer as separate strokes | Representative of the owner's letter shapes, stroke order, speed or pressure |
| Usable by Agent 2's stroke tests (proposal) | Evidence of any recognition accuracy |

**A recognizer that reads these glyphs well proves nothing about real handwriting.** Their regular geometry is closer to printed text than to handwriting.

## 4. Real-handwriting evaluation protocol (summary)

The full protocol is in PHYSICAL-TRIAL-PROPOSAL.md. In short:
1. The owner writes the **same synthetic content** from `corpus.json` and `commands.json` on a **new, dedicated test notebook**, never an existing one.
2. Ground truth is the corpus text itself. The owner only marks deviations: any place where they wrote something different from the reference (a slip, an omission). That keeps transcription effort low and avoids typing personal content.
3. Agent 1 exports the pages, runs each candidate offline, and writes a predictions file in the format of ACCURACY-METHODOLOGY.md §1.
4. `run.ts` scores it. Results stay on the PC. Only aggregate numbers, with no page images, are reported back, if the owner approves.
5. **No request for actual notebook content is made, now or later.**

## 5. R8.2 additions

| Data | File | Size | Purpose |
|---|---|---|---|
| Corpus pages p17 (physics II), p18 (biology II) | `tests/fixtures/agent8/corpus.ts` | +27 items (now 18 pages, 141 items) | Vectors, units vs symbols, circuit and free-body labels, chemical equations, DNA/RNA, genetics, dihybrid Punnett, unsupported circuit and pedigree |
| Region layouts | `tests/fixtures/agent8/regions.ts` | 4 pages, 10 detection scenarios | Region matching: missing, duplicate, boundary, split, merge, type, order, overlap, margin, command |
| Raster fixtures | `benchmarks/agent8/strokes/rasterFixtures.ts`; manifest `tests/fixtures/agent8/raster-manifest.json` | 23 images (702×936) | Stroke widths, sizes, low contrast, rotation, cropping, overlapping lines, lined/grid/dot templates, strike-through, corrections, partial erasure, dense maths, diagrams, mixed content, noise |
| Command security | `tests/fixtures/agent8/commandSecurity.ts` | 71 cases, 19 categories | Outcome-level command safety (COMMAND-SECURITY-DATASET.md) |
| Maths ambiguity | `tests/fixtures/agent8/mathAmbiguity.ts` | 27 entries, 55 readings | Ambiguity classes (MATHS-AMBIGUITY-CATALOGUE.md) |
| Simulated readers | `benchmarks/agent8/lib/synthetic.ts` (`simulatedReaderPairs`) | 480 pairs | Calibration tool validation only; invented error rates |

**Raster images are not committed.** They are binary, and the privacy scan rejects binaries.
- Regenerate them deterministically with `node benchmarks/agent8/raster-export.ts <dir outside the repo> [--pgm]`. The script refuses a directory inside the repository.
- Each PNG carries a `tEXt` comment and each PGM a header comment: "SYNTHETIC program-generated image (Agent 8). Not human handwriting."
- The committed manifest records parameters, ground-truth boxes and FNV-1a fingerprints. A test checks that rendering matches it.

The font is a geometric 4×6 stroke font, deliberately unlike handwriting. These images test pipeline behaviour (templates, strikes, rotation, erasure), **not** recognition accuracy.

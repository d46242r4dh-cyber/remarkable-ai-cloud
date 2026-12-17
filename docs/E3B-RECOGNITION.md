# E3b: Windows built-in recognition (synthetic only)

**Owner:** Agent 1. **Status:** complete on synthetic data, 2026-12-15. No real notebook was
processed, the tablet was not contacted, and nothing was installed or downloaded.

All accuracy figures below come from **generated** handwriting
(`tests/fixtures/syntheticCorpus.ts`). There are 8 categories × 8 lines × 3 writers (neat,
slanted, rough), which is 192 lines. Real handwriting is untested (that is E3c).

**Update 2026-12-15:** these synthetic figures **did not transfer to real handwriting**. The real E2 page scored 3.7% character accuracy (E3c), and 44.4% at best after the E3c-R fixes. The reason is that synthetic outlines are ideal ribbons drawn in writing order; see `docs/E3C-REAL-RECOGNITION.md` §10. After E3c-R, the synthetic benchmark reads 79.2% of lines exact for strict (unchanged) and 93.8% for recommended.

Reproduce the figures with:
- `node scripts/e3b/probe.ts`;
- `node scripts/e3b/inkAccuracy.ts`;
- `node scripts/e3b/imageOcrCompare.ts`.

Each script runs a 30 s stability check first. They use sequential processes with no
retries and stop below 300 MB of available memory.

## 1. What works on this PC (Windows NT 10.0.26300, Windows PowerShell 5.1)

| Capability | Result |
|---|---|
| Ink recognition: `InkRecognizerContainer` (WinRT) | Works. Recognizers available: English (US, UK, India, Australia, Canada). The COM `msinkaut` API offers the same recognizers plus a gesture recognizer. |
| PDF rendering: `Windows.Data.Pdf` | Works. Output size is set in DIPs × display scale (1.25 here), so the bridge calibrates once per process. When the width ÷ scale is not a whole number the size can be off by 1 px (928 instead of 927 at 150 dpi). |
| Image OCR: `Windows.Media.Ocr` | Works. Languages: en-US and en-GB; maximum image dimension 10000. It is given Bgra8 bitmaps. Decoding a rendered page to Gray8 failed ("pixel format unsupported"), and an early Gray8 OCR attempt did not finish, possibly because of the shutdown hang described below. |
| Legacy math recognizer (`micaut.dll`, ProgID `micaut.MathInputControl`) | Installed, but the Math Input Panel app is absent. It is a UI control that returns MathML only when a user presses Insert, so headless use is not supported. It was not instantiated, because doing so could open a window. |

A single PowerShell process that ran discovery, ink, PDF and OCR together delivered its complete
result but then did not exit (a shutdown hang). The bridge therefore stops its **own** child
process 2 s after a complete result and reports this as `exit: 'stopped-after-result'`. One
process per kind of work exits normally, so every measurement below used separate processes.

## 2. Ink recognition accuracy (step 3)

**Measures:**
- char = 1 − character error rate;
- word = truth words recovered in order (text lines only);
- line = the whole line or equation exactly right. Math is compared without spaces and with
  no case folding or symbol mapping.

**Columns:**
- **Strict** = whole-line jobs and the engine's top candidate.
- **Recommended** = Strict plus two rules:
  - merged words are re-read separately (§4);
  - the opt-in `math-context` selection is used.
- **Ceiling** = a truth engine that returns the exact characters through our segmentation.

| Category | Strict: char / word / line | Recommended: char / word / line | Ceiling: line |
|---|---|---|---|
| letters and words | 100 / 100 / 100% (24/24) | 100 / 100 / 100% (24/24) | 24/24 |
| numbers | 89.7 / 48.7 / 58.3% (14) | 98.3 / 94.9 / 91.7% (22) | 24/24 |
| questions | 98.2 / 89.7 / 83.3% (20) | 99.7 / 98.9 / 95.8% (23) | 24/24 |
| equations | 100 / – / 100% (24) | 100 / – / 100% (24) | 24/24 |
| fractions | 96.4 / – / 62.5% (15) | 99.7 / – / 95.8% (23) | 24/24 |
| exponents and subscripts | 90.5 / – / 54.2% (13) | 95.0 / – / 75.0% (18) | 22/24 |
| symbols | 96.7 / – / 87.5% (21) | 96.7 / – / 87.5% (21) | 24/24 |
| ANSWER command page | 96.4 / 90.9 / 87.5% (21) | 99.4 / 97.0 / 95.8% (23) | 24/24 |
| **all 192 lines** | **96.7 / 86.5 / 79.2% (152)** | **98.9 / 98.3 / 92.7% (178)** | **190/192** |

- **Per writer (Recommended):** neat 62/64, slanted 61/64, rough 55/64.
- **True centre-lines instead of reconstructed ones:** 79.7% (Strict) and 88.0% (Recommended).
  Stroke reconstruction therefore costs no measurable accuracy **on synthetic outlines**. Real exports differ (E3c-R).
- **E3 plan criterion 5** (text CER at most 10% with ink recognition) is met **on synthetic data only**. It failed on real handwriting (E3c). Recommended text
  CER is 0.0–1.7% per category. Strict reaches 10.3% on numbers only, mostly because the engine
  joins separate numbers ("305 71" was read as "30571").
- **ANSWER:** detected 12/12, with 0 false triggers in 180 other lines, in every variant.
  Distractors included "answer", "ANSWERS" and "the ANSWER is 7".
- **Each rule's effect:**
  - re-reading merged words: 15 lines fixed, 0 broken;
  - `math-context`: 11 lines fixed, 0 broken.
- **Rejected alternative:** word-only jobs scored 148/192. Without context, lone words lose
  information: "2x" was read as "2" and "my" as "MY".
- **Time and memory:** one PowerShell process per 8-page batch (274 jobs, including the per-word
  jobs).
  - Time: 11–19 ms per job, about 0.4–0.7 s per page, and 3.5–5.8 s wall time per batch.
  - Memory: PowerShell peak working set 182–187 MB; Node peak RSS 106 MB; lowest available
    memory during the runs 857 MB.

**Synthetic fixture revisions (disclosed):** the first measurement used the E3a parentheses and
a first E3b "6" drawn with two strokes. It scored 141/192 Strict.
- The two-stroke "6" was read as "!" or "0", so it was redrawn as one stroke with a curved stem.
- The nearly straight E3a parentheses were read as "I" or "1", so the corpus now uses curved
  ones (`E3B_REVISED_GLYPHS`).
- Neither change touches the E3a glyph set or its tests.

## 3. Mathematical limitations (measured or known)

- **2D structure comes from geometry.** Fractions, superscripts and subscripts come from the
  E3a segmentation, not from the recognizer. The two ceiling misses are superscripts that touch
  their base under heavy slant and jitter (rough writer).
- **Symbols read alone have no context.** This affects fraction parts, scripts and recovered
  words: "1" is read as ",", "6" as "0" or "8", "q" as "9", and "12" as "13". `math-context`
  only chooses among the engine's own alternatives.
- **Case of letters with identical shapes.** c/C, x/X, y/Y and p/P can only be decided by size
  relative to a digit at the same scale. Without such a digit the reading stays as the engine
  gave it ("c²" was read as "C²").
- **Not covered:** roots, integrals, Greek letters, matrices, multi-line derivations, and any
  real handwriting. The English recognizers are language recognizers, not math recognizers.
- **No confidence from the engine.** Confidences are fixed values (§5).

## 4. Image OCR compared with ink recognition (step 4)

**Setup:** OCR reads lines of text, so fractions and exponents are not applicable. 144 lines per
row (3 writers × 6 pages × 8 lines). "Ours" is `src/extraction/render.ts` with its default 2×2
supersampling.

| Renderer and dpi | char / word / line | equations, symbols (exact, of 24 each) | render + OCR, ms per page | ANSWER found / false |
|---|---|---|---|---|
| Windows 150 | 80.6 / 92.8 / **57.6%** | 2, 1 | 24 + 27 | 12/12, 0 |
| Windows 200 | 80.2 / 92.8 / 57.6% | 1, 1 | 36 + 39 | 12/12, 0 |
| Windows 300 | 76.0 / 85.7 / 48.6% | 0, 0 | 72 + 82 | 11/12, 0 |
| Windows 400 | 77.9 / 86.9 / 49.3% | 1, 1 | 133 + 132 | 10/12, 0 |
| ours 150 | 80.5 / 90.7 / 54.2% | 1, 0 | 8 + 26 | 10/12, 0 |
| ours 200 | 80.0 / 92.0 / 54.9% | 0, 0 | 7 + 41 | 12/12, 0 |
| ours 300 | 78.7 / 89.9 / 54.2% | 1, 0 | 13 + 83 | 11/12, 0 |
| ours 400 | 77.9 / 86.1 / 47.9% | 2, 1 | 22 + 136 | 10/12, 0 |

**Processes:**
- Windows render plus OCR of 24 pages: peak working set 446–458 MB.
- OCR of our renders: 239–242 MB.
- Node peak RSS: 203 MB.
- Lowest available memory: 689 MB.

**Renderer agreement (E3 plan criterion 2, ink-mask IoU at least 0.97 at 300 dpi):**
- **Met with 4×4 supersampling:** IoU 0.982–0.988 at 300 dpi and 0.987–0.989 at 400 dpi.
- **With the default 2×2:** IoU 0.956–0.959 at 300 dpi. A half-covered pixel lands at grey
  ≈127.5, exactly on the 128 threshold. Total ink still agrees to within 0.3% at every dpi.
- **At 150 dpi** the 1 px size difference shifts the pixel grid (IoU 0.83–0.85), but total ink
  still agrees.

**Conclusion:**
- **Ink recognition on reconstructed strokes is the most accurate and the most efficient
  method.** It reaches 92.7% of lines exactly right across all eight categories, math
  included, in an approximately 185 MB process. Rendering is not needed.
- **OCR** suits text only, as a fallback. Higher dpi does not help; 150–200 dpi is best. Both
  renderers give equivalent OCR accuracy, but ours renders 3–6× faster and has no size quirk.

## 5. Recognition adapter and compatibility requirements (step 5)

**Adapter:** `src/recognition/inkRecognition.ts` is pure: no process, file or network access.
- **Pipeline:** `planRecognition(page)` → `HandwritingEngine.recognize(jobs)` →
  `composeRecognition(...)` → `RecognitionResult`.
- **Shared contract:** used unchanged and checked with `isRecognitionResult`.
- **Defaults:**
  - per-word fallback jobs on;
  - merged words split only when the separate readings keep every character of the in-context
    reading in the same order. A split therefore never changes a recognized character; it only
    restores measured spaces and symbols the engine dropped;
  - strict top-1 selection.
- **`math-context` is opt-in.** It is recommended, but its two rules choose only among the
  engine's own candidates, so Agent 2 should accept it first.
  - R1: a punctuation-only reading gives way to the first candidate that contains a letter or
    digit.
  - R2: an uppercase letter that is clearly shorter than digits at the same scale becomes
    lowercase.
- **Notes:** every exclusion, split and selection is recorded in `ComposedLine.notes`.

**For Agent 2:**
1. `content` is untrusted engine text. For math, it is LaTeX: structure from geometry, symbols
   from the engine, escaped.
2. Confidence is **fixed, not calibrated**: 0.5 for clean lines, 0.3 when the line has notes,
   and 0.3 for diagrams. The engine reports no scores.
3. An ANSWER line is **not** a block. It is returned in `ComposedPage.commands` with its line,
   bbox and ink units. The adapter does not know `notebook` or `ledgerKey`, so Agent 2 builds
   the `ActivationEvent` and enforces the "consumed once" rule.
4. Alternatives, notes and possible-command flags are not in `RecognitionResult`. If they are
   needed downstream, that is a contract change proposal; none has been made.
5. Bounding boxes use the E3a convention: PDF points with a top-left origin, clamped to at
   least 0. Agent 2 still has to confirm this (an E3a open question). Diagram blocks have
   empty `content`.

**For Agent 5:**
1. No shared contract was changed.
2. A production engine is still missing. The working engine (`scripts/e3b/windowsInkEngine.ts`
   with `winrtBridge.ts`) is development tooling only.

**For Agent 6:**
1. The production-safety test allows `node:child_process` only in
   `device/windowsRouteQuery.ts`. Moving the recognition bridge into `src/` needs a reviewed
   exception.
2. What the bridge does today:
   - it runs `powershell.exe` with fixed arguments, without a shell, and with a fixed embedded
     script;
   - the request is JSON on standard input, and the result is marked JSON on standard output;
   - it has a deadline, a 300 MB memory floor and no retries;
   - recognized text is returned only to the parent process and nothing is logged.
3. The probe, which sends all request kinds to one process, needs the post-result stop
   (`exit: 'stopped-after-result'`).

## 6. Changes to E3a code made in E3b

These are segmentation refinements found with the truth engine. All E3a tests still pass.
1. A dot clearly below a group and within its width joins that group ("?", "!").
2. Fraction bar widths: the wider side must reach 0.4 of the bar and the narrower side 0.15.
   This admits "1/2", whose numerator is narrow.
3. Baseline and x-height come from the taller half of normal symbols, so raised scripts no
   longer pull them.
4. A script needs a base on its left and must sit clear of that base's middle. Descenders, ">"
   and similar no longer become scripts. Raised ink without a base gets the note
   `raised-or-lowered-ink-without-base` instead of an unattached script.

## 7. Remaining blockers and the shortest path to E3c

**Blockers:**
1. **Production engine:** the `child_process` exception needs review by Agent 6 and approval by
   the owner. Until then, recognition runs only as development tooling.
2. **Real handwriting:** accuracy on real handwriting is unknown, and synthetic results do not
   transfer.
3. **Decisions for Agent 2:** ActivationEvent construction; whether alternatives and notes need
   a contract field; acceptance of `math-context`.

**Shortest path to E3c:**
1. The owner authorizes E3c for the one E2 PDF in the private data folder.
2. Run the existing chain unchanged, as a script: `extractNotebook` → `planRecognition` →
   `windowsInkEngine` → `composeRecognition`. Results are written only to the private data
   folder, and no recognized text goes into logs or the repository.
3. The owner compares the results with the page, or supplies a transcription for scoring.
4. In parallel, Agent 6 reviews the bridge for the production exception.

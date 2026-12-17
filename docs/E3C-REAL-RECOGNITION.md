# E3c: real handwriting recognition on the one E2 PDF (local only)

**Owner:** Agent 1. **Status:** run complete, 2026-12-15. **Owner verification: FAILED.** On
the one real page, recognition reached **3.7% character accuracy, 0% word accuracy and 0 of 3
lines exact**; strict and recommended were identical. The target is at least 90%.

**E3c-R (§10)** investigated the failure on the same PDF:
- It fixed two defects: strokes were sent to the recognizer in reverse writing order, and
  multi-loop strokes were dropped.
- The best measured result is still only **44.4%**.
- Recognizing real handwriting from PDF exports with Windows recognition is **not viable**: the
  export carries outlines, not pen strokes.
- Next: native pen strokes from the tablet (E3e), which need the owner's approval.

**What was authorized:** local processing of the single E2 PDF only.

**What did not happen:**
- no tablet contact (the gate stayed closed);
- no cloud processing and no external recognition service;
- no new dependencies, no model downloads and no Ollama;
- no ANSWER activation;
- no change to the notebook or the private data folder (checked: listing unchanged, nothing
  modified on the day of the run).

This document holds no notebook content: no recognized text, coordinates or identifiers.

## 1. Method

`node scripts/e3c/realRecognition.ts`
1. **Checks:** the tablet gate is closed and at least 300 MB of memory is available.
2. **Input:** finds exactly one stored snapshot and checks its size and SHA-256 against the
   manifest.
3. **Pipeline:** the existing chain.
   - `extractNotebook`: PDF, then vectors, then reconstruction, then segmentation. Each stage
     is timed through the new `onStage` option.
   - `planRecognition`, then `windowsInkEngine`, then `composeRecognition`.
4. **Two modes,** each in its own recognizer process after its own 30 s stability check:
   - **strict:** no word fallback, top-1 candidate, no splits;
   - **recommended:** word fallback, `math-context` selection, merged-word splits.

   Both raw engine outputs are kept unchanged. Every alternative selection (R1, R2) and split
   is listed in `selections.json` with its line.
5. **Repeatability:** jobs shared by both modes are compared between the two processes.

**Outputs:** the run writes seven files to
`%LOCALAPPDATA%\reMarkableAIBridge\recognition\<run>\`:
- `extraction.json`;
- `strict.json` and `recommended.json`: plans, raw engine output and composed result;
- `selections.json`;
- `metrics.json`;
- `review-data.json`;
- `comparison.html`.

**Why beside the data folder, not inside it:** `inspectStorage` counts any unknown name in the
data root as an anomaly, and export preflight refuses to run while anomalies exist. Recognition
outputs therefore sit in a sibling folder.
- The run folder inherits the user-only permissions of `%LOCALAPPDATA%`. The check found three
  inherited entries: the user, SYSTEM and Administrators.
- A run writes into `<run>.partial` and renames it when complete.

**Logs:** the console shows counts and timings only.
- A stop prints a fixed error code and its fixed detail tokens, which `BridgeError` guarantees
  are fixed templates.
- Anything else goes to `error.txt` in the private run folder.

**Dry run:** a synthetic dry run checked the whole path first (`--synthetic <dir>`, generated
handwriting, 9 pages). In headless Edge, the page's own scores equalled the Node scorer's.

## 2. Comparison page (`comparison.html`, private)

**Layout:**
- Each line found by segmentation gets a card: the original ink as vector outlines, cropped to
  the line.
- Dashed boxes mark crossed-out ink, written-over ink and ink that was not sent to the
  recognizer.
- **Show strokes given to the recognizer** overlays the reconstructed centre-lines.

**Blind transcription:** recognized text stays hidden until **Show recognized text** is
pressed. For each line, the owner:
- types what is written, with `~~…~~` around crossed-out writing (a symbol palette helps with
  mathematics);
- picks a category: words, numbers, symbols, equation, fraction, exponents and subscripts,
  ANSWER command, drawing (not scored) or other;
- says whether the line box is right.

**Save transcription** writes a local JSON file. **Load transcription** reads it back.

**Where to save it:** a transcription is notebook content. Save it only to a local folder that no
cloud service syncs. A Documents or Desktop folder that OneDrive backs up is uploaded.

**Scoring:** **Score** compares strict and recommended with the transcription. It reports
exact lines, character and word accuracy per category, ANSWER detection (detected, listed only
among alternatives, missed, false triggers) and crossed-out handling. Mathematics is compared
after only a readability normalization: no case folding and no symbol mapping.

The same result is available offline:
`node scripts/e3c/scoreTranscription.ts <run folder> <transcription.json>`. It prints
aggregate tables only.

**A transcription can be reused:**
- Line grouping uses ink boxes, not centre-lines, so a later run with better reconstruction
  keeps the same lines.
- A transcription saved now can score a later run of the same PDF.

**Security:**
- Content Security Policy: `default-src 'none'`; inline style and script only, and no
  network, images, frames or forms.
- One `file:` link to the local PDF.
- Engine text is HTML-escaped. The data block escapes `<`.
- A unit test injects markup as an engine candidate and checks that it cannot run.

## 3. Finding and fix in E3a: subpaths without area

**Symptom:** the first real run stopped at extraction with `TOO_LARGE` /
`ink-pair-checks`, which is the reconstruction's proximity-work budget of 2,000,000 checks.

**Cause:** the real export contains fill subpaths that enclose no area. Each was treated as a
"complex" ink unit, with a 64-point stand-in geometry. That multiplied the proximity checks to
2.26 million and added hundreds of false contacts.

**Fix (`src/extraction/strokes.ts`):**
- A fill subpath that encloses no area (fewer than three points, or collinear) paints nothing,
  so it is no longer an ink unit.
- These subpaths are counted in `stats.emptySubpaths`, never dropped silently.
- Stroked paths are unaffected.
- The limits are unchanged.
- A unit test covers the rule.

**After the fix:** 124,132 checks, about 6% of the budget. All 930 tests pass.

**Note:** the page reports `partial` because one graphics-state reference (opacity) does not
resolve. Default opacity is used and no ink is dropped.

## 4. Results

- **Accuracy (owner-verified):** the owner transcribed the page blind, and the page's own scorer
  compared the result.
  - Character accuracy was 3.7%: 26 edits for 27 characters.
  - Word accuracy was 0%, and 0 of 3 lines were exact.
  - Strict and recommended gave the same scores.
  - All three lines were transcribed, and no line box cut or merged writing.
  - E3c-R re-checked the scoring and the line mapping and found both correct (§10).
- **Lines:** both modes returned text for every line found. The recommended mode made one
  alternative selection (R1) and no splits.
- **Repeatability:** shared jobs gave identical engine answers in both processes (7/7).
- **ANSWER:** no command was detected, and none appeared among alternatives. Nothing was
  activated: activation is not part of this pipeline.
- **Known gap: strokes that close two or more loops.**
  - 3 of the page's 33 ink units have an outline with two or more holes, for example a
    cursive stroke with several loops, or an "8". That is about a quarter of the ink area.
  - E3a reconstructs no centre-line for them, so they are **not sent to the recognizer**.
  - Their lines carry a note and the reduced confidence (0.3), and the page boxes that ink.
  - This lowered measured accuracy on those lines.
  - **Fixed in E3c-R** with a raster-skeleton fallback: no ink is left without a centre-line
    (§10).
- **Uncertain units:** 16 of the 30 units with centre-lines are `uncertain` (IoU below 0.8).
  They are still recognized. Real strokes are thinner and vary more in width than the
  synthetic ones.

## 5. Performance (single page, this PC)

| Stage | Time |
|---|---|
| PDF parse | 2.5 ms |
| Vector extraction | 7.1 ms |
| Stroke reconstruction | 87 ms |
| Segmentation | 4.7 ms |
| Result objects | 1.2 ms |
| **Extraction wall time** | **103 ms** |
| Planning and engine input | 1.2 ms |
| Recognition, strict (6 jobs, one process) | 1,696 ms wall: 611 ms recognizer, 1,085 ms process start and transfer |
| Recognition, recommended (8 jobs, one process) | 1,095 ms wall: 614 ms recognizer, 481 ms process start and transfer |
| Composition (strict / recommended) | 1.2 / 0.9 ms |
| Review page | 9.8 ms |
| **Pipeline total** (excluding the two 30 s stability checks) | **2,897 ms** |
| Run wall time, including both stability checks | 63.4 s |

**Memory:**
- recognizer process peak working set: 186.5 MB (strict) and 186.6 MB (recommended);
- Node peak RSS: 79 MB;
- lowest available memory: 860 MB, against the 300 MB floor;
- stability windows: 991–1,030 MB and 966–1,014 MB.

Execution was sequential, with no retries.

**Costs:**
- Recognition time is dominated by PowerShell start-up, about 0.5–1.1 s per process.
- Reconstruction is the largest in-process stage.

## 6. Windows privacy settings (read only; nothing was changed)

| Setting | Value | Meaning |
|---|---|---|
| "Improve inking and typing" | off | Not sent to Microsoft |
| Diagnostic data | Required only | Handwriting is not part of required data |
| Inking and typing personalization | not restricted | Windows may keep a local custom dictionary |
| Handwriting error-report and data-sharing policies | not set | |

**Unknown:** whether `InkRecognizerContainer` feeds the personalization dictionary. See the
Agent 6 handoff.

## 7. Connecting the adapter to Agent 2: minimum remaining work

1. **Production orchestrator** (Agent 1, small). Add a `src/` module with this flow, with the
   engine injected:
   1. read a verified snapshot;
   2. `extractNotebook`;
   3. `planRecognition`;
   4. `engine.recognize`;
   5. `composeRecognition`;
   6. return `RecognitionResult[]` plus `commands`.

   `scripts/e3c/realRecognition.ts` already does this as a script. The study contract
   (`summarize(notes: RecognitionResult[])`) consumes the result unchanged.
2. **Production engine** (Agent 6 review, then owner approval). The WinRT bridge needs a
   scoped `node:child_process` exception before it can move into `src/`. Until then, it stays
   development tooling.
3. **Agent 2 decisions:**
   - accept `math-context` or keep strict;
   - confirm the bbox convention (PDF points, top-left origin);
   - build `ActivationEvent` (`notebook`, `ledgerKey`, consumed once) from `ComposedPage.commands`.
     Activation stays manual and off.
   - decide whether alternatives and notes need contract fields. That would be a contract
     proposal through Agent 5; none has been made.
4. **Reconstruction gap:** done in E3c-R (§10). This does not make PDF-based recognition
   usable: see §10.

## 8. Handoffs

**For Agent 2 (recognition):**
- The adapter output on a real page passes `isRecognitionResult` unchanged.
- Diagram blocks have empty content.
- Confidence is fixed, not calibrated: 0.5 for clean lines, 0.3 for lines with notes or
  diagrams.
- Lines with ink that was not recognized carry the note "ink without a reconstructed
  centre-line not recognized". Treat these as incomplete.
- The decisions in §7.3 are still open.
- Real accuracy is 3.7% (§4), and 44.4% at best after E3c-R (§10). Do not treat recognized text
  from PDF exports as usable content.

**For Agent 5 (integration):**
- No shared contract was changed.
- Two integration points need an owner decision:
  - where recognition outputs live. Beside the data root today, because the data root admits
    no unknown names;
  - the orchestrator in §7.1, with the engine injected.

**For Agent 6 (security):**
1. Review the WinRT bridge for a scoped `child_process` exception (same facts as in E3b).
2. Review the comparison page's isolation (§2). It holds private content and lives only in the
   user-only folder.
3. Check whether Windows inking personalization learns from `InkRecognizerContainer` input.
   The owner can turn personalization off; this run did not change any setting.
4. The E3a fix changed no limit (§3).
5. Error output relies on the `BridgeError` fixed-template rule.

## 9. Blockers and the shortest path

**Blockers:**
1. **Accuracy:** 44.4% at best, against a 90% target (§10). The mathematics line reads 0% in
   every pipeline variant.
2. The production engine exception (§7.2).
3. The Agent 2 decisions (§7.3).
4. **Latent, not fixed:** correction detection assumes drawing order is writing order (§10.5).

**Shortest path (owner priority, 2026-12-15):**
1. **E3e:** retrieve the same E2 test notebook's native pen strokes, the `.rm` pages of an
   `.rmdoc`, through the official USB web interface. This needs the owner's explicit approval
   before any tablet contact. Prepared, not executed: `docs/E3E-PROCEDURE.md`.
2. Recognize the true strokes with the existing Windows ink adapter.
3. Re-score with the same transcription and compare with the PDF reconstruction.
4. If native strokes still fall short, or mathematics does: E3d, one local model at a time,
   with a RAM plan and separate download authorization.

**RAM constraint:** this PC had 0.7–1.7 GB available during E3c and E3c-R.

## 10. E3c-R: investigation of the failure (2026-12-15)

**Scope:** the same PDF and the owner's saved transcription. The transcription was used
unchanged and only as the yardstick: it was never used to choose an output. There was no
tablet contact, no new dependency and no download.

**Tool:** `node scripts/e3c/investigate.ts <reference run> <transcription>`.
- It runs one ink recognizer process and one OCR process, each after a 30 s stability check.
- It changes one variable at a time and scores every variant with the comparison page's own
  scorer.
- The terminal shows numbers only. Variant texts go to a new private folder
  (`recognition\e3cr-<stamp>\`).

### 10.1 Scoring check

- The scorer and the line mapping are correct: every line key maps one to one.
- A cross-matrix of lines against transcriptions shows no shifted mapping, and a self-check
  scores 100%.
- Reversed and case-insensitive comparisons do not help. Line order and letter case are not the
  cause.

### 10.2 Measurements (27 characters, so one character is 3.7 points)

| Change, one variable at a time | Pipeline (strict) | Whole line as one job |
|---|---|---|
| E3c as run (reproduced exactly) | 3.7% | 3.7% |
| Raster-skeleton fallback | 7.4% | 7.4% |
| Estimated writing order (E3c reconstruction) | 14.8% | 18.5% |
| Skeleton fallback + writing order (new defaults) | 0.0%, see note | 37.0% |
| Skeletons for every stroke + writing order | 18.5% | 40.7% |
| Skeleton fallback, strokes left to right | – | **44.4%** (best) |
| Same, every stroke's points reversed | – | 25.9% |
| Same, coordinates doubled | – | 33.3% |
| PDF outline rings given as strokes | – | 22.2% |
| Best pick among the engine's own alternatives (upper bound, diagnostic) | – | 51.9% |
| Windows OCR on rendered line crops (150, 200 and 300 dpi) | 0%, 0% and 3.7% | |
| Windows OCR on the whole rendered page (200 and 300 dpi) | 0% | |

- **Words and lines:** word accuracy was 0% and exact lines were 0 of 3 in every variant. The
  one exception is outline rings as strokes, which reached 25% of words.
- **Modes:** strict and recommended were identical in every variant.
- **Official re-run with the new defaults:**
  - The text lines improved from 6.7% to 33.3%.
  - The mathematics line stayed at 0% and produced longer wrong output.
  - The page total is therefore 0.0%, because the total is clamped at zero.

### 10.3 Root causes

1. **The PDF export has no pen strokes.** It has filled outlines only.
   - Where a stroke crosses itself, the overlap is merged into an outline with holes.
   - Direction and timing are absent.
   - Windows ink is an online recognizer, so it needs the pen's path. Reconstruction now
     recovers the shape well: area-weighted outline agreement rose from 0.58 to 0.83. The path,
     however, can only be guessed. Reversing the guessed directions costs 11 points.
   - This is why this architecture cannot reach 90%.
2. **The export lists strokes newest first.** Kendall's tau between drawing order and reading
   order was −0.90, and the pipeline passed that order on.
   - **Fixed:** `PlanOptions.strokeOrder` defaults to `'auto'`, which estimates writing order
     from geometry only and reverses the order only on strong evidence.
   - Synthetic pages are unchanged (tau 0.93–1.00).
3. **About 23% of the ink area had no centre-line.** These were multi-loop strokes.
   - **Fixed:** `src/extraction/skeleton.ts`, a raster skeleton walked as one path, is used when
     the outline fit fails.
   - Now no ink is left out.
4. **Mathematics lines are split into small isolated jobs.** The mathematics line read 0% in
   every pipeline variant, against 41.7–58.3% when the whole line was read as one job.
5. **Why synthetic results did not transfer:** the synthetic fixture draws ideal ribbons in
   writing order, exactly the model that reconstruction assumes. Causes 1–3 never occur in it.
6. **Windows OCR reads printed text.** It read this handwriting at about 0%, at every resolution
   tried.

### 10.4 Regression check

- The tests pass in full, with new ones for the skeleton and for writing order. The
  writing-order test fails when the fix is disabled.
- Synthetic benchmark of 192 lines, lines exact:
  - strict: 79.2%, unchanged (word accuracy 86.5% to 86.1%);
  - recommended: 92.7% to 93.8%.
  - All the differences come from the skeleton on 23 uncertain synthetic strokes.

### 10.5 Known issue, not fixed

Correction detection (E3a segmentation) treats lower drawing order as earlier ink. On real
exports, which draw newest first, this is backwards: the correction itself could be excluded
and the overwritten ink kept. The E2 page has no corrections, so this was not measured.

### 10.6 Decision gate

Windows recognition stays far below the target after a focused investigation. Even the best
pick among its own alternatives reaches 51.9%. The PDF approach is not expanded further.

The owner prioritized native pen strokes (E3e). Local models (E3d) come only after that, each
needing separate authorization.

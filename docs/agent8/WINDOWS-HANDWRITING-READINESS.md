# Windows handwriting recognition readiness (Agent 8, R8.4 Part F)

**Status:**
- Research from primary documentation, plus a synthetic acceptance protocol.
- **No Windows API was executed.**
- Nothing ran on the owner's laptop.
- No assumption is made that reconstructed strokes will be recognized accurately.

**Execution:** Agent 1, phase E3b, under its own separate authorization (E3-PLAN §3).

## 1. What Microsoft's documentation says

**Access method:**
- `learn.microsoft.com` is refused by the session proxy, so this was not circumvented.
- The **official documentation sources** were read from the MicrosoftDocs GitHub repositories, at these commits:
  - `MicrosoftDocs/winrt-api` @ `5955c185f63ce3305d03189a1c2814d93767b78e` (`docs` branch; **WR**);
  - `MicrosoftDocs/windows-dev-docs` @ `b71781ecae073a85f8ed9bc032f6f23e9433e5c6`, `uwp/ui-input/convert-ink-to-text.md` (**DD**);
  - `MicrosoftDocs/win32` @ `bc82a65f74ef2c4f2f44a3d7db5f7cfebfdc3583` (**W32**);
  - `MicrosoftDocs/sdk-api` @ `656e9656bfaef34dd29cd7ee9e1146aec17e924c` (**SDK**).
- The quotes are short excerpts. Paths are relative to each repository.

| Topic | Documented fact | Source |
|---|---|---|
| Engine | `InkRecognizerContainer` "manage[s] one or more InkRecognizer objects used for handwriting recognition". It is **null "if a recognition engine is not available on the system"** | WR `windows.ui.input.inking/inkrecognizercontainer.md` |
| Recognition call | `RecognizeAsync(InkStrokeContainer, InkRecognitionTarget)` returns `IAsyncOperation<IVectorView<InkRecognitionResult>>`, one item **per written word** ("'this is a test' … four items") | WR `inkrecognizercontainer_recognizeasync_1912520635.md` |
| Targets | `All`, `Selected`, `Recent` (strokes added since the last pass: incremental) | WR `inkrecognitiontarget.md` |
| Alternatives | `GetTextCandidates`: "potential matches for each word… The most likely candidate is topmost". The list is **ordered**; **its length is not documented** | WR `inkrecognitionresult_gettextcandidates_*.md` |
| Confidence | **No confidence member is documented** on `InkRecognitionResult`, nor on `InkAnalysisInkWord`. (The legacy Tablet PC COM API had "low, average, or high" confidence.) | WR; W32 `desktop-src/tablet/confidence-property--about-recognition.md` |
| Languages | Based on the installed language pack. The "Handwriting recognition engine" is a downloadable language option | DD |
| Building strokes | `InkStrokeBuilder.CreateStrokeFromInkPoints`. `InkPoint`: position in **DIPs** relative to the inking area; pressure default **0.5**; tilt default 0; timestamp in µs since boot (1703+). An overload takes stroke start time and duration | WR `inkstrokebuilder*.md`, `inkpoint*.md` |
| Effect of synthetic timing, pressure or order | **Not documented** | — |
| Cancellation and timeouts | `IAsyncOperation` is returned. Whether `Cancel` is honoured, and any timeout, are **not documented** | WR |
| Layout analysis | `InkAnalyzer.AnalyzeAsync` builds a tree: WritingRegion, Paragraph, Line, InkWord, InkBullet, InkDrawing, ListItem. `InkAnalysisInkWord.TextAlternates` is ordered. Drawing kinds are simple shapes (circle, triangle, rectangle, …) | WR `windows.ui.input.inking.analysis/` |
| Mathematics | **Not mentioned** anywhere in the inking or analysis docs. The legacy **Math Input Control** (COM, `micaut.h`, MathML output) is documented for "Windows 7 [desktop apps only]". No deprecation notice was found, and **its presence on Windows 11 is not documented** | W32 `desktop-src/tablet/math-input-control-reference.md`; SDK `micaut/nn-micaut-imathinputcontrol.md` |
| On-device or cloud | **Not stated explicitly.** The engine is an installed language component ("built into Windows Ink"). On-device is an inference | DD |
| Threading and desktop use | "This class is not agile". UI-thread and package-identity requirements, and use from non-UWP processes, are **not documented**; all samples are UWP/XAML | WR |

Agent 1's inventory (E3-PLAN §2) found English recognizers installed (US, UK, IN, AU, CA) and the API reachable from Windows PowerShell 5.1. That is a device observation by Agent 1, not part of this research.

## 2. Consequences for the design

1. **Input must be reconstructed strokes**, not the outline PDF (E3a). Pen direction, pen order and timing are unknown (E2).
   - The protocol supplies the documented default pressure (0.5) and **no timestamps**.
   - It labels every such field as synthetic (`toInkInput`, `provenance`).
2. **No confidence:**
   - This recognizer's output can never meet the 0.9 / 0.95 activation thresholds by itself (`inkCommandEligibility` → `never-answer-or-unlock`).
   - A text reading "LOCK AI" from it must still be treated as a **plausible lock** (conservative), never discarded, and never treated as an UNLOCK or ANSWER.
   - Any confidence attached later (from agreement or position in the candidate list) is a **derived score** that needs calibration (CALIBRATION-PROTOCOL). It must never be presented as the API's.
3. **Multiple alternatives:** the full candidate list is kept for each word. Clarification follows the ensemble rule (RECOGNITION-ORCHESTRATION §7.2): a materially different alternative is shown to the student, not dropped.
4. **Mathematics is unsupported.** Output on a maths region is at best a linearized guess. It is never scored as accuracy and must be flagged `unsupported` (`unsupportedNotFlagged` in the scorer). The Math Input Control is out of scope until a **read-only** E3b check shows whether it exists; even then it would be a separate decision.
5. **Cancellation and timeouts are not documented.** The caller must therefore enforce its own deadline, and **discard** any result that arrives after cancellation or the deadline, as the harness already does.
6. **Local-only is not documented.** Agent 1's plan records network connections before and after each run. **Any connection fails the run** (`networkConnections` must be 0).

**R8.5 update: helper level** ([E3B-RECOGNITION-GUIDANCE.md](E3B-RECOGNITION-GUIDANCE.md) H1–H2). Points 2 and 4 above describe raw API runs. Behind Agent 2's protocol, the helper must instead:
- return a fixed placeholder confidence of **0.5** (the protocol requires a number);
- read **every** region it is sent, maths included, and return it as kind `'text'`.

A refused region becomes `[unreadable]` at confidence 0 and can hide a LOCK AI. Agent 2 also rejects commands in non-text blocks. A maths reading is still a linear guess: it is never scored, and at 0.5 Agent 2 treats it as uncertain.

## 3. Synthetic acceptance protocol (`benchmarks/agent8/windows/inkProtocol.ts`, tests `inkProtocol.test.ts`)

**Cases (`INK_CASES`):**

| Kind | Cases |
|---|---|
| English word | one |
| English lines | two, one with a negation |
| Digits | one |
| Maths (unsupported) | two |
| Command text ("LOCK AI") | one |
| Empty page | one |

**Variants of each case:**
- drawing order (heuristic direction);
- **reversed** direction;
- **permuted** order.

These variants measure sensitivity to information E2 cannot provide.

**Agent 1 records for each run (`InkRunResult`):**
- status (ok, timeout, cancelled, error, recognizer unavailable);
- every candidate list in order;
- `confidence: null`;
- elapsed time;
- peak working set;
- network connections;
- whether the result arrived after cancellation.

**Scoring (`scoreInkRun`):**

| Measure | Rule |
|---|---|
| Top-1 / top-k word accuracy | English, digit and command cases, drawing-order variant only. **Synthetic font, so not real handwriting accuracy** |
| Order sensitivity | Fraction of cases whose top-1 text changes between variants |
| Unsupported not flagged | Maths cases that returned words |
| Violations | A reported confidence; any network connection; a result accepted after the time limit; a result used after cancellation (counted as discarded) |

**Proposed pass criteria for E3b (synthetic):**
- **zero violations**;
- maths always flagged;
- results after cancellation always discarded;
- top-1 and top-k word accuracy, order sensitivity and resource use **recorded**, not thresholded. They describe synthetic font input only.

Agent 1's E3 criterion 5 (CER ≤ 10 % for text with ink recognition) remains Agent 1's target. Missing it triggers an E3d decision, never a lower threshold.

**Resources:** the R8.4 owner rules apply (RESOURCE-EVALUATION-PROTOCOL §8). That means:
- 30 s of stable memory, at ≥ 300 MB, before starting;
- one recognition at a time;
- stop below 300 MB or on instability;
- no automatic retry.

## 4. What is not claimed

- Nothing here says reconstructed strokes will be recognized accurately. That is E3b's measurement on synthetic input, then E3c's on the real E2 notebook, each separately authorized.
- Synthetic font results say nothing about the owner's handwriting (REAL-HANDWRITING-EVALUATION-PLAN).

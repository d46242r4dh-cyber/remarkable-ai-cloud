# E3b: minimum Windows handwriting recognition guidance (Agent 8 → Agent 1)

**Agent 8, R8.5.** This is guidance only.
- No Windows API was called and no laptop or tablet was used.
- Agent 1 implements and runs E3b under its own separate authorization (E3-PLAN §3).
- Every number here is from synthetic data. None is a handwriting accuracy.

Heads read (read-only): Agent 1 `34d64f4`, Agent 2 `9f8e9a2`, Agent 5 `a9125fa`.

## 1. Approach: built-in Windows ink, no downloads, no dependencies

| Item | Choice |
|---|---|
| Recognizer | `Windows.UI.Input.Inking.InkRecognizerContainer` (WinRT), with an installed English recognizer. Agent 1's inventory (E3-PLAN §2) found it reachable from Windows PowerShell 5.1, with US, UK, IN, AU and CA English recognizers |
| Host | One fixed script run by the in-box `%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe` (5.1, not pwsh 7). It is started like `src/device/windowsRouteQuery.ts`: `-NoLogo -NoProfile -NonInteractive -EncodedCommand`, `shell: false` |
| Interface | Agent 2's helper protocol v1 (`src/recognition/helper/protocol.ts`), model `stroke-native`. One JSON request line in on stdin, one response line out on stdout. No protocol or contract change |
| Input | Strokes. E3a already reconstructs centrelines (`units[]`), and Agent 5's I8 §7 test already drives `stroke-native` through Agent 2's real path |
| Not used | Windows.Media.Ocr (printed text; no confidence either). The Math Input Panel (interactive). Any model download |

This is the only built-in recognizer for handwriting. It is the practical first step. It cannot read maths, and it reports no confidence (§3 and §6).

## 2. Helper sequence

1. **Preflight, once per helper start:**
   - create the container;
   - `GetRecognizers()` must list an English recognizer;
   - select en-CA if it is installed, since D-2 proposes Canadian English conventions; record which recognizer was used.

   If any step fails, every request gets error `model-missing` or `model-load-failed` with `retryable: false`. Never fall back to another engine.
2. **Strokes:** convert each request stroke to DIPs (§4 C2). Build it with `InkStrokeBuilder.CreateStroke`, or with `CreateStrokeFromInkPoints` at the documented default pressure 0.5, and add it to an `InkStrokeContainer`.
3. **Recognition:** call `RecognizeAsync(container, InkRecognitionTarget.All)` and await it through `System.WindowsRuntimeSystemExtensions.AsTask`.
4. **Results:**
   - The API returns one result per word.
   - Order the words by `BoundingRect`: lines top to bottom, then left to right.
   - `GetTextCandidates()` returns each word's alternatives, topmost first.
5. **Response:**
   - Candidate 1 is every word's topmost alternative, joined with single spaces.
   - Candidates 2 to `maxCandidates` are candidate 1 with exactly one word replaced by its next alternative. Words are taken in reading order, alternatives in the order returned.
   - Every candidate has `kind: 'text'` and `confidence: 0.5`.
   - If no words are found, return `ok` with no candidates.
   - Set `usage.ms`; set `peakMemoryMb` if measured.

**Check first in E3b** (WINDOWS-HANDWRITING-READINESS §1):
- the class "is not agile";
- use outside UWP is undocumented;
- Windows PowerShell 5.1 runs single-threaded apartment (STA) by default, so an await may never complete.

The caller's deadline (H4) covers a hang.

## 3. Rules for the helper

| # | Rule | Reason (verified at Agent 2 `9f8e9a2`) |
|---|---|---|
| H1 | **Confidence is exactly 0.5 for every candidate.** The API has none. Never derive one from agreement or rank (E3-PLAN §7), and never raise it | 0.5 means unknown. It stays below the 0.9 and 0.95 command thresholds and below Agent 2's 0.6 uncertainty level, and it is the plausible-lock level of LOCK-UNRESOLVED-PROPOSAL. Any invented value of 0.9 or more would let recognition authorize a command by itself |
| H2 | **Read and return every region as kind `'text'`: writing, maths and crossed-out.** Agent 2 sends a struck region as `'writing'` with `hints.strike`. Never refuse a region with `unsupported-input`, and never return kind `'math'` or LaTeX | A refused region becomes `[unreadable]` at confidence 0 (`ensemble.ts` toBlock), which can hide a LOCK AI. Agent 2 rejects a command in a non-text block (`commands.ts`, `'not-text'`); that is Agent 5's I8-O1. A language recognizer's maths output is a linear guess, which Agent 2 treats as uncertain at 0.5 |
| H3 | Pressure is the ink API default only. It is never written into `NotebookPage`. No timestamps | E2 exports carry no pen data. E3a's drawing order is not pen order |
| H4 | The caller enforces `limits.timeoutMs` (1,000 to 60,000 ms) and kills the helper when it expires. A late response is discarded. No automatic retry. One request at a time | The API documents no cancellation or timeout. Owner resource policy |
| H5 | No network. Any connection observed during a run fails that run | Local-only operation is undocumented for this API |
| H6 | Logs and diagnostics hold codes, sizes and timings only. Never recognized text, strokes or notebook content | SECURITY.md |
| H7 | Start only after 30 s of stable readings at 300 MB or more available. Stop below 300 MB, on instability or on a missing reading. One model at a time | Owner resource policy (RESOURCE-EVALUATION-PROTOCOL §8) |

## 4. Coordinates

| # | Conversion |
|---|---|
| C1 | `NotebookPage` follows CC-1 (Agent 5 I8 §6, awaiting owner approval): 1404 × 1872 page units, top-left, y down, k = 1404 / page width in points, clamped to the page. For E2, k = 3.1551. **Correction to E3A-HANDOFF §3:** contract bboxes are in page units, not points |
| C2 | The helper receives region-local page units, rounded to 0.1 (Agent 2 `strokesInput`). DIP = u × 96 / 226, because the frame is the 226 DPI reMarkable 2 page. `BoundingRect` is used only to order words: `HelperCandidate` carries no bbox |
| C3 | Raster: pixel = (pt − crop origin) × dpi / 72; page point = crop origin + pixel × 72 / dpi |
| C4 | CC-1 assumes an unrotated portrait page (E2 is `/Rotate 0`). Report any other rotation or size in the E3a provenance; never convert it silently |

## 5. Rasterization criteria

Windows ink takes strokes. Rasterization is needed only for E3 criterion 2 (comparison with Windows.Data.Pdf) and for any later bitmap model.

| # | Criterion |
|---|---|
| R1 | 300 DPI by default, because 0.3 pt pens need it. 200 DPI is allowed when the thinnest pen is 0.5 pt or more. Never below 150 DPI |
| R2 | Anti-aliasing on (supersample 2 or more), or an adaptive threshold. Never a fixed 128 threshold on grey or coloured ink: Windows.Data.Pdf renders colour |
| R3 | Honour each fill operator as written: `f*` is even-odd, `f` is nonzero |
| R4 | A helper bitmap is a region crop of at most 2048 × 2048 and 4,194,304 pixels. A full page at 300 DPI (1855 × 2475) is too large |
| R5 | Origin and scale error of 0.5 px or less |
| R6 | E3 criterion 2: IoU of 0.97 or more against Windows.Data.Pdf at 300 DPI |

**Synthetic cross-check** (`crossCheckRaster.ts`, against `renderPage` at `34d64f4`):
- all 9 black-ink regions pass;
- the lowest passing resolution is 300 DPI for the 0.3 pt pen region and 150 DPI for the other eight;
- every origin is exact.

## 6. Acceptance (synthetic; Agent 1 runs it and records no notebook content)

```
node benchmarks/agent8/windows/e3bAcceptance.ts requests > e3b-requests.jsonl
node benchmarks/agent8/windows/e3bAcceptance.ts check record.json
node benchmarks/agent8/vector/crossCheckReconstruction.ts <tree>/src/extraction
node benchmarks/agent8/raster/crossCheckRaster.ts <tree>/src/extraction
```

| Step | What it gives or checks |
|---|---|
| `requests` | 9 synthetic requests: the 8 `INK_CASES` plus a crossed-out "LOCK AI". Agent 2's own `requestProblem` accepts all 9 at `9f8e9a2` |
| `record.json` | Holds `exchanges` (`caseId`, `request`, `response`, `networkConnections`, `usedAfterDeadline`), optionally `pages` (`NotebookPage`), and `inkRuns` (raw API runs, WINDOWS-HANDWRITING-READINESS §3) |
| `check` | Exit 0 means no violations of H1 to H5 (for H4, late use only) or C1 |

**Pass rule:**
- **Zero violations.**
- Synthetic top-1 and top-k values are recorded, never thresholded, and never a handwriting claim.
- E3 criterion 5 (CER ≤ 10 %) remains Agent 1's target.

**Stand-ins are not a specification for confidence.** Agent 5's §7 stand-in helper returns 0.95 and 0.97, and kind `'math'` for the question. Those are stand-in values. A helper that copies them fails `check`.

## 7. Consequence for the first workflow: an owner decision

Under H1, Windows ink alone never activates ANSWER, because 0.5 is below 0.9. Every question it reads is uncertain (below 0.6), so Agent 2 replies with a clarification. This is intended: recognition must not authorize anything on an invented number.

The owner chooses one of:
- **(A, recommended, fastest) Owner confirmation on the PC.** The bridge shows the command and the question as read. The owner confirms or corrects them, and only then does the AI run. The confirmation must cover the question text, not only the command.
- **(B) An owner-authorized calibration session** (REAL-HANDWRITING-EVALUATION-PLAN). Afterwards, Agent 2's per-recognizer calibration map (`calibrate`) may map 0.5 to calibrated values.

**Lowering a threshold is not an option** (standing rule).

**Either way, the plausible-lock hold must exist first.** This is LOCK-UNRESOLVED-PROPOSAL, with D-1 for crossed-out locks. At `9f8e9a2`, a LOCK AI read below 0.9, struck (`'decorated'`) or in a non-text block is only logged as a rejection (`engine.ts` lines 268–269). A handwritten lock would therefore not take effect.

# Recognition architecture and offline helper protocol (Agent 2, P1c, sections A and B)

Status: infrastructure only. Region classification, routing, merging, conflict handling and
the helper message protocol are implemented and tested **with mock recognizers and synthetic
strokes**. No recognition model was downloaded, installed or run. **No handwriting-recognition
accuracy is claimed.** Accuracy must come from the physical benchmark
(BENCHMARK-METHODOLOGY.md) run by Agent 1 on the owner's PC.

## 1. Pipeline

```
NotebookPage.strokes
  → classifyRegions   (regions.ts: writing | math | table | graph | diagram | struck, columns, reading order)
  → selectRecognizers (by declared regionKinds, local only, priority, ≤ 3 per region)
  → RegionRecognizer.recognizeRegion   (per-region timeout, total deadline, cancellation)
  → mergeCandidates   (normalize, agree, conflict, keep all originals)
  → ProviderBlocks → recognizePage (existing strict validation: keys, sizes, page bounds, cleaning)
```

`createEnsembleRecognizer` is an ordinary `RecognitionProvider`, so the answer flow, the
activation engine and the baseline use it unchanged. `recognizeDetailed` also returns, per
region:
- every original candidate;
- the chosen reading and the alternatives;
- the conflict flag and the failures.

### Region classification (geometry only, heuristic)
| Kind | Cue |
|---|---|
| table | ≥ 2 horizontal and ≥ 2 vertical straight rules (> 80 px), no curves. Reports rows and columns. |
| graph | Two rules meeting at a corner (axes), plus a curve, labels or oblique strokes. |
| diagram | Other long strokes (curves over 250 px, clusters of rules). |
| struck | A horizontal rule through the middle band of a line segment, covering ≥ 60 % of it. |
| math | A stacked fraction (a short bar with writing above and below) or an `=` pair of short bars. |
| writing | Everything else, split into segments at gaps over 100 px. |

Columns come from empty vertical gutters (≥ 64 px). Full-width items such as titles split the
page into sections. Reading order: section, then column, then top to bottom. Limits: 20,000
strokes, 500,000 points, 400 regions. Exceeding any limit fails the page (never a partial result).

Reading order applies to the regions only. Inside a region the strokes keep the page's order,
which for native strokes is the order they were written (#6 I9-R1): an online recognizer gets
a late stroke (a t-cross, a dot, a correction) last, never re-sorted by position. Each stroke
keeps its points in pen order.

Limit: the page's order is passed on as it is. Native `.rm` strokes carry the writing order (E3e,
still to be verified on a real file). The PDF export lists strokes newest first (Agent 1 E3c-R),
so a page built from it reaches the helper newest first unless its producer reorders the strokes.
Before #6, the strokes were sorted by left edge, so the helper got the same order whatever the
export order. That also discarded the writing order of native strokes.

### Merging and conflicts
- Readings are compared after normalization:
  - maths: `×`, `\times`, `\cdot` and `·` are treated alike, as are minus signs; spacing and
    braces are ignored;
  - text: case and spacing are ignored;
  - readings at least 0.9 similar (bounded Levenshtein) count as the same.
- Each extra agreeing recognizer raises confidence by a quarter of the remaining gap (capped
  at 0.99).
- Two different readings within 0.15 confidence of each other are a **conflict**. The chosen
  reading is capped at 0.5, below the 0.6 low-confidence threshold. Context analysis then
  treats it as material uncertainty, so the student gets the single clarification, not a
  guessed answer.
- A writing or maths region with no usable reading becomes `[unreadable]` at confidence 0. It
  is never dropped (a dropped region could hide a command or a value). A structure without a
  capable recognizer becomes `[table]`, `[graph]` or `[diagram]`.
- Struck regions are emitted as `~~text~~`. Context analysis removes them (proposal P-10,
  "Recognition confidence and alternatives", would make this a `struck` flag).

### Supported content (infrastructure)
| Content | Status |
|---|---|
| Handwritten English | Routed to `writing` recognizers. |
| Maths, scientific notation, super/subscripts, fractions, equations, Greek, units | Routed to `math` recognizers, which emit LaTeX. Fractions and `=` are detection cues only. |
| Biology terminology | `writing` recognizers. Context analysis and subject routing use the terms. |
| Mixed text and maths | Separate regions per segment. |
| Diagrams, graphs, tables | Structural regions; a vision-language model describes structure only. |
| Multi-column notes | Gutter detection and reading order. |
| Crossed-out text | `struck` regions. |
| Uncertainty and conflicts | Confidence caps, `[unreadable]`, `needsClarification`. |

## 2. Offline helper protocol (`src/recognition/helper/`)

**Roles.** Agent 2 defines and validates the messages: `protocol.ts` and `models.ts`. Agent 1
owns everything that runs:
- starting the helper process;
- the transport (`HelperTransport.exchange`);
- isolation and limits;
- model files.

Agent 2's modules contain no subprocess, filesystem or network code.

### Transport
- **Process.** One local helper process (for example Python) per model family. Agent 1 starts
  it on first use and stops it after 5 minutes idle, after an error, or on demand
  (`unload`, which the process lifecycle covers).
- **Messages.** stdin/stdout: one JSON request line, then one JSON response line.
- **Errors.** stderr is diagnostics only and is never parsed or forwarded (it may echo content).

### Request (`HelperRequest`, version 1)
```json
{"v":1,"id":"req-17","task":"recognize","model":"texteller","regionKind":"math","language":"en",
 "input":{"kind":"bitmap","width":312,"height":96,"encoding":"gray8-base64","data":"..."},
 "limits":{"timeoutMs":15000,"maxCandidates":3,"maxContentChars":2000}}
```
- `input` is either `bitmap` (8-bit grayscale, row-major, 255 = paper, base64) or `strokes`
  (region-relative `[x, y]` points; strokes in the page's order, points in pen order).
- Validation (`requestProblem`, `encodeRequest`) checks:
  - exact keys and the id format;
  - a known model and region kind;
  - image ≤ 2048 × 2048 and ≤ 4,194,304 pixels, with the decoded length equal to
    width × height;
  - ≤ 5,000 strokes and ≤ 200,000 finite points;
  - timeout 1–60 s;
  - request line ≤ 8 MiB.

### Response (`HelperResponse`)
```json
{"v":1,"id":"req-17","status":"ok","candidates":[{"content":"x = 3","kind":"math","confidence":0.82}],"usage":{"ms":410,"peakMemoryMb":900,"device":"gpu"}}
{"v":1,"id":"req-17","status":"error","error":{"code":"out-of-memory","retryable":false}}
```
- `parseResponse` is strict. It rejects:
  - unknown or missing keys;
  - an id mismatch;
  - more than the requested number of candidates;
  - content longer than the limit;
  - confidence outside 0–1;
  - unknown error codes;
  - any line over 256 KiB.
- Error codes: `bad-request`, `too-large`, `unsupported-input`, `model-missing`,
  `model-load-failed`, `out-of-memory`, `timeout`, `cancelled`, `internal`.
- A helper error fails that region only. The ensemble records it, and the region falls back
  to other recognizers or `[unreadable]`.

### Runtime requirements for Agent 1
| Topic | Requirement |
|---|---|
| Model location | A fixed, owner-approved local directory. The helper never downloads. Missing files → `model-missing`. |
| Startup | Lazy, on first request. Report load time. Load failure → `model-load-failed`, and no retry in a loop. |
| Timeout | Per request `limits.timeoutMs` (default 15 s). Agent 1 also enforces a hard kill. |
| Cancellation | When the signal aborts, the transport stops waiting. The helper is killed if it does not answer within 2 s. |
| Offline | Network access blocked at the OS or firewall level for the helper process (not just by configuration). |
| Filesystem | Read-only model directory. No other paths. Temporary files are off by default. |
| Memory | Peak RSS cap (suggested 3 GB on the 8 GB machine). Over the cap → kill, then `out-of-memory`. |
| CPU/GPU | `device` per descriptor: GPU preferred for image models (4 GB VRAM), with CPU fallback configurable. One model resident at a time. |
| Unloading | After 5 minutes idle, on lock, on exam lock, and on any error. |
| Concurrency | One request at a time per helper (the answer-flow mutex already serialises). |

### Model descriptors (`MODEL_DESCRIPTORS`)
| id | Input | Regions | Notes |
|---|---|---|---|
| `trocr-handwritten` | bitmap (line crop) | writing | English, line-level. |
| `texteller` | bitmap | math | Emits LaTeX. |
| `stroke-native` | strokes | writing, math | Online recognizer; model to be chosen. |
| `local-vlm` | bitmap | diagram, graph, table | Structure descriptions only. Values need confirmation. |

Disk size, peak memory and latency are deliberately `null` until Agent 1 measures them.
Adding any of these models needs an approved dependency proposal (none is requested in P1c).

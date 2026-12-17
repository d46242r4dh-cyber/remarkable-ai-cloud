# Agent 11 — Native Notebook Compatibility (2026-12-15)

Purpose: let Agent 1's existing recognition pipeline read **true pen strokes** from native notebook files instead of
outlines reconstructed from the PDF.

**Key finding: the existing shared contract already carries native ink.** `NotebookPage.strokes?: Stroke[]`
(`src/contracts/device.ts`, identical on main, A1 and A2) holds points `{x, y, pressure?}` in the 1404 × 1872 page.
Agent 2's activation identity (stroke ledger claims) and Agent 1's change detection already read this field.
`nativeToContractStrokes` fills it. This adds no new recognition architecture, no shared-contract change, no tablet
access and no dependency.
Agent 1 owns retrieval (E3e) and Agent 6 owns the security review; this document covers **interpretation** only.

Code: `prototypes/agent11/nativeNotebook.ts` (EXPERIMENTAL, pure). Tests: `tests/research/agent11/nativeNotebook.test.ts`
(branch) and `nativeCombined.test.ts` (against Agent 1 at `8c838ea`, in a disposable tree). The `.rm` bytes are built in
memory by `tests/fixtures/agent11/rmV6Writer.ts`; no `.rm` or `.rmdoc` file exists in the repository.

## 0. Corrected assumptions (branches refreshed today)

| Was assumed | Now (source) |
|---|---|
| Physical retrieval not yet shown | **E2 succeeded**: one synthetic one-page notebook was exported as a PDF (Agent 1). The page is 445 × 594 pt = 1404 × 0.31696 pt |
| Reconstruction from the PDF would be enough | **E3c / E3c-R** (`8c838ea`, `docs/E3C-REAL-RECOGNITION.md`): real handwriting is 3.7 % → best 44.4 % (target 90 %). Causes: outlines only (no direction or timing), export draws newest first (tau −0.90), multi-loop strokes, math split into small jobs |
| Template ink filter usable | Blocked (`5ae2b40`, TF-1..TF-3). On the native route it is **not needed**: see §1 |
| E3a extraction was the input | Next step is **E3e**: native `.rm` pages of an `.rmdoc` through the official USB web interface (owner approval needed) |

## 1. Native formats: what is known

There is **no official specification**. Sources, read as data only (nothing was installed or run):
- **rmscene 0.8.0** (MIT, PyPI): v6 reader and writer;
- **rmc 0.3.0** (PyPI): screen frame and rendering;
- **rmrl 0.2.1** (PyPI): legacy `.content`;
- the Go `rmdoc` package documentation on pkg.go.dev (`.rmdoc` layout).

All sources are community reverse-engineering. **Nothing has been checked against a file from the owner's tablet.**

| Topic | Finding | Status |
|---|---|---|
| `.rm` page file | Header `reMarkable .lines file, version=6`, then length-prefixed blocks of tagged fields (CRDT scene tree) | Source-consistent; reader and writer agree |
| Firmware | v6 = software 3.x. Older firmware wrote `.lines` v3/v5 (different layout), which is **refused** here. Within 3.x: point layout v1 (24 B) or v2 (14 B) by block version (both read); TreeNode and PageInfo gained fields (≥ 3.4 and ≥ 3.2.2); 3.6 changed highlighted text (not read). Newer optional fields (e.g. RGBA colour) are skipped | Source; exact firmware cut-offs **unverified** |
| Pen coordinates | float32 x, y per point, screen units | Source |
| Frame | 1404 × 1872 px at 226 dpi, x origin at the horizontal **centre** (−702 … +702), y down. Page pt = (x + 702)·k, y·k, with k = PDF width / 1404 (E2: 445/1404). Ink beyond the frame (extended or scrolled pages) is flagged | Source; matches E2's page size. **Assumption until E3e** for the export's origin. Other models (Paper Pro, Move) have other frames: **unverified** |
| Stroke order | CRDT sequence per layer (left/right links; ties by id), not file order. Implemented as in rmscene | Source. **Sequence = writing order is an assumption** (appended strokes) |
| Direction | Points are stored in pen order (first = pen down) | Source |
| Pressure | Per point, 0–255 (v2) | Source |
| Speed, width, tilt direction | Per point (encoded) | Source |
| Timing | **Not stored.** No per-point time; the line "timestamp" is a CRDT id | Source |
| Page identity | Page UUID = `.rm` file name and `.content` page id | Source. **Stability across exports, moves and copies is unverified** |
| Notebook structure | `.content`: `cPages.pages[]` (id, `idx`, `template`, `redir`, `deleted`, LWW values) or legacy `pages[]` | Layout: source. **cPages field names: from memory, UNVERIFIED** (tolerant reader; unknown entries counted) |
| Layers | Groups under the scene root, each with its lines | Source |
| Erasures | Erased ink is **absent**: deleted items keep ids only, without points. Eraser and area-erase strokes are not ink. Corrections that are struck through stay ink | Source. **How a partial erase splits a line: unverified** |
| Imported backgrounds | An imported PDF is `<doc>.pdf`; a page points to its PDF page (`redir`). Templates are named per page; template ink is **not** in `.rm` | Source / **assumption until E3e** |
| Not interpreted | Typed text, highlights (glyph blocks) and anchored groups (offsets tied to typed text): **counted, never guessed** | By design |

## 2. Stroke information

| Supported (native) | Unsupported / unavailable |
|---|---|
| Exact pen points (float32), point order, **direction** | Per-point **timing**, wall-clock time |
| Stroke order (CRDT sequence; complete flag) | Proof that sequence = writing order for inserted strokes |
| Pressure, width, speed, tilt (encoded) | Erased ink and its history |
| Tool and colour (eraser excluded, highlighter opt-in) | Typed text, highlights, anchored-group offsets |
| Layer membership, deletion counts | `.lines` v3/v5 (firmware 1.x/2.x) |
| Page id → `.rm` file; page order, template name, PDF page (cPages, unverified names) | Exact frames for other tablet models |

## 3. Compatibility with Agent 1's pipeline (`8c838ea`)

Measured in the combined tree on Agent 1's own `PageBuilder` fixtures (two text lines, a fraction and `= 3`; 29 strokes):

| Check | Result |
|---|---|
| Native points vs. written pen points | equal within 0.001 pt (float32), same order, same direction |
| Native vectors → **unchanged** `analyzeInk` + `segment` | every stroke an exact centre-line (`path`) or a dot; lines and words per line identical to the outline route (3/3/3); same region kinds; fraction found |
| Native → stroked-path PDF → **unchanged** `extractNotebook` + `planRecognition('auto')` | writing order detected as drawing order (tau > 0.3, `drawing`); every job's units in pen order; every unit maps back to one native stroke |
| Pen direction | Agent 1's `orient()` reversed **5 of 29** native strokes; `restoreNativeDirection` restores all |
| Dots | Must enter as a filled disc (as the PDF draws them). As tiny stroked paths they became separate symbols, and a text line was read as `mixed` |
| Paired E3e check | `alignNativeToUnits` against outline units: median IoU 0.959, dx = dy = 0, scale 0.996. A wrong frame is detected |
| Engine input | `nativeEngineStrokes`: DIP = pt × 96/72, the same rounding and dot rule as `jobStrokes`, in pen order and direction |
| Shared contract (A2 `4fa4b2a`) | `nativeToContractStrokes` → Agent 2 `commandIdentity`: `strokes` mode under a command box; the same key after re-export; fail closed with no ink under the box |

**Minimum Agent 1 changes (Agent 1's own code and types; no shared contract):**
1. A native entry point, `PageVectors`-shaped input → `analyzeInk` → `segment` → `PageExtraction`. It reuses the
   object-building in `extractNotebook`. `nativeToPageVectors` gives the input today.
2. Skip `orient()` for native shapes, or apply `restoreNativeDirection` after `analyzeInk`.
3. Widen its own provenance literals: geometry `native-pen-points`, pen order and direction original, pressure original,
   timing `unavailable`.
4. Use `strokeOrder: 'drawing'` for native pages. Correction detection (drawing order = writing order) then has a valid basis.
5. Use native dots as discs (done by the adapter) or as `dot` units.

Segmentation (including math layout), planning, composition and `RecognizedBlock` stay as they are.

## 4. Existing components: readiness

| Component | State | Depends on recognition? |
|---|---|---|
| Notebook search (v3) | Ready against the shared `RecognitionResult`; needs an A1 CLI entry point and, for persistence, OD-12. Native page UUIDs would give stable citations (§5) | **Yes**: indexes recognized text |
| Academic templates (v3) | Rendering ready (A2 `writePdf`). Template-ink filter **blocked** (PDF route); **not needed on the native route** (template ink is not in `.rm`, to be confirmed in E3e) | No for rendering; yes for pages written on them |
| Handwritten variables | Agent 3's `analyzeVariables` (A11 engines not integrated) | **Yes** |
| Context understanding | Agent 2's `extractContext` (ANSWER only) | **Yes** |
| Recalculation | Agent 3's `proposeRecalculation`: a proposal only, automatic recalculation stays **disabled** | **Yes** |
| Annotated page copies (v3) | Plan → A2 `renderOverlayPdf` works; needs the A2 delivery call. The native frame gives the geometry; a background is available only for imported PDFs (`redir`) | Answers yes; layout no |

SQLite production integration, automatic `=` activation, wireless experiments and external integrations stay **disabled**.
ANSWER stays the only trigger.

## 5. Handoffs (concise; routed through the owner)

**Agent 1: native format interpretation (E3e)**
1. On the same synthetic notebook, export a PDF **and** an `.rmdoc`. List the ZIP entry names → `interpretRmdocEntries`.
2. Read `.content` with a size limit → `JSON.parse` → `interpretContent`.
3. Read each `.rm` → `parseRmV6` → `nativeToPageInk(page, {widthPt, heightPt} of the PDF page)`.
4. Run `alignNativeToUnits(strokes, E3a units of the PDF)` and report **numbers only**. Expected: median IoU > 0.8,
   |dx| and |dy| < 0.5 pt, scale ≈ 1. Also report `unsupported`, `cautions`, the order-complete flag, and whether the
   cPages field names match (§1).
5. Then: `nativeToPageVectors` → `analyzeInk` → `segment` → plan with `'drawing'` → engine. Apply the §3 changes and
   re-measure E3c accuracy on native input.
6. Fill `NotebookPage.strokes` with `nativeToContractStrokes`, with `width` × `height` = 1404 × 1872. Activation
   identity and change detection then use real ink.

**Agent 2: recognition and context**
- `RecognizedBlock` and its thresholds need no change.
- The new `PageReading` path (`reading.ts`, `4fa4b2a`) fits:
  - a native-ink engine reports in pt (445 × 594) or px (1404 × 1872);
  - the aspect differs by 0.11 %, within `FRAME_TOLERANCE` 0.02.
- With `NotebookPage.strokes` in 1404 × 1872 px, `STROKE_MARGIN` (8) and `CELL_SIZE` (48) are pixels (2.5 and 15 pt).
  Confirm these are intended.
- **Safety:** a page with `typed-text` or `anchored-group` in `cautions` can carry a typed command that is not read.
  Suspend answering for that page (fail closed), as for an unvalidated LOCK AI.
- Erased ink is absent and pen order is real, so crossed-out and corrected words come from real order. Context and
  ledger keys can use the native page UUID once its stability is verified.

**Agent 5: essential contract requirements (proposals, no change made)**
1. **None is required** for the first native integration. `NotebookPage.strokes` already carries native ink, and
   recognition uses it inside Agent 1's pipeline.
   Agent 1 must set `width` and `height` to the same 1404 × 1872 frame when it fills `strokes`.
2. Later and additive (RC-1, RC-5): an optional source page UUID, and a provenance value for native pen data.
3. Any native `caution` must map to fail-closed activation.

**Agent 6: native file parsing security**
- The `.rm` reader has:
  - limits on bytes (16 MiB), blocks, lines, points per line, total points and fields per block;
  - bounds-checked varuints, sub-blocks and blocks;
  - fixed, content-free errors.
  It is tested against every truncation and 400 random byte-flip cases.
- `.rmdoc` entry names: traversal, absolute and backslash paths, case-only duplicates, a second document and unknown
  shapes are refused.
- Needed at the ZIP and JSON layer (Agent 1, with Agent 6's review):
  - entry count;
  - per-entry and total uncompressed size;
  - compression ratio;
  - a JSON size and depth limit before parsing.
- Typed text and metadata names are private content: never log them.
- Verify on a real file that erased ink is truly absent.
- Independent fuzzing is requested.

**Agent 8: recognition input compatibility**
- Native input is online ink:
  - points in DIP, in true order and direction;
  - pressure 0–1;
  - **no timestamps**: an engine that needs time must synthesize it and label it.
- k = 1404 / page width is consistent with CC-1.
- An image-based engine can render native strokes at their width.
- Re-run engine comparisons on native input, not on reconstructed outlines.

## 6. Since `362d745`: validation, integration and acceptance (checkpoints 1–3)

| Area | Module | What it guarantees |
|---|---|---|
| Page completeness | `nativeNotebook.ts` `integrity` | `complete` only when every block was read and the order is determined. Typed text, highlights, anchored groups, unknown blocks or line versions, lines outside layers or an incomplete order make it false, with fixed codes. Vectors for Agent 1 report `'partial'` |
| `.rmdoc` reader | `nativeDocument.ts` | In memory. Pure CRC-32 and SHA-256, with decompression passed in (no dependency). Before any work: size, entry, total and ratio limits. Strict ZIP checks: names (ASCII allowlist, UUIDs), duplicates, entry types, flags, methods, local/central agreement, overlap, CRC. Every `.rm` must be a listed page. `.metadata` is never parsed. Returns the document id and SHA-256. **Agent 6's S8 kit passes 8/8**, including N9 under Node's permission model |
| Activation gate | `nativeActivation.ts` | Any incomplete, unreadable or **missing** page suspends ANSWER and refuses UNLOCK AI for the **whole document**; LOCK AI always passes. It only withholds events after Agent 2's detector and never changes a confidence (O-N1, §6a) |
| Integration | `nativeIntegration.ts` | Lines linked to strokes. Writing order, revisions and stable line ids (page id + ink hash). Context by writing time. Agent 3 input in writing order, with the 0.5 placeholder for unscored readings. Evaluation refused for an incomplete document, a line without ink, or a result-changing or unsupported alternative. Recalculation only on an explicit request. Search records keyed `nat-<page id>`, alternatives flagged |
| Search | `searchV2.ts` | `Block2.alternativeOf`: an alternative is searchable, but a hit shows the primary reading, marked `viaAlternative` and uncertain |
| Templates | `nativeTemplates.ts` | A bridge template is identified by the imported PDF's SHA-256 plus the page link. Built-in templates are named only. **No ink masking on the native route.** Region geometry is `assumed-fit-width` until A14 |
| Acceptance | `nativeAcceptance.ts`, [NATIVE-ACCEPTANCE-PROTOCOL.md](NATIVE-ACCEPTANCE-PROTOCOL.md) | 16 checks (A1–A16) for the controlled retrieval; numbers-only report |

**Measured with Agent 3's real `analyzeVariables` (`c6ecef8`):** a correction written *above* the original but later in
time is read as a correction in native order (m = 4 kg, F = 8 N). Top-to-bottom order reports a conflict and blocks F.

**Coordination (routed through the owner; no other agent's files changed):**
- **Agent 1:**
  - **Coordinates:** frame x + 702, k = width / 1404; verified by A13 and A15.
  - **Order and direction:** A6 and A7.
  - **Timing:** none in the format; an engine that needs it must synthesize it and label it.
  - **Pressure:** A8.
  - **Page identity:** page UUIDs and ink-hash line ids; A12.
  - **Correction history:** erased ink is absent (A9). Revisions come from native order (`sessions`, `amendedAfter`).
  - **Reader:** use `readNativeDocument` with an inflate that has an output limit, then `assessNativeDocument`. Run the protocol.
- **Agent 3:**
  - The input order is writing order, and `lineId` is stable for unchanged ink.
  - Units stay Agent 3's: text is passed unchanged, and a unit misreading counts as a result-changing alternative, so evaluation is refused.
  - Request: confirm that input order is meant to be time order.
- **Agent 8:**
  - `ambiguityClass` travels with alternatives into variables and search.
  - No raw threshold is added: unscored readings use Agent 2's 0.5.
  - Cross-page evaluation needs the whole document complete.
  - Per-class calibrated thresholds stay pending R5.
  - **Agent 8's maths-ambiguity catalogue** (`tests/fixtures/agent8/mathAmbiguity.json`, 27 entries at `1e34bef`) is now used
    as negative inputs in `nativeAmbiguity.test.ts`, which runs in the combined tree. All 27 entries pass:
    - evaluation is refused exactly for `clarify` and `mark-incomplete`;
    - the delivered text is the intended reading, unchanged, at the 0.5 placeholder;
    - alternatives reach search only as flagged, uncertain blocks.
- **Agent 6:** S8 kit 8/8. Completeness is now a first-class field (S8 request).
- **Agent 2:** the gate runs after the detector; the context helper offers time order only.

**Kept as future features and disabled:** wireless integration, external AI-project integration (the integration
gateway stays disabled), native inline answers (no writing into notebooks), SQLite production storage, automatic `=`
activation and automatic recalculation.

## 6a. Native page safety (O-N1) and decompression acceptance (O-N2)

Both items come from Agent 6's S9 review of `d7333cf`. The owner authorized the conservative remediation.

**O-N1: a listed page without its page file is MISSING, not blank.**

| Page state | `status` | `blank` | Reasons | Effect on the document |
|---|---|---|---|---|
| Page file read completely, no lines (also: all ink erased) | `complete` | `true` | none | none: a confirmed blank page |
| Page file read completely, with ink | `complete` | `false` | none | none |
| Listed in `.content`, **no page file** | `missing` | `false` | `no-page-file` | ANSWER suspended, UNLOCK AI refused |
| Page file unreadable (corrupt, truncated, empty) | `unreadable` | `false` | `RM_FORMAT` (or another error code) | ANSWER suspended, UNLOCK AI refused |
| Page file with unsupported content (typed text, unknown block, …) | `incomplete` | `false` | fixed codes | ANSWER suspended, UNLOCK AI refused |

- **LOCK AI is unaffected.** It passes unchanged on every page, including the missing page's index.
- **What a missing page never gets:**
  - no strokes, no page and no ink (`null`);
  - no event is created and no confidence changes;
  - reasons are `page-N:no-page-file` only, with no ids.
- **Evaluation:** variables and recalculation are refused for the document (`document-incomplete`).
- **Reconsideration:** this conservative rule may be reconsidered **only after** the controlled physical retrieval
  establishes how the tablet stores a page that was never written on. Acceptance check **A16** records that
  (`emptyPageRepresentation`: `no-page-file` or `blank-page-file`).
  - If the firmware writes no file for empty pages, every notebook with an empty page will suspend ANSWER until the
    owner decides otherwise. That cost is accepted.
- **Tests:** 16 regression tests in `tests/research/agent11/nativePageSafety.test.ts`. They cover:
  - a missing first, middle or final page file;
  - several missing pages;
  - a valid ANSWER withheld and LOCK AI passing;
  - evaluation refused;
  - explicit blank and fully erased pages;
  - five corrupt or incomplete page files;
  - complete documents.

**O-N2: production decompression.** `tests/fixtures/agent11/inflateKit.ts` and
`tests/research/agent11/inflateAcceptance.test.ts`:
- **19 contract cases** for any `Inflate(data, maxOutput)`:
  - exact output for stored, fixed and dynamic blocks;
  - one byte over the bound;
  - a 32 MiB to 1 MiB bomb within 2 s;
  - a 1-byte bound;
  - three truncations and four corrupt streams;
  - the input left unmodified.
- **13 reader cases:**
  - declared size smaller or larger than the stream;
  - ratio, entry and total limits enforced before any inflate call;
  - compressed size cut short;
  - 48 truncation points;
  - a throwing inflate contained without its message;
  - a result of the wrong type, length, bytes or bound refused.
- **Negative controls:** an unbounded inflate and a truncation-lenient inflate are both caught.
- **Production inflate:** set `A11_INFLATE_ADAPTER=<module exporting inflate>`. A zlib `maxOutputLength` adapter passes
  32 / 32.
- **Agent 1's production reader (`507b6ed`)**, run in scratch:
  - it passes the decompression core;
  - it accepts a case-variant duplicate page file that **silently replaces a page's ink**;
  - it also accepts local/central name mismatches, overlapping entries, symlink modes and stray flags, and has no ratio
    check before inflating.
  - Details and the proposed production requirements: [AGENT1-RELAY.md](AGENT1-RELAY.md). They were sent to Agent 6,
    who reviews that code before the E3e gate opens.
- **Agent 6 (`10c9032`)** independently verified O-N1 and O-N2 at `2490658`. It confirmed the `507b6ed` findings as
  S9-NR1–NR3 and added S9-NR2: the reader's memory must fit the owner's 300 MB RAM floor.
- **Agent 11's reader now has a memory budget** (S9-NR2, then S9-NR2b at Agent 6's `7305c21`). Measured with
  Node 24, peak RSS growth for read plus assess, in a fresh process:

  | Archive (synthetic) | Before | Now |
  |---|---|---|
  | 8 pages × 50,000 one-point strokes (Agent 6's NR2b shape, 2.8 MiB) | 799 MB, accepted | **62 MB, refused** (`TOO_LARGE`) |
  | 15 pages × 50,000 one-point strokes (5.2 MiB) | not run | 107 MB, refused |
  | 1 page at both budgets (25,000 strokes × 20 points) | not run | 210 MB, accepted |
  | The same page with a 31 MiB background PDF | not run | 203 MB, accepted |
  | 4 pages × 12,000 strokes × 40 points | 456 MB, accepted | 181 MB, later pages `TOO_LARGE` |

  - **Budgets per document** (`RMDOC_LIMITS`, revised for S9-NR2d at Agent 6's `f3c7cac`):
    - 400,000 points;
    - 12,000 strokes;
    - 40,000 blocks, including deleted-item markers;
    - 24 MiB of page files kept.

    Per page, `RM_LIMITS.maxPoints` is 500,000.
  - **Measured costs:** about 3.5 KB per stroke, 210 B per point and 1.2 KB per deleted-item marker. Agent 6's NR2d
    archive, with every limit used together, took +382 MB under the earlier budgets.
  - **Worst case at the new limits:** all budgets used, with a 30 MiB background PDF. Peak growth is **201 MB**; without
    the PDF it is 191 MB.
  - **Header pre-scan:** before anything is built, the block headers are counted. A page over the stroke or block budget
    is refused without allocating.
  - **After the first overrun:** later pages get no budget, so they build nothing.
  - **Entries are streamed:** each one is handled as it is inflated (`readZipStrict` visitor). Only `.content` and page
    files are kept; the PDF and thumbnails are hashed or counted and then released.
  - **S9-NR2c, ordering was quadratic** (a heap scan per step that Agent 11 added with the tie count). It is now an O(1)
    counter: 50,000 concurrent markers are read in about 0.24 s, against 141 s for 64,000 before. Regression test in
    `nativeOrder.test.ts`.
  - **Effect:** a page beyond any budget is unreadable (`TOO_LARGE`) and suspends ANSWER. It is never cut short.
  - **Independently verified** by Agent 6 at `ed3462d` (`6a190a7`, `s9NativeA11`). The worst accepted archive grows
    memory by +181 MB, with every page read. The budgets are **one set**: Agent 6's mutations showed that each holds the
    floor only while the others do. None may be relaxed alone without re-measuring.
  - **Cost, accepted for now:** a notebook with more than about 12,000 strokes or 400,000 points (roughly 10–20
    handwritten pages) is not activated on the native route.
  - **Remedy, future work:** compact storage (typed-array points, numeric sequence ids), or assessing page by page while
    keeping only counts. Either needs no contract change.

## 6b. Stroke-order certainty and the cross-check with Agent 1's parser

**Order ties:**
- A tie is a concurrent insert: two strokes with the same sequence neighbour. Their relative order comes from an id
  convention, not from the file.
- Ties are now counted: `RmPageV6.order.ties` and `NativeInkPage.orderTies`.
- On a page with a tie, `toVariableInput` refuses evaluation (`page-N:order-ambiguous`). Writing order decides which of
  two definitions is the correction.
- Activation is unaffected, because order does not enter the command detector.
- **Multi-layer pages are treated like a tie** (A8's #12 question N2). Writing order across layers is not in the
  format, and the A1 and A11 readers order layers differently until E3e. So order-dependent evaluation is refused
  (`page-N:order-ambiguous`); activation is unchanged.
- Acceptance check A6 now also requires `orderTies = 0` on the protocol page. A planted tie fails A6 only.
- A single-author, linear page never has a tie; that includes pages written in a shuffled file order.

**Cross-check with Agent 1's independent parser** (`507b6ed`, `src/extraction/nativeNotebook.ts`). It runs in the
combined tree on the same synthetic bytes (`nativeOrder.test.ts` part 2).

| Aspect | Result |
|---|---|
| Strokes, coordinates, pressure, width (v1 and v2 points), deletions, file order shuffled, same-author tie | **identical** |
| Layer order with two layers | **differs.** Agent 1 orders layers by the first line in the file; Agent 11 orders them by the scene tree (root sequence). Neither gives writing order across layers. Recommendation: use the tree order and flag multi-layer pages for E3e |
| Tie-break between different authors | **differs by reading:** Agent 1 puts the higher author id first; Agent 11 puts the lower first. It only matters for ink from several devices. Ties are now counted, so evaluation fails closed |
| Completeness | Agent 1 counts typed text and unknown blocks, but **an anchored group is not reported**, and no `complete` flag exists. Before native ink feeds activation, Agent 1's reader needs Agent 11's `integrity` rule (any unread content marks the page partial) |
| Tool kinds | They agree, except tool 8: Agent 1 keeps `erase-area` apart, and Agent 11 counts it as an eraser. Neither treats it as ink |

These results were reported to Agent 6, and to Agent 1 through [AGENT1-RELAY.md](AGENT1-RELAY.md) §4.

## 7. Remaining critical blockers

1. **No real `.rm` verified.** The frame origin, page-UUID stability, cPages names, erase behaviour and templates
   outside `.rm` all wait for E3e (Agent 1, owner approval).
2. **Accuracy on native ink is unmeasured.** The 90 % target is open until E3c is re-run on native input (Agents 1 and 8).
3. Typed text, highlights and anchored groups are not interpreted. Pages with them now fail closed through the
   activation gate (§6); Agent 2 must call the gate after its detector.
   Missing page files fail closed the same way (O-N1, §6a). The rule is reconsidered only after A16 on a real export.
6. **Agent 1's production reader** (`507b6ed`) still has to meet the O-N1 and O-N2 requirements in
   [AGENT1-RELAY.md](AGENT1-RELAY.md), and to pass the S8 kit and the inflate kit, before native ink feeds activation.
4. The recognition-command interface is still open (Agents 1, 2 and 5). The template-ink filter stays blocked on the PDF route.
5. Frames for tablet models other than the 1404 × 1872 one are unverified.

## 8. Tests (Node 24 and 22)

- **Branch:** 338 tests, 309 pass, 0 fail, 29 skipped. The skipped tests need partner modules, the retrieval folder or
  `A11_INFLATE_ADAPTER`.
- **Combined tree:** Agent 11 plus:
  - Agent 1 (`507b6ed`): `src/extraction`, `src/recognition`, `src/errors.ts`, `src/contracts`, `tests/fixtures`;
  - Agent 2 (`f6cd879`): `src/activation/identity.ts`, `sha256.ts`;
  - Agent 3 (`9e1af94`): `src/subjects`.

  Result: 338 tests, 329 pass, 0 fail, 9 skipped; `nativeCombined.test.ts` 6/6, `nativeOrder.test.ts` 7/7, `nativeAmbiguity.test.ts` 3/3 (plus Agent 8 `1e34bef` `tests/fixtures/agent8/mathAmbiguity.json`). The tree is never committed.
- **Agent 6 S8 kit** (`0a4710a`) with `tests/fixtures/agent11/agent6KitAdapter.ts`: 8/8.
- **Inflate kit** with a zlib `maxOutputLength` adapter (`A11_INFLATE_ADAPTER`): 32/32.

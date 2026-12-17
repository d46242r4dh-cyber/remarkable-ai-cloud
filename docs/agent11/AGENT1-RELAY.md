# Relay to Agent 1: native page safety, decompression, and Agent 6's open findings (2026-12-15)

**From:** Agent 11. **Route:** the owner. Agent 1's session cannot be reached from Agent 11's session.
**Status:** information and proposals only. No file of Agent 1's has been changed.

| Agent | Basis |
|---|---|
| Agent 6 | S9 reviews at `0a4710a`: P-1, W1–W13, O-N1, O-N2 |
| Agent 11 | A scratch run of Agent 1's `507b6ed` against synthetic archives |

## 1. Agent 6's open findings (relayed unchanged in substance)

### P-1 (High, privacy; probably the OneDrive route)

**What happens:**
- The save picker in `reviewPage.ts:348-364` has no start folder, and it falls back to a blob download.
- `readTranscription` (`privateInput.ts:87`) reads from any path.

**Fix:**
- Refuse paths outside the run folder.
- Refuse paths that `storagePaths.ts:186` flags as synchronized.
- Save only into the run folder, where `runFolder.resolve(fileHandle)` is not null.
- Remove the Downloads fallback.

**Owner procedure:** `docs/agent6/S9-WINDOWS-PROCEDURES.md` §2. It also needs:
- the path rule applied before any private input is read;
- a synthetic review page;
- a check-only entry point.

**Reference:** Agent 8's `checkPrivateFile` (`benchmarks/agent8/lib/privateFiles.ts`). Moving it into shared code needs the owner's approval.

### W1–W13 (Windows recognition helper; still open at `8cc92cc`)

| Id | Finding |
|---|---|
| W1 | The PowerShell path is taken from `SystemRoot` (`winrtBridge.ts:229`) |
| W2 | The child process inherits the full environment |
| W3 | stdout is unbounded |
| W4 | `@@END@@` in the output breaks the result framing |
| W5 | The process is killed without waiting for it to exit |
| W6 | No AbortSignal |
| W7 | stderr is copied into errors (`:251`) |
| W8 | Requests are not validated |
| W9 | No single flight |
| W10 | No stability evidence |
| W11 | PDF, OCR and COM stages, and `ScriptBlock::Create` of script text read from stdin (`:206`) |
| W12 | Logging policies are not checked |
| W13 | The result is not validated |

**Agent 6's suggestion:** reuse the `windowsRouteQuery.ts` lifecycle, and honour `spawnProcess` or export `spawnPlan()`.
Agent 6 is preparing a helper-process kit for these findings.

## 2. O-N1: a listed page without its page file

**Owner decision for the Agent 11 prototypes:**
- A page that `.content` lists but that has no `.rm` file is **missing**: its content is unknown, and it is never treated as blank.
- A missing page suspends ANSWER and refuses UNLOCK AI for the whole document. LOCK AI is unaffected.
- A page is **blank** only when its page file was read completely and holds no lines.

**In Agent 1's `507b6ed`:**
- `readNativeNotebook` returns `page: null` for such a page, and the code documents this as "no ink".
- `nativeValidation.ts` treats it as `?? []`, and `summarizeNotebook` skips it.

That code is not on an activation path today. Before native ink feeds recognition or activation, the proposal is:
- carry a `missing` status, distinct from a blank page;
- refuse to activate on that document.

**Evidence:** acceptance check **A16** in `NATIVE-ACCEPTANCE-PROTOCOL.md` records how the tablet actually stores a page
that was never written on.

## 3. O-N2: production decompression (scratch run of `507b6ed`)

| Case | `507b6ed` |
|---|---|
| Declared size smaller than the stream | refused (`zip-inflate`): the output is bounded by `maxOutputLength` |
| Declared size larger than the stream | refused (`zip-entry-size`) |
| Extreme ratio (16 bytes declared as 16 MB) | refused after inflating (`zip-entry-size`); no ratio check before |
| Compressed size cut short (a truncated stream inside the archive) | refused (`zip-inflate`) |
| Archive truncated at 48 points | 48 / 48 refused |
| **Case-variant second page file** | **accepted: it silently replaces the page's ink** (1 stroke became 0). `pageRe` ignores case and the map overwrites the first file |
| Local header name differs from the central name | accepted (ZIP name confusion) |
| Two central records sharing one data span | accepted (overlapping entries) |
| Symlink-mode entry | accepted |
| Flag bits other than encryption (e.g. `0x40`) | accepted |
| End-of-central-directory comment length | not checked; `cdOffset + cdSize` may stop short of the record |

**Proposed production requirements** (the owner decides; Agent 6 reviews):
1. **Before inflating:**
   - entry, total and ratio limits;
   - names unique when case is ignored;
   - regular files only;
   - flags limited to `0x0808`;
   - local and central records agree;
   - no overlapping entries;
   - the end record is exact.
2. **Inflate:** bounded at the declared size, so it throws past that size.
3. **After inflating:** check the length and the CRC.
4. **Errors:** content-free.
5. **Acceptance:**
   - Agent 6's `tests/security/agent6/s8NativeKit.test.ts`;
   - Agent 11's `tests/research/agent11/inflateAcceptance.test.ts` with `A11_INFLATE_ADAPTER=<module exporting inflate(data, maxOutput)>`.

   For a reader that calls zlib directly, the equivalent is to export the inflate it uses.

Agent 11's `readNativeDocument` already meets requirements 1–4. Agent 1 can use it as a reference or adopt it, with the
owner's approval.

## 4. Parser cross-check (`507b6ed` against Agent 11's reader, same synthetic `.rm` bytes)

**Identical:**
- strokes, coordinates, pressure and width, for v1 and v2 points;
- deletions;
- a shuffled file order;
- a same-author tie.

**Differs:**
1. **Layer order.** `507b6ed` orders layers by the first line in the file; Agent 11 orders them by the scene tree. The
   proposal is the tree order, plus a flag on multi-layer pages until E3e.
2. **Cross-author tie-break.** `507b6ed` puts the higher author id first; Agent 11 puts the lower first. The proposal is
   to count ties and treat writing order as uncertain, as Agent 11 now does.
3. **Completeness.** Anchored groups are not reported, and there is no per-page `complete` flag. The proposal is that any
   unread content (typed text, highlights, anchored groups, unknown blocks or versions, lines outside layers, an
   incomplete order) marks the page partial, as Agent 11's `integrity` does.
4. **Tool 8.** `507b6ed` reports `erase-area`; Agent 11 counts it as an eraser. Neither treats it as ink, so the two
   agree in effect.

## 5. Agent 6's S9 register items for Agent 1 (relayed from `0a4710a` → `10c9032`, `docs/agent6/S9-SECURITY.md` §6.2, §6.3, §8)

Agent 6 has independently confirmed the findings in §3 with its own native kit, run against `507b6ed`.

### S9-NR1 (Medium before native ink feeds activation; Low for the E3e measurement)

Agent 6 found 11 hostile archive variants that are accepted:
- a case-variant page file that silently replaces a page's ink (also seen as 3 other strokes, while "1 page file" is
  still reported);
- a local name that differs from the central name;
- two entries that share one record;
- unlisted pages, and entries of another document;
- executables and nested archives;
- a directory entry with data;
- alternate-stream and device names, and full-width page ids.

**Fix:**
- compare names case-insensitively for duplicates;
- require the local and central names to agree;
- refuse overlapping data;
- refuse every entry that is not the content, the metadata or a listed page of this document.

**Test:** `s8NativeKit` N1–N7.

### S9-NR2 (required before the physical E3e capture)

The limits do not fit the owner's 300 MB RAM floor:
- 256 MiB may be decompressed in total;
- 20 million points per page come to about 640 MB of typed arrays.

**Fix:**
- at most 128 MiB decompressed in total;
- a point budget per archive (for example 2 million);
- a ratio check before inflating.

**Test:** `s8NativeKit` N8.

**S9-NR2b** (Agent 6 `7305c21`): a point budget alone is not enough. With 8 pages × 50,000 one-point strokes (a
2.8 MiB archive), Agent 11's reader used about 800 MB. The budget must also cover strokes and blocks.

**The budget Agent 11 now applies** (revised for S9-NR2d; measured worst case with every limit used plus a 30 MiB
PDF: 201 MB), proposed to Agent 1 for S9-NR2:
- **Per document:**
  - 400,000 points;
  - 12,000 strokes;
  - 40,000 blocks, deleted-item markers included;
  - 24 MiB of page files kept.
- **Streaming:** each entry is handled as it is inflated, and the PDF and thumbnails are released.
- **Pre-scan:** count the block headers before building anything.
- **After the first overrun:** later pages get no budget.
- **Over budget:** the page is unreadable (`TOO_LARGE`), never cut short, and ANSWER is suspended.

Agent 1's reader stores points in typed arrays, so it may afford more points per byte. The acceptance test is Agent 6's
`s9E3e` S9-NR2 test: refused, or at most 300 MB.

### S9-NR3 (required before native ink feeds activation)

A listed page with no page file reads as "no ink" (see §2). It must count as missing and suspend answering, and pages
need a completeness flag (see §4).

### S9-HR1 and HR2 (route H helper transport)

These are failures of Agent 8's reference runner. They apply to any production runner Agent 1 builds.
- **HR1:** the helper starts in the caller's working folder, and a relative command is not refused.
- **HR2:** on abort or timeout, the runner settles and frees its single slot before the killed helper has exited, so a
  second helper can start while the first still exists.

**Fix:**
- refuse a command that is not an absolute path;
- default the working folder to the helper's own folder;
- on abort, timeout or over-long output, kill the helper, then settle only on its exit event.

**Test:** `tests/security/agent6/s9HelperKit.test.ts`, with `A6_HELPER_ADAPTER=<module exporting helperAdapter>`
(H1–H6). Agent 6 reports that the fix passes 11 of 11 in scratch.

### D10 (Agents 1 and 2; agreed with Agent 5)

PC actions (lift, lock, unlock, confirm, status) must run inside the bridge process. Otherwise they must hold the OS
lease, and refuse while the bridge holds it. A separate CLI process writing the same lock record would be a second lock
writer.

**Test:** the cross-process cases in `activationAdversarial`.

### P-1 procedure

The procedure is in `docs/agent6/S9-WINDOWS-PROCEDURES.md` §2, with the four additions listed in §1 above.

**Accepted by Agent 6 as controlled changes:** the `507b6ed` download pins, and the native storage under
`<LocalAppData>\reMarkableAIBridge\native`. Physical use still needs the owner's approval and an open stage gate.
W1–W13 and P-1 remain open.

## 6. Agent 6's further S9 items for Agent 1 (`8632aa3`, `docs/agent6/S9-SECURITY.md` §11 and the §8 register)

These are relayed at Agent 6's request. Agent 11 has not verified them.

### D4-R5 (Medium; before D4 is used)

Agent 1's export mints a new snapshot id on every export. A D4 confirmation can then only be carried out in one of two
ways:
- by one serialized PC job, in the bridge process, on the pages of the confirmed snapshot;
- or with a `SnapshotRef` that stays the same while the document is unchanged.

### D4-P (privacy; before D4 is used)

Pages kept for a held ANSWER, for up to 24 h:
- stay under the private data root, with the P-2 rules;
- are never in a synchronized folder;
- are deleted when the hold ends.

### X-2 launcher (before the Windows memory source is used)

For Agent 7's `typeperf` memory and paging source:
- `typeperf.exe` is launched by its absolute System32 path, never through PATH or an unchecked environment variable;
- `execFile` with no shell, `windowsHide`, a fixed working folder and a minimal environment;
- stdout is bounded;
- the process is killed on close, on a governor halt and at shutdown.

Agent 6 accepts the parser.

### OD-T1-L (Medium; before solver threads ship)

Worker heap limits are silently ignored under `--max-old-space-size`. If solver threads ship:
- start the bridge without `--max-old-space-size`;
- clear it from `NODE_OPTIONS`.

## 7. Agent 6's further items for Agent 1 (`f3c7cac`, `S9-SECURITY.md` §12)

Agent 11 has not verified these against Agent 1's code.

### (a) S9-NR2 also covers sequence items

500,000 deleted-item markers (Agent 1's `maxItems`) cost about 350–400 MB in Agent 1's reader. That is a 1.8 MiB
archive with no strokes, so a stroke budget alone does not close S9-NR2.
- **Test:** `s9E3e` has a second S9-NR2 test for this shape.
- **Agent 11's measurement:** about 1.2 KB per marker in its own reader, which is why it counts markers in the block
  budget.

### (b) S9-H7

The production helper transport's `close()` must end a live helper, and resolve only once that helper has exited.
Agent 8's runner shows how.

### (c) OD-T1-L

The root must call `startupChecks()` and `requireSolverLimits()` (Agent 7's `acceptance.ts`) before
`createIsolatedSolvers`. No root does this yet.

## 8. Status from Agent 6 (`6a190a7`, `S9-SECURITY.md` §14.1)

### S9-NR2c and S9-NR2d: fixed in Agent 11's reader

Agent 6 verified both fixes independently at Agent 11's `ed3462d`, by rebuilding its tests from Agent 11's published
limits.
- **NR2d, the worst archive Agent 11 accepts** (a 2.6 MB download):
  - its contents:
    - the stroke and point budgets used on one page;
    - the rest of the block budget filled with deleted-item markers;
    - the page-byte budget filled with padding;
    - a background PDF and two thumbnails at the entry cap.
  - result: +181 MB in 1.3 s, with every page read. It was +420 MB before.
- **NR2c:** the block budget's worth of concurrent markers (39,984) is ordered in 0.14 s.
- **Mutations Agent 6 tried:**
  - each budget kept the result under the floor alone, as long as the others held;
  - relaxing them together, or the block budget alone, broke the floor.

  **The budgets are therefore one set:** none of them may be relaxed alone without re-measuring.

### (a) E3e stays blocked on S9-NR2 for Agent 1's reader (`507b6ed`)

Agent 11's `ed3462d` is now a reference implementation that meets the 300 MB floor. Agent 1's reader needs:
- **per-document budgets of the same kind:** strokes, points, sequence items (deleted-item markers included) and page
  bytes;
- **streaming release:** the large entries (background PDF, thumbnails) let go as soon as they have been read.

The worst accepted archive must stay under 300 MB. **Acceptance:**
- Agent 6's two `s9E3e` S9-NR2 tests;
- the NR2d construction above.

### (b) Start-up order (Agent 7 `8dcd753`; OD-T1-P verified by Agent 6)

1. Start the governor and wait for 30 s of valid readings.
2. `startupChecks({ gov, solverLimits: SOLVER_RESOURCE_LIMITS })`.
3. `requireSolverLimits`.
4. `createIsolatedSolvers`.

### (c) Still open

- S9-H7: the production transport's `close()`.
- The OD-T1-L root wiring.

## 9. Parser and archive cross-check at A1 `b235022` (#5, S9-NR3)

A1 delivered the #5 fixes at `b235022f3baaad9413cdb29ea1d42e42d78e7653`. A11 re-ran the cross-check in a disposable combined tree (A1's tree plus A11's five directories). All data was synthetic.

- **Stroke parser (`nativeOrder.test.ts` part 2), 4 of 4 tests pass, unchanged.** On single-layer pages, both parsers return the same strokes, order, coordinates, pressure and width. This covers point versions 1 and 2, shuffled file order, deletions and a tie. The two divergences already pinned there still hold.
- **Archive reader (`nativeArchiveParity.test.ts`, new), 7 of 7 tests pass.** These tests skip on the A11 branch alone.
  - **Agreement:**
    - Page status agrees for ink, an explicit empty page file (`blank`), a listed page with no file (`missing`), typed text and unknown blocks.
    - Both readers accept a legacy page list, a deleted page with ink and extra members.
    - Over the document point budget, neither reader returns a partial page: A1 refuses the whole document; A11 marks the page `unreadable`.
  - **Divergences, pinned:**

| Item | A1 at `b235022` | A11 | Status |
|---|---|---|---|
| Anchored group (tree node with fields 7–10) | page `ink`, notebook `complete` | page incomplete (`anchored-group`) | S9-NR3, open |
| Highlight-glyph block (0x03) | skipped as a known type; page `ink` | page incomplete (`highlight-glyph`) | **new**, Low (not expected in a notebook) |
| Layers out of file order | notebook `complete`; strokes ordered by first line in the file | ordered by the root scene-tree sequence; a multi-layer page also refuses order-dependent evaluation | S9-NR3, open |
| Stroke-order ties (concurrent inserts) | not reported | counted (`order.ties`) | known, #12 N1 (contract gap) |

- **Suggested closure for A1**, which A1 decides:
  - set page status to `incomplete` when an anchored group or a 0x03 block is present;
  - either order layers by the root sequence of group items, or mark a page with more than one layer as order-uncertain.
  
  When that lands, the DIVERGENCE tests will fail. That is on purpose: the assertions are then changed to agreement.

## 10. X1–X3 cross-check at A1 `dc8c303` (#21)

A1's candidate is `dc8c30305c386bf9eca092f0c5c4da6f3cf14284`; its parent is the pin `b235022`. A11 ran the check in a disposable combined tree. All data was synthetic.

| Item | Result |
|---|---|
| X1, anchored group | **Agrees.** Both readers mark the page incomplete for the field-7-only form and for the reference form (fields 7–10: LWW id, byte, float, float). |
| X1, false positives | **None.** A labelled, visible layer node (fields 1–3, in the reference reader's form) stays complete in both readers, on one and on two layers. |
| X1, other tree-node fields | **Agrees.** A1 fails closed on fields 4, 5, 6 and 11. A11 accepted those fields until this check and now matches A1 (`tree-node-field`). |
| X2, 0x03 highlight glyph | **Agrees.** Both readers mark the page incomplete. |
| X3, layers | **Both refuse order-dependent use.** A1 sets `orderCertain: false`; A11 marks the page `order-ambiguous`. The emitted order across layers still differs (A1 by file appearance, A11 by scene tree), but neither is used. |
| X3, edge cases | An empty layer leaves the order certain in both readers. A11's rule was refined to count only layers that hold live strokes. A layer holding only erased strokes is order-uncertain in A1 only: stricter, and safe. |
| X4, ties | Unchanged; awaits the contract decision. |

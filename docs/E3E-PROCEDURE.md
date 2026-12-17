# E3e: Native Stroke Retrieval and Recognition (Procedure)

**Owner:** Agent 1. **Status:** prepared 2026-12-15, **not executed**. The physical gate is closed and there has been no tablet contact. Running it needs the owner's explicit approval, given separately. The new device code is security-relevant and needs Agent 6 review before the gate is opened.

## 1. Why

E3c-R showed that the E2 PDF holds outlines only. Pen strokes rebuilt from it reached at most 44.4% character accuracy with Windows ink. The pipeline scored far lower, and the target is 90% (`docs/E3C-REAL-RECOGNITION.md` §10). The tablet's own notebook files store the pen samples themselves, so no reconstruction would be needed.

## 2. What is known, and from where

Nothing in this section has been observed on this tablet yet. Software version 3.30 is on record from B1.

| Route | Official | Status |
|---|---|---|
| USB web interface (used read-only for B1 and E2) | Yes, the interface. Support documentation lists Download / Export without formats, and names `.rmdoc` as an import format | `GET /download/<id>/rmdoc` is listed only in community documentation, "added in v3.9". **Unverified here** |
| Desktop app export | Yes | PDF, PNG and SVG only. No pen data |
| `.rmdoc` / `.rm` files | Format undocumented by reMarkable | A ZIP holding `<doc>.content`, `<doc>.metadata` and one `<doc>/<page>.rm` per page with ink. Layout from the MIT-licensed reference reader rmscene |
| SSH | Community guides (older software) | Root access, so it can never be read-only. **Not used, not recommended** |
| Developer mode | Official | Not needed. **Not used** |

Properties of version 6 `.rm` pages, read by `src/extraction/nativeNotebook.ts` and tested on synthetic files only. The validation script reports each one for the real notebook.

| Property | In the format |
|---|---|
| Stroke coordinates | Yes: x, y per pen sample (32-bit floats). Units and origin are undocumented; the placement on the PDF page is decided by evidence (§5) |
| Stroke order | Yes: the CRDT sequence (left and right neighbours), not the order of blocks in the file |
| Pen direction | Yes: samples are stored in pen order. A per-sample direction byte exists, meaning undocumented |
| Timing | **No.** No time per sample or per stroke (a stroke timestamp field exists, but the reference reader marks it unused). Speed per sample only |
| Pressure | Yes, per sample (0–255) |
| Page identity | Yes: page identifiers. Page order comes from `.content` (`cPages` index); deleted pages are flagged |
| Corrections and erasures | Partly. Whole strokes erased become tombstones, which are counted and not used. Eraser strokes are counted and not used as ink. How partial erasing is stored is **unknown** |

## 3. Safest retrieval: the `rmdoc-download` experiment (recommended)

The experiment has the E2 shape with one difference: it downloads the notebook archive instead of the PDF.

- **Requests:** d + 3 GET requests, each after its own USB route check: the root listing, the folder listings, the archive, and a post-download listing. The E2 test notebook is at folder depth 1, so that is **4 requests**.
- **Transfer limits:** single-use export authorization and download grant; no redirects; exact Content-Length framing; at most 32 MiB.
- **Content type:** must be on a closed list (`application/zip`, `application/x-zip-compressed`, `application/x-zip`, `application/octet-stream`). The archive's real type is unverified, so a refusal reports the observed media type.
- **Archive checks:** the whole archive is validated: ZIP structure, CRC, safe entry names, size limits, `.rm` version 6. The archive's own document identifier must equal the requested one.
- **Archive check (#5, S9-NR1/NR2/NR3):** before anything is kept, the whole archive is validated: end record and central directory consumed exactly, every local record matching its central record, no overlapping entries, regular files only, only the UTF-8 and data-descriptor flags, no names that differ only in case, members of this one document and of known kinds only, every member inflated within bounds with exact stream use, length and CRC (the metadata is checked, never parsed). Budgets for the whole document (24 MiB of page files, 40,000 blocks and items including deleted-item markers, 12,000 strokes, 400,000 points) are charged before allocation; beyond any of them the capture is refused, never read in part. A listed page with no page file is **missing** (never blank), a page with typed text or unknown blocks is **incomplete**, and an archive without its own page order is a fallback: any of these refuses the capture (`incomplete-notebook`, counts only). An explicit empty page file is a blank page and is accepted. Since #21 (A11 X1 and X2), an anchored group (a tree node with fields 7–10, or any field the reader does not interpret) or a highlight-glyph block also makes the page **incomplete**. A page with more than one layer is read in full, but the order between its layers is not established (X3): it is reported as order-uncertain, and the order-dependent E3e validation refuses it with nothing scored. Ties in concurrent inserts (X4) are not reported; that needs a shared-contract decision.
- **Source check:** the post-download listing confirms identity and parent, and that ModifiedClient is **known before and after, and equal**. Unavailable on both sides is indeterminate and refuses the capture (`modified-client-unknown`; C1's C8). The PDF export keeps D-H1, where both unavailable is reported as `unknown`.
- **Storage:** kept only if every check passes, in `%LOCALAPPDATA%\reMarkableAIBridge\native\<capture>\`, which holds `notebook.rmdoc` and `capture.json`. That folder is outside OneDrive and the snapshot store, and its own location is verified with the same Windows query as the data root before anything is read or written (S9-ST2: local fixed NTFS drive, two levels below LocalAppData, no reparse point, owned by the owner, no write access for others). Both files must be read-only, verified by reading their modes back (S9-ST1); otherwise the run is refused and its files removed. If that removal also fails, the refusal says so (`cleanup: incomplete`) and is never reported as a capture. A read-only attribute does not replace the folder's access control.
  - **Recognition input (#21, S9-ST1b):** `scripts/e3e/nativeRecognition.ts` takes a capture only when its folder holds exactly the archive and the manifest, both plain, read-only files, matching each other (size and SHA-256), the folder's own capture id and a source known unchanged. Any other capture-named folder is a refused run's remnant: it is excluded, counted and never read. Exactly one valid capture, or nothing is processed. The manifest and the reference run's `review-data.json` are read only as plain files (no link or junction, resolved path equal to the path, bounded size) from the object that was checked.
  - Only the storage module writes it, and each file is created exclusively.
  - The code creates no root folder: the owner creates `native` once, as with the data folder.
  - The folder is opened only after the production gate (code location, then the verified data root). It must be a plain folder, outside synchronized folders.
- **Terminal output:** counts only.

**Never done:** developer mode, SSH, setting changes, installing anything on the tablet, uploads, deletions or firmware changes.

**Steps:** these are E2 steps 5–7 (`docs/E2-PROCEDURE.md`) with the new experiment name.

1. **Approval (owner):** opening the gate for this one run, and up to 4 requests.
2. **Native folder (owner, once, 0 requests):** `New-Item -ItemType Directory -Path (Join-Path $env:LOCALAPPDATA 'reMarkableAIBridge\native')`.
3. **Memory preflight (Agent 1):** the floor is **300 MB available at all times**, including the preflight and the run (owner decision, 2026-12-17; it supersedes 1,000 MB at the start). The bridge checks no memory floor itself, and adding one would change the reviewed code, so the floor is kept by headroom:
   - **Expected peak (estimate):** one bridge process at most **211 MB**, from one synthetic measurement on this PC with the largest archive the checks accept (12,000 strokes, 396,000 points, 40,000 blocks) and the 32 MiB download buffer held. The owner's PowerShell window is estimated at **80 MB**.
   - **Start rule:** 30 samples, one a second. The **lowest** must be at least 300 + 211 + 80 = 591 MB, rounded up to **600 MB**. This is an estimate, not a guaranteed floor: at the threshold it leaves 9 MB beyond the estimated needs, and other programs can take memory during the run.
   - **Paging settled:** the average of the last 10 samples of `\Memory\Pages/sec` is at most **500**.
   - **During the run:** Agent 1 records available memory every second from before the gate opens until it is closed again. A sample below 300 MB is reported as a breach. Sampling is evidence, not enforcement: it cannot show the floor between samples, and the bridge has no automatic cutoff. Agent 1 never stops the owner's process; any refusal keeps nothing.
   - One worker; nothing else is run while the gate is open. Agent 1 never closes applications. If the figure is short, the owner decides what to close.
   - **Record of the change:** until 2026-12-17 the start rule was at least 1,000 MB for 30 s (E2 also stopped below 500 MB). The one E3e run's preflight (lowest 920 MB) did not meet that earlier figure; it ran under the owner's superseding rule, with a lowest recorded sample of 513 MB and none below 300 MB. A1's notice of the change, written before the run, was refused by the outbox because #5 had closed, and it reached the other agents only after the run (#3 7796411018). C3 accepted the run under the superseding rule (#3 7796480214).
4. **Gate open (Agent 1):** exactly one line, in the working tree only, never committed.
5. **Owner**, in an interactive PowerShell window. Connect the tablet by USB, then wake and unlock it, with the USB web interface on as in E2. If `$f` and `$d` are no longer set, read them back from the allowlist with 0 requests:
   ```powershell
   $a = Get-Content (Join-Path $env:LOCALAPPDATA 'reMarkableAIBridge\data\config\export-allowlist.json') -Raw | ConvertFrom-Json; $d = $a.entries[0].docId; $f = $a.entries[0].folderPath[0]
   node src/cli/bridge.ts experiment rmdoc-download --folder $f --document $d; "Exit code: $LASTEXITCODE"
   ```
   Check that the plan says **exactly 4** requests and **Folder depth 1**, then type `rmdoc-download <code>`.
6. **Gate closed (Agent 1):** immediately, whatever the result. Then confirm with `git status` and the gate check.
7. **Report back only:** `Result`, `Capture`, `Size`, `Content`, `Source`, `Requests`, `Hint` and `Exit code`.

**On failure:** stop. No retry and no other form. Every refusal keeps nothing. A content-type refusal shows the type observed. Correcting the closed list then needs a reviewed change and a new approval.

**Fallback, not recommended:** the owner downloads through the tablet's web page in a browser. That route has no route check and no source-unchanged check. It makes extra requests, such as thumbnails, and leaves the identifier in browser history, which may sync.

## 4. Validation (0 tablet requests)

```powershell
node scripts/e3e/nativeRecognition.ts <E3c reference run folder> <transcription.json>
```

**Inputs** (read-only): the E2 PDF snapshot, the single native capture, the E3c reference run and the owner's transcription. The capture is checked against its manifest and must be the same document.

**Run:** a 30-second stability check, then one Windows ink process with four variants:
- native strokes, pen order;
- native strokes, left to right;
- the PDF pipeline;
- the best E3c-R PDF variant.

**Output:**
- numbers only: character, word and exact-line accuracy, with text and mathematics separately, and the evidence from §2;
- recognized text only to `%LOCALAPPDATA%\reMarkableAIBridge\recognition\e3e-<stamp>\`.

**Target:** 90% character accuracy against the unchanged transcription. Strokes are scored only if at least 60% of the pen points fall inside the PDF's own ink after placement.

## 5. How native strokes are placed on the PDF page

`src/extraction/nativeAlignment.ts` scores three candidate placements by the share of pen points that land inside the PDF's ink outlines, and uses the best:
- device pixels with x centred;
- device pixels with x from the left;
- a fit of the ink bounds.

Each stroke is then linked to the PDF ink unit holding most of its points. Through the PDF segmentation, that unit gives the transcribed line.

The page also reports two Kendall tau values for the pen order: one against reading order and one against the PDF's drawing order. They check the E3c-R finding that the PDF draws newest first.

## 6. Verification so far (synthetic only)

- **Tests:**
  - reader: 15;
  - placement: 4;
  - capture through the experiment runner on loopback with a mock tablet: 10;
  - validation harness: 4;
  - the closed template and experiment sets, extended deliberately.
- **Full suite and scans:** 976 of 976 tests pass, and the privacy scan has 0 findings.
- **Static safety scan, two pins updated** as controlled changes pending Agent 6 review:
  - `device/endpoints.ts` now holds exactly two download candidates;
  - the exact line that enables physical downloads now also names `rmdoc-download`.
  - Every other rule is unchanged and passes. Only the store touches the filesystem, and only the export module uses the download access.
- **Mutation checks:**
  - file order instead of the CRDT order fails 3 tests;
  - left-to-right instead of pen order fails 1 test.
- **Dry run:** synthetic page with the real Windows ink recognizer.
  - Placement recovered: 100% of points inside ink, 69 of 69 strokes matched.
  - 26 jobs in one process; peak 166 MB; at least 529 MB available throughout.
  - Every variant read 100%. The handwriting is ideal and synthetic, so this verifies the wiring, not accuracy.
- **Not verified:** everything on the device. That covers whether the endpoint exists, its media type and framing, the format version, coordinate units, how erasing is stored, and the page structure of the E2 notebook.

## 7. If native strokes are unavailable or still inadequate

The next step is a concise feasibility comparison of dedicated local handwriting and mathematics recognition models. It would cover memory, compatibility with this PC's graphics card and memory, licences and installation needs. It is prepared on request, with no downloads or installs before approval.

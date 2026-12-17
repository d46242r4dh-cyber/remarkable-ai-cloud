# Batches B1 and B2: physical discovery and PDF export (B1 complete; B2 not authorized)

**Owner:** Agent 1. **Status:** B1 **completed 2026-12-14** (owner-authorized, 4 of 4 requests, gate closed afterwards). B2 is not authorized. Each batch needs the owner's explicit authorization.

**B1 result:** P1 root listing OK (1 request). Identifier lookup OK (1 request). **E1 `nested-listing-trailing-slash` OK: `Requests 2 of 2`, exit 0.** The trailing-slash folder-listing form was verified for one top-level folder at depth 1 (an empty test folder). Firmware, counts and exit codes are recorded only in the ignored `local\` notes. Promoted into production after review (see Outcomes).

## 1. Preconditions (both batches)

1. The outstanding recovery-checkpoint test is complete (local procedure, owner authorization).
2. **RAM:** at least 300 MB available at all times (owner decision, 2026-12-17; supersedes 1,000 MB at the start and 500 MB during the session). See `docs/E3E-PROCEDURE.md` §3, step 3, for the start threshold.
3. **Active repository:** the private clone (`%USERPROFILE%\source\remarkable-ai-bridge`), clean `git status`. `node scripts/privacyScan.ts` reports 0 findings.
4. `node scripts/checkCodeLocation.ts` prints `Code location: protected`.
5. **Records:** observations are recorded only in the ignored `local\` folder (never committed): firmware version, results, exit codes, request counts. **No names, identifiers or contents anywhere.**

## 2. B1: physical notebook discovery

**Request budget (unchanged):**

| Step | Requests |
|---|---|
| P0 local USB route check (no tablet request; see the correction below) | 0 |
| P1 `list` | 1 |
| Optional identifier lookup | 1 |
| E1, trailing-slash form | 1 + d |
| **Total with d = 1** | **at most 4** |

Every request has its own USB route check.

> **Correction (2026-12-14):** this procedure originally listed `bridge doctor` as P0 with 0 requests. That was wrong: `doctor` lists the tablet root (`client.listRoot()`), which is **1 request**. With it, B1 would have needed 5 requests. The error was found before anything ran: `doctor` was never run in B1, and P0 used the local route check instead. Any future batch that uses `doctor` must count it as 1 request.

**Owner, at the tablet:**
1. Connect the tablet's own data cable directly to the PC. Wake and unlock it.
2. Settings → Storage → turn on **USB web interface**. Do not open it in a browser (extra requests).
3. Settings → About: note the software version in `local\` only.
4. Create a top-level folder with a non-private name, for example `Bridge Test`. Then d = 1.

**At the PC** (PowerShell, in the active clone):

| Step | Command | Expected |
|---|---|---|
| P0 | Local USB route check only (`verifyUsbRoute`: Windows route query plus UDP route selection, no packets) | Route verified; no tablet request |
| P1 | `node src/cli/bridge.ts list` | Location, entry counts, `Requests 1`, privacy line; `$LASTEXITCODE` 0 |
| Lookup (optional) | `node src/cli/bridge.ts list --show-names` | Names and identifiers on the owner's screen only. Copy the test folder's identifier into the E1 command, never anywhere else. Then `Clear-Host` (scrollback is outside the application's control) |

**E1 (one experiment, budget 1 + d = 2):**
1. **Gate open.** Agent 1 changes exactly one line in the working tree: `PHYSICAL_EXPERIMENTS_ENABLED = true` in `src/safety/networkGuard.ts`.
   - `git diff --stat` must show 1 file, 1 line.
   - Never committed. The suite is not run while the gate is open.
2. **Run** `node src/cli/bridge.ts experiment nested-listing-trailing-slash --folder <id>`, then type the printed confirmation exactly.
   - **Sequence:** `GET /documents/`, then `GET /documents/<id>/`.
   - **Success:** `Requests 2 of 2` and exit 0.
3. **Gate closed** immediately, whatever the result:
   - `git checkout -- src/safety/networkGuard.ts`;
   - `git status` clean;
   - `git grep -n "PHYSICAL_EXPERIMENTS_ENABLED: boolean = false"` matches.
4. **Full suite** once (at least 500 MB free).

**Why the trailing-slash form first:** it has the shape of the only verified path (`/documents/`). That is an analogy, not evidence.

**Outcomes:**
- **Success:** Agent 1 promotes exactly that form into the production allowlist in a reviewed commit with tests (folder listing in production).
  - **Done 2026-12-14 (owner-authorized):** `PRODUCTION_POLICY.templates = ['listRoot', 'listFolderCandidateTrailingSlash']`. `bridge list --folder <id>` now works in production: 1 + d requests, a route check before each, the folder looked up in the fresh parent listing, parent consistency, cycle, depth and request limits. Nested-listing experiments are now refused for **both** forms, so the no-slash form can never be tried beside the promoted one. The download experiment (E2) walks folders only with the promoted form. **Physically verified:** one empty top-level folder. Deeper nesting and non-empty folders are covered by the mock tests only.
- **Failure:** stop. The form without a slash needs separate approval; it is never an automatic fallback, and there is no fallback to any historical identifier.

**Failure or cancellation:**
- Before confirming: Enter on an empty line, or Ctrl+C. Nothing is sent.
- During the run: Ctrl+C gives exit 6. Requests already sent count.
- Any non-zero exit: stop, report only the Result, Hint and Requests lines, and close the gate.
- No retries.

## 3. B2: private storage and PDF export (outline; separate authorization)

> **E2 result (2026-12-14): SUCCESS.** See the Findings below. The download form is verified physically for **one small, one-page synthetic notebook in one top-level folder**. Larger or multi-page notebooks, deeper folders, PDFs or EPUBs, and other software versions are not verified. Promoting the download into `bridge export` is a separate approval.
>
> **Owner visual acceptance:** the PDF matches the notebook on the tablet, with all visible handwriting and layout preserved (owner-confirmed, 2026-12-14). The viewer's page count was not reported; automated inspection found 1 page.
>
> **E2 PDF findings (local analysis):**
> - PDF 1.7, one page of 445 x 594 pt, not encrypted, no scripts, actions or embedded files.
> - Handwriting is **vector only**: strokes are exported as filled outline polygons made of straight segments. There are no raster images, no fonts and **no extractable text**.
> - Recognition therefore needs the page rendered to an image. Stroke order, timing and pressure are not in the PDF.
> - The file also has one unreferenced 100 x 100 pt page object outside the page tree. Page counting must walk the page tree, not scan for `/Type /Page`.
>
> **The full E2 execution procedure is in `docs/E2-PROCEDURE.md`** (prepared 2026-12-14, not authorized). Session budget: 2 requests for the notebook lookup + 4 for E2 = 6.

1. **Code (Agent 1, tests first):**
   - **Done 2026-12-14 (not enabled):** production data root = `%LOCALAPPDATA%\reMarkableAIBridge\data`. Node derives `<profile>\AppData\Local` from the process token (`os.userInfo().homedir`, i.e. GetUserProfileDirectory; never `os.homedir()`/USERPROFILE or any environment variable). The fixed storage query reports only a count, `belowLocalAppData`, from the Windows known-folder API (`GetFolderPath('LocalApplicationData')`, resolved in the query's minimal environment); any mismatch refuses with `local-app-data-mismatch`, so a relocated LocalAppData is never followed. Storage report format is now `v: 2`. Missing `reMarkableAIBridge\` or `data\` is reported, never created; the deepest existing folder is queried.
   - **Done:** the existing storage-location verification runs on that root. Real read-only run on the owner's PC: verdict `ok` (fixed NTFS, owner = current user, 0 broad/other write rules, known folder matches), data root missing (expected).
   - **Done 2026-12-14 (wired, storage still disabled):** `src/safety/productionGate.ts` is the CLI's only route to production storage (`openProductionStore`). Order: code location protected → storage verification `ok` → data folder present → store (still refuses). Export and the pdf-download experiment use it; **B3 upload must call `assertProductionDataAccess` before any tablet request.** A safety test pins the order and that nothing else references `openSnapshotStore`;
   - focused security tests and mutations.
2. **Owner (after review):** create the data folder and `config\export-allowlist.json` with the documented commands. The tool never creates them. Verify `Storage location: ok`.
3. **E2 (PDF download experiment):** one test document in the test folder. Budget d + 3 (the exact sequence printed by the plan). Gate open and close exactly as for E1.
4. **Success:** promote the verified download form. `export` goes live for allowlisted documents only.
   **Failure:** stop.

**Recovery after an interrupted export (reviewed 2026-12-14, mock and synthetic only):**
- Ctrl+C once cancels. A second press is absorbed while the command removes its own staging folder and lock. Only a third press exits immediately, and may leave them behind.
- A failed lock write or a failed staging check now removes this run's own half-made lock or folder. Covered by tests; mutations killed.
- After a crash, power loss or forced exit, `export.lock` and `staging\<run>\` may remain. The tool never breaks a lock or deletes other runs' files. Later exports refuse with "export lock present" until the owner checks that no `bridge` command is running and deletes `export.lock` by hand. Leftover staging folders are reported by storage inspection and never published.
- Publication is a single directory rename. A snapshot is either complete with its manifest or absent. Power-loss durability is not claimed.

Upload (B3) and change detection on the device (B4) follow with their own experiments. The change-detection core (`src/pipeline/changeDetection.ts`) is ready and tested against the mock.

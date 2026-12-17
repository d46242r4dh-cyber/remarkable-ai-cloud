# E2: first physical PDF download

> **Result (2026-12-14, owner-authorized): SUCCESS.** One synthetic notebook (one page, one top-level folder) downloaded through the experiment path with 4 of 4 requests. Snapshot published, SHA-256 and size matching the manifest, `ModifiedClient` unchanged before and after. The gate was closed again immediately. The session used 9 requests in total: the owner authorized 6 -> 7 -> 9 because of a lost PowerShell variable and a lookup made before the notebook existed. Attempt 1 was refused at the confirmation prompt with 0 requests.
>
> **Owner visual acceptance (2026-12-14):** the owner compared the local PDF with the notebook on the tablet and confirmed that everything looks the same, with all visible handwriting and layout preserved. The viewer's page count was not separately reported; automated page-tree inspection found 1 page.

**Owner:** Agent 1. **Status:** prepared 2026-12-14. Nothing here runs until the owner authorizes E2. Separately, production storage activation (step 3) is a reviewed commit that also needs the owner's approval.

E2 downloads **one synthetic test notebook** from the `Bridge Test` folder as a PDF, through the controlled experiment path only, and stores it as one snapshot in the private data folder. The ordinary `export` command stays physically disabled until E2 succeeds and a separate promotion is approved.

## 1. Request budget (checked against the implementation)

| Step | Command | Tablet requests | How it was checked |
|---|---|---|---|
| Storage and code checks | `checkCodeLocation`, `checkStorageLocation` | 0 | Local Windows queries only |
| Notebook identifier lookup | `list --folder $f --show-names` | **2** (root listing, then folder listing) | `resolveFolderPath`: 1 + d listings; CLI test "list --folder under the production mirror" |
| E2 | `experiment pdf-download --folder $f --document $d` | **4**: root listing, folder listing, PDF download, post-download folder listing | `planExperiment` (d + 3); loopback tests "E2 shape" (runner) and "E2 as planned for B2" (CLI) |
| **Total for this session** | | **6** | |

`bridge doctor` is **not** used; it sends 1 request. No step is retried and there is no fallback to another form. Every request has its own USB route check.

## 2. Preconditions (all must hold)

1. Owner authorization for E2, given in the current session.
2. **Storage activation (done 2026-12-14, owner-authorized, local commit):** `PRODUCTION_STORAGE_ENABLED = true` in `src/storage/snapshotStore.ts`. This is a reviewed commit, not a temporary flip. It enables no tablet access: production still has no download template.
3. Active repository at the approved commit, clean `git status`, `node scripts/privacyScan.ts` reports 0 findings.
4. `node scripts/checkCodeLocation.ts` prints `Code location: protected`.
5. Memory: at least **300 MB** available at all times, including the preflight and the run (owner decision, 2026-12-17; supersedes 1,000 MB at the start and 500 MB during the session). The 30-second preflight must leave room for the run's own peak above that floor and show settled paging; the rule is in `docs/E3E-PROCEDURE.md` §3, step 3.
6. A recovery checkpoint `CP-B2-pre-E2-<date>` exists (section 8).

## 3. Test notebook (owner, at the tablet)

1. Direct USB cable, tablet awake and unlocked, **USB web interface** on. Don't open it in a browser.
2. Inside the existing **Bridge Test** folder, create a new notebook with a non-private name, for example `E2 Test`.
3. Write a few strokes or a short line. **Nothing private.**
4. Close the notebook and give the tablet a few seconds to save.

## 4. Private storage and allowlist (owner, PowerShell)

The tool never creates these. Run each block in the PowerShell window inside the active repository.

**4.1 Look up the identifiers (2 requests).** Use the folder identifier from B1 again, or look it up first with `list --show-names` (1 more request).
```powershell
$f = '<Bridge Test identifier>'
node src/cli/bridge.ts list --folder $f --show-names; "Exit code: $LASTEXITCODE"
```
Copy the identifier of `E2 Test`, then:
```powershell
$d = '<E2 Test identifier>'
"Valid: $(($f -match '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') -and ($d -match '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') -and ($f -ne $d))"; Clear-Host
```

**4.2 Create the data folder and the allowlist** (UTF-8 **without** BOM: `Set-Content -Encoding utf8` in Windows PowerShell 5.1 adds a BOM and would be refused):
```powershell
$config = Join-Path $env:LOCALAPPDATA 'reMarkableAIBridge\data\config'
New-Item -ItemType Directory -Path $config | Out-Null
$json = '{"schema":1,"entries":[{"docId":"' + $d + '","folderPath":["' + $f + '"]}]}'
[IO.File]::WriteAllText((Join-Path $config 'export-allowlist.json'), $json, (New-Object Text.UTF8Encoding($false)))
```

**4.3 Verify (0 requests):**
```powershell
node scripts/checkStorageLocation.ts; "Exit code: $LASTEXITCODE"
```
Expected: `Storage location: ok`, `Data folder: present`, exit 0. Anything else: stop. Never change permissions to make it pass.

## 5. E2 run

1. **Memory preflight** (Agent 1): 30 seconds, settled paging, lowest sample at least the 300 MB floor plus the run's expected peak (`docs/E3E-PROCEDURE.md` §3, step 3).
2. **Gate open** (Agent 1): exactly one line in the working tree, `PHYSICAL_EXPERIMENTS_ENABLED = true` in `src/safety/networkGuard.ts`. `git diff --stat` must show 1 file, 1 line. Never committed. The suite is not run while the gate is open.
3. **Owner**, same PowerShell window (holding `$f` and `$d`):
   ```powershell
   node src/cli/bridge.ts experiment pdf-download --folder $f --document $d; "Exit code: $LASTEXITCODE"
   ```
   - Check that the plan says **exactly 4** requests and **Folder depth 1**.
   - Then type the printed confirmation exactly: `pdf-download <code>`.
   - To cancel before confirming, press Enter on an empty line; nothing is sent.
4. **Gate closed** (Agent 1), immediately and whatever the result: `git checkout -- src/safety/networkGuard.ts`; `git status` clean; `git grep -n "PHYSICAL_EXPERIMENTS_ENABLED: boolean = false"` matches.
5. **Report back only:** `Result`, `Snapshot`, `Size`, `Requests`, `Hint` (if shown), `Exit code`. No names or identifiers.

**Success:** `Result OK - experiment completed as planned`, `Requests 4 of 4`, exit 0.

## 6. PDF integrity and privacy checks (owner, 0 requests)

```powershell
$s = Get-ChildItem (Join-Path $env:LOCALAPPDATA 'reMarkableAIBridge\data\snapshots') -Recurse -Filter export.pdf | Select-Object -First 1
$m = Get-Content (Join-Path $s.DirectoryName 'manifest.json') -Raw | ConvertFrom-Json
"PDF matches manifest: $((((Get-FileHash $s.FullName -Algorithm SHA256).Hash.ToLower()) -eq $m.sha256) -and ($s.Length -eq $m.bytes))"
"Snapshots: $(@(Get-ChildItem (Join-Path $env:LOCALAPPDATA 'reMarkableAIBridge\data\snapshots') -Recurse -Filter export.pdf).Count)"
```
Expected: `True` and `Snapshots: 1`. The owner may open the PDF locally to check that it shows the test notebook. It is never copied into the repository, a chat or a backup that leaves the PC.

Agent 1 then runs (0 requests): the full suite, the privacy scan, `git status` and the gate check.

## 7. Failure and cancellation

- **Any non-zero exit:** stop. No retry, no second run, no other endpoint form. Report `Result`, `Hint`, `Requests` and the exit code. Close the gate.
- **Confirmation mismatch** (`SELECTION_REFUSED - confirmation did not match; nothing was sent`, exit 5): **0 requests** were sent and the budget is unchanged. Close the gate. A new attempt needs the owner's explicit authorization, then the same Step 5 with a fresh memory check. The match is exact and case-sensitive: the experiment name, ONE space, then the 6-character code in CAPITALS. No brackets, no extra spaces before or after, and the code is new every run. If the PowerShell window was closed, `$f` and `$d` can be read back from the allowlist file with 0 requests:
  `$a = Get-Content (Join-Path $env:LOCALAPPDATA 'reMarkableAIBridge\data\config\export-allowlist.json') -Raw | ConvertFrom-Json; $d = $a.entries[0].docId; $f = $a.entries[0].folderPath[0]`
- **During the run:** Ctrl+C once cancels (exit 6). A second press is absorbed while the command removes its own staging folder and lock. Requests already sent count.
- **Nothing is published** unless every check passes: size and time limits, PDF format checks, byte counts, the post-download listing showing the same notebook in the same folder, and an unchanged `ModifiedClient`. A failed run leaves no snapshot and removes its own staging.
- **After a crash or power loss:** `export.lock` or a `staging\<run>\` folder may remain. Recovery is in `docs/B1-B2-DEVICE-BATCH.md` ("Recovery after an interrupted export"). The tool never breaks a lock.
- **If E2 fails**, the download form is not promoted, and the next step needs a new decision by the owner.

## 8. Recovery checkpoints

- **Before E2:** `CP-B2-pre-E2-<date>` in the owner's local backup folder (location recorded only in `local\`), containing a `git bundle --all`, the `local\` notes (zip), MANIFEST.sha256, RESTORE.md and CHECKPOINT-STATUS.md. The private data folder is **not** included.
- **After E2:** `CP-E2-complete-<date>\` with the same contents and the result recorded in `local\` only. Existing checkpoints are never overwritten.

## 9. After success (separate approvals)

1. Promote the verified download form: a production download policy for allowlisted documents only, in a reviewed commit with tests.
2. Enable `bridge export` for allowlisted notebooks.
3. Physically verified at that point: one small synthetic notebook in one top-level folder. Larger notebooks, deeper folders and other software versions remain unverified until tested.

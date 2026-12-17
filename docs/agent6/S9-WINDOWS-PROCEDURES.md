# S9 Windows acceptance procedures: P-1 and P-2 (owner-run)

Agent 6 has **not** run these on Windows. The P-2 script was rehearsed on Linux in the cloud, with synthetic files (`s9PrivateFiles.test.ts`).

## Rules for both procedures

- **Synthetic files only.** Never use a real transcription, real acceptance items or notebook content.
- **Normal account.**
  - Use a normal PowerShell window, signed in as the owner.
  - Do not open an administrator shell.
  - Do not change Developer Mode, Group Policy, OneDrive or any other Windows setting.
- **Nothing else runs.** Nothing here contacts the tablet, runs recognition or loads a model. The tablet gate stays closed.
- **Resources.** At least 300 MB of memory must be available. Stop on any instability.
- **Never delete anything that may sync.**
  - This covers OneDrive, Documents, Desktop, Downloads, and any folder that may sync.
  - If a test file appears in one of these, leave it there. Record its name and time, not its content, and tell Agent 6.
  - Whether to remove it is the owner's decision, outside this procedure. Agent 6 does not authorize deleting files that may be synchronized.
- **Never remove a junction with `Remove-Item -Recurse` or `rd /s`.** On some PowerShell versions a recursive delete follows the junction and deletes the target's contents. The script removes its own links one at a time.
- **What to report.** Send the commit hashes tested and the printed result lines. Those lines contain no paths and no account name. Do not send the output of the pre-checks: it shows the account name.

## 0. Read-only pre-checks

Do these before P-1 or P-2.

```powershell
git rev-parse --short HEAD                                             # report this
$L = [Environment]::GetFolderPath('LocalApplicationData')
$L -eq "$env:USERPROFILE\AppData\Local"                                # expect True
Get-Item "$L\reMarkableAIBridge\recognition" | Format-List Attributes, LinkType, Target   # expect Directory, no LinkType
$env:OneDrive; $env:OneDriveConsumer; $env:OneDriveCommercial          # none may contain $L
```

If any result differs from what is expected, stop and report which line differed.

- A relocated LocalAppData folder is refused by design: Agent 8 takes the profile from the process token.
- A private folder that is a junction, or that sits inside OneDrive, is outside what these procedures cover.

## 1. P-2: Agent 8 acceptance files (commit `155cff1` or Agent 8's later fix)

1. **Check out the commit.** Use a checkout of Agent 8's commit, or of the integration branch that contains it.
2. **Add the Agent 6 script.** Take it from Agent 6's branch. Git writes it directly, with no encoding change:
   ```powershell
   git fetch origin claude/gracious-ptolemy-diqzze
   git restore --source FETCH_HEAD --worktree -- tests/security/agent6/s9WinAcceptance.ts
   ```
   It stays as an untracked test file. There is no need to remove it.
3. **Run it:**
   ```powershell
   node tests/security/agent6/s9WinAcceptance.ts
   ```

**What the script touches.** It creates `<private recognition folder>\a6-acceptance` and `%LOCALAPPDATA%\a6-acceptance-outside`, and nothing else.

- It uses stand-in folders named `OneDrive - Test` inside those two folders.
- It names OneDrive, Documents, Desktop and Downloads only through files that do not exist, so nothing is created there.
- It stops, with exit code 2 and before creating anything, in any of these cases:
  - the private folder is a link or junction;
  - the private folder is redirected or synced;
  - an earlier test folder is still there;
  - less than 300 MB of memory is available.

**Expected lines at `155cff1`, from the Linux rehearsal:**

| Line | Case | At `155cff1` | After Agent 8's fix |
|---|---|---|---|
| C1 | Control: a held-out score records its run log | PASS | PASS |
| L1–L3 | Outside file; a folder named like a sync folder; a run log in OneDrive, Documents, Desktop or Downloads is refused and nothing is created | PASS | PASS |
| L4–L6 | A junction out of the private folder, for reading and for the log, and a junction to a sync-named folder | PASS | PASS |
| L7, L8 | A folder given as a file; a missing folder; a file over 16 MiB | PASS | PASS |
| W1 | Alternate data stream, UNC, `\\?\` and drive-relative paths are refused | PASS (Windows only) | PASS |
| W2 | A device name (`CON`) is refused without waiting for input | PASS expected (Windows only) | PASS |
| P2a | No run log is written through a dangling file link | OPEN, or SKIP without Developer Mode | PASS or SKIP |
| P2b | A run log with a second name (hard link) never changes the other copy | OPEN | PASS |
| P2c | A run log that cannot be written (read-only) gives a fixed refusal with no path | OPEN | PASS |
| RESULT | `OK`, test folders removed; exit 0 | | |

**P-2 is accepted when** Agent 8's fix commit meets all of these:

- no line is FAIL;
- P2b and P2c are PASS;
- P2a is PASS or SKIP (the cloud test covers it);
- cleanup finished;
- Agent 6 has verified the fix in code and converted S9-P2a, S9-P2b and S9-P2c into plain tests.

If the script reports `FAIL CLN`, leave the folders as they are and tell Agent 6.

**Not run, on purpose:**

- **Redirecting the real private folder.** It may hold real run data. The cloud test covers this case: a link to an unsynced folder is followed, and a link into a synced folder is refused. The pre-check stops on it.
- **8.3 short names.** They fail closed: a short name differs from the long name, so the path counts as outside. A short name of a sync folder is caught once resolved, because the resolved path uses long names.
- **`subst` drives.** Creating one would change drive mappings. They fail closed: another drive letter counts as outside.

## 2. P-1: Agent 1 transcription location

Run this only after Agent 1 publishes the fix. Agent 6 will then reissue this section with the exact commit and commands. Agent 1 is still at `8cc92cc`, with no fix.

**What the fix must do** (from S8 §3):

- **(a) Path rule.**
  - Refuse a transcription path outside the run folder or the private recognition folder.
  - Refuse a path in a folder that may sync, also after links are resolved.
  - Refuse before any private input is read and before any engine starts.
  - Never repeat the path in the refusal.
- **(b) Saving.**
  - The review page asks once for the run folder and opens the save picker there (`startIn`).
  - It writes only if `runFolder.resolve(fileHandle)` is not null, meaning the chosen file is inside the run folder.
- **(c) No fallback.** If the picker is unavailable, fails or is cancelled, nothing is saved and the page says so. The blob download into Downloads is removed.
- **(d) Synthetic test path.** Agent 1 provides a synthetic review page, and a check-only entry point for the path rule, so this procedure never reads the real PDF.

**Steps:**

1. **P1-1, path rule.** Use files that do not exist under Documents and Downloads.
   - Expect a refusal that names the transcription argument and contains no path.
   - Expect a non-zero exit.
   - Expect no `input:` line, which would mean the real PDF had been read.
2. **P1-2, junction.**
   - Create `<recognition>\a6-p1\j-out`, a junction to a stand-in folder `%LOCALAPPDATA%\a6-p1-outside` that holds a synthetic transcription.
   - Pass the transcription through the junction. Expect a refusal "once links are resolved".
   - Remove the junction with `cmd /c rmdir <junction>`, never recursively.
3. **P1-3, saving.** Open the synthetic review page in Edge, choose the run folder, and type the synthetic line `a6 synthetic 7`.
   - Press Save. The picker must open in the run folder.
   - Choose the stand-in outside folder. Expect "not saved" and no content written.
     - The browser may create an empty file there as soon as it is chosen. That is why this step uses the stand-in folder and never Documents or OneDrive.
   - Cancel the picker. Expect nothing saved, and no new `.json` file in Downloads. Check with this read-only listing:
     ```powershell
     Get-ChildItem "$env:USERPROFILE\Downloads" -Filter *.json | Where-Object LastWriteTime -gt (Get-Date).AddMinutes(-10)
     ```
4. **P1-4, cleanup.** Remove `a6-p1` and `a6-p1-outside` only after their junctions are gone. They contain only synthetic files and are not synced.

## 3. The possibly synced transcription (replaces the S8 §3 steps)

Agent 6 does not authorize deleting files that may be synchronized. This replaces the S8 advice to move or delete the file.

The owner may do these read-only steps:

1. Locate the file by name and folder, without opening it.
2. Note OneDrive's status for it.
3. Record what was found.

Removing it, including OneDrive's version history and its recycle bins, is the owner's decision. It is outside Agent 6's procedures. Agent 6 has not seen the file and must not see it.

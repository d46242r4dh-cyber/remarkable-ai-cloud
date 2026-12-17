# Agent 9 → Agent 1: Windows and physical verification handoff (R9.1 §O)

> **R9.2 note:** this R9.1 document is kept unchanged as history.
> - Its step list is superseded by [R92-WINDOWS-HANDOFF.md](R92-WINDOWS-HANDOFF.md).
> - In particular, step W8 (repeat an upload to observe duplication) is **withdrawn**. R9.2 §M forbids it without a separately approved procedure.
> - Appendix A remains valid.

**This is a recommendation for ChatGPT and the owner to review.**
- It is not an instruction to Agent 1.
- Agent 9 has not run any of these steps.
- Agent 9 has not accessed the owner's computer or the tablet.

**Agent 1's existing safety gates and thresholds stay authoritative**, exactly as written in `docs/B1-B2-DEVICE-BATCH.md` on `agent1/b1-b2-preparation` (`eb15e33`):
- RAM: at least 1,000 MB available at the start; stop below 500 MB.
- `checkCodeLocation` must report "protected".
- The privacy scan must report 0 findings.
- `PHYSICAL_EXPERIMENTS_ENABLED` is opened as a one-line, uncommitted change and closed immediately afterwards.
- No retries.
- Request budgets are per batch.
- Observations are recorded only in the ignored `local\` folder, without names or contents.

Nothing below relaxes them. If anything here conflicts with Agent 1's procedure, Agent 1's procedure wins.

## 1. What needs Windows, Node 26 or hardware

| Category | Tests or checks | Why Linux cannot verify it |
|---|---|---|
| **Windows** | The 107 identities in [Appendix A](#appendix-a-tests-that-fail-on-linux-by-identity): storageRoot, exportPdf, snapshotStore, remediation1c7a, cliCommands, experimentRun, codeLocation (1), productionGate (1), and 1 file-level failure; plus 12 `windowsRename` skips | Drive paths, ACLs, known folders and rename semantics. On POSIX these are refused by design |
| **Node 26** | The whole suite. `package.json` requires Node ≥ 26. Agent 9 used a scratch Node 26.15.0 on Linux only | The owner's runtime is Node 26 on Windows: confirm the exact `node --version` |
| **USB** | `bridge doctor`, `list`, B1 experiments | Physical route |
| **Real private storage** | `productionGate` (real read-only verification), `%LOCALAPPDATA%\reMarkableAIBridge\data` | Real NTFS ownership and ACLs |
| **Ollama** | Local model conformance (A2's LLM conformance kit) with the chosen model | Real model output, latency and memory (memory is Agent 7's) |
| **Tablet export and upload** | B2 (PDF export), B3 (upload, `idempotentUploads`, reconcile by title), B4 (change detection on the device) | Physical idempotency is unverified (A5 K-6). Agent 9's W14 results are mock-only |

## 2. Suggested safe order (each step only with the owner's explicit authorization)

| Step | Action | Hardware | Expected evidence |
|---|---|---|---|
| W0 | Preconditions per B1-B2 §1 (RAM, clean clone, privacy scan 0, code location protected) | none | Agent 1's usual lines |
| W1 | `node --version` | none | `v26.x` recorded |
| W2 | Full suite at the Agent 1 head on Windows, **with the tablet disconnected**, ≥ 500 MB free: `node --test --test-concurrency=1 --test-timeout=60000 "tests/**/*.test.ts"` with `--test-reporter=junit --test-reporter-destination=local\w2.xml` | none | Totals; **the 107 Appendix A identities pass**; the 12 `windowsRename` tests run (not skipped); 0 failures. The XML stays in `local\`; only totals and any failing *test names* are reported |
| W3 | Optional: the Agent 9 suite on Windows from a disposable checkout of `claude/eager-meitner-t259yf` (Agent 9's tests need the other branches' modules, so most skip unless run on a combined tree) | none | Same pass/todo/skip counts as [TEST-BASELINE.md §6](TEST-BASELINE.md). A difference would show a platform dependency in Agent 9's tests |
| W4 | Identity diff of W2 against the Linux baseline: `node tools/agent9/junitDiff.ts diff-names <linux.xml> local\w2.xml` (Agent 9 can supply `linux.xml`) | none | Only the Appendix A identities change, FAIL→PASS |
| W5 | B1 (discovery), exactly as prepared by Agent 1 | USB | Agent 1's B1 evidence |
| W6 | B2 (storage and export), as prepared | USB, storage | Agent 1's B2 evidence |
| W7 | Ollama conformance with the chosen model (A2 kit), tablet disconnected | none | Pass or fail per conformance case; memory recorded by Agent 7 |
| W8 | B3 upload experiment: one test PDF; then repeat the **same** request key to observe the real duplicate behaviour; verify reconcile by title | USB | Does a repeated upload create a duplicate on the tablet? This decides `idempotentUploads` (expected **false**) and confirms that Agent 9's W14 assumptions hold |
| W9 | Full suite again after any gate change, gate closed | none | Same as W2 |

**Stop conditions:**
- any non-zero exit in a physical step;
- RAM below 500 MB;
- gate state not clean;
- any unexpected request count.

On a stop, report only Agent 1's Result, Hint and Requests lines.

## 3. What Agent 9 needs back (via ChatGPT and the owner)

- The W2 totals, and the names of any failing tests. No paths, file names from the owner's machine, or notebook content.
- The W8 observation: duplicate or not; reconcile `present` / `absent` / `unknown`.
- With these, Agent 9 can update the baseline and turn the W14 mock assumption into a verified or refuted statement.

## Appendix A: tests that fail on Linux, by identity

The list was generated from the combined-tree JUnit report (Node 26, Linux) with `junitDiff`. It has 107 failures and 12 skips.

The "since" column shows whether the identity also fails on main or is new at Agent 1 `eb15e33`.

| File | Test | Outcome on Linux | Fails since | Linux message (first line) |
|---|---|---|---|---|
| tests/integration/cliCommands.test.ts | loopback export (all gates satisfied synthetically): exact request sequence, one snapshot, private output | fail | main | Expected values to be strictly equal:  5 !== 0 |
| tests/integration/cliCommands.test.ts | a missing or invalid allowlist file is CONFIG_INVALID (exit 5); nothing is created or sent | fail | main | Expected values to be strictly equal: + actual - expected  + 'STORAGE_REFUSED' |
| tests/integration/cliCommands.test.ts | loopback E2 at d = 0: confirmation, then root listing, download, root listing; one snapshot | fail | main | reMarkable AI Bridge - experiment plan (nothing has been sent)   Experiment      pdf-d |
| tests/integration/cliCommands.test.ts | the export lock is released after success and after failure | fail | main | Expected values to be strictly equal:  5 !== 3 |
| tests/integration/experimentRun.test.ts | d = 0: root listing, download, root listing; one snapshot published | fail | main | Storage refused: unsupported platform |
| tests/integration/experimentRun.test.ts | d = 2 with a promoted nested form (simulated): d + 3 requests in the exact order | fail | main | Storage refused: unsupported platform |
| tests/integration/experimentRun.test.ts | an allowlist whose path differs from the plan cannot use the sequence for other requests | fail | main | Storage refused: unsupported platform |
| tests/integration/experimentRun.test.ts | a failed download stops the experiment before the post-export listing; nothing is published | fail | main | Storage refused: unsupported platform |
| tests/integration/exportPdf.test.ts | a document in a folder: exact request sequence, manifest schema 1, read-only snapshot | fail | main | Storage refused: unsupported platform |
| tests/integration/exportPdf.test.ts | a document in the root (no-slash form policy): parent null, post-export root listing | fail | main | Storage refused: unsupported platform |
| tests/integration/exportPdf.test.ts | a root document also exports with a policy that has no nested-listing form | fail | main | Storage refused: unsupported platform |
| tests/integration/exportPdf.test.ts | unknown ModifiedClient before and after: published as "unknown" (not proof of anything) | fail | main | Storage refused: unsupported platform |
| tests/integration/exportPdf.test.ts | a second export with identical bytes records sameBytesAs and keeps both snapshots | fail | main | Storage refused: unsupported platform |
| tests/integration/exportPdf.test.ts | no names reach the store, the outcome or the manifest | fail | main | Storage refused: unsupported platform |
| tests/integration/exportPdf.test.ts | errors carry no names, identifiers, paths or raw tablet text | fail | main | Storage refused: unsupported platform |
| tests/integration/exportPdf.test.ts | a document not on the allowlist: no request, no storage change | fail | main | Storage refused: unsupported platform |
| tests/integration/exportPdf.test.ts | a folder path the policy cannot list: no request | fail | main | Storage refused: unsupported platform |
| tests/integration/exportPdf.test.ts | a client without download access: no request | fail | main | Storage refused: unsupported platform |
| tests/integration/exportPdf.test.ts | not enough command requests left for the whole sequence: no request | fail | main | Storage refused: unsupported platform |
| tests/integration/exportPdf.test.ts | storage preflight failures (lock present, low disk space): no request, lock not broken | fail | main | Storage refused: unsupported platform |
| tests/integration/exportPdf.test.ts | a closed or cancelled context: no request | fail | main | Storage refused: unsupported platform |
| tests/integration/exportPdf.test.ts | ModifiedClient changed between the listings | fail | main | Storage refused: unsupported platform |
| tests/integration/exportPdf.test.ts | ModifiedClient known before, unknown after (and the reverse) | fail | main | Storage refused: unsupported platform |
| tests/integration/exportPdf.test.ts | the entry disappears, changes kind or moves to another parent | fail | main | Storage refused: unsupported platform |
| tests/integration/exportPdf.test.ts | the post-export listing fails: EXPORT_UNCONFIRMED | fail | main | Storage refused: unsupported platform |
| tests/integration/exportPdf.test.ts | a body that is not a PDF despite the header: PDF_INVALID | fail | main | Storage refused: unsupported platform |
| tests/integration/exportPdf.test.ts | a truncated PDF (valid header, cut tail): PDF_INVALID | fail | main | Storage refused: unsupported platform |
| tests/integration/exportPdf.test.ts | an incomplete download: DOWNLOAD_INCOMPLETE | fail | main | Storage refused: unsupported platform |
| tests/integration/exportPdf.test.ts | a download above the size cap: TOO_LARGE before the body | fail | main | Storage refused: unsupported platform |
| tests/integration/exportPdf.test.ts | cancellation during the download: CANCELLED, nothing kept, lock released | fail | main | Storage refused: unsupported platform |
| tests/integration/exportPdf.test.ts | the overall deadline during the export: TIMEOUT (command-deadline), nothing kept | fail | main | Storage refused: unsupported platform |
| tests/integration/exportPdf.test.ts | cancellation after the manifest is written but before publication: nothing published | fail | main | Storage refused: unsupported platform |
| tests/integration/exportPdf.test.ts | cancellation during the post-export listing: CANCELLED (not reported as unconfirmed) | fail | main | Storage refused: unsupported platform |
| tests/integration/exportPdf.test.ts | cancellation while a listing request is waiting for its response | fail | main | Storage refused: unsupported platform |
| tests/integration/exportPdf.test.ts | a publication collision: refused, the existing directory untouched, nothing of the run kept | fail | main | Storage refused: unsupported platform |
| tests/integration/exportPdf.test.ts | the authorization is not reusable after a failed export (a new command must start over) | fail | main | Storage refused: unsupported platform |
| tests/integration/remediation1c7a.test.ts | the same root is accepted inside the test runner (the gate is the only difference) | fail | main | Storage refused: unsupported platform |
| tests/integration/remediation1c7a.test.ts | a test root never overlaps the real project, even if the temporary directory pointed there | fail | main | The input did not match the regular expression /must not overlap the project directory/. I |
| tests/integration/remediation1c7a.test.ts | with the marker set, production storage stays disabled and test roots stay confined | fail | main | The input did not match the regular expression /inside the temporary directory/. Input:&#1 |
| tests/integration/remediation1c7a.test.ts | the CLI run as a separate process with the marker set still refuses export and physical experiments (exit 4, nothing created) | fail | main | ENOENT: no such file or directory, scandir '<scratch worktree path> |
| tests/integration/remediation1c7a.test.ts | exportPdf with a physical download experiment client refuses before any request or authorization | fail | main | Storage refused: unsupported platform |
| tests/integration/snapshotStore.test.ts | a test root must be a normalized drive path inside the temporary directory | fail | main | Expected values to be strictly equal: + actual - expected  + 'unsupported plat |
| tests/integration/snapshotStore.test.ts | a root inside a synchronized (OneDrive) folder is refused | fail | main | Expected values to be strictly equal: + actual - expected  + 'unsupported plat |
| tests/integration/snapshotStore.test.ts | a junction as the root, or below a junction, is refused | fail | main | Expected values to be strictly equal: + actual - expected  + 'unsupported plat |
| tests/integration/snapshotStore.test.ts | one snapshot: streamed, hashed, validated, manifest written, published with one rename | fail | main | Storage refused: unsupported platform |
| tests/integration/snapshotStore.test.ts | a second export creates a new snapshot; nothing is overwritten; equal bytes are recorded only | fail | main | Storage refused: unsupported platform |
| tests/integration/snapshotStore.test.ts | the manifest contains no names and must match the staged file | fail | main | Storage refused: unsupported platform |
| tests/integration/snapshotStore.test.ts | the size cap is enforced while streaming; the run discards only its own staging | fail | main | Storage refused: unsupported platform |
| tests/integration/snapshotStore.test.ts | a disk write failure is reported without paths; the staging is discarded | fail | main | Storage refused: unsupported platform |
| tests/integration/snapshotStore.test.ts | cancellation stops writing; one write at a time | fail | main | Storage refused: unsupported platform |
| tests/integration/snapshotStore.test.ts | a directory appearing at the destination before the rename: nothing is replaced, nothing published | fail | main | Storage refused: unsupported platform |
| tests/integration/snapshotStore.test.ts | an existing entry at the destination is refused by the final check | fail | main | Storage refused: unsupported platform |
| tests/integration/snapshotStore.test.ts | a staging directory that changed is not published | fail | main | Storage refused: unsupported platform |
| tests/integration/snapshotStore.test.ts | a hard-linked staged file is not published | fail | main | Storage refused: unsupported platform |
| tests/integration/snapshotStore.test.ts | an existing lock (another export or a stale lock) refuses the export and is never broken | fail | main | Storage refused: unsupported platform |
| tests/integration/snapshotStore.test.ts | two cooperating exports cannot hold the lock at once | fail | main | Storage refused: unsupported platform |
| tests/integration/snapshotStore.test.ts | a lock is released only by its own run | fail | main | Storage refused: unsupported platform |
| tests/integration/snapshotStore.test.ts | the per-document snapshot limit (20, any state) refuses a new export | fail | main | Storage refused: unsupported platform |
| tests/integration/snapshotStore.test.ts | the total usage limit (1 GiB, including the size cap) refuses a new export | fail | main | Storage refused: unsupported platform |
| tests/integration/snapshotStore.test.ts | free disk space must cover the size cap plus 1 GiB | fail | main | Storage refused: unsupported platform |
| tests/integration/snapshotStore.test.ts | leftovers, part files and corrupt snapshots are reported, counted in usage, and left untouched | fail | main | Storage refused: unsupported platform |
| tests/integration/snapshotStore.test.ts | limits are re-checked under the lock before staging (usage that appeared after preflight) | fail | main | Storage refused: unsupported platform |
| tests/integration/snapshotStore.test.ts | a snapshot filed under another document key is unverifiable and refuses exports of that key | fail | main | Storage refused: unsupported platform |
| tests/integration/snapshotStore.test.ts | a snapshot whose PDF size disagrees with its manifest is corrupt | fail | main | Storage refused: unsupported platform |
| tests/integration/snapshotStore.test.ts | unexpected entries, links and hard links are anomalies that refuse exports | fail | main | Storage refused: unsupported platform |
| tests/integration/snapshotStore.test.ts | a junction inside the data root is refused and its target is never written | fail | main | Storage refused: unsupported platform |
| tests/integration/snapshotStore.test.ts | the walk is bounded: too many entries refuse the export | fail | main | Storage refused: unsupported platform |
| (no file attribute) |  | fail | main | storage path refused: root is not a drive path |
| tests/integration/storageRoot.test.ts | the derivation ignores the current directory and the environment | fail | A1 eb15e33 | storage path refused: root is not a drive path |
| tests/integration/storageRoot.test.ts | test roots may not overlap the production application folder, even with TEMP redirected | fail | A1 eb15e33 | storage path refused: root is not a drive path |
| tests/integration/storageRoot.test.ts | a plain local directory with a clean report is accepted; nothing is created | fail | main | Storage refused: test root must not overlap the project directory |
| tests/integration/storageRoot.test.ts | an existing data root is checked and queried itself | fail | main | Storage refused: test root must not overlap the project directory |
| tests/integration/storageRoot.test.ts | with only the application folder present, that folder is queried | fail | A1 eb15e33 | Storage refused: test root must not overlap the project directory |
| tests/integration/storageRoot.test.ts | refuses when the Windows LocalAppData known folder does not match the derivation: outside the known folder | fail | A1 eb15e33 | Storage refused: test root must not overlap the project directory |
| tests/integration/storageRoot.test.ts | refuses when the Windows LocalAppData known folder does not match the derivation: above the expected depth | fail | A1 eb15e33 | Storage refused: test root must not overlap the project directory |
| tests/integration/storageRoot.test.ts | refuses when the Windows LocalAppData known folder does not match the derivation: the known folder is an ancestor of the base | fail | A1 eb15e33 | Storage refused: test root must not overlap the project directory |
| tests/integration/storageRoot.test.ts | refuses a removable drive (not-fixed-drive) | fail | main | Storage refused: test root must not overlap the project directory |
| tests/integration/storageRoot.test.ts | refuses a network drive (not-fixed-drive) | fail | main | Storage refused: test root must not overlap the project directory |
| tests/integration/storageRoot.test.ts | refuses a drive that is not ready (drive-not-ready) | fail | main | Storage refused: test root must not overlap the project directory |
| tests/integration/storageRoot.test.ts | refuses FAT32 or exFAT (not-ntfs) | fail | main | Storage refused: test root must not overlap the project directory |
| tests/integration/storageRoot.test.ts | refuses a reparse point anywhere in the path (reparse-point-in-path) | fail | main | Storage refused: test root must not overlap the project directory |
| tests/integration/storageRoot.test.ts | refuses another owner (owner-not-current-user) | fail | main | Storage refused: test root must not overlap the project directory |
| tests/integration/storageRoot.test.ts | refuses write access for a broad group (writable-by-broad-groups) | fail | main | Storage refused: test root must not overlap the project directory |
| tests/integration/storageRoot.test.ts | refuses write access for another account (writable-by-other-accounts) | fail | main | Storage refused: test root must not overlap the project directory |
| tests/integration/storageRoot.test.ts | several problems are all reported, sorted, as fixed tokens without paths | fail | main | Storage refused: test root must not overlap the project directory |
| tests/integration/storageRoot.test.ts | a failed or malformed query refuses with location-unverified (fail closed) | fail | main | Storage refused: test root must not overlap the project directory |
| tests/integration/storageRoot.test.ts | cancellation during the query is not hidden as a verdict | fail | main | The validation function is expected to return "true". Received false  Caught error |
| tests/integration/storageRoot.test.ts | a junction in the project path is refused (link-in-path) without following it | fail | main | Storage refused: test root must not overlap the project directory |
| tests/integration/storageRoot.test.ts | a junction as the data root is refused | fail | main | Storage refused: test root must not overlap the project directory |
| tests/integration/storageRoot.test.ts | a file where the data directory should be is refused | fail | main | Storage refused: test root must not overlap the project directory |
| tests/integration/storageRoot.test.ts | a missing base folder is refused before any query | fail | A1 eb15e33 | Storage refused: test root must not overlap the project directory |
| tests/integration/storageRoot.test.ts | a known sync-folder name in the path is refused: OneDrive | fail | main | Storage refused: test root must not overlap the project directory |
| tests/integration/storageRoot.test.ts | a known sync-folder name in the path is refused: OneDrive - Synthetic Co | fail | main | Storage refused: test root must not overlap the project directory |
| tests/integration/storageRoot.test.ts | a known sync-folder name in the path is refused: Dropbox | fail | main | Storage refused: test root must not overlap the project directory |
| tests/integration/storageRoot.test.ts | a known sync-folder name in the path is refused: Google Drive | fail | main | Storage refused: test root must not overlap the project directory |
| tests/integration/storageRoot.test.ts | a known sync-folder name in the path is refused: iCloudDrive | fail | main | Storage refused: test root must not overlap the project directory |
| tests/integration/storageRoot.test.ts | a known sync-folder name in the path is refused: Nextcloud | fail | main | Storage refused: test root must not overlap the project directory |
| tests/integration/storageRoot.test.ts | a configured OneDrive folder containing the project is refused | fail | main | Storage refused: test root must not overlap the project directory |
| tests/integration/storageRoot.test.ts | a valid file is read and parsed into an allowlist; nothing else is created | fail | main | Storage refused: unsupported platform |
| tests/integration/storageRoot.test.ts | a missing file is refused and NOT created (no auto-creation, no fallback) | fail | main | Storage refused: unsupported platform |
| tests/integration/storageRoot.test.ts | empty, oversized, BOM-prefixed, non-UTF-8 and non-JSON files are refused | fail | main | Storage refused: unsupported platform |
| tests/integration/storageRoot.test.ts | a junctioned config directory and a hard-linked file are refused | fail | main | Storage refused: unsupported platform |
| tests/integration/storageRoot.test.ts | a directory in place of the file is refused | fail | main | Storage refused: unsupported platform |
| tests/integration/storageRoot.test.ts | config\ holding only the allowlist file is expected (no anomaly) | fail | main | Expected values to be strictly equal:  -1 !== 0 |
| tests/integration/storageRoot.test.ts | anything else in config\ is an anomaly; a linked config\ is refused | fail | main | Expected values to be strictly equal:  -1 !== 1 |
| tests/integration/windowsRename.test.ts | a directory renamed onto a missing name succeeds | skip |  |  |
| tests/integration/windowsRename.test.ts | a directory renamed onto an existing EMPTY directory fails (EPERM); both stay unchanged | skip |  |  |
| tests/integration/windowsRename.test.ts | a directory renamed onto an existing NON-EMPTY directory fails (EPERM); the existing one is untouched | skip |  |  |
| tests/integration/windowsRename.test.ts | HAZARD: a directory renamed onto an existing FILE replaces that file | skip |  |  |
| tests/integration/windowsRename.test.ts | HAZARD: a file renamed onto an existing file replaces it | skip |  |  |
| tests/integration/windowsRename.test.ts | a directory renamed onto a junction fails (EPERM) and the junction target is untouched | skip |  |  |
| tests/integration/windowsRename.test.ts | a directory containing an open file cannot be renamed (EPERM): handles must be closed first | skip |  |  |
| tests/integration/windowsRename.test.ts | the promise API behaves the same (EPERM onto an existing directory) | skip |  |  |
| tests/integration/windowsRename.test.ts | mkdir, open wx and link refuse existing names (EEXIST) | skip |  |  |
| tests/integration/windowsRename.test.ts | a directory cannot be flushed through Node on Windows (fsync on a directory handle fails) | skip |  |  |
| tests/integration/windowsRename.test.ts | hard links are visible through the link count | skip |  |  |
| tests/integration/windowsRename.test.ts | the read-only attribute does not prevent deletion through Node (accident protection only) | skip |  |  |
| tests/unit/codeLocation.test.ts | queries the derived code root by default and only reports tokens | fail | A1 eb15e33 | The input did not match the regular expression /^[A-Za-z]:\\/. Input: <scratch worktree path> |
| tests/unit/productionGate.test.ts | default storage verification (real, read-only) refuses while the data folder does not exist | fail | A1 eb15e33 | Expected values to be strictly equal: + actual - expected  + 'storage location |

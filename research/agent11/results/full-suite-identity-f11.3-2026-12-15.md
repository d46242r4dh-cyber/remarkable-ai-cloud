# Full-suite failure identity comparison — F11.3 (2026-12-15)

Environment: cloud Linux container, Node 24.22.3, `node --test --test-concurrency=1 --test-timeout=60000 "tests/**/*.test.ts"` (the repository `test` script). **These are cloud measurements, not Windows measurements.**

| Tree | Tests | Pass | Fail | Skipped |
|---|---|---|---|---|
| `main` baseline `ed69d20` | 743 | 631 | 100 | 12 |
| Agent 11 branch (F11.3, before final commit) | 942 | 830 | 100 | 12 |

Difference: +199 tests, all Agent 11, all passing. **The 100 failing test identities (file :: test name) are identical** between the two trees (`diff` empty). They lie in six Agent 1 integration files and keep the earlier attribution: pre-existing Agent 1 Windows-dependent storage and export tests that fail in this Linux container. Agent 11 did not change them.

| File | Failing tests |
|---|---|
| `tests/integration/cliCommands.test.ts` | 4 |
| `tests/integration/experimentRun.test.ts` | 4 |
| `tests/integration/exportPdf.test.ts` | 28 |
| `tests/integration/remediation1c7a.test.ts` | 5 |
| `tests/integration/snapshotStore.test.ts` | 26 |
| `tests/integration/storageRoot.test.ts` | 33 |

## Failing identities (both trees)

- tests/integration/cliCommands.test.ts :: ✖ a missing or invalid allowlist file is CONFIG_INVALID (exit 5); nothing is created or sent
- tests/integration/cliCommands.test.ts :: ✖ loopback E2 at d = 0: confirmation, then root listing, download, root listing; one snapshot
- tests/integration/cliCommands.test.ts :: ✖ loopback export (all gates satisfied synthetically): exact request sequence, one snapshot, private output
- tests/integration/cliCommands.test.ts :: ✖ the export lock is released after success and after failure
- tests/integration/experimentRun.test.ts :: ✖ a failed download stops the experiment before the post-export listing; nothing is published
- tests/integration/experimentRun.test.ts :: ✖ an allowlist whose path differs from the plan cannot use the sequence for other requests
- tests/integration/experimentRun.test.ts :: ✖ d = 0: root listing, download, root listing; one snapshot published
- tests/integration/experimentRun.test.ts :: ✖ d = 2 with a promoted nested form (simulated): d + 3 requests in the exact order
- tests/integration/exportPdf.test.ts :: ✖ ModifiedClient changed between the listings
- tests/integration/exportPdf.test.ts :: ✖ ModifiedClient known before, unknown after (and the reverse)
- tests/integration/exportPdf.test.ts :: ✖ a body that is not a PDF despite the header: PDF_INVALID
- tests/integration/exportPdf.test.ts :: ✖ a client without download access: no request
- tests/integration/exportPdf.test.ts :: ✖ a closed or cancelled context: no request
- tests/integration/exportPdf.test.ts :: ✖ a document in a folder: exact request sequence, manifest schema 1, read-only snapshot
- tests/integration/exportPdf.test.ts :: ✖ a document in the root (no-slash form policy): parent null, post-export root listing
- tests/integration/exportPdf.test.ts :: ✖ a document not on the allowlist: no request, no storage change
- tests/integration/exportPdf.test.ts :: ✖ a download above the size cap: TOO_LARGE before the body
- tests/integration/exportPdf.test.ts :: ✖ a folder path the policy cannot list: no request
- tests/integration/exportPdf.test.ts :: ✖ a publication collision: refused, the existing directory untouched, nothing of the run kept
- tests/integration/exportPdf.test.ts :: ✖ a root document also exports with a policy that has no nested-listing form
- tests/integration/exportPdf.test.ts :: ✖ a second export with identical bytes records sameBytesAs and keeps both snapshots
- tests/integration/exportPdf.test.ts :: ✖ a truncated PDF (valid header, cut tail): PDF_INVALID
- tests/integration/exportPdf.test.ts :: ✖ an incomplete download: DOWNLOAD_INCOMPLETE
- tests/integration/exportPdf.test.ts :: ✖ cancellation after the manifest is written but before publication: nothing published
- tests/integration/exportPdf.test.ts :: ✖ cancellation during the download: CANCELLED, nothing kept, lock released
- tests/integration/exportPdf.test.ts :: ✖ cancellation during the post-export listing: CANCELLED (not reported as unconfirmed)
- tests/integration/exportPdf.test.ts :: ✖ cancellation while a listing request is waiting for its response
- tests/integration/exportPdf.test.ts :: ✖ errors carry no names, identifiers, paths or raw tablet text
- tests/integration/exportPdf.test.ts :: ✖ no names reach the store, the outcome or the manifest
- tests/integration/exportPdf.test.ts :: ✖ not enough command requests left for the whole sequence: no request
- tests/integration/exportPdf.test.ts :: ✖ storage preflight failures (lock present, low disk space): no request, lock not broken
- tests/integration/exportPdf.test.ts :: ✖ the authorization is not reusable after a failed export (a new command must start over)
- tests/integration/exportPdf.test.ts :: ✖ the entry disappears, changes kind or moves to another parent
- tests/integration/exportPdf.test.ts :: ✖ the overall deadline during the export: TIMEOUT (command-deadline), nothing kept
- tests/integration/exportPdf.test.ts :: ✖ the post-export listing fails: EXPORT_UNCONFIRMED
- tests/integration/exportPdf.test.ts :: ✖ unknown ModifiedClient before and after: published as "unknown" (not proof of anything)
- tests/integration/remediation1c7a.test.ts :: ✖ a test root never overlaps the real project, even if the temporary directory pointed there
- tests/integration/remediation1c7a.test.ts :: ✖ exportPdf with a physical download experiment client refuses before any request or authorization
- tests/integration/remediation1c7a.test.ts :: ✖ the CLI run as a separate process with the marker set still refuses export and physical experiments (exit 4, nothing created)
- tests/integration/remediation1c7a.test.ts :: ✖ the same root is accepted inside the test runner (the gate is the only difference)
- tests/integration/remediation1c7a.test.ts :: ✖ with the marker set, production storage stays disabled and test roots stay confined
- tests/integration/snapshotStore.test.ts :: ✖ a directory appearing at the destination before the rename: nothing is replaced, nothing published
- tests/integration/snapshotStore.test.ts :: ✖ a disk write failure is reported without paths; the staging is discarded
- tests/integration/snapshotStore.test.ts :: ✖ a hard-linked staged file is not published
- tests/integration/snapshotStore.test.ts :: ✖ a junction as the root, or below a junction, is refused
- tests/integration/snapshotStore.test.ts :: ✖ a junction inside the data root is refused and its target is never written
- tests/integration/snapshotStore.test.ts :: ✖ a lock is released only by its own run
- tests/integration/snapshotStore.test.ts :: ✖ a root inside a synchronized (OneDrive) folder is refused
- tests/integration/snapshotStore.test.ts :: ✖ a second export creates a new snapshot; nothing is overwritten; equal bytes are recorded only
- tests/integration/snapshotStore.test.ts :: ✖ a snapshot filed under another document key is unverifiable and refuses exports of that key
- tests/integration/snapshotStore.test.ts :: ✖ a snapshot whose PDF size disagrees with its manifest is corrupt
- tests/integration/snapshotStore.test.ts :: ✖ a staging directory that changed is not published
- tests/integration/snapshotStore.test.ts :: ✖ a test root must be a normalized drive path inside the temporary directory
- tests/integration/snapshotStore.test.ts :: ✖ an existing entry at the destination is refused by the final check
- tests/integration/snapshotStore.test.ts :: ✖ an existing lock (another export or a stale lock) refuses the export and is never broken
- tests/integration/snapshotStore.test.ts :: ✖ cancellation stops writing; one write at a time
- tests/integration/snapshotStore.test.ts :: ✖ free disk space must cover the size cap plus 1 GiB
- tests/integration/snapshotStore.test.ts :: ✖ leftovers, part files and corrupt snapshots are reported, counted in usage, and left untouched
- tests/integration/snapshotStore.test.ts :: ✖ limits are re-checked under the lock before staging (usage that appeared after preflight)
- tests/integration/snapshotStore.test.ts :: ✖ one snapshot: streamed, hashed, validated, manifest written, published with one rename
- tests/integration/snapshotStore.test.ts :: ✖ the manifest contains no names and must match the staged file
- tests/integration/snapshotStore.test.ts :: ✖ the per-document snapshot limit (20, any state) refuses a new export
- tests/integration/snapshotStore.test.ts :: ✖ the size cap is enforced while streaming; the run discards only its own staging
- tests/integration/snapshotStore.test.ts :: ✖ the total usage limit (1 GiB, including the size cap) refuses a new export
- tests/integration/snapshotStore.test.ts :: ✖ the walk is bounded: too many entries refuse the export
- tests/integration/snapshotStore.test.ts :: ✖ two cooperating exports cannot hold the lock at once
- tests/integration/snapshotStore.test.ts :: ✖ unexpected entries, links and hard links are anomalies that refuse exports
- tests/integration/storageRoot.test.ts :: ✖ a configured OneDrive folder containing the project is refused
- tests/integration/storageRoot.test.ts :: ✖ a directory in place of the file is refused
- tests/integration/storageRoot.test.ts :: ✖ a failed or malformed query refuses with location-unverified (fail closed)
- tests/integration/storageRoot.test.ts :: ✖ a file where the data directory should be is refused
- tests/integration/storageRoot.test.ts :: ✖ a junction as the data root is refused
- tests/integration/storageRoot.test.ts :: ✖ a junction in the project path is refused (link-in-path) without following it
- tests/integration/storageRoot.test.ts :: ✖ a junctioned config directory and a hard-linked file are refused
- tests/integration/storageRoot.test.ts :: ✖ a known sync-folder name in the path is refused: Dropbox
- tests/integration/storageRoot.test.ts :: ✖ a known sync-folder name in the path is refused: Google Drive
- tests/integration/storageRoot.test.ts :: ✖ a known sync-folder name in the path is refused: Nextcloud
- tests/integration/storageRoot.test.ts :: ✖ a known sync-folder name in the path is refused: OneDrive
- tests/integration/storageRoot.test.ts :: ✖ a known sync-folder name in the path is refused: OneDrive - Synthetic Co
- tests/integration/storageRoot.test.ts :: ✖ a known sync-folder name in the path is refused: iCloudDrive
- tests/integration/storageRoot.test.ts :: ✖ a missing file is refused and NOT created (no auto-creation, no fallback)
- tests/integration/storageRoot.test.ts :: ✖ a missing project root is refused before any query
- tests/integration/storageRoot.test.ts :: ✖ a plain local directory with a clean report is accepted; nothing is created
- tests/integration/storageRoot.test.ts :: ✖ a valid file is read and parsed into an allowlist; nothing else is created
- tests/integration/storageRoot.test.ts :: ✖ an existing data root is checked and queried itself
- tests/integration/storageRoot.test.ts :: ✖ anything else in config\ is an anomaly; a linked config\ is refused
- tests/integration/storageRoot.test.ts :: ✖ cancellation during the query is not hidden as a verdict
- tests/integration/storageRoot.test.ts :: ✖ config\ holding only the allowlist file is expected (no anomaly)
- tests/integration/storageRoot.test.ts :: ✖ empty, oversized, BOM-prefixed, non-UTF-8 and non-JSON files are refused
- tests/integration/storageRoot.test.ts :: ✖ refuses FAT32 or exFAT (not-ntfs)
- tests/integration/storageRoot.test.ts :: ✖ refuses a drive that is not ready (drive-not-ready)
- tests/integration/storageRoot.test.ts :: ✖ refuses a network drive (not-fixed-drive)
- tests/integration/storageRoot.test.ts :: ✖ refuses a removable drive (not-fixed-drive)
- tests/integration/storageRoot.test.ts :: ✖ refuses a reparse point anywhere in the path (reparse-point-in-path)
- tests/integration/storageRoot.test.ts :: ✖ refuses another owner (owner-not-current-user)
- tests/integration/storageRoot.test.ts :: ✖ refuses write access for a broad group (writable-by-broad-groups)
- tests/integration/storageRoot.test.ts :: ✖ refuses write access for another account (writable-by-other-accounts)
- tests/integration/storageRoot.test.ts :: ✖ several problems are all reported, sorted, as fixed tokens without paths
- tests/integration/storageRoot.test.ts :: ✖ the data root is <project>\data, derived from the module location only, and is not created
- tests/integration/storageRoot.test.ts :: ✖ the derivation ignores the current directory and the environment

# Private storage security (S1 section C)

> **S2 update:** Agent 5's K-1 versioned store is reviewed in [STORAGE-ACCEPTANCE.md](STORAGE-ACCEPTANCE.md), which sets acceptance requirements SA-01 to SA-14, 16 synthetic cases, and two new findings: S6-C05 (key aliasing and traversal, Medium) and S6-G10 (retained revisions keep removed learning data).

**Reviewed:**
- `main` `ed69d20`: `src/storage/snapshotStore.ts`, `storagePaths.ts`, `manifest.ts`, `src/device/windowsRouteQuery.ts` (storage query).
- Agent 1 `84c5fc5`: option S data root (`%LOCALAPPDATA%\reMarkableAIBridge\data`).
- The `PrivateStore` contract.

**Limitation:** `openSnapshotStore` refuses every non-Windows platform. NTFS, ACL, reparse-point and rename-atomicity behaviour could therefore **only be reviewed by reading the code**. Only the pure path helpers were run (S6-C04). Everything in §2 marked "Windows" needs physical verification (gate G-S1).

## 1. What is strong (verified)

- **One importer.** `snapshotStore.ts` is the only `node:fs` importer in `src/` (verified by grep), and agent areas reach persistence only through `PrivateStore`.
- **Opaque names.** Run IDs, document keys and snapshot IDs are hex or timestamp patterns. No notebook name or raw ID appears in a path.
- **Strict root form.** `checkRootPath` refuses trailing separators, forward slashes, `.`/`..`, UNC paths, `\\?\` and drive-relative forms (invariant test).
- **Component-wise containment.** `isStrictlyInside` is case-insensitive and refuses prefix look-alikes (`C:\a` vs `C:\ab`), traversal and other drives (invariant test). Derived directories refuse traversal (invariant test).
- **Option S derivation (A1 `84c5fc5`).**
  - The profile directory comes from `os.userInfo().homedir`, the process token, not from `USERPROFILE` or `LOCALAPPDATA`.
  - The result is cross-checked against the Windows known folder (`local-app-data-mismatch`).
  - Missing folders are reported, never created.
  - Production storage is still not enabled.
- **Before first use**, the plan requires: NTFS, a fixed drive, owner = the current user, no broad write ACLs, no reparse points, no sync folder, not inside a repository. It refuses on any doubt. Component-wise `lstat` and real-path checks run in Node; the rest is a fixed, read-only PowerShell query (`shell:false`, `-EncodedCommand`, path passed in an environment variable).
- **Atomic publication.** Staging is followed by a directory rename. Readers of the manifest and PDF validate size, format and hash.
- **Test roots.** Test roots must be inside the temporary directory and must not overlap the project or the production application folder (fail closed).

## 2. Weaknesses and open questions

| Topic | State | Finding |
|---|---|---|
| Symlink swap between check and open | `readSmallFile`: `lstat`, then a link-following `open` | S6-C01 (Windows, low) |
| Ancestor ACLs and owners | Target-only check for the data root | S6-C02 (Windows, low) |
| Junctions and reparse points | Counted along the path by the query; Node real-path compared | Physical verification needed |
| Hard links | `nlink` is not checked on opened files; a hard link to a file elsewhere would be read or written in place | Include `nlink === 1` in the S6-C01 fix |
| Cloud-synchronized folders | Known sync-folder names refused (code location); the data root is under LocalAppData, which is normally not synced | Verify that OneDrive Known Folder Move does not cover AppData on the owner's PC |
| Temporary files | `.part` files in staging; the preflight reports but "never deletes, moves or repairs" | Define cleanup of stale staging, owned by Agent 1 |
| Partial writes and crash recovery | Rename publication; `fsync` behaviour on Windows not verified | Physical crash test (gate G-S1) |
| Corrupted records | Manifests and allowlist strictly parsed; fail closed | — |
| Quotas | Response PDF ≤ 4 MB (Agent 2); export size checked against Content-Length; **no total data-root quota** | Recommend a total-size check before each export |
| Concurrency | `export.lock` file (cross-process, Windows `wx` semantics) for exports. **The `PrivateStore` contract has no compare-and-swap or revision** (also raised by Agent 5); Agent 4 adds process-local `withStoreLock` and checksummed envelopes, Agent 2 uses `putIfAbsent` | Contract requirement R-S2 below |
| Retention and secure deletion | Logical deletion only (accepted limitation); snapshot retention undefined | Owner decision |

## 3. Process-local versus cross-process protection

| Mechanism | Scope |
|---|---|
| Agent 2 `createRequestMutex`, delivery `running` flag | **One process only** |
| Agent 4 `withStoreLock` | **One process only** (in-memory promise chain) |
| Agent 1 `export.lock` | Cross-process (exclusive create), Windows |
| `PrivateStore.putIfAbsent` | Cross-process **only if** the production implementation uses an exclusive create on NTFS (not built) |

Until a production `PrivateStore` exists, every revision or lock guarantee in Agents 2 and 4 holds only within one process. Running two bridge processes, for example a CLI run during a future `watch`, must be prevented by a single-instance lock (requirement R-S3).

## 4. Requirements for the production `PrivateStore` (to Agent 1 and Agent 5)

- **R-S1:** per-key files under the verified data root. The key is validated (`[A-Za-z0-9._-]{1,128}`, no leading dot) and the namespace mapped to a fixed directory.
- **R-S2:** `put` uses temp-file, flush, rename. `putIfAbsent` uses exclusive create. Add `compareAndSwap(ns, key, expectedRevision, value)` or a revisioned `get`. Values have a maximum size, for example 1 MB.
- **R-S3:** a single-instance lock for the bridge process; stale-lock recovery only after the owner confirms.
- **R-S4:** opened files are verified with `handle.stat()` against `lstat` (no reparse point, `nlink === 1`, regular file).
- **R-S5:** an inventory and deletion API per namespace, so that "delete everything" can be complete (S6-G01).
- **R-S6:** physical tests on NTFS for crash during rename, concurrent `putIfAbsent`, reparse-point refusal and ACL refusal.

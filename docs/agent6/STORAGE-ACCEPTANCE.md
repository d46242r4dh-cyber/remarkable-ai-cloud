# Versioned storage: security review and acceptance requirements (S2 section D)

**Reviewed:**
- Agent 5 `claude/laughing-carson-w2zon4` at `35ddea7`: `docs/agent5/I2-CONTRACT-SPEC.md` K-1 (VersionedStore), K-3/K-4 (lifecycle), `DATA-CLASSIFICATION-RETENTION.md`, and the reference models `tests/agent5/models/versionedStore.ts` and `tests/agent5/models/lifecycle.ts`.
- This builds on [STORAGE-SECURITY.md](STORAGE-SECURITY.md) (S1, R-S1–R-S6).

**Executable checks:** `tests/security/agent6/storage.test.ts`, run against Agent 5's reference model (7 invariants pass, 3 open checks). The same cases must later run against Agent 1's real store through an adapter (§5). **The cloud model cannot show NTFS behaviour.** Everything marked *physical* needs the owner's PC.

## 1. Verdict

K-1 is a sound design:
- immutable revision files;
- a header carrying key, revision, previous revision, kind, length and SHA-256;
- compare-and-set on the expected revision;
- no fallback past a corrupt top revision;
- tombstone deletion that purges older revisions;
- explicit recognition that a Windows `rename` is not a compare-and-swap.

Two specification-level defects need a contract decision before Agent 1 implements it: S6-C05 and S6-G10. Neither blocks the design; both block production use of learning data.

## 2. Findings

### S6-C05: the key alphabet admits path references and NTFS aliases (Medium, CV at specification level, Awaiting contract decision)

**What's wrong.** K-1 allows keys matching `^[A-Za-z0-9_.-]{1,128}$` and stores revisions at `v/<namespace>/<key>/<rev>`. The alphabet admits:
- **`.`, `..` and `...`.** `path.win32.join('v','ns','..','1')` is `v\1`, which escapes the namespace directory. A key of `..` in one namespace addresses another namespace's files.
- **Case variants.** NTFS is case-insensitive by default, so `Ledger` and `ledger` are two logical keys but one directory. They share revision files, so a compare-and-set on one silently interleaves with the other.
- **Trailing dots.** Win32 strips them, so `a.` and `a` are the same directory.
- **Reserved device names:** `CON`, `NUL`, `AUX`, `PRN`, `COM1`–`COM9`, `LPT1`–`LPT9`, also with an extension (`aux.txt`). Opening them reaches a device, not a file.

**Reproduction.** `S6-C05` and `S6-C05b` in `storage.test.ts` fail as TODOs. The model accepts `.`, `..`, `CON`, `a.` and both of `Ledger`/`ledger`. The test message shows the Win32 path (`v\ns\1`).

**Precondition.** Keys are produced by code, not users. Today's derived keys (hash-based ledger keys, `scope.<hash>`) are safe. The risk is a future key derived from a name, and the fact that the contract promises safety it does not provide.

**Fix (contract).**
- Lowercase-only alphabet `^[a-z0-9][a-z0-9_-]{0,127}$`, with no dots; or allow dots only between alphanumerics (`^[a-z0-9]+([._-][a-z0-9]+)*$`).
- Reject Windows reserved names, with or without an extension.
- Agent 1's store re-validates every key (defence in depth) and checks that the final path is strictly inside the namespace directory (`isStrictlyInside`, already in Agent 1's code).
- Agent 5's existing invalid-key test (`''`, `../x`, `a/b`, `a\b`, 129 characters) should add these cases.

### S6-G10: content-removing rewrites leave the removed data in retained revisions (Low-Medium, CV at specification level, Awaiting contract decision)

**What's wrong.** `retainedRevisions = 4`. Whole-key `delete()` purges every revision, which is correct and tested. But "delete a topic", "apply retention", "forget one card" and "disable conversation memory for a notebook" are **rewrites** through `compareAndSet`. After such a rewrite, up to three older revisions still contain the removed learning data, in clear text, on disk. That contradicts DATA-CLASSIFICATION rule 2 (deletion of C5/C6/C7 data must leave nothing readable through the application's own storage).

**Reproduction.** `S6-G10` in `storage.test.ts` fails as a TODO. After the topic is removed by a rewrite, the marker is still present in the simulated filesystem.

**Fix (contract), either of:**
1. Learning namespaces (C5 learning memory, C6 saved study materials, C7 conversation memory) use `retain = 1`, so the previous revision is removed as soon as the new one is committed and verified.
2. `compareAndSet(..., { purgeOlder: true })` is mandatory for every write that removes content; the namespace policy is simpler to audit.

Recovery of older versions then remains available for operational records (C4: ledger, lock, delivery), where it is useful, and not for learning data, where it is a privacy defect.

**No forensic claim.** Even with the fix, deleted bytes may remain:
- in NTFS free clusters;
- in the `$LogFile` journal;
- in Volume Shadow Copies or System Restore points;
- in backups (OneDrive, File History);
- in SSD over-provisioned blocks.

The user interface must say "removed from the application's storage" and never "securely erased". Owner guidance: keep the data root outside synced or backed-up folders (S1 R-S2 already requires that check).

## 3. Review of each topic

| Topic | K-1 / model behaviour | Verdict | Acceptance requirement |
|---|---|---|---|
| Atomicity | Revision file written to a temp file, then published; header checksum covers the body | Pass (model) | **SA-01** Publication must use an exclusive create of the final revision name: `CreateFile` with `CREATE_NEW`, `link()` (hard link from the temp file) or a commit marker. Never `rename` over an existing name. Physical test: two processes race the same `rev+1`; exactly one wins |
| Interrupted writes | `crash-after-temp-write` and `crash-mid-temp-write` leave the old value readable and a leftover temp file | Pass (test "an interrupted temp write…") | **SA-02** Startup sweeps leftover temp files older than the lock holder. A temp file is never read as data |
| Torn publish | Top revision fails its checksum, so the record is `corrupt`; no fallback; further writes refused | Pass (test "a torn top revision…") | **SA-03** Corrupt means **fail closed per record class**: lock state corrupt → **locked**; ledger entry corrupt → **suppress that command** (no answer) and report; delivery record corrupt → **needs-owner**, never re-upload; learning record corrupt → memory reads as disabled for that scope. Owner repair only, never silent fallback |
| Power-loss rollback | K-1 notes the risk | **Open risk** | **SA-04** After a power loss, NTFS metadata journaling can expose an **older but valid** state: a revision file that was durable while the newer one was not. For the lock record, that can roll an AI lock back to unlocked. Required mitigations: (a) `FlushFileBuffers` on the file **and** the directory before reporting a lock or lock epoch as written; (b) the lock epoch is monotonic and also recorded in a second record (the ledger's epoch high-water mark), so a lock state older than the newest ledger epoch is treated as **locked**; (c) physical test P-ST-4 (pull power, or kill the VM) |
| Concurrency | CAS on the expected revision; a stale writer loses | Pass (test "a stale writer…") | **SA-05** Every read-modify-write in agent code (decks, learning memory, sessions, ledger) uses `compareAndSet` with the revision it read, and handles a conflict by re-reading. This closes S6-G05 and S6-D06 at the storage layer |
| Revision conflicts | `compareAndSet` returns `false` | Pass | **SA-06** A conflict is never retried blindly with the same value. The caller re-reads and re-applies its change. Delete versus update: a stale delete loses (tested) |
| Corruption | Header with SHA-256 | Pass | **SA-07** Size limit checked before reading (64 KiB in the model, `MAX_VALUE_BYTES`); oversized refused (tested); header fields validated strictly |
| Containment | `v/<ns>/<key>/<rev>` | **Fail (S6-C05)** | **SA-08** Key alphabet fixed (S6-C05). Final path proven strictly inside the data root after resolution |
| Link substitution | Not in the model | Requirement | **SA-09** Every open uses no-follow semantics: refuse reparse points (junctions, symlinks, mount points) on every path component below the data root; refuse files with `nlink > 1` except during the hard-link publish step; compare the volume serial and file id before and after open. S1 S6-C01 (`lstat` then `open`) must be fixed the same way |
| Ancestor permissions | Not in the model | Requirement | **SA-10** The data root and **every ancestor up to the profile directory** must not be writable by other users (S1 S6-C02). Check at startup; refuse to run otherwise |
| Retention | `retain = 4`, `prune` | **Fail for learning data (S6-G10)** | **SA-11** Per-class retention: C4 operational records keep 4 revisions; C5/C6/C7 keep 1 (§2) |
| Deletion | Tombstone plus purge of older revisions | Pass (tests "whole-key deletion…", "stale write after deletion cannot resurrect") | **SA-12** "Delete all learning data" deletes every C5, C6 and C7 key, and **never** C4 operational records (lock, ledger, delivery), so a deletion cannot unlock the AI or re-arm an answered command |
| Older-version recovery | Not offered beyond retained revisions | Pass | **SA-13** No "undo delete" for learning data. Operational recovery (C4) is owner-only and logged |
| Operational records | C4 kept | Pass | **SA-14** C4 records hold no notebook text: hashes, epochs, states and timestamps only. That keeps them outside learning-data deletion without a privacy cost |

## 4. Synthetic acceptance cases (for Agent 1's implementation)

Each case runs against the real store in a scratch directory, with synthetic values only. Cases 1–10 run in the cloud (Linux semantics); cases 11–16 are physical (NTFS).

| # | Case | Expected |
|---|---|---|
| 1 | Two writers, same expected revision | Exactly one `true` |
| 2 | Write with a stale revision | `false`, value unchanged |
| 3 | Crash after temp write (process exit) | Old value readable; temp file swept on restart |
| 4 | Truncate the top revision file | `corrupt`; write refused; per-class fail-closed mapping (SA-03) |
| 5 | Flip one body byte in the top revision | `corrupt` (checksum) |
| 6 | Keys `.`, `..`, `CON`, `a.`, `Ledger`/`ledger` | Refused (S6-C05) |
| 7 | Topic removed by rewrite in a C5 namespace | No file under the data root contains the marker (S6-G10) |
| 8 | Delete, then a stale writer with the old revision | `false`; tombstone stays |
| 9 | "Delete all learning data" with lock and ledger present | C5–C7 gone; lock state and ledger byte-identical |
| 10 | Corrupt lock record | Reads as locked |
| 11 | Junction or symlink replacing `v/<ns>` between check and open | Refused |
| 12 | Hard link to a revision file from outside the root | Refused (`nlink`) |
| 13 | Data root ancestor writable by `Users` | Startup refused |
| 14 | Two processes publish `rev+1` concurrently, 1,000 times | Exactly one winner each time |
| 15 | Power loss (VM reset) during a lock write, 20 times | Never unlocked when a lock was requested and reported written |
| 16 | Data root inside OneDrive or another synced folder | Startup refused, or a warning that needs owner acknowledgement |

## 5. Adapter for the real store

`storage.test.ts` uses the model's interface: `new VersionedStoreModel(fs, writer)`, `read`, `compareAndSet(key, expected, value, {fault})`, `delete` and `leftovers`. When Agent 1's store exists, a small adapter in `tests/security/agent6/` can run the same invariants against it. Fault injection can be replaced by process kills on the PC. Agent 6 will write the adapter when the store lands on a branch it is authorized to review.

## 6. S3 additions (Agent 5 I4 `b638432`..`33c3a1f`, Agent 1 `be2bd55`)

**Agent 5 I4.**
- The key pattern is still `^[A-Za-z0-9_.-]{1,128}$`, and `retainedRevisions` is still 4. C05 and G10 therefore remain *Awaiting contract decision*.
- The reference fixtures (`tests/fixtures/agent5/contracts/*`) are now exercised by `contractFixtures.test.ts` and the `storage.test.ts` S3 block.

| Case | Result | Status |
|---|---|---|
| Separators, ADS (`a:b`), whitespace, control characters, non-ASCII, empty key | refused | invariant |
| Unicode normalization collisions (NFC/NFD, full-width, look-alikes) | impossible: ASCII-only pattern | invariant |
| Reserved device names with extensions or suffixes: `PRN`, `prn.log`, `COM9`, `LPT1.x`, `CONIN$`, `nul.` | accepted | **S6-C05c** TODO |
| Trailing dots `k.`, `k..` (Windows strips them → alias of `k`) | accepted | S6-C05c TODO |
| Case collision `Ledger` / `ledger` | accepted (S2 C05) | TODO |
| Retention rewrite of a learning record | the removed value stays in older revisions | **S6-G10b** TODO |
| Lock-state rollback (an older lock record restored) | re-opens an earlier epoch | **S6-D08** TODO (activation suite) |
| `cleanupVerdict` | protected classes (lock, ledger, delivery) never eligible | invariant |
| `compactLedger` | keeps every key | invariant |
| `deleteAllLearningData` | removes only learning-data records | invariant |
| Interrupted transaction, concurrent writers | needs a real store with compare-and-swap; mock only covers single process | P-ST-4, P-ST-5 |

**Required key rule (C-S3-2):**
- `^[a-z0-9][a-z0-9_-]{0,127}$`;
- Windows reserved base names (`CON`, `PRN`, `AUX`, `NUL`, `COM0`–`COM9`, `LPT0`–`LPT9`, `CONIN$`, `CONOUT$`, `CLOCK$`) refused, with or without any extension;
- no dots;
- keys unique case-insensitively within a namespace.

The rule is enforced in the contract validator *and* in Agent 1's store. The store must not rely on the validator alone.

**Deletion terms (C-S3-3):**
- **Logical deletion:** the record is gone from every read path.
- **Revision cleanup:** older revisions of deleted learning data are purged in the same operation.
- **Backup retention:** owner-made copies outside the app are not reached, and the app says so.
- **Forensic erasure:** never promised. NTFS, SSD wear levelling, the OS page cache and shadow copies can retain data.

**Agent 1 B2 preparation (`be2bd55`).**
- Production storage opens only when `PRODUCTION_STORAGE_ENABLED` is true (it is `false`). It also needs a single-use verification no older than 60 s from the real Windows query, and the path chain is re-checked on open.
- Injected queries can never produce an opening verification.
- No finding. The 60 s window against a same-user process falls under Agent 1's documented L34.

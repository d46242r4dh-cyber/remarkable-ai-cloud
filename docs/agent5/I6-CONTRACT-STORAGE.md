# I6: storage contract proposal (Part B)

Status: **PROPOSED** (OD-2). It is not a shared-contract change and not a production store. Agent 1
owns the production store, Agent 4 the learning namespaces on top of it, and Agent 6 verification.

Executable form: `tests/agent5/models/storeContract.ts` with 17 tests in
`tests/agent5/storeContract.test.ts`. Each safety rule there has a positive control, and the I6
mutation check showed that removing a rule fails at least one test (I6-VERIFICATION §3). The I2
model `versionedStore.ts` and its 15 tests are kept unchanged.

## 1. Interface

TypeScript sketch. Promise-returning in production; the model is synchronous.

```ts
type DataClass = 'ledger' | 'lock' | 'learning' | 'preferences' | 'memory' | 'transient';
type RevisionId = string;                       // opaque; compare for equality only

type Read =
  | { status: 'absent';  generation: number }
  | { status: 'deleted'; generation: number; id: RevisionId }
  | { status: 'ok';      generation: number; id: RevisionId; value: Uint8Array }
  | { status: 'corrupt'; generation: number; revision: number };

type WriteResult = { ok: true; id: RevisionId } | { ok: false; reason: 'conflict' | 'stale-generation' | 'lost-race' };

interface PrivateStore {
  read(ns: string, key: string, signal: AbortSignal): Promise<Read>;
  compareAndSet(ns: string, key: string, cls: DataClass, expected: RevisionId, value: Uint8Array, signal: AbortSignal): Promise<WriteResult>;
  putIfAbsent(ns: string, key: string, cls: DataClass, observedGeneration: number, value: Uint8Array, signal: AbortSignal): Promise<WriteResult>;
  delete(ns: string, key: string, cls: DataClass, expected: RevisionId, signal: AbortSignal): Promise<WriteResult>;
  redact(ns: string, key: string, cls: DataClass, expected: RevisionId, replacement: Uint8Array, signal: AbortSignal): Promise<WriteResult>;
  backup(ns: string, key: string, cls: DataClass): Promise<boolean>;
  repair(ns: string, key: string, cls: DataClass, action: 'restore-backup' | 'tombstone', ownerAuthorizationId: string): Promise<WriteResult>;
  recover(): Promise<{ leftovers: string[]; completedDeletions: string[] }>;
  keys(ns: string): AsyncIterable<string>;
  readonly limits: { maxValueBytes: 65536; keyPattern: '^[a-z0-9][a-z0-9_-]{0,127}$'; retention: Record<DataClass, number> };
}
```

### Agent 4's interface at `b9eef59`

Agent 4 targets `compareAndSet(ns, key, expected: number, value | null, signal): Promise<boolean>`.

The differences are additive:

- Revision **id** instead of a number. A number alone cannot tell two writers apart after a
  deletion restarts numbering.
- Explicit `putIfAbsent` with a generation, instead of `expected = 0`.
- Deletion as its own call, instead of `value = null`.
- A typed failure reason instead of `false`.

An adapter from Agent 4's form is straightforward: `false` = any of the three reasons.

## 2. Rules

| Rule | Text | Source | Test |
|---|---|---|---|
| ST-1 | **Atomic CAS.** A write succeeds only if the current revision id equals `expected`; publish is an exclusive create of the next revision name (never a replacing rename) | K-1, S6-G11 | cross-process CAS; publish-window race (`lost-race`) |
| ST-2 | **Put-if-absent** succeeds only if the key is absent or deleted **and** the caller observed the current generation | S6-D06 on disk, Agent 4 create-only | put-if-absent conflict; stale put-if-absent |
| ST-3 | **Revision ids** carry generation, revision, digest prefix and writer id. Callers never parse them | cross-process conflict detection | revision ids test |
| ST-4 | **Deletion generation.** Deletion writes a tombstone, then an exclusive generation marker `n+1`, then removes older revisions and the store's backups. Markers are never removed. A writer that observed generation `n` is rejected (`stale-generation`), even after every record of the key has been purged | C-S3-3, Agent 4 epoch rule | stale writer after deletion |
| ST-5 | **Content-removing rewrite** (`redact`) replaces the value and removes every older revision and backup. Publication is non-destructive in every class: the new revision is created exclusively before an older one is removed | C-S3-3 revision cleanup | redact test with control |
| ST-5b | **Revision retention per class:** ledger, lock and preferences keep the current revision + 3; learning, memory and transient data keep only the current revision (C-S3-3 "retainedRevisions = 4 only for non-learning namespaces"; H-31) | C-S3-3, H-31 | revision retention test |
| ST-6 | **Backup retention per class:** ledger 8, lock 4, learning 4, preferences 2, memory 0, transient 0. Corrupt data is never backed up | C-S3-3 backup retention | retention test |
| ST-7 | **Corruption.** A top revision that fails validation reads `corrupt`. It is never skipped in favour of an older revision. Writes refuse with `CORRUPT` | K-1 | corrupt test |
| ST-8 | **Repair** is explicit and needs an owner authorization id. `restore-backup` accepts only a backup of the **current** generation; otherwise the key becomes deleted (no resurrection) | — | two repair tests |
| ST-9 | **Crash recovery.** Leftover temporary files are reported and removed, never published. An interrupted deletion (tombstone without marker, or history still present) is completed | K-1 | two recovery tests; torn publish |
| ST-10 | **Windows-safe keys:** `^[a-z0-9][a-z0-9_-]{0,127}$`, plus refusal of `con`, `prn`, `aux`, `nul`, `com0-9`, `lpt0-9`. Uppercase, dots, spaces and `$` are impossible by the pattern. Writer ids follow `^[a-z0-9][a-z0-9-]{0,31}$` | C-S3-2 | Windows key test |
| ST-11 | **Lock high-water mark.** Epochs strictly increase. The mark is a set of exclusive markers stored separately from the lock record. An epoch below the mark, a missing record after any lock, or a corrupt record → locked | C-S3-1, S6-D08 | [I6 lock] |

## 3. What the reference model does not prove

- **Windows primitives.** The atomic no-replace publish on NTFS, flush ordering and power loss are
  Agent 1's Windows work. They are not provable in Linux CI (`AGENT1-COORDINATION-HANDOFF.md` §7).
- **Cross-process behaviour on a real filesystem.** The model uses one simulated filesystem shared
  by two writers.
- **Lease expiry with clock skew.** The delivery reservation is in `I6-CONTRACT-DELIVERY.md`.
- **Agent 4's compensation step** (re-check the epoch and opt-in after a write). It is compatible
  with ST-4, because a write after deletion fails with `stale-generation` before any compensation is
  needed. Compensation stays a second safety layer.

## 4. Compatibility status

| Implementation | Status |
|---|---|
| Agent 1 `be2bd55` (`store.compat`) | 2 pass, 9 skip (interfaces absent), 2 todo. Unchanged from I5. No CAS and no generations yet |
| Agent 4 `b9eef59` CAS preparation | Tested by Agent 4 against its own synthetic K-1 model only. Not wired into the engine. S6-G11/G11b remain open (Agent 6 sweep) |
| Agent 4 key pattern | Allows uppercase and dots. **Inconsistent** with ST-10 / C-S3-2 |

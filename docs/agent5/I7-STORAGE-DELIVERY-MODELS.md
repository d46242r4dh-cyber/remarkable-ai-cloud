# I7: storage and delivery reference models (Part E)

Status: **test-only synthetic reference models.** They define and check the behaviour proposed in
OD-2, OD-4b, OD-7, OD-8 and OD-9. They are not production code. They run in one process and simulate
several processes, crashes and power loss. They **do not replace** Agent 1's Windows verification
with real processes, or Agent 6's independent verification.

## 1. Models

| Model | File | New in | What it models |
|---|---|---|---|
| Versioned CAS store | `tests/agent5/models/storeContract.ts` | I6, extended in I7 | Revision-id CAS, generation-bound put-if-absent, deletion generations, redaction, per-class revisions and backups, explicit repair, crash recovery, lock high-water mark. I7 adds `effectiveLockStrict` (S6-D08e) |
| Durable file system | `tests/agent5/models/durableFs.ts` | **I7** | Per-file content and name durability. `powerLossOutcomes()` enumerates every crash state: non-durable names lost or kept; non-durable content full, truncated or empty; unsynced removals undone. The publish protocol (write temp, file sync, exclusive link, directory sync, acknowledge) and lock epochs over it |
| Delivery journal (single record) | `tests/agent5/models/deliveryJournal.ts` | I6, extended in I7 | States, claims, attempts, reconciliation, regeneration, owner actions. I7 adds `storeRenderedVerified` (S6-I04c) |
| Delivery journal on the store | `tests/agent5/models/journalStore.ts` | **I7** | Two coordinators sharing one `ContractStoreModel`. Durable `uploading` before the transport; leases; crashes; cancellation; a non-idempotent tablet with lost confirmations and **delayed listing visibility**; reconciliation by a stable key. Seeded random schedules |
| Recognition coverage | `tests/agent5/models/recognitionCoverage.ts` | **I7** | Part F (see `I7-CONTRACT-RECOGNITION.md`) |

## 2. Coverage of the Part E list

| Part E item | Where | Cases |
|---|---|---|
| Concurrent writers | `storeContract` cross-process CAS; `journalStore` two coordinators | 2 + 400 schedules |
| Atomic creation | `storeContract` put-if-absent; `journalStore` `Coordinator.create`; `durableFs` `createExclusive` / `linkExclusive` | 1 + schedules + durable publish |
| CAS conflicts | `storeContract` (conflict, stale-generation, lost-race) | 3 |
| Interrupted writes | `durability` (11 tests) publish at every stop point 0..4; `storeContract` crash recovery and torn publish | 1 (all points × all outcomes) + 3 |
| Power-loss recovery | `durability`: every power-loss outcome of every interruption point | 4 |
| Stale records | `storeContract` stale writer after deletion; `journalStore` negative control `unsafeClaim` (a stale read then a blind write gives a duplicate) | 1 + 1 |
| Lock-epoch rollback | `storeContract` [I6 lock]; `durability` interrupted unlock in both write orders, lost lock without directory sync, torn lock record, empty store; `i7ModelFixes` D08e | 1 + 6 + 2 |
| Deletion generations | `storeContract` stale writer, repair never resurrects | 2 |
| Learning-data retention | `storeContract` per-class revisions (learning 1) and backups (learning 4, memory 0); deletion and redaction remove backups; `durability`: an unsynced deletion can come back, and after a directory sync it does not | 4 + 1 |
| Cancelled responses | `journalStore`: no upload after a durable cancellation (400 schedules); `deliveryJournal` cancellation cases | 1 + I6 cases |
| Ambiguous delivery | `journalStore` lost confirmations and delayed visibility; `deliveryJournal` J-rules | 400 schedules + 22 |
| Stable reconciliation keys | `journalStore`: deterministic; independent of process and time; different for another request or other bytes | 1 |
| Corrupted stored PDFs | `deliveryJournal` D-16 (needs-owner, no upload); `i7ModelFixes` I04c (substituted first bytes never bound) | I6 + 2 |
| Duplicate prevention | `journalStore` invariant "≤ 1 document per request" over 400 schedules; negative controls give duplicates | 1 + 2 |
| Restart recovery | `journalStore`: a record left `uploading` by a crashed process becomes `uncertain`, is reconciled, and is never re-sent | 1 |

## 3. Invariants checked in every `journalStore` schedule

1. At most one document per request on the tablet. **No duplicate.**
2. `delivered` only when the document exists. **No delivered-without-document.**
3. While a document exists, the record is never in a state from which an upload can start
   (`rendered` or `claimed`). **Nothing re-uploadable once delivered.**
4. No upload starts after the request's durable cancellation.

The schedules are not vacuous: across the 400 seeds the outcomes include `delivered`, `needs-owner`
and `abandoned` (checked by a test).

## 4. Conservative failure handling (as the assignment requires)

- **An absent listing result is never proof of non-delivery.** In the model, a reconciliation that
  finds nothing goes to `needs-owner`, never back to `rendered`.
  - The negative control `trustAbsent` sends it back to `rendered` and produces duplicates, because
    the tablet's listing is eventually consistent.
- `uploading` is written durably **before** the transport call. Recovery turns an expired
  `uploading` into `uncertain`, never into `rendered`.
  - Mutation: recovering to `rendered` is caught.
- A lost confirmation becomes `uncertain`, never `rendered`. Mutation caught.
- A holder never starts a transport on an expired lease (defence in depth beside the CAS). Mutation
  caught by a direct test, because the CAS alone already prevents the duplicate in random schedules.

## 5. What the durability model shows for implementers

| Protocol | Result over all power-loss outcomes |
|---|---|
| durable (file sync, link, directory sync, acknowledge) | Reads the old or the new revision; never corrupt; an acknowledged write is never lost |
| no file sync | Some outcome reads **corrupt** (negative control) |
| no directory sync | Some outcome loses an **acknowledged** write (negative control) |
| unlock: mark first, or record first | Never unlocked in the old epoch. An interrupted unlock reads locked (`rollback` or `ahead`) |
| lock written without directory sync | Can be lost and read unlocked (negative control). This is why OD-4b requires the durable protocol |
| lock written without file sync | Torn states read **locked** (`corrupt`), never unlocked |
| empty store, no baseline | Reads **locked** (`no-baseline-record`) in every outcome until an unlocked baseline is durably written (S6-D08e; the I7 strict rule, also used by `lockDecision`) |
| deletion without directory sync | Deleted data can come back after power loss. **Delete-all must sync directories before confirming** |

Mapping these steps onto Windows calls is Agent 1's work (H1-4) and is unverified.

## 6. Mutation checks (I7)

Each mutant was applied, the focused test file run, and the source restored.

| File | Mutant | Failures |
|---|---|---|
| durableFs | publish without the file sync | 3 |
| durableFs | publish without the directory sync | 6 |
| durableFs | `ahead` epoch (record above the mark) treated as current | 1 |
| durableFs | corrupt lock record read as unlocked | 1 (after adding the torn-lock test; 0 before) |
| durableFs | directory sync does not clear pending removals | 1 |
| durableFs | removals never pending (deletion always durable) | 1 |
| durableFs | absent lock record on an empty store read as unlocked (S6-D08e) | 1 |
| journalStore | recover `uploading` → `rendered` | 2 |
| journalStore | cancellation check in `send` removed | 1 |
| journalStore | lease check in `send` removed | 1 (after adding the direct lease test; 0 before) |
| journalStore | lost confirmation → `rendered` | 1 |
| storeContract | strict absent → unlocked on a fresh store | 1 |
| deliveryJournal | derivation check in `storeRenderedVerified` removed | 1 |
| recognitionCoverage | unknown expected count ignored | 1 |
| recognitionCoverage | pressure allowed as original | 1 |
| recognitionCoverage | LOCK requires complete coverage | 1 |
| recognitionCoverage | uncalibrated UNLOCK allowed | 1 |
| recognitionCoverage | shared page-tree node allowed | 1 |

Every mutant was killed.

## 7. Limits

- The models are synthetic, single-process simulations. Their file system is a model; it is not NTFS.
- They say nothing about Windows `FlushFileBuffers` or directory-handle semantics, antivirus
  interference, or real process crashes.
- The tablet model is an assumption: non-idempotent upload, lost confirmations, delayed visibility.
  Real tablet behaviour is unverified, and physical upload is not authorized.

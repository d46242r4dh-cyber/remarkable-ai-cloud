# K-1 storage integration: adapter proposal (Agent 4, batch 5)

Status: **proposal, synthetic verification only.** No production store exists. Agent 1's branch at
`8ba73ce` still offers only `get`, `put`, `putIfAbsent`, `delete` and `keys` (`src/contracts/store.ts`).
S6-G11, G11b and the cross-process part of D-08 stay **open** until Agent 1's real store passes the
acceptance tests below across real processes and Agent 6 verifies them independently. Nothing in this
document or in `casStorage.ts` / `storeAdapter.ts` is a storage implementation, and no shared contract
changes.

Agent 1 is working on E3a; this proposal waits for them and asks for nothing now.

## 1. Layers

```
study engine (later)  →  casStorage.ts protocol  →  ProposedVersionedStore  ←  versionedFromI6  ←  Agent 1 K-1 store (I6 shape)
                          (epoch, generations,       (local structural type,      (storeAdapter.ts)
                           intents, retention,        contractAdapters.ts)
                           card revisions, policy)
```

`casStorage.ts` runs unchanged on any store that satisfies `ProposedVersionedStore`. `versionedFromI6`
maps Agent 5's I6 proposal (`docs/agent5/I6-CONTRACT-STORAGE.md` @ `e56ebfd`) onto it:

| Protocol call | I6 call | Notes |
|---|---|---|
| `read` | `read` | Opaque revision ids are interned to numbers per adapter instance; never parsed. |
| `compareAndSet(expected 0 or tombstone, value)` | `putIfAbsent(observedGeneration)` | ST-2. |
| `compareAndSet(live revision, value)` | `compareAndSet(expected id)` | Typed failures (`conflict`, `stale-generation`, `lost-race`) all become `false`. |
| `compareAndSet(live revision, null)` | `delete(expected id)` | ST-4: tombstone, then generation n+1; older revisions and backups removed. |
| `purgeOlder(key, keep)` | `redact(current id, same bytes)` | ST-5 / R-DEL-6: after removals, corrections and retention. |
| `keys` | `keys(ns)` (`AsyncIterable<string>`) | R-K1-4. The I6 sketch has it; the integrator collects it into a bounded list. (Corrected after `6fbfcba`: earlier text said the sketch lacked it.) Agent 5's executable model does not implement it; without it the adapter reports `UNSUPPORTED`. |
| `compareAndSetGuarded` | — | **Missing** (R-K1-3). Without it the protocol re-checks after writing. |

The integrator binds the I6 operations under study-side names (`replace` = compareAndSet,
`create` = create-if-absent with the observed generation, `remove` = delete, `redact`, `keys`).
The study area itself never names the store's creation primitive or the ledger, lock or activation
data classes, so it cannot write them.

Data classes by logical key: `deck.*` → learning; `profile.*`, `retention.*` → memory;
`session.*` → transient; `meta.*` → preferences.

## 2. Requirements for K-1 (from the study side)

| Id | Requirement | Why | Verified against |
|---|---|---|---|
| R-K1-1 | Atomic compare-and-set per key, including create-if-absent (with the observed generation). | Lost updates (G11b), atomic creation. | `casAcceptance`, `storeAdapter` |
| R-K1-2 | Content-removing deletion and rewrite (`delete`, `redact` or `purgeOlder`): older revisions and backups are removed. | G10 / G10b, R-DEL-6. Without it, deleted content survives in retained revisions (asserted as a known limit). | `casAcceptance` "retained revisions" |
| R-K1-3 | Guarded write: compare-and-set that also requires other keys (the study meta keys) to be at given revisions, atomically. | Closes the window in which a process dies between its write and its re-check while another process turns memory off (asserted as a known limit with plain CAS). | `casAcceptance` "post-write window" |
| R-K1-4 | Key listing per namespace. | Scope deletion, recovery sweep, session listing. | `storeAdapter` (UNSUPPORTED when absent) |
| R-K1-5 | Keys `^[a-z0-9][a-z0-9_-]{0,127}$`, no Windows reserved names (ST-10). | Agent 4 encodes its dotted logical keys at the boundary (`encodeStoreKey`; S6-C05d). | `casAcceptance`, `contractAdapters` |
| R-K1-6 | Revisions are monotonic per key; a rolled-back or lost key is detectable or at least never silent. | The protocol already tolerates the loss or rollback of ONE meta key (S6-G11c), not of several. | `casAcceptance` "S6-G11c" |
| R-K1-7 | Values up to the record sizes the study engine produces, or a documented segment size. | Agent 7 measured decks up to 722 KB and scopes up to 299 KB against the proposed 64 KiB; decks need segmentation before switching. | open |
| R-K1-8 | Real cross-process tests (two OS processes, crash between writes). | The synthetic models are single-threaded; they cannot show file-system crash semantics. | Agent 6 W1–W10 (open) |

## 3. What the protocol guarantees on top (synthetic verification)

- **Deletion generations.** One epoch for "delete everything" and one generation per scope and per
  scope part (sessions, deck, profile). A writer that started before a deletion gets `stale`, in
  every process, even after a restart.
- **Deletion intents (S6-G11c).** Each deletion records its intent first. While pending, the area
  reads as empty and refuses writes. `recover()` completes it. The epoch record exists from the
  first `enable()`, so a missing epoch is detected ("lost"), fails closed and is rebuilt above every
  stamp found.
- **Memory off.** Writes report `disabled`. A write that raced the switch is compensated (and purged
  when the store can purge). The remaining window is R-K1-3.
- **Retention.** `readProfile` requires `today` once a limit is set and filters before returning.
  `enforceRetention` removes expired points from storage.
- **Corrected flashcards.** Corrections are compare-and-set on the card's own revision (`conflict`
  when based on an older version) and keep at most 3 earlier versions. Removed cards are remembered
  so that a stale merge cannot restore them; only `restoreRemoved: true` brings one back.
- **Corruption.** Corrupt meta records fail closed; corrupt data records are reported, never
  overwritten, and can still be deleted.
- **Card policy with memory off** (owner decision OD-9, pending): `deckPolicy: 'memory-required'`
  (default, batch 5 proposal: explicit save **and** memory on) or `'intentional-allowed'` (Agent 6
  C-S3-4 / S6-G13). The default keeps S6-G13 open by design until the owner decides.

## 4. Acceptance tests to run against Agent 1's store

- `tests/unit/study/casAcceptance.test.ts`: atomic creation (6 processes), concurrent writers
  (6 processes, seeded interleavings), memory-off during a write, deletion generations, stale writers,
  corrected card revisions, retention, deleted profiles, interrupted deletion and restart, S6-G11c,
  corrupted records, ST-10 keys, retained revisions, the post-write window. Every scenario runs with
  plain and guarded compare-and-set.
- `tests/unit/study/storeAdapter.test.ts`: the same protocol through the I6 adapter.
- `tests/unit/study/casStorage.test.ts` (batch 4).
- Agent 6 `tests/security/agent6/s4CasStorage.test.ts` (key mapping: `HANDOFF_AGENT6.md`) and
  Agent 6's Windows procedure W1–W10 (`docs/agent6/S5-RELEASE-GATES.md` §2).

To run them against a real store, replace `versionedModel()` / `i6Model()` with a factory that opens
the real store in two OS processes.

## 5. Migration notes

- Nothing has ever been written in the dotted CAS layout outside tests: `casStorage.ts` is not wired
  into the engine.
- Today's engine keys (PrivateStore, dotted) map one-to-one with `encodeStoreKey` /
  `decodeStoreKey`. Use Agent 6's one-way migration (S5 §4): copy to the new key, keep the old
  revision, delete the old key only after the new one reads back, resumable, never twice.
- **For Agent 6:** `s4CasStorage.test.ts` names records by their old dotted store keys (`deck.bio`,
  `meta.epoch`). Since S6-C05d they are stored encoded (`deck-pbio`, `meta-pepoch`). With the names
  mapped through `encodeStoreKey` (a scratch copy only, Agent 6's branch untouched), the 14 regular
  tests pass, and of the 4 TODO tests the two S6-G11c tests and S6-C05d now pass. S6-G13 still fails
  because of the default policy above. Without the mapping, 6 regular tests fail only because the
  names no longer exist (non-vacuity checks such as "the epoch record must exist").

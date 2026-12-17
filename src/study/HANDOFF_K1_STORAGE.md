# K-1 storage: minimum requirements from the study area

From Agent 4 (adaptive learning) to Agent 1 (storage, K-1) and Agent 5 (contracts, I6/I7).

Status: standby handoff, written after checkpoint `6fbfcba`.
- It is documentation only.
- It adds no storage implementation and changes no shared contract.
- It needs no action from Agent 1 during E3a. Read it when K-1 work is assigned.

The adapter mapping and the protocol behind these requirements are in
[`K1_ADAPTER_PROPOSAL.md`](K1_ADAPTER_PROPOSAL.md).

## 1. Heads checked

| Agent | Head | Relevance to K-1 |
|---|---|---|
| 1 | `34d64f4` (E3a checkpoint 5, extraction only) | `src/contracts/store.ts` is unchanged. It has `get`, `put` (atomic replace), create-if-absent, `delete` and `keys`. It has no revisions and no compare-and-set. |
| 5 | `0c242fb` (I7 checkpoint 4) | Test-only reference models: `tests/agent5/models/storeContract.ts`, `journalStore.ts` and `durableFs.ts`. They make the I6 proposal executable, but they are not a store. |

## 2. Minimum requirements

The study engine can move to K-1 only when the store meets R-K1-1 to R-K1-8. Each requirement is
checked against two things: today's store contract, and Agent 5's I6/I7 reference model.

| Id | Minimum requirement | Today's `PrivateStore` | Agent 5 I6/I7 model | Study-side test |
|---|---|---|---|---|
| R-K1-1 | Atomic compare-and-set per key on an opaque revision, plus create-if-absent bound to the observed deletion generation. Concurrent writers get exactly one winner. | No. Replace only; create has no generation. | Yes | `casAcceptance`, `storeAdapter` |
| R-K1-2 | Deletion and rewrite remove the content (`delete`, `redact` or `purgeOlder`). Older revisions **and backups** of the key lose the removed content. | Not applicable (no revisions). Backups unspecified. | Yes. Purge and redact also remove backups. | `casAcceptance` "retained revisions" |
| R-K1-3 | Guarded write: a compare-and-set that also requires named other keys (the study meta keys) to be at given revisions, atomically. | No | **No** (not in the I6 sketch) | `casAcceptance` "post-write window" |
| R-K1-4 | Key listing per namespace. | Yes (`keys`) | In the I6 sketch (`keys(ns)`, an async iterable). **Not** in the executable model. | `storeAdapter` |
| R-K1-5 | Keys match `^[a-z0-9][a-z0-9_-]{0,127}$` and are not Windows reserved names (ST-10). | Keys are opaque. | Yes | `casAcceptance`, `contractAdapters` |
| R-K1-6 | Revisions are monotonic per key. A lost or rolled-back key is detectable, never silent. | No | Partly. Revisions and durable generation markers are monotonic, but rollback detection (a high-water mark) is modelled for lock records only. | `casAcceptance` "S6-G11c" |
| R-K1-7 | Values at least as large as the records the engine writes, or a documented segment size. | Not bounded by the contract. | 64 KiB proposed: **too small** | open |
| R-K1-8 | Real cross-process verification: two OS processes on Windows, a crash between writes, and Agent 6's W1–W10. | Not run | Single-process simulation only | open |

### Notes

- **R-K1-3.**
  - Without a guarded write, the protocol re-checks the memory switch after writing and undoes a
    write made after memory-off.
  - A process that dies between its write and its re-check can still leave one write after
    memory-off.
  - The tests assert this window as a known limit with plain compare-and-set, and show that a
    guarded write closes it.
- **R-K1-4.**
  - The protocol lists keys to delete a scope, to run the recovery sweep and to list sessions.
  - The I6 sketch already has `keys(ns): AsyncIterable<string>`, and K-1 must keep it. The
    integrator collects it into a bounded list for the study side.
  - Agent 5's executable model (`storeContract.ts`) does not implement it yet.
  - My batch 5 text said the sketch lacked `keys`. That was wrong; it is corrected here, in
    `K1_ADAPTER_PROPOSAL.md` and in the `storeAdapter.ts` comments.
  - A store that cannot list keys is reported as unsupported, never treated as empty.
- **R-K1-6.**
  - The protocol tolerates the loss or rollback of **one** study meta key (S6-G11c), not of several.
  - A K-1 store must make a rolled-back study key detectable, not only a rolled-back lock record.
- **R-K1-5 and Agent 5's H-40.**
  - H-40 was fixed on the study side in `04e8bb6`: `PROPOSED_KEY_PATTERN` is now
    `^[a-z0-9][a-z0-9_-]{0,127}$`.
  - Dotted logical keys are encoded at the store boundary (`encodeStoreKey`), so every stored key
    meets ST-10.
  - H-40's text ("allows uppercase and dots") describes the batch 4 pattern.
- **R-K1-7 sizes.** These come from Agent 7's `P72-LEARNING-VERIFICATION.md`, on synthetic data.
  - A learning-memory scope record is about 299 KB at 2,000 events.
  - A deck record (`study` namespace) is about 722 KB at 2,000 short cards.
  - Agent 5's I7 owner-decision text puts each figure under the other namespace. The interim
    1 MiB per class that Agents 5 and 7 recommend covers both either way.
  - The engine refuses records over 4,000,000 bytes (`storage.ts`).
  - If the bound stays below the largest record, Agent 4 must split decks and scopes into segments
    before switching. That is integration work and has not started.
- **Agent 5's I7 durability additions.**
  - Files and directories are synced before a write is acknowledged.
  - Directories are synced after a deletion. Delete-all must not report success before that sync.
  - Agent 4 adopts both as conditions on R-K1-2 and R-K1-8.

## 3. What the study area needs, and what it does not

- **Namespaces.** Only `study` and `learning-memory`. Study code never touches the operational
  namespaces and never names the store's creation primitive; the study boundary test enforces
  this.
- **Data classes by logical key** (`dataClassOf` in `storeAdapter.ts`):

  | Logical key | Data class |
  |---|---|
  | `deck.*` | learning |
  | `profile.*`, `retention.*` | memory |
  | `session.*` | transient |
  | `meta.*` | preferences |

- **Backups.** Agent 5's proposed backup retention keeps 4 backups for the learning class, so deck
  content is held in backups. R-K1-2 must therefore remove deleted deck content from backups too.
- **Contracts.** Agent 4 asks for no shared contract change. The integrator binds the I6 operations
  to the study-side names (`replace`, `create`, `remove`, `redact`, `keys`), and
  `versionedFromI6` does the rest.

## 4. Acceptance against the real store

When K-1 exists:
1. Replace `versionedModel()` and `i6Model()` with a factory that opens the real store in two OS
   processes.
2. Run:

```bash
node --test tests/unit/study/casAcceptance.test.ts tests/unit/study/storeAdapter.test.ts tests/unit/study/casStorage.test.ts
```

Results today, on the synthetic models:

| Suite | Result |
|---|---|
| `casAcceptance` | 30/30 |
| `storeAdapter` | 6/6 |
| `casStorage` | 10/10 |

Each `casAcceptance` scenario runs with both plain and guarded compare-and-set.

Agent 6's checks must also pass:
- `tests/security/agent6/s4CasStorage.test.ts`, with the key mapping in
  [`HANDOFF_AGENT6.md`](HANDOFF_AGENT6.md);
- the Windows procedure W1–W10 in Agent 6's `docs/agent6/S5-RELEASE-GATES.md` §2.

## 5. What stays open

- G10/G10b, G11/G11b and the cross-process part of D-08 stay **open** until two things happen:
  - the real store passes these tests across real processes;
  - Agent 6 verifies them independently.
- Passing on the synthetic models does not resolve them.
- Two owner decisions are pending in [`PENDING_OWNER_DECISIONS.md`](PENDING_OWNER_DECISIONS.md):
  the flashcard policy with memory off, and what delete-all covers. Neither changes the store
  requirements above.

## 6. Integration batch (after 29175a8): storage impact

For Agent 5 (I8) and Agent 1 (K-1). No new storage architecture, namespace, key shape or record field.
- `NEEDS_CLARIFICATION`, for a question or a student answer read with uncertainty, writes nothing. It is raised
  before any store access in `tutor`. In `startSession`, a question needing clarification is refused before any store
  access. In `sessionTurn`, an uncertain answer is refused before any write.
- An answerable but uncertain question gets a temporary, in-process session with no scope. It never touches the
  store, so no session record, learning event or progress summary is written for it.
- Reading certainty is not stored anywhere.
- Unchanged and still required before study persistence uses a production store:
  - I8-K1: route the plain-path keys (`deck.<scope>`, `profile.<scope>`, `session.<scope>.<id>`, `scope.<scope>`,
    `curriculum.user`) through `encodeStoreKey`.
  - R-K1-1 to R-K1-8 above.
  - OD-2 (the production store).
  - S6-G11 and G11b.
  - The owner decisions OD-9, G13 and H6-2.
- Tests run on the in-memory test store only. As Agent 5 states, the mock is not evidence of durability.
- Agent 5's register at `2cbfa4c` lists the same Agent 4 items: I8-K1 before study persistence, and OD-9/G13 and
  H6-2 as owner decisions. Its compatibility suite at `2cbfa4c`, with `A5_IMPL_A4` set to this branch, passes the
  Agent 4 groups, including memory off by default with `record()` storing nothing learner-derived.

## 7. Production readiness batch (after 19f7942): an opt-in production layout

For Agent 1 (K-1), Agent 5 (I8) and Agent 6. **Not enabled.** The default stays the plain layout, and production storage
waits for OD-2, R-K1-8 and the security gates. No shared contract changes, no new namespace, no new dependency.

**What it is.** `createStudyEngine({ store, storeLayout: { kind: 'production', create } })` runs the engine on
compare-and-set built from today's `PrivateStore` (`revisionedStore.ts`, `storeLayout.ts`).
- `create` is the integrator's binding of the store's create-if-absent primitive. Agent 5's CC-2 calls it "the only
  operation that decides between concurrent writers". Study code never names it (study boundary test).
- `deleteAllLearningData(store, signal, { storeLayout })` takes the same option.
- `storedLogicalKeys(store, ns)` lists the logical keys stored, in either layout. Tests and verifiers can use it instead
  of raw-key prefixes, which match nothing in the production layout.

**Layout.**
- A record is a chain of immutable revision slots `<encoded key>_<epoch>-<n>`. A slot is created only through `create`,
  so each revision has exactly one writer.
- Each slot starts with a header line: kind (data, deletion, epoch marker) and the lineage of the last 16 revisions.
- After a write, the record's older slots are deleted.
- Delete-all creates the marker `epoch_<E+1>` in `learning-memory`. Every older slot is invisible from that moment.
  Older slots and plain-layout records are then deleted. Foreign `study` keys are kept.
- In a locked section:
  - every write is a compare-and-set against the revision the section first read;
  - all reads must come from one deletion epoch;
  - a write is refused when the memory switch changed after the section read it, and undone when it changed just
    after the write.
  - Operations that only add (cards, events, a new session) run again from fresh reads after such a conflict.
    Edits of a deck handle are not retried: a stale handle stays a CONFLICT.

**Status of the requirements** (simulated processes on one in-memory store: separate store views with interleaving
hooks; no real processes):

| Item | Study side, production layout | Still needed |
|---|---|---|
| I8-K1 | Every stored key is encoded and meets `^[a-z0-9][a-z0-9_-]{0,127}$`. | Enabling the layout (OD-2). The plain layout still stores dotted keys. |
| R-K1-1 | One winner per revision, built on `create`. The epoch binds writes to the deletion generation. | Agent 1: `create` must be atomic across processes (R-K1-8). |
| R-K1-2 | Older slots are deleted after each write. A deletion slot has no content. Delete-all removes everything owned. | Store backups (Agent 1). A failed or interrupted prune leaves older slots until the next write or delete-all. |
| R-K1-3 | Not in today's contract. The memory switch is re-checked before and after each write, and a write made after memory-off is undone if nobody built on it. | A process that dies between its write and the re-check leaves the write. Only a guarded write closes this. |
| R-K1-4 | Uses `keys(ns)`. | - |
| R-K1-5 | Every key written meets CC-2. Slot keys carry a suffix and the marker is `epoch_<n>`, so no key is a Windows reserved name. | - |
| R-K1-6 | Revisions are monotonic in this layer (epoch · 2^32 + n). A lost epoch marker is reported as STORAGE_CORRUPT. | **Not detectable here:** a lost head slot reads as an older revision or as deleted, and a rolled-back store reads as older data. This stays Agent 1's. |
| R-K1-7 | Slot values up to 4 MiB − 1024 bytes. Agent 7's largest synthetic records (299 KB, 722 KB) fit. | Segments if K-1 bounds values below the largest record. Not started. |
| R-K1-8 | Simulated only. | Two real OS processes on Windows, a crash between writes, and Agent 6's W1–W10. |
| S6-G11 | A section that read before delete-all cannot write after it. A write landing just before the marker is invisible and is removed. | **Open.** Real store and real processes. |
| S6-G11b | Concurrent additions from two simulated processes are all kept. | **Open.** Real store and real processes. |

**Known limits of the layout.**
1. A process that dies between creating a slot and checking it leaves content that is never visible, until the next
   delete-all removes it.
2. The memory-off window above (R-K1-3). Also: if another process has already written on top of a write made after
   memory-off, that write is not undone.
3. Lineage covers 16 revisions. If more than 15 writes by other processes land on the same record between a writer's
   create and its check, a write that was kept is reported as not written. Retrying an operation that only adds can
   then add it twice.
4. Today's contract has no prefix listing, so each operation lists the namespace. Cost grows with the number of keys.
5. A deleted record keeps one content-free slot (its key name, for example a scope or session id) until the next
   delete-all.
6. Encoded keys are limited to 109 characters. Scope ids with many characters that need escaping are refused
   (INVALID_INPUT).
7. No migration: the production layout does not read plain-layout records, and delete-all removes them. Switching
   layouts without a migration loses earlier learning data. A migration is not written and needs an owner decision.
8. A locked section checks the keys it read, not the key listing. A session created by another process meanwhile can
   take a scope one session over its limit, until the next sweep.

**Defect found and fixed in this batch (both layouts).**
- What happened: a deck handle loaded before delete-all, then saved after the deck had been re-created, overwrote the
  new deck and wrote the deleted cards back.
- Why: the re-created deck starts again at revision 1, the same number the handle held. This happened in a single
  process too.
- Fix: a handle now remembers its revision **and** a fingerprint of the stored bytes it was loaded from, so the save is
  refused (CONFLICT).
- Tests: `storeLayout.test.ts`, both layouts, one and two processes.

**Tests and verification.**

```bash
node --test tests/unit/study/revisionedStore.test.ts tests/unit/study/storeLayout.test.ts
```

| Suite | Result |
|---|---|
| `revisionedStore` | 23/23 |
| `storeLayout` | 29/29 |

- Scenarios include: one winner among 8 concurrent writers; late writers after pruning; a write built on by another
  process before its check; purge against stale writers; concurrent purges; a lost marker; and an aborted purge.
- Engine replicas cover S6-G11 and G11b (concurrent, and placed exactly before and after the create), the memory-off
  cases, restart, and delete-all.
- Each safeguard was removed in turn and the matching test failed.
- To verify on the real store, give the engine its production `create` binding, and run these suites and Agent 6's
  checks across two real processes.
- G11/G11b, G10/G10b and the cross-process part of D-08 stay **open** until then.

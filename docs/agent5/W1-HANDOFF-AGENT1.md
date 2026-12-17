# W1 handoff for Agent 1: the production `PrivateStore`

**Status: advisory.** Agent 5 does not direct Agent 1. The owner relays this handoff and decides
what Agent 1 does.
- **It authorizes nothing.** Synthetic data only. Windows execution needs the owner's separate
  authorization.
- **Basis:**
  - owner decisions D2, D9 and D10 in [DECISION-REGISTER.md](DECISION-REGISTER.md);
  - I8 §3, items 1–11 (`I8-CORE-INTEGRATION.md`);
  - `I8-APPROVAL-PACKAGE.md` §3.
- **Cutoff:** facts are at cutoff P, where Agent 1's head is `32a2c4b`.

## 0. First, the contract comment (on the owner's instruction)

Apply the CC-2 text in `DECISION-REGISTER.md` §2.2 to `src/contracts/store.ts`, through the
`docs/AGENTS.md` §3 process:
- a reviewed change;
- consumers' tests updated in the same cycle (none needs to change);
- the owner's approval.

It is comments only. CC-1 (§2.1: `device.ts` is Agent 1's, `recognition.ts` is Agent 2's) is
needed for W2, not W1.

## 1. Requirements

| # | Requirement | Source |
|---|---|---|
| S1 | **Location.** Under the verified private root, behind the snapshot store's root gates, with one fixed directory per namespace. Never inside the repository | I8 §3 item 8 |
| S2 | **Derived names.** A record's file name is derived from its namespace and key, for example the lowercase hex SHA-256 of the length-prefixed namespace and key, plus a fixed extension. It is never the key itself. It is unique without regard to case, never a device name, and within the path limit | CC-2 Keys |
| S3 | **Record format.** A header with a format version, the exact namespace and key, and the value length; then the value. A checksum covers the header and the value | CC-2 Integrity, Collisions |
| S4 | **`get`.** No file: `null`. A file that cannot be read or fails its checksum: throw. A record of another namespace or key: throw. Never `null` for a file that exists, and never another key's bytes | CC-2; D9 (OD-8) |
| S5 | **`put`.** Write a temporary file in the same directory, flush it, replace the record atomically, and make the replacement durable before resolving. On failure the previous record stays. Check for a collision before replacing | I8 §3 item 2 |
| S6 | **`putIfAbsent`.** Write and flush a temporary file, then publish it with an operation that fails if the name already exists, for example `link`. Agent 5's synthetic model `tests/agent5/models/versionedStore.ts` shows this order: write, flush, exclusive link, flush the directory. Exactly one winner across processes. Return `true` only once the record is durable, and `false` only when a complete record of the same key exists. A record of another key: throw | I8 §3 item 1 |
| S7 | **`delete`.** Durable. Deleting an absent key succeeds. A record of another key: throw | I8 §3 item 4 |
| S8 | **`keys`.** The keys held in complete records, each once, in any order. Never a temporary file. A record whose header cannot be read is not listed: report it with a content-free diagnostic and leave it in place | I8 §3 item 5; CC-2 |
| S9 | **Values.** Values up to 4 MiB are stored. A larger value is refused with an error and the previous record is unchanged. Never truncated | CC-2 Values |
| S10 | **Keys.** A key that is not a string, or whose length is outside 1–256, is refused before anything is written. Every other key is accepted as a distinct record | CC-2 Keys |
| S11 | **Start-up recovery.** Removes only the store's own temporary files. Never removes a complete or an unreadable record | I8 §3 item 10 |
| S12 | **Durability mechanism.** State which OS calls make each write durable before it resolves: the file data, and the directory entry for a create, a replace or a delete. Node's `fs` has no documented way to flush a directory on Windows, so name the mechanism used or record the residual limit for the owner. No new dependency without the owner's approval | CC-2 Durability; D2 |
| S13 | **One lock writer**, in full below | D10; I8 §3 item 9 |
| S14 | **Diagnostics.** Error codes, namespaces and sizes only, never a key or a value. Stable error codes for: invalid key, value too large, corrupt record, key collision, and not the lock writer | Agent 6's content-free rule |
| S15 | **Testability.** Export `openStore(dir)` for the kits. In tests, accept an injectable file-system layer (Node's `fs` by default), so that verifiers can observe the order of write, flush and publish and can inject failures | D2 (independent verification) |

**S13: the lock writer.**
- **The lease:**
  - at most one process holds the lock-writer lease;
  - the lease is an object the OS releases when its holder exits or crashes, so no stale lock file
    has to be deleted by hand;
  - if the state of the lease is ever uncertain, the store refuses to write the lock records. Two
    writers are never possible.
- **What it guards:** from a store handle without the lease, `put`, `putIfAbsent` and `delete` on
  `lock`/`state` and on `activation`/`lock-hwm` fail with the not-lock-writer error and change
  nothing. Reads are unaffected.
- **Taking the lease:**
  - how a process takes it is Agent 1's choice, for example an option when the store is opened;
  - `openStore(dir)` for the kits opens without it;
  - the bridge takes it at start-up (W5) and does not start without it;
  - PC lock and unlock commands run inside the bridge, or take the lease themselves only when no
    bridge is running.
- **Scope:** only these two records. Every other record keeps cross-process `putIfAbsent`.
  Agent 2's in-process `lockChain` stays.

## 2. Not part of W1

- No new store method, no compare-and-set, no revisions or generations. No backups, retention
  classes or repair (OD-2 / P2, later).
- No restore anchor outside the store (OD-P1f-2 is open).
- No change to `tests/mocks/memoryStore.ts`, to other agents' tests, or to any contract beyond
  step 0.
- No CC-1 work (W2), and no recognition, model or device work.
- No real notebook data.

## 3. Acceptance: the W1 exit gate

The mock is not evidence (D2).
- **Checks 1–4** cover durability and cross-process atomicity. They are run by agents other than
  the implementer.
- **Checks 5 and 6** are Agent 1's own tests, reviewed by Agent 6.

1. **Agent 6:** `tests/security/agent6/s7StoreKit.test.ts`, with `A6_STORE_ADAPTER` set to a module
   that exports `openStore(dir: string): PrivateStore | Promise<PrivateStore>`.
2. **Agent 2:** I-2, I-3 and I-8 of `tests/integration/ai/securityRemediation.test.ts` on the real
   store, through the adapter hook Agent 2 adds. I-2 and I-8 run in two processes. Today all three
   run in one process on the in-memory store.
3. **Agent 9, crash consistency:** the writer is killed at each step of `put`, `putIfAbsent` and
   `delete`. After a restart:
   - each key reads its old value, its new value, or nothing (for a create); never a partial value
     or another key's value;
   - `keys` lists no temporary file;
   - recovery removes temporary files only.
4. **Agents 9 and 6, durability (S12):** the call order observed through S15 shows that the data
   and the names are flushed before each promise resolves. Any residual limit is recorded for the
   owner.
5. **Collisions:** a test derivation forces two keys onto one name. Every operation on the second
   key fails with the collision error, and the first record is unchanged.
6. **Lock writer:**
   - a second process without the lease fails on all three write methods for both records, and the
     records are unchanged;
   - killing the holder releases the lease, and a new process can then take it;
   - two processes never hold the lease at once.
7. **Agent 5:** `store.compat`, aligned with CC-2 and given an adapter hook by Agent 5 before the
   checkpoint. Today its todo refs 40 and 41 still expect refusals that CC-2 rules out, so do not
   build to them.
8. **Regression:**
   - Agent 5: the §7 test, the compatibility suites and the combined tree;
   - Agent 9: E2E-1..5;
   - Agent 6: `s7Workflow`.

**Where the checks run.**
- **Linux:** for development.
- **Windows:** the run that counts. It needs the owner's separate authorization, and it uses
  synthetic data, a temporary directory under the private root, and no tablet.

## 4. Report at the W1 checkpoint

- The branch, the head commit and the files changed, all within Agent 1's ownership.
- The S12 durability mechanism and any residual limit.
- The S13 lease mechanism.
- For each acceptance check: the result, the platform, and who ran it.
- Any deviation from this handoff, with the reason.

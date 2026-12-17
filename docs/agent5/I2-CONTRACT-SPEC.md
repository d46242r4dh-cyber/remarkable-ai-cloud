# I2: Refined contract specifications (approved-in-principle decisions K-1..K-13)

**Author:** Agent 5 · **Date:** 2026-12-15 · **Status: specification for review. Not a contract change.** `src/contracts/` is untouched; owners implement through `contracts/<topic>` PRs (AGENTS.md §3).
Supersedes the corresponding items of SHARED-CONTRACT-PROPOSAL.md (items 1, 2, 4, 5, 18, 19, 20, 21); other items stand.
**Executable specifications** (test-only reference models, `tests/agent5/`, 49 tests, Node 22 and 24): `versionedStore.test.ts` (K-1/K-2), `lifecycle.test.ts` (K-3..K-6), `activation.test.ts` (K-7), `authorization.test.ts` (items 8/11/14). Each real implementation should later pass the same scenarios through an adapter.

---

## 1. K-1 Versioned private storage

### 1.1 Contract surface (proposed, `store.ts`)
```ts
type Revision = number;                                    // 1, 2, 3 … per (namespace, key); 0 = absent
type ReadResult = { status: 'absent' } | { status: 'deleted'; revision: Revision }
                | { status: 'ok'; revision: Revision; value: Uint8Array } | { status: 'corrupt'; revision: Revision };
interface VersionedStore {
  read(ns: StoreNamespace, key: string, signal?: AbortSignal): Promise<ReadResult>;
  compareAndSet(ns, key, expected: Revision, value: Uint8Array | null /* null = delete */, signal?): Promise<boolean>;
  keys(ns): Promise<readonly string[]>;
  readonly limits: { readonly maxValueBytes: number; readonly keyPattern: string; readonly retainedRevisions: number };
}
```
`PrivateStore` stays for compatibility; `putIfAbsent(k, v)` ≡ `compareAndSet(k, 0, v)`. Keys: `^[A-Za-z0-9_.-]{1,128}$` (no separators). Proposed default `maxValueBytes` 64 KiB for operational records, 4 MiB only for the `response` namespace (PDF bytes) — Agent 7 to confirm.

### 1.2 Required semantics
| Requirement | Mechanism (reference model) | Test |
|---|---|---|
| Immutable published versions | each revision is a new file `v/<ns>/<key>/<rev>`, never modified | `versionedStore.test.ts` |
| Atomic publication | publish = **atomic no-replace** creation of the final name from a flushed temp | race test |
| Revision validation | header `{key, rev, prev, kind, length, sha256}`; key, rev, length, digest and chain (`prev` = digest of `rev-1`) checked on read | bit-flip, splice tests |
| Compare-and-swap | caller passes `expected`; publication of `expected+1` fails if that name exists | stale and race tests |
| Conflict detection | `false` result, never overwrite | race test |
| Corruption detection | invalid top revision → `corrupt`; **no fallback to an older revision** | torn-publish test |
| Bounded records | `LIMIT` above `maxValueBytes` | size test |
| Crash recovery | temps never trusted; leftovers reported; a torn top revision is `corrupt` (fail closed) | crash tests |
| Cross-process safety | the no-replace publish is the only serialization point; no in-process lock is relied upon | race test (two writers) |
| Explicit retention | keep `retainedRevisions` (proposed 4); deletion = tombstone + removal of older revisions | retention tests |

### 1.3 What exclusive creation alone does NOT give (verification answers)
- **Interrupted writes:** handled only because content goes to a temp file first and the final name is created from complete, flushed bytes. A design that creates the final name with `'wx'` and then streams into it is **not** safe: a crash leaves a short final revision. The reference model shows the consequence (`torn-publish` → `corrupt`, store refuses further writes until explicit repair).
- **Publish primitive:** on Windows a **rename onto an existing file replaces it** (Agent 1's own hazard test, skipped on Linux [R]), so `rename(temp, final)` is **not** a CAS. A primitive that fails on an existing name is required: hard link (`link` refuses existing names, also per Agent 1's tests [R]) or `'wx'` creation of the final name followed by a fully flushed write **plus** a commit marker. Agent 1 to choose and prove on Windows.
- **Simultaneous writers:** safe for read-modify-write only if every writer passes its observed revision; two processes that both read revision *n* cannot both publish *n+1*. Long operations (generation, delivery) must still be serialized by a cross-process single-instance lock (S6-D06), because CAS protects records, not side effects.
- **Partially published records / power loss:** directory entries cannot be flushed on Windows through Node [R, A1 storage header]. After a power loss a published revision **may disappear** (rollback to *n-1*) or be torn. Consequences: a rolled-back **ledger** reservation could let a command activate again; a rolled-back **lock** could appear unlocked. Mitigations to specify: (a) lock state stores a monotonic epoch counter also in a second record, and any inconsistency → locked; (b) before any upload, the coordinator reconciles against the tablet (K-4), so a lost ledger entry cannot silently produce a duplicate delivery; (c) the limitation is documented, not claimed away.

## 2. K-3/K-4 Unified response lifecycle

Adopts Agent 2's tested state set, adds `needs-owner`, and fixes the rules for unknown outcomes. Model: `tests/agent5/models/lifecycle.ts`.

| State | Meaning | Owner | Persistent evidence | Allowed next | Terminal |
|---|---|---|---|---|---|
| `reserved` | ledger key claimed under lock epoch *E* | A2 | ledger record (key, epoch, time) | processing, abandoned, suppressed-by-lock, no-op, pre-existing | no |
| `processing` | context, solving, generation | A2 | same record, state updated by CAS | composed, failed, abandoned, no-op | no |
| `composed` | PDF rendered **once**, validated, stored with content hash | A2 | `response/<responseId>` bytes + hash | delivery-pending, abandoned, failed, needs-owner | no |
| `delivery-pending` | written **before** the transport is called | A1 transport / A2 coordinator | journal record incl. attempt number | delivered, composed (definite not-sent), delivery-unknown, failed | no |
| `delivery-unknown` | the bytes may or may not be on the tablet | A1 | journal + last error class | delivered (reconciled present), needs-owner | no |
| `needs-owner` | automatic handling stops; owner decides | owner (PC) | journal + reason | composed (owner-authorized retry of original bytes), abandoned | no |
| `delivered` | tablet confirmed or reconciled present | A1 | journal + `documentRef` if any | completed | no |
| `completed` | ledger and logs finalized | A2 | ledger | — | yes |
| `failed` | definite failure, nothing on the tablet | A2/A1 | reason | — | yes |
| `abandoned` | lock/epoch change, cancellation before send, crash before compose, owner | A2 | reason | — | yes |
| `suppressed-by-lock` / `no-op` / `pre-existing` | never generated | A2 | reason | — | yes |

**Rules:**
1. **Cancellation:** before `delivery-pending` → `abandoned('cancelled')`; after the transport was called → `delivery-unknown` (a cancelled request may still have been sent).
2. **Lock invalidation:** every move to `delivery-pending` re-checks `locked === false && epoch === entry.epoch`; otherwise `abandoned('lock-invalidated')`. Applies to owner-authorized retries too.
3. **Crash recovery:** `reserved/processing → abandoned` (never regenerated); `delivery-pending → delivery-unknown`; `composed` stays.
4. **Unknown outcomes:** never retried automatically. `reconcile → 'present'` → `delivered`. **An immediate listing that does not show the document is not evidence of failure**; `delivery-unknown` stays. Even "verified absent" (only once B3 has established what verification means physically) leads to `needs-owner`, not to an automatic upload.
5. **Definite `not-sent`** (error raised before any byte left the PC, classified by the transport) → back to `composed`, at most 3 times, then `failed`.
6. **No automatic retry path exists from `delivery-unknown`** until the owner approves physical reconciliation semantics.

## 3. K-5/K-6 Response identity and upload safety

- `responseId = 'rsp_' + hex(sha256('response-v1|' + ledgerKey))[0..32]` — derived from the ledger key only; also the upload `requestKey`. `contentHash = sha256(pdf)` is stored separately.
- The PDF is stored once (`composed`); every authorized retry sends the **stored bytes**, verified against `contentHash` first.
- Corrupt stored bytes: if no attempt ever started → `failed` (re-render would need a new owner decision and keeps the same `responseId`); if any attempt may have reached the tablet → `needs-owner`; **never** automatic re-render + upload.
- Title carries a short token from `responseId` (no notebook name) so reconciliation can match by listing.
- **Mock transport requirement:** `NonIdempotentTablet` semantics: duplicates are stored, `lost-confirmation` (stored, error returned), `ambiguous-not-stored` (not stored, error returned), delayed listing visibility. The existing `tests/mocks/mockDevice.ts` must offer these modes and default to **non-idempotent** (A1 owns the mock).

## 4. K-7 Unlock baseline and handwritten locking

1. A confident `LOCK AI` (≥ threshold, own line) **always locks**, with or without identity, in every state including a notebook's first look after unlock (fixes S6-D04).
2. Without identity the lock is applied and the PC reports "unidentifiable lock command, user action required" (it will relock on every pass until the user removes or confirms it at the PC: fail closed).
3. An identified `LOCK AI` already consumed in the ledger does not relock.
4. Missing identity **never** authorizes `ANSWER` or `UNLOCK AI`.
5. PC and exam locks are authoritative; handwritten `UNLOCK AI` lifts only a handwritten lock, only in AI Control.
6. Unlock starts a new epoch. For each watched notebook, the first batch of the epoch must be **complete** — `pages.length === expectedPages` (from Agent 1's export), unique page indexes, every page recognized — before a baseline is recorded. Incomplete → `baseline-incomplete`, no answers, retry next pass. This applies to every path (explicit sweep **and** first look in `handle`), closing S-01/S6-D01.
7. A sweep is complete only with the explicit list of watched notebooks; notebooks never baselined in the epoch answer nothing (S6-D02).
8. Answers are bound to the reservation epoch; `stillAuthorized(epoch)` compares epochs, not just the lock flag (S-02/S6-I01).
9. A failure between reserving a `LOCK AI` and writing the lock must leave the system locked (S6-D03): write the lock record first, then mark the command consumed.

Contract consequences: `ActivationEvent` gains `epoch` and `firstSeenSnapshot`; the export result gains `expectedPages`; `BatchCompleteness` as in SHARED-CONTRACT-PROPOSAL item 5.

## 5. K-13 Local model context budget

- No fixed window is mandated. `LlmProvider.capabilities.contextTokens` (and `maxOutputTokens`) is **configuration**, set by Agent 1 from Agent 7's measurements on the target laptop; Agent 2 sizes prompts from it.
- Prompt construction must support budgets down to a documented minimum (proposed 1 024 tokens, Agent 7 to confirm) and must **refuse** (`input-too-large`, visible to the user) rather than silently drop the question or required context; optional history and distant context may be dropped, with the drop recorded in the response's transcript note.
- Token estimates must be conservative for symbol-heavy text (S6-E05).

## 6. Updated item status (SHARED-CONTRACT-PROPOSAL)

| Item | Status after I2 |
|---|---|
| 1 identities | refined in PREREQUISITES-AND-BUDGETS §1 (ordering) |
| 4, 5 activation, baseline | refined (§4 above) |
| 18 storage | replaced by §1 |
| 19 lifecycle | replaced by §2 |
| 20 upload | replaced by §3 |
| 21 LLM capabilities | refined (§5) |
| others | unchanged |

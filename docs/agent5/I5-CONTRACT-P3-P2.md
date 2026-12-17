# I5: exact contract proposals P3 (identity) and P2 (storage and response journal)

Agent 5, 2026-12-15. These are prioritized for owner review (I5 Part B). They supersede the P3 and P2 sections of I4-CONTRACT-FINAL.

**Status: PROPOSED, documentation only.** No file under `src/contracts/` was changed. They depend on owner decisions OD-1 to OD-3 (I5-OWNER-DECISIONS), which are themselves pending confirmation.

**Sources reconciled (read-only, at the I5 heads):**

| Agent | Head | Source |
|---|---|---|
| A1 | `be2bd55` | CONTRACT-PROPOSAL-A1-001 #1, #2, #5, #6, #7; ARCHITECTURE §5 |
| A2 | `6f586fc` | CONTRACT-PROPOSALS P-2, P-6, P-7, P-8; ACTIVATION-SAFETY §2–§4 |
| A4 | `839c16f` | INTEGRATION A1, A3, C4, C5 |
| A6 | `c7a86f7` | STORAGE-ACCEPTANCE; SECURITY-ACCEPTANCE-GATES §2; ACTIVATION-SECURITY |
| A9 | `85cd06e` | R9-A01, R9-A06, R9-D01, G13 |
| A11 | `ce27002` | EQUALS-DETECTION; NATIVE-INLINE-RESPONSE |

---

## P3: stable identity

### P3.1 Exact current interface (`src/contracts/` @ `ed69d20`)

```ts
// device.ts
export type SnapshotRef = string & { readonly __brand: 'SnapshotRef' };
export type NotebookHandle = string & { readonly __brand: 'NotebookHandle' };
export interface NotebookPage {
  readonly snapshot: SnapshotRef; readonly notebook: NotebookHandle; readonly pageIndex: number;
  readonly width: number; readonly height: number; readonly image?: Uint8Array; readonly strokes?: readonly Stroke[];
}
export interface ChangeEvent {
  readonly notebook: NotebookHandle; readonly snapshot: SnapshotRef; readonly previousSnapshot: SnapshotRef | null;
  readonly changedPages: readonly number[]; readonly detectedAt: string;
}
export interface UploadRequest { readonly pdf: Uint8Array; readonly title: string; readonly requestKey: string }
export interface UploadResult { readonly status: 'uploaded' | 'already-present'; readonly requestKey: string }
// recognition.ts (validated by isActivationEvent with exactKeys)
export interface ActivationEvent {
  readonly kind: ActivationKind; readonly notebook: NotebookHandle; readonly snapshot: SnapshotRef;
  readonly pageIndex: number; readonly bbox: BBox; readonly confidence: number; readonly ledgerKey: string;
}
```

Gaps in the current interface:
- `NotebookHandle` is run-local (`nb-1`), and nothing says whether it is stable.
- There is no page identity, so `pageIndex` is the only page reference.
- There is no batch completeness.
- `ActivationEvent` has no epoch and no identity status.

### P3.2 Exact proposed interface

```ts
// device.ts (additive)
/** Per-installation keyed handle: 'nb_' + HMAC-SHA-256(device document id, installation secret)[0..32], lowercase hex. */
export type StableNotebookKey = string & { readonly __brand: 'StableNotebookKey' };
export type PageKey = string & { readonly __brand: 'PageKey' };

export interface NotebookIdentity {
  /** null when the device offers no id, or the id is not yet proven stable (Agent 1 B1/B2). */
  readonly key: StableNotebookKey | null;
  readonly evidence: 'device-id-proven' | 'device-id-unproven' | 'none';
}
export interface PageIdentity {
  readonly key: PageKey | null;
  /** 'device' = the tablet's own page id. 'content' = derived from content; it means "same content", never "same page". */
  readonly source: 'device' | 'content' | 'none';
}

export interface NotebookPage { …existing;
  readonly identity?: PageIdentity;          // absent ⇒ { key: null, source: 'none' }
}
export interface ExportedNotebook {          // new return shape of DeviceClient.exportNotebook (exportPages kept as alias)
  readonly notebook: NotebookHandle;
  readonly identity: NotebookIdentity;
  readonly expectedPages: number;            // completeness (A6 gates §2 item 3; K-7)
  readonly pages: readonly NotebookPage[];
}
export interface ChangeEvent { …existing;
  readonly changedPageKeys?: readonly { readonly pageIndex: number; readonly key: PageKey | null }[];
}
export interface UploadRequest { …existing;   // requestKey = responseId (below)
  readonly contentSha256: string;           // A1 #6: the hash travels as its own field, NOT inside the key
}
export interface UploadResult { …existing;
  readonly contentSha256?: string;          // echoed when the transport can confirm it
  readonly documentRef?: string;            // A1 #6, opaque
}

// recognition.ts (additive; the validator's exact-keys list gains the optional keys)
export interface ActivationEvent { …existing;
  readonly commandId?: string | null;        // null/absent = unidentified (P4 rules)
  readonly shapeKey?: string;                // A2 stroke-shape digest: suppression only, never identity
  readonly epoch?: number;
}
```

**Derivations.** Every key is lowercase hex, which satisfies the P2 key rule.

| Key | Derivation | Condition |
|---|---|---|
| `commandId` | `sha256('cmd-v1|' + notebookKey + '|p:' + pageKey + '|' + strokeDigest)` | Only when `identity.evidence === 'device-id-proven'` **and** `page.identity.source === 'device'`. Otherwise `null`. |
| `ledgerKey` | `'act-' + sha256('ledger-v1|' + kind + '|' + commandId)[0..32]` | — |
| `responseId` | `'rsp_' + sha256('response-v1|' + ledgerKey)[0..32]` | Equals `UploadRequest.requestKey`. |
| Replacement (OD-1) | `ledgerKey = 'act-' + sha256('ledger-v1|replacement|' + originalLedgerKey + '|' + ownerAuthorizationId)[0..32]` | The reference model (`replacementRequest`) uses the unhashed concatenation for readability; the two are equivalent for uniqueness. |
| Delivery forms (A11 ND-4) | `responseId(ledgerKey + '|form:' + form)` | e.g. `annotated-v1`; one key per delivery form. |
| Automatic equals trigger (A11) | Own `kind: 'EQUALS'` | Never shares ledger keys with ANSWER. |

### P3.3 Reconciliation of conflicting proposals

| Conflict | Positions | Resolution | Why |
|---|---|---|---|
| Copied command | A5 I4: page-bound id, so a copy is a new command. A2 §2/§4.1 and A6 ACTIVATION-SECURITY §5: shape digest, so a copy is a duplicate. | **Both.** A command is eligible only if neither its `commandId` nor its `shapeKey` has been claimed in the notebook's history. Identity decides *eligibility*; the fingerprint can only *suppress*. | OD-3. It keeps A6's passing case and closes S6-D07. A genuinely new handwritten ANSWER has a different stroke shape at 1 px. |
| Plain hash vs keyed | A1: HMAC with a per-installation secret. A4: salted. A5 I4: plain sha. | **A1's HMAC.** The installation secret is security-critical state (P2 class C4). | Device ids are not linkable outside the installation. If the secret is lost, every notebook is new and needs a full baseline (fail closed), and old ledger keys still suppress. |
| `requestKey` content | A1: includes the PDF hash. A5/A11: from `ledgerKey` only. | **`requestKey = responseId`**, from `ledgerKey` only. The PDF hash goes in `contentSha256`. | If the hash were part of the key, a re-render would produce a new key, and with it a duplicate upload on a non-idempotent tablet (D-16, D-20). Bytes are immutable (P2), so the hash validates and never identifies. |
| Key alphabet | A2 P-2: `^[A-Za-z0-9_-]{8,128}$`. A5 I4: dots allowed. A6 S6-C05: lowercase, no dots. | **A6.** Keys are lowercase hex with `_` or `-` prefixes. | Windows: case-insensitive names, `.`/`..`, trailing dots, reserved names (P2). |
| Content page keys | A1 #2: `pageKeySource: 'content'`. | Accepted as a **suppression** signal only. `source: 'content'` never yields a `commandId`. | OD-3. |
| Delivery of ChangeEvents | A9 R9-A01: delivered at most once, so a failed export loses the event. | Not solved by identity. **P4** requires a complete sweep: every watched notebook is re-exported until a complete batch succeeds. | The identity contract does not make polling at-least-once. |

### P3.4 Ownership
- Contract: A1 (integrator).
- Notebook and page keys: A1, from the device.
- `commandId`, `ledgerKey` and `responseId` derivation: A2.
- Security approval: A6.
- Physical evidence: A1 (B1/B2).

### P3.5 Invariants

**Security:**
- S1. No key, title or log line contains a notebook name, a device id in clear, or recognized text (privacy scan).
- S2. Without a proven notebook key and a device page key, **no ANSWER is eligible**. A confident LOCK still locks (OD-4).
- S3. A content fingerprint can only suppress (OD-3).
- S4. A copied notebook gets a complete fresh baseline, and copied commands are never eligible.
- S5. Loss of the installation secret fails closed (full baselines). It never re-enables old commands.

**Functional:**
- F1. One `ledgerKey` per (kind, command), and one `responseId` per ledger key and delivery form.
- F2. Rename, restart and re-export do not change the keys (proof: Agent 1).
- F3. Deterministic and pure: the same inputs always give the same keys.

### P3.6 Backward compatibility and migration
- Every new field is optional. Consumers that ignore identity still compile.
- `isActivationEvent` must accept the new optional keys. **Until it does, an event carrying them is rejected, which fails closed but drops events.** So the validator change lands in the same commit as the producer change.
- Existing Agent 2 ledger keys (`act-v2-…`) are kept and still suppress. They are **never re-derived**. New keys are added alongside them.
- Run-local handles (`nb-1`) stay for display and the mock.
- Conversation memory (D-17) is re-keyed to the stable notebook key. Old entries are dropped, not migrated, because they are short-lived context.

### P3.7 Consequences of missing or invalid fields

| Field | Missing | Invalid |
|---|---|---|
| `ExportedNotebook.identity` / `.key` | No ANSWER, LOCK works, note `identity-unavailable` | Same, plus an operational warning |
| `page.identity` | The page's commands are unidentified, so no ANSWER | Same |
| `expectedPages` | The batch is incomplete, so no baseline and no ANSWER | Same (`pageIndexes ≠ 0..n-1`) |
| `commandId` | Unidentified (P4) | Event rejected by the validator |
| `shapeKey` | No fingerprint suppression; identity rules still apply | Event rejected |
| `epoch` | Treated as stale, so no delivery (P4) | Rejected |
| `contentSha256` | Upload refused (P2 journal) | Upload refused |
| `UploadResult.contentSha256` / `documentRef` | Allowed. Reconciliation then relies on `requestKey` alone. | `delivery-unknown`, never delivered |

### P3.8 Acceptance tests
1. `contracts.test.ts` P3 reference (identity fixtures).
2. `a2.compat` ext D3 copied-notebook test passes at the implementing head (D-22 closed).
3. A new adapter: copied ANSWER on another page of the same notebook gives no answer (A6 ACTIVATION-SECURITY §5).
4. A new adapter: `page.identity.source === 'content'` gives `identity-unavailable` and no answer.
5. Agent 1 physical report (B1/B2): document id stable across export, rename and restart; copy behaviour documented.
6. Privacy scan: 0 findings in titles, logs and keys.

### P3.9 Integration dependencies
- **Before P3:** Agent 1 B1/B2 evidence.
- **Depend on P3:** P2 keys, P4 eligibility, conversation-memory keys, A11 equals and inline delivery forms.

### P3.10 Rollback
Revert the commit on the integration branch. Ledger records already written keep their keys, because suppression never re-derives them. After rollback every notebook is "identity unavailable", so ANSWER stops (fail closed) until P3 is re-applied.

---

## P2: storage and response journal

### P2.1 Exact current interface (`src/contracts/store.ts` @ `ed69d20`)

```ts
export type StoreNamespace = 'recognition' | 'activation' | 'ledger' | 'lock' | 'subjects' | 'study' | 'learning-memory';
export interface PrivateStore {
  get(ns: StoreNamespace, key: string): Promise<Uint8Array | null>;
  put(ns: StoreNamespace, key: string, value: Uint8Array): Promise<void>;
  putIfAbsent(ns: StoreNamespace, key: string, value: Uint8Array): Promise<boolean>;
  delete(ns: StoreNamespace, key: string): Promise<void>;
  keys(ns: StoreNamespace): Promise<readonly string[]>;
}
```

Gaps in the current interface:
- No revisions and no compare-and-set, so concurrent writes lose updates (A4 C4, A9 G13).
- No key rule (D-21).
- No size limit and no corruption result.
- There is no journal type. The response state lives in Agent 2's ledger, with its own 8-state vocabulary (A2 P-7).

### P2.2 Exact proposed interface

```ts
// store.ts (additive; PrivateStore kept, implemented on top of VersionedStore)
export type StoreNamespace = … | 'response' | 'journal' | 'operational';
export type Revision = number;                                   // 0 = absent
export type StoreClass = 'C1-operational' | 'C2-response' | 'C3-journal' | 'C4-security' | 'C5-learning' | 'C6-conversation' | 'C7-study';
export type ReadResult =
  | { readonly status: 'absent' }
  | { readonly status: 'deleted'; readonly revision: Revision }
  | { readonly status: 'ok'; readonly revision: Revision; readonly value: Uint8Array }
  | { readonly status: 'corrupt'; readonly revision: Revision };
export type StoreErrorCode = 'LIMIT' | 'INVALID_KEY' | 'CONFLICT' | 'CORRUPT' | 'IO' | 'ABORTED' | 'BUDGET';
export interface VersionedStore {
  read(ns: StoreNamespace, key: string, signal?: AbortSignal): Promise<ReadResult>;
  /** Publishes revision expected+1 iff the current revision is `expected`; null = tombstone. */
  compareAndSet(ns: StoreNamespace, key: string, expected: Revision, value: Uint8Array | null, signal?: AbortSignal): Promise<boolean>;
  /** Learning classes: removes every older revision of the key in the same operation (S6-G10). */
  purgeOlder(ns: StoreNamespace, key: string, keep: Revision, signal?: AbortSignal): Promise<void>;
  keys(ns: StoreNamespace): Promise<readonly string[]>;
  readonly limits: {
    readonly maxValueBytes: 65536; readonly maxResponseBytes: 4194304;     // provisional (A7)
    readonly keyPattern: '^[a-z0-9][a-z0-9_-]{0,127}$'; readonly reservedNames: readonly string[];
    readonly retainedRevisions: Readonly<Record<StoreClass, number>>;      // C1–C3: 4, C4: 4, C5–C7: 1
    readonly budgetBytes: number;
  };
}

// journal.ts (new; owner A2, transport states A1)
export type ResponseState =
  | 'reserved' | 'processing' | 'composed' | 'delivery-pending' | 'delivery-unknown' | 'delivered'
  | 'completed' | 'failed' | 'abandoned' | 'suppressed-by-lock' | 'no-op' | 'pre-existing' | 'needs-owner';
export interface JournalEntry {
  readonly v: 1; readonly ledgerKey: string; readonly responseId: string; readonly epoch: number;
  readonly state: ResponseState; readonly reason?: string;
  readonly contentSha256: string | null; readonly attempts: number;
  readonly cancelled?: true; readonly replaces?: string;               // OD-1
  readonly owner: { readonly process: string; readonly leaseUntil: string } | null;   // single-owner reservation (D-26)
}
export interface ResponseJournal {
  get(ledgerKey: string): Promise<{ entry: JournalEntry; revision: Revision } | null>;
  /** CAS on the journal record; refuses any edge not in TRANSITIONS. */
  transition(ledgerKey: string, expected: Revision, to: ResponseState, patch?: Partial<JournalEntry>): Promise<boolean>;
  /** Claims delivery for one process (CAS on owner). A second claimant gets false. */
  claimDelivery(ledgerKey: string, process: string, leaseMs: number): Promise<boolean>;
  pending(): Promise<readonly string[]>;
}

// device.ts (additive): transport outcome classification (A2 P-8)
export class UploadError { readonly uploadOutcome: 'not-sent' | 'unknown' }
export interface UploadGuarantees { readonly idempotentUploads: boolean }   // false until Agent 1 proves otherwise
```

### P2.3 Reconciliation

| Conflict | Positions | Resolution |
|---|---|---|
| Journal vocabulary | A1 A-001: 9 states. A1 ARCHITECTURE: 8. A2 P-7: 8. A5: 13. | **The 13 A5 states** are the contract. The others map one-way: A1 `delivering` → `delivery-pending`; `cancelled` → `abandoned`+`cancelled`; `suppressed-locked` → `suppressed-by-lock`; `failed-*` → `failed`; A2 `reserved/processing/composed/delivery-*/delivered/failed/abandoned` map 1:1. A reader maps old records once and never rewrites them in place. |
| `delivery-pending → delivery-pending` (A9 R9-A06) | Agent 2's ledger allows it. | **Not allowed.** `delivery-pending` leaves only to `delivered`, `composed` (definite not-sent, not cancelled), `delivery-unknown`, `failed`, or `abandoned` (cancelled, not sent: OD-1). |
| Ambiguous upload | A1 ARCHITECTURE: "retry once with the same name". A6: needs-owner, no automatic re-upload. | **A6** (the stricter behaviour). No automatic retry after `unknown`, and reconciliation by `responseId`, never by title. |
| Revisions | K-1: 4 for everything. A6 S6-G10: 1 for C5–C7. | **Per class:** C1–C4 keep current + 3 (OD-2); C5–C7 keep 1, with `purgeOlder` in the same operation. |
| Publication primitive | A1: temp + flush + rename. A6 SA-01: exclusive create, never rename-over. | **A6.** Publication creates revision file `n+1` exclusively (fails if it exists). Rename is allowed only onto a name that cannot exist (a fresh unique name), never as the publication step. Agent 1 proves the Windows primitive. |
| Key alphabet | A5 I4 vs A6 S6-C05 | **A6** (see P3). |
| Cleanup after upload (A9 R9-D01) | The ledger says delivered while the report says "needs reconciliation". | Cleanup failure after `delivered` is an **operational** warning only. It never changes the journal state. |
| Cross-process safety (A4 C4, A9 G13) | — | `compareAndSet` is the only write. `claimDelivery` gives a single owner per response (D-26). |

### P2.4 Ownership
- Store on Windows: A1. Mock store: A1 (`tests/mocks/memoryStore.ts`).
- Journal and delivery coordinator: A2. Transport classification (`UploadError`, `UploadGuarantees`): A1.
- Classes, retention and deletion semantics: A6 (with the A5 proposal).
- Security approval: A6. Reliability approval: A9.

### P2.5 Invariants

**Security:**
- S1. Keys are re-validated by the store, refused when reserved, and resolved strictly inside the namespace.
- S2. A corrupt or missing C4 record fails closed (lock → locked, ledger → suppress). There is no fallback to an older revision.
- S3. The lock never rolls back to unlocked. The epoch high-water mark lives in the ledger, and an older lock revision reads as locked.
- S4. Deleted learning data is unreachable through any revision, and delete-all leaves C4 byte-identical (A6 case 9).
- S5. A size limit is checked before reading. A record is never truncated.
- S6. No forensic-erasure claim is made.

**Functional:**
- F1. Exactly one concurrent writer wins, and the loser sees a conflict.
- F2. Response bytes are stored once and are immutable. Every delivery sends the stored bytes, re-rendering is refused after any attempt (D-16), and `contentSha256` is checked before the transport call.
  - **Pending decision (X-I5-2, Agent 9 vs Agent 2):** before any attempt could have reached the tablet, a damaged stored PDF may be re-rendered **only if** the re-rendered bytes have the recorded `contentSha256`. That makes them the same immutable bytes. Otherwise the result is `needs-owner`, or `failed` when no attempt was made. Agent 2's current `needs-owner` is safe. The reference model keeps `failed` until the owner and Agent 6 decide.
- F3. An upload result is accepted only if `requestKey === responseId`, `status` is in the contract set, and `contentSha256` matches when echoed. Anything else gives `delivery-unknown` (D-27).
- F4. One delivery owner per response (`claimDelivery`): a second coordinator never uploads (D-26).
- F5. Cancellation follows OD-1 (D-23).
- F6. Recovery: in-flight generation → `abandoned`; in-flight delivery → `delivery-unknown`; nothing is regenerated or retried blindly.

### P2.6 Backward compatibility and migration
- `PrivateStore` stays and is implemented on top of `VersionedStore`: `put` = read + CAS (conflict logged), and `putIfAbsent` = `compareAndSet(…, 0, v)`.
- Existing keys that violate the new rule (uppercase, dots) are **not** renamed in place. A one-way reader maps them to `k_` + sha256 of the old key (lowercase), and the old file is left for a migration report. No such keys exist in production yet, because storage activation is disabled at `be2bd55`.
- Agent 2 ledger records are mapped to the 13 states by a reader and never rewritten.
- The mock store gains revisions, limits and key validation (fixes D-21). Tests relying on `../` keys or oversize values change on purpose.

### P2.7 Consequences of missing or invalid fields

| Item | Missing | Invalid |
|---|---|---|
| Revision header | `CORRUPT` | `CORRUPT` |
| `expected` revision | Write refused (`CONFLICT`) | Same |
| `JournalEntry.epoch` | Stale, so `abandoned('lock-invalidated')` before transport | Same |
| `contentSha256` | Delivery refused, then `failed` (no attempt) or `needs-owner` (after an attempt) | Same |
| `owner` lease | Delivery not claimed, so no upload | Expired lease: reclaim needs CAS. The previous owner's in-flight attempt becomes `delivery-unknown`. |
| `UploadResult.requestKey` | `delivery-unknown` (D-27) | `delivery-unknown` |
| `UploadResult.status` | `delivery-unknown` | `delivery-unknown` |
| `limits` | The store refuses to open (configuration error) | Same |
| Class retention | Default 1 (most conservative for learning data). C4 can never be configured below current + 3. | Refuse to open |

### P2.8 Acceptance tests
1. `versionedStore.test.ts` (15, including I5 Windows keys and retention) and `lifecycle.test.ts` (21, including I5 D-23).
2. `store.compat.test.ts` (13) against the real store on **Windows** (Agent 1), including crash, torn-write and bit-flip injection, an exclusive-create refusal, and two processes racing for one revision.
3. `a2polling.compat` D-26 and D-27, and `a2.compat` K-4(10) D-20, K-6(13) D-16 and #24b D-23, pass at the implementing Agent 2 head.
4. Agent 6 STORAGE-ACCEPTANCE SA-01..SA-14 and case 9 (delete-all leaves C4 identical).
5. Physical tests P-ST-4 (20 random kill points; the lock never rolls back) and P-ST-6 (reserved names) on the target laptop (Agent 1).

### P2.9 Integration dependencies
- **Before P2:** P3 (keys), and Agent 1's Windows publish primitive and flush proof.
- **Depend on P2:** P4 (lock and epoch persistence), delivery, learning memory (F27), conversation memory, snapshots.

### P2.10 Rollback
Revert the code on the integration branch. **Data plan:** v2 records stay readable by a v2 reader that is kept in place, so the reader is never dropped while v2 data exists. Rolling back disables delivery (journal unavailable means no upload) and learning memory (disabled). The lock reads as locked.

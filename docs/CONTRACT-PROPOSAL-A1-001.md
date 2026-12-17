# Shared-contract proposal A1-001 (Agent 1 → Agent 2): integration requirements

Status: **PROPOSED, not applied.** `src/contracts/` is unchanged. Changes are made only by a reviewed pull request (AGENTS.md §3), after the owner and Agent 2 agree.

## Summary

| # | Agent 2 requirement | Change needed? | Proposed change | Owner |
|---|---|---|---|---|
| 1 | Stable notebook identity across restarts | **Yes** | Redefine `NotebookHandle` as a stable, opaque, keyed hash | A1 (device.ts) |
| 2 | Stable page identity across insertion and reordering | **Yes** | Add `pageKey` and `pageKeySource` to `NotebookPage`; `ChangeEvent` lists page keys | A1 (device.ts) |
| 3 | Baseline reset on unlock | **Yes** (small) | `DeviceClient.resetBaseline(notebook)` | A1 (device.ts) |
| 4 | No retroactive ANSWER activation for commands written while locked | **Yes** (small) | `ActivationEvent.firstSeenSnapshot` + rule in recognition.ts doc comment | A2 (recognition.ts) |
| 5 | Separate composition and delivery states | **Yes** | New `contracts/journal.ts` with the state machine | A1 + A2 |
| 6 | Upload idempotency keys | **No** (exists) | Specify the key derivation; add `documentRef` to `UploadResult` | A1 (device.ts) |
| 7 | Persistent request journal | **Yes** | `RequestJournal` interface in `journal.ts`; `'journal'` store namespace | A1 (store.ts) |
| 8 | Local Ollama through a guarded loopback interface | **No** (interface exists) | Document limits only; A1 implements the guarded transport | A1 implements, A2 consumes `LlmProvider` |

## Details

**1. Notebook identity.**
- Today `NotebookHandle` is "run-local", which breaks the ledger and lock state after a restart.
- Proposal: `NotebookHandle` = `nb_` + HMAC-SHA-256(device notebook ID, per-installation secret kept in the private data root), truncated to 32 hex characters.
  - It's stable across restarts and renames, and opaque. It can't be reversed to the tablet ID without the secret.
  - It's still never a name or a raw tablet ID.
- Physical caveat: depends on the listing exposing a stable ID. B1 will confirm this; until then mocks use synthetic IDs.

**2. Page identity.**
- Add to `NotebookPage`:
  - `pageKey: string` (opaque);
  - `pageKeySource: 'device' | 'content'`.
- `'device'` is the tablet's own page ID. It survives insertion and reordering, and is used only if B2 shows the export carries it.
- `'content'` is a fingerprint of the page strokes or image. It survives reordering, but **not** edits: an edited page is a new key.
  - Agent 2 must treat a `'content'` key as "same content", not "same page".
- `pageIndex` stays for display only.
- `ChangeEvent.changedPages` becomes `{ pageIndex, pageKey }[]`.
- Ledger keys should use `pageKey` + stroke-geometry hash, not `pageIndex`.

**3. Baseline reset.**
- `resetBaseline(notebook, signal)` makes the next `pollChanges` take the current state as the baseline and report **no** changes for it.
- Agent 2 calls it on `UNLOCK_AI`, before resuming activation.

**4. No retroactive activation.**
- Add `firstSeenSnapshot: SnapshotRef` to `ActivationEvent`. This is the snapshot in which the command's strokes first appeared.
- Rule: an `ANSWER` whose `firstSeenSnapshot` was captured while locked is recorded in the ledger as `suppressed-locked` and never answered.
- Together with item 3 this covers both timing orders.
- `isActivationEvent` gains the key. This is a breaking change to the validator, coordinated in the same pull request.

**5 + 7. Journal and states.**
- New pure file `contracts/journal.ts`:
  - `type RequestState = 'received' | 'composing' | 'composed' | 'delivering' | 'delivered' | 'failed-compose' | 'failed-delivery' | 'cancelled' | 'suppressed-locked'`
  - `RequestJournal { begin(ledgerKey, snapshot); transition(ledgerKey, from, to, detail?); get(ledgerKey); pending() }`
- Transitions are compare-and-set, and durable before work starts.
- Agent 2 owns the composition states; Agent 1 owns the delivery states.
- After a crash, `delivering` resumes delivery with the same request key and never re-composes.
- Add `'journal'` to `StoreNamespace`.

**6. Idempotency.**
- `requestKey` = `rq_` + SHA-256(ledgerKey + composed PDF hash), truncated to 32 hex characters, so a retry after a crash reuses it.
- `UploadResult` gains `documentRef: string | null` (opaque).
- How "already-present" is detected on the tablet is unverified until B3. Until then the guarantee is local: journal plus ledger.

**8. Ollama.**
- The `LlmProvider` contract is sufficient.
- Agent 1 will add an allowlisted `http://127.0.0.1:11434` transport in the network guard. It allows `POST /api/chat` only, with no redirects, a response size cap, timeouts and abort.
- Agent 2 must not open sockets itself; boundaries.test.ts already enforces this.
- Not started: this needs owner approval and a local Ollama installation, which is a dependency.

## Order of work if accepted

1. One pull request for items 1, 2, 3, 6 and the `journal.ts` file, with matching mock updates (A1).
2. One pull request for item 4 (A2).

All of it works with mocks; only item 1 (ID source) and item 2 (`'device'` keys) wait on B1 and B2 physical results.

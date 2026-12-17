# Integration handoffs, P1e section I (Agent 2 → Agent 5)

Status: synthetic mocks only. No shared contract changed (`src/contracts` is identical to `origin/main`).
The acceptance tests are in `tests/integration/ai/securityRemediation.test.ts`, in the
"P1e integration acceptance (Agent 5 readiness items)" describe block.

## 1. Acceptance tests

| Test | Guarantee | Agent 5 item / evidence |
|---|---|---|
| I-1 stable keys | A request key is derived from notebook, page and command alone. The device title carries `· ref <10 hex>` of that key, so a retry or a reconcile finds the same document. | Idempotency, #23 |
| I-2 two coordinators | Two coordinators on one store upload a composed response once. | S6-D06 attempt tokens |
| I-3 compare-and-set | Two concurrent `ledger.advance` calls from the same revision: exactly one wins. | New in P1e (§2) |
| I-4 cancellation survives restart | `cancel(key)` with a new store handle and a new coordinator still abandons; nothing is uploaded. | OD-1, #24 (with the #24b divergence) |
| I-5 corrupt response record | A corrupt stored response is never rendered or uploaded; the entry goes to the owner. | #36 |
| I-6 page count | The rendered PDF has the page count the composition promised. | PDF acceptance |
| I-7 gap batch | A batch observed after a gap (no prior baseline) never establishes a baseline that would answer commands written while locked. | Approved decision: commands written while locked never activate |
| I-8 ownership | A second process during an in-flight upload never sends. It may leave the entry or demote it to `delivery-unknown` for reconciliation. | #23b (§3) |
| I-9 epochs | A response composed before lock → unlock is `abandoned-stale-epoch`, never delivered. | S6-I01 |
| I-10 recovery | An interrupted generation is not regenerated; composed work is delivered once. | #23c |

## 2. Ledger compare-and-set (design)

`PrivateStore` offers atomic create (`putIfAbsent`) and replace (`put`), but no compare-and-set. The ledger builds
one from them without a contract change:

- `LedgerEntry.rev` (optional, absent = 0 for entries written before P1e) counts transitions.
- An advance from revision `r` first creates the token `ledger/cas-<r>-<key>`, which holds the exact new entry, and only then
  writes the entry. Only one caller can create the token, so a concurrent advance from the same revision loses (`false`).
- A loser rolls the write forward: if the entry is still at `r` and the token is valid, it writes the token's
  bytes. A crash between token and entry therefore never leaves the entry stuck. Writing identical bytes twice is idempotent.
- If the entry write fails, the token is withdrawn so that the failed transition is not rolled forward later (S6-I03).
  If the withdrawal also fails, the worst case is a `delivery-pending` entry. That entry is demoted to `delivery-unknown`
  and reconciled, never re-sent blindly.
- Tokens are never deleted after a successful transition; one small record per transition. Pruning them
  is a storage-retention decision for Agent 5 and the owner, not made here.

## 3. Delivery ownership and crash recovery

- A `delivery-pending` entry found at the start of a pass is demoted to `delivery-unknown` and reported
  `needs-reconciliation`. It is never re-uploaded. This is Agent 5 #23b, and it holds whether the earlier
  owner crashed or is still alive: the store has no process identity, so the two cases cannot be told apart.
- A trial "lease" that would let a live owner keep `delivery-pending` was tried and withdrawn in P1e.
  It broke #23b: a restart inside the lease would not demote the entry. A lease would need process identity or
  heartbeats in a shared contract.
- Attempt tokens `att-<n>-<key>` (S6-D06) still stop a second coordinator from starting a second
  attempt for a `composed` entry. `attemptLeaseMs` applies to those tokens only.

## 4. Dependencies

| Agent | Needed from them | Status |
|---|---|---|
| Agent 1 | Run the conformance kit on device (`docs/agent2/CONFORMANCE-PROCEDURE.md`); the real `reconcile()` port using `responseId` and `contentHash` | Pending; nothing was run from the cloud |
| Agent 5 | Accept the two documented divergences (#24b and #36b/#36c); decide whether CAS tokens are retained or pruned; tell me which items the integrated tree runs | Pending |
| Agent 6 | Independent re-verification of D04b, E07, G14, I04b, I08 and I08b at the next tag; D08 and I05c need contracts C-S3-1 and C-S3-6 | Pending (not claimed resolved here) |
| Agent 11 | Overlay styles (`GENERATED_STYLE`, `HANDWRITING_STYLE`) and the confusable-pair list (`ACADEMIC-RECOGNITION-CONTEXT-P1E.md`) | Shared as documents; no code imported |

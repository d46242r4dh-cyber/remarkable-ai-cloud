# I4: retention, cleanup and preservation (D2, D7)

Agent 5, 2026-12-15.

**No automatic deletion is authorized.** Every removal is an explicit, owner-initiated procedure that is listed, confirmed, CAS-protected and leaves tombstones. The reference implementation is `tests/fixtures/agent5/contracts/operations.ts` (`cleanupVerdict`, `compactLedger`, `deleteAllLearningData`), with tests in `tests/agent5/contracts.test.ts`.

| Record class | Target | Strongest permitted action | Why it is preserved |
|---|---|---|---|
| Original notebooks | forever | **never** | the owner's work |
| Lock and authorization state | current | **never** | removing it could unlock the AI |
| Activation identities (ledger) | indefinite | compaction that keeps every key | an expired identity could re-activate an old command |
| Response metadata and journal (duplicate suppression) | indefinite while it suppresses duplicates | compaction only | prevents duplicate delivery |
| Delivery evidence (unknown or needs-owner) | until resolved by the owner | keep | proof of what may be on the tablet |
| Unlock baselines | current and previous epoch | replaced by the next complete baseline | prevents pre-existing commands from activating |
| Operational security records | 90 days (proposed target) | cleanup at the owner's request after 90 days; **longer while referenced by an open investigation or unresolved incident** | audit trail of locks, refusals, recovery |
| Response content (PDF bytes, rendered text) | 30 days (configurable) | cleanup at the owner's request after expiry; never while the response is active or unresolved | separate from logical identity, so expiry cannot re-enable a command |
| Notebook snapshots | at most 20 per notebook | cleanup at the owner's request; at the limit, warn and stop snapshotting | needed for change detection and baselines |
| Learning data | until the owner deletes it | delete-all-learning-data | personal data; opt-in |
| Saved study materials | until the owner deletes them | separate owner action | owner's material |

**Delete-all-learning-data:**
- It removes the learning data only.
- It preserves lock, activation-identity, response-lifecycle, delivery-reconciliation and operational-security records. Those hold minimal information and are never used for personalization.
- Tombstones make sure stale writes, caches and older revisions cannot bring the data back. Agent 6's `a55138f` delete-all resurrection tests are the security gate.

**Compaction rules:**
- No identity is dropped.
- No unresolved record is touched.
- A compacted ledger must answer "seen" for every key it held. A record may move into a digest set but may never disappear.

# P1f checkpoint 4 — staged recognition, ledger scalability and compare-and-set

Agent 2. Sections I, J and K.

- Synthetic data only.
- No shared contract changed; no new dependency; no competing storage.
- **No production streaming claim** and **no cross-process atomicity claim**.

## I. Staged, sequential recognition (`src/recognition/staged.ts`)

### Fingerprints
`pageFingerprint(page, identity, input)` hashes exactly what the provider reads:
- the strokes, with x, y and pressure; or the SHA-256 of the image bytes;
- the width and height, the notebook and the page index;
- `recognizerIdentity`: provider name, input kind, mock and local flags, an explicit model version, and the recognition options.

A page lacking the input its provider reads has **no fingerprint and is never cached**. The snapshot reference is deliberately excluded: a cached result is rebound to the current snapshot.

### Cache
`createRecognitionCache`:
- **Memory only.** No persistence, so it is not a second store.
- **Bounded.** Entries and total characters are capped (defaults 256 and 2 M), with least-recently-used eviction. Oversized results are not cached.
- **Invalidation.** Per notebook (`invalidate`), on any change of the processing scope (it is bound to the lock scope, so a lock or unlock clears it), on a recognizer identity, version or option change (part of the key), and after a failure (a failed page is never cached).

### Executor
`recognizeStaged(provider, pages, signal, options)` runs pages strictly one after another.

| Mode | Behaviour |
|---|---|
| `baseline` | Never reads the cache. Every page is recognized afresh. |
| `incremental` | Unchanged pages come from the cache and are **marked `cached: true`**. |

- **Ordering.** Changed pages are recognized before cache hits, so new handwriting, including a LOCK AI, is never queued behind cached pages.
- **Bounded queue.** `maxPages` (default 500) limits the pages recognized per run. The rest are **deferred and reported**, never dropped, and the run is `complete: false`.
- **Stops.** Cancellation and `stillAllowed() === false` stop the run between pages, as does an error thrown by `stillAllowed` (fail closed). The rest is deferred.
- **Lock candidates are never removed.** Command detection runs later on every result, cached or fresh. A cached page that contains LOCK AI still reaches the engine.

### Safety coupling with the engine
The engine refuses to establish or extend a baseline from any batch that contains a cached page (checkpoint 1, `coverage()`, note `baseline-deferred: cached-recognition`). **The cache can therefore never replace full recognition for a new unlock baseline**, even if a caller misuses it.

### Answer flow
`AnswerFlowDeps.recognitionCache` is optional and off by default. `handle()` uses the cache in incremental mode, bound to the current scope. `baseline()` never uses it.

### Tests
- `tests/unit/recognition/staged.test.ts` (11): fingerprints, cache bounds and invalidation, baseline versus incremental, the bounded queue, cancellation, a scope change, an unreadable lock state, failure, and lock-candidate preservation.
- `tests/integration/ai/stagedFlow.test.ts` (2): a baseline recognizes every page; a later pass recognizes only the changed page; a new LOCK AI beside cached pages locks.

Mutation checks: using the cache in baseline mode makes 1 test fail; removing the queue bound makes 1 test fail.

### Not done, and why
- **Multi-page model context** (passing neighbouring pages to a recognizer): providers take one page today. The executor returns results in page order for downstream context.
- **Persistent cache:** would need an owner decision on keeping recognized text at rest (privacy).
- **Progressive delivery and streaming:** not claimed.

## J. Ledger scalability (Agent 7 S-1)

**Finding confirmed.** `ledger.list()` read and parsed every ledger entry on every delivery and recovery pass.

### Change (`src/activation/ledger.ts`)
- **Markers.** Each open (non-terminal) entry has a marker `open-<key>` in the existing `activation` namespace. It is written **before** the entry is reserved and removed **after** the entry becomes terminal.
- **Atomicity.** Each marker is its own key: there is no read-modify-write of a shared index, so nothing can be lost by an interleaving.
- **Hints only.** The ledger entry remains the only source of truth; every marker is re-checked against it.
  - A marker without an entry is skipped.
  - A stale marker of a terminal entry is removed lazily.
  - A marker in front of a corrupt entry is kept, because the entry still blocks re-triggering (S6-I02).
- **Reconciliation.** The first `list()` of every ledger instance (every process start) and every 64th afterwards (`fullScanEvery`) are full scans that **repair missing markers**. This covers entries written before P1f, restored from a backup, or written by an interrupted reservation. A list that asks for terminal states is always a full scan.
- **Fail closed.** If a marker cannot be written, nothing is reserved and the reservation throws.
- **History.** Nothing is archived, compacted or deleted.

### Tests
`tests/unit/activation/ledgerIndex.test.ts` (11):
- 100, 1,000, 5,000 and 10,000 records with 10 open: the same result as a full scan, oldest first, and **at most 10 entry reads** in steady state against N for a full scan;
- 300 randomized lifecycles, where every indexed list equals a fresh full scan for 4 state sets;
- legacy entries without markers, a marker lost mid-process (found within `fullScanEvery - 1` passes and at every restart), crash windows, a failed marker write, corrupt entries, and history preserved.

Mutation checks: no marker write makes 1 test fail (the repairing scan hides the rest, by design); no first full scan makes 6 tests fail.

### Measurements
Cloud only, using `tests/fixtures/activation/perfLedger.ts` and the memory store.

| Records (10 open) | Entry reads, full / indexed | Full scan | Indexed list | `keys('activation')` alone |
|---|---|---|---|---|
| 100 | 100 / 10 | 7–12 ms | 0.3–0.4 ms | 0.3 ms |
| 1,000 | 1,000 / 10 | 3–5 ms | 2.6–4.9 ms | 4.3 ms |
| 5,000 | 5,000 / 10 | 20–33 ms | 16–21 ms | 17 ms |
| 10,000 | 10,000 / 10 | 48–53 ms | 35–39 ms | 32 ms |

**Read honestly.** Entry reads (on a real store, one file read and JSON parse each) drop from N to the open count. Wall-clock time in the memory store is dominated by **key enumeration**, because `PrivateStore.keys(ns)` has no prefix filter. The `activation` namespace also holds about 4 compare-and-set tokens per request (3,990 keys per 1,000 records), and these must stay: deleting one would let a stale writer replay an old transition.

### Proposals (not implemented, need Agent 1 or the owner)
- **OD-P1f-6:** `keys(ns, prefix)` in the PrivateStore contract, or a dedicated `ledger-index` namespace. Either is a shared contract change.
- **OD-P1f-7:** a store-level conditional write (compare-and-set on bytes). With it, compare-and-set tokens become unnecessary and the token namespace can be compacted.
- **OD-P1f-8 (retention, with Agent 5):** keep every terminal entry. Archival into immutable, sealed segments (`recordIntegrity.ts` envelope) is proposed only after the owner sets a retention period. Until then, nothing is removed.

## K. Compare-and-set and concurrency

The checkpoint 1 tests (`ledgerCas.test.ts`, 15) remain. They cover token placement, binding to the replaced bytes, roll-forward after a crash, a failed put, restore resistance and corrupt tokens.

The markers above add no shared mutable record. They are written with plain `put` before the reservation and checked against the entry.

**Atomicity is simulated.** It is exactly as strong as the real store's `putIfAbsent` (Agent 1, C-S3-5). Nothing here proves cross-process behaviour on the PC; that needs Agent 1's store and Agent 9's reliability harness.

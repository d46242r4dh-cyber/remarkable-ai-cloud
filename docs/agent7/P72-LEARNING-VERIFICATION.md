# P7.2 Part G: Agent 4 adaptive-learning storage, deduplication and memory reverification

Agent 7, P7.2 checkpoint 4. Evidence labels: **[M]** measured here, **[R]** read in code, **[E]** estimate, **[T]** target.
All runs are cloud Linux (Node v22.23.5) on Agent 7's in-memory stores. They are **not** laptop evidence, and per-put disk costs (atomic file replace) are not included. All data is synthetic.
Agent 4 owns the code. Agents 1, 5 and 6 own the storage contract, its specification and the privacy rules. The alternatives below are isolated research models in `benchmarks/agent7/learning/`. They are not changes to Agent 4's code.

## Commits

| | Commit | Notes |
|---|---|---|
| CP1 baseline | `06c240d` | |
| Reverified now | **`4e74927`** (`claude/cool-johnson-gv6yvt`) | Batch 3 A–L and batch 4 A. Adds checksummed learning-memory records, retention on read (S6-G02), an in-process deletion generation, session lifecycle work, and a `casStorage.ts` compare-and-set protocol prepared for Agent 5's proposed K-1 `VersionedStore` (not wired in) |

## P7.1 / CP2 findings → status at `4e74927`

| Item | Before [M] | Now [M] | Status |
|---|---|---|---|
| Dedupe `consolidateDuplicates` at 2,000 cards | 6,156 ms | **5,928 ms** (probe median); 7,956 ms including deck build | **OPEN.** An exact 17× alternative exists (below) |
| Learning-memory write: whole-scope rewrite | 176 ms per 50 records at 2,000 events (3.5 ms each) | **540 ms per 50 (10.8 ms each)**; 299 KB rewritten per record | **REGRESSED 3×.** Cause measured below (checksum cost); fix is exact and local |
| Deck save + load at 2,000 cards | 13.0 ms | **53.1 ms** | **REGRESSED 4×.** Partly the same checksum; rest not attributed |
| Memory off: zero writes | 0 | **0** (50 calls, 0 bytes) | **Holds** |
| S-2: expired sessions count toward the limit of 20 | 954 / 1,000 starts refused | **0 refused**; persisted sessions stay at 19 | **CLOSED** (`resilience-stability-a4-4e74927`) |
| S-3: silent acceptance of single-bit flips | deck 21.4 %, scope 14.9 % | **deck 0 / 6,381; scope 0 / 3,159** | **CLOSED for Agent 4** (`resilience-integrity-a4-4e74927.json`) |
| C-13 repeated workloads (learning memory, flashcards, sessions) | pass | **pass**: retained ≤ 0.35 MB, handle Δ 0 | **Holds** |
| Cross-process stale write after deletion | not tested | **restores deleted events** (11 events back after `deleteScope`) | **OPEN, known and documented by Agent 4** (S6-G11/G11b, needs Agent 1 CAS). Single-process use is unaffected |

Comparison file: `results/compare-a4-06c240d-4e74927.md`. Probe results: `results/cloud-probe-p72-a4-4e74927.*`.

## 1. Duplicate detection: exact faster alternatives

Tool: `benchmarks/agent7/learning/dedupe.ts`. Results: `results/a4-dedupe.*`.

**Constraint: semantics unchanged by construction.** Both alternatives run Agent 4's own loop:
- cards in id order, the same `gone` set and greedy merge;
- `keep` = longer history, `deck.merge`, `max` 200;
- the final decision is still Agent 4's `isDuplicate(a, b)`.

They change only *which pairs* reach `isDuplicate`:

- **cached:** every pair is checked, but token sets are computed once per card. Agent 4 re-tokenizes both texts for every pair.
- **prefix:** an exact prefix filter (the PPJoin rule).
  - Two sets with Jaccard ≥ t share a token among the first |x| − ⌈t·|x|⌉ + 1 tokens of x under one global order (rarest first).
  - Cards whose front has no tokens are all candidates of each other, because J(∅, ∅) = 1 in Agent 4's `similarity`.
  - It uses Agent 4's exact `tokens()` from `text.ts`, including stopwords and its `normalizeForCompare`.

Synthetic deck: every 10th card rewords card k−5. Its front gains one token, giving Jaccard 6/7 ≈ 0.857, just above 0.85. Its back changes case, giving Jaccard 1.0.

| Cards | Deck record bytes | Merges | A4 ms | Cached ms | Prefix ms | Pairs to `isDuplicate`: all / prefix | Merges identical to A4 |
|---:|---:|---:|---:|---:|---:|---|---|
| 100 | 35,594 | 10 | 32 | 5.9 | 3.4 | 4,291 / 10 | yes / yes / yes |
| 500 | 179,404 | 50 | 492 | 57 | 34 | 107,839 / 50 | yes / yes / yes |
| 2,000 | 722,430 | 200 | 7,956 | 910 | **459** | 1,745,131 / 200 | yes / yes / yes |

- Times include building the deck, which is the same in every column. The speed-up of the consolidation step itself is therefore larger than the 17× shown.
- The framework test `learning.test.ts` checks that the filter **never misses** a pair with front Jaccard ≥ 0.85. It uses 20 random small-vocabulary decks with many near-duplicates and empty fronts, against a brute-force reference.
- **Recommendation G-1 (Agent 4):** replace the inner pair loop with the prefix-filter candidates, keeping `isDuplicate` as the decision. Do the cached token sets first: a smaller change, 9× [M].
- The same filter can replace `deck.add`'s linear `findDuplicate` scan, which costs 405 → 328 ms to build 2,000 cards [M]. The index then has to be maintained on add, merge and delete.
- Regression requirement: identical merge lists against the current implementation on fixed seeded decks. Consolidation at 2,000 cards ≤ 500 ms on cloud [T]; the laptop target is set in the CP6 dashboard.

## 2. The learning-memory and deck slowdown is the new checksum, and an exact fix exists

- A CPU profile of 50 records at 2,000 events [M]: `fnv1a` 3,240 ms self time and `fingerprint` 2,257 ms, ahead of `decodeRecord`/`encodeRecord` (about 1,180 ms each). This is over the whole prefill-plus-measure run.
- `fingerprint(text) = fnv1a(text) + fnv1a('\u0001' + text)` [R]. The second pass first builds a concatenated copy of the ~300 KB body, then walks it character by character. Every read-modify-write does it twice: decode verifies, encode signs.
- `learning/fingerprint.ts` computes both FNV lanes in **one loop over the original string**. The output is bit-identical: 0 mismatches in 2,005 samples, including empty, NUL, surrogate and random UTF-16 strings [M].

| Body | `fingerprint` now | Fused equivalent |
|---:|---:|---:|
| 20 KB | 0.66 ms | 0.06 ms |
| 80 KB | 2.41 ms | 0.23 ms |
| 300 KB | 8.73 ms | 0.83 ms |
| 720 KB | 21.0 ms | 2.12 ms |

**Recommendation G-2 (Agent 4, urgent and small):** replace `fingerprint`'s body with the fused loop. Stored checksums do not change, so existing records stay valid and no migration is needed. This removes most of the 3× regression while keeping the S-3 integrity fix that caused it. The rest of the per-record cost is still the whole-scope rewrite (§3).

## 3. Segmented storage: model, guarantees and costs

The assignment said: "Do not recommend segmented storage without accounting for atomicity, revision checks, deletion and retention requirements. Preserve memory-off behaviour. Do not allow stale writes to restore deleted learning information."

Tool: `learning/segmented.ts`. Results: `results/a4-segmented.*`. It models **learning events only**; preferences, goals, priorities and retention policy are small and stay in the manifest.

**Design (over the existing `PrivateStore`: get, put, putIfAbsent, delete, keys; keys match Agent 5's K-1 pattern):**

| Key | Meaning |
|---|---|
| `epoch.<n>` | Deletion epoch, created with `putIfAbsent`. `deleteAll` bumps it first, so readers ignore older epochs at once |
| `man.<epoch>.<rev>.<scope>` | Immutable manifest revision, created with `putIfAbsent`. That is a compare-and-swap built from the existing contract. The current manifest is the highest revision in the current epoch |
| `seg.<epoch>.<rev>.<nonce>.<i>.<scope>` | Immutable segment of ≤ 64 events, written *before* the manifest that references it. Unreferenced segments are garbage |

Rules:
- **Commit** means `putIfAbsent(man r+1)`, then a re-list. The write is committed only if r+1 is still the highest revision. This closes the ABA case where cleanup deleted r+1 after r+2 existed.
- **deleteScope** commits a tombstone manifest (retrying until it wins), then deletes segments.
- **Sweep** deletes segments that are unreferenced with rev ≤ current, or from older epochs. Higher revisions may belong to a writer still in flight; they become sweepable as soon as anyone commits.
- **Retention** is exactly Agent 4's `applyRetentionTo` on the concatenation: events are sorted by `at`, age removes a prefix, count keeps the last N. Only boundary segments are rewritten. Retention also applies on read, matching S6-G02.

| Requirement | Evidence [M] |
|---|---|
| Same observable events as Agent 4 | Seeded fuzz of 1,500 steps against the real `createLearningMemory` at `4e74927` (record with out-of-order times, clock advance, setRetention, deleteTopic, deleteScope), comparing event lists after **every** step: **0 mismatches** |
| Atomicity / failed writes | A refused write at each put position leaves the state unchanged; the retry succeeds; after sweep, 1 manifest and no orphans remain |
| Revision check | The second writer to reach revision r+1 gets CONFLICT |
| Stale writer cannot restore deleted data | Another-process writer paused before commit, then `deleteScope`: writer CONFLICT, 0 events, 0 segment keys after sweep |
| ABA after cleanup | Writer paused, two commits plus cleanup of r+1, writer re-creates r+1: CONFLICT, and its event is never visible |
| deleteAll | Stale writer CONFLICT, 0 events; only the content-free epoch key remains |
| Memory off | 0 store writes |
| Corruption | 0 of 2,920 segment and 0 of 3,456 manifest single-bit flips accepted (Agent 4's own envelope) |

Write cost per record (50 records measured after N events; synthetic events of about 150 bytes each):

| Existing events | Agent 4 bytes per record | Model bytes per record | Agent 4 puts | Model puts | Agent 4 ms | Model ms | Read-all ms (Agent 4 / model) |
|---:|---:|---:|---:|---:|---:|---:|---|
| 100 | 18,945 | 5,430 | 1 | 2 | 0.54 | 0.24 | 0.34 / 0.47 |
| 500 | 78,811 | 5,524 | 1 | 2 | 3.29 | 0.21 | 1.20 / 1.00 |
| 2,000 | 299,495 | 15,731 | 1 | 3 | 10.2 | 0.62 | 5.32 / 3.72 |

Costs and caveats (so this is not recommended blindly):

- **More puts and more keys.**
  - Puts: 2–3 per record instead of 1. On a disk store each put is an atomic file replace, so per-put cost dominates for small records. The net latency gain on the laptop is **[U]** until Agent 1's store is measured. The byte reduction (19× at 2,000 events) is certain.
  - Keys: 35 per 2,000-event scope instead of 1.
  - Listing: the model lists keys on every operation, while Agent 4 at `4e74927` lists keys only when it creates a scope (`memory.ts:328`) [R]. With K-1 `compareAndSet` the manifest is one known key and the listing disappears.
- **Native CAS makes it simpler.** With Agent 1's proposed K-1 `compareAndSet`, the manifest becomes one CAS key and the immutable revision-key trick is unnecessary. Agent 4's `casStorage.ts` already has the epoch, compensation and sweep logic for that world [R]. **The model should not compete with it.** Its value is to show that segmentation and that protocol are compatible, and to put numbers on the size problem below.
- **Not a single-transaction rewrite.** Segment writes followed by a manifest commit are atomic for readers, because unreferenced segments are invisible. On-disk garbage after a crash depends on the sweep running; the restart sweep is in Agent 4's protocol [R].

## 4. Storage limits: the proposed 64 KiB value limit conflicts with Agent 4's record sizes

Agent 5's I2 contract spec proposes `maxValueBytes` = **64 KiB** for operational records ("Agent 7 to confirm", `I2-CONTRACT-SPEC.md` line 23). Measured record sizes [M]:

| Record | 100 | 500 | 2,000 (Agent 4 maximum) | Approximate count that fits in 64 KiB |
|---|---:|---:|---:|---:|
| Learning-memory scope, by events | ≈ 19 KB | ≈ 79 KB | **≈ 299 KB** | ≈ 430 events |
| Deck, by cards (short synthetic cards) | 35.6 KB | 179 KB | **722 KB** | ≈ 180 cards |

Agent 4's `casStorage.ts` keeps one deck of up to `CAS_LIMITS.deckCards` = 2,000 cards in one CAS key [R]. Agent 4's own `MAX_RECORD_BYTES` is 4 MB [R]. Real cards with longer text (`textChars` 4,000) would be larger still.

**Agent 7's answer to "Agent 7 to confirm" (decision: Agent 5 with Agents 1, 4 and 6):**
- **Do not adopt 64 KiB** for the `study` and `learning-memory` namespaces while Agent 4 stores whole decks and whole scopes in one value. It would turn ordinary use (about 180 cards, about 430 events) into LIMIT errors.
- Option A (interim): 1 MiB per value for those two namespaces. That covers the measured synthetic maximum (722 KB) with headroom, though not worst-case long cards, which Agent 4's 4 MB limit refuses anyway.
- Option B (later): segmentation as modelled here, with 64 segments of ≤ 64 events or cards each, about 10–25 KB [M]. Then 64 KiB holds.
- Either way, Agent 1 should report per-put latency for 16 KB, 64 KB, 300 KB and 1 MB values on the laptop (proposed measurement, submitted through ChatGPT; **not executed**).

## 5. Other Agent 4 items reverified

| Item | Evidence | Result |
|---|---|---|
| Revision conflicts (in-process) | `saveDeck` refuses to save a deck loaded from, or saved to, another scope/revision: `CONFLICT` observed while profiling [M]. Learning memory uses an in-process deletion generation [R] | as designed |
| Concurrent updates (same process) | `withStoreLock` serializes per store object [R]; C-13 sessions and learning workloads clean [M] | holds |
| Concurrent updates (two processes) | Paused `put` from a second engine instance after `deleteScope`: **11 events restored** [M] | open, documented by Agent 4 (S6-G11/G11b); must stay single-process until Agent 1's CAS store passes verification |
| Session expiry | S-2 closed (above) [M] | closed |
| Retention | Fuzz shows retention-on-read semantics reproduced exactly; purge on read is deferred under the lock [R] | holds |
| Deletion | in-process generation plus listener notification [R]; model shows the cross-process design [M] | in-process holds |
| Storage limits | §4 | needs a decision |
| Recovery after failed writes | single-key atomic replace, so a refused `put` leaves the old record (CP2 r07, all recovery scenarios passed) [M] | holds |

## Handoffs

- **Agent 4:**
  - G-2 fused `fingerprint` (urgent, exact, no migration).
  - G-1 cached tokens, then the prefix filter, for `consolidateDuplicates` and `findDuplicate`.
  - Record-size awareness for §4.
  - Keep single-process use until Agent 1's CAS store is verified (as Agent 4 already states).
- **Agent 5 (with 1, 4, 6):** decide §4 (`maxValueBytes` per namespace). Agent 7's measurements argue against 64 KiB for `study` and `learning-memory` today.
- **Agent 1:** per-put latency by value size on the laptop (proposed, through ChatGPT); `compareAndSet` (K-1) remains the blocker for cross-process safety.
- **Agent 6:** the segment and epoch keys contain the scope id (a fingerprint for notebooks, a course id for courses) but no learning content. The model's tombstone and epoch keys hold no event data. Please confirm that this metadata is acceptable if segmentation is ever adopted.

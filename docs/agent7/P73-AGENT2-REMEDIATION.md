# P7.3 Part D: Agent 2 re-verification and ledger compaction

Agent 7, P7.3 checkpoint 3.

- **Agent 2 head:** `a945a1b3f3b526b8d8802b03760d311f39bbaaa9`. This is the review-cutoff head; see `P73-REFRESH-AND-POLICY.md`.
- **Evidence:** cloud container [M], synthetic data, in-memory stores. Nothing here is laptop evidence.
- **Method:** Agent 2's code is imported read-only from a checkout. Variants are built by anchored runtime patches into the OS temporary directory, and the build fails loudly if an anchor does not match (`test/variants.test.ts`). No Agent 2 file was modified or copied into the repository.

**Results files:**

| File | Contents |
|---|---|
| `results/a2-ledger-p73.json` | race, fuzz, crash points, growth |
| `results/a2-remediation-p73.json` | base64, abandoned generation, unchanged pages |
| `results/cloud-probe-p73.*` | C-3 and H-1 probe timings (checkpoint 1) |

**Commands** (from the repository root):

```
node --expose-gc benchmarks/agent7/a2/ledger.ts --a2=<A2 checkout> --steps=3000 --write --tag=p73
node --expose-gc benchmarks/agent7/a2/remediation.ts --a2=<A2 checkout> --write --tag=p73
```

## 1. Status of Agent 2 items

"Corrected" means corrected in Agent 2's production code at `a945a1b`. A reference variant built by Agent 7 never closes a defect.

| Item | P7.2 | P7.3 at `a945a1b` | Status |
|---|---|---|---|
| **C-3** activation baseline hashing (pure-JS SHA-256) | 170 ms / 20 pages | 157 ms / 20; 480 ms / 60 (probe) | **Open.** `sha256.ts` and `identity.ts` are unchanged since `b50783f`. The P7.2 exact replacement (`a2-sha256.json`: 358 → 74 ms on 5.9 MB, 302/302 identical digests) still applies. It is a reference only |
| **H-1** bitmap base64 (pure JS) | 343 ms encode; 670 ms per request at 2048² | encode 318 ms vs `Buffer` 2.3 ms, **identical output** on 68 sizes, including every length 0–63 and 3 full rasters; request 641 ms | **Open.** `encodeRequest` validation costs 0.06 ms, so the time is in the encoder alone |
| **S-1** delivery pass reads every ledger entry | 4.6 ms last decile at 1,000 | 2.3–3.7 ms at 1,000; 18 ms at 5,000; 40–52 ms at 10,000; reads = entries + 5 | **Open.** Reference index: §2 |
| **S-3** response record corrupted on an interrupted write | 23 of 50 garbled | 23 of 50 (`resilience-recovery-p73`, r10) | **Open.** `save` is still a plain JSON put. Recovery to a usable state is **not** functional recovery while records are garbled |
| **S-4** abandoned generation keeps its timer | open | `handle()` returns **0.3–0.5 ms** after an abort, even when the provider ignores the signal. The chatbot timer is cleared at return (`callBounded`, `src/ai/bounded.ts`, added in `29bd121`). The late provider result (1.4 s and 3.9 s later) is **discarded**: no response record, no upload | **Corrected in production (A2)** for the timer and the late result. **Not** termination: the ignoring provider ran on for 1.4–3.9 s. Ending that work is the provider's job (Agent 1's local runtime); `Promise.race` alone is not termination |
| **S-5** ledger CAS tokens never removed (new in P7.3) | — | 5.0 keys and about 966 B per answer, constant at 1k, 5k and 10k answers | **Open (regression).** Safe compaction reference: §2 |
| **U-1** unchanged pages re-recognized | (P7.2 staged-recognition proposal) | 5 repeated `handle()` calls on identical pages: 5 recognitions, 0 new responses, 0 uploads | **Open, performance only.** Correctness holds: no duplicate answer. Every handle recognizes every page of the notebook, so with a real recognizer cost scales with notebook size, not with changed pages. Mode 1 of `P72-STAGED-RECOGNITION.md` still applies. It needs Agent 1's change list, and cached results never satisfy a baseline |
| Delivery cancellation markers `cxl-<key>` | — | one small key per cancelled response, kept forever | **Accepted by design.** Deleting it would allow re-delivery. Bounded by the number of cancellations; include it in Part G retention sizing |

## 2. Ledger compaction: a reference variant, not production

### 2.1 Why naive compaction is unsafe

Agent 2's ledger advances an entry by winning a `cas-<rev>-<key>` token with `putIfAbsent`. **The tokens are the stale-writer defence.**

The race scenario runs on Agent 2's real code:

1. Writer W reads the entry at `composed` and pauses.
2. P delivers the entry (rev 4).
3. A collector removes the tokens.
4. W resumes.

| Implementation | W's advance | Entry after the race |
|---|---|---|
| A2 unchanged | `false` (refused) | `delivered`, rev 4 |
| A2 + naive collector (deletes tokens of terminal entries) | **`true`** | **`delivery-pending`, rev 3: a delivered answer re-opened (duplicate delivery)** |
| Reference variant (floor compaction) | `false` | `delivered`, rev 4 |

**Conclusion:** token deletion without a floor violates duplicate prevention. S-5 must not be fixed that way.

### 2.2 The reference variant (`a2/ledgerVariant.ts`)

**V-1, pending index:**
- A `pend-<key>` marker is written **before** an entry becomes non-terminal, and deleted only **after** a terminal write. After any crash, the marker set is therefore a superset of the pending entries.
- `list()` re-reads each candidate entry and filters it.
- Entries written before the index existed are found by a one-time scan, which `pend-migrated` marks as complete.

**V-2, floor compaction:**
- For a terminal entry at rev *r*, `compact()` first writes `floor-<key>` = *r*. Only then does it delete the `cas-t-<key>` tokens for *t* < *r* and the marker.
- After winning its token, a writer re-reads the floor and gives up if its rev is below the floor.
- An unreadable floor reads as `MAX_SAFE_INTEGER`, which refuses every write (fail closed).

**Unchanged by either change:**
- entry format, key derivation and lock-epoch recording;
- `list()` results;
- the stale-writer refusal.

### 2.3 Safety evidence

#### Random fuzz

- 3 seeds × 3,000 steps; 4 keys; 3 interleaved processes.
- About 460–496 stale-writer races per seed.
- 16–43 injected crashes at random write positions; collector runs.
- A cancellation marker is present throughout.

**After every step**, a fresh process runs both a delivery pass and a crash-recovery pass. Neither may miss a pending entry.

**At the end:**
- recovery lists are complete;
- re-reservation is refused (duplicate prevention);
- each key is delivered at most once;
- the cancellation marker is kept;
- no terminal state changes;
- the lock epoch is unchanged.

| Implementation | Seed 1 | Seed 2 | Seed 3 |
|---|---|---|---|
| A2 | 0 | 0 | 0 |
| A2 + naive collector | **2** | **1** | **2** |
| **Reference variant** | **0** | **0** | **0** |
| MUTANT: no floor re-read | **1** | **1** | **2** |
| MUTANT: marker ordering reversed | 0 | 0 | 0 (see crash points) |

#### Exhaustive crash points

The random fuzz reaches the marker-ordering window too rarely: only 4 first reservations per seed. So every lifecycle operation (reserve and 4 advances) was crashed after 0–5 writes, 30 points in total. A fresh process must then find every non-terminal entry.

| Implementation | Missed entries |
|---|---|
| A2 | 0 / 30 |
| **Reference variant** | **0 / 30** |
| MUTANT: marker ordering reversed | **2 / 30** (reserve crashed after 1 write; advance to `delivered` crashed after 2 writes) |
| MUTANT: no floor re-read | 0 / 30 |

Both mutants are caught, each by the check designed for it. **The suite therefore has detection power for both orderings the variant relies on.**

#### Coverage of the required properties

| Property | How it is covered |
|---|---|
| **Duplicate prevention** | Re-reserve refused; at most one delivery; race scenario |
| **Restart recovery** | Crash points and per-step recovery passes |
| **Lock epochs** | Epoch recorded at reserve is never changed; compaction does not touch epochs |
| **Moved pages, copied pages** | Compaction is keyed only by the ledger key. Key derivation (`identity.ts`, the epoch-bound `act-v2-` digest) is untouched, so a moved or copied page maps to the same keys as before. Agent 2's own suites remain the evidence for that mapping. **Not re-tested here** |
| **Cancelled responses** | `cxl-` marker kept through compaction |
| **Ambiguous delivery** | `delivery-unknown` and `needs-owner` are non-terminal. They keep their marker and are never compacted (crash points include the `delivery-pending` → `delivered` window) |

### 2.4 Growth (one process, in-memory store, 5 pending at the end)

| Answers | A2: keys / B per answer | A2 `list()` | Index only `list()` | Index + compaction every 100: keys / B per answer, `list()` |
|---|---|---|---|---|
| 1,000 | 5.02 / 970 | 2.3 ms, 1,005 reads | 0.49 ms, 7 reads | 2.03 / 276, 0.18 ms |
| 5,000 | 5.00 / 967 | 18.3 ms | 2.9 ms | 2.01 / 273, 0.72 ms |
| 10,000 | 5.00 / 966 | 40.4 ms (51.6 in an earlier run) | 5.0 ms | 2.00 / 272, 1.8 ms |

**Remaining growth with compaction:** 2 keys per answer, one entry and one floor. That is about 272 B per answer, 2.7 MB at 10,000 answers.

Removing that remainder requires retiring entries. That is a retention decision, because entries are the duplicate-prevention record, so it goes to Part G and the owner. **Agent 7 does not propose deleting entries.**

## 3. Handoff to Agent 2 (prioritized; Agent 2 decides)

1. **S-5 / S-1 (Medium):** adopt the pending index and floor compaction, or an equivalent design. Required tests:
   - the race scenario;
   - the crash-point enumeration;
   - the two mutants.

   Run compaction only between delivery passes, under the request mutex.
2. **S-3 (Medium):** add an integrity envelope to the response record (digest plus write-then-verify); a garbled record reads as missing and fails closed.
3. **H-1 (Medium):** replace the pure-JS `base64` with `Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64')`. Identical output; 2048² goes from 318 ms to 2.3 ms.
4. **C-3 (Medium):** replace the pure-JS SHA-256 with `node:crypto`, or Agent 7's faster exact JS (`a2/sha256.ts`). Digests must be identical (302/302 cases).
5. **U-1 (Medium, with Agent 1 and Agent 5):** mode 1 incremental recognition. Cached recognition is never used for a baseline.
6. **S-4 (Low, Agent 1):** the provider must honour `AbortSignal`, so that abandoned work stops consuming CPU and memory.

**Mutation and equivalence checks run for this checkpoint:**
- naive collector caught 3/3 seeds;
- no-floor mutant caught 3/3;
- marker-order mutant caught 2/30 crash points;
- base64 identical on 68 inputs;
- the variant build refuses changed sources.

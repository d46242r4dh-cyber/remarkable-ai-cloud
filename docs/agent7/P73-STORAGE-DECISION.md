# P7.3 Part G: storage-limit decision package (Agents 1, 4, 5, 6; decision by Agent 5 with the owner)

Agent 7, P7.3 checkpoint 5. **This proposes limits only.** No contract change and no production storage.

**Ownership:**

| Agent | Owns |
|---|---|
| Agent 1 | the store |
| Agent 4 | the record design |
| Agent 5 | the contract (`I2-CONTRACT-SPEC.md` §1, K-1) |
| Agent 6 | the acceptance criteria (`STORAGE-ACCEPTANCE.md`, SA-01…SA-14) |

**Evidence:**
- `results/storage-sizing-p73.json`: a reference model of K-1 on the real cloud Linux file system, built from temp file, `fsync`, no-replace `link` publish, header with SHA-256, and retention.
- `results/a4-segmented-p73.json`: Agent 4 semantics model.
- `results/a2-ledger-p73.json`.
- P7.2 record sizes.

All of it is [M] cloud. **Nothing here measures NTFS, Windows Defender or the laptop.**

Commands:
```
node benchmarks/agent7/storage/sizing.ts --write --tag=p73
node --test benchmarks/agent7/test/storage.test.ts
```

## 1. Measured record sizes (synthetic)

| Record | Owner | Size | Notes |
|---|---|---|---|
| Ledger entry | A2 | ≈ 270 B per answer after compaction (≈ 966 B today with CAS tokens, S-5) | `P73-AGENT2-REMEDIATION.md` |
| Answer document (structured) | A2 / A5 | ≤ 64 KiB by A5 I3 validation | Over-limit refused, never truncated |
| Response PDF | A2 | up to 4 MiB (`response` namespace) | Unchanged proposal |
| Learning-memory scope | A4 | **19 KB / 79 KB / 299 KB** at 100 / 500 / 2,000 events (A4 maximum) | One value per scope today |
| Deck | A4 | **36 KB / 179 KB / 722 KB** at 100 / 500 / 2,000 cards (A4 maximum) | One value per deck today; real cards may be longer (`textChars` 4,000) |
| Search snapshot | A11 | 4.7 MB (50 MiB budget, A11 corpus); **3.0 MB per 300 dense pages** | `P73-ADVANCED-A11.md` |
| Search journal | A11 | ≈ 10 KB per edit, dense page; 93 MB after 9,000 edits | Bounded by entries (50,000), not bytes |

**Under 64 KiB, monolithic records are refused at:**

| Record | Refused at | Typical page size |
|---|---|---|
| Learning-memory scope | **428 events** | 150 B per event |
| Deck | **180 cards** | 360 B per card |

The refusal happens before anything is written: 0 puts, no partial revision, verified.

## 2. Monolithic versus segmented

Monolithic is one value per scope or deck. Segmented is immutable segments under one manifest key.

- **Workload:** 2,000 items, then 50 updates of random existing items.
- **Retention:** 4 revisions unless stated.
- **Platform:** cloud ext4 with `fsync`.

| Layout and limit | Items held | Append ms (last decile) | Update ms | Bytes written per update | Puts per update | Read-all ms | Recover ms | Disk bytes (logical) | Files |
|---|---|---|---|---|---|---|---|---|---|
| Events, monolithic, 64 KiB | **428 (refused)** | 0.70 | — | — | — | 0.11 | 0.01 | 262 KB | 4 |
| Events, monolithic, 1 MiB | 2,000 | 2.05 | 2.90 | **306 KB** | 1 | 0.60 | 0.04 | **1.22 MB** (300 KB) | 4 |
| Events, monolithic, 1 MiB, retain 1 | 2,000 | 2.13 | 2.39 | 306 KB | 1 | 0.78 | 0.03 | 306 KB | 1 |
| Events, segmented 64 per segment, 64 KiB | 2,000 | 1.02 | 1.44 | **13.5 KB** | 2 | 4.54 | 0.13 | 325 KB | 36 |
| Events, segmented 128 per segment, 64 KiB | 2,000 | 0.99 | 1.08 | 21.5 KB | 2 | 0.98 | 0.06 | 316 KB | 20 |
| Cards, monolithic, 64 KiB | **180 (refused)** | 0.84 | — | — | — | 0.11 | 0.01 | 260 KB | 4 |
| Cards, monolithic, 1 MiB | 2,000 | 4.91 | 4.99 | **726 KB** | 1 | 1.38 | 0.02 | **2.90 MB** (720 KB) | 4 |
| Cards, monolithic, 1 MiB, retain 1 | 2,000 | 4.42 | 4.70 | 726 KB | 1 | 1.75 | 0.03 | 726 KB | 1 |
| Cards, segmented 64 per segment, 64 KiB | 2,000 | 1.21 | 1.45 | 27 KB | 2 | 4.78 | 0.07 | 745 KB | 36 |
| Cards, segmented 128 per segment, 64 KiB | 2,000 | 1.20 | 1.23 | **48 KB** | 2 | 1.89 | 0.06 | 736 KB | 20 |

**Per-put cost**, from temp write and `fsync` through `link` and `unlink`:

| Value size | Median | p95 |
|---|---|---|
| 1 KiB | 0.44 ms | 1.22 ms |
| 16 KiB | 0.85 ms | 2.10 ms |
| 64 KiB | 0.61 ms | 0.93 ms |
| 300 KiB | 1.11 ms | 1.53 ms |
| 1 MiB | 2.27 ms | 2.58 ms |

The fixed cost dominates below 64 KiB, so on this file system a second put costs about the same as 64 KiB of extra bytes. **On NTFS with Defender scanning each new file, the fixed cost is [U]** and is the main laptop unknown (§6).

### 2.1 Reading the comparison

**Segmented:**
- writes **14–27× fewer bytes per update**;
- updates **2–4× faster** at the A4 maximum;
- uses **about 4× less disk** than monolithic with 4 retained revisions, because old segment keys are deleted after each manifest commit instead of being retained.

**The costs of segmenting:**
- **Read-all:** 2 puts per write, 20–36 files per scope, and slower read-all (1.0–4.8 ms against 0.6–1.8 ms). Read-all is what review and context assembly use.
- **Segment size:** 128 items per segment (21–48 KB) is the better balance than 64. Read-all stays within 1.4× of monolithic.

**Monolithic at 1 MiB:**
- works today without code change;
- writes the whole scope on every event;
- must use **retain 1** (Agent 6 SA-11 for learning data). Otherwise every scope costs 4× its size on disk, and deleted learning data survives in old revisions until pruned.

## 3. Safety properties (the reference model; Agent 1's real store must pass the same cases)

| Property | Result | Test |
|---|---|---|
| Compare-and-swap (two writers, same expected revision) | exactly one wins | `semantics` |
| Stale write refused | yes | `semantics` |
| **Stale restoration after deletion** (write with the pre-delete revision) | refused; key stays deleted | `semantics` |
| Atomic create / early size refusal | oversize refused before any write | `semantics` |
| Corruption (one flipped byte in the top revision) | `corrupt`, **no fallback** to an older revision | `semantics` |
| Interrupted writes, monolithic: mid-temp, after-temp, after-link; append and update | old or new, never torn; temp files swept; next write succeeds | `crashMono` 6/6 |
| Interrupted writes, segmented: also between segment and manifest | old or new; orphan segments swept; next write succeeds | `crashSeg` 8/8 |
| Deletion generations / epochs (Agent 4 semantics) | stale writer after `deleteScope` / `deleteAll`: CONFLICT; ABA refused | `a4-segmented-p73` |
| Ledger compaction (A2) | floor plus index safe; naive collection unsafe | `a2-ledger-p73` |

**Mutation checks:**
- Replacing no-replace `link` with `rename` and dropping the expected-revision check (the Windows rename hazard in K-1 §1.3) is **caught**: both writers win, and a stale write resurrects deleted data.
- Removing the orphan sweep is **caught** at 4/8 crash points.

**Not covered by the model, and still required from Agent 1 on Windows:**
- SA-01 exclusive create on NTFS;
- SA-04 power-loss rollback;
- SA-08 to SA-10 containment and link substitution;
- per-put cost with Defender.

## 4. Recommended explicit limits (proposal for Agent 5's decision)

| Namespace or class | `maxValueBytes` | Retained revisions | Maximum scope | Layout |
|---|---|---|---|---|
| C4 operational (lock, ledger, delivery journal, activation) | **64 KiB** | 4 (SA-11) | one entry per key | as today |
| `response` (PDF bytes) | **4 MiB** | 4 | one PDF | as today |
| `study` decks | **64 KiB** per value, **after segmentation**. **Interim: 1 MiB**, monolithic, until Agent 4 segments | **1** | 2,000 cards (A4 `deckCards`); 16 segments of 128 | segments of ≤ 128 cards, under one manifest with CAS |
| `learning-memory` scopes | as decks (64 KiB segmented; interim 1 MiB) | **1** | 2,000 events per scope | segments of ≤ 128 events |
| `search` (A11, if kept in the store) | **64 KiB** per snapshot chunk; journal entries capped in **bytes** (§5) | 1 | ≤ 50 MiB in-memory budget; above that, the disk-backed design (A11 SQLite proposal) | snapshot chunked under a manifest |
| Any value above its limit | refused before writing (`LIMIT`), never truncated | — | — | — |

**Why not 64 KiB everywhere today:**
- It refuses ordinary use: 180 cards or 428 events.
- Agent 4 stores whole decks and scopes in one value.

**Why not 1 MiB forever:**
- 306–726 KB rewritten per event or review;
- 4× disk with default retention;
- larger torn-write windows on NTFS.

**Compaction and recovery:**
- Superseded segments are deleted after the manifest commit.
- `recover()` sweeps temp files and unreferenced segments: 0.03–0.13 ms per scope here.
- Corruption fails closed per record class (SA-03). For learning data, memory reads as disabled for that scope.

## 5. Decisions needed

| # | Decision | Owner | Agent 7 recommendation |
|---|---|---|---|
| G-D1 | `maxValueBytes` per namespace | Agent 5, owner | §4 table |
| G-D2 | Interim 1 MiB for `study` and `learning-memory`, with retain 1 | Agent 5, Agent 6, Agent 4 | Yes, until segmentation |
| G-D3 | Segment size | Agent 4 | 128 items |
| G-D4 | Search persistence: chunked snapshot in the store, or a separate SQLite file (`node:sqlite`, built in, A11 proposal) | Agent 11, Agent 1, Agent 6, owner | Decide with the dense-content numbers (`P73-ADVANCED-A11.md`). Either way the journal needs a byte cap, and deleted text must not persist in the journal (H-2) |
| G-D5 | Laptop measurement of the per-put cost (1, 16, 64, 300 KiB, 1 MiB) on NTFS with Defender | Agent 1, owner | Laptop procedure L1-S in `P73-LAPTOP-PROCEDURES.md` (checkpoint 6). **Not executed** |

**Privacy (Agent 6):**
- Segment and manifest keys contain the scope id and random nonces, never content.
- The retain-1 recommendation for learning data follows SA-11.
- Deletion must remove every segment of the scope. The model's `deleteScope` and sweep do; verified with 0 segment keys left.

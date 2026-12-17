# P7.2 Part D: dense-notebook change detection (Agent 1 OOM): alternatives, evidence and proposal

**Labels:** see [README.md](README.md).

- Every measurement is **[M] cloud**: Linux, Node v22.23.5, 512 MB child heap.
- Synthetic dense pages: 700 strokes × 90 points ≈ 63,000 points per page.
- **Nothing here changes Agent 1's code.** The alternatives are research models in `benchmarks/agent7/dense/`.
- Agent 1 decides; contract changes go through Agent 5.

**Evidence:**

| What | Command | Results |
|---|---|---|
| Performance | `node benchmarks/agent7/run.ts --suite=dense --write --tag=p72` | `results/cloud-dense-p72.*` |
| Correctness, against the **real** `diffPages` at A1 `eb15e33` | `node benchmarks/agent7/dense/equivalence.ts --a1=<checkout> --write` | `results/dense-equivalence.*` |

## 1. Root cause, restated with P7.2 evidence

- [R] `src/pipeline/changeDetection.ts` (unchanged since P7.1):
  - `pageFingerprint` builds one string per page, about 25 characters per point;
  - `diffPages(previous, current)` takes **two full exports** as stroke objects and keeps every previous fingerprint string in a `Map`.
- [M] Two independent costs make it fail:

| Cost | Size | Note |
|---|---|---|
| Fingerprint strings | ≈ 1.6 MB per dense page, held for every previous page | The probe and the model (`d01`) both run out of the 512 MB heap at **60 dense pages** |
| **The input itself** | ≈ 6.8 MB per dense page (≈ 108 B/point) as JS stroke objects | Measured from setup RSS of `d02`: 233 MB at 20 pages, 505 MB at 60 pages |

- **Consequence:** replacing the fingerprint strings alone (`d02`) fixes the time and the working memory, but **still fails at 200 pages**. The export as an object array does not fit.
- The fix therefore has two layers:
  - the fingerprint (Agent 1, internal);
  - how the export is held (Agent 1, possibly the contract).

[U] Which export route B4 will use is open: vector strokes, or rendered page images from the USB web interface's PDF export. For image pages, `pageFingerprint` already hashes bytes (64 bits), and the OOM does not occur unless the images themselves are held for a whole notebook. Everything below concerns the **stroke** route.

## 2. Alternatives measured (only the last page changed; every run must report exactly that page)

| Id | Approach | 5 pages | 20 pages | 60 pages | 200 pages | Peak RSS at largest | Scaling | Correct |
|---|---|---:|---:|---:|---:|---:|---:|---|
| d01 | Current design (model): string fingerprints, two exports as objects | 276 ms | 1,083 ms | **OOM** | **OOM** | 409 MB (20 p) | 0.99 | yes |
| d02 | (C) incremental 128-bit hash; previous state = stored digests only | 62 ms | 217 ms | 649 ms | **OOM** (input) | 513 MB (60 p) | 0.95 | yes |
| d03 | (D) compact points, exact Float64Array per page | 48 ms | 194 ms | 607 ms | 1,940 ms | 419 MB | 1.00 | yes |
| d04 | (D) compact points, Float32Array (float32-exact source) | 50 ms | 186 ms | 618 ms | 1,963 ms | 295 MB | 1.00 | yes |
| d05 | (B+E) page-at-a-time streaming: parse, digest, drop | 95 ms | 359 ms | 1,031 ms | 3,548 ms | **144 MB (flat)** | 0.98 | yes |
| d06 | Reference: the synthetic "parse" alone (d05 minus hashing) | 45 ms | 217 ms | 673 ms | 2,311 ms | 150 MB | 1.07 | — |
| d07 | (F) metadata-first, every per-page marker present | 28 ms | 26 ms | 20 ms | 28 ms | 140 MB | **0** | yes (1 page loaded) |
| d08 | (F) metadata-first, 25 % of markers missing | 51 ms | 128 ms | 257 ms | 884 ms | 137 MB | 0.78 | yes |

**Reading the table:**

- **Hashing cost [M]:** ≈ 9–10 ms per dense page with the pure-JS 128-bit hash (`d03`, `d04`), about **5× faster** than the string form (`d01` vs `d02` at 20 pages).
- **Working memory [M]:** the heap delta during detection falls from 67 MB (`d01`, 20 pages) to ≈ 6–14 MB (`d02`–`d04`).
- **Representation per point [M], from setup RSS:**

  | Representation | Bytes per point |
  |---|---:|
  | JS objects | ≈ 108 B |
  | Float64 packing | ≈ 23 B |
  | Float32 packing | ≈ 14 B |

  Packing is exact. It uses Float32 **only** if every value round-trips through float32. The synthetic 2-decimal coordinates are not float32-exact and correctly fall back to Float64.
- **Streaming (`d05`)** is the only variant whose memory does **not** grow with notebook size: 142–144 MB RSS, which is mostly the Node baseline, from 5 to 200 pages. Its time is mostly parsing; `d06` shows the parse alone. Detection adds ≈ 5 ms per page on top.
- **Metadata-first (`d07`)** is constant-time when per-page markers exist and are trustworthy. A missing marker costs a load and a digest (`d08`).
- **Not measured, out of scope:** the cost of reading and parsing real page files on Windows, and Defender scanning. These belong to the laptop protocol (L-level, Agent 1).

## 3. Correctness under edits, reordering, copies, deletions and missing metadata

All 16 cases were compared with the **real** Agent 1 `diffPages` (A1 `eb15e33`, read-only), by `dense/equivalence.ts`:

| Case | Agent 1 result | All alternatives |
|---|---|---|
| identical export; first poll (no previous export) | [] ; all pages | same |
| one point moved by 1e-9; by one float64 ulp | that page | same |
| pressure removed (absent ≠ 0); 0 vs absent | that page | same |
| +0 vs −0 (equal in the string form) | [] | same (canonicalized) |
| stroke split differently, same points | that page | same |
| pages 1 and 4 swapped | [1, 4] | same |
| page 2 copied to a new page 6 | [6] | same |
| page 2 deleted (later pages shift) | [2, 3, 4] | same |
| last page deleted | [] | same |
| image-only page unchanged / changed | [] / [3] | same |
| page with nothing comparable | [3] | same |
| **D1:** strokes `[]` vs `[{points: []}]` | [] | **[2]**: stricter. This is the fail-toward-checking direction, and the tablet does not produce empty strokes |
| metadata-first with every marker missing | — | equals the plain digest diff in all cases |

**Semantics preserved:**
- Index-based comparison.
- Uncomparable means changed.
- Only current indexes are reported.
- Exact values, with pressure presence distinguished.
- Sorted output.

**Identity and activation semantics** are not changed, because change detection only selects pages. Two existing properties carry over and remain regression requirements:

1. **Deletion shifts indexes.** All later pages are re-presented, and Agent 2's stroke-claim identity must keep a shifted, already-answered command from answering again. This is S6-D05/D07 territory (Agent 6).
2. **A deleted trailing page is not reported.** Nothing is pending on it, which is correct.

## 4. Collision assumptions

The 128-bit hash uses four 32-bit lanes with MurmurHash3-style mixing, in pure JS. Only `snapshotStore.ts` may import `node:crypto`, and Agent 1's production-safety test enforces that.

| Question | Answer |
|---|---|
| Accidental collision, n page versions | ≈ n² / 2^129. Even 10⁹ page versions give ≈ 10⁻²¹ [E] |
| Lane quality on near-duplicate inputs | 200,000 pages differing in **one** coordinate. Collisions per 32-bit lane: 9, 4, 3, 5, against a birthday expectation of 4.7. Full 128-bit collisions: 0 [M]. Lane 0's 9 is at about the 5 % tail of a Poisson(4.7). The other lanes match. The combined digest is unaffected |
| Crafted collision | Not designed to resist one. A crafted collision would require handwriting exact float coordinates, so it is impractical [E] |
| Effect of a collision | One changed page is not re-recognized. **Missed `ANSWER`:** fails safe (no unauthorized answer). **Missed `LOCK AI`:** the lock is not applied from handwriting. The PC and exam locks are unaffected (A5 rule 5). **Agent 6 decides** whether that residual risk needs SHA-256, which would cost ≈ 60 ms per dense page in pure JS [M A2 sha256 ≈ 25 MB/s on ≈ 1.5 MB of packed data]. Alternatively, the digest can be computed inside the storage boundary with `node:crypto` |
| Current string form | Exact (no collisions), but not bounded |

## 5. Proposal to Agent 1 (in order; the first two need no contract change)

| Step | Change | Owner | Evidence | Gain |
|---|---|---|---|---|
| **P1** | Replace `pageFingerprint`'s string with a streaming 128-bit digest. Keep the image branch, widened to 128 bits. Keep every rule in §3 | A1 (internal) | d02 vs d01 | 5× faster; working heap 67 → ≈ 12 MB at 20 pages |
| **P2** | Persist and compare **previous digests** (≈ 40 B per page) instead of passing the previous export to `diffPages`. Add `diffPageDigests(previous: Map<index, digest | null> | null, current)` | A1 (internal) | d02–d05 | Removes the second export from memory: about half the residency |
| **P3** | **Page-at-a-time export processing:** parse one page, digest it, hand it on (or drop it), then the next. Never hold the whole notebook as objects | A1. **Contract via A5** if `DeviceClient.exportPages` changes from an array to per-page delivery (for example an async iterable or `exportPage(i)` plus `pageCount`) | d05 | Peak RSS flat (144 MB, 5–200 pages). Ends the OOM class |
| **P4** | Compact point storage (typed arrays) **only where a whole page or notebook must be held**, for example a recognition queue. Float32 only when values are float32-exact | A1 parser, A2 consumer; contract via A5 | d03, d04 | 4.6–7.7× smaller than objects |
| **P5** | Metadata-first per page, **only if** the device exposes a per-page marker **and** Agent 1 verifies physically that it changes whenever the page content changes. Missing marker means check. Equal markers are trusted only with a stored digest | A1 (physical evidence first) | d07, d08 | Constant time per poll |

P3 is the structural fix. P1 and P2 are quick and safe, and they remove the fingerprint and second-export costs now.

P5 must not be adopted on assumption. Agent 1's own principle applies: "equal metadata is not proof of no change". A page marker can only be trusted to the extent that physical tests show it.

## 6. Regression requirements (for Agent 1's tests; Agent 9 copied)

1. **Equivalence:** every case in §3 gives exactly the current `diffPages` output, except D1, where reporting a change is allowed. The fixtures are in `benchmarks/agent7/dense/equivalence.ts` and may be copied into Agent 1's tests.
2. **Memory:**
   - 200 dense pages (≈ 12.6 M points) processed within a 512 MB heap;
   - detection working heap ≤ 32 MB;
   - with P3, peak RSS independent of page count within ±10 % from 5 to 200 pages.
3. **Time:**
   - ≤ 15 ms per dense page for digesting on the cloud reference;
   - laptop numbers come from the L-protocol and are not asserted here.
4. **Precision:**
   - a one-ulp change, pressure presence and stroke splits are all detected;
   - −0 and NaN canonicalization matches the string form.
5. **Missing metadata:** a missing marker or digest on either side always means "changed" or "check", never "unchanged".
6. **Activation (owners A2/A6):** deleting page *k* does not answer again any command on a page after *k*. Copying a page does not answer an already-answered command again, beyond the policy Agent 6 accepted.
7. **Snapshot completeness:** if a page cannot be parsed, it is reported as changed (uncomparable), and the export is flagged incomplete for the baseline rules in [P72-STAGED-RECOGNITION.md](P72-STAGED-RECOGNITION.md).

## 7. Uncertainties

- Dense-page point counts are synthetic [E]. Real ink density per page is unknown until Agent 1's B-batches.
- The parse stand-in (`d06`) is a PRNG generator, not a `.rm` parser. Real parse costs are [U].
- The export route (strokes vs rendered images) for B4 is undecided [U].

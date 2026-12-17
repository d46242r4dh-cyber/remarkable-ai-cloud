# P7.3 Part N: performance dashboard

Agent 7, P7.3 checkpoint 7. Supersedes [P72-DASHBOARD.md](P72-DASHBOARD.md) for status; the P7.2 file stays as the historical record.

**Status vocabulary (assignment):** Passed · Failed · Partial · Not measured · Reference-model only · Production verified · Windows verification pending.

**Rules.**
1. **Cloud results never pass a laptop (W) criterion.** A cloud figure appears in the W table only as a proxy, and the W status is then "Windows verification pending" or "Not measured".
2. "Production verified" means the owner's production code was measured meeting the stated fix. It does not mean the C criterion passes unless the C status says Passed.
3. Two columns: the status **at the review cutoff** (2026-12-15T05:40:54Z) and the **post-cutoff** observation ([P73-POST-CUTOFF.md](P73-POST-CUTOFF.md)). The cutoff status is the verdict.
4. **Memory recovery is not functional recovery.** Where resources recover but a corruption or correctness defect remains, the status is at most Partial.

## 1. Cloud criteria (C-1 … C-15)

| ID | Criterion | Status at cutoff | Evidence at cutoff [M] | Post-cutoff observation [M] | Owner | Next step |
|---|---|---|---|---|---|---|
| C-1 | Change detection, 60 dense pages, 256 MB heap, ≤ 500 ms | **Failed** | device-export path: OOM at 60, 982 ms at 20 (`cloud-probe-p73`). PDF path (E3a): 60 pages 5.65 s; dense pages 3 s each | device-export path unchanged; E3a see §3 note | A1 | P1/P2 digests; E3a exact variant P-1…P-3 (Reference-model only) |
| C-2 | ≤ 1 KB retained per page fingerprint | **Failed** | ≈ 0.9 MB per page (string) | unchanged | A1 | P1 (16-byte digest) |
| C-3 | Activation + ledger + context ≤ 10 ms / 20 pages | **Failed** | 157 ms / 20; 480 ms / 60 | **103 / 274 ms**: improved, still Failed | A2 | exact faster sha256 (A2 has started); avoid re-hashing unchanged pages (U-1) |
| C-4 | Solver normal suite median ≤ 5 ms, p95 ≤ 25 ms | **Passed** | median ≤ 1.03 ms, p95 ≤ 12 ms | — | A3 | — |
| C-5 | Hostile suite every case ≤ 250 ms | **Failed** | sqrt graph 2,015 ms (cap); factor gap 205–257 ms | unchanged at `1922ffb` | A3 | F-1, F-2 |
| C-6 | Return ≤ 150 ms after a 100 ms abort | **Failed** | 2,012 ms; `Promise.race` returns only when the solve finishes | **2,006 ms** at `1922ffb` | A3, A5, A2 | F-1 deadline poll (Reference-model only: 100.2 ms); F-3 worker kill 3–12 ms holds |
| C-7 | PDF ≤ 100 ms and ≤ 4 MB at maximum | **Passed** | 33–48 ms at 400 items | 42–52 ms (within noise; watch) | A2 | watch |
| C-8 | Any flashcard call ≤ 250 ms at 2,000 cards | **Failed** | dedupe 7,236 ms; build 432; review-due 453 | dedupe **459 ms** (G-1 **Production verified**); build/review-due 538–568 ms: still **Failed** | A4 | index for build and review-due |
| C-9 | Memory record ≤ 1 ms at 2,000 events, O(1) in history | **Failed** | 10.4 ms; 299 KB rewritten per record | **8.7 ms**, 299 KB: G-2 checksum **Production verified**; criterion still **Failed** | A4 | segmented storage (Part G, G-D2); segmented model 0.69 ms is Reference-model only |
| C-10 | Memory off: 0 writes | **Partial** | `record`: 0 writes; other public methods not exhaustively probed | 0 writes at `29175a8` | A4, A9 | per-method write-count assertion (A9) |
| C-11 | Revision plan ≤ 50 ms | **Passed** | 14.5 ms (40) | 22 ms | A4 | — |
| C-12 | CPU path without inference, 40 pages ≤ 100 ms | **Reference-model only** | `m13` model 27 ms; no integrated tree | — | A7, owners | Part M plan ([P73-INTEGRATION-PLAN.md](P73-INTEGRATION-PLAN.md)) |
| C-13 | 1,000 events: retained ≤ 10 MB, no unbounded structure | **Partial** | memory passes (≤ 2.46 MB retained) **but** S-5 is an unbounded store structure (≈ 6 keys, 0.8 KB per answer, never removed) | S-5 larger: 5 keys, 1.19 KB per answer | A2 | compaction rules from Part D (floor compaction, proven safe in the variant) |
| C-14 | After each failure: heap ± 5 MB, 0 handles, next request works | **Partial** | resources recover in 11/11; **A2 response record garbled in 23/50** (S-3) | S-3 **Production verified** at `ddfc903` (0/50 garbled, all refused). A full r01–r11 rerun on the post-cutoff heads is not done, so the status stays Partial | A2 | rerun the whole recovery suite once heads settle |
| C-15 | Each limit at 10× refused in ≤ 10 ms | **Partial** | deck 0.22 ms; A3, A4, A11 instant; **R-2: helper bitmap 10× refused after 57 ms and 53 MB** (regex before length check) | not re-measured | A2, A9 | length check before regex (R-2) |

**Count at cutoff:** Passed 3 (C-4, C-7, C-11) · Failed 7 (C-1, C-2, C-3, C-5, C-6, C-8, C-9) · Partial 4 (C-10, C-13, C-14, C-15) · Reference-model only 1 (C-12). No criterion moved to Passed after the cutoff; C-3, C-8 and C-9 improved but still fail.

## 2. Laptop criteria (W-1 … W-19)

No laptop measurement has been made or authorized. **Every W criterion is "Not measured" or "Windows verification pending".** "Windows verification pending" marks those with a cloud proxy that can be confirmed by an authorized step; the proxy is not a pass.

| ID | Criterion | Status | Cloud proxy (never a pass) | Procedure step | Starts at typical availability (0.6–0.9 GB)? |
|---|---|---|---|---|---|
| W-1 | Startup to ready ≤ 1.5 s | Not measured | — | L1 | yes |
| W-2 | Idle working set ≤ 120 MB | Windows verification pending | search index at 412 dense pages: 60 MB heap; bridge probes ≈ 100 MB RSS | L0/L1 | yes |
| W-3 | ≥ 3.0 GB available with the model resident | Not measured | — | L4 | **no** (target itself exceeds typical availability) |
| W-4 | Available never < 1,000 MB end to end | Not measured | — | L5, L7 | **no** |
| W-5 | Peak VRAM ≤ 3.2 GB | Not measured | — | L4 | no (L4 needs ≈ 1,200 MB) |
| W-6 | Recognition typical ≤ 6 s; per line p95 ≤ 2 s | Not measured | raster 26–145 ms per page; no recognizer chosen | Part I protocol | depends on recognizer [U] |
| W-7 | 0 false activations | Windows verification pending | A2 activation tests, 300 asks, 0 duplicates (cloud) | L6 | — |
| W-8 | Cold load ≤ 10 s | Not measured | — | L4 | no |
| W-9 | Warm ≤ 8 s median, ≤ 12 s p95 | Not measured | — | L4 | no |
| W-10 | ≥ 50 tokens/s | Not measured | — | L4 | no |
| W-11 | Calculation ≤ 50 ms median, ≤ 1 s worst | Windows verification pending | median ≈ 1 ms; **worst 2.0 s (fails the cloud proxy already)** | L1 | yes |
| W-12 | PDF ≤ 200 ms | Windows verification pending | 33–52 ms at maximum | L1 | yes |
| W-13 | End to end 15 / 30 / 90 s, abandon 180 s | Not measured | no integrated tree | L7 | no (with model) |
| W-14 | 40 pages within W-4 | Not measured | C-1 fails at 60 dense pages | after P1 | — |
| W-15 | Cancellation exit ≤ 2 s; children terminated | Windows verification pending | worker terminate 3–12 ms; engine ignores abort (C-6) | L7 | — |
| W-16 | 30 `ANSWER`s: growth ≤ 10 %, 0 duplicates | Windows verification pending | C-13 memory proxy; S-5 store growth | L7 | — |
| W-17 | 4 h `watch`, growth ≤ 50 MB | Not measured | no long-run test exists | L7 | — |
| W-18 | Recovery to idle ± 50 MB in 30 s | Windows verification pending | C-14 resource proxy (Partial) | L7 | — |
| W-19 | Development coexistence (informational) | Not measured | — | L0 and every step | yes |

**Count:** Not measured 12 · Windows verification pending 7 · Passed 0.

**Owner policy reminder.** Starting any W step requires at least 300 MB available **and** 300 MB plus the step's declared peak ([P73-LAPTOP-PROCEDURES.md](P73-LAPTOP-PROCEDURES.md)). Meeting the 300 MB floor does not mean the workload fits.

## 3. Notes

- **E3a (PDF path).** A dense notebook is now processable page by page with explicit limits, but dense diagram, mixed and extra-dense pages are refused (E-2). This is fail-closed, not a crash, and it is not counted as a pass of C-1.
- **Reference improvements** listed in [P73-REFRESH-AND-POLICY.md](P73-REFRESH-AND-POLICY.md) §2.5 remain Reference-model only until owners adopt them. Two have been adopted in production after the cutoff (A4 G-1 and G-2); one is partly adopted (A2 sha256 and base64, by Agent 2's own faster implementations).

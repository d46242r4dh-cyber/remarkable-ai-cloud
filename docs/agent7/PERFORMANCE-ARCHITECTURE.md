# Performance architecture (A, E, F, G, H)

Evidence labels: see [README.md](README.md). Branch commits reviewed: A1 `84c5fc5`, A2 `0a9aa26`, A3 `fd1e42a`, A4 `5f3840c`.

## 1. Where the resources go (A)

The bridge is a short-lived **Node.js CLI** that will later gain a small `watch` loop. It talks to two heavy external components: **Ollama** (a separate server process holding the LLM) and an optional, approval-gated **recognition helper** (planned as a short-lived Python subprocess). The Node process itself is light. The external models dominate memory and latency.

| Component | CPU cost | Memory cost | GPU | Evidence | Notes |
|---|---|---|---|---|---|
| Windows 11 + background services | continuous, low | **≈ 2.5–3.5 GB** of 7.7 GB usable | desktop compositor uses some VRAM | [E] | Must be measured idle on the laptop (handoff L0) |
| Development tools (VS Code, Claude Code, browser) | bursty | **≈ 1–2.5 GB** together | browser/VS Code use some VRAM | [E], [H] (prior memory pressure) | A **development** cost, not part of the runtime budget. Closed during acceptance runs |
| Node.js runtime (bridge) | trivial idle | **≈ 50–80 MB RSS** baseline | none | [M] cloud child baseline 72–75 MB including the harness; [E] on Windows | Type stripping adds little |
| USB communication (`node:http`, single-use agent) | trivial | KBs; download streamed in chunks | none | [R] A1 `usbWebClient.ts`, `snapshotStore.ts` | Body limits 5 MiB (listing); downloads 64 MiB default / 256 MiB maximum, streamed to disk with incremental `node:crypto` SHA-256 |
| Document export (tablet-side PDF render) | **on the tablet** | PC: one chunk in flight | none | [U] | Probably seconds for multi-page notebooks; the dominant pre-recognition latency [E]. Physical measurement required |
| PDF processing (parse, extract strokes/images) | low–moderate per page | ≈ **106 B per point** as JS objects; ≈ 12 B per point if packed [M]/[E] | none | [M] F2 | A dense page has ≈ 63k points: about 6.7 MB as objects, 0.76 MB packed |
| Image rasterization | 4–20 ms per full page | 2.6 MB (×1) to 10.5 MB (×2) per 8-bit page buffer | none | [M] m05c, p-a2-rasterize | Cropping the question region: 0.3 ms, about 1 MB [M] m05d |
| Handwriting recognition model | **high** (hundreds of ms to seconds per line on CPU) | **≈ 0.6–2 GB** RAM for a specialized CPU model with a Python/ONNX runtime; ≥ 3 GB for a vision-language model | optional; competes with the LLM for 4 GB VRAM | [E] (see RECOGNITION-FEASIBILITY.md) | The largest unknown |
| Context management | < 1 ms | KBs (bounded: 60 blocks, 6,000 characters, 2 earlier pages) | none | [M] m01, [R] A2 `extract.ts` | — |
| Local LLM (Ollama + qwen2.5:1.5b) | **high** during prompt evaluation and generation | GPU-resident: VRAM ≈ 1.3–1.8 GB, host RAM ≈ 0.3–0.8 GB. CPU-only: RAM ≈ 1.3–1.8 GB | yes, fits 4 GB | [E] from model configuration; [H] latency | See LOCAL-MODEL-ANALYSIS.md |
| Mathematics | 0.5–1 ms typical; hostile inputs up to about 2 s | < 50 MB | none | [M] p-a3-* | Bounded except the issues in §5 |
| Physics | ≈ 0.5 ms | small | none | [M] | — |
| Biology retrieval | ≈ 0.8 ms today (small KB); linear in KB size | static KB ≈ 100 KB of source | none | [M] p-a3-biology, m04 | Index before the KB grows |
| Adaptive learning | ms per call; 7 s worst case (deduplication of 2,000 cards) | records up to 0.3–0.7 MB each, rewritten whole | none | [M] p-a4-* | See §6 |
| Private storage | fsync per write; directory walks in preflight | small | none | [R] A1 `snapshotStore.ts` (sync on PDF and manifest, rename) | No production `PrivateStore` yet |
| PDF generation | 1–32 ms | ≤ 4 MB output (A2 cap) | none | [M] p-a2-render-pdf | Not a concern |
| Document delivery (upload) | low on the PC | the PDF bytes | none | [U] (B3 pending) | Plus a reconciliation listing |

**Conclusion:** on 8 GB, **the binding constraints are**:
1. RAM left after Windows and any open development tools;
2. **4 GB VRAM shared between the LLM and any GPU recognition model**;
3. latency of tablet-side export, model cold start and generation.

Node.js code is far from the bottleneck once the issues in §4–§6 are fixed.

## 2. Document and image processing (E)

### 2.1 Bottlenecks

| Stage | Bottleneck | Evidence |
|---|---|---|
| PDF export | Tablet-side rendering; USB throughput | [U]. A1 download limits: first byte 30 s, idle 15 s, whole transfer 120 s [R] |
| PDF parsing | Representing every point as a JS object (≈ 106 B per point) | [M] F2 |
| Change detection | String fingerprints of every point (1.09 s and 431 MB at 20 dense pages; OOM at 60) | [M] F1 |
| Stroke rasterization | Full-page buffers per page; ×2 scale is 10.5 MB per page | [M] m05c |
| Page segmentation | `segmentLines` is linear-ish (2.6 ms at 700 strokes) | [M] |
| Region extraction | Not built. Cropping instead of whole-page rasterization is ≈ 25× cheaper | [M] m05d vs m05c |
| Recognition preprocessing | Model-specific resizing (for example 384×384 for TrOCR-class encoders) [E] | — |
| PDF composition | Cheap; whole document built as one string, size checked after the build | [R] A2 `render.ts` (review) |
| Generated size | ≈ 2–3 KB per text paragraph page-fraction; 864 KB for 400 paragraphs; cap 4 MB / 40 pages | [M], [R] |

### 2.2 Bounded strategies (proposals)

| Item | Proposal | Rationale |
|---|---|---|
| Page resolution for recognition | Rasterize **only the regions** to be recognized (question region plus bounded context), at the resolution the recognizer needs (for TrOCR-class models a text line of about 32–64 px height [E]), **never whole pages at ×2** | Measured 25× cheaper. Quality impact to be measured (no reduction without measurement) |
| Maximum image dimensions | Keep A2's `maxPixels` 8 M [R]. Propose a per-region soft limit of 2 MPx and a reused buffer per recognition session | Bounds external memory to a few MB |
| Maximum page count per event | Recognize **changed pages plus at most 2 earlier pages** (A2 context already caps at 2 [R]). Reuse cached results for unchanged pages | A2 `answerFlow` currently recognizes **all** pages per event [R]. With real recognition at seconds per page this dominates latency [E]. See §3 and conflict C1 |
| Streaming | Keep A1's streamed download. Parse pages incrementally, one page at a time. An additive contract method (for example `exportPage(notebook, index)` or an async iterator) instead of `Promise<NotebookPage[]>` | F2: a whole dense notebook as objects is hundreds of MB |
| Temporary buffers | One reused `Uint8Array` raster buffer and one reused `Float32Array` hash chunk per run | [M] m05d, m05b |
| Memory reuse | Packed typed arrays for strokes (x, y, pressure) inside Agent 1's parser; convert to the contract shape only for the pages being recognized | 9× smaller [E] |
| Incremental processing | Metadata diff, then per-page digest, then only changed pages | F1 |
| Large notebooks | Above a threshold of **50 pages or 1.5 M points [T]**: process page-by-page; never hold two full exports in memory; compare by digest only | A1 OOM at 60 dense pages under a 512 MB heap [M] |

## 3. Change detection and caching (F)

### 3.1 Signals, cheapest first

1. **Listing metadata** (modified time, version): `diffListings` over 10k notebooks takes 3.4 ms [M]. Primary signal (ARCHITECTURE §6).
2. **Per-page digest** of the vector data (SHA-256 via `node:crypto` in Agent 1's module): ≈ 2.5 ms per dense page [M]. Store 32 bytes per page, not the point string.
3. **Rendered PDF hashes** are unstable (ARCHITECTURE §6). Use them only as a secondary signal, as already decided.

### 3.2 Caching proposals and the invariants they must keep

| Cache | Key | Value | Bound | Invariants |
|---|---|---|---|---|
| Page digest | (stable notebook key, page key) | 32-byte digest plus point count | One entry per page; evicted with the notebook | Private data root only. Contains no content |
| Recognition result | (stable notebook key, page key, **page digest**, recognizer id and version, configuration hash) | `RecognitionResult` | LRU, about 200 pages or 20 MB [T]; retention ≤ 30 days [T]; deleted by delete-all | **Never read or written while locked** (except the AI Control unlock path); never during exam lock; private namespace `recognition`; a cache miss or any validation failure means **re-recognize or fail closed**, never guess |
| Context assembly | Derived from cached recognition | — | Not cached separately (< 1 ms [M]) | — |
| Engine results (A3) | — | — | **Not recommended**: 0.2–1 ms per request [M] | — |
| LLM prompt prefix | Ollama's in-process prompt cache | — | Model-resident only | Keep the system prompt byte-stable and first so prefix reuse works [E] |
| Responses | **Never reused across `ANSWER` commands** | — | — | Each new `ANSWER` is a new ledger key, a new authorization and a new response. A cached answer must never bypass a new activation, lock, exam-lock or ledger check |
| Export (PDF) | A1's snapshot store already dedupes by SHA-256 and keeps ≤ 20 snapshots per document [R] | — | 1 GiB total [R] | Unchanged |

Duplicate recognition requests within one event are deduplicated by the page digest. Duplicate responses stay prevented by the **ledger** (`putIfAbsent`), never by the cache.

## 4. Change detection and activation cost on large notebooks (A1/A2 interaction)

- **A1 `pageFingerprint`** builds a full string of every point [R]. Measured 1.09 s and 431 MB peak RSS for 20 dense pages, and **heap exhaustion at 60** [M]. Proposal: a streaming digest (m05b: 0.147 s for 60 pages).
- **A2 baseline:**
  - The activation baseline hashes every stroke of the notebook with pure-JS SHA-256 (≈ 24–28 MB/s [M]).
  - The baseline record (≤ 200k fingerprints, ≈ 5 MB [E, A2 review]) is re-read and rebuilt into a `Set` on every batch [R].
  - Proposal: keep the baseline per page, keyed by the A1 page digest, so unchanged pages skip re-hashing. Needs A2 and A6 review, because the baseline is a security control (A5 S-01).

## 5. Scientific computation (G), A3 at `fd1e42a`

**Existing limits** [R]:
- input 2,000 characters; expression 300 characters; 250 tokens; depth 24; 400 nodes;
- 200k operations per request; 120 digits; exponent 64; degree 8; 64 terms; system size 4;
- 201 graph points and 6 series; magnitude 1e12; 60 steps.

The measured effect: every simple hostile input is refused in ≤ 0.5 ms [M].

**Gaps** (review [R], confirmed [M] where noted):

| Risk | Evidence | Proposal |
|---|---|---|
| **Cancellation cannot interrupt synchronous work.** `Budget.spend` checks `signal.aborted`, but a timer-based abort cannot fire while the event loop is blocked | [M] 100 ms abort → 2.10 s run, normal return | Deadline check inside `Budget.spend` (`performance.now() > deadline`), deterministic and dependency-free. Optionally a worker thread with `terminate()` later (A1/A5 decision; affects boundaries) |
| **Exact `sqrt` simplification is not charged to the budget**: trial division up to 10,000 per call, times 201 graph samples | [M] 2.15 s for a 19-term `sqrt` graph | Charge per trial divisor, or cap the digits of n·d (for example 40) and fall back to approximate. Sample graphs in floating point |
| Graph label length is checked **after** sampling | [R] | Validate the label before sampling |
| Rational-root candidate list (`ps × qs`) is not charged | [M] 189 ms composite constant | Charge `ps.length × qs.length` up front; cap candidates (for example 5,000) |
| `canHandle` runs before size validation | [R] | Validate size first |
| `maxOperations` errors are swallowed in several catch blocks, so the engine keeps trying | [R] | Re-throw `LimitError(maxOperations)` |
| Biology alias regexes are compiled per call, including inside a sort comparator | [R]; [M] model m04 at 30k: 980 ms | Compile once at module load, or use a token index (m04b: 0.015 ms) |
| Repeated calculation | [M] 0.2 ms per quadratic | No cache needed |
| Exact-rational growth | [M] m02 exponent 2.2 | Already capped by `maxDigits` 120 |
| Correctness issues noticed (not performance): `log(exact)` hits the safety limit; one integral returns a decimal; `linalg.ts:168` hard-codes `passed: true` | [R]/[M] by the review | Report to A3 |

**Proposed deterministic resource limits** [T]:
- ≤ 50 ms median and ≤ 250 ms worst case per solver request on synthetic suites (laptop);
- a hard wall-clock deadline of 1 s enforced inside the budget;
- graph sampling ≤ 201 points per series in floating point;
- no request may allocate more than 64 MB of heap.

## 6. Adaptive learning (H), A4 at `5f3840c`

**Existing bounds** [R]:
- 2,000 events per scope, 100 scopes, 730-day default retention;
- 2,000 cards per deck, 30 reviews per card, schedule batch 200;
- bank 5,000; exam 100;
- planner 60 days × 40 topics × 12 blocks;
- record cap 4 MB.

The memory-disabled path performs **zero writes** [M] (p-a4-memory-disabled).

| Issue | Evidence | Proposal |
|---|---|---|
| **O(n²) duplicate consolidation**: 7.1 s at 2,000 cards, blocking the event loop | [M] exponent 2.05 | Reuse the deck's token cache; bucket by kind and token prefix (or MinHash); check the abort signal inside the inner loop; cap work per call |
| Card-by-card deck build: O(n²) near-duplicate checks (0.40 s at 2,000) | [M] exponent 1.7 | Token-set index for near-duplicate candidates |
| **Whole-scope rewrite per event**: every `record` reads, validates, re-sorts and rewrites ≤ 2,000 events (316 KB) and calls `store.keys()` twice | [M] 3.9 ms per record in memory; more on disk [E] | Segmented append (≈ 200 events per segment); insert in sorted order; cache the parsed scope per process; keep the scope count in a small index record. Model gain 80–120× (m11 vs m11b) |
| Deck persisted as one blob with no record-size check, lock or revision (lost-update risk) | [R] | Route through `withStoreLock` and `writeRecord`; shard cards; enforce `MAX_RECORD_BYTES` |
| Expired sessions never purged at `start()`, so 20 abandoned sessions lock out a scope | [R] | Purge expired entries in `start()`/`list()` |
| Scope cap not applied to profile, session and deck keys | [R] | One global key quota per namespace [T] |
| Curriculum matching is O(items × topics × keywords); limits allow 180k topics | [R] | Inverted keyword index built once in `createCurriculum`; lower the total-topic cap |
| Spread-append in loops (O(n²) copies) | [R] | Use `push` |
| Memory-disabled exceptions: preferences, retention, reset and empty goals still write; decks persist regardless of the memory setting (A5 S-10) | [R] | Privacy decision for A4 and A6. Performance-neutral |

**Proposed storage quotas** [T]:
- learning memory ≤ 2 MB per scope on disk, ≤ 50 MB per namespace in total;
- decks ≤ 2 MB each;
- any single record ≤ 4 MB (already A4's cap);
- every quota fails closed with a clear error, never with silent truncation of learner data.

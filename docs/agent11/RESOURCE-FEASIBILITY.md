# Hardware and Resource Feasibility of Advanced Features (Agent 11, PART N)

**Status:** Analysis · **Created:** 2026-12-15 · Coordinate with Agent 7 (owner of performance numbers).

## 1. Evidence labels

**[DOC]** documented requirement · **[A7-E]** Agent 7 analytical estimate · **[A7-M]** Agent 7 cloud measurement · **[A11-M]** Agent 11 cloud measurement (this container: Linux, 4 vCPU, 15 GB RAM, Node 24.22.3) · **[LOCAL]** measured on the owner's laptop — **none exist** · **[U]** unverified assumption.

**No figure here represents the owner's laptop.** Cloud timings are relative indications only.

Owner laptop (owner report): i5-11400H, ~8 GB RAM, RTX 3050 Laptop 4 GB VRAM, NTFS SSD, Windows, Node 26, Ollama with qwen2.5:1.5b. Usable application RAM ≈ 3.7 GB with dev tools closed, 1.7–2.7 GB open [A7-E]. Agent 1 starts heavy work only with ≥ 1,000 MB free and stops below 500 MB [DOC: A1 B1-B2].

## 2. Per-feature resource profile

| Feature / workload | CPU | RAM | VRAM | Disk | Evidence | Fits sequentially today? |
|---|---|---|---|---|---|---|
| Keyword/topic/formula index (≤ 5,000 pages) | build 0.7 s, query ≤ 155 ms worst case (tiny vocabulary) | +63 MB heap | 0 | rebuildable; persisted shards ≈ index size | [A11-M] | **Yes**, co-resident with the LLM |
| SQLite FTS5 | low | low (paged) | 0 | ~0.3–1× text size [U] | none | Yes, if approved |
| Local embeddings for semantic search | CPU seconds/page [U] | 100–500 MB model [U] | 0 (keep off GPU) | model 100–500 MB [U] | none | Only sequentially, never co-resident with recognition; **not authorized** (no model downloads) |
| Bulk recognition for indexing | dominant cost | CPU recognizer 0.6–2.0 GB [A7-E]; VLM 2.5–3.5 GB VRAM [A7-E] | 0 / 2.5–3.5 GB | — | [A7-E] | Yes **as background batch**, one page at a time, behind the mutex, paused while answering |
| Templates (generation) | ms | < 20 MB (PDF) | 0 | ≤ 4 MB per PDF | [A7-M] PDF gen | Yes |
| Equals classification | µs per line | negligible | 0 | — | [A11-M] tests | Yes |
| Symbol table + dependency graph (≤ 200 nodes) | ms | < 5 MB | 0 | per-notebook JSON | [A11-M] tests | Yes |
| Recalculation (≤ 64 nodes, 20k ops) | ms (demo evaluator); Agent 3 exact engine slower, synchronous | < 50 MB [A7-M engines] | 0 | — | [A7-M]/[A11-M] | Yes; but each re-check needs **export + re-recognition** (the real cost) |
| Advanced context selection (≤ 500 candidates) | ms | negligible | 0 | — | [A11-M] | Yes; the LLM prompt stays within 4,096 tokens [A2 profile] |
| Annotated copy (page image + response) | image composition | page image ≈ 1404×1872 8-bit ≈ 2.6 MB raw [U, computed] | 0 | ≤ 4 MB PDF | computed | Yes |
| Wireless watched folder | file watch/poll | negligible | 0 | exports | — | Yes |
| Integration gateway | negligible | negligible | 0 | queue + audit | — | Yes |
| qwen2.5:1.5b answers | — | — | 1.3–1.7 GB [A7-E] | — | [A7-E] | Yes (Agent 7 plan) |
| qwen2.5:3b (better F19/F20) | — | — | 2.3–2.8 GB [A7-E] | ~2 GB | [A7-E] | Marginal; **not authorized** to install |
| 7B models | — | — | does not fit [A7-E] | — | [A7-E] | No → hardware upgrade or (disabled) cloud |

## 3. Sequential execution plan

All advanced work fits **sequentially** within current constraints if:
1. The request mutex serializes answer generation; indexing/recalculation are **background jobs** that yield to answers and never run while locked.
2. Background recognition processes one page at a time with Agent 1's memory thresholds (start ≥ 1,000 MB free, stop < 500 MB).
3. Only one model is resident (recognizer **or** LLM **or** embedder), per Agent 7's tiering.
4. Polling stays ≥ 15 s; recalculation and search indexing never trigger extra exports beyond what the normal pipeline already did, unless the owner opts a notebook into indexing (then a bounded nightly/idle batch with a request budget).

## 4. Features likely to need a hardware upgrade (or approved alternatives)

| Need | Why | Option |
|---|---|---|
| Better conceptual error detection (F19), step verification (F20) | 1.5B model reasoning limits | ≥ 3B local model (VRAM-bound) or more VRAM |
| Semantic search at scale + recognition + LLM co-resident | memory | 16 GB RAM |
| High-accuracy maths recognition with VLMs (Agent 8 sources: Qwen2.5-VL-3B class) | 3+ GB VRAM, never co-resident with LLM | ≥ 8 GB VRAM GPU |

No additional model installation is recommended without separate authorization; Agent 7 should measure on the laptop before any decision.

## 5. Requests to Agent 7

1. Measure the Agent 11 search prototype on the laptop (pages/s, heap) with realistic vocabulary.
2. Add background-indexing and recalculation workloads to the latency/resource budgets (yielding rules).
3. Estimate recognition throughput for bulk indexing (pages/hour) once Agent 8's trial chooses a recognizer.

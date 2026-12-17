# Performance acceptance criteria (L)

**Status: proposed [T].** Nothing is accepted until it has been measured as specified, and **cloud measurements never satisfy a physical criterion**. Thresholds are starting points; they are revised once with the first laptop data (handoff L0–L6), and that revision needs owner approval. Agent 1's memory thresholds (≥ 1,000 MB available to start, stop below 500 MB) are inputs, not targets, and are unchanged.

## 1. Cloud-testable criteria (synthetic, CI-able, any agent's branch)

These are measured with `benchmarks/agent7/` or with focused unit tests in the owning agent's area. Each needs a deterministic synthetic fixture and a bound that holds with ≥ 3× margin on the cloud container, to tolerate CI noise.

| ID | Criterion | Target | Method | Status today [M] |
|---|---|---|---|---|
| C-1 | Change detection on 60 dense synthetic pages | completes under a **256 MB** heap cap; ≤ 500 ms | p-a1-diff-pages at size 60, child heap cap lowered | **Fails**: OOM at 512 MB |
| C-2 | Per-page fingerprint memory | ≤ 1 KB retained per page (digest) | Heap delta | Fails (string ≈ 0.9 MB per page) |
| C-3 | Activation, ledger and context per event, excluding recognition | ≤ 10 ms for 20 pages | p-a2-activation-batch | Passes (3.0 ms) |
| C-4 | Scientific solver, normal synthetic suite | median ≤ 5 ms, p95 ≤ 25 ms | p-a3 normal set | Passes (≤ 0.84 ms median) |
| C-5 | Scientific solver, hostile synthetic suite | **every** case ≤ 250 ms | p-a3 hostile set | **Fails**: 2.15 s (`sqrt` graph) |
| C-6 | **Cancellation responsiveness** (synchronous engines) | returns or throws ≤ 150 ms after a 100 ms abort | p-a3-cancel-100ms | **Fails**: 2.10 s, no abort |
| C-7 | PDF composition | ≤ 100 ms and ≤ 4 MB for the maximum document | p-a2-render-pdf, 400 paragraphs | Passes (32 ms, 864 KB) |
| C-8 | Flashcard operations at the deck limit (2,000) | any single call ≤ 250 ms | p-a4-dedupe, deck-build | **Fails**: 7.1 s dedupe; 0.40 s build |
| C-9 | Learning-memory record at a full scope (2,000 events) | ≤ 1 ms per record (in memory), O(1) in history size | p-a4-memory-record | Fails (3.9 ms, grows with size) |
| C-10 | Memory disabled | **0** writes to `learning-memory` and to study content keys | p-a4-memory-disabled plus A4/A6 tests | Passes for `record`; other paths open (A5 S-10) |
| C-11 | Revision plan (40 topics, 60 days) | ≤ 50 ms | p-a4-revision-plan | Passes (13.8 ms) |
| C-12 | End-to-end CPU path without inference, 40 pages | ≤ 100 ms | m13 (model) | Passes (27 ms, model) |
| C-13 | Repeated workload stability | 1,000 synthetic events: retained heap growth ≤ 10 MB; no unbounded map or array | m12-style loop with `--expose-gc` | Not yet built (P7.2) |
| C-14 | Resource recovery after errors | after an injected failure at each stage, retained heap and open handles return to baseline (±5 MB, 0 handles) | Failure injection with mocks | Not yet built (P7.2) |
| C-15 | Maximum input sizes enforced | each contract-level limit (Agent 5 proposal: ≤ 64 question blocks, ≤ 200 context blocks; A3 2,000 characters; A2 40 pages / 4 MB PDF) is rejected in ≤ 10 ms when exceeded by 10× | Oversized synthetic inputs | Partly (A3 yes [M]) |

## 2. Physical Windows acceptance criteria (Agent 1 only, owner present, with approval)

**Measured on the owner's laptop**, with development tools closed unless a criterion says otherwise. Evidence: a private record of the values (durations, MB, counts only: no names or identifiers), the commit under test, the Ollama version, model tag and quantization, and the free RAM before the run.

| ID | Criterion | Target [T] | Method |
|---|---|---|---|
| W-1 | Startup time: `bridge` CLI to ready (no model) | ≤ 1.5 s | 10 runs, median |
| W-2 | Idle memory: bridge process | ≤ 120 MB working set | Process working set after 10 min idle in `watch` (when it exists) |
| W-3 | Idle system with the model resident | ≥ 3.0 GB available | Task Manager / performance counter |
| W-4 | Peak memory, end to end (typical scenario) | available RAM **never below 1,000 MB**; abort rule at 500 MB never triggered | Sampled every 250 ms |
| W-5 | Peak VRAM | ≤ 3.2 GB (≥ 0.8 GB margin) | `nvidia-smi` sampling |
| W-6 | Recognition latency (approved recognizer) | typical question ≤ 6 s; per text line p95 ≤ 2 s on the CPU | Recognition benchmark protocol (RECOGNITION-FEASIBILITY §5) |
| W-7 | False activations | **0** on ≥ 10 pages of scribbles and non-command uppercase text | Same protocol |
| W-8 | LLM cold load | ≤ 10 s | `load_duration` |
| W-9 | LLM warm response (≈ 1,500-token prompt, ≤ 512 output tokens) | ≤ 8 s median, ≤ 12 s p95 | `total_duration` |
| W-10 | LLM throughput | ≥ 50 tokens/s on the GPU | `eval_count / eval_duration` |
| W-11 | Scientific calculation | ≤ 50 ms median, ≤ 1 s worst case | Engine timings |
| W-12 | PDF generation | ≤ 200 ms | Stage timer |
| W-13 | Complete response latency (`ANSWER` metadata change to upload confirmed) | best ≤ 15 s · typical ≤ 30 s · difficult ≤ 90 s; hard abandon at 180 s | LATENCY-BUDGET §4 timestamps, ≥ 10 runs per scenario |
| W-14 | Maximum supported input | 40-page notebook and 40-page response processed within W-4 | Synthetic owner-written notebook |
| W-15 | Cancellation | Ctrl+C or abort: process exits ≤ 2 s; recognizer helper and in-flight Ollama request terminated; no partial upload; journal state consistent | Inject at each stage |
| W-16 | Repeated workload stability | 30 consecutive `ANSWER`s: working set growth ≤ 10 %; exactly 30 responses; 0 duplicates | Stage timers plus ledger check |
| W-17 | Long-session stability | 4 h `watch` with periodic synthetic edits: no growth trend beyond 50 MB; poll requests within the budget | Hourly samples |
| W-18 | Resource recovery after errors | after an export, recognizer or LLM failure: memory returns to idle ±50 MB within 30 s; no orphan processes; next request succeeds | Failure injection |
| W-19 | Development coexistence (informational, not a release gate) | With one coding agent open: available RAM during a typical request ≥ 500 MB, or the request is cleanly deferred | Record only |

## 3. Evidence rules

1. A criterion is **accepted** only with a recorded measurement meeting it, on the stated platform, at a stated commit.
2. Cloud results ([M]) may support cloud criteria (C-*) only.
3. Historical observations ([H]) never satisfy a criterion.
4. Failed criteria are reported with values; thresholds are not silently changed.
5. Security and privacy checks stay enabled during every measurement. A faster result obtained by disabling a check is invalid.

# Hardware upgrade analysis (K)

**No hardware purchase is required to complete P7.1, nor to reach the provisional targets.** Hardware-independent optimizations come first (§4). Every upgrade statement below is an estimate [E]. RAM upgradeability of this specific laptop is **not verified**: see §3.

## 1. Development capacity vs application runtime

| Upgrade | Effect on **development** (agents, VS Code, tests, browser) | Effect on the **finished application** (runtime) |
|---|---|---|
| **8 → 16 GB RAM** | Large. Ends the observed memory pressure [H]; a coding agent, the test suite and a resident model can coexist | **Moderate.** Recognizer and LLM can co-reside, so no swap and no reload between stages (saves seconds per request [E]); CPU fallback for the 3B tier becomes viable; more file cache, so faster cold loads. **No change to GPU inference speed.** If the current 8 GB is a single module, adding a matched module also gives **dual-channel** memory (≈ 2× bandwidth), which can nearly double CPU-side LLM and recognizer throughput [E] |
| 16 → 32 GB RAM | Small extra comfort | **Small.** Enables slow 7B CPU offload, which is not a good experience. Little benefit for this workload |
| Higher VRAM (not upgradeable in a laptop; needs another machine or GPU) | — | 8 GB: 7B Q4 fully on the GPU, **or** 1.5–3B LLM plus a GPU recognizer co-resident. 12–16 GB: 7B plus a 3B VLM. Better explanations (7B) and faster recognition [E] |
| Faster storage | Faster clones and installs | **Small.** Model load reads ≈ 1 GB (< 1 s on any NVMe SSD [E]); cold start is dominated by runtime and CUDA initialization. **Never place models or the data root on the external FAT32 drive**: 4 GB file limit, not NTFS, so it fails A1's storage verification [R], and it is slow |
| More powerful CPU | Faster tests and builds | Proportional gains for **CPU recognition** (the dominant unmeasured cost), parsing and engines. GPU-resident LLM unaffected |
| Dedicated local AI server (LAN) | Offloads development experiments | Large capacity gains, **but** the network guard allows only the tablet and `localhost:11434` [R]. A LAN inference host is a new network boundary: an architecture and security change needing Agent 1, Agent 6 and owner approval. Not proposed now |

## 2. What the current hardware can do (summary)

| Capability | 8 GB / 4 GB VRAM verdict | Evidence |
|---|---|---|
| qwen2.5:1.5b fully on the GPU with 4k context | **Yes**, ≈ 1.3–1.7 GB VRAM | [E] |
| qwen2.5:3b on the GPU | **Yes**, ≈ 2.3–2.8 GB VRAM | [E] |
| 7B LLM | **No** (partial offload, slow, RAM-hungry) | [E] |
| Specialized handwriting recognition on the CPU | **Yes**, ≈ 0.6–2 GB RAM, seconds per question | [E] |
| Recognizer + LLM co-resident | **Marginal**: ≈ 2.4 GB headroom with development tools closed; ≈ 0.4–1.4 GB with them open (below or near the 500 MB stop line) | [E] RESOURCE-BUDGETS §3 |
| VLM (3B) + LLM co-resident | **No** (sequential swap only) | [E] |
| Development (agent + tests + tools) while the application runs | **No**: do not overlap | [H] |

## 3. Verifying RAM upgradeability (owner action, no purchase implied)

Do not assume a specific upgrade is possible. Check, without opening the laptop:
1. **Task Manager → Performance → Memory:** "Slots used: N of M", "Form factor", "Speed". `1 of 2` means one free slot. `1 of 1`, or a soldered-memory note in the manufacturer's manual, means limited or no upgrade.
2. **The laptop's exact model number** (label underneath, or System Information) → the manufacturer's service manual for maximum RAM, slot count and supported speed (DDR4-3200 SO-DIMM is common for i5-11400H laptops [E], but unverified for this model).
3. Record the result in the private notes, not in this repository (machine details are private).

## 4. Hardware-independent optimizations first (ranked by impact per effort)

| # | Optimization | Expected impact | Owner |
|---|---|---|---|
| 1 | Close development tools during real use and acceptance runs | +1–2 GB headroom | Owner (process) |
| 2 | One model resident, bounded `keep_alive`, `NUM_PARALLEL=1`, `MAX_LOADED_MODELS=1` | No duplicate memory; no repeated cold starts | A1 (owner approval) |
| 3 | Recognizer on the CPU, sequential with the LLM; released before inference | Keeps VRAM for the LLM; peak ≈ 5.3 GB [E] | A1 + A2 |
| 4 | Staged recognition and page-digest cache | 10–30 s saved on large notebooks [E] | A2 (+ A6 review) |
| 5 | Streaming digest fingerprints; packed strokes; page-at-a-time processing | Prevents OOM (F1/F2) | A1 |
| 6 | Engine deadline and charged budgets in A3 | Bounded worst case (2.15 s → ≤ 1 s) | A3 |
| 7 | O(n log n) / indexed deduplication and segmented learning-memory storage in A4 | 7.1 s → < 0.2 s worst case [E]; 3.9 ms → < 0.1 ms per record [E from m11b] | A4 |
| 8 | Constrained JSON output | Fewer repair round-trips | A2 + A1 + A5 |
| 9 | int8 recognizer (only if accuracy is measured acceptable) | ≈ 2× faster CPU recognition [E] | A2 + A1 |
| 10 | Thread pinning for the recognizer (≤ 4 threads) | Responsive system under load | A1 |

**Upgrade recommendation (non-binding):**
- If the owner later chooses to spend money, the most cost-effective single change is **16 GB (as dual channel), after verifying slots** (§3). It mostly improves development comfort and co-residency.
- More VRAM (a different machine) is the only path to 7B-class local explanations or GPU-resident VLM recognition.
- Neither is a prerequisite for the 30 features or for the provisional targets.

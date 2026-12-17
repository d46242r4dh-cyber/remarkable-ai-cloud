# P7.3 Part I: recognition readiness protocols

Agent 7, P7.3 checkpoint 6. **No recognition API, model or Windows API was run.** No model was downloaded.

**What is measured** ([M], cloud):
- PDF rendering and bitmap sizes, using Agent 1's E3a code at `874e50e`;
- Agent 2's helper-protocol costs at `a945a1b`.

**What is not measured:**
- recognition accuracy;
- recognizer memory;
- Windows handwriting recognition;
- maths recognition;
- anything on the laptop.

Agent 1 verified one vector PDF [R, `docs/E3-PLAN.md`]. **No real accuracy has been measured anywhere.**

The P7.2 protocol (`P72-RECOGNITION-RESOURCE-PROTOCOL.md`) stands. This document updates it with the P7.3 measurements, the owner resource policy, and two new findings (R-1, R-2).

## 1. Page raster cost by resolution (Agent 1 E3a renderer, reMarkable page, cloud)

The size columns are in MiB. Base64 is the size of the helper payload (4/3 of the gray image).

| dpi | Pixels (w × h) | Mpx | Gray8 | RGBA | Base64 | Fits helper limits (2,048 per side, 4,194,304 px)? | Render ms, dense text / diagram | Cancellation latency at the page boundary |
|---|---|---|---|---|---|---|---|---|
| 96 | 593 × 792 | 0.47 | 0.45 | 1.79 | 0.60 | yes | 26 / 44 | — |
| 150 | 927 × 1,238 | 1.15 | 1.09 | 4.38 | 1.46 | yes | 29 / 70 | — |
| **200** | 1,236 × 1,650 | 2.04 | 1.94 | 7.78 | 2.59 | **yes** | 31 / 108 | 185 ms |
| 300 | 1,854 × 2,475 | 4.59 | 4.38 | 17.5 | 5.83 | **no** (height 2,475; 4.59 M px) | 46 / 222 | 279 ms |
| 400 | 2,472 × 3,300 | 8.16 | 7.78 | 31.1 | 10.4 | **no** | 64 / 367 | 450 ms |

Additional measurements:
- With 2× supersampling, rendering takes 1.2–1.4× longer.
- PNG encoding takes 9–122 ms (`results/e3a-extraction-p73.json`, `dpi-sweep-dense`).

**Finding R-1 (Agents 1, 2, 8): a whole page at 300 or 400 dpi cannot be sent to the helper.**
- It exceeds `HELPER_LIMITS` (maximum side 2,048, maximum pixels 4,194,304).
- 200 dpi is the highest whole-page resolution that fits.
- Higher resolutions must use **region crops**, which is the staged-recognition design anyway.

Requirements for region crops:
- Each crop is ≤ 2,048 per side, with a declared overlap.
- Region segmentation (Agent 1's E3a `segments[]`) runs on vectors **before** rasterization, so only regions are rasterized.
- A region larger than the limit is refused (`image-size`); it is never silently downscaled. Downscaling is a recognizer decision with an accuracy cost, and it must be labelled.

## 2. Per-page peak memory in the bridge (sequential, one page at a time) [E from M]

At 200 dpi, one page needs about:

| Item | MiB |
|---|---|
| Gray raster | 1.9 |
| RGBA working buffer (if the renderer uses one) | 7.8 |
| Base64 string | 2.6 |
| JSON request line | 2.6 |
| UTF-8 buffer for the pipe write | 2.6 |
| **Total** | **≈ 17.5** |

That is before the helper process decodes its own copy.

Agent 2's pure-JS base64 (H-1) adds 318 ms of CPU per 2048² bitmap and transient garbage. With `Buffer`, the result is identical and takes 2.3 ms.

**Rules (proposal; Agents 2 and 1 decide):**
1. At most one page raster is alive at a time. Release it before encoding the next page; the E3a "hold all" mode cost +123 MB for 20 pages, against +70 MB sequential.
2. Encode with `Buffer` (H-1).
3. Check the data length before running the validation regex (adversarial finding **R-2**). A 10× payload with valid dimensions is scanned for 57 ms and allocates 53 MB before refusal (`results/adversarial-p73.json`).
4. Under the owner policy, the recognizer workload's declared peak is the bridge peak (≈ 20 MiB per page at 200 dpi), **plus** the helper process, **plus** the loaded model. The model part is unknown [U] and dominates. **Passing the 300 MB general floor does not establish that a recognizer fits.**

## 3. Sequential recognizers, cancellation, deadlines, model load and unload

| Requirement | Measured status | Owner |
|---|---|---|
| One recognizer and one model loaded at a time (owner policy) | Design only. Agent 2's `ensemble.ts` runs each region's recognizers with per-region deadlines | A2, A8 |
| Per-region deadline | `ensemble.ts` clears its timer and aborts through a signal [R]. A recognizer that ignores the signal keeps running (as with S-4). **`Promise.race` is not termination** | A2 |
| Cancellation reaches the helper process | Protocol has no cancel message [R]. The helper must be killed (process kill = termination) when a deadline passes. The cloud worker-terminate analogue: 3–12 ms (Part E) | A2, A1 |
| PDF rasterization cancellation | **No signal in Agent 1's E3a API** [M]. Latency is one page: 185–450 ms at 200–400 dpi (P7.3 CP2, proposal P8) | A1 |
| Model load and unload | Unmeasured [U]. Protocol: §4 steps R3/R4 | A1, A8 |
| Unchanged pages | Re-recognized on every pass today (U-1, Part D); mode 1 incremental recognition proposed; cached results never satisfy a baseline | A2, A1 |

## 4. Laptop protocol for recognizers (gated; not executed)

These steps run only after:
- Agent 1 finishes E3a;
- the owner authorizes each step through ChatGPT;
- Agent 8 names candidates.

The format follows `P73-LAPTOP-PROCEDURES.md`. Each step's declared peak must be known (from R1 or the candidate's documentation) before the step starts, **and** the general policy applies (≥ 300 MB available plus the declared peak, 30 s stable, stop below 300 MB or on paging, no retries).

| Step | Purpose | Model launched? | Downloaded? | Tablet? | Real content? | Pass / fail |
|---|---|---|---|---|---|---|
| R0 | Rasterization only: synthetic PDFs at 96–200 dpi, plus region crops at 300 and 400 dpi; time, working set, cancel latency | No | No | No | No (synthetic) | Times within 2× of §1; working set ≤ 300 MB; no page above the helper limits |
| R1 | Candidate resource card: disk size, documented RAM and VRAM, licence (Agent 8) | No | **Download needs separate owner approval** | No | No | Documented peak + bridge ≤ the expected available memory − 300 MB |
| R2 | Windows handwriting API (`Windows.UI.Input.Inking`) on synthetic strokes: latency, working set | System component, no download | No | No | No (synthetic strokes) | Working set increase ≤ declared; latency ≤ W-6 targets |
| R3 | Load and unload one candidate: cold and warm load time; memory returned within 30 s | **Yes**, one model | Only if R1 approved | No | No | Unload returns to baseline ± 50 MB within 30 s (W-18) |
| R4 | Sequential recognition of 20 synthetic regions per kind (writing, maths, diagram) at 200 dpi crops, with deadlines and kills | Yes, one model | No | No | No | Peak ≤ declared; every deadline ends the work (process gone); no second model resident |
| R5 | Accuracy on owner-provided samples | Yes | No | No | **Yes, owner decision** | Out of Agent 7's scope; Agents 8 and 9 define it |

**Peak memory to declare for R4:** bridge (≈ 20 MiB per page) + helper process + model resident set. It is unknown until R1 and R3, so R4 cannot start before them.

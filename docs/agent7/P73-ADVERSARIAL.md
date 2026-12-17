# P7.3 Part L: bounded adversarial stress tests (with Agent 9)

Agent 7, P7.3 checkpoint 6.

**Rules applied:**
- Inputs reach each component's **declared limit, then 10× where safe.**
- Over-limit inputs must be **refused early:** time and heap before refusal are recorded.
- Synthetic data only; cloud [M].
- Each run uses the owner-policy preflight with a declared peak, checks between steps, and no retries.

Agent 9 owns the functional suites. These checks add the resource side and are offered to Agent 9 as regression cases.

## 1. Coverage map

| Area | Where | Result file |
|---|---|---|
| Large notebooks, page counts, page dimensions, vector complexity, malformed PDFs, flate bombs, nesting, path points | E3a suite (checkpoint 2) | `e3a-extraction-p73.json` → `adversarial` |
| Dense handwriting (ink analysis), many tiny shapes | E3a (E-6) | same |
| Images / bitmaps, strokes, points, response size (recognition helper) | **this checkpoint** | `adversarial-p73.json` → `helper` |
| Decks at 10× | **this checkpoint** | `adversarial-p73.json` → `deck` |
| Repeated activation, cancellation and restart | **this checkpoint** | `adversarial-p73.json` → `activation` |
| Learning histories (2,000 events), corruption (6,360 bit flips), concurrency (stale writers) | Part F | `a4-segmented-p73.json` |
| Ledger concurrency, crashes, restarts | Part D | `a2-ledger-p73.json` |
| Store corruption, interrupted writes, oversize values, concurrent writers | Part G | `storage-sizing-p73.json` |
| Search indexes at the budget, 10× queries and records, churn | Part H | `a11-dense-p73.json` |
| Hostile maths (operation budgets, rational roots, graphs) | Part E | `a3-cancellation-p73.json` |
| Exhaustion (heap limit) | L1 calibration at a 192 MB child heap | `cloud-probe-quick-p73-heap192.*` |
| Exhaustion (resource floor) | resource-policy tests | `test/resourcePolicy.test.ts` |

## 2. Results of this checkpoint (`results/adversarial-p73.json`)

### 2.1 Recognition helper protocol (Agent 2 `a945a1b`)

Inputs were built before timing, so only validation is timed.

| Input | Outcome | Time | Heap before refusal |
|---|---|---|---|
| Bitmap 2048 × 2048 at the limit (control) | accepted | 8.2 ms | 0.1 MB |
| Bitmap declared 20,480 × 20,480 (10× side) | refused `image-size` | 0.07 ms | 0 |
| **Bitmap 2048² with a 10× payload (56 MB base64)** | refused `image-data` | **56.6 ms** | **53.3 MB** |
| `encodeRequest` of the same | refused `invalid-request` | 28.1 ms | 0 |
| 50,000 strokes (10×) | refused `strokes` | 0.10 ms | 0 |
| 2,000,000 points (10×) | refused `strokes` | 3.4 ms | 0 |
| Response line of 2.5 MB (10×) | refused `too-large` | 1.1 ms | 0 |
| Response with 50 candidates (10×) | refused `invalid-response` | 0.04 ms | 0 |

**Finding R-2 (Agent 2, Low): the data length is compared only after a regex scan of the whole string.**
- With valid dimensions and an oversized payload, refusal costs 57 ms and 53 MB, because the regex flattens and scans the string first.
- Remedy: compare `data.length` against `ceil(w·h/3)·4` first.

The payload already exists in the caller's memory, so this is a waste, not a bypass. **Every other input is refused in ≤ 3.4 ms with no allocation.**

### 2.2 Decks (Agent 4 `47ec426`)

| Input | Outcome | Time | Store reads / writes |
|---|---|---|---|
| `addCards` of 20,000 cards (10× `deckCards`) | refused `INVALID_INPUT` | 0.22 ms | **0 / 0** (refused before storage) |

### 2.3 Repeated activation, cancellation and restart (Agent 2 public flow, `a2pipe`)

The scenario:
- 300 `ANSWER` events;
- every third one is cancelled 5 ms after generation starts;
- a restart every 50 events, with a re-handle of the unchanged page after each restart.

| Metric | Value |
|---|---|
| Answered and delivered | 200 |
| Cancelled mid-generation | 100 |
| Uploads | **200 (exactly once per answered command)** |
| Duplicates after 6 restarts | **0** |
| Heap after GC | 1.34 → 2.05 MB over 300 events (2.8 KB per event) |
| Store keys | 5.3 per event |

**Consistent with S-5:** ledger CAS tokens are never removed (Part D). Memory growth is the store contents themselves, which is the in-memory test store.

## 3. Over-limit summary

**Every declared limit tested at 10× refuses before doing proportional work, except three:**

| Case | Status |
|---|---|
| **E-6** (Agent 1, 60,000 tiny shapes) | `ink-units` refused after 251.6 s and +311 MB; **open, High** (P9 pre-count, P8 deadline) |
| **F-2** (Agent 3) | uncharged candidate loops, 239–257 ms unpolled; Medium |
| **R-2** (Agent 2) | 57 ms and 53 MB before refusal; Low |

## 4. Proposed regression cases for Agent 9

Each case has a deadline equal to the measured value × 5 (cloud), so a regression to proportional work fails:
- every row of §2.1 and §2.2;
- the E3a adversarial rows;
- the A11 10× limit rows.

Restart and exactly-once:
- the §2.3 scenario with 30 events (W-16 size);
- assertions: uploads = answered, 0 duplicates.

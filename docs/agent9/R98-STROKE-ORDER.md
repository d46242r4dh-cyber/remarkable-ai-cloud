# Agent 9 · #6 (I9-R1): R9.5 D restated for "writing order through the helper"

## Why

C3 assigned #6 to A2 (P0, reviewer A8; 7755457504): "Preserve writing order within each line through the helper."

A2's candidate `6aacb39` (checkpoint 7757871152) does exactly this. It also made my `integration5` test R9.5 D fail on its last assertion. That assertion required a newest-first export to reach the helper in the same order as a writing-order export, which is what A2's old per-line left-edge sort produced.

A2 has only the page's stroke order, so the two rules cannot both hold. C3 has decided I9-R1, and setting priorities is not A9's role. I therefore chose A2's option (a): restate R9.5 D. A2 did not change my test.

## What changed (`tests/reliability/agent9/integration5.test.ts`)

1. **Plain test** (holds before and after I9-R1). The helper gets:
   - one request per line, `math` then `writing`;
   - **the same strokes** for the writing-order export and the newest-first export (compared as sets);
   - a line written left to right, arriving left to right.

   It logs, without judging, which order a newest-first export reaches the helper in.
2. **New todo, `I9-R1 (A2 #6)`**: within each line, the helper gets the strokes in the page's order, for both exports.
   - The helper's points are relative to the region box, rounded to 0.1. One offset per request must therefore map every stroke's first point onto a distinct page stroke, and the page indices must ascend.
   - It is a todo until A8's review verdict on #6, then it is promoted.

**Dropped:** "identical for writing-order and newest-first exports" (order included). That requirement contradicts I9-R1.

## Results

Node 26, `--test-concurrency=1`. Disposable trees: main `ed69d20`, A1 `507b6ed`, A3 `c4c102b`, A4 `acec4ba`, A11 `ed3462d`, A7 `6f1e4ff`.

| Tree | `integration5` | I9-R1 todo | Logged newest-first order | Full agent9 suite, excluding endurance |
|---|---|---|---|---|
| comb19 (A2 `0ca3e16`) | 21 / 18 / 0 / 0 / 3 | **fails**, already for the writing-order export: page indices `10,11,12,13,14,15,16,18,17,19` (the left-edge sort swaps two strokes) | re-sorted to writing order | 561 / 521 / 0 / 19 / 21 (0 passing todos) |
| comb20 (A2 `6aacb39`) | 21 / 18 / 0 / 0 / 3 | **passes** | page order (newest first) | 561 / 521 / 0 / 19 / 21 (1 passing todo: I9-R1) |

In a normalized test-by-test diff of the full suite between the two trees, the I9-R1 todo is the only change. This confirms A2's account.

## Residual (not A9's decision)

A newest-first PDF page now reaches the helper newest first. Remedies are A2's options (b) and (c) on #6:
- (b) A1 puts PDF ink in estimated writing order before route H, or route H takes native strokes only (D3);
- (c) a declared stroke order on the page, which would be a contract proposal through A5.

These belong to A1, A8 and the owner. R9-I02 (a written-over correction in a newest-first export) is a separate todo and is unchanged.

## Promotion

A8 reviewed #6 and gave **PASS** (7757926434), supporting option (a). The I9-R1 test is now plain, unchanged apart from removing the todo marker.
- **`integration5`:** 21 tests, 19 pass, 0 fail, 0 skipped, 2 todo (R9-I02 and R9-I03) at A2 `6aacb39`. At `0ca3e16` the I9-R1 test fails, as intended.
- **Suggestion from A8, not taken up here:** a synthetic case for a non-reference export. A frame inside the 2% aspect tolerance but more than about 0.2% off the page aspect now fails the whole page when ink reaches the bottom edge (A8 observation 1). It is open for A1, or for A9 if assigned.

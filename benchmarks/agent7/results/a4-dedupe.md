# Agent 7 P7.2 Part G: duplicate-detection alternatives vs Agent 4 consolidateDuplicates

Generated 2026-12-15T04:47:08.140Z by `node benchmarks/agent7/learning/dedupe.ts --a4=<checkout> --write` (cloud). Deck: synthetic, every 10th card rewords card k−5 with front Jaccard 6/7 ≈ 0.857 (just above the 0.85 threshold). Times include building the deck.

| Cards | Deck record bytes | Merges | A4 consolidateDuplicates ms | Same loop, A4 isDuplicate ms | Cached token sets ms | Exact prefix filter ms | Pairs checked (all / prefix) | Merges identical to A4 (loop / cached / prefix) |
|---:|---:|---:|---:|---:|---:|---:|---|---|
| 100 | 35594 | 10 | 32.2 | 21 | 5.9 | 3.4 | 4291 / 10 | true / true / true |
| 500 | 179404 | 50 | 491.8 | 532.5 | 57.2 | 34.1 | 107839 / 50 | true / true / true |
| 2000 | 722430 | 200 | 7956.2 | 8213.4 | 909.5 | 459.4 | 1745131 / 200 | true / true / true |

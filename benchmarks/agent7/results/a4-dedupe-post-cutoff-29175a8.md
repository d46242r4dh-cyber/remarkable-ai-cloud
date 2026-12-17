# Agent 7 P7.2 Part G: duplicate-detection alternatives vs Agent 4 consolidateDuplicates

Generated 2026-12-15T06:59:43.211Z by `node benchmarks/agent7/learning/dedupe.ts --a4=<checkout> --write` (cloud). Deck: synthetic, every 10th card rewords card k−5 with front Jaccard 6/7 ≈ 0.857 (just above the 0.85 threshold). Times include building the deck.

| Cards | Deck record bytes | Merges | A4 consolidateDuplicates ms | Same loop, A4 isDuplicate ms | Cached token sets ms | Exact prefix filter ms | Pairs checked (all / prefix) | Merges identical to A4 (loop / cached / prefix) |
|---:|---:|---:|---:|---:|---:|---:|---|---|
| 100 | 35594 | 10 | 13.6 | 41.4 | 8.8 | 5.2 | 4291 / 10 | true / true / true |
| 500 | 179404 | 50 | 91.5 | 787.8 | 73.5 | 46 | 107839 / 50 | true / true / true |
| 2000 | 722430 | 200 | 975.6 | 8404.4 | 905.8 | 509.9 | 1745131 / 200 | true / true / true |

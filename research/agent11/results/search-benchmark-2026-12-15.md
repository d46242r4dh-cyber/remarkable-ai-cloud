# Search benchmark results — F11.2 (2026-12-15)

**Label:** [M-cloud] synthetic. Linux container, 4 vCPU, 15 GB RAM, Node v24.22.3, `--max-old-space-size=2048`. **Not the owner's Windows laptop; no Windows measurements exist.**

Command: `node --expose-gc --max-old-space-size=2048 research/agent11/bench/searchBenchmark.ts <pages>` (seed 11, 160 words/page in ~8 blocks, Zipf vocabulary of 120 subject words + 30 common words + 4,000 pseudo-words, ~30 % of blocks followed by a formula, ~8 % of blocks low-confidence). Query times: median / p95 over 40 runs after 5 warm-ups, milliseconds.

| Pages | Notebooks | Build ms | Heap MB (measured) | Est. MB (model) | Terms | Postings | keyword | phrase | formula | variable | term | filtered | update ms | delete ms | opt-out ms | rebuild ms (pages) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 100 | 4 | 21 | 2.1 | 0.9 | 1473 | 16425 | 0.17 / 0.64 | 0.02 / 0.06 | 0.17 / 0.50 | 0.01 / 0.02 | 0.05 / 0.24 | 0.09 / 0.14 | 0.40 | 0.04 | 0.68 | 16 (100) |
| 1000 | 10 | 184 | 17.0 | 8.8 | 2814 | 167807 | 1.29 / 2.16 | 0.15 / 0.33 | 0.90 / 1.56 | 0.08 / 0.14 | 0.36 / 0.44 | 0.22 / 0.46 | 0.64 | 0.05 | 3.70 | 149 (1000) |
| 5000 | 40 | 944 | 82.6 | 44.1 | 2858 | 840429 | 6.46 / 9.78 | 1.14 / 1.75 | 6.81 / 8.93 | 0.64 / 0.74 | 2.26 / 3.17 | 0.83 / 0.97 | 0.92 | 0.12 | 10.00 | 878 (5000) |
| 10000 | 40 | 1931 | 164.8 | 88.1 | 2858 | 1679751 | 11 / 13 | 1.70 / 2.38 | 14 / 16 | 1.08 / 1.49 | 4.10 / 5.58 | 1.23 / 1.51 | 0.96 | 0.07 | 19 | 1606 (10000) |

```
digest 100: 5d6bb7ada5084c1c  hits: keyword=25 phrase=0 formula=50 variable=5 term=21 filtered=11
digest 1000: 54c101a4a26c729f  hits: keyword=50 phrase=13 formula=50 variable=50 term=50 filtered=34
digest 5000: 4d8d1fc8743a906e  hits: keyword=50 phrase=47 formula=50 variable=50 term=50 filtered=42
digest 10000: 0107f60adabd2c28  hits: keyword=50 phrase=50 formula=50 variable=50 term=50 filtered=50
```
